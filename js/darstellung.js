/* Darstellung: Automatisch, Hell oder Dunkel. Laeuft im Kopf der Seite vor dem ersten Bild, damit nichts falsch aufblitzt.
   Gemerkt nur auf diesem Geraet, bleibt auch nach dem Abmelden. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const WERTE = ['auto', 'hell', 'dunkel'], FARBE = { hell: '#ffffff', dunkel: '#161211' };
  const system = matchMedia('(prefers-color-scheme: dark)');
  let wahl = 'auto';
  try { const w = JSON.parse(localStorage.getItem('nala.darstellung')); if (WERTE.includes(w)) wahl = w; } catch { /* dann eben automatisch */ }
  const D = (N.darstellung = {
    get wahl() { return wahl; },
    get dunkel() { return wahl === 'dunkel' || (wahl === 'auto' && system.matches); },
    setzen(w) {
      if (!WERTE.includes(w)) return;
      wahl = w;
      try { if (w === 'auto') localStorage.removeItem('nala.darstellung'); else localStorage.setItem('nala.darstellung', JSON.stringify(w)); } catch { /* gilt dann bis zum Neuladen */ }
      D.anwenden();
    },
    /** Auf der Startseite und bei der Anmeldung liegt oben die petrolfarbene Buehne, sonst die Seite. */
    anwenden() {
      const w = document.documentElement;
      if (wahl === 'auto') delete w.dataset.theme; else w.dataset.theme = wahl === 'hell' ? 'light' : 'dark';
      const m = document.querySelector('meta[name=theme-color]'), oben = !document.body || document.body.dataset.tab === 'nala' ? '#176f6d' : FARBE[D.dunkel ? 'dunkel' : 'hell'];
      if (m && m.content !== oben) m.content = oben;
    },
  });
  D.anwenden();
  system.addEventListener('change', D.anwenden);
  addEventListener('storage', (e) => { if (e.key === 'nala.darstellung') { try { wahl = JSON.parse(e.newValue) || 'auto'; } catch { wahl = 'auto'; } D.anwenden(); N.neuZeichnen?.(); } });
})();
