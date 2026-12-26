/* Mehr: Steckbrief, Notfallpass, Kontakte, Ausgaben, Dokumente, Futter, Sicherung. Dazu die Suche. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h } = N, L = N.logik, S = N.speicher, U = N.ui;
  const GIFT = [['Baden-Württemberg', 'Freiburg', '0761 19240'], ['Bayern', 'München', '089 19240'], ['Berlin, Brandenburg', 'Berlin', '030 19240'], ['Nordrhein-Westfalen', 'Bonn', '0228 19240'], ['Bremen, Hamburg, Niedersachsen, Schleswig-Holstein', 'Göttingen', '0551 19240'], ['Hessen, Rheinland-Pfalz, Saarland', 'Mainz', '06131 19240'], ['Mecklenburg-Vorpommern, Sachsen, Sachsen-Anhalt, Thüringen', 'Erfurt', '0361 730730']];
  const REGISTER = [['TASSO', '06190 937300'], ['FINDEFIX', '0228 6049635']];
  const wahl = (nr) => { const n = String(nr).replace(/\(0\)/g, '').replace(/[^\d+]/g, ''); return n.length >= 3 ? n : ''; };
  const anruf = (nr, klasse = 'knopf') => (wahl(nr) ? h`<a class="${klasse}" href="tel:${wahl(nr)}">${N.symbol('telefon')} ${nr}</a>` : h`<span>${nr}</span>`);
  const paar = (a, b) => (b ? h`<div><dt>${a}</dt><dd class="umbruch">${b}</dd></div>` : '');
  const GESCHLECHT = { weiblich: 'Hündin', maennlich: 'Rüde' };

  const uebersicht = (d) => {
    const heute = L.heute(), jahr = heute.slice(0, 4), je = d.ausgaben.reduce((o, a) => { const j = a.datum.slice(0, 4); o[j] = (o[j] || 0) + a.betrag; return o; }, {}), letztes = Object.keys(je).sort().at(-1), z = (n, e, m) => (n ? `${n} ${n === 1 ? e : m}` : 'Noch nichts eingetragen');
    const r = (ziel, symbol, titel, unter) => h`<li class="zeile"><a class="zeilenknopf" href="#mehr-${ziel}" data-k="m-${ziel}"><span class="zsym">${N.symbol(symbol)}</span><span class="ztext"><b>${titel}</b><small>${unter}</small></span><span class="zrechts">${N.symbol('weiter')}</span></a></li>`;
    const p = d.profil;
    return h`<ul class="liste">
      ${r('steckbrief', 'pfote', 'Steckbrief', [p.rasse, L.alterText(p.geburtstag, heute, p.ungefaehr)].filter(Boolean).join(', ') || 'Geburtstag, Rasse, Chip und Versicherung')}
      ${r('notfall', 'notfall', 'Notfallpass', 'Praxis, Giftnotruf, wichtige Daten')}
      ${r('kontakte', 'telefon', 'Kontakte', z(d.kontakte.length, 'Kontakt', 'Kontakte'))}
      ${r('ausgaben', 'euro', 'Ausgaben', je[jahr] ? `${L.euro(je[jahr])} in ${jahr}` : letztes ? `${jahr} noch nichts, ${L.euro(je[letztes])} in ${letztes}` : 'Noch nichts eingetragen')}
      ${r('dokumente', 'datei', 'Fotos & Dokumente', z(d.dokumente.length, 'Eintrag', 'Einträge'))}
      ${r('futter', 'napf', 'Futter', p.futter || 'Tagesmenge als Richtwert berechnen')}
      ${r('sicherung', 'sicherung', 'Sicherung', S.zustand().text)}</ul>
      <h2 class="gruppe">Einstellungen</h2>
      <ul class="liste"><li class="zeile"><label class="schalter" for="tonschalter"><span>${N.symbol(N.klang?.an === false ? 'tonAus' : 'tonAn')} Töne</span><input type="checkbox" role="switch" id="tonschalter" ${N.klang?.an === false ? '' : h`checked`}></label></li>
        <li class="zeile"><fieldset class="darstellung"><legend>${N.symbol('halb')} Darstellung</legend><div class="wahlreihe">${[['auto', 'Automatisch'], ['hell', 'Hell'], ['dunkel', 'Dunkel']].map(([w, t]) => h`<label class="wahl"><input type="radio" name="darstellung" id="darstellung-${w}" value="${w}" ${N.darstellung.wahl === w ? h`checked` : ''}><span>${t}</span></label>`)}</div></fieldset></li>
        ${U.zeile({ symbol: 'schluessel', titel: 'Kennwort ändern', tu: 'kennwort', rechts: N.symbol('weiter') })}${U.zeile({ symbol: 'hinaus', titel: 'Abmelden', unter: 'Entfernt alle Einträge von diesem Gerät', tu: 'abmelden' })}</ul>`;
  };

  const steckbrief = (d) => {
    const p = d.profil, heute = L.heute(), g = L.geburtstag(p.geburtstag, heute), mj = L.menschenjahre(p.geburtstag, heute);
    return h`<div class="steckkopf">${p.fotoId ? N.bild(p.fotoId, p.name) : h`<span>${N.symbol('pfote')}</span>`}<div><h2>${p.name}</h2><p>${[p.rasse, GESCHLECHT[p.geschlecht], L.alterText(p.geburtstag, heute, p.ungefaehr)].filter(Boolean).join(', ') || 'Noch keine Angaben'}</p></div></div>
      <section><div class="kopfzeile"><h2>Über ${p.name}</h2><button type="button" class="knopf" data-tu="neu" data-typ="profil">Bearbeiten</button></div><dl class="daten">${paar('Geburtstag', p.geburtstag && `${L.datumText(p.geburtstag)}${p.ungefaehr ? ' (geschätzt)' : ''}`)}${!p.ungefaehr && g && paar('Nächster Geburtstag', `${L.relativ(g.datum, heute)}, wird ${g.wird}`)}${mj !== null && paar('In Menschenjahren', `etwa ${mj} (Faustregel)`)}${paar('Kastriert', { ja: 'Ja', nein: 'Nein' }[p.kastriert])}${paar('Fellfarbe', p.farbe)}${paar('Schulterhöhe', p.groesse && `${L.zahlText(p.groesse)} cm`)}${paar('Zielgewicht', p.gewichtVon && p.gewichtBis ? `${L.zahlText(p.gewichtVon, 2)} bis ${L.kg(p.gewichtBis)}` : p.gewichtVon ? `ab ${L.kg(p.gewichtVon)}` : p.gewichtBis ? `bis ${L.kg(p.gewichtBis)}` : '')}${paar('Besonderheiten', p.notiz)}</dl></section>
      <section><div class="kopfzeile"><h2>Papiere</h2><button type="button" class="knopf" data-tu="neu" data-typ="papiere">Bearbeiten</button></div>${[p.chip, p.register, p.ausweis, p.steuer, p.versicherung, p.police, p.halter, p.telefon].some(Boolean) ? h`<dl class="daten">${paar('Chipnummer', p.chip)}${paar('Registriert bei', p.register)}${paar('Heimtierausweis', p.ausweis)}${paar('Steuermarke', p.steuer)}${paar('Versicherung', p.versicherung)}${paar('Vertragsnummer', p.police)}${paar('Halter', p.halter)}${paar('Notfall-Telefon', p.telefon)}</dl>` : h`<p>Chipnummer, Ausweis und Versicherung an einem Ort. Wichtig: Der Chip hilft nur, wenn er bei TASSO oder FINDEFIX registriert ist.</p>`}</section>`;
  };

  // ---------- Notfall ----------
  const notfallText = () => {
    const d = S.daten(), p = d.profil, heute = L.heute(), g = L.letztesGewicht(d.gewicht), z = [];
    z.push(`NOTFALLPASS ${p.name}`, [p.rasse, GESCHLECHT[p.geschlecht], p.kastriert === 'ja' && 'kastriert', L.alterText(p.geburtstag, heute, p.ungefaehr), g && L.kg(g.kg)].filter(Boolean).join(', '));
    if (p.chip) z.push(`Chip: ${p.chip}${p.register ? ` (${p.register})` : ''}`);
    if (p.halter || p.telefon) z.push(`Halter: ${[p.halter, p.telefon].filter(Boolean).join(', ')}`);
    if (p.versicherung) z.push(`Versicherung: ${[p.versicherung, p.police].filter(Boolean).join(', ')}`);
    const b = d.befunde.filter((x) => !x.vorbei);
    z.push('', 'Allergien und Erkrankungen:', ...(b.length ? b.map((x) => `- ${N.art('befunde', x.art)[0]}: ${x.name}${x.notiz ? ` (${x.notiz})` : ''}`) : ['- nichts eingetragen']));
    const m = d.medikamente.filter((x) => L.medStatus(x, heute) === 'aktiv');
    z.push('', 'Medikamente:', ...(m.length ? m.map((x) => `- ${[x.name, x.dosis, `${L.intervallText(x.alleTage || 1, 'tage')} um ${(x.zeiten?.length ? x.zeiten : ['08:00']).join(', ')} Uhr`, x.notiz].filter(Boolean).join(', ')}`) : ['- keine eingetragen']));
    const i = L.aktuelleImpfungen(d.impfungen); if (i.length) z.push('', 'Letzte Impfungen:', ...i.map((x) => `- ${x.name}: ${L.datumKurz(x.datum)}`));
    const k = d.kontakte.filter((x) => ['tierarzt', 'notdienst'].includes(x.rolle)); if (k.length) z.push('', 'Praxis und Notdienst:', ...k.map((x) => `- ${[x.name, x.telefon, x.adresse].filter(Boolean).join(', ')}`));
    if (p.futter) z.push('', `Futter: ${p.futter}`);
    if (p.notiz) z.push('', `Besonderheiten: ${p.notiz}`);
    return z.filter((x, n) => x || n).join('\n');
  };
  const giftListe = () => h`<p class="hinweistext">Rund um die Uhr besetzt. Die Zentren sind für Menschen da, ob sie auch zu Hunden beraten, ist verschieden. Ruf deshalb zuerst die Tierarztpraxis an.</p><ul class="nummern">${GIFT.map(([l, o, n]) => h`<li><span><b>${o}</b><small>${l}${o === 'Mainz' ? '. War im November 2026 zeitweise nicht erreichbar, dann Bonn oder Freiburg.' : ''}</small></span>${anruf(n)}</li>`)}</ul>`;
  const registerListe = () => h`<ul class="nummern">${REGISTER.map(([n, t]) => h`<li><span><b>${n}</b></span>${anruf(t)}</li>`)}</ul>`;
  /** Allgemeine Nummern fuer die Anmeldeseite: im Ernstfall ohne Kennwort erreichbar */
  N.notNummern = () => h`<details class="notnummern"><summary>Notfall? Giftnotruf und Haustierregister</summary>${giftListe()}<h3>Hund vermisst</h3>${registerListe()}</details>`;
  const notfall = (d) => {
    const p = d.profil, heute = L.heute(), g = L.letztesGewicht(d.gewicht), wichtig = d.kontakte.filter((k) => ['tierarzt', 'notdienst'].includes(k.rolle)), b = d.befunde.filter((x) => !x.vorbei), m = d.medikamente.filter((x) => L.medStatus(x, heute) === 'aktiv');
    return h`<section class="alarm"><h2>Praxis anrufen</h2>${wichtig.length ? wichtig.map((k) => h`<div class="notkontakt"><b>${k.name}</b>${k.telefon ? anruf(k.telefon, 'knopf hell') : h`<button type="button" class="knopf hell" data-tu="aendern" data-typ="kontakt" data-id="${k.id}">Nummer ergänzen</button>`}${k.adresse && h`<small>${k.adresse}</small>`}</div>`) : h`<p>Trag jetzt deine Praxis und den tierärztlichen Notdienst ein. Dann ist die Nummer im Ernstfall einen Tipp entfernt.</p><button type="button" class="knopf hell" data-tu="neu" data-typ="kontakt">Praxis eintragen</button>`}</section>
      <section><div class="kopfzeile"><h2>Pass von ${p.name}</h2><button type="button" class="knopf" data-tu="passKopieren">${N.symbol('kopieren')} Kopieren</button></div><dl class="daten">${paar('Hund', [p.rasse, GESCHLECHT[p.geschlecht], L.alterText(p.geburtstag, heute, p.ungefaehr)].filter(Boolean).join(', ') || 'nicht eingetragen')}${paar('Gewicht', g ? `${L.kg(g.kg)} (${L.datumKurz(g.datum)})` : 'nicht eingetragen')}${paar('Allergien, Erkrankungen', b.map((x) => x.name).join(', ') || 'nichts eingetragen')}${paar('Medikamente', m.map((x) => [x.name, x.dosis].filter(Boolean).join(' ')).join(', ') || 'keine eingetragen')}${paar('Chip', p.chip || 'nicht eingetragen')}${paar('Halter', [p.halter, p.telefon].filter(Boolean).join(', ') || 'nicht eingetragen')}</dl><p class="hinweistext">Zum Weitergeben an Hundesitter: kopieren und als Nachricht schicken.</p></section>
      <section><h2>Etwas Giftiges gefressen?</h2><ol class="ablauf"><li>Reste und Verpackung sichern, Menge und Uhrzeit merken.</li><li>Sofort Praxis oder Notdienst anrufen.</li><li>Kein Erbrechen auslösen und nichts eingeben, außer die Praxis rät dazu.</li></ol><p><b>Gefährlich sind zum Beispiel</b> Schokolade und Kakao, Trauben und Rosinen, Zwiebeln und Knoblauch, Birkenzucker (Xylit), Macadamianüsse, Alkohol, Koffein, Schneckenkorn, Rattengift und Schmerzmittel für Menschen.</p>
      <details><summary>Giftnotruf nach Bundesland</summary>${giftListe()}</details></section>
      <section><h2>${p.name} ist weg</h2><p>Sofort beim Haustierregister als vermisst melden, beide sind rund um die Uhr erreichbar. Danach Polizei, Tierheim und Praxen in der Nähe.</p>${registerListe()}</section>
      <section><h2>Übliche Werte in Ruhe</h2><dl class="daten">${paar('Temperatur', '37,5 bis 39 °C')}${paar('Atmung', '10 bis 30 Züge pro Minute')}${paar('Puls', '60 bis 120 pro Minute, kleine Hunde eher mehr')}${paar('Zahnfleisch', 'rosa, nach Fingerdruck in unter 2 Sekunden wieder rosa')}</dl><p class="hinweistext">Richtwerte für erwachsene Hunde. Sie ersetzen keine Untersuchung.</p></section>`;
  };
  N.tu.passKopieren = async () => {
    const text = notfallText();
    try { await navigator.clipboard.writeText(text); N.ton('gespeichert'); U.meldung('Notfallpass kopiert.'); }
    catch { const b = U.blatt({ titel: 'Notfallpass', inhalt: () => h`<p class="hinweistext">Markieren und kopieren:</p><textarea class="kopierfeld" rows="14" readonly>${text}</textarea>` }); N.$('textarea', b.el).select(); }
  };

  const kontakte = (d) => h`<section><div class="kopfzeile"><h2>Kontakte</h2>${d.kontakte.length ? h`<button type="button" class="knopf" data-tu="neu" data-typ="kontakt">${N.symbol('plus')} Kontakt</button>` : ''}</div>${d.kontakte.length ? h`<ul class="liste">${[...d.kontakte].sort((a, b) => Object.keys(N.ARTEN.kontakte).indexOf(a.rolle) - Object.keys(N.ARTEN.kontakte).indexOf(b.rolle) || a.name.localeCompare(b.name, 'de')).map((k) => h`<li class="zeile"><button type="button" class="zeilenknopf" data-tu="aendern" data-typ="kontakt" data-id="${k.id}" data-k="k-${k.id}"><span class="zsym">${N.symbol(N.art('kontakte', k.rolle)[1])}</span><span class="ztext"><b>${k.name}</b><small>${[N.art('kontakte', k.rolle)[0], k.telefon, k.adresse].filter(Boolean).join(', ')}</small></span></button>${k.telefon && wahl(k.telefon) ? h`<a class="rund" href="tel:${wahl(k.telefon)}" aria-label="${k.name} anrufen">${N.symbol('telefon')}</a>` : ''}</li>`)}</ul>` : U.leer({ symbol: 'telefon', titel: 'Wer kümmert sich um Nala?', text: 'Tierarztpraxis, Notdienst, Hundesitter: Praxis und Notdienst stehen dann auch im Notfallpass.', tu: 'neu', daten: { typ: 'kontakt' }, knopf: 'Kontakt eintragen' })}</section>`;

  // ---------- Ausgaben ----------
  let jahr = null;
  N.ausgabenJahr = (j) => { jahr = j; N.neuZeichnen(); };
  const ausgaben = (d) => {
    const kopf = (k) => h`<div class="kopfzeile"><h2>Ausgaben</h2>${k}</div>`, dies = L.heute().slice(0, 4);
    if (!d.ausgaben.length) return h`${kopf('')}${U.leer({ symbol: 'euro', titel: 'Was kostet Nala im Jahr?', text: 'Trag Futter, Praxis und Zubehör ein. Kosten aus erledigten Terminen landen von selbst hier.', tu: 'neu', daten: { typ: 'ausgabe' }, knopf: 'Ausgabe eintragen' })}`;
    const jahre = [...new Set([dies, ...d.ausgaben.map((a) => a.datum.slice(0, 4))])].sort().reverse(); if (!jahre.includes(jahr)) jahr = dies;
    const l = d.ausgaben.filter((a) => a.datum.startsWith(jahr)).sort((a, b) => b.datum.localeCompare(a.datum) || (b.erstellt || 0) - (a.erstellt || 0)), summe = l.reduce((s, a) => s + a.betrag, 0);
    const mon = Array.from({ length: 12 }, (_, i) => l.filter((a) => +a.datum.slice(5, 7) === i + 1).reduce((s, a) => s + a.betrag, 0)), max = Math.max(...mon, 1);
    const kat = Object.entries(l.reduce((o, a) => ({ ...o, [a.kategorie]: (o[a.kategorie] || 0) + a.betrag }), {})).sort((a, b) => b[1] - a[1]);
    return h`${kopf(h`<button type="button" class="knopf" data-tu="neu" data-typ="ausgabe">${N.symbol('plus')} Ausgabe</button>`)}
      <div class="reiter scroll" role="group" aria-label="Jahr">${jahre.map((j) => h`<button type="button" data-tu="jahr" data-jahr="${j}" data-k="j-${j}" aria-pressed="${j === jahr}">${j}</button>`)}</div>
      <p class="grosszahl"><b>${L.euro(summe)}</b><span>im Jahr ${jahr}</span></p>
      ${l.length ? h`<section><h2>Nach Monat</h2><div class="saeulen" role="img" aria-label="Ausgaben je Monat: ${mon.map((m, i) => (m ? `${L.MONATE[i]} ${L.euro(m)}` : '')).filter(Boolean).join(', ')}">${mon.map((m, i) => h`<div title="${L.MONATE[i]}: ${L.euro(m)}"><em>${m && m === max ? L.euro(m) : ''}</em><i style="height:${((m / max) * 100).toFixed(1)}%"></i><span>${L.MONATE[i].slice(0, 1)}</span></div>`)}</div></section>
      <section><h2>Nach Kategorie</h2><ul class="balken">${kat.map(([k, v]) => h`<li><span>${N.art('ausgaben', k)[0]}</span><b>${L.euro(v)}</b><i><u style="width:${((v / kat[0][1]) * 100).toFixed(1)}%"></u></i></li>`)}</ul></section>
      <section><h2>Alle Ausgaben</h2><ul class="liste">${l.slice(0, 300).map((a) => U.zeile({ symbol: N.art('ausgaben', a.kategorie)[1], titel: a.titel || N.art('ausgaben', a.kategorie)[0], unter: L.datumText(a.datum), rechts: L.euro(a.betrag), tu: 'aendern', daten: { typ: 'ausgabe', id: a.id } }))}</ul></section>` : h`<p class="ruhig">In diesem Jahr ist nichts eingetragen.</p>`}`;
  };
  N.tu.jahr = (el) => { jahr = el.dataset.jahr; N.neuZeichnen(); };

  const istBild = (x) => x.dateiId && String(x.typ).startsWith('image/');
  const dokumente = (d) => {
    const l = [...d.dokumente].sort((a, b) => b.datum.localeCompare(a.datum)), bilder = l.filter(istBild), rest = l.filter((x) => !bilder.includes(x));
    return h`<section><div class="kopfzeile"><h2>Fotos & Dokumente</h2>${l.length ? h`<button type="button" class="knopf" data-tu="neu" data-typ="dokument">${N.symbol('plus')} Hinzufügen</button>` : ''}</div>${!l.length ? U.leer({ symbol: 'datei', titel: 'Alles griffbereit', text: 'Impfpass, Befunde, Rechnungen und Fotos ablegen, damit sie beim Tierarzt nicht zu Hause liegen.', tu: 'neu', daten: { typ: 'dokument' }, knopf: 'Erstes ablegen' }) : ''}
      ${bilder.length ? h`<ul class="galerie">${bilder.map((x) => h`<li><button type="button" data-tu="dokAuf" data-id="${x.id}" data-k="d-${x.id}">${N.bild(x.dateiId)}<span class="bildname">${x.titel}</span></button></li>`)}</ul>` : ''}
      ${rest.length ? h`<ul class="liste">${rest.map((x) => U.zeile({ symbol: N.art('dokumente', x.kategorie)[1], titel: x.titel, unter: [N.art('dokumente', x.kategorie)[0], L.datumText(x.datum), x.dateiId ? '' : 'ohne Datei'].filter(Boolean).join(', '), tu: 'dokAuf', daten: { id: x.id } }))}</ul>` : ''}</section>`;
  };
  N.tu.dokAuf = (el) => { const id = el.dataset.id; U.blatt({ titel: 'Dokument', klasse: 'bildblatt', inhalt: () => {
    const x = S.hole('dokumente', id); if (!x) return null;
    const url = x.dateiId && S.dateiUrl(x.dateiId);
    return h`${istBild(x) ? N.bild(x.dateiId, x.titel) : ''}<p class="termintitel">${x.titel}</p><p class="unterzeile">${N.art('dokumente', x.kategorie)[0]}, ${L.datumText(x.datum)}</p>${x.notiz && h`<p class="umbruch">${x.notiz}</p>`}<div class="knopfreihe">${x.dateiId && !istBild(x) ? (url ? h`<a class="knopf haupt" href="${url}" target="_blank" rel="noopener noreferrer">Datei öffnen</a>` : h`<button type="button" class="knopf" disabled>Datei wird geladen, dafür brauchst du Internet</button>`) : ''}<button type="button" class="knopf" data-tu="aendern" data-typ="dokument" data-id="${id}">Bearbeiten</button></div>`;
  } }); };

  const futter = (d) => {
    const p = d.profil, g = L.letztesGewicht(d.gewicht), f = g && L.futter(g.kg, p.kcal, p.faktor), n = p.mahlzeiten;
    return h`<section><div class="kopfzeile"><h2>Futter</h2><button type="button" class="knopf" data-tu="neu" data-typ="futter">${p.faktor ? 'Bearbeiten' : 'Einstellen'}</button></div>${f ? h`<p class="grosszahl"><b>${f.gramm ? `${L.zahlText(f.gramm, 0)} g` : `${L.zahlText(f.kcal, 0)} kcal`}</b><span>am Tag${f.gramm && n > 1 ? `, je Mahlzeit etwa ${Math.round(f.gramm / n)} g` : ''}${f.gramm ? ` (${L.zahlText(f.kcal, 0)} kcal)` : ''}</span></p>` : h`<p>${!g ? 'Für den Richtwert fehlt noch das Gewicht.' : 'Stell ein, wie aktiv Nala ist. Mit der Energieangabe vom Futter kommt die Menge in Gramm dazu.'}</p>${!g ? h`<button type="button" class="knopf haupt" data-tu="neu" data-typ="gewicht">Gewicht eintragen</button>` : ''}`}
      <dl class="daten">${paar('Futter', p.futter)}${paar('Energie', p.kcal && `${L.zahlText(p.kcal)} kcal je 100 g`)}${paar('Gerechnet mit', g && L.kg(g.kg))}</dl><p class="hinweistext">Übliche Faustformel für erwachsene Hunde: 70 × Gewicht hoch 0,75 × Aktivität. Leckerlis zählen mit. Welpen, tragende und kranke Hunde brauchen andere Mengen, frag dafür die Praxis.</p></section>`;
  };

  // ---------- Sicherung ----------
  const GRUND = { geloescht: 'wurde auf einem anderen Gerät gelöscht, deine Änderung kam danach', ungueltig: 'hat der Server nicht angenommen', zu_gross: 'ist zu groß' };
  const NAMEN = { profil: 'Steckbrief', termine: 'Termin', impfungen: 'Impfung', medikamente: 'Medikament', pflege: 'Aufgabe', gewicht: 'Gewicht', tagebuch: 'Tagebucheintrag', befunde: 'Befund', kontakte: 'Kontakt', ausgaben: 'Ausgabe', dokumente: 'Dokument', tage: 'Medikamentengabe' };
  const abgelehntText = (a) => { const w = a.wert || {}, t = w.titel || w.name || (w.kg && L.kg(w.kg)) || (w.betrag && L.euro(w.betrag)) || (a.sammlung === 'tage' && L.datumText(a.id)) || L.datumText(w.datum); return `${NAMEN[a.sammlung] || 'Eintrag'}${t ? ` „${t}“` : ''}`; };
  const sicherung = () => {
    const z = S.zustand(), ab = S.abgelehnt();
    return h`${ab.length ? h`<section><h2>Nicht gesichert</h2><p>${ab.length === 1 ? 'Diese Änderung liegt' : 'Diese Änderungen liegen'} nur noch auf diesem Gerät. Entscheide, was damit passieren soll.</p><ul class="liste">${ab.map((a) => h`<li class="abgelehnt"><p><b>${abgelehntText(a)}</b> ${GRUND[a.grund] || GRUND.ungueltig}.</p>${a.wert && h`<details><summary>Inhalt ansehen</summary><p class="umbruch">${Object.entries(a.wert).filter(([k, v]) => k !== 'erstellt' && typeof v !== 'object').map(([, v]) => v).join('\n') || 'Kein Text'}</p></details>`}<div class="knopfreihe"><button type="button" class="knopf" data-tu="abgelehntNochmal" data-nr="${a.nr}">${a.grund === 'geloescht' ? 'Doch behalten' : 'Noch einmal versuchen'}</button><button type="button" class="knopf rot" data-tu="abgelehntWeg" data-nr="${a.nr}">Verwerfen</button></div></li>`)}</ul></section>` : ''}
    <section><h2>Sicherung</h2><p class="stand ${z.art}"><i></i>${z.text}</p><p>Deine Einträge liegen auf einem geschützten Server in Frankfurt und sind mit deinem Kennwort auf jedem Gerät da. Eine Kopie auf diesem Gerät sorgt dafür, dass alles auch ohne Internet funktioniert.</p><h3>Eigene Kopie</h3><p>Zusätzlich kannst du alles als Datei aufheben.</p><div class="knopfstapel"><button type="button" class="knopf haupt" data-tu="sichern">${N.symbol('sicherung')} Sicherung laden</button><label class="knopf" for="einspieldatei">${N.symbol('einlesen')} Sicherung einspielen</label><input class="unsichtbar" type="file" id="einspieldatei" accept=".json,application/json"></div><p class="hinweistext">Die Datei enthält alle Einträge, aber keine Fotos und PDF-Dateien.</p></section>`;
  };
  N.tu.abgelehntNochmal = (el) => S.abgelehntLoesen(+el.dataset.nr, true);
  N.tu.abgelehntWeg = async (el) => { const nr = +el.dataset.nr; if (await U.frage({ titel: 'Änderung verwerfen?', text: 'Sie ist dann endgültig weg.', ja: 'Verwerfen', gefahr: true })) await S.abgelehntLoesen(nr, false); };
  N.tu.sichern = () => { if (N.dateiGeben(`nala-sicherung-${L.heute()}.json`, JSON.stringify(L.sicherung(S.fuerSicherung()), null, 1), 'application/json')) U.meldung('Sicherung wird geladen.'); };
  N.einspielen = async (r, titel, text) => {
    if (!(await U.frage({ titel, text, ja: 'Einspielen' }))) return false;
    let n;
    try { n = await S.einspielen(r.eintraege); } catch (e) { U.meldung(`Abgebrochen, es wurde nichts geändert. ${e.message}`, { art: 'fehler' }); return false; }
    if (!n) { U.meldung('Alles aus dieser Sicherung ist schon da.'); return true; }
    // Schon sichtbar und auf dem Geraet gespeichert. Der Weg zum Server geht in Paketen, das zeigt der Balken.
    const b = S.zustand().offen > 20 && U.blatt({ titel: 'Sicherung einspielen', klasse: 'klein', inhalt: () => { const o = Math.min(n, S.zustand().offen); return o ? h`<p>${n - o} von ${n} Einträgen auf dem Server.</p><progress max="${n}" value="${n - o}">${n - o} von ${n}</progress><p class="hinweistext">${S.zustand().art === 'offline' ? S.zustand().text : 'Du kannst das Fenster schließen, es läuft im Hintergrund weiter.'}</p>` : null; }, zu: () => fertig() });
    const fertig = () => U.meldung(n === 1 ? '1 Eintrag eingespielt.' : `${n} Einträge eingespielt.`);
    if (!b) fertig();
    return true;
  };
  document.addEventListener('change', async (e) => {
    if (e.target.id === 'tonschalter') { try { N.klang?.setzen(e.target.checked); } catch (x) { console.warn(x); } if (e.target.checked) N.ton('erledigt'); N.neuZeichnen(); }
    if (e.target.name === 'darstellung') { N.darstellung.setzen(e.target.value); N.neuZeichnen(); }
    if (e.target.id !== 'einspieldatei') return;
    const datei = e.target.files[0]; e.target.value = '';
    if (!datei) return;
    if (datei.size > 20e6) return U.meldung('Diese Datei ist zu groß für eine Sicherung.', { art: 'fehler' });
    const r = L.sicherungLesen(await datei.text());
    if (r.fehler) return U.meldung(r.fehler, { art: 'fehler' });
    const n = r.eintraege.length;
    N.einspielen(r, 'Sicherung einspielen?', `${n === 1 ? '1 Eintrag kommt' : `${n} Einträge kommen`} dazu. Gibt es einen Eintrag schon, gilt der Stand der Sicherung. Alles andere bleibt, auch erledigte Pflegetage und gegebene Medikamente.${r.verworfen ? ` ${r.verworfen} unlesbare werden übersprungen.` : ''}`);
  });

  const SEITEN = { steckbrief, notfall, kontakte, ausgaben, dokumente, futter, sicherung };
  N.ansichten.mehr = { titel: 'Mehr', teile: Object.keys(SEITEN), zeichnen: (teil) => (SEITEN[teil] || uebersicht)(S.daten()) };

  // ---------- Suche ----------
  N.tu.suche = () => {
    if (!S.bereit()) return U.meldung('Einen Moment, deine Daten werden noch geladen.');
    const b = U.blatt({ titel: 'Suche', klasse: 'suchblatt' });
    N.fuelle(b.koerper, h`<input type="search" id="suchfeld" placeholder="Impfung, Medikament, Notiz …" aria-label="Suchen" autocomplete="off"><div id="treffer" aria-live="polite"></div>`);
    const feld = N.$('input', b.el), aus = N.$('#treffer', b.el);
    const zeigen = () => {
      const q = feld.value.trim().toLowerCase(), d = S.daten();
      if (q.length < 2) return N.fuelle(aus, h`<p class="ruhig">Mindestens zwei Buchstaben eingeben.</p>`);
      const p = d.profil, papiere = [p.chip, p.register, p.ausweis, p.steuer, p.versicherung, p.police, p.halter, p.telefon], ueber = [p.name, p.rasse, p.farbe, GESCHLECHT[p.geschlecht], p.notiz, L.datumText(p.geburtstag)];
      const alle = [
        { s: 'pfote', t: 'Steckbrief', u: [p.rasse, p.farbe].filter(Boolean).join(', ') || p.name, x: ueber, tu: 'aendern', d: { typ: 'profil' } },
        { s: 'marke', t: 'Chip, Ausweis und Versicherung', u: [p.chip && `Chip ${p.chip}`, p.versicherung].filter(Boolean).join(', '), x: papiere, tu: 'aendern', d: { typ: 'papiere' } },
        ...(p.futter ? [{ s: 'napf', t: 'Futter', u: p.futter, x: [], tu: 'aendern', d: { typ: 'futter' } }] : []),
        ...d.termine.map((t) => ({ s: N.art('termine', t.art)[1], t: t.titel, u: L.datumText(t.datum), x: [t.ort, t.notiz, t.ergebnis], tu: 'terminAuf', d: { id: t.id } })),
        ...d.impfungen.map((i) => ({ s: 'spritze', t: i.name, u: `Impfung, ${L.datumText(i.datum)}`, x: [i.mittel, i.charge, i.praxis, i.notiz], tu: 'aendern', d: { typ: 'impfung', id: i.id } })),
        ...d.medikamente.map((m) => ({ s: 'tablette', t: m.name, u: 'Medikament', x: [m.grund, m.notiz, m.dosis], tu: 'medAuf', d: { id: m.id } })),
        ...d.pflege.map((p) => ({ s: 'buerste', t: p.titel, u: 'Vorsorge & Pflege', x: [p.mittel, p.notiz], tu: 'aendern', d: { typ: 'pflege', id: p.id } })),
        ...d.befunde.map((x) => ({ s: 'puls', t: x.name, u: N.art('befunde', x.art)[0], x: [x.notiz], tu: 'aendern', d: { typ: 'befund', id: x.id } })),
        ...d.tagebuch.map((t) => ({ s: N.art('tagebuch', t.art)[1], t: t.titel || N.art('tagebuch', t.art)[0], u: [L.datumText(t.datum), t.text].filter(Boolean).join(', '), x: [], tu: 'aendern', d: { typ: 'tagebuch', id: t.id } })),
        ...d.kontakte.map((k) => ({ s: 'telefon', t: k.name, u: N.art('kontakte', k.rolle)[0], x: [k.telefon, k.adresse, k.notiz], tu: 'aendern', d: { typ: 'kontakt', id: k.id } })),
        ...d.ausgaben.map((a) => ({ s: 'euro', t: a.titel || N.art('ausgaben', a.kategorie)[0], u: `${L.euro(a.betrag)}, ${L.datumText(a.datum)}`, x: [], tu: 'aendern', d: { typ: 'ausgabe', id: a.id } })),
        ...d.dokumente.map((x) => ({ s: 'datei', t: x.titel, u: N.art('dokumente', x.kategorie)[0], x: [x.notiz], tu: 'dokAuf', d: { id: x.id } })),
      ].filter((e) => [e.t, e.u, ...e.x].filter(Boolean).join(' ').toLowerCase().includes(q));
      const k = aus.contains(document.activeElement) ? document.activeElement.dataset.k : null; // Fokus auf dem Treffer behalten
      setTimeout(() => { if (k && !aus.contains(document.activeElement) && document.activeElement === document.body) (N.$(`[data-k="${CSS.escape(k)}"]`, aus) || feld).focus(); }, 0);
      N.fuelle(aus, alle.length ? h`<ul class="liste">${alle.slice(0, 60).map((e) => U.zeile({ symbol: e.s, titel: e.t, unter: e.u, tu: e.tu, daten: e.d }))}</ul>${alle.length > 60 ? h`<p class="hinweistext">Die ersten 60 von ${alle.length} Treffern.</p>` : ''}` : h`<p class="ruhig">Nichts gefunden.</p>`);
    };
    feld.oninput = zeigen; b.neu = () => { if (b.el.isConnected) zeigen(); }; zeigen(); feld.focus();
  };
})();
