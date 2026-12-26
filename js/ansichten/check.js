/* Nala-Check: Gesamteinschaetzung aus Fotos und Eintraegen, die der Server von Claude holt (server/nala/ki.ts).
   Nur sichtbar, wenn der Server die Funktion anbietet (S.ki) oder schon Ergebnisse da sind. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h } = N, L = N.logik, S = N.speicher, U = N.ui;
  const GESAMT = { gut: ['Sieht gut aus', 'haken', 'gut'], beobachten: ['Im Blick behalten', 'auge', 'bald'], tierarzt: ['Beim Tierarzt abklären', 'herz', 'rot'], dringend: ['Heute noch zum Tierarzt', 'notfall', 'rot'] };
  const URTEIL = { gut: ['Gut', 'gut'], beobachten: ['Beobachten', 'bald'], auffaellig: ['Auffällig', 'rot'], unklar: ['Nicht beurteilbar', ''] };
  const tagVon = (b) => new Date(b.am).toLocaleDateString('sv-SE');
  const liste = () => S.daten().bewertungen.filter((b) => !Number.isNaN(Date.parse(b.am))).sort((a, b) => b.am.localeCompare(a.am));

  const gesehen = new Map(); // id -> seit wann dieses Geraet den Check laufen sieht
  const stand = (b) => { if (b.status === 'laeuft' && !gesehen.has(b.id)) gesehen.set(b.id, performance.now()); return L.checkStand(b, performance.now() - (gesehen.get(b.id) ?? performance.now())); };
  N.checkDa = () => S.ki() || S.daten().bewertungen.length > 0;
  /** Zeile fuer die Startseite */
  N.checkZeile = () => {
    const b = liste()[0], st = b && stand(b), heute = L.heute();
    const unter = !b ? 'Fotos und Einträge gemeinsam einschätzen lassen' : st === 'laeuft' ? 'Wird gerade ausgewertet …' : st === 'fehler' ? 'Hat zuletzt nicht geklappt' : `${GESAMT[b.gesamt]?.[0] || 'Ergebnis ansehen'}, ${L.relativ(tagVon(b), heute).replace(/^seit /, 'am ')}`;
    return U.zeile({ symbol: 'stern', titel: 'Nala-Check', unter, tu: 'gehe', daten: { ziel: 'gesundheit-check' }, rechts: N.symbol('weiter') });
  };

  const ergebnis = (b) => {
    const [t, sy, art] = GESAMT[b.gesamt] || ['Ergebnis', 'stern', ''];
    return h`<div class="checkkopf ${art}">${N.symbol(sy)}<b>${t}</b></div><p class="umbruch">${b.kurz}</p>
      ${b.fotos?.length ? h`<div class="fotos scroll">${b.fotos.map((f, i) => h`<button type="button" data-tu="bild" data-id="${f}" data-k="cb-${b.id}-${i}" aria-label="Foto ${i + 1} ansehen">${N.bild(f, '')}</button>`)}</div>` : ''}
      ${b.tun?.length ? h`<h3>Das kannst du tun</h3><ol class="checktun">${b.tun.map((x) => h`<li>${x}</li>`)}</ol>` : ''}
      ${b.bereiche?.length ? h`<h3>Im Einzelnen</h3><ul class="checkliste">${b.bereiche.map((x) => h`<li><div><b>${x.name}</b><span class="marke ${URTEIL[x.urteil][1]}">${URTEIL[x.urteil][0]}</span></div><p>${x.text}</p></li>`)}</ul>` : ''}
      ${b.grenzen ? h`<h3>Nicht zu beurteilen</h3><p>${b.grenzen}</p>` : ''}
      <p class="hinweistext">Von einer KI geschrieben. Sie kann sich irren und ersetzt keine Untersuchung. Geht es Nala schlecht, ruf in der Praxis an, egal was hier steht.</p>`;
  };
  const wann = (b) => `${L.datumText(tagVon(b))}, ${new Date(b.am).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
  const weg = (b) => h`<button type="button" class="textknopf" data-tu="checkWeg" data-id="${b.id}">Löschen</button>`;

  N.checkAnsicht = () => {
    const l = liste(), neu = S.ki() ? h`<button type="button" class="knopf haupt" data-tu="check">${N.symbol('plus')} Neuer Check</button>` : '';
    if (!l.length) return U.leer({ symbol: 'stern', titel: 'Wie geht es Nala?', text: 'Mach ein paar Fotos. Eine KI schaut sie zusammen mit Nalas Einträgen an und gibt dir eine Gesamteinschätzung.', tu: 'check', knopf: 'Ersten Check starten' });
    const [b, ...alt] = l, st = stand(b);
    return h`<section><div class="kopfzeile"><h2>Nala-Check</h2>${st === 'laeuft' ? '' : neu}</div>
      <div class="kopfzeile"><p class="unterzeile">${wann(b)}</p>${st === 'laeuft' ? '' : weg(b)}</div>
      ${st === 'laeuft' ? h`<p class="checklauf" role="status"><i></i><span>Nala wird gerade eingeschätzt. Das dauert ein bis zwei Minuten. Du kannst die App solange weglegen.</span></p>` : st === 'fehler' ? h`<p>Dieser Check hat nicht geklappt. Bitte versuch es noch einmal.</p>` : ergebnis(b)}</section>
      ${alt.length ? h`<section><h2>Frühere Checks</h2><ul class="liste">${alt.map((x) => U.zeile({ symbol: GESAMT[x.gesamt]?.[1] || 'stern', titel: GESAMT[x.gesamt]?.[0] || 'Hat nicht geklappt', unter: wann(x), tu: 'checkAuf', daten: { id: x.id }, rechts: N.symbol('weiter') }))}</ul></section>` : ''}`;
  };

  N.tu.check = () => { N.formulare.check(); };
  N.formulare.check = (_, v) => {
    if (!S.bereit()) return void U.meldung('Einen Moment, deine Daten werden noch geladen.');
    const { __entwurf, __urspr, ...vor } = v || {}, leer = { fotos: [], frage: '' };
    return U.formular({
      typ: 'check', sammlung: 'bewertungen', titel: 'Nala-Check', knopf: 'Einschätzen lassen', arbeit: 'Startet …', werte: { ...leer, ...vor }, urspr: __urspr || leer, beruehrt: !!__entwurf,
      hinweis: 'Am besten vier Fotos bei Tageslicht: von der Seite im Stehen, von oben, das Gesicht von vorn und alles, was dir Sorgen macht.',
      felder: [
        { n: 'fotos', l: 'Fotos', t: 'fotos', max: 4, hilfe: 'Ohne Fotos werden nur die Einträge eingeschätzt.' },
        { n: 'frage', l: 'Worauf soll besonders geachtet werden?', t: 'lang', platz: 'z. B. kratzt sich oft am Ohr', hilfe: 'Zur Auswertung gehen die Fotos, Nalas Gesundheitsdaten samt Notizen und zum Vergleich Fotos und Ergebnis des letzten Checks an die KI Claude der Firma Anthropic. Dort werden sie in der Regel bis zu 30 Tage gespeichert. Chipnummer, Halter, Kontakte und Ausgaben werden nicht mitgeschickt.' },
      ],
      speichern: async (w) => { await S.bewerten(w.fotos || [], w.frage); setTimeout(() => U.gehe('gesundheit-check'), 0); }, // erst wenn das Formular als gespeichert zu ist
    });
  };
  N.tu.checkAuf = (el) => { const id = el.dataset.id; U.blatt({ titel: 'Nala-Check', inhalt: () => { const b = S.hole('bewertungen', id); return b && h`<div class="kopfzeile"><p class="unterzeile">${wann(b)}</p>${weg(b)}</div>${stand(b) === 'fertig' ? ergebnis(b) : h`<p>Dieser Check hat nicht geklappt.</p>`}`; } }); };
  N.tu.checkWeg = (el) => N.entfernen('bewertungen', el.dataset.id, 'Nala-Check');

  // Solange einer laeuft, alle paar Sekunden nachsehen
  setInterval(() => { if (!document.hidden && S.bereit() && S.daten().bewertungen.some((b) => stand(b) === 'laeuft')) { S.abgleichen(); N.neuZeichnen?.(); } }, 4000);
})();
