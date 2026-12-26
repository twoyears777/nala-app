/* Anmelden, Einrichten, Kennwort, Abmelden. Dazu der Hinweis fuer den Startbildschirm. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h, $, $$ } = N, S = N.speicher, U = N.ui;
  const MIN = 10, MAX = 72; // Bytes, so viele nimmt der Server
  let art = 'anmelden', code = '';

  /** Einrichtungscode aus einem Link (#einrichten-CODE) uebernehmen und sofort aus der Adresse entfernen */
  N.codeAusAdresse = () => {
    const m = /^#einrichten-(.+)$/.exec(location.hash);
    if (!m) return false;
    history.replaceState(null, '', location.pathname + location.search);
    if (S.angemeldet()) { setTimeout(() => U.meldung('Du bist schon angemeldet. Dein Kennwort änderst du unter „Mehr“.'), 0); return true; }
    try { code = decodeURIComponent(m[1]).slice(0, 60); } catch { code = m[1].slice(0, 60); }
    art = 'einrichten';
    return true;
  };

  const pruefeNeu = (k) => {
    const n = new TextEncoder().encode(k).length;
    return !k ? 'Bitte ein Kennwort ausdenken.' : [...k].length < MIN ? `Mindestens ${MIN} Zeichen, das sind ${[...k].length}.` : n > MAX ? `Das ist zu lang. Höchstens ${MAX} Zeichen, Umlaute zählen doppelt.` : '';
  };
  /** Kennwortfeld mit Schalter zum Anzeigen */
  const feld = (id, text, auto, hilfe) => h`<div class="feld" data-feld="${id}"><label for="${id}">${text}</label><span class="kennwort"><input type="password" id="${id}" name="${id}" autocomplete="${auto}" autocapitalize="none" autocorrect="off" spellcheck="false" aria-describedby="${hilfe ? `${id}-h ` : ''}${id}-f"><button type="button" class="textknopf" data-zeigen="${id}" aria-pressed="false" aria-label="${text} anzeigen">Anzeigen</button></span>${hilfe && h`<small id="${id}-h">${hilfe}</small>`}<p class="feldfehler" id="${id}-f" hidden></p></div>`;
  const benutzer = h`<input class="unsichtbar" type="text" name="username" autocomplete="username" value="nala" tabindex="-1" aria-hidden="true" readonly>`;
  const fehler = (form, id, text) => { const p = $(`#${id}-f`, form), e = $(`#${id}`, form); p.textContent = text || ''; p.hidden = !text; if (text) { e.setAttribute('aria-invalid', 'true'); e.focus(); } else e.removeAttribute('aria-invalid'); return !!text; };
  document.addEventListener('click', (e) => {
    const k = e.target.closest?.('[data-zeigen]'); if (!k) return;
    const i = document.getElementById(k.dataset.zeigen), an = i.type === 'password';
    i.type = an ? 'text' : 'password'; k.textContent = an ? 'Verbergen' : 'Anzeigen'; k.setAttribute('aria-pressed', String(an));
  });

  // ---------- Seite ----------
  N.anmeldeseite = {
    zeichnen: () => h`<div class="anmelden">${art === 'anmelden'
      ? h`<h2>Willkommen zurück</h2><p id="anmeldetext"></p>
        <form id="anmeldeform" novalidate>${benutzer}${feld('kennwort', 'Kennwort', 'current-password')}<button type="submit" class="knopf haupt breit">Anmelden</button></form>
        <button type="button" class="knopf breit" data-tu="anmeldeart" data-art="einrichten">Zum ersten Mal hier?</button>
        <details><summary>Kennwort vergessen?</summary><p>Du brauchst einen neuen Einrichtungscode von der Person, die dir die App eingerichtet hat. Tippe damit auf „Zum ersten Mal hier?“ und such dir ein neues Kennwort aus. Deine Einträge bleiben erhalten.</p></details>`
      : h`<h2>Schön, dass du da bist</h2><p>Gib deinen Einrichtungscode ein und such dir ein Kennwort aus. Das brauchst du später auf jedem neuen Gerät.</p>
        <form id="einrichteform" novalidate><div class="feld" data-feld="code"><label for="code">Einrichtungscode</label><input type="text" id="code" name="code" autocomplete="one-time-code" autocapitalize="characters" autocorrect="off" spellcheck="false" aria-describedby="code-h code-f"><small id="code-h">Den Code hast du von der Person, die dir die App eingerichtet hat.</small><p class="feldfehler" id="code-f" hidden></p></div>${benutzer}${feld('neues', 'Neues Kennwort', 'new-password', `Mindestens ${MIN} Zeichen. Drei, vier Wörter hintereinander sind leicht zu merken und sicher.`)}<button type="submit" class="knopf haupt breit">Loslegen</button></form>
        <button type="button" class="knopf breit" data-tu="anmeldeart" data-art="anmelden">Ich habe schon ein Kennwort</button>`}
      ${N.notNummern()}</div>`,
    /** Aendert sich spaeter etwas, darf die Seite nicht neu entstehen: sonst waere ein schon ausgefuelltes Kennwort weg */
    immer() {
      const p = $('#anmeldetext'), n = S.zustand().offen > 0;
      const t = n ? 'Du wurdest abgemeldet. Deine letzten Änderungen sind noch auf diesem Gerät und werden nach dem Anmelden gesichert.' : 'Melde dich an, dann ist alles über Nala wieder da.';
      if (p && p.textContent !== t) { p.textContent = t; p.classList.toggle('banner', n); }
    },
    danach() { const f = $('#code'); if (f && code) f.value = code; },
  };
  N.tu.anmeldeart = (el) => { art = el.dataset.art; N.neuZeichnen(); $('#ansicht input:not(.unsichtbar)')?.focus({ preventScroll: true }); };

  const absenden = async (form, tun, text) => {
    const k = $('[type=submit]', form), alt = k.textContent;
    k.disabled = true; k.textContent = text;
    try { await tun(); return true; } finally { k.disabled = false; k.textContent = alt; }
  };
  document.addEventListener('submit', async (e) => {
    const f = e.target;
    if (f.id !== 'anmeldeform' && f.id !== 'einrichteform') return;
    e.preventDefault();
    if ($('[type=submit]', f).disabled) return;
    const anmelden = f.id === 'anmeldeform';
    const da = () => { code = ''; art = 'anmelden'; $$('input[type=password],#neues,#kennwort', f).forEach((x) => { x.value = ''; }); N.ton('freude'); scrollTo(0, 0); $('#ansicht').focus({ preventScroll: true }); };
    if (anmelden) {
      const w = $('#kennwort', f).value;
      if (fehler(f, 'kennwort', w ? '' : 'Bitte dein Kennwort eingeben.')) return;
      try { await absenden(f, () => S.anmelden(w), 'Meldet an …'); da(); }
      catch (x) {
        if (x.code === 'nicht_eingerichtet') { art = 'einrichten'; N.neuZeichnen(); return U.meldung('Die App hat noch kein Kennwort. Richte sie zuerst mit deinem Code ein.', { art: 'fehler' }); }
        fehler(f, 'kennwort', x.code === 'falsch' ? 'Das Kennwort stimmt nicht.' : x.message);
      }
    } else {
      code = $('#code', f).value.trim(); const w = $('#neues', f).value;
      const a = fehler(f, 'neues', pruefeNeu(w)), b = fehler(f, 'code', code ? '' : 'Bitte den Code eingeben.');
      if (a || b) return;
      try { await absenden(f, () => S.einrichten(code, w), 'Richtet ein …'); da(); }
      catch (x) { fehler(f, x.code === 'kennwort_laenge' ? 'neues' : 'code', x.code === 'falsch' ? 'Der Code stimmt nicht oder ist abgelaufen. Frag nach einem neuen.' : x.code === 'ungueltig' ? 'So sieht kein Einrichtungscode aus.' : x.message); }
    }
  });

  // ---------- Mehr: Kennwort aendern, Abmelden ----------
  N.tu.kennwort = () => {
    const b = U.blatt({ titel: 'Kennwort ändern', klasse: 'klein', fuss: h`<button type="submit" form="kennwortform" class="knopf haupt">Ändern</button>` });
    N.fuelle(b.koerper, h`<form id="kennwortform" novalidate>${benutzer}<div class="felder">${feld('kw-alt', 'Bisheriges Kennwort', 'current-password')}${feld('kw-neu', 'Neues Kennwort', 'new-password', `Mindestens ${MIN} Zeichen.`)}</div><p class="hinweistext">Alle anderen Geräte werden dabei abgemeldet.</p></form>`);
    const f = $('form', b.el), k = $('[type=submit]', b.el);
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); if (k.disabled) return;
      const alt = $('#kw-alt', f).value, neu = $('#kw-neu', f).value;
      const x = fehler(f, 'kw-neu', pruefeNeu(neu) || (neu === alt ? 'Das ist das bisherige Kennwort.' : '')), y = fehler(f, 'kw-alt', alt ? '' : 'Bitte ausfüllen.');
      if (x || y) return;
      k.disabled = true; k.textContent = 'Ändert …';
      try { await S.kennwortAendern(alt, neu); b.zu(true); U.meldung('Kennwort geändert.'); }
      catch (err) { k.disabled = false; k.textContent = 'Ändern'; fehler(f, err.code === 'kennwort_laenge' ? 'kw-neu' : 'kw-alt', err.code === 'falsch' ? 'Das Kennwort stimmt nicht.' : err.message); }
    });
  };
  N.tu.abmelden = async () => {
    if (S.zustand().offen) { U.meldung('Letzte Änderungen werden gesichert …'); await Promise.race([S.abgleichen(), new Promise((r) => setTimeout(r, 6000))]); U.meldungZu(); }
    const n = S.zustand().offen + S.abgelehnt().length;
    const ja = await U.frage(n
      ? { titel: 'Trotzdem abmelden?', text: `${n === 1 ? '1 Änderung ist' : `${n} Änderungen sind`} noch nicht auf dem Server und ${n === 1 ? 'geht' : 'gehen'} beim Abmelden verloren.`, ja: 'Abmelden und verwerfen', gefahr: true }
      : { titel: 'Abmelden?', text: 'Alle Einträge werden von diesem Gerät entfernt. Auf dem Server bleiben sie, nach dem Anmelden sind sie wieder da.', ja: 'Abmelden' });
    if (!ja) return;
    await S.abmelden();
    location.hash = 'nala'; art = 'anmelden'; N.neuZeichnen();
  };

  // ---------- Zum Startbildschirm: iPhone und Android ----------
  const iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installiert = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const android = () => /Android/.test(navigator.userAgent);
  let angebot = null; // Android-Browser bieten die Installation selbst an, wir loesen sie nur aus
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); angebot = e; N.neuZeichnen?.(); });
  addEventListener('appinstalled', () => { angebot = null; N.merker.schreiben('installWeg', true); N.neuZeichnen?.(); });
  N.installHinweis = () => {
    if (!(iPhone() || android()) || installiert() || N.merker.lesen('installWeg')) return '';
    const text = iPhone() ? h`Tippe in Safari auf ${N.symbol('teilen')} „Teilen“ und dann auf „Zum Home-Bildschirm“. Danach öffnet sich Nala wie jede andere App. Dort meldest du dich einmal neu an.`
      : angebot ? 'Danach öffnet sich Nala wie jede andere App, auch ohne Internet.'
      : 'Öffne das Menü deines Browsers und tippe auf „App installieren“ oder „Zum Startbildschirm hinzufügen“. Danach öffnet sich Nala wie jede andere App.';
    return h`<aside class="install"><div><b>Nala auf den Startbildschirm</b><p>${text}</p>${!iPhone() && angebot ? h`<button type="button" class="knopf haupt" data-tu="installieren">Installieren</button>` : ''}</div><button type="button" class="rund" data-tu="installWeg" aria-label="Hinweis ausblenden">${N.symbol('zu')}</button></aside>`;
  };
  N.tu.installieren = async () => { const a = angebot; angebot = null; if (a) { a.prompt(); await a.userChoice; } N.neuZeichnen(); };
  N.tu.installWeg = () => { N.merker.schreiben('installWeg', true); N.neuZeichnen(); $('#ansicht').focus({ preventScroll: true }); };
})();
