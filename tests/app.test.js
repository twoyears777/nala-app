/* Oberflaechen-Durchlauf: node tests/app.test.js [Bildordner]
   Speicher und claude-Umgebung sind nachgestellt. */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const WURZEL = path.join(__dirname, '..'), BILD = process.argv[2];
const server = http.createServer((q, a) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u.startsWith('/_blob/')) { a.writeHead(200, { 'content-type': 'image/svg+xml' }); return a.end('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8652f"/></svg>'); }
  const f = path.join(WURZEL, u === '/' ? 'index.html' : u);
  if (!f.startsWith(WURZEL) || !fs.existsSync(f)) { a.writeHead(404); return a.end(); }
  a.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(a);
});
// Nachgestellte db: haelt Daten in sessionStorage, liefert Snapshots wie in der Doku beschrieben
const MOCK = (o) => {
  const lies = () => JSON.parse(sessionStorage.getItem('mock') || '{}'), hoerer = [];
  const snap = (c, cache) => { const d = lies(); return { docs: Object.keys(d).filter((k) => k.startsWith(c + '/')).map((k) => ({ id: k.split('/')[1], exists: true, data: () => Object.freeze(d[k]) })), metadata: { fromCache: cache, hasPendingWrites: false } }; };
  const M = (window.MOCK = { fehler: null, haengt: false, schreiben: 0, senden: (c) => hoerer.filter((h) => h.c === c).forEach((h) => h.f(snap(c, false))), abbruch: (code) => hoerer.forEach((h) => h.e({ code })) });
  const schreib = (p, fn) => new Promise((ja, nein) => { M.schreiben++; if (M.haengt) return; setTimeout(() => { if (M.fehler) { const c = M.fehler; if (M.einmal) { M.fehler = null; M.einmal = false; } return nein({ code: c, message: 'x' }); } const d = lies(); try { fn(d); } catch (e) { return nein(e); } sessionStorage.setItem('mock', JSON.stringify(d)); M.senden(p.split('/')[0]); ja(); }, 20); });
  const misch = (a, b) => { for (const k in b) if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = misch({ ...(a[k] || {}) }, b[k]); else a[k] = b[k]; return a; };
  const db = { collection: (c) => ({ onSnapshot: (f, e) => { hoerer.push({ c, f, e }); setTimeout(() => f(snap(c, true)), 5); if (!o.stumm) setTimeout(() => f(snap(c, false)), o.langsam || 60); } }),
    doc: (p) => ({ set: (w) => schreib(p, (d) => { d[p] = JSON.parse(JSON.stringify(w)); }), update: (w) => schreib(p, (d) => { if (!d[p]) throw { code: 'invalid_argument' }; misch(d[p], w); }), delete: () => schreib(p, (d) => { delete d[p]; }) }) };
  let n = 0; M.geloescht = []; M.dateien = [];
  window.claude = { use: async (x) => (o.ohneDb && x === 'db' ? null : { db, assets: { upload: async (b) => { if (M.uploadFehler) throw { code: 'x' }; return { id: 'bild' + ++n, contentType: b.type }; }, delete: async (id) => M.geloescht.push(id) }, downloads: { save: async ({ filename, data }) => M.dateien.push([filename, await data.text()]) } }[x] || null) };
};
const seite = async (br, { b = 390, h = 844, dunkel, mock = {}, url = '' } = {}) => {
  const k = await br.newContext({ viewport: { width: b, height: h }, colorScheme: dunkel ? 'dark' : 'light', hasTouch: b < 800, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  await k.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
  if (!process.env.MIT3D) await k.route(/modell-daten|hund3d/, (r) => r.abort());
  const s = await k.newPage(); s.fehler = [];
  s.on('pageerror', (e) => s.fehler.push(String(e))); s.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) s.fehler.push(m.text()); });
  if (mock) await s.addInitScript(MOCK, mock);
  await s.goto(ADR + url); await s.waitForTimeout(250); return s;
};
let ADR, n = 0; const ok = (t) => { n++; console.log('ok  ', t); };
const speichern = async (s) => { await s.click('.formular footer [type=submit]'); await s.waitForSelector('.formular', { state: 'detached', timeout: 4000 }); await s.waitForTimeout(80); };
const daten = (s, c) => s.evaluate((x) => Nala.speicher.daten()[x], c);
const breitOk = async (s, wo) => { const r = await s.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(r[0] <= r[1], `${wo}: seitlich ${r}`); };

(async () => {
  await new Promise((r) => server.listen(0, r)); ADR = `http://localhost:${server.address().port}/`;
  const br = await chromium.launch();
  let s = await seite(br);
  assert.match(await s.textContent('#ansicht'), /Heute steht nichts an/); assert.equal(await s.locator('#geraethinweis').isVisible(), false); ok('leerer Start im Konto');

  // Jeder Eintragstyp: anlegen, aendern, loeschen, rueckgaengig
  const TYPEN = [
    ['termin', 'termine', { titel: 'Kontrolle <b>x</b>' }, { titel: 'Kontrolle neu' }], ['impfung', 'impfungen', { name: 'Tollwut' }, { charge: 'A1' }], ['medikament', 'medikamente', { name: 'Tropfen' }, { dosis: '2 Tropfen' }],
    ['pflege', 'pflege', { titel: 'Ohren' }, { mittel: 'Tuch' }], ['gewicht', 'gewicht', { kg: '9,45' }, { kg: '9,5' }], ['tagebuch', 'tagebuch', { text: 'Schöner Tag' }, { text: 'Sehr schöner Tag' }],
    ['befund', 'befunde', { name: 'Huhn' }, { notiz: 'juckt' }], ['kontakt', 'kontakte', { name: 'Praxis Test', telefon: '030 555 123' }, { adresse: 'Weg 1' }], ['ausgabe', 'ausgaben', { betrag: '12,30' }, { titel: 'Napf' }], ['dokument', 'dokumente', { titel: 'Pass' }, { notiz: 'Schublade' }],
  ];
  for (const [typ, sam, neu, aend] of TYPEN) {
    await s.evaluate((t) => Nala.formulare[t](), typ);
    for (const [f, w] of Object.entries(neu)) await s.fill(`#f-${typ}-${f}`, w);
    await speichern(s); let d = await daten(s, sam); assert.equal(d.length, 1, typ); const id = d[0].id;
    await s.evaluate(([t, i]) => Nala.formulare[t](i), [typ, id]);
    for (const [f, w] of Object.entries(aend)) await s.fill(`#f-${typ}-${f}`, w);
    await speichern(s); d = await daten(s, sam); assert.equal(d.length, 1); const k = Object.keys(aend)[0]; assert.equal(String(d[0][k]).replace('.', ','), aend[k]); const vorher = JSON.stringify(d[0]);
    await s.evaluate(([t, i]) => Nala.formulare[t](i), [typ, id]); await s.click('[data-loeschen]'); await s.waitForTimeout(150); assert.equal((await daten(s, sam)).length, 0, typ + ' geloescht');
    await s.click('.meldung button'); await s.waitForTimeout(120); assert.equal(JSON.stringify((await daten(s, sam))[0]), vorher, typ + ' zurueck');
    ok(`${typ}: anlegen, aendern, loeschen, rueckgaengig`);
  }
  // Profil, Papiere, Futter
  await s.evaluate(() => Nala.formulare.profil()); await s.fill('#f-profil-geburtstag', '2020-03-01'); await s.fill('#f-profil-gewichtVon', '9'); await s.fill('#f-profil-gewichtBis', '8'); await s.click('.formular [type=submit]');
  assert.match(await s.textContent('#f-profil-gewichtBis-f'), /Kleiner/); await s.fill('#f-profil-gewichtBis', '10'); await speichern(s);
  await s.evaluate(() => Nala.formulare.papiere()); await s.fill('#f-papiere-chip', '123'); await s.click('.formular [type=submit]'); assert.match(await s.textContent('#f-papiere-chip-f'), /15 Ziffern/); await s.fill('#f-papiere-chip', '276000000000001'); await speichern(s);
  await s.evaluate(() => Nala.formulare.futter()); await s.selectOption('#f-futter-faktor', '1.6'); await s.fill('#f-futter-kcal', '350'); await speichern(s);
  const p = await daten(s, 'profil'); assert.equal(p.chip, '276000000000001'); assert.equal(p.faktor, 1.6); assert.equal(p.geburtstag, '2020-03-01'); ok('Profil, Papiere, Futter mit Pruefungen');
  // Pflichtfeld, falsche Zahl
  await s.evaluate(() => Nala.formulare.gewicht()); await s.click('.formular [type=submit]'); assert.match(await s.textContent('#f-gewicht-kg-f'), /ausfüllen/); await s.fill('#f-gewicht-kg', 'zehn'); await s.click('.formular [type=submit]'); assert.match(await s.textContent('#f-gewicht-kg-f'), /Zahl/);
  await s.fill('#f-gewicht-datum', '2099-01-01'); await s.fill('#f-gewicht-kg', '9'); await s.click('.formular [type=submit]'); assert.match(await s.textContent('#f-gewicht-datum-f'), /Zukunft/); await s.keyboard.press('Escape'); await s.waitForTimeout(80);
  assert.match(await s.textContent('.meldung'), /Nicht gespeichert/); await s.click('.meldung button'); await s.waitForTimeout(80); assert.equal(await s.inputValue('#f-gewicht-kg'), '9'); await s.click('[data-blatt-zu]'); ok('Pruefungen und Verwerfen mit Rueckweg');
  // Vorlagen, Zonen, Abhaken
  await s.evaluate(() => { location.hash = 'nala'; }); await s.waitForTimeout(80);
  await s.evaluate(() => Nala.tu.vorlagen()); await s.click('[data-los]'); await s.waitForTimeout(500); assert.equal((await daten(s, 'pflege')).length, 7);
  await s.evaluate(async () => { const S = Nala.speicher, L = Nala.logik, x = S.daten().pflege.find((q) => q.titel === 'Fell bürsten'); const { id, ...r } = x; await S.setzen('pflege', id, { ...r, ab: L.plusTage(L.heute(), -10) }); }); await s.waitForTimeout(80);
  assert.ok(await s.locator('.punkt[data-zone=fell].faellig').count()); await s.click('.punkt[data-zone=fell]'); await s.waitForSelector('.blatt'); await s.click('.blatt .abhaken'); await s.waitForTimeout(150); assert.equal(await s.locator('.punkt[data-zone=fell].faellig').count(), 0);
  await s.click('.meldung button'); await s.waitForTimeout(150); assert.equal(await s.locator('.punkt[data-zone=fell].faellig').count(), 1); await s.click('.blatt [data-blatt-zu]'); ok('Punkt wird rosa, Abhaken, Rueckgaengig im Blatt');
  for (const z of ['nacken', 'ohren', 'zaehne', 'brust', 'bauch', 'pfoten']) { await s.evaluate((x) => Nala.zoneOeffnen(x), z); await s.waitForSelector('.blatt'); await s.click('.blatt [data-blatt-zu]'); } ok('alle Koerperstellen oeffnen');
  await s.evaluate(async () => { const L = Nala.logik; await Nala.speicher.setzen('pflege', 'augentest', { titel: 'Augen putzen', zone: 'augen', anzahl: 1, einheit: 'tage', ab: L.plusTage(L.heute(), -3) }); }); await s.waitForTimeout(80);
  assert.ok(await s.locator('.punkt[data-zone=ohren].faellig').count()); await s.click('.punkt[data-zone=ohren]'); assert.match(await s.textContent('.blatt'), /Augen putzen/); await s.click('.blatt [data-blatt-zu]'); await s.evaluate(() => Nala.speicher.loeschen('pflege', 'augentest')); ok('Augen-Aufgaben stehen beim Ohren-Punkt');
  // Medikament abhaken
  await s.locator('#ansicht [data-tu=gabe]').first().click(); await s.waitForTimeout(100); assert.equal(await s.locator('#ansicht [data-tu=gabe][aria-checked=true]').count(), 1); await s.locator('#ansicht [data-tu=gabe]').first().click(); await s.waitForTimeout(100); assert.equal(await s.locator('#ansicht [data-tu=gabe][aria-checked=true]').count(), 0); ok('Gabe an und aus');
  // Termin erledigen mit Kosten und Folgetermin
  const tid = (await daten(s, 'termine'))[0].id; await s.evaluate((i) => Nala.formulare.terminFertig(i), tid); await s.fill('#f-terminFertig-kosten', '80,50'); await s.click('[data-schnell=folge] >> nth=0'); await speichern(s);
  assert.equal((await daten(s, 'termine')).length, 2); assert.ok((await daten(s, 'ausgaben')).some((a) => a.betrag === 80.5)); ok('Termin erledigt: Ausgabe und Folgetermin');
  // Fotos
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await s.evaluate(() => Nala.formulare.dokument(null, { titel: 'Foto' })); await s.setInputFiles('#f-dokument-dateiId', { name: 'a.png', mimeType: 'image/png', buffer: png }); await s.waitForSelector('.anhang img'); await speichern(s); assert.ok((await daten(s, 'dokumente')).some((x) => x.dateiId === 'bild1' && x.typ === 'image/jpeg'));
  await s.evaluate(() => Nala.formulare.tagebuch(null, { art: 'gassi' })); await s.fill('#f-tagebuch-minuten', '35'); await s.setInputFiles('#f-tagebuch-fotos', [1, 2].map((i) => ({ name: i + '.png', mimeType: 'image/png', buffer: png }))); await s.waitForFunction(() => document.querySelectorAll('.anhang img').length === 2); await speichern(s);
  await s.evaluate(() => Nala.formulare.dokument()); await s.setInputFiles('#f-dokument-dateiId', { name: 'a.png', mimeType: 'image/png', buffer: png }); await s.waitForSelector('.anhang img'); await s.click('[data-blatt-zu]'); await s.waitForTimeout(8300); assert.deepEqual(await s.evaluate(() => MOCK.geloescht), ['bild4']); ok('Fotos hochladen, verworfene werden aufgeraeumt');
  // Neuladen: Daten und Entwurf bleiben
  await s.evaluate(() => Nala.formulare.tagebuch()); await s.fill('#f-tagebuch-text', 'halb fertig'); await s.waitForTimeout(400); await s.reload(); await s.waitForSelector('.formular'); assert.equal(await s.inputValue('#f-tagebuch-text'), 'halb fertig'); await speichern(s); await s.reload(); await s.waitForTimeout(300); assert.equal(await s.locator('.formular').count(), 0); assert.ok((await daten(s, 'tagebuch')).some((t) => t.text === 'halb fertig')); ok('Neuladen mit Entwurf');
  // Suche, Kalender, Sicherung
  await s.click('#buehnenknoepfe [data-tu=suche]'); await s.fill('#suchfeld', 'huhn'); assert.equal(await s.locator('#treffer .zeile').count(), 1); await s.click('.blatt [data-blatt-zu]');
  await s.evaluate(() => Nala.tu.erinnern()); await s.click('[data-los]'); await s.waitForTimeout(100); await s.evaluate(() => Nala.tu.sichern()); await s.waitForTimeout(100);
  const dat = await s.evaluate(() => MOCK.dateien); assert.match(dat[0][1], /BEGIN:VEVENT/); const sich = dat[1][1], vorherZahl = await s.evaluate(() => Object.keys(JSON.parse(sessionStorage.mock)).length);
  await s.evaluate(() => { location.hash = 'mehr-sicherung'; }); await s.waitForTimeout(80);
  await s.setInputFiles('#einspieldatei', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{kaputt') }); await s.waitForTimeout(80); assert.match(await s.textContent('.meldung'), /keine gültige/);
  await s.evaluate(() => { sessionStorage.mock = '{}'; Nala.logik.SAMMLUNGEN.forEach(MOCK.senden); }); await s.waitForTimeout(80); assert.equal((await daten(s, 'termine')).length, 0);
  await s.setInputFiles('#einspieldatei', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(sich) }); await s.click('[data-ja]'); await s.waitForFunction((z) => Object.keys(JSON.parse(sessionStorage.mock)).length === z, vorherZahl); ok('Suche, Kalenderdatei, Sicherung und Wiederherstellen');
  // Fehler beim Schreiben
  await s.waitForTimeout(100);
  await s.evaluate(() => { MOCK.fehler = 'quota_exceeded'; Nala.formulare.ausgabe(); }); await s.fill('#f-ausgabe-betrag', '5'); await s.click('.formular [type=submit]'); await s.waitForTimeout(150); assert.match(await s.textContent('.meldung.fehler'), /voll/); assert.equal(await s.locator('.formular').count(), 1);
  await s.evaluate(() => { MOCK.fehler = 'unavailable'; MOCK.einmal = true; }); await s.click('.formular [type=submit]'); await s.waitForSelector('.formular', { state: 'detached', timeout: 4000 }); ok('Schreibfehler: Formular bleibt offen, zweiter Versuch klappt');
  await s.evaluate(() => MOCK.abbruch('revoked')); await s.waitForTimeout(80); assert.match(await s.textContent('.banner.fehler'), /Verbindung/); const vor = await s.evaluate(() => MOCK.schreiben); await s.evaluate(() => Nala.speicher.loeschen('termine', 'x').catch(() => {})); assert.equal(await s.evaluate(() => MOCK.schreiben), vor); ok('Verbindung verloren: Hinweis, kein Schreiben');
  assert.deepEqual(s.fehler, []); const voll = await s.evaluate(() => sessionStorage.mock);

  // Speicher stumm: nie leere Zustaende behaupten, nichts schreiben
  s = await seite(br, { mock: { stumm: true } }); assert.ok(!/Heute steht nichts an|Erste Schritte/.test(await s.textContent('#ansicht'))); await s.evaluate(() => Nala.formulare.termin()); assert.equal(await s.locator('.formular').count(), 0); await s.waitForTimeout(10000); assert.match(await s.textContent('.banner'), /antwortet gerade nicht/); assert.equal(await s.evaluate(() => MOCK.schreiben), 0); ok('stummer Speicher: 10-s-Hinweis, kein Schreiben');
  // Nur Geraet
  s = await seite(br, { mock: null }); assert.ok(await s.locator('#geraethinweis').isVisible()); await s.evaluate(() => Nala.formulare.gewicht()); await s.fill('#f-gewicht-kg', '9'); await speichern(s); await s.reload(); await s.waitForTimeout(200); assert.equal((await daten(s, 'gewicht')).length, 1); assert.deepEqual(s.fehler, []); ok('Geraetespeicher mit Hinweis und Neuladen');
  // Danach mit Konto: Reste uebernehmen
  await s.addInitScript(MOCK, {}); await s.reload(); await s.waitForTimeout(300); await s.click('[data-tu=resteHolen]'); await s.click('[data-ja]'); await s.waitForTimeout(400); assert.equal((await daten(s, 'gewicht')).length, 1); assert.equal(await s.evaluate(() => localStorage.getItem('nala.daten')), null); ok('Geraete-Eintraege ins Konto uebernommen');

  // Ansichten in allen Breiten
  const ORTE = ['nala', 'termine', 'gesundheit-impfungen', 'gesundheit-medikamente', 'gesundheit-pflege', 'gesundheit-gewicht', 'gesundheit-befunde', 'tagebuch', 'mehr', 'mehr-steckbrief', 'mehr-notfall', 'mehr-kontakte', 'mehr-ausgaben', 'mehr-dokumente', 'mehr-futter', 'mehr-sicherung'];
  for (const [b, h, dunkel] of [[360, 700, 0], [390, 844, 0], [390, 844, 1], [720, 900, 0], [1280, 860, 0], [1280, 860, 1]]) {
    s = await seite(br, { b, h, dunkel });
    await s.evaluate((v) => { const d = JSON.parse(v), L = Nala.logik, t = L.heute(); [9.1, 9.4, 9.3, 9.8, 9.6].forEach((kg, i) => { d['gewicht/z' + i] = { datum: L.plusTage(t, -150 + i * 30), kg }; }); d['ausgaben/z'] = { datum: t.slice(0, 4) + '-03-04', betrag: 1250.9, kategorie: 'versicherung' }; d['impfungen/lang'] = { name: 'Staupe, Hepatitis, Parvovirose und noch mehr', datum: '2023-01-02', naechste: '2026-01-02' }; sessionStorage.mock = JSON.stringify(d); }, voll);
    await s.reload(); await s.waitForTimeout(process.env.MIT3D ? 6000 : 300);
    for (const o of ORTE) {
      await s.evaluate((x) => { location.hash = x; }, o); await s.waitForTimeout(110); await breitOk(s, `${b} ${o}`);
      const klein = await s.evaluate(() => [...document.querySelectorAll('button,a,select,input:not(.unsichtbar)')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5 && !e.matches('[role=switch]')).map((e) => e.outerHTML.slice(0, 90))); assert.deepEqual(klein, [], `${b} ${o} Ziele`);
      if (BILD && (b === 390 || o === 'nala' || (b === 1280 && /gewicht|ausgaben/.test(o)))) await s.screenshot({ path: `${BILD}/${b}${dunkel ? 'd' : ''}-${o}.png`, fullPage: b < 900 && o !== 'nala' });
    }
    await s.evaluate(() => { location.hash = 'termine'; }); await s.waitForTimeout(80); await s.click('[data-art=monat]'); await s.click('[data-um="1"]'); await breitOk(s, 'Monat'); if (BILD) await s.screenshot({ path: `${BILD}/${b}${dunkel ? 'd' : ''}-monat.png` });
    for (const t of ['tagebuch', 'medikament', 'pflege', 'termin']) { await s.evaluate((x) => Nala.formulare[x](), t); await s.waitForTimeout(250); const w = await s.evaluate(() => { const k = document.querySelector('.blattinhalt'); return k.scrollWidth - k.clientWidth; }); assert.ok(w <= 0, `${b} Formular ${t} ${w}`); if (BILD && b !== 720) await s.screenshot({ path: `${BILD}/${b}${dunkel ? 'd' : ''}-form-${t}.png` }); await s.click('[data-blatt-zu]'); }
    assert.deepEqual(s.fehler, []); ok(`${b} px ${dunkel ? 'dunkel' : 'hell'}: ${ORTE.length} Ansichten`);
  }
  console.log(`\n${n} Pruefungen bestanden`); await br.close(); server.close();
})().catch((e) => { console.error('FEHLER', e); process.exit(1); });
