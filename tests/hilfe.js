/* Gemeinsames fuer die Oberflaechen-Tests: Webserver fuer die App, Browser, nachgebildeter Server. */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('node:assert/strict');
const { neu } = require('./nachbildung.js');
const WURZEL = path.join(__dirname, '..');
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
/** ersatz: Pfad -> Text oder null (404), um eine neue Fassung der App vorzutaeuschen */
exports.webserver = async (ersatz = {}) => {
  const s = http.createServer((q, a) => {
    const u = decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'), f = path.join(WURZEL, u);
    if (ersatz.aus) { q.socket.destroy(); return; }
    if (u in ersatz ? ersatz[u] === null : !f.startsWith(WURZEL) || !fs.existsSync(f)) { a.writeHead(404); return a.end(); }
    a.writeHead(200, { 'content-type': TYP[path.extname(f)] || 'text/plain' }); a.end(ersatz[u] ?? fs.readFileSync(f));
  });
  await new Promise((r) => s.listen(0, r)); s.adr = `http://localhost:${s.address().port}/`; s.unref(); return s;
};
exports.browser = () => chromium.launch(process.env.MIT3D ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
/** Neues Geraet (eigener Kontext). angemeldet: Sitzung ist schon da. */
exports.geraet = async (br, web, N = neu(), { b = 390, h = 844, dunkel, url = '', angemeldet = true, dienst = 'block', mit3d = !!process.env.MIT3D, ...mehr } = {}) => {
  const k = await br.newContext({ viewport: { width: b, height: h }, colorScheme: dunkel ? 'dark' : 'light', hasTouch: b < 800, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: dienst, ...mehr });
  await N.anhaengen(k);
  // Ohne 3D laufen die Tests schneller. Mit Service Worker muessen alle Dateien kommen, dann fehlt nur WebGL.
  if (!mit3d && dienst === 'allow') await k.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (a, ...r) { return /webgl/.test(a) ? null : g.call(this, a, ...r); }; });
  else if (!mit3d) await k.route(/modell-daten|hund3d/, (r) => r.abort());
  if (angemeldet) { const s = N.sitzung(); await k.addInitScript((x) => { if (!localStorage.getItem('test.da')) { localStorage.setItem('test.da', '1'); localStorage.setItem('nala.sitzung', JSON.stringify(x)); } }, s); }
  const s = await exports.tab(k, web, url); s.N = N; if (angemeldet) await s.waitForFunction(() => Nala.speicher.bereit());
  return s;
};
exports.tab = async (k, web, url = '') => {
  const s = await k.newPage(); s.fehler = [];
  s.on('pageerror', (e) => s.fehler.push(String(e)));
  s.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) s.fehler.push(m.text()); });
  await s.goto(web.adr + url); await s.waitForFunction(() => window.Nala?.speicher && document.querySelector('#tabs a')); return s;
};
exports.speichern = async (s) => { await s.click('.formular footer [type=submit]'); await s.waitForSelector('.formular', { state: 'detached', timeout: 4000 }); await s.waitForTimeout(60); };
exports.daten = (s, c) => s.evaluate((x) => Nala.speicher.daten()[x], c);
/** Warten, bis alles auf dem Server ist */
exports.gesichert = (s) => s.waitForFunction(() => Nala.speicher.zustand().art === 'gesichert', null, { timeout: 8000 });
exports.abgleich = async (s) => { await s.evaluate(async () => { await Nala.speicher.abgleichen(); await Nala.speicher.abgleichen(); }); };
exports.form = (s, typ, id = null, v = {}) => s.evaluate(([t, i, x]) => { Nala.formulare[t](i, x); }, [typ, id, v]);
exports.gemeldet = async (s, r) => { await s.waitForFunction((x) => { const m = document.querySelector('.meldung'); return m && !m.hidden && new RegExp(x).test(m.textContent); }, r.source, { timeout: 4000 }); };
exports.PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
exports.bild = (name) => ({ name, mimeType: 'image/png', buffer: exports.PNG });
exports.neu = neu; exports.assert = assert;
