/*
 * klang.js: kleine Klänge der Nala-App.
 *
 * Alles wird im Moment des Abspielens mit der Web Audio API erzeugt, es gibt keine Audiodateien.
 * Leitbild: Holz und Filz. Töne sind weich angeschlagene Holzstäbe, Geräusche gefiltertes Rauschen.
 *
 * Nach außen:
 *   N.klang.an            true/false, gemerkt in localStorage 'nala.klang'
 *   N.klang.setzen(bool)  Ton ein- oder ausschalten
 *   N.klang.spiele(name)  tippen, streicheln, freude, erledigt, gespeichert, geloescht, hinweis
 * Nichts davon wirft einen Fehler. Klang ist Beiwerk: Geht etwas nicht, bleibt es still.
 */
(function () {
  'use strict';

  const N = (window.Nala = window.Nala || {});

  const SPEICHER_NAME = 'nala.klang';
  const HOECHSTENS_STIMMEN = 5;    // so viele Klänge dürfen gleichzeitig ausklingen
  const HOECHSTENS_WARTEN = 300;   // ms; braucht das Aufwecken länger, käme der Klang zu spät
  const PEGEL_LINEAR = 0.22;       // bis hier bleibt das Signal unverändert ...
  const PEGEL_GRENZE = 0.32;       // ... und darüber kommt es nie hinaus

  // ---------------------------------------------------------------- Bausteine

  /** Rauschen (1 s) je AudioContext, einmal berechnet. Leicht geglättet, damit es nicht zischt. */
  const rauschSpeicher = new WeakMap();
  function rauschen(ctx) {
    let puffer = rauschSpeicher.get(ctx);
    if (!puffer) {
      puffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate), ctx.sampleRate);
      const werte = puffer.getChannelData(0);
      let vorher = 0;
      for (let i = 0; i < werte.length; i++) {
        vorher = vorher * 0.5 + (Math.random() * 2 - 1) * 0.5;
        werte[i] = vorher;
      }
      rauschSpeicher.set(ctx, puffer);
    }
    return puffer;
  }

  function filter(ctx, art, frequenz, guete) {
    const f = ctx.createBiquadFilter();
    f.type = art;
    f.frequency.value = frequenz;
    f.Q.value = guete;
    return f;
  }

  /** Hüllkurve: weich an, natürlich aus, am Ende echte Null. So knackst nichts. */
  function huelle(gain, zeit, spitze, anstieg, dauer) {
    gain.setValueAtTime(0, zeit);
    gain.linearRampToValueAtTime(spitze, zeit + anstieg);
    gain.exponentialRampToValueAtTime(spitze * 0.003, zeit + dauer - 0.01);
    gain.linearRampToValueAtTime(0, zeit + dauer);
  }

  /** Startet eine Quelle und verbindet sie der Reihe nach mit allen Knoten bis zum Ziel. */
  function verbinden(stimme, quelle, knoten, zeit, dauer, versatz) {
    let letzter = quelle;
    knoten.forEach(function (k) { letzter.connect(k); letzter = k; });
    letzter.connect(stimme.ziel);
    if (versatz === undefined) quelle.start(zeit); else quelle.start(zeit, versatz);
    quelle.stop(zeit + dauer + 0.01);
    stimme.knoten.push(quelle);
    stimme.knoten.push.apply(stimme.knoten, knoten);
    if (zeit + dauer > stimme.ende) { stimme.ende = zeit + dauer; stimme.letzteQuelle = quelle; }
  }

  /**
   * Angeschlagener Holzstab: Grundton plus zwei leise Obertöne im Verhältnis eines Marimbastabs.
   * Die Obertöne verklingen viel schneller, das macht den Ton hölzern statt elektronisch.
   */
  function holz(stimme, zeit, frequenz, pegel, dauer, anstieg) {
    const teile = [
      { mal: 1, laut: 1, lang: 1 },
      { mal: 3.93, laut: 0.16, lang: 0.35 },
      { mal: 9.2, laut: 0.04, lang: 0.18 }
    ];
    teile.forEach(function (teil) {
      const ctx = stimme.ctx;
      const ton = ctx.createOscillator();
      const lautstaerke = ctx.createGain();
      const laenge = Math.max(0.04, dauer * teil.lang);
      ton.type = 'sine';
      ton.frequency.value = frequenz * teil.mal;
      huelle(lautstaerke.gain, zeit, pegel * teil.laut, anstieg || 0.004, laenge);
      verbinden(stimme, ton, [lautstaerke], zeit, laenge);
    });
  }

  /** Gedämpfter Tupfer: das Geräusch des Filzschlägels beim Auftreffen. */
  function filz(stimme, zeit, frequenz, pegel, dauer) {
    const ctx = stimme.ctx;
    const quelle = ctx.createBufferSource();
    const lautstaerke = ctx.createGain();
    quelle.buffer = rauschen(ctx);
    huelle(lautstaerke.gain, zeit, pegel, 0.004, dauer);
    verbinden(stimme, quelle, [filter(ctx, 'lowpass', frequenz, 0.5), lautstaerke],
      zeit, dauer, Math.random() * 0.5);
  }

  /** Eine Hand, die durchs Fell streicht: Rauschen, das an- und abschwillt und dabei leicht rieselt. */
  function fell(stimme, zeit, pegel, dauer) {
    const ctx = stimme.ctx;
    const quelle = ctx.createBufferSource();
    const band = filter(ctx, 'bandpass', 1100, 0.6);
    const weich = filter(ctx, 'lowpass', 2600, 0.4);
    const lautstaerke = ctx.createGain();
    quelle.buffer = rauschen(ctx);

    // Tonlage wandert mit der Handbewegung hinauf und wieder zurück, jedes Mal etwas anders.
    const hoch = 1500 + Math.random() * 500;
    band.frequency.setValueAtTime(1000, zeit);
    band.frequency.linearRampToValueAtTime(hoch, zeit + dauer * 0.45);
    band.frequency.linearRampToValueAtTime(900, zeit + dauer);

    const schritte = 14;
    lautstaerke.gain.setValueAtTime(0, zeit);
    for (let i = 1; i < schritte; i++) {
      const bogen = Math.pow(Math.sin(Math.PI * i / schritte), 2.4);
      const riesel = 0.7 + Math.random() * 0.3;
      lautstaerke.gain.linearRampToValueAtTime(pegel * bogen * riesel, zeit + dauer * i / schritte);
    }
    lautstaerke.gain.linearRampToValueAtTime(0, zeit + dauer);
    verbinden(stimme, quelle, [band, weich, lautstaerke], zeit, dauer, Math.random() * 0.4);
  }

  // ---------------------------------------------------------------- Die sieben Klänge
  // abstand: frühestens nach so vielen ms darf derselbe Klang wieder erklingen.

  const KLAENGE = {
    // Fingerkuppe auf Holz
    tippen: { abstand: 60, bauen: function (s, t) {
      holz(s, t, 520 * (0.98 + Math.random() * 0.04), 0.07, 0.09);
      filz(s, t, 1200, 0.06, 0.04);
    } },
    // sanftes Fellrascheln
    streicheln: { abstand: 220, bauen: function (s, t) {
      fell(s, t, 0.17, 0.36 + Math.random() * 0.03);
    } },
    // kleines helles Motiv aufwärts: C, E, G
    freude: { abstand: 400, bauen: function (s, t) {
      holz(s, t, 523.25, 0.085, 0.22);
      holz(s, t + 0.085, 659.25, 0.085, 0.22);
      holz(s, t + 0.17, 783.99, 0.1, 0.32);
      filz(s, t, 1500, 0.04, 0.04);
    } },
    // zwei Töne aufwärts (Quinte): abgehakt
    erledigt: { abstand: 250, bauen: function (s, t) {
      holz(s, t, 392, 0.09, 0.16);
      holz(s, t + 0.09, 587.33, 0.1, 0.28);
      filz(s, t, 1100, 0.05, 0.04);
    } },
    // ein einzelner runder Ton: liegt sicher in der Schublade
    gespeichert: { abstand: 250, bauen: function (s, t) {
      holz(s, t, 440, 0.095, 0.24, 0.006);
      filz(s, t, 900, 0.07, 0.06);
    } },
    // kleiner Schritt abwärts, vor allem Filz: weggelegt
    geloescht: { abstand: 250, bauen: function (s, t) {
      holz(s, t, 392, 0.05, 0.12, 0.008);
      holz(s, t + 0.075, 329.63, 0.05, 0.16, 0.008);
      filz(s, t, 700, 0.07, 0.1);
    } },
    // zweimal leise an den Türrahmen geklopft
    hinweis: { abstand: 500, bauen: function (s, t) {
      holz(s, t, 493.88, 0.06, 0.16, 0.01);
      holz(s, t + 0.14, 493.88, 0.05, 0.22, 0.01);
    } }
  };

  /** Baut einen Klang in einen beliebigen (auch Offline-)Kontext und gibt die Stimme zurück. */
  function bauen(ctx, ziel, name, zeit) {
    const stimme = { ctx: ctx, ziel: ziel, knoten: [], ende: 0, letzteQuelle: null };
    KLAENGE[name].bauen(stimme, zeit);
    return stimme;
  }

  /**
   * Ausgang für alle Klänge: Hauptregler, dann eine weiche Begrenzung.
   * Ein Kompressor-Knoten scheidet aus, weil er leise Klänge von selbst anhebt.
   */
  function ausgangBauen(ctx) {
    const regler = ctx.createGain();
    const grenze = ctx.createWaveShaper();
    const kurve = new Float32Array(2049);
    const spielraum = PEGEL_GRENZE - PEGEL_LINEAR;
    for (let i = 0; i < kurve.length; i++) {
      const x = i / 1024 - 1;
      const betrag = Math.abs(x);
      const begrenzt = betrag <= PEGEL_LINEAR ? betrag
        : PEGEL_LINEAR + spielraum * Math.tanh((betrag - PEGEL_LINEAR) / spielraum);
      kurve[i] = x < 0 ? -begrenzt : begrenzt;
    }
    grenze.curve = kurve;
    regler.connect(grenze);
    grenze.connect(ctx.destination);
    return regler;
  }

  // ---------------------------------------------------------------- Einstellung

  function gemerktLesen() {
    try { return window.localStorage.getItem(SPEICHER_NAME) !== 'false'; } catch (e) { return true; }
  }

  let an = gemerktLesen();

  function setzen(wert) {
    an = !!wert;
    try { window.localStorage.setItem(SPEICHER_NAME, String(an)); } catch (e) { /* gilt dann bis zum Neuladen */ }
    if (!an) verstummen();
  }

  // ---------------------------------------------------------------- Abspielen

  let kontext = null;
  let ausgang = null;
  let stimmen = [];
  let wartend = null;             // Klang, der auf das Aufwecken des Kontexts wartet
  let letzterStand = null;        // Uhrenvergleich, um einen hängenden Kontext zu erkennen
  const zuletzt = {};             // Zeitpunkt der letzten Auslösung je Klang

  function jetzt() { return window.performance ? performance.now() : Date.now(); }

  function darfKlingen() { return an && !document.hidden; }

  /** Ohne Nutzeraktion bliebe der Kontext gesperrt. Kennt der Browser die Abfrage nicht, versuchen wir es. */
  function nutzerWarAktiv() {
    const aktivierung = navigator.userActivation;
    return !aktivierung || aktivierung.hasBeenActive;
  }

  function freigeben(stimme) {
    stimmen = stimmen.filter(function (s) { return s !== stimme; });
    stimme.knoten.forEach(function (k) { try { k.disconnect(); } catch (e) { /* schon getrennt */ } });
    stimme.knoten = [];
  }

  /** Laufende Klänge in wenigen Millisekunden ausblenden. */
  function verstummen() {
    wartend = null;
    try {
      if (!kontext) return;
      ausgang.gain.cancelScheduledValues(kontext.currentTime);
      ausgang.gain.setTargetAtTime(0, kontext.currentTime, 0.008);
    } catch (e) { /* dann klingt es von selbst aus */ }
  }

  function kontextVerwerfen() {
    const alt = kontext;
    stimmen.slice().forEach(freigeben);
    kontext = ausgang = letzterStand = null;
    try {
      const ergebnis = alt && alt.state !== 'closed' && alt.close();
      if (ergebnis && ergebnis.catch) ergebnis.catch(function () {});
    } catch (e) { /* war schon zu */ }
  }

  /**
   * iOS meldet nach Anruf oder Sperrbildschirm manchmal 'running', obwohl die Uhr steht.
   * Dann hilft nur ein neuer Kontext.
   */
  function haengt() {
    return kontext.state === 'running' && letzterStand !== null &&
      jetzt() - letzterStand.echt > 1000 && kontext.currentTime === letzterStand.audio;
  }

  function kontextHolen() {
    if (kontext && (kontext.state === 'closed' || haengt())) kontextVerwerfen();
    if (kontext) return kontext;
    const Kontext = window.AudioContext || window.webkitAudioContext;
    if (!Kontext) return null;
    // 'ambient': mischt sich unter laufende Musik, statt sie auf dem iPhone anzuhalten.
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { /* unwichtig */ }
    const neu = new Kontext();
    ausgang = ausgangBauen(neu);
    kontext = neu;
    return kontext;
  }

  function abspielen(name) {
    if (stimmen.length >= HOECHSTENS_STIMMEN) return;
    const t = kontext.currentTime;
    letzterStand = { echt: jetzt(), audio: t };
    ausgang.gain.cancelScheduledValues(t);
    ausgang.gain.setValueAtTime(1, t);

    const stimme = bauen(kontext, ausgang, name, t + 0.005);
    stimmen.push(stimme);
    stimme.letzteQuelle.onended = function () { freigeben(stimme); };
  }

  function wartendenAbspielen() {
    try {
      const w = wartend;
      if (!w || !kontext || kontext.state !== 'running') return;
      wartend = null;
      if (darfKlingen() && jetzt() - w.zeit <= HOECHSTENS_WARTEN) abspielen(w.name);
    } catch (e) { /* still bleiben */ }
  }

  function spiele(name) {
    try {
      if (!Object.prototype.hasOwnProperty.call(KLAENGE, name)) return;
      if (!darfKlingen() || !nutzerWarAktiv()) return;

      const zeit = jetzt();
      if (zuletzt[name] !== undefined && zeit - zuletzt[name] < KLAENGE[name].abstand) return;
      if (!kontextHolen()) return;
      zuletzt[name] = zeit;

      if (kontext.state === 'running') { abspielen(name); return; }

      // 'suspended' oder (iOS) 'interrupted': im Nutzerereignis aufwecken, nur der neueste Klang wartet.
      wartend = { name: name, zeit: zeit };
      const wach = kontext.resume();
      if (wach && wach.then) wach.then(wartendenAbspielen, function () {});
      else kontext.onstatechange = wartendenAbspielen; // sehr alte Browser ohne Promise
    } catch (e) { /* Klang darf die App nie stören */ }
  }

  // Im Hintergrund: ausblenden und den Kontext schlafen legen, das spart Akku.
  try {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) return;
      verstummen();
      setTimeout(function () {
        try {
          if (!document.hidden || !kontext || kontext.state !== 'running') return;
          letzterStand = null;
          const schlaf = kontext.suspend();
          if (schlaf && schlaf.catch) schlaf.catch(function () {});
        } catch (e) { /* bleibt eben wach */ }
      }, 600);
    });
  } catch (e) { /* ohne Ereignis geht es auch */ }

  N.klang = {
    get an() { return an; },
    set an(wert) { setzen(wert); },
    setzen: setzen,
    spiele: spiele,
    // Nur für tests/klang.test.js: Klänge offline berechnen
    _pruefung: { namen: Object.keys(KLAENGE), bauen: bauen, ausgangBauen: ausgangBauen }
  };
})();
