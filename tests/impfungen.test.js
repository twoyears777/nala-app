/* Impfstoffe erkennen und eintragen. node --test tests/impfungen.test.js */
const test = require('node:test'), H = require('./hilfe.js'), { assert, form, daten, gesichert, gemeldet } = H, L = require('../js/logik.js');
const kurz = (t) => { const e = L.impfstoff(t); return e && (e.kuerzel ? '*' : '') + [...e.gegen].sort().join(' '); };
test('Kuerzel und Namen erkennen', () => {
  const SHPPI = '*hepatitis parvo pi staupe';
  for (const [t, soll] of [
    ['Nobivac SHPPi', SHPPI], ['shppi', SHPPI], ['Nobivac® SHPPi', SHPPI], ['Eurican DAPPi', SHPPI], ['Virbagen canis SHAPPi', SHPPI], ['Versican Plus DHPPi', SHPPI], ['Nobivac SHP', '*hepatitis parvo staupe'], ['Nobivac DP Plus', '*parvo staupe'],
    ['Nobivac L4', '*lepto'], ['L4', '*lepto'], ['Nobivac L', '*lepto'], ['Nobivac LT', '*lepto tollwut'], ['Nobivac T', '*tollwut'], ['Nobivac Pi', '*pi'], ['Nobivac Parvo-C', '*parvo'], ['Nobivac BbPi', '*bb pi'], ['Nobivac KC', '*bb pi'], ['Nobivac Respira Bb', '*bb'],
    ['SHPPi + L4', '*hepatitis lepto parvo pi staupe'], ['SHPPi+LT', '*hepatitis lepto parvo pi staupe tollwut'], ['Versican Plus DHPPi/L4R', '*hepatitis lepto parvo pi staupe tollwut'], ['Eurican DAPPi-Lmulti', '*hepatitis lepto parvo pi staupe'], ['SHPPiL4', '*hepatitis lepto parvo pi staupe'],
    ['SHLP', '*hepatitis lepto parvo staupe'], ['SHLPPi', '*hepatitis lepto parvo pi staupe'], ['SHLPT', '*hepatitis lepto parvo staupe tollwut'], ['SHLPPi/T', '*hepatitis lepto parvo pi staupe tollwut'], ['LT', '*lepto tollwut'],
    ['Tollwut lt. Impfpass', 'tollwut'], ['SHPPi lt. Impfpass', SHPPI], ['Nobivac L4 Charge A 123', '*lepto'], ['SHPPi Lot A1, L4', '*hepatitis lepto parvo pi staupe'],
    ['Tolwut', 'tollwut'], ['Lebtospirose', 'lepto'], ['Borelliose', 'borreliose'], ['Hepatits', 'hepatitis'],
    ['Merilym 3', '*borreliose'], ['Virbagen canis B', '*borreliose'], ['Letifend', '*leishmaniose'], ['Rabisin', '*tollwut'],
    ['Staupe, Hepatitis, Parvovirose', 'hepatitis parvo staupe'], ['H.c.c.', 'hepatitis'], ['Tollwut', 'tollwut'], ['Zwingerhusten', 'husten'], ['Zwingerhusten (Parainfluenza)', 'pi'],
    ['', null], [null, null], ['T', null], ['Dr. Muster', null], ['Spritze', null], ['Test', null], ['hat', null], ['alt', null], ['Impfung', null], ['Praxis am Park', null], ['constructor', null], ['A837D01', null],
  ]) assert.equal(kurz(t), soll, String(t));
  const t = L.impfstoff('Nobivac SHPPi + Nobivac L4').teile;
  assert.deepEqual(t.map((x) => [x.name, x.monate, x.mittel]), [['Staupe, Hepatitis, Parvovirose', 36, 'Nobivac SHPPi'], ['Zwingerhusten (Parainfluenza)', 12, 'Nobivac SHPPi'], ['Leptospirose', 12, 'Nobivac L4']]);
});
test('was zaehlt: neuere Impfungen loesen aeltere ab, auch unter anderem Namen', () => {
  const g = (...l) => L.aktuelleImpfungen(l.map(([name, datum], i) => ({ id: i, name, datum }))).map((x) => x.id);
  assert.deepEqual(g(['Leptospirose', '2025-01-10'], ['Nobivac L4', '2026-01-22']), [1]);
  assert.deepEqual(g(['Nobivac SHPPi', '2025-01-10'], ['Nobivac Pi', '2026-01-22']), [0, 1], 'Staupe laeuft weiter');
  assert.deepEqual(g(['Nobivac SHPPi', '2025-01-10'], ['Staupe, Hepatitis, Parvovirose', '2026-01-22'], ['Nobivac Pi', '2026-01-22']), [1, 2]);
  assert.deepEqual(g(['Zwingerhusten', '2025-01-10'], ['Nobivac Pi', '2026-01-22']), [1]); assert.deepEqual(g(['Nobivac Pi', '2025-01-10'], ['Zwingerhusten', '2026-01-22']), [0, 1]);
  assert.deepEqual(g(['Spezial', '2025-01-01'], ['spezial ', '2026-01-01'], ['Anderes', '2024-01-01']), [1, 2]); assert.deepEqual(g(['Tollwut', '2026-01-01'], ['Tollwut', '2026-01-01']), [0], 'gleicher Tag');
  // Kombi-Impfung: Wer einen Teil in den Handelsnamen umbenennt, verliert die anderen Termine nicht
  const b = { datum: '2026-12-01', erstellt: 5 }, drei = [{ id: 'a', name: 'Staupe, Hepatitis, Parvovirose', naechste: '2029-12-01', ...b }, { id: 'b', name: 'Leptospirose', naechste: '2027-12-01', ...b }, { id: 'c', name: 'Zwingerhusten (Parainfluenza)', naechste: '2027-12-01', ...b }];
  const um = (...ids) => drei.map((x) => (ids.includes(x.id) ? { ...x, name: 'Nobivac SHPPi + L4' } : x)), ids = (l) => L.aktuelleImpfungen(l).map((x) => x.id);
  assert.deepEqual(ids(um('a')), ['a', 'b', 'c']); assert.deepEqual(ids(um('b')), ['a', 'b', 'c']); assert.deepEqual(ids(um('a', 'b', 'c')), ['a', 'b'], 'beide Termine bleiben');
  assert.deepEqual(ids([...um('a'), { id: 'd', name: 'Nobivac L4', datum: '2027-12-01', erstellt: 9 }]), ['a', 'c', 'd'], 'spaetere Impfung loest ab');
  assert.deepEqual(ids([drei[1], { ...drei[1], id: 'neu', erstellt: 6, naechste: '2028-01-01' }]), ['neu'], 'noch einmal eingetragen: der spaetere Eintrag gilt');
});
let web, br; test.before(async () => { web = await H.webserver(); br = await H.browser(); }); test.after(async () => { await br.close(); web.close(); });
const F = '#f-impfung-', senden = async (s) => { await s.click('.formular [type=submit]'); await s.waitForFunction(() => !document.querySelector('.formular') || document.querySelector('.formular .feldfehler:not([hidden])')); }, sicht = (s, n) => s.isVisible(F + n);
const tag = (n) => L.plusTage(L.heute(), n);
test('Kombi-Impfstoff eintippen: getrennte Eintraege mit eigenen Terminen', async () => {
  const s = await H.geraet(br, web), d = tag(-30);
  await form(s, 'impfung'); assert.ok(await sicht(s, 'naechste')); assert.ok(!(await s.isVisible('.info')));
  await s.fill(F + 'name', 'Nobivac SHPPi + L4');
  assert.match(await s.textContent('.info'), /Staupe, Hepatitis, Parvovirose.*alle 3 Jahre.*Parainfluenza.*jedes Jahr.*Leptospirose.*jedes Jahr.*getrennte Einträge/s);
  assert.ok(!(await sicht(s, 'naechste')) && !(await sicht(s, 'mittel')));
  await s.fill(F + 'datum', d); assert.equal(await s.inputValue(F + 'naechste_grund'), L.plusMonate(d, 36)); assert.equal(await s.inputValue(F + 'naechste_lepto'), L.plusMonate(d, 12));
  await s.fill(F + 'naechste_lepto', tag(200)); await s.fill(F + 'datum', tag(-29)); // selbst geaendert bleibt, der Rest rechnet mit
  assert.equal(await s.inputValue(F + 'naechste_lepto'), tag(200)); assert.equal(await s.inputValue(F + 'naechste_husten'), L.plusMonate(tag(-29), 12));
  await s.fill(F + 'charge', 'A837D01'); await senden(s); await gemeldet(s, /3 Impfungen gespeichert/); await gesichert(s);
  const l = (await daten(s, 'impfungen')).sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(l.map((x) => [x.name, x.mittel, x.naechste, x.datum, x.charge]), [['Leptospirose', 'L4', tag(200), tag(-29), 'A837D01'], ['Staupe, Hepatitis, Parvovirose', 'Nobivac SHPPi', L.plusMonate(tag(-29), 36), tag(-29), 'A837D01'], ['Zwingerhusten (Parainfluenza)', 'Nobivac SHPPi', L.plusMonate(tag(-29), 12), tag(-29), 'A837D01']]);
  assert.ok(l.every((x) => !Object.keys(x).some((k) => /_|erkannt/.test(k)))); for (const x of l) assert.equal(s.N.wert('impfungen', x.id).name, x.name);
  // Auffrischung ein Jahr spaeter unter anderem Namen, dann ein Eintrag bearbeiten: keine neuen Eintraege
  await form(s, 'impfung', l[0].id); assert.ok(await sicht(s, 'naechste') && await sicht(s, 'mittel')); await s.fill(F + 'notiz', 'gut vertragen'); await senden(s); await gemeldet(s, /Impfung gespeichert\./);
  assert.equal((await daten(s, 'impfungen')).length, 3); assert.deepEqual(s.fehler, []);
});
test('einzelne Impfung, Vorschlag antippen, Tollwut ohne Vorschlag, Unbekanntes wie bisher', async () => {
  const s = await H.geraet(br, web), eine = async () => (await daten(s, 'impfungen')).at(-1), finde = async (n) => (await daten(s, 'impfungen')).find((x) => x.name === n);
  await form(s, 'impfung'); await s.click('[data-vorschlag=name][data-wert=Leptospirose]'); assert.equal(await s.inputValue(F + 'naechste_lepto'), L.plusMonate(L.heute(), 12), 'Vorschlag zaehlt wie getippt');
  assert.match(await s.textContent('[data-feld=naechste_lepto] label'), /^Nächste fällig/); await senden(s); await gemeldet(s, /Impfung gespeichert\.$/); assert.equal((await eine()).name, 'Leptospirose');
  await form(s, 'impfung'); await s.fill(F + 'name', 'Nobivac T'); assert.equal(await s.inputValue(F + 'naechste_tollwut'), ''); await s.click('[data-schnell=naechste_tollwut][data-nr="1"]'); await senden(s); await gemeldet(s, /Impfung gespeichert/);
  const t = await finde('Tollwut'); assert.equal(t.mittel, 'Nobivac T'); assert.equal(t.naechste, L.plusMonate(L.heute(), 36));
  await form(s, 'impfung'); await s.fill(F + 'naechste', tag(90)); await s.fill(F + 'name', 'Spezial'); assert.equal(await s.inputValue(F + 'naechste'), tag(90)); await senden(s); await gemeldet(s, /Impfung gespeichert/); assert.equal((await finde('Spezial')).naechste, tag(90));
  await form(s, 'impfung'); await s.fill(F + 'name', 'Nobivac L4'); await s.fill(F + 'naechste_lepto', tag(-1)); await senden(s); assert.match(await s.textContent(F + 'naechste_lepto-f'), /nach dem Impfdatum/);
  await s.fill(F + 'naechste_lepto', ''); await s.fill(F + 'datum', tag(-1)); assert.equal(await s.inputValue(F + 'naechste_lepto'), '', 'geleert bleibt leer'); await senden(s); await gemeldet(s, /erinnert die App nicht daran/);
  // faellige Impfung abhaken: neuer Eintrag ist schon ausgefuellt
  const id = (await finde('Leptospirose')).id; await s.evaluate((i) => Nala.tu.erledigen({ dataset: { quelle: 'impfungen', id: i } }), id); await s.waitForSelector('.formular');
  assert.equal(await s.inputValue(F + 'name'), 'Leptospirose'); assert.equal(await s.inputValue(F + 'naechste_lepto'), L.plusMonate(L.heute(), 12)); assert.deepEqual(s.fehler, []);
});
test('Entwurf eines Kombi-Impfstoffs ueberlebt das Schliessen', async () => {
  const s = await H.geraet(br, web);
  await form(s, 'impfung'); await s.fill(F + 'name', 'SHPPi'); await s.fill(F + 'naechste_husten', tag(100)); await s.click('[data-blatt-zu]'); await gemeldet(s, /Nicht gespeichert/); await s.click('.meldung button'); await s.waitForSelector('.formular');
  assert.equal(await s.inputValue(F + 'naechste_husten'), tag(100)); assert.ok(await s.isVisible('.info')); await senden(s); await gemeldet(s, /2 Impfungen gespeichert/); assert.equal((await daten(s, 'impfungen')).length, 2);
});
test('Teil einer Kombi-Impfung umbenennen: Termine bleiben, naechstes Datum steht vorn, auch schmal', async () => {
  const s = await H.geraet(br, web, undefined, { b: 320, h: 640 }), d = tag(-30);
  await form(s, 'impfung', null, { name: 'Nobivac SHPPi + L4', datum: d }); await senden(s); await gemeldet(s, /3 Impfungen gespeichert/);
  const staupe = (await daten(s, 'impfungen')).find((x) => /Staupe/.test(x.name)); await form(s, 'impfung', staupe.id); await s.fill(F + 'name', 'Nobivac SHPPi + L4'); await senden(s);
  assert.deepEqual((await s.evaluate(() => Nala.logik.faelligkeiten(Nala.speicher.daten(), Nala.logik.heute()).filter((x) => x.quelle === 'impfungen').map((x) => x.datum))).sort(), [L.plusMonate(d, 12), L.plusMonate(d, 12), L.plusMonate(d, 36)]);
  await s.evaluate(() => { location.hash = '#gesundheit-impfungen'; }); await s.waitForSelector('.liste .ztext small');
  assert.ok((await s.$$eval('.liste .ztext small', (l) => l.map((x) => x.textContent))).every((x) => x.startsWith('nächste am ')));
  const luecken = await s.$$eval('#tabs a', (l) => { const b = l.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }); return b.slice(1).map((x, i) => x.left - b[i].right); });
  assert.ok(luecken.every((x) => x > 2), `Leiste ueberlappt: ${luecken}`); assert.deepEqual(s.fehler, []);
});
test('Nicht Erkanntes geht nicht verloren und wird genannt', async () => {
  const s = await H.geraet(br, web);
  await form(s, 'impfung'); await s.fill(F + 'name', 'SHPPi + Tetanus'); await s.press(F + 'name', 'Tab'); await s.waitForFunction(() => /„Tetanus“ kennt die App nicht/.test(document.querySelector('.formular .info')?.textContent)); await senden(s); await gemeldet(s, /2 Impfungen gespeichert/);
  assert.ok((await daten(s, 'impfungen')).every((x) => x.mittel === 'SHPPi + Tetanus'));
  assert.equal(L.impfstoff('Nobivac + L4').rest, ''); assert.equal(L.impfstoff('Nobivac SHPPi + L4').rest, ''); assert.deepEqual(s.fehler, []);
});
test('Entwurf nach dem Neustart: der Vorschlag rechnet weiter mit, und gespeichert wird nur einmal', async () => {
  const s = await H.geraet(br, web), d = tag(-200);
  await form(s, 'impfung'); await s.fill(F + 'name', 'Nobivac L4'); await s.press(F + 'name', 'Tab'); assert.equal(await s.inputValue(F + 'naechste_lepto'), L.plusMonate(tag(0), 12)); await s.waitForTimeout(500);
  const e = await s.evaluate(() => { Nala.ui.entwurfMerken(); return localStorage.getItem('nala.entwurf'); });
  await s.reload(); await s.waitForSelector('.formular'); await s.fill(F + 'datum', d); await s.press(F + 'datum', 'Tab'); assert.equal(await s.inputValue(F + 'naechste_lepto'), L.plusMonate(d, 12)); await senden(s); await gesichert(s); assert.equal((await daten(s, 'impfungen')).length, 1);
  await s.evaluate((x) => localStorage.setItem('nala.entwurf', x), e); await s.reload(); await s.waitForFunction(() => window.Nala?.speicher?.bereit() && localStorage.getItem('nala.entwurf') === null || /"null"|^null$/.test(localStorage.getItem('nala.entwurf') || ''), null, { timeout: 5000 }); assert.equal(await s.locator('.formular').count(), 0); assert.deepEqual(s.fehler, []);
});
