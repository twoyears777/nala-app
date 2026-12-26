/* Service Worker: haelt die Dateien der App bereit, damit sie ohne Internet startet.
   Antworten des Servers und Fotos gehen hier nicht durch und werden nie aufgehoben.
   FASSUNG und DATEIEN schreibt werkzeug/fassung.js. Nach jeder Aenderung an der App: node werkzeug/fassung.js */
const FASSUNG = '8076dfbe8f60';
const DATEIEN = {
 "css/app.css": "sha256-vV0CIIIDWKCd03M1EPFlSsAihzLAOnUPf94JHBPo/wo=",
 "index.html": "sha256-Xqf21rw00N/7v7wTBLabTyeFXangerC093X2uo2IX/Q=",
 "js/ansichten/anmelden.js": "sha256-JkSvIJpqiBpfxHOcGVd6j9hAub98bZb3tTU5pvJdRIA=",
 "js/ansichten/check.js": "sha256-Qqrv9lItxUF7HFBy8dAKBDW/YHvhKmaV4vfoio5aQ+U=",
 "js/ansichten/formulare.js": "sha256-SCMRJQegc6arC7eZRh8VYzBFZVbLPmL/VM7PLvrcWyA=",
 "js/ansichten/gesundheit.js": "sha256-8bVJHFNJQdmdZ04HvN4ak+twzsc/xnK/Cqogp2xpWIo=",
 "js/ansichten/mehr.js": "sha256-98BdRavb4dNpTewF9YHqMsyoj+woCvnlqZzCDW603cM=",
 "js/ansichten/start.js": "sha256-RGWr0+d7eifQw0MpjVYNXjyDeEu67VIn7xAsJH8hfOI=",
 "js/ansichten/tagebuch.js": "sha256-TvT7i4PBsZlTHdKWo1QoA2ImWlCCzxTCoKMRl3CRPn8=",
 "js/ansichten/termine.js": "sha256-svtWvyFaTxDT357Zso+nq2HcV0l6xnpjGDA1Cpcw7VE=",
 "js/app.js": "sha256-xCOmr44qvB+ZMOrrpUfJIL2oRB7wury0RIx+zul/tN0=",
 "js/darstellung.js": "sha256-Pkpwaiiwqj1s2LkdSBoksm2+L9W/QVvnYCZoH4yLezA=",
 "js/hund3d.js": "sha256-jTPKb2/68ucpYXELM65BPRV/EA3O1+fdWLz/iM7cfEo=",
 "js/kern.js": "sha256-GgTRB6ym7DpCE9RIZc+icAA54DtdF2G12AHwz5Ro1Fc=",
 "js/klang.js": "sha256-HHul9J90c4jnxuGiMBF+eOFyfgmSX63QfVuOKP4783s=",
 "js/logik.js": "sha256-3ZJXm/BFZeBTsLzcezl34AkPNAukwkmll/TI6vM5eAo=",
 "js/modell-daten.js": "sha256-MlOnESfNMS5tYUP6WthsyimrNvrDPpOdHa1jRw4vKd8=",
 "js/speicher.js": "sha256-yTH7tFyS6odetPsLCwodeAXUWUKLcqDe0kOXeDvjQgw=",
 "js/symbole.js": "sha256-xtahFdC8bVh+xChRUz8d9KyRqfP3l/gpOef0MwrdKlY=",
 "js/ui.js": "sha256-/+Iu8R+hvOhRR0fG2MzffdycIlpmW09xrzLOg3tNf8g=",
 "manifest.webmanifest": "sha256-gZk2h/tZKlo/k2ZzouNenLb80EzTd2RSzEhcFkdJCsA=",
 "schriften/figtree.woff2": "sha256-hdfza+pTgfudR7i/IU3KwEo1jH+GdssYbPDsvEyjlo8=",
 "schriften/gabarito.woff2": "sha256-P2hhTW8FZ8/hDDIeiyvZP7g3sDrITKdDxkvQ2P3MB7A=",
 "symbole/maske-192.png": "sha256-aOu6ulCl4/msH7lKMK150ALujGkUOCUKGm7ZstwyUuE=",
 "symbole/maske-512.png": "sha256-WwDD86gA1+vD3TpLrptQRYhU4Yye4OZTZSZH+iJMtg4=",
 "symbole/symbol-180.png": "sha256-2EcEvulFzzTwK3q6cPM14REhO+50jBAspgA8wmVIpds=",
 "symbole/symbol-192.png": "sha256-NWljMzjsseIq+0kdW+AVuXRGkUApd44r5dbc+RlJ/IY=",
 "symbole/symbol-512.png": "sha256-BwOpATaoCMOmrtqTFY2orlr9hQH5qMHXp/h7OyGCH3I="
};
const SPEICHER = 'nala-dateien', GROSS = /modell-daten/;
const schluessel = (pfad) => new URL(`${pfad}?fassung=${encodeURIComponent(DATEIEN[pfad])}`, self.registration.scope).href;

const hole = async (cache, pfad) => {
  if (await cache.match(schluessel(pfad))) return; // unveraendert seit der letzten Fassung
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
  const cache = await caches.open(SPEICHER), da = new Set(Object.keys(DATEIEN).map(schluessel));
  await Promise.all((await cache.keys()).filter((r) => !da.has(r.url)).map((r) => cache.delete(r)));
})()));
self.addEventListener('message', (e) => { if (e.data === 'uebernehmen') self.skipWaiting(); });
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
    if (r.ok && GROSS.test(pfad)) e.waitUntil(hole(cache, pfad).catch(() => {}));
    return r;
  })());
});
