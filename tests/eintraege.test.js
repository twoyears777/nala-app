/* Jeder Eintragstyp und die Wege durch die App. node --test tests/eintraege.test.js */
const test = require('node:test'), H = require('./hilfe.js'), { assert, form, speichern, daten, gesichert, gemeldet, bild } = H;
let web, br; test.before(async () => { web = await H.webserver(); br = await H.browser(); }); test.after(() => br.close());
const TYPEN = [
  ['termin', 'termine', { titel: 'Kontrolle <b>x</b>' }, { titel: 'Kontrolle neu' }], ['impfung', 'impfungen', { name: 'Tollwut' }, { charge: 'A1' }], ['medikament', 'medikamente', { name: 'Tropfen' }, { dosis: '2 Tropfen' }],
  ['pflege', 'pflege', { titel: 'Ohren' }, { mittel: 'Tuch' }], ['gewicht', 'gewicht', { kg: '9,45' }, { kg: '9,5' }], ['tagebuch', 'tagebuch', { text: 'Schöner Tag' }, { text: 'Sehr schöner Tag' }],
  ['befund', 'befunde', { name: 'Huhn' }, { notiz: 'juckt' }], ['kontakt', 'kontakte', { name: 'Praxis Test', telefon: '030 555 123' }, { adresse: 'Weg 1' }], ['ausgabe', 'ausgaben', { betrag: '12,30' }, { titel: 'Napf' }], ['dokument', 'dokumente', { titel: 'Pass' }, { notiz: 'Schublade' }],
];
test('jeder Typ: anlegen, aendern, loeschen, rueckgaengig, alles auf dem Server', async () => {
  const s = await H.geraet(br, web);
  assert.match(await s.textContent('#ansicht'), /Heute steht nichts an/);
  for (const [typ, sam, neu, aend] of TYPEN) {
    await form(s, typ); for (const [f, w] of Object.entries(neu)) await s.fill(`#f-${typ}-${f}`, w);
    await speichern(s); let d = await daten(s, sam); assert.equal(d.length, 1, typ); const id = d[0].id;
    await form(s, typ, id); for (const [f, w] of Object.entries(aend)) await s.fill(`#f-${typ}-${f}`, w);
    await speichern(s); d = await daten(s, sam); assert.equal(d.length, 1); const k = Object.keys(aend)[0]; assert.equal(String(d[0][k]).replace('.', ','), aend[k]); const vorher = JSON.stringify(d[0]);
    await form(s, typ, id); await s.click('[data-loeschen]'); await gemeldet(s, /gelöscht/); assert.equal((await daten(s, sam)).length, 0, typ + ' geloescht');
    await gesichert(s); assert.equal(s.N.wert(sam, id), null);
    await s.click('.meldung button'); await s.waitForTimeout(80); assert.equal(JSON.stringify((await daten(s, sam))[0]), vorher, typ + ' zurueck');
    await gesichert(s); assert.equal(String(s.N.wert(sam, id)[k]).replace('.', ','), aend[k]);
  }
  assert.deepEqual(s.fehler, []);
});
test('Profil, Pruefungen, Verwerfen', async () => {
  const s = await H.geraet(br, web), senden = () => s.click('.formular [type=submit]');
  await form(s, 'profil'); await s.fill('#f-profil-geburtstag', '2020-03-01'); await s.fill('#f-profil-gewichtVon', '9'); await s.fill('#f-profil-gewichtBis', '8'); await senden();
  assert.match(await s.textContent('#f-profil-gewichtBis-f'), /Kleiner/); assert.match(await s.getAttribute('#f-profil-gewichtBis', 'aria-describedby'), /f-profil-gewichtBis-f/, 'K8'); await s.fill('#f-profil-gewichtBis', '10'); await speichern(s);
  await form(s, 'papiere'); await s.fill('#f-papiere-chip', '123'); await senden(); assert.match(await s.textContent('#f-papiere-chip-f'), /15 Ziffern/); await s.fill('#f-papiere-chip', '276000000000001'); await speichern(s);
  await form(s, 'futter'); await s.selectOption('#f-futter-faktor', '1.6'); await s.fill('#f-futter-kcal', '350'); await speichern(s);
  const p = await daten(s, 'profil'); assert.equal(p.chip, '276000000000001'); assert.equal(p.faktor, 1.6); assert.equal(p.geburtstag, '2020-03-01');
  await form(s, 'gewicht'); await senden(); assert.match(await s.textContent('#f-gewicht-kg-f'), /ausfüllen/); await s.fill('#f-gewicht-kg', 'zehn'); await senden(); assert.match(await s.textContent('#f-gewicht-kg-f'), /Zahl/);
  await s.fill('#f-gewicht-datum', '2099-01-01'); await s.fill('#f-gewicht-kg', '9'); await senden(); assert.match(await s.textContent('#f-gewicht-datum-f'), /Zukunft/); await s.keyboard.press('Escape');
  await gemeldet(s, /Nicht gespeichert/); await s.click('.meldung button'); await s.waitForSelector('.formular'); assert.equal(await s.inputValue('#f-gewicht-kg'), '9');
  // K9: halb getipptes Datum
  await s.click('#f-gewicht-datum'); await s.focus('#f-gewicht-datum'); await s.keyboard.press('Backspace'); await senden(); assert.match(await s.textContent('#f-gewicht-datum-f'), /nicht vollständig/, 'K9');
  await s.click('[data-blatt-zu]'); assert.deepEqual(s.fehler, []);
});
test('Vorlagen, Punkte am Hund, Abhaken, Koerperstellen, Gaben', async () => {
  const s = await H.geraet(br, web);
  await s.evaluate(() => Nala.tu.vorlagen()); await s.click('[data-los]'); await gemeldet(s, /übernommen/); assert.equal((await daten(s, 'pflege')).length, 6);
  await s.evaluate(async () => { const S = Nala.speicher, L = Nala.logik, { id, ...r } = S.daten().pflege.find((q) => q.titel === 'Fell bürsten'); await S.setzen('pflege', id, { ...r, ab: L.plusTage(L.heute(), -10) }); await S.setzen('pflege', 'augentest', { titel: 'Augen putzen', zone: 'augen', anzahl: 1, einheit: 'tage', ab: L.plusTage(L.heute(), -3) }); }); await s.waitForTimeout(80);
  const rosa = (z) => s.locator(`.punkt[data-zone=${z}].faellig`).count();
  assert.equal(await rosa('fell'), 1); await s.click('.punkt[data-zone=fell]'); await s.waitForSelector('.blatt'); await s.click('.blatt .abhaken'); await gemeldet(s, /erledigt/); assert.equal(await rosa('fell'), 0);
  await s.click('.meldung button'); await s.waitForTimeout(100); assert.equal(await rosa('fell'), 1); await s.click('.blatt [data-blatt-zu]'); await s.waitForTimeout(80);
  assert.equal(await rosa('ohren'), 1); await s.click('.punkt[data-zone=ohren]'); assert.match(await s.textContent('.blatt'), /Augen putzen/); await s.click('.blatt [data-blatt-zu]');
  for (const z of ['nacken', 'zaehne', 'brust', 'bauch', 'pfoten']) { await s.evaluate((x) => Nala.zoneOeffnen(x), z); await s.waitForSelector('.blatt'); await s.click('.blatt [data-blatt-zu]'); }
  await s.evaluate(() => Nala.speicher.setzen('medikamente', 'm1', { name: 'Tropfen', start: Nala.logik.heute(), zeiten: ['08:00'] })); await s.waitForTimeout(80);
  const an = () => s.locator('#ansicht [data-tu=gabe][aria-checked=true]').count();
  await s.click('#ansicht [data-tu=gabe]'); await s.waitForTimeout(80); assert.equal(await an(), 1); await s.waitForTimeout(750); await s.click('#ansicht [data-tu=gabe]'); await s.waitForTimeout(80); assert.equal(await an(), 0); assert.deepEqual(s.fehler, []);
});
test('Fotos: hochladen, anzeigen, aufraeumen, abgelaufene Adressen', async () => {
  const s = await H.geraet(br, web);
  await form(s, 'dokument', null, { titel: 'Foto' }); await s.setInputFiles('#f-dokument-dateiId', bild('a.png')); await s.waitForSelector('.anhang img'); await speichern(s);
  const d = (await daten(s, 'dokumente'))[0]; assert.match(d.dateiId, /^[0-9a-f]{32}$/); assert.equal(d.typ, 'image/jpeg');
  await form(s, 'tagebuch', null, { art: 'notiz' }); await s.setInputFiles('#f-tagebuch-fotos', [1, 2].map((i) => bild(i + '.png'))); await s.waitForFunction(() => document.querySelectorAll('.anhang img').length === 2); await speichern(s);
  const verworfen = s.N.dateien.size; await form(s, 'dokument'); await s.setInputFiles('#f-dokument-dateiId', bild('a.png')); await s.waitForSelector('.anhang img'); await s.click('[data-blatt-zu]'); await gemeldet(s, /Nicht gespeichert/);
  await s.evaluate(() => Nala.ui.meldungZu()); await s.waitForTimeout(400); assert.equal(s.N.dateien.size, verworfen); assert.equal(s.N.geloescht.length, 1);
  await s.evaluate(() => { location.hash = 'mehr-dokumente'; }); await s.waitForSelector('.galerie img');
  // Adressen laufen ab: der Server kennt nur noch neue, die App holt sie selbst
  s.N.urlFassung = 2; await s.reload(); await s.waitForFunction(() => { const i = document.querySelector('.galerie img'); return i && i.src.endsWith('token=2') && i.naturalWidth > 0; });
  assert.ok(s.N.protokoll.filter((a) => a.tu === 'datei-urls').length <= 6); assert.deepEqual(s.fehler, []);
});
test('Entwurf nach Neuladen; Suche; Kalenderdatei; Sicherung und Wiederherstellen', async () => {
  const s = await H.geraet(br, web);
  await form(s, 'tagebuch'); await s.fill('#f-tagebuch-text', 'halb fertig'); await s.waitForTimeout(400); await s.reload(); await s.waitForSelector('.formular'); assert.equal(await s.inputValue('#f-tagebuch-text'), 'halb fertig'); await speichern(s); await s.reload(); await s.waitForFunction(() => Nala.speicher.bereit()); await s.waitForTimeout(100);
  assert.equal(await s.locator('.formular').count(), 0); assert.equal((await daten(s, 'tagebuch'))[0].text, 'halb fertig');
  await form(s, 'papiere'); await s.fill('#f-papiere-chip', '276000000000001'); await speichern(s); await form(s, 'befund'); await s.fill('#f-befund-name', 'Huhn'); await speichern(s); await form(s, 'termin'); await s.fill('#f-termin-titel', 'Kontrolle'); await speichern(s);
  await s.click('#buehnenknoepfe [data-tu=suche]'); await s.fill('#suchfeld', 'huhn'); assert.equal(await s.locator('#treffer .zeile').count(), 1);
  await s.fill('#suchfeld', '27600'); assert.match(await s.textContent('#treffer'), /Chip, Ausweis/, 'K10'); await s.click('.blatt [data-blatt-zu]');
  const laden = async (fn) => { const [d] = await Promise.all([s.waitForEvent('download'), fn()]); return require('fs').readFileSync(await d.path(), 'utf8'); };
  await s.evaluate(() => Nala.tu.erinnern()); assert.match(await laden(() => s.click('[data-los]')), /BEGIN:VEVENT/);
  const sich = await laden(() => s.evaluate(() => Nala.tu.sichern())); await gesichert(s); const zahl = [...s.N.eintraege.values()].length;
  await s.evaluate(() => { location.hash = 'mehr-sicherung'; }); await s.waitForTimeout(80);
  const ein = (t) => s.setInputFiles('#einspieldatei', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(t) });
  await ein('{kaputt'); await gemeldet(s, /keine gültige/);
  const z = await H.geraet(br, web); await z.evaluate(() => { location.hash = 'mehr-sicherung'; }); await z.waitForTimeout(80); await z.setInputFiles('#einspieldatei', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(sich) }); await z.click('[data-ja]'); await gemeldet(z, /4 Einträge eingespielt/); await gesichert(z); assert.equal(z.N.eintraege.size, zahl);
  assert.deepEqual([...s.fehler, ...z.fehler], []);
});
