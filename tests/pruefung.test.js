/* Fehler aus der grossen Durchsicht: jeder einmal nachgestellt */
const test = require('node:test'), H = require('./hilfe.js'), { assert } = H;
let web, br; test.before(async () => { web = await H.webserver(); br = await H.browser(); }); test.after(() => br.close());
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const tag = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); }, zu = (s) => s.waitForSelector('.formular', { state: 'detached' });
const daten = (s, x) => s.evaluate((k) => JSON.parse(JSON.stringify(Nala.speicher.daten()[k])), x);

test('Doppeltipp hakt nicht den naechsten Eintrag oder eine Gabe ab', async () => {
  const N = H.neu(); for (let i = 0; i < 4; i++) N.setzen('pflege', 'p' + i, { titel: 'Aufgabe ' + i, anzahl: 1, einheit: 'tage', ab: tag(-9 + i) });
  N.setzen('medikamente', 'm', { name: 'Herz', start: tag(-1), zeiten: ['08:00', '20:00'] });
  const s = await H.geraet(br, web, N), k = s.locator('#ansicht .abhaken').first(); await k.scrollIntoViewIfNeeded(); const r = await k.boundingBox(), tipp = () => s.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await tipp(); await s.waitForTimeout(200); await tipp(); await s.waitForTimeout(300); assert.equal((await daten(s, 'pflege')).filter((p) => p.verlauf?.length).length, 1);
  await s.waitForTimeout(700); await s.evaluate(() => Nala.ui.meldungZu()); const g = s.locator('#ansicht [data-tu=gabe]'); await g.first().click(); await s.waitForTimeout(150); await g.first().click(); await s.waitForTimeout(200); assert.equal(await g.first().getAttribute('aria-checked'), 'true', 'Doppeltipp nimmt die Gabe nicht zurueck');
  await g.nth(1).click(); await s.waitForTimeout(200); assert.equal(await g.nth(1).getAttribute('aria-checked'), 'true', 'andere Zeile geht sofort'); assert.deepEqual(s.fehler, []);
});
test('Medikament: ohne oder mit doppelter Uhrzeit wird nicht gespeichert', async () => {
  const s = await H.geraet(br, web), los = () => s.click('.formular footer [type=submit]'); await s.evaluate(() => Nala.formulare.medikament(null, { name: 'Herz' }));
  await s.click('[data-zeit-weg="0"]'); await los(); await s.waitForTimeout(150); assert.match(await s.textContent('#f-medikament-zeiten-f'), /Mindestens eine Uhrzeit/); assert.equal((await daten(s, 'medikamente')).length, 0);
  for (let i = 0; i < 3; i++) await s.click('[data-zeit-dazu]'); assert.equal(new Set(await s.$$eval('[data-zeiten] input', (l) => l.map((x) => x.value))).size, 3, 'schlaegt freie Zeiten vor');
  await s.fill('#f-medikament-zeiten-1', '08:00'); await los(); await s.waitForTimeout(150); assert.match(await s.textContent('#f-medikament-zeiten-f'), /doppelt/); await s.fill('#f-medikament-zeiten-1', '12:00'); await H.speichern(s); await zu(s); assert.equal((await daten(s, 'medikamente'))[0].zeiten.length, 3);
});
test('Schutz bleibt beim Umbenennen an, Symptom behaelt die Staerke, erledigter Termin laesst sich umdatieren', async () => {
  const N = H.neu(); N.setzen('pflege', 'z', { titel: 'Zeckenschutz', anzahl: 3, einheit: 'monate', ab: tag(-20), verlauf: [tag(-10)] }); N.setzen('tagebuch', 't', { art: 'symptom', titel: 'Husten', datum: tag(-1) });
  N.setzen('termine', 'a', { titel: 'Kontrolle', art: 'tierarzt', datum: tag(-9), erledigt: true, erledigtAm: tag(-9) }); N.setzen('ausgaben', 'termin-a', { kategorie: 'tierarzt', titel: 'Kontrolle', datum: tag(-9), betrag: 50 });
  const s = await H.geraet(br, web, N);
  await s.evaluate(() => Nala.formulare.pflege('z')); await s.fill('#f-pflege-titel', 'Bravecto'); await H.speichern(s); await zu(s); assert.equal((await daten(s, 'pflege'))[0].schutz, 'ja');
  await s.evaluate(() => Nala.formulare.tagebuch('t')); await s.fill('#f-tagebuch-text', 'abends'); await H.speichern(s); await zu(s); assert.equal((await daten(s, 'tagebuch'))[0].staerke, 1);
  await s.evaluate(() => Nala.formulare.termin('a')); await s.fill('#f-termin-erledigtAm', tag(-5)); await H.speichern(s); await zu(s); assert.equal((await daten(s, 'termine'))[0].erledigtAm, tag(-5)); const k = (await daten(s, 'ausgaben'))[0]; assert.equal(k.datum, tag(-5)); assert.equal(k.betrag, 50); assert.deepEqual(s.fehler, []);
});
test('Entwurf vom Nala-Check kommt wieder; verworfene Fotos bleiben nicht liegen', async () => {
  const N = H.neu(); N.ki = true; const s = await H.geraet(br, web, N); await s.evaluate(() => Nala.tu.check()); await s.setInputFiles('#f-check-fotos', { name: 'a.png', mimeType: 'image/png', buffer: PNG }); await s.waitForSelector('.anhang img'); await s.fill('#f-check-frage', 'Ohr'); await s.waitForTimeout(500);
  await s.reload(); await s.waitForSelector('.formular'); assert.equal(await s.inputValue('#f-check-frage'), 'Ohr'); assert.equal(await s.locator('.formular .anhang').count(), 1);
  await s.click('.formular [data-blatt-zu]'); await s.click('.meldung button'); await s.waitForSelector('.formular'); await s.click('.formular [data-blatt-zu]'); await s.evaluate(() => Nala.ui.meldungZu()); await s.waitForTimeout(800); await H.abgleich(s); assert.equal(N.geloescht.length, 1);
});
