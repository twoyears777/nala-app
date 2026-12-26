/* Rendert die App-Symbole aus dem 3D-Modell: node werkzeug/symbole-bauen.js. Braucht Playwright mit Chromium. */
const { chromium } = require('playwright'), path = require('path');
const WURZEL = path.join(__dirname, '..');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // [Datei, Groesse, Abstand der Kamera]: maskierbare Symbole brauchen mehr Rand, weil Android sie rund zuschneidet
  for (const [name, g, nah] of [['symbol-180', 180, 0.47], ['symbol-192', 192, 0.47], ['symbol-512', 512, 0.47], ['maske-192', 192, 0.58], ['maske-512', 512, 0.58]]) {
    const p = await b.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    await p.goto('file://' + path.join(WURZEL, 'tests/hund.html'));
    await p.addStyleTag({ content: 'html,body{background:#176f6d!important}' });
    await p.evaluate((n) => window.hund._ansicht(-0.12, 0.08, n, [0, 1.42, 0.2]), nah);
    await p.waitForTimeout(4000);
    const bild = (await p.screenshot()).toString('base64');
    const klein = await p.evaluate(async ([s, z]) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = z; const k = c.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(i, 0, 0, z, z); return c.toDataURL('image/png').split(',')[1]; }, [bild, g]);
    require('fs').writeFileSync(path.join(WURZEL, 'symbole', name + '.png'), Buffer.from(klein, 'base64')); console.log(name); await p.close();
  }
  await b.close();
})();
