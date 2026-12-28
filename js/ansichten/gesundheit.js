/* Gesundheit: Impfungen, Medikamente, Vorsorge und Pflege, Gewicht, Befunde. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h } = N, L = N.logik, S = N.speicher, U = N.ui;
  const TEILE = [['pflege', 'Vorsorge & Pflege'], ['impfungen', 'Impfungen'], ['medikamente', 'Medikamente'], ['gewicht', 'Gewicht'], ['befunde', 'Befunde']];
  const plus = (typ, text) => h`<button type="button" class="knopf" data-tu="neu" data-typ="${typ}">${N.symbol('plus')} ${text}</button>`;
  const abschnitt = (titel, knopf, inhalt) => h`<section><div class="kopfzeile"><h2>${titel}</h2>${knopf}</div>${inhalt}</section>`;
  const marke = (art, text) => h`<span class="marke ${art}">${text}</span>`;

  const impfungen = (d, heute) => {
    const l = L.aktuelleImpfungen(d.impfungen).sort((a, b) => (a.naechste || '9').localeCompare(b.naechste || '9'));
    if (!l.length) return abschnitt('Impfungen', '', U.leer({ symbol: 'spritze', titel: 'Impfpass übertragen', text: 'Trag jede Impfung mit Datum ein. Steht die nächste im Pass, siehst du sie rechtzeitig auf der Startseite.', tu: 'neu', daten: { typ: 'impfung' }, knopf: 'Erste Impfung eintragen' }));
    const neueste = new Set(l.map((i) => i.id)), alt = d.impfungen.filter((i) => !neueste.has(i.id)).sort((a, b) => b.datum.localeCompare(a.datum));
    return abschnitt('Impfungen', plus('impfung', 'Impfung'), h`<ul class="liste">${l.map((i) => {
      const s = i.naechste ? L.status(L.tageBis(heute, i.naechste)) : null;
      return U.zeile({ symbol: 'spritze', titel: i.name, unter: `${i.naechste ? `nächste ${s === 'ueberfaellig' ? 'war ' : ''}am ${L.datumText(i.naechste)}, ` : ''}geimpft am ${L.datumText(i.datum)}${L.impfstoff(i.name)?.kuerzel ? `, gegen ${L.impfstoff(i.name).teile.map((t) => t.name).join(', ')}` : ''}`, tu: 'aendern', daten: { typ: 'impfung', id: i.id }, klasse: s === 'ueberfaellig' ? 'spaet' : '', rechts: !s ? marke('', 'ohne Termin') : s === 'ueberfaellig' ? marke('rot', 'überfällig') : s === 'spaeter' ? marke('gut', 'aktuell') : marke('bald', s === 'heute' ? 'heute' : 'bald') });
    })}</ul>${alt.length ? h`<details><summary>Frühere Impfungen (${alt.length})</summary><ul class="liste">${alt.map((i) => U.zeile({ symbol: 'spritze', titel: i.name, unter: L.datumText(i.datum), tu: 'aendern', daten: { typ: 'impfung', id: i.id } }))}</ul></details>` : ''}`);
  };

  const planText = (m) => `${L.intervallText(m.alleTage || 1, 'tage')} um ${(m.zeiten?.length ? m.zeiten : ['08:00']).join(', ')} Uhr`;
  const medikamente = (d, heute) => {
    if (!d.medikamente.length) return abschnitt('Medikamente', '', U.leer({ symbol: 'tablette', titel: 'Keine Medikamente', text: 'Mit Dosis und Uhrzeiten erscheint jede Gabe auf der Startseite zum Abhaken.', tu: 'neu', daten: { typ: 'medikament' }, knopf: 'Medikament eintragen' }));
    const gaben = L.gaben(d.medikamente, d.tage[heute], heute, L.jetztZeit()), gr = { aktiv: [], geplant: [], pausiert: [], beendet: [] };
    d.medikamente.forEach((m) => gr[L.medStatus(m, heute)].push(m));
    const z = (m) => U.zeile({ symbol: 'tablette', titel: m.name, unter: [m.dosis, planText(m), m.ende ? `bis ${L.datumText(m.ende)}` : ''].filter(Boolean).join(', '), tu: 'medAuf', daten: { id: m.id }, rechts: N.symbol('weiter') });
    const lauf = [...gr.aktiv, ...gr.geplant, ...gr.pausiert];
    return h`${gaben.length ? h`<section><h2>Heute geben</h2><ul class="liste">${gaben.map((g) => N.gabeZeile(g, heute, heute))}</ul></section>` : ''}
      ${abschnitt('Medikamente', plus('medikament', 'Medikament'), h`${lauf.length ? h`<ul class="liste">${lauf.map((m) => { const s = L.medStatus(m, heute); return s === 'aktiv' ? z(m) : U.zeile({ symbol: 'tablette', titel: m.name, unter: s === 'geplant' ? `beginnt ${L.relativ(m.start, heute)}` : planText(m), tu: 'medAuf', daten: { id: m.id }, rechts: marke('', s) }); })}</ul>` : h`<p class="ruhig">Zurzeit keine.</p>`}${gr.beendet.length ? h`<details><summary>Beendet (${gr.beendet.length})</summary><ul class="liste">${gr.beendet.map(z)}</ul></details>` : ''}`)}`;
  };
  N.tu.medAuf = (el) => {
    const id = el.dataset.id;
    U.blatt({ titel: 'Medikament', klasse: 'halbhoch', inhalt: () => {
      const m = S.hole('medikamente', id), d = S.daten(), heute = L.heute(), jetzt = L.jetztZeit();
      if (!m) return null;
      const tage = Array.from({ length: 7 }, (_, i) => L.plusTage(heute, -i)).map((t) => [t, L.gaben([m], d.tage[t], t, t === heute ? jetzt : null)]).filter(([, g]) => g.length);
      const vorbei = tage.flatMap(([t, g]) => g.filter((x) => x.gegeben || x.verpasst || t !== heute)), ja = vorbei.filter((g) => g.gegeben).length;
      return h`<p class="termintitel">${m.name}</p><p class="unterzeile">${[m.dosis, planText(m), m.grund].filter(Boolean).join(' · ')}</p>${m.notiz && h`<p class="umbruch">${m.notiz}</p>`}
        ${tage.length ? h`<h3>Letzte 7 Tage${vorbei.length ? `: ${ja} von ${vorbei.length} gegeben` : ''}</h3>${tage.map(([t, g]) => h`<h4>${L.relativ(t, heute).replace(/^./, (c) => c.toUpperCase())}</h4><ul class="liste">${g.map((x) => N.gabeZeile(x, t, heute))}</ul>`)}` : h`<p>In den letzten 7 Tagen war keine Gabe geplant.</p>`}
        <div class="knopfreihe"><button type="button" class="knopf" data-tu="aendern" data-typ="medikament" data-id="${id}">Bearbeiten</button></div>`;
    } });
  };

  const pflege = (d, heute, faellig) => {
    if (!d.pflege.length) return abschnitt('Vorsorge & Pflege', '', h`${U.leer({ symbol: 'buerste', titel: 'Pflegeplan anlegen', text: 'Bürsten, Krallen, Zähne, Entwurmung: Such dir aus den Vorlagen aus, was zu euch passt.', tu: 'vorlagen', knopf: 'Vorlagen ansehen' })}<div class="knopfreihe mitte">${plus('pflege', 'Eigene Aufgabe')}</div>`);
    const nach = new Map(faellig.filter((f) => f.quelle === 'pflege').map((f) => [f.id, f]));
    const gruppe = (t, g) => { const l = d.pflege.filter((p) => (p.gruppe || 'pflege') === g).sort((a, b) => nach.get(a.id).datum.localeCompare(nach.get(b.id).datum));
      return l.length ? h`<section><h2>${t}</h2><ul class="liste">${l.map((p) => h`${N.faelligZeile(nach.get(p.id), heute)}`)}</ul></section>` : ''; };
    return h`<div class="knopfreihe">${plus('pflege', 'Aufgabe')}<button type="button" class="knopf" data-tu="vorlagen">Vorlagen</button></div>${gruppe('Vorsorge', 'vorsorge')}${gruppe('Pflege', 'pflege')}`;
  };

  // ---------- Gewicht ----------
  const gewicht = (d, heute) => {
    const r = L.gewichtReihe(d.gewicht), p = d.profil;
    if (!r.length) return abschnitt('Gewicht', '', U.leer({ symbol: 'waage', titel: 'Noch nicht gewogen', text: 'Kleine Hunde wiegst du am einfachsten auf dem Arm: einmal mit Hund, einmal ohne, dann abziehen.', tu: 'neu', daten: { typ: 'gewicht' }, knopf: 'Gewicht eintragen' }));
    const l = r.at(-1), v = r.at(-2), diff = v ? Math.round((l.kg - v.kg) * 100) / 100 : null;
    const lage = p.gewichtVon && l.kg < p.gewichtVon ? 'unter dem Zielgewicht' : p.gewichtBis && l.kg > p.gewichtBis ? 'über dem Zielgewicht' : p.gewichtVon || p.gewichtBis ? 'im Zielbereich' : '';
    return h`${abschnitt('Gewicht', plus('gewicht', 'Gewicht'), h`<p class="grosszahl"><b>${L.kg(l.kg)}</b><span>${L.datumText(l.datum)}${diff !== null ? `, ${diff === 0 ? 'unverändert' : `${L.zahlText(Math.abs(diff), 2)} kg ${diff > 0 ? 'mehr' : 'weniger'}`}` : ''}${lage ? `, ${lage}` : ''}</span></p>
      ${r.length > 1 ? h`<div class="diagramm" id="gewichtbild" tabindex="0" role="img" aria-label="Gewichtsverlauf von ${L.kg(r[0].kg)} bis ${L.kg(l.kg)}. Alle Werte stehen in der Liste darunter."></div>` : h`<p class="hinweistext">Ab dem zweiten Eintrag siehst du hier den Verlauf.</p>`}
      ${!p.gewichtVon && !p.gewichtBis ? h`<button type="button" class="textknopf" data-tu="neu" data-typ="profil">Zielgewicht im Steckbrief festlegen</button>` : ''}`)}
      <section><h2>Alle Einträge</h2><ul class="liste">${[...r].reverse().slice(0, 200).map((g) => U.zeile({ titel: L.kg(g.kg), unter: [L.datumText(g.datum), g.notiz].filter(Boolean).join(', '), tu: 'aendern', daten: { typ: 'gewicht', id: g.id } }))}</ul></section>`;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a, text) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (text !== undefined) e.textContent = text; return e; };
  const zeichneGewicht = (kasten) => {
    const d = S.daten(), r = L.gewichtReihe(d.gewicht), p = d.profil, B = kasten.clientWidth, H = 230;
    if (r.length < 2 || B < 50) return;
    const x0 = L.tageBis('1970-01-01', r[0].datum), x1 = Math.max(L.tageBis('1970-01-01', r.at(-1).datum), x0 + 1);
    const werte = [...r.map((g) => g.kg), p.gewichtVon, p.gewichtBis].filter(Boolean);
    let lo = Math.min(...werte), hi = Math.max(...werte); const luft = Math.max((hi - lo) * 0.15, 0.2); lo = Math.max(0, lo - luft); hi += luft;
    const roh = (hi - lo) / 4, zehner = 10 ** Math.floor(Math.log10(roh)), schritt = [1, 2, 5, 10].map((k) => k * zehner).find((k) => k >= roh);
    const li = 44, re = 12, ob = 12, un = 28;
    const X = (g) => li + ((L.tageBis('1970-01-01', g.datum) - x0) / (x1 - x0)) * (B - li - re), Y = (k) => ob + (1 - (k - lo) / (hi - lo)) * (H - ob - un);
    const svg = el('svg', { viewBox: `0 0 ${B} ${H}`, width: B, height: H });
    if (p.gewichtVon && p.gewichtBis) svg.append(el('rect', { class: 'ziel', x: li, width: B - li - re, y: Y(p.gewichtBis), height: Math.max(2, Y(p.gewichtVon) - Y(p.gewichtBis)) }));
    for (let k = Math.ceil(lo / schritt) * schritt; k <= hi; k += schritt) svg.append(el('line', { class: 'gitter', x1: li, x2: B - re, y1: Y(k), y2: Y(k) }), el('text', { x: li - 8, y: Y(k) + 4, 'text-anchor': 'end' }, L.zahlText(k, 2)));
    svg.append(el('text', { x: li, y: H - 6 }, L.datumKurz(r[0].datum)), el('text', { x: B - re, y: H - 6, 'text-anchor': 'end' }, L.datumKurz(r.at(-1).datum)));
    svg.append(el('path', { class: 'linie', d: r.map((g, i) => `${i ? 'L' : 'M'}${X(g).toFixed(1)} ${Y(g.kg).toFixed(1)}`).join('') }));
    if (r.length <= 24) r.forEach((g) => svg.append(el('circle', { cx: X(g), cy: Y(g.kg), r: 4.5 })));
    const faden = el('line', { class: 'faden', y1: ob, y2: H - un }), ring = el('circle', { r: 6.5 });
    svg.append(faden, ring);
    const tipp = document.createElement('div'); tipp.className = 'tipp'; tipp.setAttribute('aria-live', 'polite');
    let i = r.length - 1;
    const zeige = (n) => { i = Math.max(0, Math.min(r.length - 1, n)); const g = r[i], x = X(g); faden.setAttribute('x1', x); faden.setAttribute('x2', x); ring.setAttribute('cx', x); ring.setAttribute('cy', Y(g.kg));
      N.fuelle(tipp, h`<b>${L.kg(g.kg)}</b> ${L.datumKurz(g.datum)}`); const w = tipp.offsetWidth; tipp.style.left = Math.max(0, Math.min(B - w, x - w / 2)) + 'px'; };
    kasten.replaceChildren(tipp, svg); zeige(i);
    const zeiger = (e) => { const x = e.clientX - kasten.getBoundingClientRect().left; let best = 0; r.forEach((g, k) => { if (Math.abs(X(g) - x) < Math.abs(X(r[best]) - x)) best = k; }); zeige(best); };
    svg.addEventListener('pointermove', zeiger); svg.addEventListener('pointerdown', zeiger);
    kasten.onkeydown = (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); zeige(i + s); } };
  };
  const groesse = new ResizeObserver((l) => l.forEach((e) => { const b = Math.round(e.contentRect.width); if (e.target.dataset.b !== String(b)) { e.target.dataset.b = b; zeichneGewicht(e.target); } }));

  const befunde = (d) => {
    if (!d.befunde.length) return abschnitt('Allergien & Erkrankungen', '', U.leer({ symbol: 'puls', titel: 'Nichts eingetragen', text: 'Allergien und Erkrankungen erscheinen auch im Notfallpass, damit im Ernstfall alle Bescheid wissen.', tu: 'neu', daten: { typ: 'befund' }, knopf: 'Eintragen' }));
    const z = (b) => U.zeile({ symbol: N.art('befunde', b.art)[1], titel: b.name, unter: [N.art('befunde', b.art)[0], b.seit ? `seit ${L.datumText(b.seit)}` : ''].filter(Boolean).join(', '), tu: 'aendern', daten: { typ: 'befund', id: b.id } });
    const da = d.befunde.filter((b) => !b.vorbei), weg = d.befunde.filter((b) => b.vorbei);
    return abschnitt('Allergien & Erkrankungen', plus('befund', 'Eintrag'), h`${da.length ? h`<ul class="liste">${da.map(z)}</ul>` : h`<p class="ruhig">Zurzeit nichts Aktuelles.</p>`}${weg.length ? h`<details><summary>Nicht mehr aktuell (${weg.length})</summary><ul class="liste">${weg.map(z)}</ul></details>` : ''}`);
  };

  N.ansichten.gesundheit = {
    titel: 'Gesundheit', teile: [...TEILE.map((t) => t[0]), 'check'],
    zeichnen(teil) {
      const { d, heute, faellig } = N.lage(), t = teil || 'pflege';
      return h`<nav class="reiter scroll" aria-label="Bereiche">${[...TEILE, ...(N.checkDa() ? [['check', 'Nala-Check']] : [])].map(([id, n]) => h`<a href="#gesundheit-${id}" data-k="r-${id}" ${id === t ? h`aria-current="true"` : ''}>${n}</a>`)}</nav>${{ impfungen, medikamente, pflege, gewicht, befunde, check: N.checkAnsicht }[t](d, heute, faellig)}`;
    },
    danach() {
      groesse.disconnect();
      const k = N.$('#gewichtbild'); if (k) groesse.observe(k);
      const a = N.$('.reiter [aria-current]'); if (a) a.parentElement.scrollLeft = a.offsetLeft - (a.parentElement.clientWidth - a.offsetWidth) / 2;
    },
  };
})();
