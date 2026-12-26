/* Nala-Check (KI) gegen die Nachbildung */
const test = require('node:test'), H = require('./hilfe.js'), { assert } = H, BILD = process.env.BILDER;
let web, br; test.before(async () => { web = await H.webserver(); br = await H.browser(); }); test.after(() => br.close());
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const ANTWORT = { gesamt: 'beobachten', kurz: 'Nala wirkt wach. <b>Das Gewicht</b> steigt leicht.', bereiche: [{ name: 'Figur und Gewicht', urteil: 'beobachten', text: 'In drei Monaten 0,5 kg mehr.' }, { name: 'Zähne', urteil: 'unklar', text: 'Auf den Fotos nicht zu sehen.' }], tun: ['In zwei Wochen wieder wiegen.'], grenzen: 'Langes Fell verdeckt die Taille.' };
const zumCheck = async (s) => { await s.evaluate(() => { location.hash = 'gesundheit-check'; }); await s.waitForTimeout(120); };

test('ohne Freischaltung unsichtbar', async () => {
  const s = await H.geraet(br, web); assert.doesNotMatch(await s.textContent('#ansicht'), /Nala-Check/);
  await s.evaluate(() => { location.hash = 'gesundheit'; }); await s.waitForTimeout(100); assert.equal(await s.locator('.reiter a[href="#gesundheit-check"]').count(), 0); assert.deepEqual(s.fehler, []);
});
test('Check mit Foto: startet, laeuft, Ergebnis kommt von selbst, auch auf Geraet 2; loeschen raeumt das Foto weg', async () => {
  const N = H.neu(); N.ki = true; N.kiAntwort = ANTWORT; N.kiDauer = 1500; const s = await H.geraet(br, web, N);
  await s.click('[data-ziel=gesundheit-check]'); await s.click('.leer [data-tu=check]'); assert.match(await s.textContent('.formular'), /Anthropic/);
  await s.setInputFiles('#f-check-fotos', { name: 'a.png', mimeType: 'image/png', buffer: PNG }); await s.waitForSelector('.anhang img'); await s.fill('#f-check-frage', 'Ohr'); if (BILD) await s.screenshot({ path: BILD + '/check-form.png' });
  await H.speichern(s); await s.waitForSelector('.checklauf'); assert.ok(!/Nicht gespeichert/.test(await s.evaluate(() => { const m = document.querySelector('.meldung'); return m && !m.hidden ? m.textContent : ''; }))); if (BILD) await s.screenshot({ path: BILD + '/check-laeuft.png' });
  const a = N.protokoll.find((x) => x.tu === 'bewerten'); assert.equal(a.fotos.length, 1); assert.equal(a.frage, 'Ohr');
  await s.waitForSelector('.checkkopf', { timeout: 9000 }); const t = await s.textContent('#ansicht'); assert.match(t, /Im Blick behalten/); assert.match(t, /<b>Das Gewicht<\/b>/, 'kein HTML aus der Antwort'); assert.match(t, /ersetzt keine Untersuchung/);
  if (BILD) await s.screenshot({ path: BILD + '/check-ergebnis.png', fullPage: true });
  const z = await H.geraet(br, web, N, { dunkel: true }); assert.match(await z.textContent('#ansicht'), /Nala-Check.*Im Blick behalten/s); await zumCheck(z); if (BILD) await z.screenshot({ path: BILD + '/check-dunkel.png' });
  assert.ok(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await s.click('[data-tu=checkWeg]'); await s.waitForSelector('.leer'); await s.evaluate(() => Nala.ui.meldungZu()); await H.gesichert(s); await s.waitForTimeout(500); await H.abgleich(s); assert.ok(N.geloescht.includes(a.fotos[0])); assert.deepEqual([...s.fehler, ...z.fehler], []);
});
test('Fehler, Grenze, offline und haengen gebliebener Check', async () => {
  const N = H.neu(); N.ki = true; const s = await H.geraet(br, web, N), start = async () => { await s.evaluate(() => Nala.tu.check()); await s.click('.formular footer [type=submit]'); };
  await start(); await s.waitForSelector('.formular', { state: 'detached' }); await s.waitForFunction(() => /nicht geklappt/.test(document.querySelector('#ansicht').textContent), null, { timeout: 9000 });
  N.kiZahl = 5; await start(); await H.gemeldet(s, /genug Checks/); await s.evaluate(() => Nala.ui.meldungZu()); await s.click('.formular [data-blatt-zu]');
  await s.context().setOffline(true); await start(); await H.gemeldet(s, /brauchst du Internet/); await s.context().setOffline(false);
  const M = H.neu(); M.ki = true; M.setzen('bewertungen', 'x', { status: 'laeuft', am: new Date(Date.now() - 36e5).toISOString(), fotos: [] }); const z = await H.geraet(br, web, M); await zumCheck(z); assert.match(await z.textContent('#ansicht'), /nicht geklappt/); assert.deepEqual(z.fehler, []);
});
