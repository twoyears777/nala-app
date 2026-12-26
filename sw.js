/* Service Worker: haelt die Dateien der App bereit, damit sie ohne Internet startet.
   Antworten des Servers und Fotos gehen hier nicht durch und werden nie aufgehoben.
   FASSUNG und DATEIEN schreibt werkzeug/fassung.js. Nach jeder Aenderung an der App: node werkzeug/fassung.js */
const FASSUNG = '687865dda21c';
const DATEIEN = {
 "css/app.css": "sha256-PGl5RBhdlW2q3QJgPIEMebljqrZRz5RjVwy1EZCAjCA=",
 "index.html": "sha256-9QKFhQ7qys10mQ0zfSkCy7UYHNDRm7X73/KR9MJ/xkc=",
 "js/ansichten/anmelden.js": "sha256-JkSvIJpqiBpfxHOcGVd6j9hAub98bZb3tTU5pvJdRIA=",
 "js/ansichten/check.js": "sha256-mtF7WTVbzHpS5sgZJnTzw0cGdbJJEAiXGfCzHi52T7g=",
 "js/ansichten/formulare.js": "sha256-8A9jClBMLJqvRjkx4fuHrNtO0ZMOG6hXRS3P/v/qhmE=",
 "js/ansichten/gesundheit.js": "sha256-hbZx6I9BN8/c/oj5199ekk8yNU+Tm+m+Q+wMa+UEzz0=",
 "js/ansichten/mehr.js": "sha256-LkQyPFCzMCCo5QonTVwgMzqJLtaYdqOoT1y0vJfB3aM=",
 "js/ansichten/start.js": "sha256-7L6FfEQNwQCSUuTHdCoL66v6W30hYTxTj7sWMx5m438=",
 "js/ansichten/tagebuch.js": "sha256-TvT7i4PBsZlTHdKWo1QoA2ImWlCCzxTCoKMRl3CRPn8=",
 "js/ansichten/termine.js": "sha256-VcKnImeiqLpBvxr8VTS831X2lnzfAVEyXyIPE8jsi5s=",
 "js/app.js": "sha256-l/eTAacXlOv43xNCM1YQQodXS57+HX7Vmj2aUlc/05o=",
 "js/darstellung.js": "sha256-Pkpwaiiwqj1s2LkdSBoksm2+L9W/QVvnYCZoH4yLezA=",
 "js/hund3d.js": "sha256-jTPKb2/68ucpYXELM65BPRV/EA3O1+fdWLz/iM7cfEo=",
 "js/kern.js": "sha256-GgTRB6ym7DpCE9RIZc+icAA54DtdF2G12AHwz5Ro1Fc=",
 "js/klang.js": "sha256-HHul9J90c4jnxuGiMBF+eOFyfgmSX63QfVuOKP4783s=",
 "js/logik.js": "sha256-G6Ma7Lax4ms+cgVuBC6OmsDmMXIIT6AUmM9I457FHEE=",
 "js/mitteilungen.js": "sha256-NNFjik+cdZj/8/WSSMAP0mHwwuh4qSnm3v00C41pIWs=",
 "js/modell-daten.js": "sha256-MlOnESfNMS5tYUP6WthsyimrNvrDPpOdHa1jRw4vKd8=",
 "js/speicher.js": "sha256-DpIC1a0kh4f7fCS4IxdSFz1zMIZkt+o8NN562IItX0Y=",
 "js/symbole.js": "sha256-xtahFdC8bVh+xChRUz8d9KyRqfP3l/gpOef0MwrdKlY=",
 "js/ui.js": "sha256-5U5yZzpWhlSloBFUI8u5dj+eLmy+mlHZpwvjchvLhb8=",
 "manifest.webmanifest": "sha256-gZk2h/tZKlo/k2ZzouNenLb80EzTd2RSzEhcFkdJCsA=",
 "schriften/figtree.woff2": "sha256-hdfza+pTgfudR7i/IU3KwEo1jH+GdssYbPDsvEyjlo8=",
 "schriften/gabarito.woff2": "sha256-P2hhTW8FZ8/hDDIeiyvZP7g3sDrITKdDxkvQ2P3MB7A=",
 "symbole/abzeichen-96.png": "sha256-2r+isnzpCEEHH/c8T7d4cclVqIkxmaPdZCd+MGmUzVg=",
 "symbole/maske-192.png": "sha256-aOu6ulCl4/msH7lKMK150ALujGkUOCUKGm7ZstwyUuE=",
 "symbole/maske-512.png": "sha256-WwDD86gA1+vD3TpLrptQRYhU4Yye4OZTZSZH+iJMtg4=",
 "symbole/symbol-180.png": "sha256-2EcEvulFzzTwK3q6cPM14REhO+50jBAspgA8wmVIpds=",
 "symbole/symbol-192.png": "sha256-NWljMzjsseIq+0kdW+AVuXRGkUApd44r5dbc+RlJ/IY=",
 "symbole/symbol-512.png": "sha256-BwOpATaoCMOmrtqTFY2orlr9hQH5qMHXp/h7OyGCH3I="
};
// Je Fassung ein eigener Speicher: so kann keine die Dateien einer anderen loeschen, die gerade erst laedt
const SPEICHER = `nala-${FASSUNG}`, GROSS = /modell-daten/;
const schluessel = (pfad) => new URL(`${pfad}?fassung=${encodeURIComponent(DATEIEN[pfad])}`, self.registration.scope).href;

const hole = async (cache, pfad) => {
  if (await cache.match(schluessel(pfad))) return;
  const da = await caches.match(schluessel(pfad)); // unveraendert seit einer frueheren Fassung
  if (da) return cache.put(schluessel(pfad), da);
  // integrity: liefert GitHub waehrend einer Veroeffentlichung noch die alte Datei, bricht die Installation ab statt Altes und Neues zu mischen
  const r = await fetch(new Request(new URL(pfad, self.registration.scope), { cache: 'reload', integrity: DATEIEN[pfad] }));
  if (!r.ok) throw new Error(`${pfad}: ${r.status}`);
  await cache.put(schluessel(pfad), r);
};
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(SPEICHER), alle = Object.keys(DATEIEN);
  await Promise.all(alle.filter((p) => !GROSS.test(p)).map((p) => hole(cache, p)));
  // Das grosse 3D-Modell darf fehlen, dann zeigt die App ohne Netz die Zeichnung
  await Promise.all(alle.filter((p) => GROSS.test(p)).map((p) => hole(cache, p).catch(() => {})));
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // keys() nennt die Speicher in der Reihenfolge, in der sie entstanden sind: nur aeltere loeschen, eine neuere Fassung kann schon laden
  const alle = (await caches.keys()).filter((n) => n.startsWith('nala-'));
  await Promise.all(alle.slice(0, Math.max(0, alle.indexOf(SPEICHER))).map((n) => caches.delete(n)));
})()));
self.addEventListener('message', (e) => { if (e.data === 'uebernehmen') self.skipWaiting(); });
// Mitteilungen: der Server schickt {titel, text, marke}. Gleiche marke ersetzt die vorige, statt sich zu stapeln.
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let m = {}; try { m = e.data.json(); } catch { /* unlesbar: trotzdem etwas zeigen, das verlangen die Handys */ }
  await self.registration.showNotification(m.titel || 'Nala', { body: m.text || 'Es steht etwas Wichtiges an.', tag: m.marke || 'nala', lang: 'de', icon: 'symbole/symbol-192.png', badge: 'symbole/abzeichen-96.png' });
})()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    // Offene App nur nach vorn holen: vielleicht ist dort gerade ein Formular offen
    const da = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => c.url.startsWith(self.registration.scope));
    if (da) return da.focus();
    return self.clients.openWindow(self.registration.scope);
  })());
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), wurzel = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== wurzel.origin || !u.pathname.startsWith(wurzel.pathname)) return;
  let pfad = decodeURIComponent(u.pathname.slice(wurzel.pathname.length));
  if (pfad === '') pfad = 'index.html';
  if (!Object.hasOwn(DATEIEN, pfad)) return;
  e.respondWith((async () => {
    const cache = await caches.open(SPEICHER), da = await cache.match(schluessel(pfad));
    if (da) return da;
    const r = await fetch(e.request);
    if (r.ok) e.waitUntil(hole(cache, pfad).catch(() => {}));
    return r;
  })());
});
