/* Speicher: Kopie aller Eintraege auf dem Geraet plus Warteschlange fuer Aenderungen, die der Reihe nach zum Server gehen.

   Kopie und Warteschlange liegen in IndexedDB statt in localStorage, weil
   - eine Aenderung an beiden zusammen gelingt oder gar nicht (Transaktion, auch wenn zwei Tabs offen sind),
   - localStorage bei etwa 5 MB endet, der Server aber deutlich mehr fassen darf.
   Kopie = nur, was der Server bestaetigt hat. Was die App zeigt = Kopie, darueber die Warteschlange.
   Ein Abgleich kann Ungesendetes deshalb nie ueberschreiben. Nur der Sitzungsschluessel liegt in localStorage. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const L = N.logik;
  const SERVER = 'https://ooyidrnrxhbxlfohvxrm.supabase.co/functions/v1/nala';
  const TAKT = 90000, PAKET = 200, MAX_UMFANG = 1500000, MAX_DATEI = 20 * 1024 * 1024;
  const S = (N.speicher = { fluechtig: false }); // fluechtig: Browser erlaubt keine dauerhafte Kopie
  let melden = () => {}, geplant = false, sicht = null;
  const aendern = () => {
    sicht = null;
    if (geplant) return;
    geplant = true;
    queueMicrotask(() => { geplant = false; melden(); });
  };

  class Speicherfehler extends Error { constructor(text, code) { super(text); this.code = code; } }
  S.Fehler = Speicherfehler;
  const TEXTE = {
    konflikt: 'Das wurde gerade auf einem anderen Gerät geändert. Bitte gleich noch einmal versuchen.',
    netz: 'Keine Verbindung zum Server. Bitte Internet prüfen und noch einmal versuchen.', zeit: 'Der Server antwortet nicht. Bitte später noch einmal versuchen.', server: 'Auf dem Server ist etwas schiefgegangen. Bitte später noch einmal versuchen.',
    voll: 'Der Speicher auf dem Server ist voll. Lösche alte Fotos oder Dokumente.', zu_gross: 'Das ist zu groß zum Speichern.', typ: 'Möglich sind Fotos (JPEG, PNG, WebP, GIF) und PDF-Dateien.', ungueltig: 'Der Server hat diese Angaben nicht angenommen.',
    zu_oft: 'Zu viele Versuche. Bitte 15 Minuten warten und dann noch einmal versuchen.', abgemeldet: 'Du bist abgemeldet. Bitte melde dich neu an.', kennwort_laenge: 'Das Kennwort muss 10 bis 72 Zeichen haben.', nicht_eingerichtet: 'Die App ist noch nicht eingerichtet.', falsch: 'Das stimmt nicht.',
    push_voll: 'Auf zu vielen Geräten sind schon Mitteilungen eingeschaltet.',
    ki_aus: 'Der Nala-Check ist noch nicht freigeschaltet.', ki_grenze: 'Für heute oder diesen Monat sind genug Checks gemacht. Bitte später noch einmal versuchen.',
  };
  const mitText = (code) => new Speicherfehler(TEXTE[code] || TEXTE.server, code);

  // ---------- Ablage auf dem Geraet ----------
  const FAECHER = { kopie: { keyPath: 'k' }, schlange: { keyPath: 'nr', autoIncrement: true }, abgelehnt: { keyPath: 'nr', autoIncrement: true }, wissen: { keyPath: 'k' } };
  const M = { kopie: new Map(), schlange: new Map(), abgelehnt: new Map(), wissen: new Map() }; // immer gleich der Ablage
  const zeitgrenze = (p, ms) => { let u; return Promise.race([p, new Promise((_, nein) => { u = setTimeout(() => nein(new Error('zu langsam')), ms); })]).finally(() => clearTimeout(u)); };
  let verbindung = null;
  const oeffnen = () => (verbindung = verbindung || new Promise((ja, nein) => {
    const q = indexedDB.open('nala', 1);
    q.onupgradeneeded = () => { for (const f in FAECHER) q.result.createObjectStore(f, FAECHER[f]); };
    q.onsuccess = () => { const d = q.result; d.onversionchange = () => { d.close(); verbindung = null; }; d.onclose = () => { verbindung = null; }; ja(d); };
    q.onerror = () => nein(q.error); q.onblocked = () => nein(new Error('blockiert'));
  }));
  /** Eine Transaktion ueber alle Faecher. Safari verliert die Verbindung manchmal im Hintergrund: dann einmal neu oeffnen. */
  const vorgang = async (modus, fn) => {
    for (let i = 0; ; i++) {
      let t = null;
      try {
        const d = await zeitgrenze(oeffnen(), 8000);
        return await zeitgrenze(new Promise((ja, nein) => { const erg = {}; t = d.transaction(Object.keys(FAECHER), modus); t.oncomplete = () => ja(erg); t.onabort = () => nein(t.error || new Error('Abbruch')); fn(t, erg); }), 10000);
      } catch (e) { try { t?.abort(); } catch { /* schon zu Ende */ } verbindung = null; if (i || e?.name === 'QuotaExceededError') throw e; }
    }
  };
  let kette = Promise.resolve(); // Lesen und Buchen nie gleichzeitig
  const anreihen = (fn) => { const p = kette.then(fn); kette = p.catch(() => {}); return p; };
  const neuLesen = () => anreihen(async () => {
    if (S.fluechtig) return;
    const r = await vorgang('readonly', (t, erg) => { for (const f in FAECHER) { const q = t.objectStore(f).getAll(); q.onsuccess = () => { erg[f] = q.result; }; } });
    for (const f in FAECHER) M[f] = new Map(r[f].map((x) => [x[FAECHER[f].keyPath], x]));
    aendern();
  });
  /** schritte: [[fach, 'put'|'add'|'delete'|'clear', wert]]. Alles oder nichts. nurWenn wird erst direkt vor dem Schreiben geprueft. */
  let naechsteNr = 1;
  const buchen = (schritte, nurWenn = () => true) => anreihen(async () => {
    if (!nurWenn()) return false;
    const neu = schritte.map((x) => [...x]);
    if (!S.fluechtig) {
      try {
        await vorgang('readwrite', (t) => neu.forEach((x) => {
          const [fach, tu, w] = x;
          if (tu === 'neuer') { // nur, wenn dort nichts Neueres liegt (ein anderer Tab kann weiter sein)
            const f = t.objectStore(fach), q = f.get(w.k); q.onsuccess = () => { if ((q.result?.fassung || 0) > w.fassung) x[3] = q.result; else f.put(w); };
            return;
          }
          const q = t.objectStore(fach)[tu](...(tu === 'clear' ? [] : [w])); if (tu === 'add') q.onsuccess = () => { x[3] = q.result; }; }));
      } catch (e) {
        console.warn('Ablage', e);
        throw e?.name === 'QuotaExceededError' ? new Speicherfehler('Der Speicher auf diesem Gerät ist voll. Mach etwas Platz frei und versuch es noch einmal.', 'geraet') : new Speicherfehler('Auf diesem Gerät lässt sich gerade nichts speichern. Bitte die App neu öffnen.', 'geraet');
      }
    }
    for (const [fach, tu, w, nr] of neu) {
      if (tu === 'clear') M[fach].clear(); else if (tu === 'neuer') M[fach].set(w.k, nr || w); else if (tu === 'delete') M[fach].delete(w);
      else if (tu === 'add') { const n = nr ?? naechsteNr++; M[fach].set(n, { ...w, nr: n }); } else M[fach].set(w[FAECHER[fach].keyPath], w);
    }
    aendern();
    N.merker.schreiben('puls', Math.random()); // weckt andere Tabs
    return true;
  });
  const wissen = (k, sonst = null) => M.wissen.get(k)?.w ?? sonst;

  // ---------- Was die App sieht ----------
  const schluessel = (x) => `${x.sammlung}/${x.id}`;
  const gereinigt = new WeakMap(); // Pruefen kostet Zeit: je unveraendertem Wert nur einmal
  const rein = (s, w) => { if (!gereinigt.has(w)) gereinigt.set(w, L.pruefen(s, w)); return gereinigt.get(w); };
  const stand = () => {
    if (sicht) return sicht;
    const roh = new Map(); // Schluessel -> Wert
    for (const [k, e] of M.kopie) roh.set(k, e.wert);
    for (const a of M.schlange.values()) { const k = schluessel(a), w = L.anwenden(roh.get(k) || null, a); if (w) roh.set(k, w); else roh.delete(k); }
    const je = Object.fromEntries(L.SAMMLUNGEN.map((s) => [s, new Map()]));
    for (const [k, w] of roh) { const i = k.indexOf('/'), s = k.slice(0, i), r = je[s] && rein(s, w); if (r) je[s].set(k.slice(i + 1), r); }
    return (sicht = { je, daten: null });
  };
  /** Alle Daten: Listen mit id, dazu profil (Objekt, mit Namen als Ersatzwert) und tage (nach Datum). */
  S.daten = () => {
    const x = stand();
    if (x.daten) return x.daten;
    const d = {};
    for (const s of L.SAMMLUNGEN) d[s] = [...x.je[s]].map(([id, o]) => ({ ...o, id }));
    d.profil = { name: 'Nala', ...(x.je.profil.get('nala') || {}) };
    d.tage = Object.fromEntries(x.je.tage);
    return (x.daten = d);
  };
  /** Nur wirklich Gespeichertes: ohne das ausgedachte Profil, sonst wuerde eine Sicherung echte Angaben ueberschreiben. */
  S.fuerSicherung = () => ({ ...S.daten(), profil: stand().je.profil.get('nala') || null });
  S.hole = (s, id) => { const o = stand().je[s]?.get(id); return o ? { ...o, id } : null; };

  // ---------- Schreiben ----------
  /**
   * Mehrere Aenderungen auf einmal: [{s, id, wert (null = loeschen), mischen}]. Ganz oder gar nicht, sofort sichtbar, auch offline.
   * Wirft Speicherfehler mit lesbarer Meldung. Danach schickt der Abgleich alles zum Server.
   */
  S.schreiben = async (liste) => {
    if (!S.bereit()) throw new Speicherfehler('Einen Moment, deine Daten werden noch geladen.');
    const schritte = [], jetzt = Date.now(), dazu = (a) => schritte.push(['schlange', 'add', { ...a, kennung: N.neueId() }]);
    for (const { s, id, wert, mischen } of liste) {
      const da = stand().je[s].get(id) || null;
      if (wert === null) { if (da) dazu({ sammlung: s, id, wert: null }); continue; }
      const w = L.pruefen(s, wert);
      if (!w) throw new Speicherfehler('Es fehlt eine Pflichtangabe.');
      if (mischen) { dazu({ sammlung: s, id, wert: w, mischen: true }); continue; }
      if (s !== 'profil' && s !== 'tage' && !w.erstellt) w.erstellt = da?.erstellt || jetzt;
      if (da && JSON.stringify(da) === JSON.stringify(w)) continue; // nichts geaendert
      dazu({ sammlung: s, id, wert: w, basis: da });
    }
    if (!schritte.length) return;
    await buchen(schritte);
    abgleichen();
  };
  S.setzen = (s, id, wert) => S.schreiben([{ s, id, wert }]);
  S.loeschen = (s, id) => S.schreiben([{ s, id, wert: null }]);
  /** Eine Medikamentengabe abhaken. Mischt immer nur dieses eine Feld, damit zwei Geraete sich nicht ueberschreiben. */
  S.gabe = (tag, gabe, wert) => S.schreiben([{ s: 'tage', id: tag, wert: { gaben: { [gabe]: wert } }, mischen: true }]);
  /** Sicherung einspielen -> Anzahl der Eintraege, die sich geaendert haben */
  S.einspielen = async (eintraege) => {
    const l = [];
    for (const e of eintraege) { const x = L.einspielWert(e.sammlung, stand().je[e.sammlung].get(e.id) || null, e.wert); if (x) l.push({ s: e.sammlung, id: e.id, ...x }); }
    await S.schreiben(l);
    return l.length;
  };

  // ---------- Server ----------
  let sitzungHier = null; // nur falls localStorage gesperrt ist
  const sitzung = () => N.merker.lesen('sitzung') || sitzungHier;
  const sitzungSetzen = (x) => { sitzungHier = N.merker.schreiben('sitzung', x) ? null : x; };
  S.angemeldet = () => !!sitzung();
  S.bereit = () => S.angemeldet() && wissen('stand') !== null;
  const ruf = async (tu, werte = {}, { zeit = 20000, ohneSitzung, mit = sitzung(), ziel = SERVER } = {}) => {
    const uhr = new AbortController(), t = setTimeout(() => uhr.abort(), S.zeitlimit || zeit);
    let r, j = null;
    try {
      r = await fetch(ziel, { method: 'POST', headers: { 'content-type': 'application/json', ...(ohneSitzung ? {} : { 'x-nala-sitzung': mit || '' }) }, body: JSON.stringify({ tu, ...werte }), signal: uhr.signal, cache: 'no-store', keepalive: tu === 'abmelden', credentials: 'omit', referrerPolicy: 'no-referrer' });
      const text = await r.text();
      try { j = JSON.parse(text); } catch { /* keine Antwort von uns */ }
    } catch { throw mitText(uhr.signal.aborted ? 'zeit' : 'netz'); } finally { clearTimeout(t); }
    if (r.ok && j) return j;
    if (j?.fehler === 'abgemeldet') { if (mit && sitzung() === mit) sitzungVorbei(); throw mitText('abgemeldet'); }
    throw mitText(TEXTE[j?.fehler] ? j.fehler : 'server');
  };

  /** Der Server hat die Sitzung beendet (Kennwort auf einem anderen Geraet geaendert): Hier bleibt nur, was noch nicht gesichert ist. */
  const sitzungVorbei = () => {
    N.merker.schreiben('rausgeworfen', true); sitzungSetzen(null); urls.clear(); fehlt.clear(); urlsMerken(); aendern();
    buchen([['kopie', 'clear'], ['wissen', 'delete', 'stand'], ['wissen', 'delete', 'form']], () => !sitzung()).catch(() => {});
  };
  S.rausgeworfen = () => N.merker.lesen('rausgeworfen') === true;

  // ---------- Abgleich ----------
  let lage = null, laufend = null, nochmal = false, fehlversuche = 0, wiederUhr = 0, besetztSeit = 0; // lage: null | netz | zeit | server | voll
  const holen = async (mit, alles = false) => {
    // Kennt diese Fassung mehr Sammlungen als die vorige, einmal alles neu holen: die alte hat Unbekanntes uebersprungen
    const form = L.SAMMLUNGEN.length, r = await ruf('lesen', { seit: !alles && wissen('form') === form ? wissen('stand', 0) : 0 }), schritte = [];
    for (const e of r.eintraege) {
      // Schon angewandt, nur die Antwort kam nie an: nicht noch einmal schicken, sonst ueberschreibt sie Neueres von anderen
      for (const a of M.schlange.values()) if (a.kennung && e.kennungen?.includes(a.kennung)) schritte.push(['schlange', 'delete', a.nr]);
      const k = schluessel(e); if (!L.SCHEMA[e.sammlung] || (M.kopie.get(k)?.fassung || 0) > e.fassung) continue;
      schritte.push(e.wert ? ['kopie', 'put', { k, wert: e.wert, fassung: e.fassung }] : ['kopie', 'delete', k]);
    }
    const neu = { stand: r.stand, ki: r.ki === true, form };
    for (const [k, w] of Object.entries(neu)) if (wissen(k) !== w) schritte.push(['wissen', 'put', { k, w }]);
    if (schritte.length) await buchen(schritte, () => sitzung() === mit);
  };
  const ablehnen = (a, grund, mit) => buchen([['schlange', 'delete', a.nr], ['abgelehnt', 'add', { sammlung: a.sammlung, id: a.id, wert: a.wert, basis: a.basis, mischen: a.mischen, grund, am: Date.now() }]], () => sitzung() === mit);
  let paketMax = PAKET; // bei langsamer Leitung kleiner
  const senden = async (mit) => {
    let paket = paketMax, streit = 0;
    while (M.schlange.size && sitzung() === mit) {
      const neu = new Map(), dran = [], aenderungen = []; let umfang = 0, tot = null;
      for (const a of M.schlange.values()) {
        if (dran.length >= paket) break;
        const k = schluessel(a), wert = L.anwenden(neu.has(k) ? neu.get(k) : M.kopie.get(k)?.wert || null, a);
        if (a.wert && !wert) { tot = a; break; } // woanders geloescht: nicht still wiederbeleben
        // Beim vierten Mal ohne Vergleich: lieber einmal ueberschreiben als nie sichern
        const x = { sammlung: a.sammlung, id: a.id, ...(streit < 3 && a.kennung ? { kennung: a.kennung } : {}), ...(streit < 3 && !a.mischen && !neu.has(k) ? { war: M.kopie.get(k)?.fassung || 0 } : {}), ...(a.mischen ? { wert: a.wert, mischen: true } : { wert }) }, n = JSON.stringify(x).length;
        if (dran.length && umfang + n > MAX_UMFANG) break;
        umfang += n; neu.set(k, wert); dran.push(a); aenderungen.push(x);
      }
      if (!dran.length) { await ablehnen(tot, 'geloescht', mit); continue; }
      let r;
      try { r = await ruf('schreiben', { aenderungen }); }
      catch (e) {
        if (e.code === 'konflikt') { streit++; await holen(mit, streit > 1); continue; } // inzwischen geaendert: neu lesen, zusammenfuehren, noch einmal
        if (e.code === 'zeit') paketMax = Math.max(1, Math.floor(dran.length / 2));
        if (!['ungueltig', 'zu_gross'].includes(e.code)) throw e;
        // Der Server nimmt ein Paket ganz oder gar nicht: halbieren, bis die eine schlechte Aenderung allein uebrig ist
        if (dran.length > 1) paket = Math.floor(dran.length / 2); else await ablehnen(dran[0], e.code, mit);
        continue;
      }
      const fassung = new Map(r.ergebnis.map((e) => [schluessel(e), e.fassung]));
      if (!(await buchen([...dran.map((a) => ['schlange', 'delete', a.nr]), ...[...neu].map(([k, wert]) => (wert ? ['kopie', 'neuer', { k, wert, fassung: fassung.get(k) || 0 }] : ['kopie', 'delete', k]))], () => sitzung() === mit))) return;
      paket = paketMax = Math.min(PAKET, paket * 2); streit = 0;
    }
  };
  const dateienAufraeumen = async (mit) => {
    const spaeter = wissen('dateispaeter', []), reif = spaeter.filter(([, ab]) => gehtRaus || ab < Date.now());
    if (reif.length) await buchen([['wissen', 'put', { k: 'dateispaeter', w: spaeter.filter((x) => !reif.includes(x)) }], ['wissen', 'put', { k: 'dateiweg', w: [...new Set([...wissen('dateiweg', []), ...reif.map(([id]) => id)])] }]], () => sitzung() === mit);
    for (const id of wissen('dateiweg', [])) {
      if (sitzung() !== mit) return;
      if (!dateiBenutzt(id)) await ruf('datei-weg', { id }).catch((e) => { if (e.code !== 'ungueltig') throw e; }); // keine Datei von diesem Server
      await buchen([['wissen', 'put', { k: 'dateiweg', w: wissen('dateiweg', []).filter((x) => x !== id) }]], () => sitzung() === mit);
    }
  };
  const durchlauf = async () => {
    const mit = sitzung(); if (!mit) return;
    if (!S.fluechtig) await neuLesen(); // ein anderer Tab kann inzwischen gesendet haben
    // Immer erst lesen, dann senden: sonst koennte eine offline gemachte Aenderung ueberschreiben, was inzwischen woanders geaendert oder geloescht wurde
    // Ist das Geraet voll, geht Ungesendetes trotzdem hinaus; der Server merkt, wenn sich dort etwas geaendert hat.
    let voll = null;
    try { await holen(mit); } catch (e) { if (e.code !== 'geraet') throw e; voll = e; }
    await senden(mit);
    if (voll) throw voll;
    await dateienAufraeumen(mit);
  };
  /** Ein Tab gleicht ab, die anderen warten. Haelt ein eingefrorener Tab die Sperre zu lange, wird sie uebernommen: doppelt Gesendetes erkennt der Server an der Kennung. */
  const mitSperre = async (fn) => {
    if (!navigator.locks) { await fn(); return true; }
    const steal = besetztSeit && Date.now() - besetztSeit > 60000;
    return navigator.locks.request('nala-abgleich', steal ? { steal: true } : { ifAvailable: true }, async (s) => { if (!s) { besetztSeit = besetztSeit || Date.now(); return false; } besetztSeit = 0; await fn(); return true; });
  };
  const abgleichen = (S.abgleichen = () => {
    if (!S.angemeldet()) return Promise.resolve();
    if (laufend) { nochmal = true; return laufend; }
    clearTimeout(wiederUhr);
    laufend = (async () => {
      let spaeter = 0;
      try {
        do { nochmal = false; if (!(await mitSperre(durchlauf))) spaeter = 3000; } while (nochmal && !spaeter && (M.schlange.size || wissen('dateiweg', []).length || !S.bereit()));
        if (!spaeter) { lage = null; fehlversuche = 0; }
      } catch (e) {
        if (!(e instanceof Speicherfehler)) console.warn('Abgleich', e);
        if (e.code !== 'abgemeldet') { lage = ['netz', 'zeit', 'voll', 'geraet'].includes(e.code) ? e.code : 'server'; spaeter = Math.min(300000, 4000 * 2 ** fehlversuche++); }
        else if (S.angemeldet()) spaeter = 1; // der Lauf gehoerte noch zur alten Sitzung, die neue wartet
      }
      laufend = null;
      if (spaeter) wiederUhr = setTimeout(abgleichen, spaeter);
      aendern();
    })();
    return laufend;
  });
  /** Ruhige Anzeige: {art: gesichert|sichert|offline|stoerung, text, offen} */
  S.zustand = () => {
    const offen = M.schlange.size, rest = offen > 20 ? `, noch ${L.zahlText(offen, 0)} Einträge` : '';
    if (S.fluechtig && offen) return { art: 'stoerung', text: 'Noch nicht gesichert, App bitte offen lassen', offen };
    if (lage === 'voll') return { art: 'stoerung', text: 'Server-Speicher voll, noch nicht gesichert', offen };
    if (lage === 'geraet') return { art: 'stoerung', text: 'Speicher auf diesem Gerät ist voll', offen };
    if (lage === 'netz' || !navigator.onLine) return { art: 'offline', text: offen ? `Offline, wird später gesichert${rest}` : 'Offline', offen };
    if (lage) return { art: 'offline', text: offen ? `Server antwortet nicht, wird später gesichert${rest}` : 'Server antwortet gerade nicht', offen };
    return offen ? { art: 'sichert', text: `Wird gesichert${rest}`, offen } : { art: 'gesichert', text: 'Gesichert', offen };
  };
  /** Nala-Check: gibt es ihn auf dem Server, und einen neuen starten. Das Ergebnis kommt als Eintrag in "bewertungen". */
  S.ki = () => wissen('ki') === true;
  S.bewerten = async (fotos, frage) => {
    if (!navigator.onLine) throw new Speicherfehler('Für den Nala-Check brauchst du Internet.', 'netz');
    await abgleichen(); // der Server soll den neuesten Stand kennen
    if (M.schlange.size) throw new Speicherfehler('Deine letzten Einträge sind noch nicht gesichert. Bitte gleich noch einmal versuchen.');
    const vorher = new Set(S.daten().bewertungen.map((b) => b.id)); let id;
    try { ({ id } = await ruf('bewerten', { fotos, frage: frage || undefined }, { zeit: 30000 })); }
    catch (e) {
      if (!['netz', 'zeit', 'server'].includes(e.code)) throw e;
      await abgleichen(); await abgleichen(); // laeuft er trotzdem? Dann nicht noch einmal starten, jeder Check kostet
      id = S.daten().bewertungen.find((b) => !vorher.has(b.id) && b.status === 'laeuft')?.id;
      if (!id) throw e;
      return id;
    }
    await abgleichen(); await abgleichen();
    return id;
  };
  S.abgelehnt = () => [...M.abgelehnt.values()];
  /** Abgelehnte Aenderung noch einmal schicken oder verwerfen */
  S.abgelehntLoesen = async (nr, nochmals) => {
    const a = M.abgelehnt.get(nr); if (!a) return;
    await buchen([['abgelehnt', 'delete', nr], ...(nochmals ? [['schlange', 'add', { sammlung: a.sammlung, id: a.id, wert: a.wert, mischen: a.mischen, kennung: N.neueId(), ...(a.grund !== 'geloescht' && a.basis ? { basis: a.basis } : {}) }]] : [])]);
    abgleichen();
  };

  // ---------- Anmeldung ----------
  const hinein = async (r) => { sitzungSetzen(r.sitzung); N.merker.schreiben('rausgeworfen', null); lage = null; fehlversuche = 0; try { navigator.storage?.persist?.().catch(() => {}); } catch { /* nur ein Wunsch */ } aendern(); await abgleichen(); };
  S.anmelden = async (kennwort) => hinein(await ruf('anmelden', { kennwort }, { ohneSitzung: true }));
  let unklar = null; // Kennwort eines Einrichtens, dessen Antwort nie ankam
  S.einrichten = async (code, kennwort) => {
    let r;
    try { r = await ruf('einrichten', { code, kennwort }, { ohneSitzung: true }); }
    catch (e) {
      if (['netz', 'zeit', 'server'].includes(e.code)) unklar = kennwort;
      if (e.code !== 'falsch' || unklar !== kennwort) throw e;
      try { r = await ruf('anmelden', { kennwort }, { ohneSitzung: true }); } catch { throw e; } // hatte schon geklappt
    }
    unklar = null;
    return hinein(r);
  };
  S.kennwortAendern = (alt, neu) => ruf('kennwort', { alt, neu });
  let gehtRaus = false;
  /** Loescht alles von diesem Geraet, auch Ungesendetes. Vorher fragen! */
  S.abmelden = async () => {
    if (navigator.onLine && wissen('dateiweg', []).length + wissen('dateispaeter', []).length && !M.schlange.size) { gehtRaus = true; await Promise.race([abgleichen(), new Promise((r) => setTimeout(r, 4000))]); gehtRaus = false; }
    const mit = sitzung(); N.merker.schreiben('rausgeworfen', null);
    sitzungSetzen(null); clearTimeout(wiederUhr); // zuerst hier: solange der Server nicht antwortet, soll niemand noch etwas eintragen, das gleich weg ist
    ruf('abmelden', {}, { zeit: 6000, mit }).catch(() => {}); // ohne Netz bleibt die Sitzung auf dem Server, der Schluessel ist hier aber weg
    urls.clear(); fehlt.clear(); urlsMerken(); N.merker.schreiben('entwurf', null); N.mitteilungen?.vergessen();
    await buchen(Object.keys(FAECHER).map((f) => [f, 'clear']));
    lage = null; aendern();
  };

  // ---------- Mitteilungen (js/mitteilungen.js) ----------
  const push = (tu, werte) => ruf(tu, werte, { ziel: `${SERVER}-mitteilungen`, zeit: 30000 });
  S.push = { schluessel: async () => (await push('push-schluessel')).schluessel, an: (abo, uhrzeit, probe) => push('push-an', { abo, uhrzeit, probe }), aus: (endpoint) => push('push-aus', { endpoint }) };
  /** Erkennt, ob seit dem letzten Mal neu angemeldet wurde */
  S.sitzungskuerzel = () => (sitzung() || '').slice(0, 6);

  // ---------- Dateien ----------
  const urls = new Map(); // id -> {url, bis}; url null = gibt es nicht
  const urlsMerken = () => N.merker.schreiben('dateiadressen', urls.size ? [...urls].filter(([, x]) => x.url) : null);
  const fehlt = new Set(), versucht = new Set(); let holtUrls = false, urlPause = 0;
  const urlsHolen = async () => {
    if (holtUrls || !S.angemeldet() || Date.now() < urlPause) return;
    const mit = sitzung(); holtUrls = true; await null; // alle Bilder einer Seite in einer Anfrage
    try {
      while (fehlt.size) {
        const ids = [...fehlt].slice(0, 200), r = await ruf('datei-urls', { ids }); if (sitzung() !== mit) break; // inzwischen abgemeldet
        for (const id of ids) { fehlt.delete(id); urls.set(id, r.urls[id] ? { url: r.urls[id], bis: Date.now() + 23 * 36e5 } : { url: null, bis: Date.now() + 3e5 }); }
        urlsMerken(); aendern();
      }
    } catch { urlPause = Date.now() + 15000; } finally { holtUrls = false; }
  };
  /** Adresse zum Anzeigen oder null, wenn sie erst geholt wird. Die App zeichnet dann von selbst neu. Laeuft in weniger als 2 h ab: vorsorglich erneuern. */
  S.dateiUrl = (id) => {
    const x = urls.get(id), jetzt = Date.now();
    if (!/^[0-9a-f]{32}$/.test(id)) return null;
    if (!x || x.bis - jetzt < (x.url ? 72e5 : 0)) { fehlt.add(id); urlsHolen(); }
    return x?.url && x.bis > jetzt ? x.url : null;
  };
  /** Bild liess sich nicht laden: Adresse einmal neu holen */
  S.dateiUrlKaputt = (id) => { if (!navigator.onLine || versucht.has(id)) return; versucht.add(id); urls.delete(id); fehlt.add(id); urlsHolen(); };
  const verkleinern = async (datei) => {
    if (!(/^image\//.test(datei.type) && datei.type !== 'image/gif') && !/\.(heic|heif)$/i.test(datei.name || '')) return datei;
    const url = URL.createObjectURL(datei);
    try {
      const bild = new Image();
      bild.src = url;
      await zeitgrenze(bild.decode(), 30000);
      const f = Math.min(1, 1600 / Math.max(bild.naturalWidth, bild.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bild.naturalWidth * f)); c.height = Math.max(1, Math.round(bild.naturalHeight * f));
      const k = c.getContext('2d');
      k.fillStyle = '#fff'; k.fillRect(0, 0, c.width, c.height); k.drawImage(bild, 0, 0, c.width, c.height);
      return await new Promise((ja, nein) => c.toBlob((b) => (b ? ja(b) : nein(new Error('leer'))), 'image/jpeg', 0.84));
    } catch { throw new Speicherfehler('Dieses Bildformat kann hier nicht gelesen werden. Bitte als JPEG oder PNG auswählen.'); }
    finally { URL.revokeObjectURL(url); }
  };
  S.STILLSTAND = 30000; // so lange darf beim Hochladen nichts vorangehen
  const hinauf = (url, b, signal, fortschritt) => new Promise((ja, nein) => {
    const x = new XMLHttpRequest(); let uhr;
    const wach = () => { clearTimeout(uhr); uhr = setTimeout(() => { nein(mitText('zeit')); x.abort(); }, S.STILLSTAND); };
    x.open('PUT', url); x.setRequestHeader('Content-Type', b.type);
    x.upload.onprogress = (e) => { wach(); if (e.lengthComputable) fortschritt(e.loaded / e.total); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? ja() : nein(mitText(x.status === 413 ? 'zu_gross' : 'server')));
    x.onerror = () => nein(mitText('netz'));
    x.onabort = () => nein(new Speicherfehler('Hochladen abgebrochen.', 'abgebrochen'));
    x.onloadend = () => clearTimeout(uhr);
    signal?.addEventListener('abort', () => x.abort());
    wach(); x.send(b);
  });
  /** -> {id, typ}. Braucht Internet, deshalb nicht in der Warteschlange. */
  S.hochladen = async (datei, { signal, fortschritt = () => {} } = {}) => {
    const halt = () => { if (signal?.aborted) throw new Speicherfehler('Hochladen abgebrochen.', 'abgebrochen'); };
    if (!navigator.onLine) throw new Speicherfehler('Zum Hochladen brauchst du Internet. Alles andere kannst du auch jetzt speichern.', 'netz');
    const b = await verkleinern(datei); halt();
    if (!/^image\/(jpeg|png|webp|gif)$|^application\/pdf$/.test(b.type)) throw mitText('typ');
    if (b.size > MAX_DATEI) throw new Speicherfehler('Die Datei ist größer als 20 MB.', 'zu_gross');
    if (!b.size) throw new Speicherfehler('Die Datei ist leer.');
    const { id, url } = await ruf('datei-hoch', { typ: b.type, groesse: b.size });
    try { halt(); await hinauf(url, b, signal, fortschritt); } catch (e) { S.dateiWeg(id); throw e; }
    return { id, typ: b.type };
  };
  const dateiBenutzt = (id) => { const d = S.daten(); return d.profil.fotoId === id || d.dokumente.some((x) => x.dateiId === id) || [...d.tagebuch, ...d.bewertungen].some((x) => x.fotos?.includes(id)); };
  /** Datei loeschen, sobald der Abgleich steht und kein Eintrag sie mehr benutzt. */
  S.dateiWeg = async (id) => {
    if (!/^[0-9a-f]{32}$/.test(id || '') || dateiBenutzt(id)) return;
    try { await buchen([['wissen', 'put', { k: 'dateiweg', w: [...new Set([...wissen('dateiweg', []), id])] }]]); abgleichen(); } catch { /* bleibt liegen, schadet nicht */ }
  };
  /** Dateien eines geloeschten Eintrags vormerken, falls die App zugeht, bevor "Rueckgaengig" vorbei ist */
  S.dateienSpaeterWeg = (ids) => { const l = ids.filter((id) => /^[0-9a-f]{32}$/.test(id)); return l.length ? buchen([['wissen', 'put', { k: 'dateispaeter', w: [...wissen('dateispaeter', []), ...l.map((id) => [id, Date.now() + 60000])] }]]).catch(() => {}) : null; };
  S.herunterladen = (name, text, typ) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: typ })); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };

  // ---------- Start ----------
  S.starten = async (beiAenderung) => {
    melden = beiAenderung;
    for (const [id, x] of N.merker.lesen('dateiadressen', []) || []) if (x?.bis > Date.now()) urls.set(id, x);
    try { await neuLesen(); } catch (e) { console.warn('Keine Ablage auf dem Gerät', e); S.fluechtig = true; }
    aendern();
    addEventListener('online', () => { fehlversuche = 0; abgleichen(); aendern(); });
    addEventListener('offline', aendern);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { fehlversuche = 0; urlPause = 0; abgleichen(); } });
    // Andere Tabs: neue Eintraege, An- und Abmeldung
    addEventListener('storage', (e) => {
      if (e.key !== 'nala.puls' && e.key !== 'nala.sitzung') return;
      neuLesen().catch(() => {});
      if (e.key === 'nala.sitzung') { aendern(); abgleichen(); }
    });
    setInterval(() => { if (!document.hidden) abgleichen(); }, TAKT);
    abgleichen();
  };
})();
