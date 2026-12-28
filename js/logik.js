/* Logik: reine Funktionen ohne Oberflaeche. Alle Ansichten rechnen hiermit, damit Angaben sich nie widersprechen.
   Datum = 'JJJJ-MM-TT' (Kalendertag ohne Zeitzone), Uhrzeit = 'HH:MM'. */
(() => {
  const N = ((typeof window !== 'undefined' ? window : globalThis).Nala = (typeof window !== 'undefined' ? window : globalThis).Nala || {});
  const L = (N.logik = {});
  const zwei = (n) => String(n).padStart(2, '0');

  // ---------- Kalender ----------
  L.datumGueltig = (s) => {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || '');
    if (!m || +m[1] < 1900 || +m[1] > 2200) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  };
  L.zeitGueltig = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '');
  L.heute = (d = new Date()) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
  L.jetztZeit = (d = new Date()) => `${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  // Tagesnummer in UTC: dadurch spielt die Sommerzeit keine Rolle.
  const nr = (s) => { const [j, m, t] = s.split('-').map(Number); return Date.UTC(j, m - 1, t) / 864e5; };
  const ausNr = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
  L.plusTage = (s, n) => ausNr(nr(s) + n);
  L.plusMonate = (s, n) => {
    const [j, m, t] = s.split('-').map(Number);
    const ziel = j * 12 + (m - 1) + n;
    const jahr = Math.floor(ziel / 12), monat = ziel - jahr * 12;
    const letzter = new Date(Date.UTC(jahr, monat + 1, 0)).getUTCDate();
    return `${jahr}-${zwei(monat + 1)}-${zwei(Math.min(t, letzter))}`;
  };
  L.tageBis = (von, bis) => nr(bis) - nr(von);
  L.wochentag = (s) => (new Date(nr(s) * 864e5).getUTCDay() + 6) % 7; // 0 = Montag
  L.plusIntervall = (s, anzahl, einheit) =>
    einheit === 'monate' ? L.plusMonate(s, anzahl) : L.plusTage(s, anzahl * (einheit === 'wochen' ? 7 : 1));

  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  L.MONATE = MONATE; L.TAGE = TAGE; L.MONATSNR = MONATE.map((_, i) => zwei(i + 1));
  L.datumText = (s) => (L.datumGueltig(s) ? `${+s.slice(8)}. ${MONATE[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}` : '');
  L.datumKurz = (s) => (L.datumGueltig(s) ? `${s.slice(8)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : '');
  L.relativ = (s, heute) => {
    const n = L.tageBis(heute, s);
    if (n === 0) return 'heute';
    if (n === 1) return 'morgen';
    if (n === -1) return 'gestern';
    if (n > 1 && n < 7) return `${TAGE[L.wochentag(s)]}, in ${n} Tagen`;
    if (n >= 7 && n <= 28) return `in ${n} Tagen`;
    if (n < -1 && n >= -28) return `vor ${-n} Tagen`;
    return (n < 0 ? 'seit ' : '') + L.datumText(s);
  };
  L.ueberfaelligText = (tage, datum) => (tage === -1 ? 'seit gestern fällig' : tage >= -28 ? `seit ${-tage} Tagen fällig` : `fällig seit ${L.datumText(datum)}`);
  L.intervallText = (n, einheit) => {
    const [ein, mehr] = { tage: ['Tag', 'Tage'], wochen: ['Woche', 'Wochen'], monate: ['Monat', 'Monate'] }[einheit] || ['Tag', 'Tage'];
    return n === 1 ? { Tag: 'jeden Tag', Woche: 'jede Woche', Monat: 'jeden Monat' }[ein] : `alle ${n} ${mehr}`;
  };

  // ---------- Zahlen ----------
  L.zahl = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const s = String(v ?? '').trim().replace(/\s/g, '');
    if (!s) return null;
    // 1.234,56 und 12,5 und 12.5 werden verstanden
    const t = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
    return /^-?\d+(\.\d+)?$|^-?\.\d+$/.test(t) ? Number(t) : null;
  };
  /** Geldbetrag auf Cent genau. Anders als bei L.zahl ist der Punkt vor drei Ziffern ein Tausenderpunkt: 1.250 = 1250. */
  L.geld = (v) => {
    const s = typeof v === 'string' ? v.replace(/[\s€]/g, '') : v;
    const n = L.zahl(typeof s === 'string' && /^[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
    return n === null ? null : Math.round(n * 100) / 100;
  };
  L.zahlText = (n, stellen = 1) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: stellen }).format(n);
  L.kg = (n) => `${L.zahlText(n, 2)} kg`;
  L.euro = (n) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n);

  /** Waehlbare Nummer aus einem frei getippten Feld: nur die erste, ohne Sprechzeiten oder eine zweite Nummer dahinter. '' = keine. */
  L.rufnummer = (v) => {
    const ziffern = (s) => s.replace(/\D/g, '').length;
    let s = String(v ?? '').replace(/\(0\)/g, '').replace(/^[^\d+]*/, '');
    for (const m of s.matchAll(/[a-zäöüß,;|\n(]|\s*\/\s*(?=\+|0\d\d)|\s+[–-]\s+(?=\+|0\d\d)|\s\+/gi)) if (ziffern(s.slice(0, m.index)) >= 6) { s = s.slice(0, m.index); break; }
    const n = (s[0] === '+' ? '+' : '') + s.replace(/\D/g, '');
    return ziffern(n) >= 3 && ziffern(n) <= 15 ? n : '';
  };

  // ---------- Alter ----------
  L.alter = (geb, heute) => {
    if (!L.datumGueltig(geb) || L.tageBis(geb, heute) < 0) return null;
    let monate = (+heute.slice(0, 4) - +geb.slice(0, 4)) * 12 + (+heute.slice(5, 7) - +geb.slice(5, 7));
    if (L.tageBis(L.plusMonate(geb, monate), heute) < 0) monate--;
    return { jahre: Math.floor(monate / 12), monate: monate % 12, gesamtMonate: monate, tage: L.tageBis(geb, heute) };
  };
  const mz = (n, e, m) => `${n} ${n === 1 ? e : m}`;
  L.alterText = (geb, heute, ungefaehr) => {
    const a = L.alter(geb, heute);
    if (!a) return '';
    const vor = ungefaehr ? 'etwa ' : '';
    if (a.tage < 7) return vor + mz(a.tage, 'Tag', 'Tage');
    if (a.gesamtMonate < 4) return vor + mz(Math.floor(a.tage / 7), 'Woche', 'Wochen');
    if (a.jahre === 0) return vor + mz(a.monate, 'Monat', 'Monate');
    return vor + mz(a.jahre, 'Jahr', 'Jahre') + (a.monate && !ungefaehr ? `, ${mz(a.monate, 'Monat', 'Monate')}` : '');
  };
  /** Grobe Faustregel fuer kleine und mittlere Hunde: 1 Jahr = 15, 2 Jahre = 24, danach je 5. */
  L.menschenjahre = (geb, heute) => {
    const a = L.alter(geb, heute);
    if (!a) return null;
    const j = a.gesamtMonate / 12;
    return Math.round(j < 1 ? j * 15 : j < 2 ? 15 + (j - 1) * 9 : 24 + (j - 2) * 5);
  };
  L.geburtstag = (geb, heute) => {
    if (!L.datumGueltig(geb) || L.tageBis(geb, heute) < 0) return null;
    let j = +heute.slice(0, 4) - +geb.slice(0, 4);
    if (j < 1) j = 1;
    let d = L.plusMonate(geb, j * 12);
    if (L.tageBis(heute, d) < 0) d = L.plusMonate(geb, ++j * 12);
    return { datum: d, wird: j, tage: L.tageBis(heute, d) };
  };

  // ---------- Datenmodell: Form jeder Sammlung. Auch Gelesenes und Importiertes laeuft hier durch. ----------
  const T = (max = 200) => ({ t: 'text', max });
  const D = { t: 'datum' }, Z = { t: 'zeit' }, B = { t: 'janein' };
  const Zahl = (min, max) => ({ t: 'zahl', min, max });
  const W = (...werte) => ({ t: 'wahl', werte });
  L.ZONEN = ['nacken', 'ohren', 'augen', 'zaehne', 'brust', 'bauch', 'fell', 'pfoten'];
  L.EINHEITEN = ['tage', 'wochen', 'monate'];
  L.SCHEMA = {
    profil: { name: T(60), rasse: T(80), geschlecht: W('weiblich', 'maennlich'), kastriert: W('ja', 'nein'), geburtstag: D, ungefaehr: B, farbe: T(120), groesse: Zahl(5, 130),
      chip: T(40), register: T(80), ausweis: T(60), steuer: T(60), versicherung: T(120), police: T(80), halter: T(120), telefon: T(60), notiz: T(2000),
      gewichtVon: Zahl(0.1, 150), gewichtBis: Zahl(0.1, 150), futter: T(120), kcal: Zahl(10, 900), faktor: Zahl(0.5, 5), mahlzeiten: Zahl(1, 8), fotoId: T(200) },
    termine: { art: W('tierarzt', 'impfung', 'friseur', 'training', 'betreuung', 'sonstiges'), titel: { ...T(120), pflicht: 1 }, datum: { ...D, pflicht: 1 }, zeit: Z, ort: T(200), notiz: T(4000), erledigt: B, erledigtAm: D, ergebnis: T(4000), folgeId: T(120) },
    impfungen: { name: { ...T(120), pflicht: 1 }, datum: { ...D, pflicht: 1 }, naechste: D, mittel: T(120), charge: T(60), praxis: T(120), notiz: T(2000) },
    medikamente: { name: { ...T(120), pflicht: 1 }, dosis: T(120), grund: T(200), start: { ...D, pflicht: 1 }, ende: D, alleTage: { ...Zahl(1, 365), ganz: 1 }, zeiten: { t: 'zeiten' }, pausiert: B, notiz: T(2000), frueher: { t: 'plaene' } },
    pflege: { titel: { ...T(120), pflicht: 1 }, gruppe: W('vorsorge', 'pflege'), zone: { t: 'wahl', werte: L.ZONEN }, anzahl: { ...Zahl(1, 365), ganz: 1, pflicht: 1 }, einheit: { ...W(...L.EINHEITEN), pflicht: 1 }, ab: { ...D, pflicht: 1 }, von: W(...L.MONATSNR), bis: W(...L.MONATSNR), schutz: W('ja', 'nein'), verlauf: { t: 'daten' }, mittel: T(120), notiz: T(2000) },
    gewicht: { datum: { ...D, pflicht: 1 }, kg: { ...Zahl(0.1, 150), pflicht: 1 }, notiz: T(500) },
    tagebuch: { art: { ...W('gassi', 'symptom', 'futter', 'verdauung', 'training', 'notiz'), pflicht: 1 }, datum: { ...D, pflicht: 1 }, zeit: Z, titel: T(120), text: T(4000), minuten: Zahl(0, 1440), km: Zahl(0, 200), staerke: { ...Zahl(1, 3), ganz: 1 }, fotos: { t: 'ids' } },
    befunde: { art: { ...W('allergie', 'erkrankung', 'operation', 'sonstiges'), pflicht: 1 }, name: { ...T(160), pflicht: 1 }, seit: D, vorbei: B, notiz: T(4000) },
    kontakte: { rolle: W('tierarzt', 'notdienst', 'betreuung', 'friseur', 'training', 'zucht', 'sonstiges'), name: { ...T(120), pflicht: 1 }, telefon: T(60), adresse: T(240), notiz: T(2000) },
    ausgaben: { datum: { ...D, pflicht: 1 }, betrag: { ...Zahl(0.01, 100000), pflicht: 1 }, kategorie: { ...W('tierarzt', 'futter', 'pflege', 'zubehoer', 'versicherung', 'betreuung', 'sonstiges'), pflicht: 1 }, titel: T(160) },
    dokumente: { titel: { ...T(160), pflicht: 1 }, kategorie: W('foto', 'ausweis', 'befund', 'versicherung', 'rechnung', 'sonstiges'), datum: { ...D, pflicht: 1 }, dateiId: T(200), typ: T(80), notiz: T(2000) },
    tage: { gaben: { t: 'gaben' } },
    bewertungen: { status: { ...W('laeuft', 'fertig', 'fehler'), pflicht: 1 }, am: { ...T(40), pflicht: 1 }, fotos: { t: 'ids' }, frage: T(500), gesamt: W('gut', 'beobachten', 'tierarzt', 'dringend'), kurz: T(1200), bereiche: { t: 'bereiche' }, tun: { t: 'saetze' }, grenzen: T(1000) },
  };
  L.SAMMLUNGEN = Object.keys(L.SCHEMA);
  L.MAX_FOTOS = 20;
  /** Stand eines Nala-Checks. Der Server hat hoechstens 150 s, danach kommt nichts mehr. */
  /** seit: Millisekunden, seit dieses Geraet ihn laufen sieht. Die Uhr des Geraets kann falsch gehen und zaehlt deshalb nur grob. */
  L.checkStand = (b, seit = 0, jetzt = Date.now()) => (b.status === 'laeuft' && (seit > 240000 || !(jetzt - Date.parse(b.am) < 18e5)) ? 'fehler' : b.status);
  const MAX_VERLAUF = 5000; // bei taeglicher Pflege ueber 13 Jahre
  const wert = (f, v) => {
    if (v === null || v === undefined || v === '') return undefined;
    switch (f.t) {
      case 'text': { const s = typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, f.max) : ''; return s || undefined; }
      case 'datum': return L.datumGueltig(v) ? v : undefined;
      case 'zeit': return L.zeitGueltig(v) ? v : undefined;
      case 'janein': return v === true ? true : undefined;
      case 'zahl': { const n = L.zahl(v); return n === null || n < f.min || n > f.max || (f.ganz && !Number.isInteger(n)) ? undefined : n; }
      case 'wahl': return f.werte.includes(v) ? v : undefined;
      case 'zeiten': return Array.isArray(v) ? [...new Set(v.filter(L.zeitGueltig))].sort().slice(0, 12) : undefined;
      case 'daten': return Array.isArray(v) ? [...new Set(v.filter(L.datumGueltig))].sort().slice(-MAX_VERLAUF) : undefined;
      case 'ids': return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && /^[\w.~:@+-]{1,200}$/.test(x)).slice(0, L.MAX_FOTOS) : undefined;
      case 'saetze': return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 8).map((x) => x.slice(0, 400)) : undefined;
      case 'bereiche': return Array.isArray(v) ? v.filter((x) => x && typeof x.name === 'string' && typeof x.text === 'string').slice(0, 14).map((x) => ({ name: x.name.slice(0, 60), urteil: ['gut', 'beobachten', 'auffaellig'].includes(x.urteil) ? x.urteil : 'unklar', text: x.text.slice(0, 1000) })) : undefined;
      case 'plaene': return Array.isArray(v) ? v.slice(-60).map((x) => {
        if (!x || !L.datumGueltig(x.bis) || !L.datumGueltig(x.start)) return null;
        const n = Number.isInteger(x.alleTage) && x.alleTage >= 1 && x.alleTage <= 365 ? x.alleTage : 1;
        return { bis: x.bis, start: x.start, alleTage: n, zeiten: wert({ t: 'zeiten' }, x.zeiten) || [], ...(L.datumGueltig(x.ende) ? { ende: x.ende } : {}), ...(x.pausiert === true ? { pausiert: true } : {}) };
      }).filter(Boolean) : undefined;
      case 'gaben': {
        if (typeof v !== 'object' || Array.isArray(v)) return undefined;
        const o = {};
        for (const [k, w] of Object.entries(v).slice(0, 400)) if (/^[\w.-]{1,120}$/.test(k) && (w === false || (typeof w === 'string' && w.length < 40))) o[k] = w;
        return o;
      }
    }
  };
  /** Saeubert einen Eintrag nach Schema. Gibt null zurueck, wenn ein Pflichtfeld fehlt. */
  L.pruefen = (sammlung, roh) => {
    const schema = L.SCHEMA[sammlung];
    if (!schema || !roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
    const o = {};
    for (const [k, f] of Object.entries(schema)) {
      const w = wert(f, roh[k]);
      if (w === undefined) { if (f.pflicht) return null; } else o[k] = w;
    }
    if (typeof roh.erstellt === 'number' && Number.isFinite(roh.erstellt)) o.erstellt = roh.erstellt;
    return o;
  };
  L.idGueltig = (id) => typeof id === 'string' && /^[\w-]{1,120}$/.test(id);

  // ---------- Faelligkeiten: die eine gemeinsame Quelle ----------
  const BALD = 14;
  L.status = (tage) => (tage < 0 ? 'ueberfaellig' : tage === 0 ? 'heute' : tage <= BALD ? 'bald' : 'spaeter');
  L.pflegeLetzte = (p) => (p.verlauf && p.verlauf.length ? p.verlauf[p.verlauf.length - 1] : null);
  /** Aufgabe nur in bestimmten Monaten (von/bis = '01'..'12', auch ueber den Jahreswechsel). Alle zwoelf Monate = keine Saison. */
  L.saison = (p) => (p.von && p.bis && +p.bis % 12 + 1 !== +p.von ? { von: p.von, bis: p.bis } : null);
  L.inSaison = (p, tag) => { const s = L.saison(p), m = tag.slice(5, 7); return !s || (s.von <= s.bis ? m >= s.von && m <= s.bis : m >= s.von || m <= s.bis); };
  L.saisonText = (p) => { const s = L.saison(p); return !s ? '' : s.von === s.bis ? `nur im ${MONATE[+s.von - 1]}` : `${MONATE[+s.von - 1]} bis ${MONATE[+s.bis - 1]}`; };
  /** Erster Tag der Saison, in der der Tag liegt, sonst der naechsten */
  const saisonStart = (p, tag) => { const j = +tag.slice(0, 4), m = tag.slice(5, 7); return `${j + (L.inSaison(p, tag) ? (m < p.von ? -1 : 0) : m > p.von ? 1 : 0)}-${p.von}-01`; };
  /** Ausserhalb der Saison ist Pause: Was in die Pause faellt oder vor ihr liegen blieb, ist zum naechsten Saisonstart dran. */
  L.pflegeNaechste = (p, heute) => {
    const letzte = L.pflegeLetzte(p), d = L.plusIntervall(letzte || p.ab, p.anzahl, p.einheit);
    if (!L.saison(p)) return d;
    const tag = !letzte && !L.inSaison(p, p.ab) ? saisonStart(p, p.ab) : L.inSaison(p, d) ? d : saisonStart(p, d), start = heute ? saisonStart(p, heute) : tag;
    return tag < start ? start : tag;
  };
  /** Wirkt die Gabe eine Zeit lang nach? Ausdruecklich eingestellt, sonst nur bei eindeutigem Namen. Im Zweifel nein: "Zecken-Check" schuetzt nicht. */
  L.hatSchutz = (p) => (p.schutz ? p.schutz === 'ja' : /zecke|floh|flöh/i.test(p.titel || '') && /schutz|mittel|tablette|halsband|spot|ampulle|tropfen|vorbeug|prophyla/i.test(p.titel) && !/suchen|kontroll|entfern|prüf|check|kauf|bestell/i.test(p.titel));
  /** Bis wann die letzte Gabe wirkt, unabhaengig von der Saison: {bis, aktiv}. Der Abstand gilt als Wirkdauer. */
  L.schutz = (p, heute) => {
    const letzte = L.hatSchutz(p) && (p.verlauf || []).filter((x) => x <= heute).at(-1);
    if (!letzte) return null;
    const bis = L.plusIntervall(letzte, p.anzahl, p.einheit);
    return { bis, aktiv: heute <= bis };
  };
  const gleich = (s) => (s || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
  const neuer = (a, b) => (a.datum === b.datum ? (a.erstellt || 0) - (b.erstellt || 0) : a.datum < b.datum ? -1 : 1);
  // Was in einem Impfstoff steckt: Teile mit gleichem ueblichem Abstand gehoeren zusammen. monate 0 = kein Vorschlag, dann zaehlt nur der Pass.
  // Quellen: StIKo-Vet-Leitlinie Kleintiere, Packungsbeilage Nobivac SHPPi (3 Jahre, Parainfluenza 1 Jahr), Zulassungsliste des PEI
  const IMPFTEILE = [
    { id: 'grund', monate: 36, gegen: { staupe: 'Staupe', hepatitis: 'Hepatitis', parvo: 'Parvovirose' } },
    { id: 'husten', monate: 12, gegen: { pi: 'Parainfluenza', bb: 'Bordetella', husten: '' }, vor: 'Zwingerhusten' },
    { id: 'lepto', monate: 12, gegen: { lepto: 'Leptospirose' } },
    { id: 'tollwut', monate: 0, gegen: { tollwut: 'Tollwut' } },
    { id: 'borreliose', monate: 12, gegen: { borreliose: 'Borreliose' } },
    { id: 'leishmaniose', monate: 12, gegen: { leishmaniose: 'Leishmaniose' } },
    { id: 'herpes', monate: 0, gegen: { herpes: 'Herpes' } },
  ];
  L.IMPFTEILE = IMPFTEILE.map((t) => t.id);
  const IMPFMARKE = /^(nobivac|eurican|versican|vanguard|virbagen|canigen)$/;
  const IMPFWORT = [
    [/^(staupe|distemper|cdv)/, 'staupe'], [/^(hepatit|hcc$|adenovir|cav)/, 'hepatitis'], [/^(parvo|cpv)/, 'parvo'], [/^(parainfluenza|cpiv)/, 'pi'], [/^bordet/, 'bb'],
    [/^zwingerhusten/, 'husten'], [/^(le[pb]to|stuttgarter)/, 'lepto'], [/^(toll?wut|rabies)/, 'tollwut'], [/^(borr?ell?i|lyme)/, 'borreliose'], [/^leishman/, 'leishmaniose'], [/^herpes/, 'herpes'],
  ];
  const IMPFNAME = { kc: ['pi', 'bb'], bbpi: ['pi', 'bb'], bb: ['bb'], respira: ['bb'], primodog: ['parvo'], rabisin: ['tollwut'], rabigen: ['tollwut'], merilym: ['borreliose'], letifend: ['leishmaniose'], neoleish: ['leishmaniose'], canileish: ['leishmaniose'] };
  /**
   * Impfstoffnamen, Kuerzel vom Aufkleber oder Krankheiten erkennen, z. B. "Nobivac SHPPi + L4".
   * -> null oder {kuerzel, gegen: [Krankheit], teile: [{id, name, monate, mittel}], rest}; kuerzel = es war ein Impfstoff, nicht nur die Krankheit; rest = was niemand erkannt hat
   */
  L.impfstoff = (text) => {
    const lies = (t, marke) => {
      const worte = String(t || '').toLowerCase().replace(/h\.\s?c\.\s?c\.?/g, 'hcc').replace(/\blt\.\s*(?=[a-zäöü])|\b(charge|lot)\b[^+,;]*/g, ' ').split(/[^a-z0-9äöüß]+/).filter(Boolean), g = new Set();
      let kurz = false;
      const einzeln = []; // einzelne Buchstaben gelten nur neben einem Markennamen oder einem anderen Kuerzel
      const dazu = (...x) => { kurz = true; x.forEach((y) => g.add(y)); };
      for (const w of worte) {
        if (IMPFMARKE.test(w)) { marke = true; continue; }
        const wort = IMPFWORT.find(([r]) => r.test(w));
        if (wort) { g.add(wort[1]); continue; }
        if (Object.hasOwn(IMPFNAME, w)) { dazu(...IMPFNAME[w]); continue; }
        // S oder D = Staupe, H oder A = Hepatitis, P = Parvovirose, Pi = Parainfluenza, L = Leptospirose (auch vor dem P: SHLP), T oder R = Tollwut
        const k = /^([sd](?=h?a?2?l?p))?(ha2?|h|a2?)?(l(?=p))?(p(?!i))?(pi2?)?(l\d?|lmulti)?([tr])?$/.exec(w);
        if (!k) { if (w === 'b') einzeln.push(['borreliose']); continue; }
        const x = [k[1] && 'staupe', k[2] && 'hepatitis', k[4] && 'parvo', k[5] && 'pi', (k[3] || k[6]) && 'lepto', k[7] && 'tollwut'].filter(Boolean);
        if ((k[1] && k[4]) || k[5] || /^l(\d[tr]?|multi)$/.test(w) || (w === 'lt' && worte.length === 1)) dazu(...x); else if ((w.length === 1 && w !== 'a') || w === 'lr' || w === 'lt') einzeln.push(x);
      }
      if (marke || kurz) einzeln.forEach((x) => dazu(...x));
      if (g.has('pi') || g.has('bb')) g.delete('husten');
      return { g, marke, kurz };
    };
    const { g, marke, kurz } = lies(text);
    if (!g.size) return null;
    const stuecke = String(text).split(/[+,;]| und /).map((s) => s.trim()).filter(Boolean).map((s) => ({ s, g: lies(s, marke || kurz).g }));
    const teile = IMPFTEILE.map((t) => {
      const drin = Object.keys(t.gegen).filter((k) => g.has(k)), namen = drin.map((k) => t.gegen[k]).filter(Boolean).join(', ');
      return drin.length && { id: t.id, monate: t.monate, name: t.vor ? (namen ? `${t.vor} (${namen})` : t.vor) : namen, mittel: stuecke.filter((x) => drin.some((k) => x.g.has(k))).map((x) => x.s).join(' + ') || String(text).trim() };
    }).filter(Boolean);
    const rest = stuecke.filter((x) => !x.g.size && x.s.toLowerCase().split(/\s+/).some((w) => !IMPFMARKE.test(w))).map((x) => x.s).join(', ');
    return { kuerzel: !!(marke || kurz), gegen: [...g], teile, rest };
  };
  /** Es zaehlt nur der neueste Eintrag: gleicher Name, oder alles darin ist durch spaetere Impfungen abgedeckt ("Nobivac L4" loest "Leptospirose" ab).
   *  Am selben Tag Geimpftes deckt sich nicht gegenseitig ab: Nach einer Kombi-Impfung stehen die Teile mit eigenen Terminen da, keiner darf still verschwinden. */
  L.aktuelleImpfungen = (impfungen) => {
    const namen = new Map(), gedeckt = new Map(), gilt = new Set(); // gedeckt: wogegen -> Tag der neuesten Impfung
    const decken = (x, tag) => { if (!gedeckt.has(x)) gedeckt.set(x, tag); };
    for (const i of [...impfungen].sort((a, b) => neuer(b, a))) {
      const k = gleich(i.name), g = L.impfstoff(i.name)?.gegen || [], vor = namen.get(k) || [];
      const ersetzt = vor.some((n) => n.datum > i.datum || (n.erstellt || 0) > (i.erstellt || 0) || (n.naechste || '') === (i.naechste || ''));
      if (!ersetzt && !(g.length && g.every((x) => gedeckt.get(x) > i.datum))) gilt.add(i);
      namen.set(k, [...vor, i]); g.forEach((x) => decken(x, i.datum));
      if (g.includes('pi') || g.includes('bb')) decken('husten', i.datum);
    }
    return impfungen.filter((i) => gilt.has(i));
  };
  /**
   * Alles, was ansteht: offene Termine, naechste Impfungen, Vorsorge und Pflege, Geburtstag.
   * -> [{schluessel, quelle, id, titel, datum, zeit, zone, art, tage, status}] nach Datum sortiert
   */
  L.faelligkeiten = (d, heute) => {
    const l = [];
    const dazu = (o) => { o.tage = L.tageBis(heute, o.datum); o.status = L.status(o.tage); o.schluessel = `${o.quelle}-${o.id}`; l.push(o); };
    for (const t of d.termine || []) if (!t.erledigt) dazu({ quelle: 'termine', id: t.id, titel: t.titel, datum: t.datum, zeit: t.zeit, ort: t.ort, art: t.art || 'sonstiges', zone: null });
    for (const i of L.aktuelleImpfungen(d.impfungen || [])) if (i.naechste) dazu({ quelle: 'impfungen', id: i.id, titel: `Impfung: ${i.name}`, datum: i.naechste, art: 'impfung', zone: 'nacken' });
    for (const p of d.pflege || []) dazu({ quelle: 'pflege', id: p.id, titel: p.titel, datum: L.pflegeNaechste(p, heute), art: p.gruppe || 'pflege', zone: p.zone || null, pauseBis: L.inSaison(p, heute) ? null : saisonStart(p, heute), schutz: L.schutz(p, heute) });
    const g = d.profil && L.geburtstag(d.profil.geburtstag, heute);
    if (g && !d.profil.ungefaehr) dazu({ quelle: 'profil', id: 'nala', titel: `${d.profil.name || 'Nala'} wird ${g.wird}`, datum: g.datum, art: 'geburtstag', zone: null });
    return l.sort((a, b) => a.datum.localeCompare(b.datum) || (a.zeit || '99').localeCompare(b.zeit || '99') || a.titel.localeCompare(b.titel, 'de'));
  };

  // ---------- Medikamente ----------
  L.gabeSchluessel = (medId, zeit) => `${medId}_${zeit.replace(':', '')}`;
  L.medAktivAm = (m, tag) => {
    if (m.pausiert || tag < m.start || (m.ende && tag > m.ende)) return false;
    return L.tageBis(m.start, tag) % (m.alleTage || 1) === 0;
  };
  L.medStatus = (m, heute) => (m.ende && m.ende < heute ? 'beendet' : m.pausiert ? 'pausiert' : m.start > heute ? 'geplant' : 'aktiv');
  const PLANFELDER = ['start', 'ende', 'alleTage', 'zeiten', 'pausiert'];
  const planVon = (m) => ({ start: m.start, ende: m.ende || undefined, alleTage: m.alleTage || 1, zeiten: m.zeiten?.length ? m.zeiten : ['08:00'], pausiert: m.pausiert || undefined });
  /** Aendert sich der Plan, bleibt der alte fuer die Tage bis gestern stehen. Sonst saehen gegebene Dosen im Rueckblick wie vergessen aus. */
  L.planWechsel = (alt, neu, heute) => {
    const a = planVon(alt), gestern = L.plusTage(heute, -1), frueher = alt.frueher || [];
    if (PLANFELDER.every((k) => JSON.stringify(a[k]) === JSON.stringify(planVon(neu)[k])) || a.start > gestern || frueher.at(-1)?.bis >= gestern) return { ...neu, frueher };
    // Letzter Tag rueckwirkend gesetzt: danach war nichts mehr geplant
    const bis = neu.ende && neu.ende < gestern && neu.ende >= a.start ? neu.ende : gestern;
    return { ...neu, frueher: [...frueher, { bis, ...a }] };
  };
  /** Der Plan, der an diesem Tag galt */
  L.planAm = (m, tag) => { const p = (m.frueher || []).find((x) => tag <= x.bis); return p ? { ...m, ende: undefined, pausiert: undefined, ...p } : m; };
  const minuten = (z) => +z.slice(0, 2) * 60 + +z.slice(3);
  /**
   * Gaben eines Tages: [{schluessel, med, zeit, gegeben, verpasst}].
   * Gespeicherte Gaben gehen nie verloren: passt eine nicht mehr zum Plan (Uhrzeit geaendert, pausiert ...), zaehlt sie fuer die
   * naechstgelegene offene Uhrzeit des Tages, sonst steht sie als zusaetzliche Zeile da. So wird keine Dosis doppelt gegeben.
   */
  L.gaben = (medikamente, tagDoc, tag, jetzt = null) => {
    const g = tagDoc?.gaben || {}, l = [];
    for (const m of medikamente || []) {
      const plan = L.planAm(m, tag), geplant = L.medAktivAm(plan, tag) ? (plan.zeiten?.length ? plan.zeiten : ['08:00']) : [];
      const zeilen = geplant.map((zeit) => { const schluessel = L.gabeSchluessel(m.id, zeit); return { schluessel, med: m, zeit, gegeben: g[schluessel] || null }; });
      const eigene = new Set(zeilen.map((z) => z.schluessel));
      const uebrig = Object.keys(g).filter((k) => g[k] && !eigene.has(k) && k.startsWith(m.id + '_') && /^([01]\d|2[0-3])[0-5]\d$/.test(k.slice(m.id.length + 1))).sort();
      for (const k of uebrig) {
        const r = k.slice(m.id.length + 1), zeit = `${r.slice(0, 2)}:${r.slice(2)}`;
        const ziel = zeilen.filter((z) => !z.gegeben).sort((a, b) => Math.abs(minuten(a.zeit) - minuten(zeit)) - Math.abs(minuten(b.zeit) - minuten(zeit)))[0];
        if (ziel) Object.assign(ziel, { schluessel: k, gegeben: g[k] }); else zeilen.push({ schluessel: k, med: m, zeit, gegeben: g[k], zusatz: true });
      }
      for (const z of zeilen) l.push({ ...z, verpasst: !z.gegeben && jetzt !== null && z.zeit < jetzt });
    }
    return l.sort((a, b) => a.zeit.localeCompare(b.zeit) || a.med.name.localeCompare(b.med.name, 'de'));
  };

  /** Welche Koerperstellen brauchen Aufmerksamkeit? -> { zone: Anzahl } */
  L.zonenFaellig = (faellig, gabenHeute) => {
    const z = {};
    for (const f of faellig) if (f.zone && f.tage <= 0) z[f.zone] = (z[f.zone] || 0) + 1;
    const offen = gabenHeute.filter((g) => g.verpasst).length;
    if (offen) z.brust = (z.brust || 0) + offen;
    return z;
  };

  // ---------- Gewicht und Futter ----------
  L.gewichtReihe = (gewicht) => [...(gewicht || [])].sort(neuer);
  L.letztesGewicht = (gewicht) => L.gewichtReihe(gewicht).at(-1) || null;
  /** Ruheenergiebedarf 70 * kg^0,75, mal Faktor. Uebliche Faustformel, nur Richtwert. */
  L.futter = (kg, kcal100, faktor) => {
    if (!(kg > 0) || !(faktor > 0)) return null;
    const bedarf = 70 * Math.pow(kg, 0.75) * faktor;
    return { kcal: Math.round(bedarf / 5) * 5, gramm: kcal100 > 0 ? Math.round((bedarf / kcal100) * 100 / 5) * 5 : null };
  };

  // ---------- Kalenderdatei ----------
  const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
  const falten = (z) => { // hoechstens 75 Bytes je Zeile, ohne Umlaute zu zerreissen
    let aus = '', n = 0;
    for (const c of z) { const b = new TextEncoder().encode(c).length; if (n + b > 74) { aus += '\r\n '; n = 1; } aus += c; n += b; }
    return aus;
  };
  const kompakt = (d, z) => d.replace(/-/g, '') + (z ? `T${z.replace(':', '')}00` : '');
  const stundeSpaeter = (d, z) => { const h = +z.slice(0, 2) + 1; return h < 24 ? kompakt(d, `${zwei(h)}:${z.slice(3)}`) : kompakt(L.plusTage(d, 1), `00:${z.slice(3)}`); };
  L.ics = (faellig, medikamente, heute, name = 'Nala', jetzt = new Date()) => {
    const stempel = jetzt.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const z = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nala App//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsText(name)}`];
    const ereignis = (uid, titel, zeilen, alarm, ort, text) => {
      z.push('BEGIN:VEVENT', `UID:${uid}@nala-app`, `DTSTAMP:${stempel}`, `SUMMARY:${icsText(titel)}`, ...zeilen);
      if (ort) z.push(`LOCATION:${icsText(ort)}`);
      if (text) z.push(`DESCRIPTION:${icsText(text)}`);
      z.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(titel)}`, `TRIGGER:${alarm}`, 'END:VALARM', 'END:VEVENT');
    };
    for (const f of faellig) {
      // Ueberfaelliges auf heute legen, sonst erinnert der Kalender nie daran
      // (nach 9 Uhr auf morgen, denn die Erinnerung kommt um 9)
      const tag = f.datum < heute || (f.datum === heute && ['pflege', 'impfungen'].includes(f.quelle)) ? (L.heute(jetzt) === heute && L.jetztZeit(jetzt) >= '09:00' ? L.plusTage(heute, 1) : heute) : f.datum, titel = f.quelle === 'profil' ? f.titel : `${name}: ${f.titel}`;
      if (f.zeit && f.datum >= heute) ereignis(f.schluessel, titel, [`DTSTART:${kompakt(tag, f.zeit)}`, `DTEND:${stundeSpaeter(tag, f.zeit)}`], '-PT2H', f.ort);
      else ereignis(f.schluessel, titel, [`DTSTART;VALUE=DATE:${kompakt(tag)}`, `DTEND;VALUE=DATE:${kompakt(L.plusTage(tag, 1))}`], 'PT9H', f.ort);
    }
    for (const m of medikamente || []) {
      if (m.pausiert || (m.ende && m.ende < heute)) continue;
      const n = m.alleTage || 1;
      let ab = m.start;
      if (ab < heute) ab = L.plusTage(m.start, Math.ceil(L.tageBis(m.start, heute) / n) * n);
      if (m.ende && ab > m.ende) continue;
      for (const zeit of m.zeiten?.length ? m.zeiten : ['08:00']) {
        const ende = zeit < '23:45' ? kompakt(ab, `${zwei(Math.floor((+zeit.slice(0, 2) * 60 + +zeit.slice(3) + 15) / 60))}:${zwei((+zeit.slice(3) + 15) % 60)}`) : kompakt(L.plusTage(ab, 1), '00:00');
        ereignis(`med-${L.gabeSchluessel(m.id, zeit)}`, `${name}: ${m.name}${m.dosis ? `, ${m.dosis}` : ''}`,
          [`DTSTART:${kompakt(ab, zeit)}`, `DTEND:${ende}`, `RRULE:FREQ=DAILY;INTERVAL=${n}${m.ende ? `;UNTIL=${kompakt(m.ende, '23:59')}` : ''}`], 'PT0M');
      }
    }
    z.push('END:VCALENDAR');
    return z.map(falten).join('\r\n') + '\r\n';
  };
  L.googleLink = (f, name = 'Nala') => {
    const dates = f.zeit ? `${kompakt(f.datum, f.zeit)}/${stundeSpaeter(f.datum, f.zeit)}` : `${kompakt(f.datum)}/${kompakt(L.plusTage(f.datum, 1))}`;
    const p = new URLSearchParams({ action: 'TEMPLATE', text: f.quelle === 'profil' ? f.titel : `${name}: ${f.titel}`, dates });
    if (f.ort) p.set('location', f.ort);
    return `https://calendar.google.com/calendar/render?${p}`;
  };

  // ---------- Aenderungen zusammenfuehren ----------
  const gleichwertig = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** Langer Text, den zwei Geraete geaendert haben: nichts still ueberschreiben, beide Fassungen behalten. vorher = der gemeinsame Stand davor */
  L.LANGTEXTE = ['text', 'notiz', 'ergebnis'];
  L.textMischen = (vorher, stand, neu) => {
    if (!neu || !stand || stand === (vorher || '') || neu.includes(stand)) return neu;
    if (stand.includes(neu)) return stand;
    if (vorher && stand.includes(vorher)) return stand.replace(vorher, () => neu);
    return vorher && neu.includes(vorher) ? neu.replace(vorher, () => stand) : `${stand}\n\n${neu}`;
  };
  /**
   * Wendet eine Aenderung {wert, basis, mischen} auf den aktuellen Stand an. basis = Stand, von dem die Aenderung ausging:
   * nur was sich dagegen geaendert hat, wird uebernommen. Listen (Verlauf, Fotos) werden je Element zusammengefuehrt.
   * Ist der Eintrag inzwischen geloescht (basis da, stand leer), bleibt er geloescht.
   */
  L.anwenden = (stand, a) => {
    if (!a.wert) return null;
    if (a.mischen) return { ...(stand || {}), gaben: { ...(stand?.gaben || {}), ...(a.wert.gaben || {}) } };
    // Steckbrief auf zwei Geraeten zum ersten Mal ausgefuellt: beides behalten
    if (!a.basis) return a.sammlung === 'profil' && stand ? { ...stand, ...a.wert } : a.wert;
    if (!stand) return null;
    const aus = { ...stand };
    for (const k of new Set([...Object.keys(a.basis), ...Object.keys(a.wert)])) {
      const v = a.basis[k], n = a.wert[k];
      if (gleichwertig(v, n)) continue;
      if (['verlauf', 'fotos'].includes(k)) {
        const weg = (v || []).filter((x) => !(n || []).includes(x)), l = [...new Set([...(stand[k] || []).filter((x) => !weg.includes(x)), ...(n || [])])];
        aus[k] = k === 'verlauf' ? l.sort() : l;
      } else if (n === undefined) delete aus[k];
      else if (L.LANGTEXTE.includes(k)) aus[k] = L.textMischen(v, stand[k], n);
      else aus[k] = n;
    }
    return aus;
  };
  /** Wie ein Eintrag aus einer Sicherung in den vorhandenen Stand kommt. null = nichts zu tun */
  L.einspielWert = (sammlung, vorhanden, wert) => {
    if (sammlung === 'tage') { // vorhandene Gaben bleiben, nur fehlende kommen dazu
      const neu = Object.fromEntries(Object.entries(wert.gaben || {}).filter(([k]) => !(k in (vorhanden?.gaben || {}))));
      return Object.keys(neu).length ? { mischen: true, wert: { gaben: neu } } : null;
    }
    const w = sammlung === 'profil' ? { ...vorhanden, ...wert } : sammlung === 'pflege' && vorhanden ? { ...wert, verlauf: [...new Set([...(vorhanden.verlauf || []), ...(wert.verlauf || [])])].sort() } : { ...wert };
    // Fotos und Dateien, die seitdem dazukamen, bleiben am Eintrag. Die aelteren gibt es auf dem Server nicht mehr.
    const dateien = vorhanden ? { ...Object.fromEntries(['fotoId', 'dateiId', 'typ'].filter((k) => vorhanden[k]).map((k) => [k, vorhanden[k]])), ...(vorhanden.fotos && { fotos: [...new Set([...vorhanden.fotos, ...(wert.fotos || [])])].slice(0, L.MAX_FOTOS) }) } : {};
    Object.assign(w, dateien);
    return vorhanden && Object.keys({ ...w, ...vorhanden }).every((k) => gleichwertig(w[k], vorhanden[k])) ? null : { wert: w };
  };

  // ---------- Sicherung ----------
  L.sicherung = (daten, jetzt = new Date()) => {
    const aus = {};
    for (const s of L.SAMMLUNGEN) {
      aus[s] = {};
      if (s === 'profil') { if (daten.profil) aus.profil.nala = daten.profil; continue; }
      for (const e of Array.isArray(daten[s]) ? daten[s] : Object.entries(daten[s] || {}).map(([id, o]) => ({ id, ...o }))) { const { id, ...rest } = e; aus[s][id] = rest; }
    }
    return { app: 'nala', version: 1, erstellt: jetzt.toISOString(), daten: aus };
  };
  /** -> {eintraege:[{sammlung,id,wert}], anzahl:{sammlung:n}, verworfen} oder {fehler} */
  L.sicherungLesen = (text) => {
    let j;
    try { j = JSON.parse(text); } catch { return { fehler: 'Das ist keine gültige Sicherungsdatei.' }; }
    if (!j || j.app !== 'nala' || typeof j.daten !== 'object' || !j.daten) return { fehler: 'Diese Datei stammt nicht aus der Nala-App.' };
    if (!(j.version <= 1)) return { fehler: 'Die Sicherung kommt aus einer neueren Version der App.' };
    const eintraege = [], anzahl = {};
    let verworfen = 0;
    for (const [s, docs] of Object.entries(j.daten)) {
      if (!L.SCHEMA[s] || !docs || typeof docs !== 'object') { verworfen++; continue; }
      for (const [id, roh] of Object.entries(docs)) {
        const w = L.idGueltig(id) && (s !== 'profil' || id === 'nala') && (s !== 'tage' || L.datumGueltig(id)) ? L.pruefen(s, roh) : null;
        if (!w) { verworfen++; continue; }
        eintraege.push({ sammlung: s, id, wert: w }); anzahl[s] = (anzahl[s] || 0) + 1;
      }
    }
    return eintraege.length ? { eintraege, anzahl, verworfen } : { fehler: 'In der Datei steckt kein lesbarer Eintrag.' };
  };

  // ---------- Mitteilungen aufs Handy (rechnet der Server, server/nala-mitteilungen) ----------
  L.MORGENS = '09:00';
  const NACHHOLEN = 180; // Minuten, falls der Server kurz weg war
  /** Mittel gegen Parasiten. Zaehlt nach dem Namen: Der Schalter "Anzeigen, wie lange der Schutz wirkt" darf die Erinnerung nicht abstellen. Nachsehen und Einkaufen zaehlt nicht. */
  const parasitenmittel = (p) => {
    const t = p.titel || '';
    return p.schutz === 'ja' || L.hatSchutz({ titel: t }) || /wurm|würm/i.test(t)
      || (/zecke|floh|flöh|parasit|bravecto|frontline|seresto|nexgard|simparica|advanti|scalibor|milbemax|drontal/i.test(t) && !/such|schau|guck|kontroll|entfern|prüf|check|kauf|bestell/i.test(t)
        && L.tageBis('2027-01-01', L.plusIntervall('2027-01-01', p.anzahl, p.einheit)) >= 14);
  };
  /** Wie viele Tage vorher sich etwas meldet, null = nie. So gewuenscht: nichts anderes dazunehmen.
   *  Impfung laut Impfpass 2 Wochen vorher, Tierarzt und Impftermin am Tag vorher, andere Termine, Zeckenschutz und Entwurmung am Tag selbst. Dazu kommt ohneTraining. */
  const vorlauf = (f, pflege) => {
    if (f.quelle === 'impfungen') return 14;
    if (f.quelle === 'termine') return ['tierarzt', 'impfung'].includes(f.art) ? 1 : 0;
    const p = f.quelle === 'pflege' && pflege.find((x) => x.id === f.id);
    return p && parasitenmittel(p) ? 0 : null;
  };
  const berlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  /** Impfung, die beim Eintragen schon in weniger als 2 Wochen faellig war: einmal, am Morgen nach dem Eintragen.
   *  Waren es beim Eintragen noch genau 2 Wochen, kam sie schon am selben Tag, ausser der Morgen war da vorbei. */
  const neuUndBald = (f, d, heute, morgens) => {
    if (f.quelle !== 'impfungen' || f.tage < 0 || f.tage > 13) return false;
    const seit = new Date(d.impfungen.find((x) => x.id === f.id)?.erstellt ?? NaN);
    if (Number.isNaN(+seit)) return false;
    const [tag, uhr] = berlin.format(seit).split(' ');
    return L.plusTage(tag, 1) === heute && (f.tage < 13 || minuten(uhr) >= minuten(morgens) + NACHHOLEN - 10);
  };
  /** Sieben ganze Tage ohne Training: Hinweis am Morgen danach, dann jede weitere Woche -> Text oder null.
   *  Es zaehlen Tagebucheintraege und erledigte Trainingstermine. Gab es noch nie eins, zaehlt die Zeit ab dem aeltesten Eintrag. */
  const ohneTraining = (d, heute) => {
    const letztes = [...(d.tagebuch || []).filter((x) => x.art === 'training').map((x) => x.datum), ...(d.termine || []).filter((x) => x.art === 'training' && x.erledigt).map((x) => x.erledigtAm || x.datum)].filter((x) => x <= heute).sort().at(-1);
    const anfang = [d.pflege, d.termine, d.impfungen].flatMap((l) => (l || []).map((x) => x.erstellt)).filter((x) => x > 0 && x < 8e15).sort((a, b) => a - b)[0];
    if (!letztes && !anfang) return null;
    const ohne = L.tageBis(letztes || berlin.format(new Date(anfang)).split(' ')[0], heute) - 1;
    if (!(ohne > 0) || ohne % 7) return null;
    return !letztes ? 'Noch kein Training eingetragen' : `Seit ${ohne === 7 ? 'einer Woche' : `${ohne / 7} Wochen`} kein Training eingetragen`;
  };
  /** Hoechstens eine am Tag -> [] oder [{schluessel, titel, text, dauer}]; schluessel sorgt dafuer, dass jedes Geraet sie nur einmal bekommt, dauer in Sekunden */
  L.mitteilungen = (d, heute, jetzt, morgens = L.MORGENS) => {
    const seit = minuten(jetzt) - minuten(morgens);
    if (seit < 0 || seit >= NACHHOLEN) return [];
    const l = L.faelligkeiten(d, heute).filter((f) => f.tage === vorlauf(f, d.pflege || []) || neuUndBald(f, d, heute, morgens));
    const training = ohneTraining(d, heute);
    if (!l.length && !training) return [];
    const z = l.map((f) => {
      const uhr = f.zeit ? ` um ${f.zeit} Uhr` : '';
      if (f.quelle === 'impfungen') return `${f.titel} ist ${f.tage === 14 ? 'in 2 Wochen' : f.tage > 1 ? `in ${f.tage} Tagen` : f.tage ? 'morgen' : 'heute'} fällig`;
      return f.quelle === 'pflege' ? `${f.titel} ist heute dran` : f.tage ? `Morgen${uhr}: ${f.titel}` : `${f.titel}${uhr}`;
    });
    if (training) z.push(training);
    return [{ schluessel: `morgens-${heute}`, titel: `${!l.length || l[0].tage ? 'Erinnerung' : 'Heute'} für ${d.profil?.name || 'Nala'}`, text: z.join('\n'), dauer: 6 * 3600 }];
  };

  if (typeof module !== 'undefined') module.exports = L;
})();
