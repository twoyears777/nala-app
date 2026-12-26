/* App: Start, Wege zwischen den Ansichten, Buehne mit dem 3D-Modell. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { $, $$, h } = N, L = N.logik, S = N.speicher, U = N.ui, A = N.ansichten;
  const TABS = ['nala', 'termine', 'gesundheit', 'tagebuch', 'mehr'];
  let ort = { tab: 'nala', teil: null }, letzterTag = L.heute(), letztesHtml = '';

  // ---------- Wege: #termine, #gesundheit-gewicht ----------
  const lesen = () => {
    const [tab, ...rest] = location.hash.slice(1).split('-'), teil = rest.join('-') || null;
    if (!TABS.includes(tab)) return { tab: 'nala', teil: null };
    return { tab, teil: teil && A[tab].teile?.includes(teil) ? teil : null };
  };
  N.tu.gehe = (el) => { U.alleZu(); location.hash = el.dataset.ziel; };
  addEventListener('hashchange', () => { U.alleZu(); ort = lesen(); letztesHtml = ''; N.neuZeichnen(); scrollTo(0, 0); $('#ansicht').focus({ preventScroll: true }); });

  // ---------- Zeichnen ----------
  const lageText = () => {
    if (S.fehler) return 'Speicher nicht erreichbar';
    if (!S.bereit()) return S.langsam ? 'Deine Daten sind gerade nicht erreichbar' : 'Einträge werden geladen …';
    const { offen: n, gaben, d, heute } = N.lage();
    const geschafft = gaben.length || d.pflege.some((p) => p.verlauf?.includes(heute)) || d.termine.some((t) => t.erledigtAm === heute);
    return n === 0 ? (geschafft ? 'Alles erledigt für heute' : 'Heute steht nichts an') : n === 1 ? '1 Sache steht an' : `${n} Sachen stehen an`;
  };
  const banner = () => {
    if (S.fehler) return h`<p class="banner fehler">${S.fehler}</p>`;
    if (S.langsam) return h`<p class="banner">${S.bereit() ? 'Die Anzeige ist vielleicht nicht aktuell.' : 'Der Speicher antwortet gerade nicht. Sobald er wieder da ist, geht es von selbst weiter.'}</p>`;
    if (S.art === 'geraet' && ort.tab !== 'nala' && !N.merker.lesen('geraetOk')) return h`<p class="banner"><span>Deine Einträge werden nur auf diesem Gerät gespeichert.</span><button type="button" class="textknopf" data-tu="geraetOk">Verstanden</button></p>`;
    if (S.art === 'konto' && S.bereit() && geraetReste.length) return h`<p class="banner"><span>Auf diesem Gerät liegen noch ${geraetReste.length} ältere Einträge.</span><button type="button" class="textknopf" data-tu="resteHolen">Ins Konto übernehmen</button></p>`;
    return '';
  };
  let geraetReste = [], resteGeprueft = false;
  N.tu.geraetOk = () => { N.merker.schreiben('geraetOk', true); N.neuZeichnen(); };
  N.tu.resteHolen = async () => { if (await N.einspielen({ eintraege: geraetReste }, 'Einträge übernehmen?', 'Die Einträge von diesem Gerät kommen in dein Konto. Gleiche Einträge werden ersetzt.')) { S.geraetLeeren(); geraetReste = []; N.neuZeichnen(); } };

  N.neuZeichnen = () => {
    const a = A[ort.tab], p = S.daten().profil, haupt = $('#ansicht');
    document.body.dataset.tab = ort.tab;
    $$('#tabs a').forEach((x) => (x.dataset.tab === ort.tab ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
    if (S.art === 'konto' && S.bereit() && !resteGeprueft) { resteGeprueft = true; geraetReste = S.geraetReste(); }
    $('#hundname').textContent = p.name;
    $('#hundalter').textContent = L.alterText(p.geburtstag, L.heute(), p.ungefaehr);
    $('#hundlage').textContent = lageText();
    $('#geraethinweis').hidden = S.art !== 'geraet';
    const html = String(h`${banner()}${ort.tab !== 'nala' ? h`<div class="seitenkopf">${ort.tab === 'mehr' && ort.teil ? h`<a class="textknopf zurueck" href="#mehr">${N.symbol('zurueck')} Mehr</a>` : h`<h1>${a.titel}</h1>`}<div>${S.bereit() && a.kopf ? a.kopf() : ''}<button type="button" class="rund" data-tu="suche" aria-label="Suchen">${N.symbol('suche')}</button></div></div>` : ''}${S.bereit() ? a.zeichnen(ort.teil) : h`<div class="laden" aria-hidden="true"><i></i><i></i><i></i></div>`}`);
    if (html !== letztesHtml) {
      const aktiv = document.activeElement, k = haupt.contains(aktiv) && aktiv !== haupt ? aktiv.dataset.k || aktiv.id : null, offen = $$('details', haupt).map((x) => x.open);
      haupt.innerHTML = letztesHtml = html;
      const details = $$('details', haupt); if (details.length === offen.length) details.forEach((x, i) => { x.open = offen[i]; });
      if (k) (N.$(`[data-k="${CSS.escape(k)}"]`, haupt) || document.getElementById(k))?.focus({ preventScroll: true });
      a.danach?.();
    }
    punkteNeu();
    U.blaetterNeu();
    N.hund?.pause?.(ort.tab !== 'nala');
  };

  // ---------- Buehne ----------
  const PUNKTE = ['nacken', 'ohren', 'zaehne', 'brust', 'bauch', 'fell', 'pfoten'];
  // Lage auf der Ersatzzeichnung, in Prozent
  const ERSATZ = { ohren: [37, 17], zaehne: [50, 47], nacken: [70, 40], brust: [50, 63], bauch: [36, 74], fell: [67, 67], pfoten: [44, 91] };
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
      N.hund.pause(ort.tab !== 'nala');
    } catch (e) { console.info('3D nicht verfügbar:', e.message); N.hund = null; dreiD = false; b.classList.remove('wartet', 'da'); b.classList.add('ersatz'); ersatzLage(); }
  };

  // ---------- Entwurf ----------
  const entwurf = () => { const o = U.offenesFormular; return o?.beruehrt ? { typ: o.typ, id: o.id, werte: o.werte, am: Date.now() } : null; };
  let warten = null;
  const entwurfOeffnen = () => {
    if (!warten || !S.bereit()) return;
    const e = warten; warten = null;
    if (!e?.typ || !N.formulare[e.typ] || !e.werte || Date.now() - e.am > 864e5) return N.merker.schreiben('entwurf', null);
    const { id, erstellt, ...w } = e.werte;
    if (N.formulare[e.typ](e.id, { ...w, __entwurf: true })) U.meldung('Dein Entwurf ist wieder da.');
  };

  // ---------- Start ----------
  const los = (stand) => {
    ort = lesen();
    warten = stand?.entwurf || N.merker.lesen('entwurf');
    N.fuelle($('#tabs'), [['nala', 'Nala', 'pfote'], ['termine', 'Termine', 'kalender'], ['gesundheit', 'Gesundheit', 'herz'], ['tagebuch', 'Tagebuch', 'buch'], ['mehr', 'Mehr', 'mehr']].map(([id, t, sy]) => h`<a href="#${id}" data-tab="${id}">${N.symbol(sy)}<span>${t}</span></a>`));
    N.fuelle($('#buehnenknoepfe [data-tu=suche]'), N.symbol('suche')); N.fuelle($('#buehnenknoepfe [data-tu=gehe]'), N.symbol('notfall'));
    punkteBauen(); N.neuZeichnen();
    S.starten(() => { N.neuZeichnen(); entwurfOeffnen(); });
    // Erst die Seite zeigen, dann das grosse Modell laden
    requestAnimationFrame(() => setTimeout(hundStarten, 30));
  };
  const tagPruefen = () => { if (document.hidden) return; const t = L.heute(); if (t !== letzterTag || S.bereit()) { letzterTag = t; N.neuZeichnen(); } };
  document.addEventListener('visibilitychange', tagPruefen);
  setInterval(tagPruefen, 60000); // neuer Tag, neue Uhrzeit: Faelligkeiten stimmen auch, wenn die App offen bleibt
  addEventListener('storage', (e) => { if (e.key === 'nala.daten' && S.art === 'geraet') S.geraetNeuLesen(); });
  try { window.claude?.hot?.snapshot(() => ({ entwurf: entwurf() })); } catch (e) { console.warn(e); }
  if (window.claude?.hot?.ready) window.claude.hot.ready(los); else los(window.claude?.hot?.data);
})();
