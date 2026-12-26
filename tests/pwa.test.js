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
  assert.ok(!/claude\.ai|claude\.\w+\(|claude-share|claude:|_blob|googleapis|gstatic|anthropic\.com|sk-ant/i.test(alles));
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
  const im = await s.evaluate(async () => { const c = await caches.open((await caches.keys()).at(-1)); return [(await caches.keys()).length, (await c.keys()).map((r) => r.url)]; });
  assert.equal(im[0], 1); assert.ok(im[1].length > 20); assert.ok(im[1].every((u) => u.startsWith(web.adr) && u.includes('fassung=')));

  // Neue Fassung: nur das CSS ist anders
  const css = lies('css/app.css') + '\n/* neu */', summe = 'sha256-' + createHash('sha256').update(css).digest('base64');
  const alt = /"css\/app\.css": "([^"]+)"/.exec(lies('sw.js'))[1];
  ersatz.aus = false; s.N.stoerung = null; ersatz['/css/app.css'] = css; ersatz['/sw.js'] = lies('sw.js').replace(/FASSUNG = '\w+'/, "FASSUNG = 'neu'").replace(alt, summe);
  await s.mouse.click(5, 5);
  await s.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  const verdeckt = (x) => s.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, x);
  for (let i = 0; i < 100 && !(await s.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting)); i++) await s.waitForTimeout(50); assert.ok(await s.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting)); await s.evaluate(() => { window.alteSeite = true; });
  await form(s, 'tagebuch'); await s.fill('#f-tagebuch-text', 'mitten im Satz'); await verdeckt(true); await s.waitForTimeout(500);
  assert.equal(await s.inputValue('#f-tagebuch-text'), 'mitten im Satz', 'laedt mit offenem Formular nicht neu');
  await verdeckt(false); await speichern(s); await s.waitForTimeout(400); assert.equal(await s.evaluate(() => window.alteSeite), true, 'laedt nicht neu, waehrend man zusieht');
  await s.waitForFunction(() => { const m = document.querySelector('.meldung'); return !m || m.hidden; }, null, { timeout: 15000 });
  await Promise.all([s.waitForNavigation(), verdeckt(true)]); await s.waitForFunction(() => Nala.speicher.bereit());
  assert.equal((await H.daten(s, 'tagebuch'))[0].text, 'mitten im Satz');
  const neu = await s.evaluate(async () => { const c = await caches.open((await caches.keys()).at(-1)), k = (await c.keys()).filter((r) => r.url.includes('app.css')); return [k.length, (await (await c.match(k[0])).text()).endsWith('/* neu */')]; });
  assert.deepEqual(neu, [1, true]);
  assert.deepEqual(s.fehler, []);
});

test('halb veroeffentlichte Fassung wird nicht uebernommen', async () => {
  const ersatz = {}, web = await H.webserver(ersatz), s = await H.geraet(br, web, H.neu(), { dienst: 'allow' });
  await s.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await s.reload(); await s.waitForFunction(() => navigator.serviceWorker.controller);
  const alt = /"css\/app\.css": "([^"]+)"/.exec(lies('sw.js'))[1];
  ersatz['/sw.js'] = lies('sw.js').replace(/FASSUNG = '\w+'/, "FASSUNG = 'neu'").replace(alt, 'sha256-' + 'A'.repeat(43) + '=');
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

test('Android: Hinweis im Browser, Knopf sobald der Browser die Installation anbietet', async () => {
  const web = await H.webserver(), s = await H.geraet(br, web, H.neu(), { userAgent: 'Mozilla/5.0 (Linux; Android 11; SM-A505F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  assert.match(await s.textContent('.install'), /App installieren/); assert.equal(await s.locator('[data-tu=installieren]').count(), 0);
  await s.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.gefragt = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); });
  await s.click('[data-tu=installieren]'); assert.equal(await s.evaluate(() => window.gefragt), true); assert.deepEqual(s.fehler, []);
});

test('neue Fassung wird beim Start von selbst uebernommen, genau einmal', async () => {
  const ersatz = {}, web = await H.webserver(ersatz), s = await H.geraet(br, web, H.neu(), { dienst: 'allow' });
  await s.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await s.reload(); await s.waitForFunction(() => navigator.serviceWorker.controller && Nala.speicher.bereit());
  const css = lies('css/app.css') + '\n/* neu */', alt = /"css\/app\.css": "([^"]+)"/.exec(lies('sw.js'))[1];
  ersatz['/css/app.css'] = css; ersatz['/sw.js'] = lies('sw.js').replace(/FASSUNG = '\w+'/, "FASSUNG = 'neu'").replace(alt, 'sha256-' + createHash('sha256').update(css).digest('base64'));
  let geladen = 0; s.on('load', () => { geladen++; });
  await s.reload(); await s.waitForTimeout(3000); assert.equal(geladen, 2);
  assert.deepEqual(await s.evaluate(async () => { const c = await caches.open((await caches.keys()).at(-1)), k = (await c.keys()).filter((r) => r.url.includes('app.css')); return [k.length, (await (await c.match(k[0])).text()).endsWith('/* neu */'), !!(await navigator.serviceWorker.getRegistration()).waiting]; }), [1, true, false]); assert.deepEqual(s.fehler, []);
});

test('zwei Fassungen kurz nacheinander: die wartende loescht der naechsten nichts weg', async () => {
  const ersatz = {}, web = await H.webserver(ersatz), s = await H.geraet(br, web, H.neu(), { dienst: 'allow' }); await s.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await s.reload(); await s.waitForFunction(() => navigator.serviceWorker.controller && Nala.speicher.bereit());
  const da = await s.evaluate(async () => { const name = (await caches.keys())[0], c = await caches.open('nala-spaeter'); await c.put('x', new Response('x')); return name; });
  const css = lies('css/app.css') + '/* 2 */', alt = /"css\/app\.css": "([^"]+)"/.exec(lies('sw.js'))[1]; ersatz['/css/app.css'] = css;
  // "aelter" entsteht vor der neuen Fassung und geht, was danach entsteht, bleibt
  ersatz['/sw.js'] = lies('sw.js').replace(/FASSUNG = '\w+'/, "FASSUNG = 'zwei'").replace(alt, 'sha256-' + createHash('sha256').update(css).digest('base64')).replace("self.addEventListener('activate', (e) => e.waitUntil((async () => {", "self.addEventListener('activate', (e) => e.waitUntil((async () => { await (await caches.open('nala-drei')).put('y', new Response('y'));");
  await s.reload(); await s.waitForTimeout(3000); assert.deepEqual(await s.evaluate(() => caches.keys()), ['nala-zwei', 'nala-drei']); assert.notEqual(da, 'nala-zwei');
});
