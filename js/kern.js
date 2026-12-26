/* Kern: kleine Helfer, die alle anderen Dateien benutzen. */
(() => {
  const N = (window.Nala = window.Nala || {});

  // ---------- Sicheres HTML ----------
  // h`<b>${wert}</b>` maskiert jeden Wert. Nur Ergebnisse von h`` selbst gelten als HTML.
  class Roh { constructor(s) { this.s = s; } toString() { return this.s; } }
  const ZEICHEN = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  N.esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ZEICHEN[c]);
  const teil = (v) => v instanceof Roh ? v.s
    : Array.isArray(v) ? v.map(teil).join('')
    : v === false || v === null || v === undefined ? '' : N.esc(v);
  N.h = (roh, ...werte) => new Roh(roh.reduce((s, r, i) => s + r + (i < werte.length ? teil(werte[i]) : ''), ''));
  N.fuelle = (el, inhalt) => { el.innerHTML = teil(inhalt); };

  N.$ = (sel, von = document) => von.querySelector(sel);
  N.$$ = (sel, von = document) => [...von.querySelectorAll(sel)];

  N.neueId = () => {
    const b = crypto.getRandomValues(new Uint8Array(9));
    return Date.now().toString(36) + [...b].map((x) => (x % 36).toString(36)).join('');
  };

  // ---------- Merken auf diesem Geraet (nur Bequemlichkeiten) ----------
  N.merker = {
    lesen(name, sonst = null) {
      try { const s = localStorage.getItem('nala.' + name); return s === null ? sonst : JSON.parse(s); } catch { return sonst; }
    },
    schreiben(name, wert) {
      try {
        if (wert === null || wert === undefined) localStorage.removeItem('nala.' + name);
        else localStorage.setItem('nala.' + name, JSON.stringify(wert));
        return true;
      } catch { return false; }
    },
  };

  N.ton = (name) => { try { N.klang?.spiele(name); } catch { /* Ton ist nie wichtig genug fuer einen Fehler */ } };

  // ---------- Klicks: <button data-tu="name" data-id="..."> ruft N.tu.name(element) ----------
  N.tu = {};
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-tu]');
    if (!el || el.disabled) return;
    const fn = N.tu[el.dataset.tu];
    if (!fn) return;
    if (el.tagName === 'A') e.preventDefault();
    Promise.resolve().then(() => fn(el, e)).catch((err) => { console.error(err); N.ui?.meldung('Das hat nicht geklappt. Bitte noch einmal versuchen.', { art: 'fehler' }); });
  });
})();
