/* Pflege-Aufgaben, die nur in bestimmten Monaten anstehen, durch die Oberflaeche */
const test = require('node:test'), H = require('./hilfe.js'), { assert } = H, BILD = process.env.BILDER;
let web, br; test.before(async () => { web = await H.webserver(); br = await H.browser(); }); test.after(() => br.close());
const plan = async (s) => (await s.evaluate(() => JSON.parse(JSON.stringify(Nala.speicher.daten().pflege))))[0];
test('Saison: neu, ändern, zurück auf ganzjährig, Vorlage', async () => {
  const s = await H.geraet(br, web, H.neu(), { b: 360, h: 800 }), zu = () => s.waitForSelector('.formular', { state: 'detached' });
  const heute = await s.evaluate(() => Nala.logik.heute()), mon = +heute.slice(5, 7), nr = (n) => String((mon - 1 + n + 12) % 12 + 1).padStart(2, '0');
  await s.evaluate(() => Nala.formulare.pflege(null, { titel: 'Zeckenschutz', anzahl: 3, einheit: 'monate' })); assert.equal(await s.locator('[data-feld=von]').isVisible(), false);
  await s.locator('.formular label.wahl', { hasText: 'Nur bestimmte Monate' }).click(); await s.selectOption('#f-pflege-von', nr(2)); await s.selectOption('#f-pflege-bis', nr(5));
  assert.ok(await s.evaluate(() => document.querySelector('.formular').scrollWidth <= innerWidth)); await s.waitForTimeout(400); if (BILD) { await s.locator('[data-feld=bis]').scrollIntoViewIfNeeded(); await s.screenshot({ path: BILD + '/saison-form.png' }); }
  await H.speichern(s); await zu(); let p = await plan(s); assert.equal(p.von, nr(2)); assert.equal(p.bis, nr(5)); assert.equal(p.jahr, undefined);
  await s.evaluate(() => { location.hash = 'gesundheit-pflege'; }); await s.waitForTimeout(150); assert.match(await s.textContent('#ansicht'), /Pause bis 1\. /); if (BILD) await s.screenshot({ path: BILD + '/saison-liste.png' });
  const id = p.id, auf = () => s.evaluate((i) => Nala.formulare.pflege(i), id);
  await auf(); assert.equal(await s.inputValue('#f-pflege-von'), nr(2)); await s.fill('#f-pflege-notiz', 'x'); await H.speichern(s); await zu(); p = await plan(s); assert.equal(p.von, nr(2), 'andere Änderung lässt die Monate stehen'); assert.equal(p.notiz, 'x');
  await auf(); await s.locator('.formular label.wahl', { hasText: 'Ganzjährig' }).click(); await H.speichern(s); await zu(); p = await plan(s); assert.equal(p.von, undefined); assert.equal(p.bis, undefined);
  await auf(); await s.locator('.formular label.wahl', { hasText: 'Nur bestimmte Monate' }).click(); await H.speichern(s); await zu(); p = await plan(s); assert.equal(p.von, '03', 'Vorschlag unverändert übernommen'); assert.equal(p.bis, '11');
  await s.evaluate(() => Nala.tu.vorlagen()); const v = s.locator('.auswahl li', { hasText: 'Zecken- und Flohschutz' }); assert.match(await v.textContent(), /Alle 3 Monate, März bis November\./);
  assert.deepEqual(s.fehler, []);
});
