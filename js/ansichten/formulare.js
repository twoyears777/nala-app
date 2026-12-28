/* Formulare: welche Felder jeder Eintrag hat, wie er gespeichert und geloescht wird. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const L = N.logik, S = N.speicher, U = N.ui, h = N.h;
  const F = (N.formulare = {});
  const heute = () => L.heute();
  const zahl = (n, l, min, max, einheit, mehr = {}) => ({ n, l, t: 'zahl', min, max, einheit, ...mehr });
  const nichtZukunft = (v) => (v && v > heute() ? 'Das Datum liegt in der Zukunft.' : '');

  N.ARTEN = {
    termine: { tierarzt: ['Tierarzt', 'herz'], impfung: ['Impftermin', 'spritze'], friseur: ['Hundefriseur', 'schere'], training: ['Training', 'stern'], betreuung: ['Betreuung', 'haus'], sonstiges: ['Sonstiges', 'kalender'] },
    tagebuch: { gassi: ['Gassi', 'gassi'], symptom: ['Symptom', 'puls'], futter: ['Futter', 'napf'], verdauung: ['Verdauung', 'tropfen'], training: ['Training', 'stern'], notiz: ['Notiz', 'notiz'] },
    befunde: { allergie: ['Allergie', 'warnung'], erkrankung: ['Erkrankung', 'puls'], operation: ['Operation', 'schere'], sonstiges: ['Sonstiges', 'notiz'] },
    kontakte: { tierarzt: ['Tierarztpraxis', 'herz'], notdienst: ['Notdienst', 'notfall'], betreuung: ['Betreuung', 'haus'], friseur: ['Hundefriseur', 'schere'], training: ['Hundeschule', 'stern'], zucht: ['Zucht oder Herkunft', 'pfote'], sonstiges: ['Sonstiges', 'person'] },
    ausgaben: { tierarzt: ['Tierarzt', 'herz'], futter: ['Futter', 'napf'], pflege: ['Pflege', 'buerste'], zubehoer: ['Zubehör', 'marke'], versicherung: ['Versicherung & Steuer', 'schild'], betreuung: ['Betreuung & Training', 'haus'], sonstiges: ['Sonstiges', 'euro'] },
    dokumente: { foto: ['Foto', 'bild'], ausweis: ['Ausweis & Impfpass', 'schild'], befund: ['Befund', 'puls'], versicherung: ['Versicherung', 'schild'], rechnung: ['Rechnung', 'euro'], sonstiges: ['Sonstiges', 'datei'] },
    zonen: { nacken: ['Nacken', 'spritze'], ohren: ['Ohren', 'ohr'], augen: ['Augen', 'auge'], zaehne: ['Zähne', 'zahn'], brust: ['Herz', 'herz'], bauch: ['Bauch', 'waage'], fell: ['Fell', 'buerste'], pfoten: ['Pfoten', 'pfote'] },
    staerke: { 1: 'leicht', 2: 'mittel', 3: 'stark' },
  };
  N.art = (gruppe, wert) => N.ARTEN[gruppe][wert] || N.ARTEN[gruppe].sonstiges || ['', 'pfote'];
  // Hundefriseur und Gassi braucht Nala nicht: nicht mehr waehlbar, aeltere Eintraege bleiben lesbar und aenderbar
  const ENTFALLEN = ['friseur', 'gassi'];
  const optionen = (g, jetzt) => Object.entries(N.ARTEN[g]).filter(([k]) => !ENTFALLEN.includes(k) || k === jetzt).map(([k, [t, s]]) => [k, t, s]);

  // ---------- Loeschen mit Rueckgaengig ----------
  /** mit: weitere Eintraege [[sammlung, id]], die zusammen verschwinden und zusammen zurueckkommen */
  N.entfernen = async (sammlung, id, was, mit = []) => {
    const alle = [[sammlung, id], ...mit].map(([s, i]) => { const { id: _, ...wert } = S.hole(s, i) || {}; return S.hole(s, i) && { s, id: i, wert }; }).filter(Boolean);
    if (!alle.length) return;
    await S.schreiben(alle.map((x) => ({ ...x, wert: null })));
    N.ton('geloescht');
    const dateien = alle.flatMap((x) => [x.wert.dateiId, ...(x.wert.fotos || [])]).filter(Boolean);
    S.dateienSpaeterWeg(dateien);
    setTimeout(() => U.meldung(`${was} gelöscht.`, { aktion: { text: 'Rückgängig', fn: () => S.schreiben(alle) }, ende: () => dateien.forEach((d) => S.dateiWeg(d)) }), 0);
  };
  const melden = (text, mehr) => { N.ton('gespeichert'); setTimeout(() => U.meldung(text, mehr), 0); };
  const weg = (was) => new S.Fehler(`${was} wurde inzwischen auf einem anderen Gerät gelöscht.`, 'geloescht');

  // ---------- Kosten eines Termins ----------
  const kostenId = (id) => `termin-${id}`.slice(0, 120);
  N.terminKosten = (id) => S.hole('ausgaben', kostenId(id));
  /** Aenderung an der Ausgabe zum Termin: 0 oder leer heisst keine Kosten */
  const kostenSetzen = (id, t, betrag) => {
    const { id: _, ...da } = N.terminKosten(id) || {};
    if (!betrag) return da.betrag ? [{ s: 'ausgaben', id: kostenId(id), wert: null }] : [];
    return [{ s: 'ausgaben', id: kostenId(id), wert: { kategorie: { friseur: 'pflege', training: 'betreuung', betreuung: 'betreuung', sonstiges: 'sonstiges' }[t.art] || 'tierarzt', titel: t.titel, datum: t.erledigtAm || t.datum, ...da, betrag } }];
  };
  /** Was passiert mit eingetragenen Kosten? -> 'behalten' | 'weg' | null (abgebrochen) */
  N.kostenFrage = async (id, titel) => {
    const k = N.terminKosten(id);
    if (!k) return 'behalten';
    return U.wahl({ titel, text: `Zu diesem Termin sind ${L.euro(k.betrag)} bei den Ausgaben eingetragen. Was soll damit passieren?`, knoepfe: [['weg', 'Mit entfernen'], ['behalten', 'Kosten behalten', 'haupt']] });
  };

  /** Einheitlicher Weg fuer neu und aendern */
  const oeffne = (typ, sammlung, was, id, vorgabe, bau) => {
    if (!S.bereit()) { U.meldung('Einen Moment, deine Daten werden noch geladen.'); return null; }
    const { __entwurf, __urspr, __neu, ...vor } = vorgabe || {};
    if (__neu && S.hole(sammlung, __neu)) return null; // Entwurf ist schon gespeichert, nicht doppelt anlegen
    const alt = id ? S.hole(sammlung, id) : null;
    if (id && !alt) { U.meldung(__entwurf ? 'Dein Entwurf gehörte zu einem Eintrag, den es nicht mehr gibt.' : 'Diesen Eintrag gibt es nicht mehr.'); return null; }
    const neueId = id || __neu || N.neueId();
    const d = bau(alt), grund = { ...d.standard, ...(alt || {}), ...(d.ausAlt?.(alt) || {}) };
    return U.formular({
      typ, id, neu: neueId, sammlung, titel: alt ? `${was} bearbeiten` : d.neuTitel || `${was} eintragen`, felder: d.felder, hinweis: d.hinweis, fokus: d.fokus, knopf: d.knopf,
      werte: { ...grund, ...vor }, urspr: __urspr || grund, beruehrt: !!__entwurf,
      speichern: async (w, geaendert, alsNeu) => {
        // Beim Speichern frisch lesen und nur die geaenderten Felder einmischen: ein anderes Geraet kann inzwischen gespeichert haben
        const frisch = alt && S.hole(sammlung, id);
        if (alt && !frisch && !alsNeu) throw weg(`Dieser Eintrag (${was})`);
        const { id: _, ...rest } = frisch || alt || {}, roh = alt ? { ...rest, ...geaendert } : w;
        if (alt && geaendert.fotos) roh.fotos = L.anwenden({ fotos: rest.fotos }, { basis: { fotos: (__urspr || grund).fotos }, wert: { fotos: geaendert.fotos } }).fotos; // Foto vom anderen Geraet behalten
        if (alt) for (const k of L.LANGTEXTE) if (geaendert[k]) roh[k] = L.textMischen((__urspr || grund)[k], rest[k], geaendert[k]); // Text vom anderen Geraet auch
        const wert = d.umwandeln ? d.umwandeln(roh, frisch || alt, geaendert) : roh;
        await S.schreiben([{ s: sammlung, id: neueId, wert }, ...(d.dazu?.(neueId, wert, geaendert) || [])]);
        if (d.danach) d.danach(neueId, wert); else melden(`${was} gespeichert.`);
      },
      loeschen: alt && (async () => {
        const k = sammlung === 'termine' ? await N.kostenFrage(id, 'Termin löschen') : 'behalten';
        return k === null ? false : N.entfernen(sammlung, id, was, k === 'weg' ? [['ausgaben', kostenId(id)]] : []);
      }),
    });
  };

  F.termin = (id, v) => oeffne('termin', 'termine', 'Termin', id, v, (alt) => ({
    neuTitel: 'Neuer Termin', fokus: 'titel', standard: { art: 'tierarzt', datum: heute() },
    ausAlt: (a) => (a?.erledigt ? { kosten: N.terminKosten(a.id)?.betrag ?? '', erledigtAm: a.erledigtAm || a.datum } : {}),
    felder: [
      { n: 'art', l: 'Art', t: 'knoepfe', pflicht: true, optionen: optionen('termine', alt?.art) },
      { n: 'titel', l: 'Worum geht es?', t: 'text', pflicht: true, platz: 'z. B. Jahresuntersuchung', vorschlaege: ['Kontrolle', 'Jahresuntersuchung', 'Impfung', 'Zahnreinigung'] },
      { n: 'datum', l: 'Datum', t: 'datum', pflicht: true, halb: true },
      { n: 'zeit', l: 'Uhrzeit', t: 'zeit', halb: true },
      { n: 'ort', l: 'Ort', t: 'text', vorschlaege: S.daten().kontakte.filter((k) => ['tierarzt', 'betreuung', 'training'].includes(k.rolle)).slice(0, 4).map((k) => k.name) },
      { n: 'notiz', l: 'Notiz', t: 'lang', platz: 'Fragen an die Praxis, mitnehmen …' },
      { n: 'erledigtAm', l: 'Erledigt am', t: 'datum', pflicht: true, wenn: () => !!alt?.erledigt, pruefe: nichtZukunft },
      { n: 'ergebnis', l: 'Ergebnis', t: 'lang', wenn: () => !!alt?.erledigt },
      zahl('kosten', 'Kosten', 0, 100000, '€', { geld: true, platz: '0,00', wenn: () => !!alt?.erledigt }),
    ],
    dazu: (tid, t, g) => {
      const k = N.terminKosten(tid), mit = 'erledigtAm' in g && k && k.datum === (alt.erledigtAm || alt.datum); // Datum der Kosten geht mit
      const um = k && 'titel' in g && k.titel === alt.titel; // Name auch, solange ihn niemand bei den Ausgaben geaendert hat
      const l = 'kosten' in g || mit || um ? kostenSetzen(tid, t, 'kosten' in g ? g.kosten : k.betrag) : [];
      return l.map((x) => (x.wert ? { ...x, wert: { ...x.wert, ...(mit && { datum: t.erledigtAm }), ...(um && { titel: t.titel }) } } : x));
    },
    danach: (nid, w) => {
      const kommt = !w.erledigt && w.datum >= heute();
      melden(kommt ? `Termin gespeichert: ${L.relativ(w.datum, heute())}.` : 'Termin gespeichert.', kommt ? { aktion: { text: 'In den Kalender', fn: () => N.tu.kalenderEiner({ dataset: { schluessel: `termine-${nid}` } }) } } : {});
    },
  }));

  F.terminFertig = (id, v) => {
    const t = S.hole('termine', id), { __entwurf, __urspr, ...vor } = v || {};
    if (!t || (__entwurf && t.erledigt)) { U.meldung('Diesen Termin gibt es nicht mehr oder er ist schon erledigt.'); return null; }
    const folge = t.folgeId && S.hole('termine', t.folgeId), grund = { erledigtAm: t.datum <= heute() ? t.datum : heute(), ergebnis: t.ergebnis || '', kosten: N.terminKosten(id)?.betrag ?? '' };
    return U.formular({
      typ: 'terminFertig', id, sammlung: 'termine', titel: `${t.titel}: erledigt`, knopf: 'Als erledigt speichern',
      werte: { ...grund, ...vor }, urspr: __urspr || grund, beruehrt: !!__entwurf,
      hinweis: folge && `Folgetermin steht schon im Kalender: ${folge.titel} am ${L.datumText(folge.datum)}.`,
      felder: [
        { n: 'erledigtAm', l: 'Erledigt am', t: 'datum', pflicht: true, pruefe: nichtZukunft },
        { n: 'ergebnis', l: 'Was kam heraus?', t: 'lang', platz: 'Befund, Empfehlung, nächste Schritte' },
        zahl('kosten', 'Kosten', 0, 100000, '€', { geld: true, platz: '0,00', hilfe: 'Landet automatisch bei den Ausgaben.' }),
        ...(folge ? [] : [{ n: 'folge', l: 'Folgetermin', t: 'datum', pruefe: (x, w) => (x && w.erledigtAm && x <= w.erledigtAm ? 'Muss nach diesem Termin liegen.' : ''), schnell: [['in 2 Wochen', (w) => L.plusTage(w.erledigtAm || heute(), 14)], ['in 6 Monaten', (w) => L.plusMonate(w.erledigtAm || heute(), 6)], ['in 1 Jahr', (w) => L.plusMonate(w.erledigtAm || heute(), 12)]] }]),
      ],
      speichern: async (w, geaendert, alsNeu) => {
        const { id: _, ...rest } = S.hole('termine', id) || (alsNeu ? t : {});
        if (!rest.titel) throw weg('Dieser Termin');
        const schonDa = rest.folgeId && S.hole('termine', rest.folgeId), fest = `folge-${id}`.slice(0, 120); // feste Kennung: Haken zwei Geraete denselben Termin ab, bleibt es bei einem Folgetermin
        const folgeId = w.folge && !schonDa ? (S.hole('termine', fest) ? N.neueId() : fest) : rest.folgeId;
        const neu = { ...rest, erledigt: true, erledigtAm: w.erledigtAm, ergebnis: 'ergebnis' in geaendert ? L.textMischen((__urspr || grund).ergebnis, rest.ergebnis, w.ergebnis) : rest.ergebnis, folgeId };
        await S.schreiben([
          { s: 'termine', id, wert: neu }, ...kostenSetzen(id, neu, w.kosten),
          ...(w.folge && !schonDa ? [{ s: 'termine', id: folgeId, wert: { art: rest.art, titel: rest.titel, ort: rest.ort, datum: w.folge } }] : []),
        ]);
        N.freude();
        setTimeout(() => U.meldung(w.folge && schonDa ? `Termin erledigt. Den Folgetermin am ${L.datumText(schonDa.datum)} gab es schon.` : 'Termin erledigt.', rest.art === 'impfung' ? { aktion: { text: 'Impfung eintragen', fn: () => F.impfung(null, { datum: w.erledigtAm }) } } : {}), 0);
      },
    });
  };

  F.impfung = (id, v) => {
    const auto = {}; // vorgeschlagene Termine: solange sie niemand aendert, rechnen sie mit Impfstoff und Datum mit
    const teile = (w) => (id ? [] : L.impfstoff(w.name)?.teile || []), feld = (t) => `naechste_${t}`;
    const folgen = (w) => {
      const neu = { erkannt: '' };
      for (const t of teile(w)) {
        const f = feld(t.id), da = w[f] ?? (teile(w).length === 1 ? w.naechste : undefined);
        if (da === undefined || da === '' ? !(f in auto) || da === auto[f] : da === auto[f]) auto[f] = neu[f] = t.monate && L.datumGueltig(w.datum) ? L.plusMonate(w.datum, t.monate) : '';
        else neu[f] = da;
      }
      if (!id) neu.naechste = w.naechste || '';
      return neu;
    };
    const erkannt = (w) => {
      const e = L.impfstoff(w.name);
      if (!e || (!e.kuerzel && e.teile.length < 2 && id)) return '';
      const alle = e.teile.map((t) => t.name), abstand = (t) => (t.monate ? `üblich ${t.monate === 12 ? 'jedes Jahr' : `alle ${t.monate / 12} Jahre`}` : 'Abstand steht im Pass');
      return h`${!id && e.rest && h`<p><b>„${e.rest}“ kennt die App nicht.</b> Ist das auch eine Impfung, trag sie bitte einzeln ein.</p>`}<b>${N.symbol('haken')} ${e.kuerzel ? 'Erkannt. Schützt gegen:' : 'Erkannt:'}</b><ul>${e.teile.map((t) => h`<li>${t.name}<small>${abstand(t)}</small></li>`)}</ul>${!id && h`<p>${alle.length > 1 ? 'Die App legt dafür getrennte Einträge an. ' : ''}${e.teile.some((t) => t.monate) ? 'Das Datum unten ist ein Vorschlag. Steht im Impfpass bei „Gültig bis“ etwas anderes, nimm das aus dem Pass.' : 'Nimm das Datum, das im Impfpass bei „Gültig bis“ steht.'}</p>`}`;
    };
    const danachImpfung = (x, w) => (x && w.datum && x <= w.datum ? 'Muss nach dem Impfdatum liegen.' : '');
    const schnell = [['+ 1 Jahr', (w) => w.datum && L.plusMonate(w.datum, 12)], ['+ 3 Jahre', (w) => w.datum && L.plusMonate(w.datum, 36)]];
    const { __entwurf } = v || {};
    if (!id && v?.name && !__entwurf) v = { ...v, ...folgen({ datum: heute(), ...v }) };
    // Entwurf: Was noch genau dem Vorschlag entspricht, rechnet weiter mit
    if (__entwurf) for (const t of teile(v)) { const x = t.monate && L.datumGueltig(v.datum) ? L.plusMonate(v.datum, t.monate) : ''; if ((v[feld(t.id)] || '') === x) auto[feld(t.id)] = x; }
    let weitere = [];
    return oeffne('impfung', 'impfungen', 'Impfung', id, v, () => ({
      fokus: 'name', standard: { datum: heute() },
      hinweis: 'Bei der allerersten Impfung ist die zweite oft schon nach 3 bis 4 Wochen dran. Es gilt, was im Impfpass steht oder die Praxis sagt.',
      felder: [
        { n: 'name', l: 'Impfstoff oder Impfung', t: 'text', pflicht: true, platz: 'z. B. Nobivac SHPPi', vorschlaege: ['Staupe, Hepatitis, Parvovirose', 'Leptospirose', 'Tollwut', 'Zwingerhusten', 'Borreliose'], hilfe: 'Schreib einfach ab, was auf dem Aufkleber im Impfpass steht.', danach: folgen },
        { n: 'erkannt', t: 'info', inhalt: erkannt },
        { n: 'datum', l: 'Geimpft am', t: 'datum', pflicht: true, pruefe: nichtZukunft, danach: folgen },
        { n: 'naechste', l: 'Nächste fällig', t: 'datum', wenn: (w) => !teile(w).length, pruefe: danachImpfung, schnell },
        ...L.IMPFTEILE.map((t) => ({ n: feld(t), l: (w) => { const l = teile(w), x = l.find((y) => y.id === t); return x && l.length > 1 ? `${x.name}: nächste fällig` : 'Nächste fällig'; }, t: 'datum', wenn: (w) => teile(w).some((x) => x.id === t), pruefe: danachImpfung, schnell })),
        { n: 'mittel', l: 'Impfstoff', t: 'text', halb: true, wenn: (w) => !!id || !L.impfstoff(w.name)?.kuerzel }, { n: 'charge', l: 'Chargennummer', t: 'text', halb: true, hilfe: 'Auf dem Aufkleber hinter „Lot“.' },
        { n: 'praxis', l: 'Praxis', t: 'text', vorschlaege: S.daten().kontakte.filter((k) => k.rolle === 'tierarzt').slice(0, 3).map((k) => k.name) },
        { n: 'notiz', l: 'Notiz', t: 'lang', platz: 'z. B. Verträglichkeit' },
      ],
      // Neu und erkannt: je Teil ein eigener Eintrag mit eigenem Termin
      umwandeln: (w, alt) => {
        if (alt) return w;
        const e = L.impfstoff(w.name), grund = Object.fromEntries(Object.entries(w).filter(([k]) => !k.startsWith('naechste_')));
        if (!e) { weitere = []; return grund; }
        const ganz = e.rest && (e.kuerzel || e.teile.length > 1) ? w.name : ''; // Nicht Erkanntes darf nicht verschwinden
        const alle = e.teile.map((t) => ({ ...grund, name: e.kuerzel || e.teile.length > 1 ? t.name : w.name, mittel: ganz ? [w.mittel, ganz].filter(Boolean).join(', ') : e.kuerzel ? t.mittel : w.mittel, naechste: w[feld(t.id)] }));
        weitere = alle.slice(1);
        return alle[0];
      },
      dazu: (nid) => weitere.map((wert, i) => ({ s: 'impfungen', id: `${nid}-${i + 2}`, wert })),
      danach: (_, w) => {
        const alle = [w, ...weitere], ohne = alle.filter((x) => !x.naechste);
        melden(`${alle.length > 1 ? `${alle.length} Impfungen` : 'Impfung'} gespeichert.${ohne.length ? ` Ohne „Nächste fällig“ erinnert die App nicht${alle.length > 1 ? ` an: ${ohne.map((x) => x.name).join(', ')}` : ' daran'}.` : ''}`);
      },
    }));
  };

  F.medikament = (id, v) => oeffne('medikament', 'medikamente', 'Medikament', id, v, () => ({
    fokus: 'name', standard: { start: heute(), alleTage: 1, zeiten: ['08:00'] },
    hinweis: 'Trag Dosis und Dauer so ein, wie die Praxis sie verordnet hat.',
    felder: [
      { n: 'name', l: 'Name', t: 'text', pflicht: true },
      { n: 'dosis', l: 'Dosis', t: 'text', platz: 'z. B. 1/2 Tablette', halb: true }, { n: 'grund', l: 'Wofür', t: 'text', halb: true },
      zahl('alleTage', 'Alle wie viele Tage?', 1, 365, 'Tage', { pflicht: true, ganz: true, hilfe: '1 bedeutet täglich, 2 jeden zweiten Tag.' }),
      { n: 'zeiten', l: 'Uhrzeiten', t: 'zeiten', pflicht: true },
      { n: 'start', l: 'Beginn', t: 'datum', pflicht: true, halb: true },
      { n: 'ende', l: 'Letzter Tag', t: 'datum', halb: true, hilfe: 'Leer bei Dauermedikamenten.', pruefe: (x, w) => (x && w.start && x < w.start ? 'Liegt vor dem Beginn.' : '') },
      { n: 'pausiert', l: 'Pausiert', t: 'schalter' },
      { n: 'notiz', l: 'Notiz', t: 'lang', platz: 'z. B. mit Futter geben' },
    ],
    umwandeln: (w, alt) => (alt ? L.planWechsel(alt, w, heute()) : w),
  }));

  const monate = L.MONATE.map((m, i) => [L.MONATSNR[i], m]), SAISON = ['03', '11']; // Vorschlag: Hauptzeit der Zecken
  F.pflege = (id, v) => oeffne('pflege', 'pflege', 'Aufgabe', id, v, (alt) => ({
    neuTitel: 'Neue Pflege-Aufgabe', fokus: 'titel', standard: { gruppe: 'pflege', anzahl: 1, einheit: 'wochen', zone: '' },
    ausAlt: (a) => ({ schutz: !!a && L.hatSchutz(a), jahr: a && L.saison(a) ? 'saison' : 'ganz', von: a?.von || SAISON[0], bis: a?.bis || SAISON[1] }),
    felder: [
      { n: 'titel', l: 'Was ist zu tun?', t: 'text', pflicht: true, platz: 'z. B. Krallen kontrollieren' },
      { n: 'gruppe', l: 'Bereich', t: 'knoepfe', pflicht: true, optionen: [['pflege', 'Pflege', 'buerste'], ['vorsorge', 'Vorsorge', 'schild']] },
      zahl('anzahl', 'Alle', 1, 365, '', { pflicht: true, ganz: true, halb: true }),
      { n: 'einheit', l: 'Zeitraum', t: 'wahl', pflicht: true, halb: true, optionen: [['tage', 'Tage'], ['wochen', 'Wochen'], ['monate', 'Monate']] },
      { n: 'jahr', l: 'Wann im Jahr?', t: 'knoepfe', pflicht: true, optionen: [['ganz', 'Ganzjährig'], ['saison', 'Nur bestimmte Monate']] },
      { n: 'von', l: 'Von', t: 'wahl', pflicht: true, halb: true, wenn: (w) => w.jahr === 'saison', optionen: monate },
      { n: 'bis', l: 'Bis Ende', t: 'wahl', pflicht: true, halb: true, wenn: (w) => w.jahr === 'saison', optionen: monate, hilfe: 'Danach ist Pause bis zum nächsten Start.' },
      alt && { n: 'schutz', l: 'Anzeigen, wie lange der Schutz wirkt', t: 'schalter', hilfe: 'Für Mittel wie den Zeckenschutz. Gerechnet wird ab der letzten Gabe mit dem Abstand oben. Wie lange dein Mittel wirklich wirkt, steht auf der Packung. Änderst du den Abstand, gilt er auch für die letzte Gabe.' },
      alt && L.pflegeLetzte(alt)
        ? { n: 'letzte', l: 'Außerdem gemacht am', t: 'datum', hilfe: `Zuletzt am ${L.datumText(L.pflegeLetzte(alt))}. Ein Datum hier kommt zum Verlauf dazu. Entfernen kannst du einen Tag im Tagebuch.`, pruefe: nichtZukunft }
        : { n: 'letzte', l: 'Zuletzt gemacht', t: 'datum', hilfe: 'Leer lassen, wenn du es nicht weißt. Dann zählt die Zeit ab ' + (alt ? L.datumText(alt.ab) : 'heute') + '.', pruefe: nichtZukunft },
      { n: 'zone', l: 'Stelle an Nala', t: 'wahl', optionen: optionen('zonen'), hilfe: 'Dort leuchtet der Punkt am 3D-Modell, wenn es fällig ist.' },
      { n: 'mittel', l: 'Mittel oder Produkt', t: 'text' },
      { n: 'notiz', l: 'Notiz', t: 'lang' },
    ].filter(Boolean),
    // Beim Umbenennen bleibt an, was an war
    umwandeln: ({ letzte, jahr, von, bis, schutz, ...o }, da) => ({ ...o, schutz: typeof schutz === 'boolean' ? (schutz ? 'ja' : 'nein') : schutz || (da && L.hatSchutz(da) ? 'ja' : undefined), ...((jahr || (von && bis && 'saison')) === 'saison' ? { von: von || SAISON[0], bis: bis || SAISON[1] } : {}), verlauf: [...new Set([...(da?.verlauf || []), ...(letzte ? [letzte] : [])])].sort(), ab: da?.ab || heute() }),
  }));

  F.gewicht = (id, v) => {
    const letztes = L.letztesGewicht(S.daten().gewicht);
    return oeffne('gewicht', 'gewicht', 'Gewicht', id, v, () => ({
      fokus: 'kg', standard: { datum: heute() },
      felder: [
        zahl('kg', 'Gewicht', 0.1, 150, 'kg', { pflicht: true, platz: letztes ? L.zahlText(letztes.kg, 2) : '0,0', hilfe: letztes && !id ? `Zuletzt ${L.kg(letztes.kg)} am ${L.datumKurz(letztes.datum)}` : '' }),
        { n: 'datum', l: 'Gewogen am', t: 'datum', pflicht: true, pruefe: nichtZukunft },
        { n: 'notiz', l: 'Notiz', t: 'text' },
      ],
      danach: (nid, w) => {
        const r = L.gewichtReihe(S.daten().gewicht.filter((x) => x.id !== nid)).filter((x) => x.datum <= w.datum).at(-1);
        const d = r ? Math.round((w.kg - r.kg) * 100) / 100 : 0;
        melden(d ? `Gewicht gespeichert: ${L.zahlText(Math.abs(d), 2)} kg ${d > 0 ? 'mehr' : 'weniger'} als beim letzten Mal.` : 'Gewicht gespeichert.');
      },
    }));
  };

  F.tagebuch = (id, v) => {
    const ist = (...a) => (w) => a.includes(w.art);
    return oeffne('tagebuch', 'tagebuch', 'Eintrag', id, v, (alt) => ({
      neuTitel: 'Tagebucheintrag',
      standard: { art: 'notiz', datum: heute(), zeit: '', staerke: 1 },
      felder: [
        { n: 'art', l: 'Art', t: 'knoepfe', pflicht: true, optionen: optionen('tagebuch', alt?.art) },
        { n: 'titel', l: 'Was ist dir aufgefallen?', t: 'text', pflicht: true, wenn: ist('symptom'), vorschlaege: ['Durchfall', 'Erbrechen', 'Juckreiz', 'Lahmheit', 'Husten', 'Appetitlos', 'Müde'] },
        { n: 'staerke', l: 'Wie stark?', t: 'knoepfe', wenn: ist('symptom'), optionen: [[1, 'Leicht'], [2, 'Mittel'], [3, 'Stark']] },
        zahl('minuten', 'Dauer', 0, 1440, 'Min.', { halb: true, wenn: ist('gassi', 'training') }),
        zahl('km', 'Strecke', 0, 200, 'km', { halb: true, wenn: ist('gassi') }),
        { n: 'text', l: 'Notiz', t: 'lang' },
        { n: 'datum', l: 'Datum', t: 'datum', pflicht: true, halb: true, pruefe: nichtZukunft }, { n: 'zeit', l: 'Uhrzeit', t: 'zeit', halb: true, hilfe: id ? '' : 'Leer: jetzt.' },
        { n: 'fotos', l: 'Fotos', t: 'fotos' },
      ],
      umwandeln: (w, alt) => {
        const o = { ...w, staerke: w.art === 'symptom' ? Number(w.staerke) || 1 : undefined };
        if (!alt && !o.zeit && o.datum === heute()) o.zeit = L.jetztZeit(); // Zeit erst beim Speichern stempeln
        if (w.art !== 'symptom') delete o.titel;
        if (w.art !== 'gassi') delete o.km;
        if (!['gassi', 'training'].includes(w.art)) delete o.minuten;
        return o;
      },
    }));
  };

  F.befund = (id, v) => oeffne('befund', 'befunde', 'Befund', id, v, () => ({
    neuTitel: 'Allergie oder Erkrankung', fokus: 'name', standard: { art: 'allergie' },
    felder: [
      { n: 'art', l: 'Art', t: 'knoepfe', pflicht: true, optionen: optionen('befunde') },
      { n: 'name', l: 'Bezeichnung', t: 'text', pflicht: true, platz: 'z. B. Huhn, Arthrose' },
      { n: 'seit', l: 'Seit', t: 'datum', pruefe: nichtZukunft },
      { n: 'vorbei', l: 'Ausgeheilt oder nicht mehr aktuell', t: 'schalter' },
      { n: 'notiz', l: 'Notiz', t: 'lang', platz: 'Auslöser, Behandlung, worauf achten' },
    ],
  }));

  F.kontakt = (id, v) => oeffne('kontakt', 'kontakte', 'Kontakt', id, v, (alt) => ({
    neuTitel: 'Neuer Kontakt', fokus: 'name', standard: { rolle: 'tierarzt' },
    felder: [
      { n: 'rolle', l: 'Wer ist das?', t: 'knoepfe', pflicht: true, optionen: optionen('kontakte', alt?.rolle) },
      { n: 'name', l: 'Name', t: 'text', pflicht: true }, { n: 'telefon', l: 'Telefon', t: 'tel' },
      { n: 'adresse', l: 'Adresse', t: 'text' }, { n: 'notiz', l: 'Notiz', t: 'lang', platz: 'z. B. Sprechzeiten' },
    ],
  }));

  F.ausgabe = (id, v) => oeffne('ausgabe', 'ausgaben', 'Ausgabe', id, v, () => ({
    fokus: 'betrag', standard: { kategorie: 'futter', datum: heute() },
    felder: [
      zahl('betrag', 'Betrag', 0.01, 100000, '€', { geld: true, pflicht: true, platz: '0,00' }),
      { n: 'kategorie', l: 'Kategorie', t: 'knoepfe', pflicht: true, optionen: optionen('ausgaben') },
      { n: 'titel', l: 'Wofür', t: 'text' }, { n: 'datum', l: 'Datum', t: 'datum', pflicht: true, pruefe: nichtZukunft },
    ],
    danach: (_, w) => { N.ausgabenJahr(w.datum.slice(0, 4)); melden('Ausgabe gespeichert.'); },
  }));

  F.dokument = (id, v) => oeffne('dokument', 'dokumente', 'Dokument', id, v, () => ({
    neuTitel: 'Foto oder Dokument', standard: { kategorie: 'foto', datum: heute() },
    felder: [
      { n: 'dateiId', l: 'Datei (Foto oder PDF)', t: 'datei', nur: 'image/*,application/pdf', typfeld: 'typ' },
      { n: 'titel', l: 'Titel', t: 'text', pflicht: true }, { n: 'kategorie', l: 'Kategorie', t: 'wahl', pflicht: true, optionen: optionen('dokumente') },
      { n: 'datum', l: 'Datum', t: 'datum', pflicht: true }, { n: 'notiz', l: 'Notiz', t: 'lang', platz: 'z. B. wo das Original liegt' },
    ],
    umwandeln: (w) => ({ ...w, typ: w.dateiId ? U.offenesFormular?.werte.typ || w.typ : undefined }),
  }));

  const profilFormular = (typ, titel, felder, vorher = () => ({})) => (id, v) => {
    if (!S.bereit()) return void U.meldung('Einen Moment, deine Daten werden noch geladen.');
    const p = S.daten().profil, { __entwurf, __urspr, ...vor } = v || {}, grund = { ...p, ...vorher(p) };
    return U.formular({ typ, sammlung: 'profil', titel, felder: felder(), werte: { ...grund, ...vor }, urspr: __urspr || grund, beruehrt: !!__entwurf,
      speichern: async (_, geaendert) => { await S.setzen('profil', 'nala', { ...S.daten().profil, ...geaendert }); melden('Gespeichert.'); } });
  };
  F.profil = profilFormular('profil', 'Steckbrief', () => [
    { n: 'fotoId', l: 'Profilfoto', t: 'datei', bild: 'image' },
    { n: 'name', l: 'Name', t: 'text', pflicht: true },
    { n: 'geburtstag', l: 'Geburtstag', t: 'datum', pruefe: nichtZukunft }, { n: 'ungefaehr', l: 'Geburtstag ist nur geschätzt', t: 'schalter' },
    { n: 'rasse', l: 'Rasse', t: 'text', platz: 'z. B. Sheltie', halb: true }, { n: 'farbe', l: 'Fellfarbe', t: 'text', halb: true },
    { n: 'geschlecht', l: 'Geschlecht', t: 'wahl', halb: true, optionen: [['weiblich', 'Hündin'], ['maennlich', 'Rüde']] },
    { n: 'kastriert', l: 'Kastriert', t: 'wahl', halb: true, optionen: [['ja', 'Ja'], ['nein', 'Nein']] },
    zahl('groesse', 'Schulterhöhe', 5, 130, 'cm'),
    zahl('gewichtVon', 'Zielgewicht von', 0.1, 150, 'kg', { halb: true }),
    zahl('gewichtBis', 'Zielgewicht bis', 0.1, 150, 'kg', { halb: true, pruefe: (x, w) => { const a = L.zahl(w.gewichtVon); return x && a && x < a ? 'Kleiner als der erste Wert.' : ''; } }),
    { n: 'notiz', l: 'Besonderheiten', t: 'lang', platz: 'z. B. Angst vor Gewitter, verträgt sich mit Katzen' },
  ]);
  F.papiere = profilFormular('papiere', 'Chip, Ausweis und Versicherung', () => [
    { n: 'chip', l: 'Chipnummer', t: 'text', platz: '15 Ziffern', pruefe: (x) => (x && !/^\d{15}$/.test(x.replace(/[\s-]/g, '')) ? 'Eine Chipnummer hat 15 Ziffern.' : '') },
    { n: 'register', l: 'Registriert bei', t: 'text', vorschlaege: ['TASSO', 'FINDEFIX'] },
    { n: 'ausweis', l: 'Heimtierausweis Nr.', t: 'text', halb: true }, { n: 'steuer', l: 'Steuermarke', t: 'text', halb: true },
    { n: 'versicherung', l: 'Versicherung', t: 'text', halb: true }, { n: 'police', l: 'Vertragsnummer', t: 'text', halb: true },
    { n: 'halter', l: 'Halter', t: 'text', halb: true }, { n: 'telefon', l: 'Notfall-Telefon', t: 'tel', halb: true },
  ]);
  F.futter = profilFormular('futter', 'Futter', () => [
    { n: 'futter', l: 'Futtersorte', t: 'text' },
    zahl('kcal', 'Energie je 100 g', 10, 900, 'kcal', { hilfe: 'Steht auf der Packung oder beim Hersteller.' }),
    zahl('mahlzeiten', 'Mahlzeiten am Tag', 1, 8, '', { ganz: true }),
    { n: 'faktor', l: 'Aktivität', t: 'wahl', optionen: [['1.2', 'Sehr ruhig oder neigt zu Übergewicht'], ['1.4', 'Eher ruhig oder älter'], ['1.6', 'Normal aktiv, kastriert'], ['1.8', 'Normal aktiv, nicht kastriert'], ['2.2', 'Sehr aktiv']] },
  ], (p) => (p.faktor ? { faktor: String(p.faktor) } : {}));

  // ---------- Vorlagen fuer den Pflegeplan ----------
  N.VORLAGEN = [
    { titel: 'Fell bürsten', gruppe: 'pflege', zone: 'fell', anzahl: 3, einheit: 'tage', info: 'Langes Fell verfilzt sonst, vor allem hinter den Ohren und an den Beinen.', an: true },
    { titel: 'Zähne kontrollieren und putzen', gruppe: 'pflege', zone: 'zaehne', anzahl: 2, einheit: 'tage', info: 'Je öfter, desto weniger Zahnstein.', an: true },
    { titel: 'Ohren kontrollieren', gruppe: 'pflege', zone: 'ohren', anzahl: 2, einheit: 'wochen', info: 'Auf Rötung, Geruch und Schmutz achten.', an: true },
    { titel: 'Krallen und Ballen kontrollieren', gruppe: 'pflege', zone: 'pfoten', anzahl: 4, einheit: 'wochen', info: 'Im Winter auch auf Streusalz achten.', an: true },
    { titel: 'Entwurmung oder Kotprobe', gruppe: 'vorsorge', zone: 'bauch', anzahl: 3, einheit: 'monate', info: 'ESCCAP rät allgemein zu mindestens viermal im Jahr. Wie oft bei euch, sagt die Praxis.', an: true },
    { titel: 'Zecken- und Flohschutz', gruppe: 'vorsorge', zone: 'nacken', anzahl: 3, einheit: 'monate', von: '03', bis: '11', info: 'Abstand und Monate kannst du ändern. Wie lange das Mittel wirkt, steht auf der Packung. Ob auch im Winter, sagt die Praxis.', an: false },
    { titel: 'Jahresuntersuchung', gruppe: 'vorsorge', zone: 'brust', anzahl: 12, einheit: 'monate', info: 'Einmal im Jahr durchchecken lassen, ältere Hunde eher öfter.', an: true },
    { titel: 'Augen reinigen', gruppe: 'pflege', zone: 'augen', anzahl: 1, einheit: 'wochen', info: 'Mit einem weichen, feuchten Tuch.', an: false },
  ];
  N.tu.vorlagen = () => {
    if (!S.bereit()) return U.meldung('Einen Moment, deine Daten werden noch geladen.');
    const da = new Set(S.daten().pflege.map((p) => p.titel.toLowerCase()));
    const offen = N.VORLAGEN.filter((x) => !da.has(x.titel.toLowerCase()));
    if (!offen.length) return U.meldung('Alle Vorlagen sind schon im Plan.');
    const b = U.blatt({
      titel: 'Pflegeplan zusammenstellen',
      inhalt: () => h`<p class="hinweistext">Übliche Richtwerte, die Zeit zählt ab heute. Du kannst später alles anpassen.</p><ul class="auswahl">${offen.map((x, i) => h`<li><label><input type="checkbox" id="vorlage-${i}" ${x.an ? h`checked` : ''}><span><b>${x.titel}</b><small>${[L.intervallText(x.anzahl, x.einheit).replace(/^./, (c) => c.toUpperCase()), L.saisonText(x)].filter(Boolean).join(', ')}. ${x.info}</small></span></label></li>`)}</ul>`,
      fuss: h`<button type="button" class="knopf haupt" data-los>In den Plan übernehmen</button>`,
    });
    const los = N.$('[data-los]', b.el);
    los.onclick = async () => {
      const wahl = offen.filter((_, i) => document.getElementById(`vorlage-${i}`).checked);
      if (!wahl.length) return U.meldung('Bitte mindestens eine Aufgabe ankreuzen.');
      los.disabled = true;
      try {
        await S.schreiben(wahl.map(({ titel, gruppe, zone, anzahl, einheit, von, bis }) => ({ s: 'pflege', id: N.neueId(), wert: { titel, gruppe, zone, anzahl, einheit, von, bis, ab: heute(), verlauf: [] } })));
        b.zu(true); melden(wahl.length === 1 ? '1 Aufgabe übernommen.' : `${wahl.length} Aufgaben übernommen.`);
      } catch (e) { los.disabled = false; U.meldung(e.message, { art: 'fehler' }); }
    };
  };

  // data-tu="neu" data-typ="termin" / data-tu="aendern" data-typ data-id
  N.tu.neu = (el) => { const { typ, tu, k, ...v } = el.dataset; F[typ](null, v); };
  N.tu.aendern = (el) => F[el.dataset.typ](el.dataset.id);
})();
