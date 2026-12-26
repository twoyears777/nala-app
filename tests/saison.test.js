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
test('Schutz: Anzeige in Pause, abgelaufen, abschaltbar', async () => {
  const N = H.neu(), tag = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); }, m = new Date().getMonth(), nr = (n) => String((m + n + 12) % 12 + 1).padStart(2, '0');
  const z = { titel: 'Zeckenschutz', gruppe: 'vorsorge', anzahl: 90, einheit: 'tage', von: nr(-7), bis: nr(-2), ab: tag(-200), verlauf: [tag(-70)] };
  N.setzen('pflege', 'z', z); N.setzen('pflege', 'w', { ...z, titel: 'Entwurmung' }); const s = await H.geraet(br, web, N, { b: 360 }), text = () => s.textContent('#ansicht'), zu = () => s.waitForSelector('.formular', { state: 'detached' });
  assert.match(await text(), /ZeckenschutzSchutz wirkt bis etwa/); assert.doesNotMatch(await text(), /Entwurmung/); if (BILD) await s.screenshot({ path: BILD + '/schutz-start.png' });
  await s.evaluate(() => { location.hash = 'gesundheit-pflege'; }); await s.waitForTimeout(150); assert.match(await text(), /ZeckenschutzPause bis .*Schutz wirkt bis etwa/); assert.equal(await s.locator('.schutz').count(), 1); if (BILD) await s.screenshot({ path: BILD + '/schutz-liste.png' });
  await s.evaluate(() => Nala.formulare.pflege('w')); await s.locator('[data-feld=schutz] label').click(); await H.speichern(s); await zu(); assert.equal(await s.locator('.schutz').count(), 2, 'einschaltbar');
  await s.evaluate(() => Nala.formulare.pflege('z')); assert.equal(await s.isChecked('#f-pflege-schutz'), true); await s.locator('[data-feld=schutz] label').click(); await H.speichern(s); await zu(); assert.equal(await s.locator('.schutz').count(), 1, 'abschaltbar');
  N.setzen('pflege', 'z', { ...z, verlauf: [tag(-100)] }); await H.abgleich(s); await s.waitForTimeout(200); assert.match(await text(), /Kein Schutz mehr seit/); assert.ok(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(s.fehler, []);
});
