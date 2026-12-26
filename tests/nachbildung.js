/* Nachbildung des Servers (server/nala/index.ts und server/schema.sql) im Speicher, mit einstellbaren Stoerungen.
   tests/server.test.js prueft dieselben Zusagen wahlweise hier oder am echten Server, damit beide nicht auseinanderlaufen. */
const { randomBytes } = require('crypto');
const SAMMLUNGEN = ['profil', 'termine', 'impfungen', 'medikamente', 'pflege', 'gewicht', 'befunde', 'tagebuch', 'ausgaben', 'kontakte', 'dokumente', 'tage', 'bewertungen'];
const TYPEN = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
class Abbruch extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }
exports.HOST = 'https://ooyidrnrxhbxlfohvxrm.supabase.co';
exports.ADRESSE = exports.HOST + '/functions/v1/nala';
exports.neu = ({ kennwort = 'ein gutes kennwort', code = null } = {}) => {
  const N = { kennwort, code, sitzungen: new Set(), eintraege: new Map(), dateien: new Map(), geloescht: [], fassung: 0, versuche: 0, protokoll: [], urlFassung: 1 };
  /* Stoerung: fn({tu, a}) -> undefined | {status, fehler} | 'netz' | 'haengt' | {nachher: ...} (erst ausfuehren, dann stoeren) */
  N.push = new Map(); N.pushFehler = false;
  N.stoerung = null; N.ki = false; N.kiAntwort = null; N.kiDauer = 300; // kiAntwort: null = Auswertung scheitert
  const neuerSchluessel = () => randomBytes(32).toString('hex');
  const text = (v, max) => { if (typeof v !== 'string' || !v || v.length > max) throw new Abbruch('ungueltig'); return v; };
  const oeffnen = () => { const s = neuerSchluessel(); N.sitzungen.add(s); return { sitzung: s }; };
  const gebremst = () => { if (N.versuche >= 10) throw new Abbruch('zu_oft', 429); };
  const falsch = () => { N.versuche++; throw new Abbruch('falsch', 403); };
  const laenge = (k) => { const n = Buffer.byteLength(k); if (n < 10 || n > 72) throw new Abbruch('kennwort_laenge'); };
  const tun = (a, sitzung) => {
    if (a.tu === 'anmelden') { text(a.kennwort, 200); gebremst(); if (!N.kennwort) throw new Abbruch('nicht_eingerichtet'); return a.kennwort === N.kennwort ? oeffnen() : falsch(); }
    if (a.tu === 'einrichten') {
      const c = text(a.code, 60).toUpperCase().replace(/[^A-Z0-9]/g, ''); text(a.kennwort, 200); gebremst(); laenge(a.kennwort);
      if (!N.code || c !== N.code.replace(/[^A-Z0-9]/g, '')) falsch();
      N.kennwort = a.kennwort; N.code = null; N.sitzungen.clear(); return oeffnen();
    }
    if (!N.sitzungen.has(sitzung)) throw new Abbruch('abgemeldet', 401);
    switch (a.tu) {
      case 'abmelden': N.sitzungen.delete(sitzung); return { ok: true };
      case 'kennwort': text(a.alt, 200); text(a.neu, 200); gebremst(); laenge(a.neu); if (a.alt !== N.kennwort) falsch(); N.kennwort = a.neu; N.sitzungen = new Set([sitzung]); return { ok: true };
      case 'lesen': { const seit = a.seit ?? 0; if (!Number.isSafeInteger(seit) || seit < 0) throw new Abbruch('ungueltig'); const e = [...N.eintraege.values()].filter((x) => x.fassung > seit).sort((x, y) => x.fassung - y.fassung); return { stand: Math.max(seit, ...e.map((x) => x.fassung)), eintraege: e, ki: N.ki }; }
      case 'schreiben': {
        const l = a.aenderungen; if (!Array.isArray(l) || !l.length || l.length > 200) throw new Abbruch('ungueltig');
        const neu = new Map(N.eintraege), ergebnis = [];
        for (const x of l) {
          if (!SAMMLUNGEN.includes(x.sammlung) || !/^[A-Za-z0-9_-]{1,120}$/.test(x.id) || (x.wert !== null && (typeof x.wert !== 'object' || Array.isArray(x.wert) || JSON.stringify(x.wert).length > 200000)) || (x.war !== undefined && !(Number.isSafeInteger(x.war) && x.war >= 0)) || (x.kennung !== undefined && !/^[\w-]{1,40}$/.test(x.kennung))) throw new Abbruch('ungueltig');
          const k = `${x.sammlung}/${x.id}`, da = neu.get(k), alt = da?.wert;
          if (da?.kennungen?.includes(x.kennung) || (x.war !== undefined && (alt ? da.fassung : 0) !== x.war)) throw new Abbruch('konflikt', 409);
          const wert = x.mischen && alt ? { ...alt, gaben: { ...(alt.gaben || {}), ...(x.wert?.gaben || {}) } } : x.wert;
          neu.set(k, { sammlung: x.sammlung, id: x.id, wert: JSON.parse(JSON.stringify(wert ?? null)), fassung: ++N.fassung, kennungen: [...(da?.kennungen || []), ...(x.kennung ? [x.kennung] : [])].slice(-60) }); ergebnis.push({ sammlung: x.sammlung, id: x.id, fassung: N.fassung });
        }
        N.eintraege = neu; return { ergebnis };
      }
      // server/nala-mitteilungen: N.push = Geraete, N.pushFehler = der Dienst nimmt die Probe nicht an
      case 'push-schluessel': return { schluessel: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8' };
      case 'push-an': { const { endpoint, keys } = a.abo; if (!endpoint || !keys?.p256dh || !keys.auth || !/^\d\d:\d\d$/.test(a.uhrzeit)) throw new Abbruch('ungueltig'); if (N.pushFehler) throw new Abbruch('push', 502); N.push.set(endpoint, { uhrzeit: a.uhrzeit, sitzung }); return { ok: true }; }
      case 'push-aus': N.push.delete(text(a.endpoint, 1000)); return { ok: true };
      case 'bewerten': {
        if (!Array.isArray(a.fotos) || a.fotos.length > 4 || !a.fotos.every((i) => /^[0-9a-f]{32}$/.test(i))) throw new Abbruch('ungueltig');
        if (!N.ki) throw new Abbruch('ki_aus', 503);
        if ((N.kiZahl = (N.kiZahl || 0) + 1) > 5) throw new Abbruch('ki_grenze', 429);
        const id = 'ki' + neuerSchluessel().slice(0, 20), grund = { status: 'laeuft', am: new Date().toISOString(), fotos: a.fotos, frage: a.frage || '', erstellt: Date.now() };
        N.setzen('bewertungen', id, grund);
        setTimeout(() => { if (N.wert('bewertungen', id)) N.setzen('bewertungen', id, N.kiAntwort ? { ...grund, ...N.kiAntwort, status: 'fertig' } : { ...grund, status: 'fehler' }); }, N.kiDauer);
        return { id };
      }
      case 'datei-hoch': { if (!TYPEN.includes(text(a.typ, 40))) throw new Abbruch('typ'); if (!(a.groesse >= 1 && a.groesse <= 20 * 1024 * 1024)) throw new Abbruch('zu_gross', 413); const id = neuerSchluessel().slice(0, 32); N.dateien.set(id, { typ: a.typ, da: false }); return { id, url: `${exports.HOST}/storage/v1/object/upload/sign/nala/${id}?token=x` }; }
      case 'datei-urls': if (!Array.isArray(a.ids) || !a.ids.length || a.ids.length > 200 || !a.ids.every((i) => /^[0-9a-f]{32}$/.test(i))) throw new Abbruch('ungueltig'); return { urls: Object.fromEntries(a.ids.filter((i) => N.dateien.get(i)?.da).map((i) => [i, `${exports.HOST}/storage/v1/object/sign/nala/${i}?token=${N.urlFassung}`])) };
      case 'datei-weg': if (!/^[0-9a-f]{32}$/.test(a.id)) throw new Abbruch('ungueltig'); N.dateien.delete(a.id); N.geloescht.push(a.id); return { ok: true };
    }
    throw new Abbruch('ungueltig');
  };
  /** -> {status, body} */
  N.anfrage = (a, sitzung) => { try { return { status: 200, body: tun(a, sitzung) }; } catch (e) { if (!(e instanceof Abbruch)) throw e; return { status: e.status, body: { fehler: e.code } }; } };
  N.wert = (s, id) => N.eintraege.get(`${s}/${id}`)?.wert;
  N.setzen = (s, id, wert) => N.eintraege.set(`${s}/${id}`, { sammlung: s, id, wert, fassung: ++N.fassung });
  N.sitzung = () => oeffnen().sitzung;
  const KOPF = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-nala-sitzung', 'access-control-allow-methods': 'POST, PUT, OPTIONS' };
  /** Playwright-Kontext an diese Nachbildung haengen */
  N.anhaengen = (kontext) => kontext.route(exports.HOST + '/**', async (r) => {
    const q = r.request(), u = new URL(q.url());
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: KOPF });
    const senden = (status, body) => r.fulfill({ status, headers: { ...KOPF, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
    const stoeren = (x) => { if (x === 'netz') return r.abort().catch(() => {}); if (x === 'haengt') return undefined; return senden(x.status, x.fehler ? { fehler: x.fehler } : {}); };
    if (u.pathname.startsWith('/storage/')) {
      const id = u.pathname.split('/').pop(), d = N.dateien.get(id);
      if (q.method() === 'PUT') { const x = N.stoerung?.({ tu: 'PUT', a: { id } }); if (x) return stoeren(x); d.da = true; return senden(200, {}); }
      if (!d?.da || u.searchParams.get('token') !== String(N.urlFassung)) return senden(400, {});
      return r.fulfill({ status: 200, headers: { ...KOPF, 'content-type': 'image/svg+xml' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8652f"/></svg>' });
    }
    const a = q.postDataJSON(), x = N.stoerung?.({ tu: a.tu, a });
    N.protokoll.push(a);
    if (x && !x.nachher) return stoeren(x);
    const { status, body } = N.anfrage(a, q.headers()['x-nala-sitzung']);
    return x ? stoeren(x.nachher) : senden(status, body);
  });
  return N;
};
