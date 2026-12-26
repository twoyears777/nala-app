// Funktionsprüfung der 3D-Ansicht: node tests/hund-pruefung.js [Bilderordner]
const { chromium } = require('playwright'), path = require('path');
let schlecht = 0;
const pruefe = (n, ok, info) => { if (!ok) schlecht++; console.log((ok ? 'ok   ' : 'FEHLT ') + n + (info === undefined ? '' : ' – ' + JSON.stringify(info))); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const url = 'file://' + path.resolve(__dirname, 'hund.html'), ordner = process.argv[2];
  const fehler = [];
  const seite = async (o) => { const p = await b.newPage(o); p.on('console', (m) => { if (!/GPU stall|ReadPixels/.test(m.text())) fehler.push(m.text()); }); p.on('pageerror', (e) => fehler.push(e.message)); await p.goto(url); await p.waitForFunction(() => window.log.includes('bereit'), null, { timeout: 30000 }); return p; };
  const p = await seite({ viewport: { width: 390, height: 460 } });
  const stand = () => p.evaluate(() => window.hund._stand());
  await p.waitForTimeout(1500);
  const s0 = await stand(); await p.waitForTimeout(700); const s1 = await stand();
  pruefe('Bild läuft', s1.zeit > s0.zeit, s1);
  const lage = await p.evaluate(() => window.hund.punktLage());
  pruefe('punktLage liefert alle Zonen', lage.length === 10 && lage.every((l) => isFinite(l.x) && isFinite(l.y)), lage.filter((l) => l.sichtbar).map((l) => l.id));
  // Ziehen dreht
  await p.mouse.move(330, 60); await p.mouse.down(); await p.mouse.move(230, 60, { steps: 6 }); await p.waitForTimeout(150); await p.mouse.up();
  await p.waitForTimeout(900); const s2 = await stand(); pruefe('Ziehen dreht', Math.abs(s2.gier - s1.gier) > .4, s2.gier);
  // Tippen: Punkt und Streicheln
  const fell = await p.evaluate(() => { window.log.length = 0; window.hund._ansicht(0, .1); return new Promise((r) => setTimeout(() => r(window.hund.punktLage()), 900)); });
  const brust = fell.find((l) => l.id === 'brust'); await p.mouse.click(brust.x, brust.y); await p.waitForTimeout(100);
  await p.mouse.click(brust.x + 25, brust.y + 38); await p.waitForTimeout(100); await p.mouse.click(5, 5); await p.waitForTimeout(100);
  const log = await p.evaluate(() => window.log.slice()); pruefe('Tippen meldet Punkt, Streicheln und nichts im Leeren', log[0] === 'punkt brust' && /^streicheln/.test(log[1]) && log.length === 2, log);
  pruefe('Freude nach Streicheln', (await stand()).freude > 0);
  await p.evaluate(() => ['freude', 'nicken', 'blinzeln', 'unbekannt'].forEach((a) => window.hund.reagieren(a)));
  if (ordner) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(ordner, 'handy-freude.png') }); }
  // Auf den Zustand warten statt auf feste Zeiten: der Software-Renderer schafft nur wenige Bilder je Sekunde
  const bis = async (f, ms) => { for (let t = 0; t < ms; t += 250) { if (await f()) return true; await p.waitForTimeout(250); } return f(); };
  // Fokus auf jede Zone
  for (const z of lage.map((l) => l.id)) {
    await p.evaluate((n) => window.hund.fokus(n), z);
    let vor = 99; await bis(async () => { const g = (await stand()).gier, ruht = Math.abs(g - vor) < .004; vor = g; return ruht; }, 15000);
    const l = (await p.evaluate(() => window.hund.punktLage())).find((q) => q.id === z);
    pruefe('Fokus ' + z + ' zeigt die Stelle', l.sichtbar && l.x > 60 && l.x < 330 && l.y > 50 && l.y < 410, [Math.round(l.x), Math.round(l.y)]);
    if (ordner) await p.screenshot({ path: path.join(ordner, 'fokus-' + z + '.png') });
  }
  await p.evaluate(() => window.hund.fokus(null)); pruefe('Fokus zurück', await bis(async () => Math.abs(Math.sin((await stand()).gier + .32)) < .1, 15000));
  // Pause
  await p.evaluate(() => window.hund.pause(true)); const q1 = await stand(); await p.waitForTimeout(400); const q2 = await stand();
  pruefe('Pause hält an', !q2.laeuft && q1.zeit === q2.zeit); await p.evaluate(() => window.hund.pause(false)); await p.waitForTimeout(500); pruefe('Pause endet', (await stand()).zeit > q2.zeit);
  // Größe
  await p.setViewportSize({ width: 720, height: 500 }); await p.waitForTimeout(600);
  const g = await p.evaluate(() => { const c = document.getElementById('c'); return [c.width, c.height, c.clientWidth, c.clientHeight]; }); pruefe('Größenänderung', Math.abs(g[0] / g[1] - g[2] / g[3]) < .01, g);
  // Außerhalb des Sichtfelds
  await p.evaluate(() => { document.getElementById('c').style.transform = 'translateY(3000px)'; }); pruefe('Außer Sicht: angehalten', await bis(async () => !(await stand()).laeuft, 4000));
  await p.evaluate(() => { document.getElementById('c').style.transform = ''; }); pruefe('Wieder in Sicht: läuft', await bis(async () => (await stand()).laeuft, 4000));
  // Kontextverlust
  await p.evaluate(() => { window.x = document.getElementById('c').getContext('webgl2').getExtension('WEBGL_lose_context'); window.x.loseContext(); }); await p.waitForTimeout(400);
  pruefe('Kontextverlust: angehalten', !(await stand()).laeuft);
  await p.evaluate(() => window.x.restoreContext()); await p.waitForTimeout(1500); const k = await stand(); await p.waitForTimeout(500);
  const px = await p.evaluate(() => { const c = document.getElementById('c'), k2 = document.createElement('canvas'); k2.width = 40; k2.height = 40; return new Promise((r) => { const weg = window.hund.beiBild(() => { weg(); const x = k2.getContext('2d'); x.drawImage(c, 0, 0, 40, 40); r(x.getImageData(20, 18, 1, 1).data[3]); }); }); });
  pruefe('Kontext wiederhergestellt, Bild da', k.laeuft && px > 0, px);
  // Beenden
  await p.evaluate(() => { window.hund.beenden(); window.hund.beenden(); window.hund.reagieren('freude'); window.hund.fokus('fell'); window.hund.pause(false); }); await p.waitForTimeout(300); pruefe('Beenden', !(await stand()).laeuft);
  const neu = await p.evaluate(() => { const c = document.createElement('canvas'); c.style.cssText = 'width:200px;height:200px'; document.body.append(c); const h = window.Nala.hund3d.starten(c, {}); const r = !!h && h.punktLage().length === 0; h && h.beenden(); return r; });
  pruefe('Erneut startbar, ohne Optionen', neu);
  // Reduzierte Bewegung: Standbild ohne ständiges Zeichnen
  const r = await seite({ viewport: { width: 390, height: 460 }, reducedMotion: 'reduce' }); await r.waitForTimeout(1200);
  const n = await r.evaluate(() => new Promise((f) => { let z = 0; window.hund.beiBild(() => z++); setTimeout(() => f(z), 1200); })); pruefe('Reduzierte Bewegung: Standbild', n <= 2, n);
  // Ohne WebGL2
  const o = await b.newPage(); await o.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; }); await o.goto(url); pruefe('Ohne WebGL2: null', await o.evaluate(() => window.hund === null));
  pruefe('Keine Konsolenfehler', !fehler.length, fehler);
  await b.close(); console.log(schlecht ? schlecht + ' Prüfungen fehlgeschlagen' : 'Alles in Ordnung'); process.exit(schlecht ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
