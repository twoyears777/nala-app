/* Start: was heute ansteht, Schnelleintraege und die Blaetter hinter den Punkten am 3D-Modell. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h } = N, L = N.logik, S = N.speicher, U = N.ui;
  N.ansichten = N.ansichten || {};

  /** Alles fuer heute an einer Stelle berechnet */
  N.lage = () => {
    const d = S.daten(), heute = L.heute(), jetzt = L.jetztZeit();
    const faellig = L.faelligkeiten(d, heute), gaben = L.gaben(d.medikamente, d.tage[heute], heute, jetzt);
    const jetztDran = faellig.filter((f) => f.tage <= 0);
    return { d, heute, faellig, gaben, jetztDran, zonen: L.zonenFaellig(faellig, gaben), offen: jetztDran.filter((f) => f.quelle !== 'profil').length + gaben.filter((g) => !g.gegeben).length };
  };

  const symbolVon = (f) => f.quelle === 'termine' ? N.art('termine', f.art)[1] : f.quelle === 'impfungen' ? 'spritze' : f.quelle === 'profil' ? 'kuchen' : f.zone ? N.art('zonen', f.zone)[1] : f.art === 'vorsorge' ? 'schild' : 'buerste';
  const wannText = (f, heute) => (f.pauseBis && f.tage > 0 ? (f.datum === f.pauseBis ? `Pause bis ${L.datumText(f.datum)}` : `Pause, wieder am ${L.datumText(f.datum)}`) : f.tage >= 0 ? L.relativ(f.datum, heute) : f.quelle === 'termine' ? `war ${L.relativ(f.datum, heute).replace(/^seit /, 'am ')}` : L.ueberfaelligText(f.tage, f.datum)) + (f.zeit ? `, ${f.zeit} Uhr` : '');
  const schutzText = (f) => h`<span class="schutz ${f.schutz.aktiv ? 'gut' : f.pauseBis ? '' : 'rot'}">${f.schutz.aktiv ? 'Schutz wirkt bis etwa' : 'Kein Schutz mehr seit'} ${L.datumText(f.schutz.bis)}</span>`;
  /** Eine faellige Sache als Zeile, ueberall gleich */
  N.faelligZeile = (f, heute, { abhaken = true } = {}) => U.zeile({
    klasse: f.tage < 0 ? 'spaet' : f.tage === 0 ? 'jetzt' : '', symbol: symbolVon(f), titel: f.titel, unter: f.schutz ? h`${wannText(f, heute)}${schutzText(f)}` : wannText(f, heute),
    tu: f.quelle === 'profil' ? 'profilAuf' : f.quelle === 'termine' ? 'terminAuf' : 'aendern',
    daten: f.quelle === 'pflege' ? { typ: 'pflege', id: f.id } : f.quelle === 'impfungen' ? { typ: 'impfung', id: f.id } : { id: f.id },
    vorn: abhaken && f.quelle !== 'profil' ? h`<button type="button" class="abhaken" data-tu="erledigen" data-quelle="${f.quelle}" data-id="${f.id}" data-k="ab-${f.schluessel}" aria-label="${f.titel} erledigen">${N.symbol('haken')}</button>` : '',
  });
  N.gabeZeile = (g, tag, heute) => h`<li class="zeile ${g.gegeben ? 'fertig' : g.verpasst ? 'spaet' : ''}"><button type="button" class="abhaken ${g.gegeben ? 'an' : ''}" role="checkbox" aria-checked="${g.gegeben ? 'true' : 'false'}" data-tu="gabe" data-tag="${tag}" data-schluessel="${g.schluessel}" data-an="${g.gegeben ? '1' : ''}" data-k="g-${tag}-${g.schluessel}" aria-label="${g.med.name} um ${g.zeit} Uhr gegeben">${N.symbol('haken')}</button><button type="button" class="zeilenknopf" data-tu="medAuf" data-id="${g.med.id}" data-k="gm-${tag}-${g.schluessel}"><span class="zsym">${N.symbol('tablette')}</span><span class="ztext"><b>${g.med.name}</b><small>${[g.med.dosis, `${g.zeit} Uhr`, g.gegeben ? (g.schluessel === L.gabeSchluessel(g.med.id, g.zeit) ? 'gegeben' : `schon um ${g.schluessel.slice(-4, -2)}:${g.schluessel.slice(-2)} gegeben`) : g.verpasst && tag === heute ? 'noch offen' : ''].filter(Boolean).join(', ')}</small></span></button></li>`;

  N.freude = () => { N.ton('erledigt'); try { N.hund?.reagieren?.('freude'); } catch (e) { console.warn(e); } };

  // ---------- Abhaken ----------
  // Nach dem Abhaken rueckt die naechste Zeile unter den Finger: Ein Doppeltipp darf sie nicht mit erledigen (sonst fehlt eine Dosis)
  let tipp = { am: -1e9, y: 0 };
  const doppelt = (el) => { const y = el.getBoundingClientRect().top, am = performance.now(), ja = am - tipp.am < 700 && Math.abs(y - tipp.y) < 40; if (!ja) tipp = { am, y }; return ja; };
  N.tu.erledigen = async (el) => {
    const { quelle, id } = el.dataset, heute = L.heute();
    if (quelle === 'termine') return void N.formulare.terminFertig(id);
    if (quelle === 'impfungen') { const i = S.hole('impfungen', id); if (i) N.formulare.impfung(null, { name: i.name, praxis: i.praxis || '' }); return; }
    const p = S.hole('pflege', id);
    if (!p || doppelt(el)) return;
    const { id: _, ...alt } = p;
    if (alt.verlauf?.includes(heute)) return U.meldung('Heute schon erledigt.');
    el.classList.add('an'); el.disabled = true;
    const neu = { ...alt, verlauf: [...(alt.verlauf || []), heute] };
    try { await S.setzen('pflege', id, neu); } catch (e) { return void U.meldung(e.message, { art: 'fehler' }); } finally { el.classList.remove('an'); el.disabled = false; }
    N.freude();
    U.meldung(`${p.titel}: erledigt. Wieder ${L.relativ(L.pflegeNaechste(neu, heute), heute).replace(/^\d/, 'am $&')}.`, { aktion: { text: 'Rückgängig', fn: () => N.pflegeTagWeg(id, heute) } });
  };
  /** Einen Tag aus dem Verlauf nehmen, alles andere am Eintrag bleibt */
  N.pflegeTagWeg = async (id, tag) => { const { id: _, ...p } = S.hole('pflege', id) || {}; if (p.titel) await S.setzen('pflege', id, { ...p, verlauf: (p.verlauf || []).filter((x) => x !== tag) }); };
  N.tu.gabe = async (el) => {
    const { tag, schluessel, an } = el.dataset;
    if (doppelt(el)) return;
    el.classList.toggle('an', !an); el.disabled = true;
    try { await S.gabe(tag, schluessel, an ? false : new Date().toISOString()); if (!an) N.freude(); else N.ton('tippen'); }
    catch (e) { el.classList.toggle('an', !!an); U.meldung(e.message, { art: 'fehler' }); }
    el.disabled = false;
  };
  N.tu.profilAuf = () => { N.formulare.profil(); };

  // ---------- Koerperstelle antippen ----------
  /** Der Punkt am Ohr steht auch fuer die Augen, sonst laegen die Knoepfe uebereinander. */
  const ZUSAMMEN = { ohren: ['ohren', 'augen'] };
  N.punktZonen = (punkt) => ZUSAMMEN[punkt] || [punkt];
  N.punktName = (punkt) => N.punktZonen(punkt).map((z) => N.art('zonen', z)[0]).join(' & ');
  const ZONENTEXT = {
    nacken: 'Impfungen sowie Zecken- und Flohschutz',
    brust: 'Medikamente, Befunde und Untersuchungen', bauch: 'Gewicht, Futter und Entwurmung', pfoten: 'Pfoten und Krallen',
  };
  const neuKnopf = (typ, text, mehr = '') => h`<button type="button" class="knopf" data-tu="neu" data-typ="${typ}" ${mehr}>${N.symbol('plus')} ${text}</button>`;
  const zonenInhalt = (zone) => () => {
    const { d, heute, faellig, gaben } = N.lage();
    const hier = faellig.filter((f) => N.punktZonen(zone).includes(f.zone)), teile = [];
    const eigen = ['nacken', 'brust', 'bauch'].includes(zone);
    if (hier.length) teile.push(h`<ul class="liste">${hier.map((f) => N.faelligZeile(f, heute))}</ul>`);
    if (zone === 'nacken') {
      const ohne = L.aktuelleImpfungen(d.impfungen).filter((i) => !i.naechste);
      if (ohne.length) teile.push(h`<ul class="liste">${ohne.map((i) => U.zeile({ symbol: 'spritze', titel: i.name, unter: `geimpft am ${L.datumText(i.datum)}, nächste nicht eingetragen`, tu: 'aendern', daten: { typ: 'impfung', id: i.id } }))}</ul>`);
      if (!d.impfungen.length) teile.push(h`<p>Noch keine Impfung eingetragen.</p>`);
      teile.push(h`<div class="knopfreihe">${neuKnopf('impfung', 'Impfung')}<button type="button" class="knopf" data-tu="gehe" data-ziel="gesundheit-impfungen">Impfpass öffnen</button></div>`);
    }
    if (zone === 'brust') {
      if (gaben.length) teile.unshift(h`<h3>Heute geben</h3><ul class="liste">${gaben.map((g) => N.gabeZeile(g, heute, heute))}</ul>`);
      const b = d.befunde.filter((x) => !x.vorbei);
      if (b.length) teile.push(h`<h3>Zu beachten</h3><ul class="liste">${b.map((x) => U.zeile({ symbol: N.art('befunde', x.art)[1], titel: x.name, unter: N.art('befunde', x.art)[0], tu: 'aendern', daten: { typ: 'befund', id: x.id } }))}</ul>`);
      if (!teile.length) teile.push(h`<p>Keine Medikamente oder Befunde eingetragen.</p>`);
      teile.push(h`<div class="knopfreihe">${neuKnopf('medikament', 'Medikament')}${neuKnopf('befund', 'Befund')}${neuKnopf('tagebuch', 'Symptom', h`data-art="symptom"`)}</div>`);
    }
    if (zone === 'bauch') {
      const g = L.letztesGewicht(d.gewicht), f = g && L.futter(g.kg, d.profil.kcal, d.profil.faktor);
      teile.unshift(g ? h`<p class="grosszahl"><b>${L.kg(g.kg)}</b><span>gewogen ${L.relativ(g.datum, heute).replace(/^seit /, 'am ')}</span></p>${f && h`<p class="hinweistext">Futter-Richtwert: etwa ${f.kcal} kcal am Tag${f.gramm ? `, das sind rund ${f.gramm} g` : ''}.</p>`}` : h`<p>Noch kein Gewicht eingetragen.</p>`);
      teile.push(h`<div class="knopfreihe">${neuKnopf('gewicht', 'Gewicht')}<button type="button" class="knopf" data-tu="neu" data-typ="futter">Futter einstellen</button>${d.gewicht.length ? h`<button type="button" class="knopf" data-tu="gehe" data-ziel="gesundheit-gewicht">Verlauf</button>` : ''}</div>`);
    }
    if (!eigen) {
      if (!hier.length) teile.push(h`<p>Hier ist noch keine Aufgabe eingeplant.</p>`);
      teile.push(h`<div class="knopfreihe">${neuKnopf('pflege', 'Aufgabe', h`data-zone="${zone}"`)}${!d.pflege.length ? h`<button type="button" class="knopf" data-tu="vorlagen">Vorlagen ansehen</button>` : ''}</div>`);
    }
    return h`${ZONENTEXT[zone] && h`<p class="unterzeile">${ZONENTEXT[zone]}</p>`}${teile}`;
  };
  N.zoneOeffnen = (zone) => {
    if (!S.bereit()) return U.meldung('Einen Moment, deine Daten werden noch geladen.');
    N.ton('tippen'); N.hund?.fokus?.(zone); N.merker.schreiben('punktgetippt', true);
    U.blatt({ titel: N.punktName(zone), klasse: 'halbhoch', inhalt: zonenInhalt(zone), zu: () => N.hund?.fokus?.(null) });
  };
  N.tu.zone = (el) => N.zoneOeffnen(el.dataset.zone);

  // ---------- Seite ----------
  const schritte = (d) => [
    ['Geburtstag eintragen', !!d.profil.geburtstag, 'kuchen', { typ: 'profil' }], ['Tierarztpraxis hinterlegen', d.kontakte.some((k) => k.rolle === 'tierarzt'), 'telefon', { typ: 'kontakt' }],
    ['Impfungen aus dem Impfpass übertragen', d.impfungen.length > 0, 'spritze', { typ: 'impfung' }], ['Pflegeplan zusammenstellen', d.pflege.length > 0, 'buerste', null], ['Erstes Gewicht eintragen', d.gewicht.length > 0, 'waage', { typ: 'gewicht' }],
  ];
  const SCHNELL = [['', 'gesundheit-pflege', 'Pflege', 'buerste'], ['termin', 'tierarzt', 'Tierarzt', 'herz'], ['medikament', '', 'Medizin', 'tablette'], ['tagebuch', 'symptom', 'Symptom', 'puls'], ['gewicht', '', 'Gewicht', 'waage'], ['tagebuch', 'notiz', 'Notiz', 'notiz']];
  N.ansichten.nala = {
    titel: 'Nala',
    zeichnen() {
      const { d, heute, faellig, gaben, jetztDran } = N.lage();
      const demnaechst = faellig.filter((f) => f.tage > 0 && f.tage <= 45).slice(0, 4);
      const s = schritte(d), zeigen = s.some((x) => !x[1]) && !N.merker.lesen('schritteWeg');
      const schutz = faellig.filter((f) => f.schutz && f.tage > 0 && !demnaechst.includes(f)); // sonst steht es schon in einer der Listen
      return h`<div class="schnell" role="group" aria-label="Schnell eintragen">${SCHNELL.map(([typ, art, t, sy]) => h`<button type="button" ${typ ? h`data-tu="neu" data-typ="${typ}" ${art && h`data-art="${art}"`}` : h`data-tu="gehe" data-ziel="${art}"`} data-k="s-${typ}${art}">${N.symbol(sy)}<span>${t}</span></button>`)}</div>
      <section><h2>Heute</h2>${jetztDran.length || gaben.length ? h`<ul class="liste">${jetztDran.map((f) => N.faelligZeile(f, heute))}${gaben.map((g) => N.gabeZeile(g, heute, heute))}</ul>` : h`<p class="ruhig">${N.symbol('haken')} Heute steht nichts an.</p>`}</section>
      ${schutz.length ? h`<ul class="liste">${schutz.map((f) => U.zeile({ symbol: 'schild', titel: f.titel, unter: schutzText(f), tu: 'aendern', daten: { typ: 'pflege', id: f.id } }))}</ul>` : ''}
      ${N.checkDa() ? h`<ul class="liste">${N.checkZeile()}</ul>` : ''}
      ${N.installHinweis()}
      ${zeigen ? h`<section><div class="kopfzeile"><h2>Erste Schritte</h2><button type="button" class="textknopf" data-tu="schritteWeg">Ausblenden</button></div><ul class="liste">${s.map(([t, fertig, sy, daten]) => fertig ? h`<li class="zeile fertig"><span class="zeilenknopf"><span class="zsym">${N.symbol('haken')}</span><span class="ztext"><b>${t}</b></span></span></li>` : U.zeile({ symbol: sy, titel: t, tu: daten ? 'neu' : 'vorlagen', daten: daten || {}, rechts: N.symbol('weiter') }))}</ul></section>` : ''}
      ${demnaechst.length ? h`<section><div class="kopfzeile"><h2>Demnächst</h2><button type="button" class="textknopf" data-tu="gehe" data-ziel="termine">Alle Termine</button></div><ul class="liste">${demnaechst.map((f) => N.faelligZeile(f, heute, { abhaken: false }))}</ul></section>` : ''}`;
    },
  };
  N.tu.schritteWeg = () => { N.merker.schreiben('schritteWeg', true); N.neuZeichnen(); };
})();
