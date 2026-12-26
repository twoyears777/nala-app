/* Speicher: haelt alle Eintraege. Im claude.ai-Konto (db), sonst nur auf diesem Geraet (localStorage). */
(() => {
  const N = (window.Nala = window.Nala || {});
  const L = N.logik;
  const S = (N.speicher = {
    art: 'laden',            // laden | konto | geraet
    langsam: false,          // Daten seit 10 s nicht erreichbar
    fehler: null,            // Verbindung endgueltig verloren
    downloads: null, dateien: null,
  });
  const roh = Object.fromEntries(L.SAMMLUNGEN.map((s) => [s, new Map()]));
  const geladen = new Set();
  let db = null, melden = () => {}, geplant = false, zwischen = null;

  const aendern = () => {
    zwischen = null;
    if (geplant) return;
    geplant = true;
    queueMicrotask(() => { geplant = false; melden(); });
  };

  S.bereit = () => geladen.size === L.SAMMLUNGEN.length;
  /** Alle Daten: Listen mit id, dazu profil (Objekt) und tage (nach Datum). */
  S.daten = () => {
    if (zwischen) return zwischen;
    const d = {};
    for (const s of L.SAMMLUNGEN) d[s] = [...roh[s]].map(([id, o]) => ({ ...o, id }));
    d.profil = { name: 'Nala', ...(roh.profil.get('nala') || {}) };
    d.tage = Object.fromEntries(roh.tage);
    return (zwischen = d);
  };
  S.hole = (s, id) => { const o = roh[s]?.get(id); return o ? { ...o, id } : null; };
  S.dateiUrl = (id) => '/_blob/' + encodeURIComponent(id);

  // ---------- Schreiben ----------
  const FEHLER = {
    quota_exceeded: 'Der Speicher ist voll. Lösche alte Fotos oder Dokumente.',
    invalid_argument: 'Das konnte nicht gespeichert werden. Vielleicht darfst du hier nur lesen.',
    resource_exhausted: 'Gerade zu viele Änderungen auf einmal. Bitte kurz warten.',
    revoked: 'Die Verbindung zum Speicher ist weg. Bitte die App neu öffnen.',
    not_granted: 'Die App hat hier keinen Zugriff auf den Speicher.',
  };
  class Speicherfehler extends Error {}
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));
  const reihen = new Map(); // je Dokument immer nur ein Schreibvorgang
  const nacheinander = (schluessel, fn) => {
    const p = (reihen.get(schluessel) || Promise.resolve()).catch(() => {}).then(fn);
    reihen.set(schluessel, p);
    p.catch(() => {}).finally(() => { if (reihen.get(schluessel) === p) reihen.delete(schluessel); });
    return p;
  };
  const versuche = async (fn) => {
    for (let i = 0; ; i++) {
      let uhr;
      try {
        return await Promise.race([fn(), new Promise((_, nein) => { uhr = setTimeout(() => nein({ code: 'zeit' }), 15000); })]);
      } catch (e) {
        if (e?.code === 'unavailable' && i === 0) { await warte(400 + Math.random() * 600); continue; }
        if (e?.code === 'zeit') throw new Speicherfehler('Keine Antwort vom Speicher. Bitte Verbindung prüfen und noch einmal versuchen.');
        throw new Speicherfehler(FEHLER[e?.code] || 'Speichern ist gerade nicht möglich. Bitte noch einmal versuchen.');
      } finally { clearTimeout(uhr); }
    }
  };
  const offen = (s) => {
    if (S.fehler) throw new Speicherfehler(S.fehler);
    if (!geladen.has(s)) throw new Speicherfehler('Einen Moment, deine Daten werden noch geladen.');
  };
  const geraetSichern = () => {
    if (!N.merker.schreiben('daten', L.sicherung(S.daten()))) throw new Speicherfehler('Dieser Browser erlaubt kein Speichern. Privater Modus?');
  };
  const lokal = (s, id, neu) => {
    const alt = roh[s].get(id);
    if (neu) roh[s].set(id, neu); else roh[s].delete(id);
    zwischen = null;
    try { geraetSichern(); } catch (e) { if (alt) roh[s].set(id, alt); else roh[s].delete(id); zwischen = null; throw e; }
    aendern();
  };

  /** Ganzen Eintrag schreiben. Wirft Speicherfehler mit lesbarer Meldung. */
  S.setzen = async (s, id, eintrag) => {
    offen(s);
    const w = L.pruefen(s, eintrag);
    if (!w) throw new Speicherfehler('Es fehlt eine Pflichtangabe.');
    if (s !== 'profil' && s !== 'tage' && !w.erstellt) w.erstellt = Date.now();
    if (!db) return lokal(s, id, w);
    await nacheinander(`${s}/${id}`, () => versuche(() => db.doc(`${s}/${id}`).set(w)));
  };
  S.loeschen = async (s, id) => {
    offen(s);
    if (!db) return lokal(s, id, null);
    await nacheinander(`${s}/${id}`, () => versuche(() => db.doc(`${s}/${id}`).delete()));
  };
  /** Eine Medikamentengabe abhaken. Vermischt nur dieses eine Feld, damit zwei Geraete sich nicht ueberschreiben. */
  S.gabe = async (tag, schluessel, wert) => {
    offen('tage');
    if (!db) return lokal('tage', tag, { gaben: { ...(roh.tage.get(tag)?.gaben || {}), [schluessel]: wert } });
    await nacheinander(`tage/${tag}`, () => versuche(() => {
      const ref = db.doc(`tage/${tag}`), teil = { gaben: { [schluessel]: wert } };
      return roh.tage.has(tag) ? ref.update(teil) : ref.set(teil);
    }));
  };
  S.einspielen = async (eintraege, fortschritt = () => {}) => {
    let n = 0;
    if (!db) {
      const alt = L.SAMMLUNGEN.map((s) => [s, new Map(roh[s])]);
      for (const e of eintraege) roh[e.sammlung].set(e.id, e.wert);
      zwischen = null;
      try { geraetSichern(); } catch (e) { for (const [s, m] of alt) roh[s] = m; zwischen = null; throw e; }
      aendern();
      return eintraege.length;
    }
    for (const e of eintraege) { await S.setzen(e.sammlung, e.id, e.wert); fortschritt(++n); }
    return n;
  };

  // ---------- Dateien ----------
  const verkleinern = async (datei) => {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(datei.type) && !/\.(heic|heif)$/i.test(datei.name || '')) return datei;
    const url = URL.createObjectURL(datei);
    try {
      const bild = new Image();
      bild.src = url;
      await bild.decode();
      const f = Math.min(1, 1600 / Math.max(bild.naturalWidth, bild.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(bild.naturalWidth * f); c.height = Math.round(bild.naturalHeight * f);
      const k = c.getContext('2d');
      k.fillStyle = '#fff'; k.fillRect(0, 0, c.width, c.height); k.drawImage(bild, 0, 0, c.width, c.height);
      return await new Promise((ja, nein) => c.toBlob((b) => (b ? ja(b) : nein(new Error('leer'))), 'image/jpeg', 0.84));
    } catch { throw new Speicherfehler('Dieses Bildformat kann hier nicht gelesen werden. Bitte als JPEG oder PNG auswählen.'); }
    finally { URL.revokeObjectURL(url); }
  };
  S.hochladen = async (datei) => {
    if (!S.dateien) throw new Speicherfehler('Dateien lassen sich nur in der Claude-App speichern.');
    const b = await verkleinern(datei);
    if (!/^image\/|^application\/pdf$/.test(b.type)) throw new Speicherfehler('Möglich sind Fotos und PDF-Dateien.');
    if (b.size > 32 * 1024 * 1024) throw new Speicherfehler('Die Datei ist größer als 32 MB.');
    try { const r = await S.dateien.upload(b); return { id: r.id, typ: r.contentType || b.type }; }
    catch (e) { throw new Speicherfehler(e?.code === 'unsupported_type' && e.message ? e.message : 'Hochladen hat nicht geklappt. Bitte noch einmal versuchen.'); }
  };
  /** Datei nur loeschen, wenn kein Eintrag sie mehr benutzt. */
  S.dateiWeg = async (id) => {
    if (!S.dateien || !id) return;
    const d = S.daten();
    if (d.profil.fotoId === id || d.dokumente.some((x) => x.dateiId === id) || d.tagebuch.some((x) => x.fotos?.includes(id))) return;
    try { await S.dateien.delete(id); } catch { /* bleibt liegen, schadet nicht */ }
  };
  S.herunterladen = async (name, text, typ) => {
    if (S.downloads) { await S.downloads.save({ filename: name, data: new Blob([text], { type: typ }) }); return true; }
    if (window.claude) return false;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: typ })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  };

  // ---------- Start ----------
  const geraetLesen = () => {
    const alt = N.merker.lesen('daten');
    const r = alt ? L.sicherungLesen(JSON.stringify(alt)) : null;
    return r && !r.fehler ? r.eintraege : [];
  };
  S.geraetReste = () => (S.art === 'konto' ? geraetLesen() : []);
  S.geraetLeeren = () => N.merker.schreiben('daten', null);
  const geraetStarten = () => {
    for (const e of geraetLesen()) roh[e.sammlung].set(e.id, e.wert);
    L.SAMMLUNGEN.forEach((s) => geladen.add(s));
    S.art = 'geraet'; S.langsam = false;
    aendern();
  };
  /** Ein anderer Tab hat gespeichert: Stand uebernehmen, damit keiner den anderen ueberschreibt. */
  S.geraetNeuLesen = () => { for (const x of L.SAMMLUNGEN) roh[x] = new Map(); geraetStarten(); };
  S.starten = async (beiAenderung) => {
    melden = beiAenderung;
    if (!window.claude?.use) return geraetStarten();
    const uhr = setTimeout(() => { S.langsam = true; aendern(); }, 10000);
    const nimm = (n) => window.claude.use(n).catch(() => null);
    nimm('downloads').then((x) => { S.downloads = x; aendern(); });
    nimm('assets').then((x) => { S.dateien = x; aendern(); });
    db = await nimm('db');
    if (!db) { clearTimeout(uhr); return geraetStarten(); }
    S.art = 'konto';
    for (const s of L.SAMMLUNGEN) {
      db.collection(s).onSnapshot((snap) => {
        const m = new Map();
        for (const x of snap.docs) { const w = L.pruefen(s, x.data()); if (w) m.set(x.id, w); }
        roh[s] = m;
        if (!snap.metadata.fromCache) { geladen.add(s); if (S.bereit()) { clearTimeout(uhr); S.langsam = false; } }
        aendern();
      }, (e) => { clearTimeout(uhr); S.fehler = FEHLER[e?.code] || 'Die Verbindung zum Speicher ist weg. Bitte die App neu öffnen.'; S.langsam = false; aendern(); });
    }
    aendern();
  };
})();
