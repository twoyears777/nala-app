// Rendert feste Ansichten: node tests/hund-bilder.js <Zielordner> [Name,Name]
const { chromium } = require('playwright'), path = require('path');
const A = { vorne: [0, .08], foto: [0, .62, .62, [0, 1.2, .2]], links: [-1.57, .1], rechts: [1.57, .1], hinten: [3.0, .15], seite: [-1.3, .16, .56, [0, 1.2, .15]], liegend: [.62, .25, .5, [0, 1.25, .15]], mais: [-.2, .45, .9], gesicht: [0, .15, .40, [0, 1.42, .3]], start: [-.32, .1], schraeg: [.7, .15, .55, [0, 1.35, .2]] };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 700, height: 800 }, reducedMotion: 'reduce' });
  p.on('console', (m) => console.log('Konsole:', m.text())); p.on('pageerror', (e) => console.log('Fehler:', e.message));
  await p.goto('file://' + path.resolve(__dirname, 'hund.html'));
  for (const n of (process.argv[3] || Object.keys(A).join()).split(',')) {
    await p.evaluate((a) => window.hund._ansicht(...a), A[n]); await p.waitForTimeout(1500);
    await p.screenshot({ path: path.join(process.argv[2], n + '.png') });
  }
  await b.close();
})();
