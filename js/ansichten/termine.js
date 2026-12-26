/* Termine: Liste und Monat, dazu der Weg in den Handy-Kalender. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h } = N, L = N.logik, S = N.speicher, U = N.ui;
  let art = N.merker.lesen('terminart') === 'monat' ? 'monat' : 'liste', monat = null, tag = null, tagWar = null;

  const fertigZeile = (t, unter) => U.zeile({ symbol: N.art('termine', t.art)[1], titel: t.titel, unter, tu: 'terminAuf', daten: { id: t.id } });
  const liste = (d, faellig, heute) => {
    const gr = [['Überfällig', (f) => f.tage < 0], ['Heute', (f) => f.tage === 0], ['Nächste 14 Tage', (f) => f.tage > 0 && f.tage <= 14], ['Später', (f) => f.tage > 14]];
    const fertig = d.termine.filter((t) => t.erledigt).sort((a, b) => (b.erledigtAm || b.datum).localeCompare(a.erledigtAm || a.datum));
    return h`${faellig.length ? gr.map(([t, w]) => { const l = faellig.filter(w); return l.length ? h`<section><h2>${t}</h2><ul class="liste">${l.map((f) => N.faelligZeile(f, heute, { abhaken: f.tage <= 14 }))}</ul></section>` : ''; }) : U.leer({ symbol: 'kalender', titel: 'Noch nichts geplant', text: 'Trag den nächsten Tierarztbesuch ein. Fällige Impfungen und Pflege erscheinen hier von selbst.', tu: 'neu', daten: { typ: 'termin' }, knopf: 'Termin eintragen' })}
      ${fertig.length ? h`<details><summary>Erledigte Termine (${fertig.length})</summary><ul class="liste">${fertig.slice(0, 100).map((t) => fertigZeile(t, [L.datumText(t.erledigtAm || t.datum), t.ergebnis].filter(Boolean).join(': ')))}</ul></details>` : ''}`;
  };
  const kalender = (d, faellig, heute) => {
    // Nach Mitternacht wandert die Auswahl mit, wenn sie auf "heute" stand
    if (tagWar && tagWar !== heute && tag === tagWar) { if (monat === tagWar.slice(0, 7)) monat = heute.slice(0, 7); tag = heute; }
    tagWar = heute; monat = monat || heute.slice(0, 7); tag = tag || heute;
    const erster = monat + '-01', leer = L.wochentag(erster), tage = L.tageBis(erster, L.plusMonate(erster, 1));
    const je = {}, dazu = (t, x) => (je[t] = je[t] || []).push(x);
    faellig.forEach((f) => dazu(f.datum, { f }));
    d.termine.filter((t) => t.erledigt).forEach((t) => dazu(t.erledigtAm || t.datum, { t }));
    const auswahl = je[tag] || [];
    return h`<div class="monatskopf"><button type="button" class="rund" data-tu="monat" data-um="-1" data-k="mz" aria-label="Voriger Monat">${N.symbol('zurueck')}</button><h2 aria-live="polite">${L.MONATE[+monat.slice(5) - 1]} ${monat.slice(0, 4)}</h2><button type="button" class="rund" data-tu="monat" data-um="1" data-k="mw" aria-label="Nächster Monat">${N.symbol('weiter')}</button></div>
      <div class="monat"><div class="wt" aria-hidden="true">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((x) => h`<span>${x}</span>`)}</div><div class="tage">${Array.from({ length: leer }, () => h`<span></span>`)}${Array.from({ length: tage }, (_, i) => {
        const t = L.plusTage(erster, i), e = je[t] || [];
        return h`<button type="button" data-tu="tag" data-tag="${t}" data-k="t-${t}" class="${t === heute ? 'heute' : ''}" aria-pressed="${t === tag ? 'true' : 'false'}" aria-label="${L.datumText(t)}${e.length ? `, ${e.length} ${e.length === 1 ? 'Eintrag' : 'Einträge'}` : ''}">${i + 1}<i>${e.slice(0, 3).map((x) => h`<u class="${x.t ? 'fertig' : x.f.tage <= 0 && x.f.quelle !== 'profil' ? 'spaet' : ''}"></u>`)}</i></button>`;
      })}</div></div>
      ${tag.startsWith(monat) ? h`<section><div class="kopfzeile"><h2>${tag === heute ? 'Heute' : L.datumText(tag)}</h2><button type="button" class="textknopf" data-tu="neu" data-typ="termin" data-datum="${tag}">Termin eintragen</button></div>${auswahl.length ? h`<ul class="liste">${auswahl.map((x) => x.f ? N.faelligZeile(x.f, heute, { abhaken: x.f.tage <= 14 }) : fertigZeile(x.t, 'erledigt'))}</ul>` : h`<p class="ruhig">An diesem Tag steht nichts an.</p>`}</section>` : ''}`;
  };

  N.ansichten.termine = {
    titel: 'Termine',
    kopf: () => h`<button type="button" class="knopf haupt" data-tu="neu" data-typ="termin">${N.symbol('plus')} Termin</button>`,
    zeichnen() {
      const { d, heute, faellig } = N.lage();
      return h`<div class="umschalter" role="group" aria-label="Darstellung"><button type="button" data-tu="terminart" data-art="liste" data-k="al" aria-pressed="${art === 'liste'}">Liste</button><button type="button" data-tu="terminart" data-art="monat" data-k="am" aria-pressed="${art === 'monat'}">Monat</button></div>
      ${art === 'monat' ? kalender(d, faellig, heute) : liste(d, faellig, heute)}
      ${N.mitteilungen.moeglich() && !N.mitteilungen.an() ? h`<button type="button" class="breitknopf" data-tu="mitteilungenAn">${N.symbol('glocke')}<span><b>Mitteilungen einschalten</b><small>Das Handy meldet sich, wenn etwas Wichtiges ansteht</small></span>${N.symbol('weiter')}</button>` : ''}
      ${faellig.length || d.medikamente.length ? h`<button type="button" class="breitknopf" data-tu="erinnern">${N.symbol('kalender')}<span><b>In den Handy-Kalender</b><small>Alle Termine als Datei für deinen Kalender</small></span>${N.symbol('weiter')}</button>` : ''}`;
    },
  };
  N.tu.terminart = (el) => { art = el.dataset.art; N.merker.schreiben('terminart', art); N.neuZeichnen(); };
  N.tu.monat = (el) => { monat = L.plusMonate(monat + '-01', +el.dataset.um).slice(0, 7); N.neuZeichnen(); };
  N.tu.tag = (el) => { tag = el.dataset.tag; N.neuZeichnen(); };

  N.tu.terminAuf = (el) => {
    const id = el.dataset.id;
    U.blatt({ titel: 'Termin', klasse: 'halbhoch', inhalt: () => {
      const t = S.hole('termine', id), heute = L.heute();
      if (!t) return null;
      const kosten = N.terminKosten(id), folge = t.folgeId && S.hole('termine', t.folgeId);
      const f = L.faelligkeiten({ termine: [t] }, heute)[0];
      const paar = (a, b) => b && h`<div><dt>${a}</dt><dd class="umbruch">${b}</dd></div>`;
      return h`<p class="termintitel">${t.titel}</p><dl class="daten">${paar('Wann', `${L.TAGE[L.wochentag(t.datum)]}, ${L.datumText(t.datum)}${t.zeit ? `, ${t.zeit} Uhr` : ''}`)}${paar('Ort', t.ort)}${paar('Art', N.art('termine', t.art)[0])}${paar('Notiz', t.notiz)}${t.erledigt && paar('Erledigt', L.datumText(t.erledigtAm || t.datum))}${paar('Ergebnis', t.ergebnis)}${paar('Kosten', kosten && L.euro(kosten.betrag))}${paar('Folgetermin', folge && L.datumText(folge.datum))}</dl>
      <div class="knopfreihe">${!t.erledigt ? h`<button type="button" class="knopf haupt" data-tu="erledigen" data-quelle="termine" data-id="${id}">${N.symbol('haken')} Erledigt</button>` : h`<button type="button" class="knopf" data-tu="wiederOffen" data-id="${id}">Wieder öffnen</button>`}<button type="button" class="knopf" data-tu="aendern" data-typ="termin" data-id="${id}">Bearbeiten</button>${f && f.tage >= 0 ? h`<button type="button" class="knopf" data-tu="kalenderEiner" data-schluessel="${f.schluessel}">${N.symbol('glocke')} In den Kalender</button>` : ''}</div>`;
    } });
  };
  N.tu.wiederOffen = async (el) => {
    const { id, ...t } = S.hole('termine', el.dataset.id) || {};
    if (!id) return;
    const k = await N.kostenFrage(id, 'Termin wieder öffnen');
    if (k === null) return;
    try { await S.schreiben([{ s: 'termine', id, wert: { ...t, erledigt: false, erledigtAm: undefined } }, ...(k === 'weg' ? [{ s: 'ausgaben', id: N.terminKosten(id).id, wert: null }] : [])]); } catch (e) { U.meldung(e.message, { art: 'fehler' }); }
  };

  // ---------- Kalender ----------
  N.dateiGeben = (name, text, typ) => {
    try { S.herunterladen(name, text, typ); return true; } catch (e) { console.warn(e); U.meldung('Herunterladen ist hier gerade nicht möglich.', { art: 'fehler' }); return false; }
  };
  N.tu.kalenderEiner = (el) => {
    const { d, heute, faellig } = N.lage(), f = faellig.find((x) => x.schluessel === el.dataset.schluessel);
    if (!f) return U.meldung('Dieser Termin ist nicht mehr offen.');
    const b = U.blatt({ titel: 'In den Kalender', klasse: 'klein', inhalt: () => h`<p><b>${f.titel}</b><br>${L.datumText(f.datum)}${f.zeit ? `, ${f.zeit} Uhr` : ''}</p><div class="knopfstapel"><button type="button" class="knopf haupt" data-ics>Kalenderdatei (iPhone, Outlook)</button><a class="knopf" href="${L.googleLink(f, d.profil.name)}" target="_blank" rel="noopener">Google Kalender öffnen</a></div>` });
    b.koerper.addEventListener('click', (e) => { if (e.target.closest('[data-ics]') && N.dateiGeben('nala-termin.ics', L.ics([f], [], heute, d.profil.name), 'text/calendar')) b.zu(); });
  };
  N.tu.erinnern = () => {
    const { d, heute, faellig } = N.lage(), aktiv = d.medikamente.filter((m) => ['aktiv', 'geplant'].includes(L.medStatus(m, heute)));
    const b = U.blatt({ titel: 'In den Handy-Kalender', klasse: 'klein', inhalt: () => h`<p>Lade die Datei und öffne sie auf dem Handy. Dann stehen die Termine auch in deinem Kalender und er erinnert dich.</p>
      <ul class="auswahl"><li><label><input type="checkbox" id="ics-termine" ${faellig.length ? h`checked` : h`disabled`}><span><b>Termine, Impfungen, Pflege</b><small>${faellig.length === 1 ? '1 Eintrag' : `${faellig.length} Einträge`}</small></span></label></li><li><label><input type="checkbox" id="ics-med" ${aktiv.length ? h`checked` : h`disabled`}><span><b>Medikamente</b><small>${aktiv.length ? 'Zu jeder Uhrzeit, wiederkehrend' : 'Keine aktiven Medikamente'}</small></span></label></li></ul>
      <p class="hinweistext">Änderst du später etwas, lade die Datei noch einmal. Alte Erinnerungen an Medikamente löschst du vorher im Kalender, sonst kommen sie weiter.</p>`, fuss: h`<button type="button" class="knopf haupt" data-los>Kalenderdatei laden</button>` });
    N.$('[data-los]', b.el).onclick = () => {
      const t = N.$('#ics-termine', b.el).checked, m = N.$('#ics-med', b.el).checked;
      if (!t && !m) return U.meldung('Bitte etwas ankreuzen.');
      if (N.dateiGeben('nala-erinnerungen.ics', L.ics(t ? faellig : [], m ? aktiv : [], heute, d.profil.name), 'text/calendar')) b.zu();
    };
  };
})();
