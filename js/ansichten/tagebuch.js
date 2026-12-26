/* Tagebuch: alles, was war, in einer Zeitleiste. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h } = N, L = N.logik, S = N.speicher, U = N.ui;
  const FILTER = [['alles', 'Alles'], ['gassi', 'Gassi'], ['symptom', 'Symptome'], ['notizen', 'Notizen'], ['gesundheit', 'Gesundheit'], ['pflege', 'Pflege']];
  let filter = 'alles', anzahl = 40;

  const eintragZeile = (t) => {
    const [name, symbol] = N.art('tagebuch', t.art);
    const titel = t.art === 'symptom' ? `${t.titel || name}${t.staerke ? `, ${N.ARTEN.staerke[t.staerke]}` : ''}` : [name, t.minuten ? `${L.zahlText(t.minuten, 0)} Min.` : '', t.km ? `${L.zahlText(t.km, 2)} km` : ''].filter(Boolean).join(', ');
    return { datum: t.datum, zeit: t.zeit || '', gruppe: ['gassi', 'symptom'].includes(t.art) ? t.art : 'notizen', symbol, titel, unter: t.text, tu: 'aendern', daten: { typ: 'tagebuch', id: t.id }, fotos: t.fotos };
  };
  /** Zeitleiste aus allen Sammlungen, ohne etwas doppelt zu speichern */
  N.zeitleiste = (d) => [
    ...d.tagebuch.map(eintragZeile),
    ...d.gewicht.map((g) => ({ datum: g.datum, zeit: '', gruppe: 'gesundheit', symbol: 'waage', titel: `Gewogen: ${L.kg(g.kg)}`, unter: g.notiz, tu: 'aendern', daten: { typ: 'gewicht', id: g.id } })),
    ...d.impfungen.map((i) => ({ datum: i.datum, zeit: '', gruppe: 'gesundheit', symbol: 'spritze', titel: `Geimpft: ${i.name}`, unter: i.praxis, tu: 'aendern', daten: { typ: 'impfung', id: i.id } })),
    ...d.termine.filter((t) => t.erledigt).map((t) => ({ datum: t.erledigtAm || t.datum, zeit: t.zeit || '', gruppe: ['tierarzt', 'impfung'].includes(t.art) ? 'gesundheit' : 'notizen', symbol: N.art('termine', t.art)[1], titel: t.titel, unter: t.ergebnis, tu: 'terminAuf', daten: { id: t.id } })),
    ...d.pflege.flatMap((p) => (p.verlauf || []).map((v) => ({ datum: v, zeit: '', gruppe: p.gruppe === 'vorsorge' ? 'gesundheit' : 'pflege', symbol: p.zone ? N.art('zonen', p.zone)[1] : 'buerste', titel: p.titel, tu: 'pflegeTag', daten: { id: p.id, am: v } }))),
  ].sort((a, b) => b.datum.localeCompare(a.datum) || b.zeit.localeCompare(a.zeit));

  N.ansichten.tagebuch = {
    titel: 'Tagebuch',
    kopf: () => h`<button type="button" class="knopf haupt" data-tu="neu" data-typ="tagebuch">${N.symbol('plus')} Eintrag</button>`,
    zeichnen() {
      const d = S.daten(), heute = L.heute(), alle = N.zeitleiste(d);
      if (!alle.length) return U.leer({ symbol: 'buch', titel: 'Nalas Tagebuch ist noch leer', text: 'Halte Gassirunden, Auffälligkeiten und schöne Momente fest. Bei Beschwerden hilft der Verlauf auch der Tierarztpraxis.', tu: 'neu', daten: { typ: 'tagebuch' }, knopf: 'Ersten Eintrag schreiben' });
      const l = alle.filter((e) => filter === 'alles' || e.gruppe === filter), sicht = l.slice(0, anzahl), tage = [];
      for (const e of sicht) { if (tage.at(-1)?.[0] !== e.datum) tage.push([e.datum, []]); tage.at(-1)[1].push(e); }
      const ab = L.plusTage(heute, -6), woche = d.tagebuch.filter((t) => t.art === 'gassi' && t.datum >= ab && t.datum <= heute), min = woche.reduce((s, t) => s + (t.minuten || 0), 0), km = woche.reduce((s, t) => s + (t.km || 0), 0);
      return h`${woche.length ? h`<p class="grosszahl"><b>${woche.length} ${woche.length === 1 ? 'Runde' : 'Runden'}</b><span>in den letzten 7 Tagen${min ? `, ${min >= 60 ? `${Math.floor(min / 60)} Std. ${Math.round(min % 60)} Min.` : `${Math.round(min)} Min.`}` : ''}${km ? `, ${L.zahlText(km, 1)} km` : ''}</span></p>` : ''}
        <div class="reiter scroll" role="group" aria-label="Filter">${FILTER.map(([id, n]) => h`<button type="button" data-tu="tbfilter" data-filter="${id}" data-k="f-${id}" aria-pressed="${id === filter}">${n}</button>`)}</div>
        ${tage.length ? tage.map(([t, es]) => h`<section class="tag"><h2>${L.tageBis(t, heute) < 7 ? L.relativ(t, heute).replace(/^./, (c) => c.toUpperCase()) : L.datumText(t)}</h2><ul class="liste">${es.map((e) => h`${U.zeile({ ...e, unter: [e.zeit && `${e.zeit} Uhr`, e.unter].filter(Boolean).join(', ') })}${e.fotos?.length ? h`<li class="fotos scroll">${e.fotos.map((f, i) => h`<button type="button" data-tu="bild" data-id="${f}" aria-label="Foto ${i + 1} groß ansehen">${N.bild(f)}</button>`)}</li>` : ''}`)}</ul></section>`) : h`<p class="ruhig">Dazu gibt es noch keinen Eintrag.</p>`}
        ${l.length > anzahl ? h`<button type="button" class="knopf breit" data-tu="tbmehr">Ältere anzeigen</button>` : ''}`;
    },
  };
  N.tu.tbfilter = (el) => { filter = el.dataset.filter; anzahl = 40; N.neuZeichnen(); };
  N.tu.tbmehr = () => { anzahl += 60; N.neuZeichnen(); };
  N.tu.bild = (el) => { U.blatt({ titel: 'Foto', klasse: 'bildblatt', inhalt: () => N.bild(el.dataset.id, 'Foto aus dem Tagebuch') }); };
  /** Ein Tag aus dem Pflegeverlauf: ansehen und gezielt entfernen */
  N.tu.pflegeTag = (el) => {
    const { id, am } = el.dataset;
    const b = U.blatt({ titel: 'Pflege', klasse: 'klein', inhalt: () => {
      const p = S.hole('pflege', id);
      return p?.verlauf?.includes(am) ? h`<p class="termintitel">${p.titel}</p><p class="unterzeile">Erledigt am ${L.datumText(am)}</p><div class="knopfreihe"><button type="button" class="knopf rot" data-weg>${N.symbol('muell')} Diesen Tag entfernen</button><button type="button" class="knopf" data-tu="aendern" data-typ="pflege" data-id="${id}">Aufgabe bearbeiten</button></div>` : null;
    } });
    b?.koerper.addEventListener('click', async (e) => {
      if (!e.target.closest('[data-weg]')) return;
      try { await N.pflegeTagWeg(id, am); } catch (x) { return U.meldung(x.message, { art: 'fehler' }); }
      N.ton('geloescht');
      setTimeout(() => U.meldung('Tag entfernt.', { aktion: { text: 'Rückgängig', fn: async () => { const { id: _, ...p } = S.hole('pflege', id) || {}; if (p.titel) await S.setzen('pflege', id, { ...p, verlauf: [...(p.verlauf || []), am] }); } } }), 0);
    });
  };
})();
