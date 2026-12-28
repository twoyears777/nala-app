/* App: Start, Wege zwischen den Ansichten, Buehne mit dem 3D-Modell. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { $, $$, h } = N, L = N.logik, S = N.speicher, U = N.ui, A = N.ansichten;
  const TABS = ['nala', 'termine', 'gesundheit', 'tagebuch', 'mehr'];
  let ort = { tab: 'nala', teil: null }, letztesHtml = '';

  // ---------- Wege: #termine, #gesundheit-gewicht ----------
  const lesen = () => {
    const [tab, ...rest] = location.hash.slice(1).split('-'), teil = rest.join('-') || null;
    if (!TABS.includes(tab)) return { tab: 'nala', teil: null };
    return { tab, teil: teil && A[tab].teile?.includes(teil) ? teil : null };
  };
  N.tu.gehe = (el) => U.gehe(el.dataset.ziel);
  addEventListener('hashchange', () => { U.alleZu(); if (N.codeAusAdresse()) letztesHtml = ''; ort = lesen(); letztesHtml = ''; N.neuZeichnen(); scrollTo(0, 0); $('#ansicht').focus({ preventScroll: true }); });

  // ---------- Zeichnen ----------
  const lageText = () => {
    if (!S.angemeldet()) return '';
    if (!S.bereit()) return S.zustand().art === 'gesichert' ? 'Einträge werden geladen …' : 'Deine Einträge sind gerade nicht erreichbar';
    const { offen: n, gaben, d, heute, jetztDran } = N.lage();
    if (!n && jetztDran.some((f) => f.quelle === 'profil')) return `Heute hat ${d.profil.name} Geburtstag`;
    const geschafft = gaben.length || d.pflege.some((p) => p.verlauf?.includes(heute)) || d.termine.some((t) => t.erledigtAm === heute);
    return n === 0 ? (geschafft ? 'Alles erledigt für heute' : 'Heute steht nichts an') : n === 1 ? '1 Sache steht an' : `${n} Sachen stehen an`;
  };
  const banner = () => {
    const z = S.zustand(), ab = S.abgelehnt().length;
    return h`
      ${ab && !(ort.tab === 'mehr' && ort.teil === 'sicherung') ? h`<p class="banner fehler"><span>${ab === 1 ? 'Eine Änderung konnte' : `${ab} Änderungen konnten`} nicht gesichert werden.</span><a class="textknopf" href="#mehr-sicherung">Ansehen</a></p>` : ''}
      ${S.fluechtig ? h`<p class="banner fehler">Dieser Browser kann keine Kopie auf dem Gerät aufheben. Lass die App offen, bis „Gesichert“ dasteht.</p>` : ''}
      ${!S.bereit() && z.art !== 'gesichert' ? h`<p class="banner">${z.art === 'offline' && !navigator.onLine ? 'Kein Internet. Auf diesem Gerät liegt noch keine Kopie, deshalb geht es weiter, sobald du wieder online bist.' : 'Der Server antwortet gerade nicht. Sobald er wieder da ist, geht es von selbst weiter.'}</p>${N.notNummern()}`
        : z.art === 'stoerung' ? h`<p class="banner fehler">${z.text}.</p>` : z.art === 'offline' && ort.tab !== 'nala' ? h`<p class="banner still">${z.text}</p>` : ''}`;
  };

  N.neuZeichnen = () => {
    const drin = S.angemeldet() || U.offen(); // ein offenes Blatt darf erst zu Ende gebracht werden
    const a = drin ? A[ort.tab] : N.anmeldeseite, tab = drin ? ort.tab : 'nala', p = S.daten().profil, haupt = $('#ansicht'), z = S.zustand();
    document.body.dataset.tab = tab; document.body.classList.toggle('draussen', !drin);
    N.darstellung.anwenden();
    $$('#tabs a').forEach((x) => (x.dataset.tab === ort.tab ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
    $('#hundname').textContent = p.name;
    $('#hundalter').textContent = !drin ? '' : L.alterText(p.geburtstag, L.heute(), p.ungefaehr);
    $('#hundlage').textContent = lageText();
    const st = $('#sicherstand'); st.hidden = !S.bereit(); st.className = `stand ${z.art}`; if ($('span', st).textContent !== z.text) $('span', st).textContent = z.text;
    const html = !drin ? String(a.zeichnen()) : String(h`${banner()}${ort.tab !== 'nala' ? h`<div class="seitenkopf">${ort.tab === 'mehr' && ort.teil ? h`<a class="textknopf zurueck" href="#mehr">${N.symbol('zurueck')} Mehr</a>` : h`<h1>${a.titel}</h1>`}<div>${S.bereit() && a.kopf ? a.kopf() : ''}<button type="button" class="rund" data-tu="suche" aria-label="Suchen">${N.symbol('suche')}</button></div></div>` : ''}${S.bereit() ? a.zeichnen(ort.teil) : h`<div class="laden" aria-hidden="true"><i></i><i></i><i></i></div>`}`);
    if (html !== letztesHtml) {
      const aktiv = document.activeElement, k = haupt.contains(aktiv) && aktiv !== haupt ? aktiv.dataset.k || aktiv.id : null, offen = $$('details', haupt).map((x) => x.open);
      haupt.innerHTML = letztesHtml = html;
      const details = $$('details', haupt); if (details.length === offen.length) details.forEach((x, i) => { x.open = offen[i]; });
      if (k) (N.$(`[data-k="${CSS.escape(k)}"]`, haupt) || document.getElementById(k) || haupt).focus({ preventScroll: true });
      a.danach?.();
    }
    a.immer?.();
    punkteNeu();
    U.blaetterNeu();
    N.bilderNeu();
    N.hund?.pause?.(tab !== 'nala');
  };
  N.blaetterZu = () => { if (!S.angemeldet()) N.neuZeichnen(); };

  // ---------- Buehne ----------
  const PUNKTE = ['nacken', 'ohren', 'zaehne', 'brust', 'bauch', 'fell', 'pfoten'];
  // Lage auf der Ersatzzeichnung, in Prozent
  const ERSATZ = { ohren: [37, 17], zaehne: [33, 46], nacken: [70, 40], brust: [50, 63], bauch: [36, 74], fell: [67, 67], pfoten: [44, 91] };
  let knoepfe = {}, dreiD = false;
  const punkteBauen = () => {
    N.fuelle($('#punkte'), PUNKTE.map((z) => h`<button type="button" class="punkt" data-tu="zone" data-zone="${z}">${N.symbol(N.art('zonen', z)[1])}<i hidden></i><span>${N.punktName(z)}</span></button>`));
    $$('#punkte .punkt').forEach((b) => { knoepfe[b.dataset.zone] = b; });
    ersatzLage();
  };
  const ersatzLage = () => { if (!dreiD) for (const z of PUNKTE) { const b = knoepfe[z]; b.style.transform = ''; b.style.left = ERSATZ[z][0] + '%'; b.style.top = ERSATZ[z][1] + '%'; } };
  const punkteNeu = () => {
    const zonen = S.bereit() ? N.lage().zonen : {};
    for (const z of PUNKTE) {
      const b = knoepfe[z], n = N.punktZonen(z).reduce((s, x) => s + (zonen[x] || 0), 0), t = N.punktName(z);
      b.classList.toggle('faellig', n > 0); b.setAttribute('aria-label', n ? `${t}: ${n} fällig` : t);
      const i = $('i', b); i.hidden = !n; i.textContent = n;
    }
    $('#tipphilfe').hidden = !!N.merker.lesen('punktgetippt');
  };
  /** Knoepfe ueber dem Modell mitfuehren und sanft auseinanderschieben, damit sich keine zwei ueberdecken */
  const punkteFuehren = () => {
    const l = N.hund.punktLage(), W = $('#buehne').clientWidth, H = $('#buehne').clientHeight, p = l.map((x) => ({ ...x }));
    const maul = p.find((x) => x.id === 'zaehne'); if (maul) maul.y += H * 0.075; // unter das Kinn, damit Augen und Schnauze frei bleiben
    for (let r = 0; r < 6; r++) for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const dx = p[j].x - p[i].x, dy = p[j].y - p[i].y, d = Math.hypot(dx, dy) || 1;
      if (d < 46) { const s = (46 - d) / 2 / d; p[i].x -= dx * s; p[i].y -= dy * s; p[j].x += dx * s; p[j].y += dy * s; }
    }
    for (const q of p) {
      const b = knoepfe[q.id]; if (!b) continue;
      b.style.transform = `translate(${Math.max(24, Math.min(W - 24, q.x)).toFixed(1)}px,${Math.max(24, Math.min(H - 24, q.y)).toFixed(1)}px) translate(-50%,-50%)`;
      if (b.classList.contains('hinten') === q.sichtbar) b.classList.toggle('hinten', !q.sichtbar);
    }
  };
  const nachladen = (src) => new Promise((ja, nein) => { const s = document.createElement('script'); s.src = src; s.onload = ja; s.onerror = () => nein(new Error(src)); document.head.append(s); });
  const hundStarten = async () => {
    const b = $('#buehne');
    try {
      await nachladen('js/modell-daten.js'); await nachladen('js/hund3d.js');
      const bereit = () => { if (dreiD) return; dreiD = true; for (const z of PUNKTE) { knoepfe[z].style.left = knoepfe[z].style.top = '0'; } b.classList.add('da'); b.classList.remove('wartet'); try { punkteFuehren(); } catch (e) { console.warn(e); } };
      N.hund = N.hund3d?.starten($('#hund'), { punkte: PUNKTE.map((z) => ({ id: z, zone: z })), beiPunkt: (id) => N.zoneOeffnen(id), beiStreicheln: () => N.ton('streicheln'), beiBereit: () => setTimeout(bereit, 0) }) || null;
      if (!N.hund) throw new Error('kein WebGL2');
      N.hund.beiBild(() => { if (dreiD) punkteFuehren(); });
      N.hund.pause(document.body.dataset.tab !== 'nala');
    } catch (e) { console.info('3D nicht verfügbar:', e.message); N.hund = null; dreiD = false; b.classList.remove('wartet', 'da'); b.classList.add('ersatz'); $('#tipphilfe').textContent = 'Tippe auf einen Punkt'; ersatzLage(); }
  };

  // ---------- Entwurf ----------
  let warten = null;
  const entwurfOeffnen = () => {
    if (!warten || !S.bereit()) return;
    const e = warten; warten = null;
    if (!e?.typ || !N.formulare[e.typ] || !e.werte || Date.now() - e.am > 864e5) return N.merker.schreiben('entwurf', null);
    const { id, erstellt, ...w } = e.werte;
    if (N.formulare[e.typ](e.id, { ...w, __entwurf: true, __urspr: e.urspr, ...(e.neu && !e.id ? { __neu: e.neu } : {}) })) U.meldung('Dein Entwurf ist wieder da.');
    else N.merker.schreiben('entwurf', null); // Eintrag gibt es nicht mehr
  };

  /** Sitzung zu Ende, waehrend ein Formular offen ist: nach dem Anmelden geht es dort weiter */
  const formularBeiEnde = () => {
    const o = U.offenesFormular;
    if (!o || S.angemeldet()) return;
    o.behalten = S.rausgeworfen() && o.beruehrt;
    if (o.behalten) { U.entwurfMerken(); warten = N.merker.lesen('entwurf'); } else o.beruehrt = false;
    o.blatt.zu(true);
    if (o.behalten) setTimeout(() => U.meldung('Bitte melde dich neu an. Dein angefangener Eintrag ist danach wieder da.'), 0);
  };

  // ---------- Offline-Dateien und neue Versionen (sw.js) ----------
  // Neue Versionen kommen still: geladen im Hintergrund, übernommen beim Start oder sobald die App in den Hintergrund geht.
  // Nie, solange etwas offen ist (Formular, Blatt, Rückgängig-Meldung, getipptes Kennwort, Dateiauswahl).
  let beruehrt = false, dateiwahl = false;
  const frei = () => !dateiwahl && !(S.fluechtig && S.zustand().offen) && !U.offenesFormular && !$('dialog[open]') && !$('.meldung:not([hidden])')
    && ![...document.querySelectorAll('input[type=password],input[type=text],input[type=search],textarea')].some((x) => !x.readOnly && x.value);
  const dienstStarten = async () => {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    addEventListener('pointerdown', () => { beruehrt = true; }, true);
    addEventListener('keydown', () => { beruehrt = true; }, true);
    addEventListener('click', (e) => { if (e.target.closest?.('input[type=file]')) dateiwahl = true; }, true); // die Auswahl legt die App in den Hintergrund
    try {
      const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      if (!reg) return;
      let veraltet = false, laedt = false;
      const jetzt = () => (document.hidden || !beruehrt) && frei();
      const versuchen = () => {
        if (laedt || !navigator.serviceWorker.controller || !jetzt()) return;
        if (veraltet) { laedt = true; location.reload(); } else reg.waiting?.postMessage('uebernehmen'); // danach kommt controllerchange
      };
      navigator.serviceWorker.addEventListener('controllerchange', () => { veraltet = true; versuchen(); });
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') versuchen(); }); });
      let zuletzt = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return versuchen();
        if (Date.now() - zuletzt > 6e5) { zuletzt = Date.now(); reg.update().catch(() => {}); }
      });
      versuchen();
    } catch (e) { console.warn('Offline-Dateien', e); }
  };

  // ---------- Start ----------
  const los = () => {
    if (history.state?.nalaBlatt) history.replaceState(null, '');
    N.codeAusAdresse();
    ort = lesen();
    warten = N.merker.lesen('entwurf');
    N.fuelle($('#tabs'), [['nala', 'Nala', 'pfote'], ['termine', 'Termine', 'kalender'], ['gesundheit', 'Gesundheit', 'herz'], ['tagebuch', 'Tagebuch', 'buch'], ['mehr', 'Mehr', 'mehr']].map(([id, t, sy]) => h`<a href="#${id}" data-tab="${id}">${N.symbol(sy)}<span>${t}</span></a>`));
    N.fuelle($('#buehnenknoepfe [data-tu=suche]'), N.symbol('suche')); N.fuelle($('#buehnenknoepfe [data-tu=gehe]'), N.symbol('notfall'));
    punkteBauen(); N.neuZeichnen();
    S.starten(() => { formularBeiEnde(); N.neuZeichnen(); entwurfOeffnen(); N.mitteilungen.auffrischen(); });
    // Erst die Seite zeigen, dann das grosse Modell laden
    requestAnimationFrame(() => setTimeout(hundStarten, 30));
    if (document.readyState === 'complete') setTimeout(dienstStarten, 500); else addEventListener('load', () => setTimeout(dienstStarten, 500), { once: true });
  };
  // Neuer Tag, neue Uhrzeit: Faelligkeiten stimmen auch, wenn die App offen bleibt
  const tagPruefen = () => { if (!document.hidden) N.neuZeichnen(); };
  document.addEventListener('visibilitychange', tagPruefen);
  setInterval(tagPruefen, 60000);
  los();
})();
