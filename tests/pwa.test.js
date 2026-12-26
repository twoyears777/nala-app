/* Offline-Start, neue Fassung, Inhaltsrichtlinie. node --test tests/pwa.test.js */
const test = require('node:test'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { createHash } = require('crypto'), H = require('./hilfe.js'), { assert, form, speichern, gesichert } = H;
const WURZEL = path.join(__dirname, '..'), lies = (f) => fs.readFileSync(path.join(WURZEL, f), 'utf8');
let br;
test.before(async () => { br = await H.browser(); });
test.after(() => br.close());

test('sw.js passt zu den Dateien, nichts Fremdes, nichts von claude.ai', () => {
  execFileSync('node', [path.join(WURZEL, 'werkzeug/fassung.js'), '--pruefen']);
  const js = fs.readdirSync(path.join(WURZEL, 'js'), { recursive: true }).filter((f) => f.endsWith('.js') && !f.includes('modell-daten'));
  const html = lies('index.html'), alles = html + lies('css/app.css') + js.map((f) => lies('js/' + f)).join('');
  assert.ok(!/claude|_blob|googleapis|gstatic/i.test(alles));
  assert.match(html, /noindex/); assert.match(html, /viewport-fit=cover/);
  assert.match(html, /connect-src https:\/\/ooyidrnrxhbxlfohvxrm\.supabase\.co;/); assert.ok(!/script-src[^;]*unsafe/.test(html));
  const m = JSON.parse(lies('manifest.webmanifest'));
  for (const i of m.icons) assert.ok(fs.existsSync(path.join(WURZEL, i.src)));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable')); assert.ok(fs.existsSync(path.join(WURZEL, '.nojekyll')));
});

test('startet offline; Server-Antworten nie im Zwischenspeicher; neue Fassung ohne Verlust', async () => {
  const ersatz = {}, web = await H.webserver(ersatz), s = await H.geraet(br, web, H.neu(), { dienst: 'allow' });
  await s.evaluate(() => Nala.speicher.setzen('gewicht', 'a', { datum: '2026-01-01', kg: 7 })); await gesichert(s);
  await s.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await s.waitForTimeout(300);
  ersatz.aus = true; s.N.stoerung = () => 'netz';
  await s.reload(); await s.waitForFunction(() => Nala.speicher.bereit());
  assert.equal((await H.daten(s, 'gewicht'))[0].kg, 7);
  assert.ok(await s.evaluate(() => document.fonts.load('700 20px Gabarito').then((l) => l.length > 0)), 'Schrift offline');
  await s.waitForFunction(() => window.Nala.modell, null, { timeout: 8000 });
  const im = await s.evaluate(async () => { const c = await caches.open('nala-dateien'); return [(await caches.keys()).length, (await c.keys()).map((r) => r.url)]; });
  assert.equal(im[0], 1); assert.ok(im[1].length > 20); assert.ok(im[1].every((u) => u.startsWith(web.adr) && u.includes('fassung=')));

  // Neue Fassung: nur das CSS ist anders
  const css = lies('css/app.css') + '\n/* neu */', summe = 'sha256-' + createHash('sha256').update(css).digest('base64');
  const alt = /"css\/app\.css": "([^"]+)"/.exec(lies('sw.js'))[1];
  ersatz.aus = false; s.N.stoerung = null; ersatz['/css/app.css'] = css; ersatz['/sw.js'] = lies('sw.js').replace(alt, summe);
  await s.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  await s.waitForSelector('[data-tu=neuLaden]', { state: 'attached' });
  await form(s, 'tagebuch'); await s.fill('#f-tagebuch-text', 'mitten im Satz'); await s.waitForTimeout(500);
  assert.equal(await s.inputValue('#f-tagebuch-text'), 'mitten im Satz', 'laedt nicht von selbst neu');
  await Promise.all([s.waitForNavigation(), s.evaluate(() => { Nala.tu.neuLaden(); })]);
  await s.waitForSelector('.formular'); assert.equal(await s.inputValue('#f-tagebuch-text'), 'mitten im Satz');
  assert.equal(await s.locator('[data-tu=neuLaden]').count(), 0);
  const neu = await s.evaluate(async () => { const c = await caches.open('nala-dateien'), k = (await c.keys()).filter((r) => r.url.includes('app.css')); return [k.length, (await (await c.match(k[0])).text()).endsWith('/* neu */')]; });
  assert.deepEqual(neu, [1, true]);
  await speichern(s); assert.deepEqual(s.fehler, []);
});

test('halb veroeffentlichte Fassung wird nicht uebernommen', async () => {
  const ersatz = {}, web = await H.webserver(ersatz), s = await H.geraet(br, web, H.neu(), { dienst: 'allow' });
  await s.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await s.reload(); await s.waitForFunction(() => navigator.serviceWorker.controller);
  const alt = /"css\/app\.css": "([^"]+)"/.exec(lies('sw.js'))[1];
  ersatz['/sw.js'] = lies('sw.js').replace(alt, 'sha256-' + 'A'.repeat(43) + '=');
  await s.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update().catch(() => {}); }); await s.waitForTimeout(800);
  assert.equal(await s.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting), false);
  await s.reload(); await s.waitForFunction(() => Nala.speicher.bereit());
});

test('Hinweis fuer den iPhone-Startbildschirm, einmal wegklickbar', async () => {
  const web = await H.webserver(), s = await H.geraet(br, web, H.neu(), { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  assert.match(await s.textContent('.install'), /Zum Home-Bildschirm/); await s.click('[data-tu=installWeg]'); await s.reload(); await s.waitForFunction(() => Nala.speicher.bereit());
  assert.equal(await s.locator('.install').count(), 0);
  const a = await H.geraet(br, web); assert.equal(await a.locator('.install').count(), 0);
});
