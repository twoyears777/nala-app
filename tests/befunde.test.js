/* Je Befund der unabhaengigen Pruefung ein Test, der vorher fehlgeschlagen waere. node --test tests/befunde.test.js
   S2/S3 stehen in abgleich.test.js, S5, M5, K3, K13 zusaetzlich in logik.test.js */
const test = require('node:test'), H = require('./hilfe.js'), { assert, daten, gesichert, gemeldet, form, speichern, bild } = H;
let web, br;
test.before(async () => { web = await H.webserver(); br = await H.browser(); });
test.after(() => br.close());
const heute = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d); };
const setzen = (s, a, b, c) => s.evaluate(([x, y, z]) => Nala.speicher.setzen(x, y, z), [a, b, c]);
const ort = async (s, o) => { await s.evaluate((x) => { location.hash = x; }, o); await s.waitForTimeout(80); };
const einspielen = (s, d) => s.evaluate((x) => { const r = Nala.logik.sicherungLesen(JSON.stringify({ app: 'nala', version: 1, daten: x })); return Nala.speicher.einspielen(r.eintraege); }, d);

test('S1 Sicherung ohne erfundenes Profil; Einspielen mischt Profil, Gaben und Verlauf', async () => {
  const leer = await H.geraet(br, web);
  assert.deepEqual(await leer.evaluate(() => Nala.logik.sicherung(Nala.speicher.fuerSicherung()).daten.profil), {});
  const N = H.neu(); N.setzen('profil', 'nala', { name: 'Nala', chip: '276000000000001' }); N.setzen('tage', heute(), { gaben: { m_0800: 'da' } }); N.setzen('pflege', 'p', { titel: 'F', anzahl: 1, einheit: 'tage', ab: '2026-01-01', verlauf: ['2026-02-02'] });
  const s = await H.geraet(br, web, N);
  await einspielen(s, { profil: { nala: { name: 'Nala', rasse: 'Sheltie' } }, tage: { [heute()]: { gaben: { m_0800: false, m_1800: 'neu' } } }, pflege: { p: { titel: 'F', anzahl: 2, einheit: 'tage', ab: '2026-01-01', verlauf: ['2026-01-05'] } } });
  await gesichert(s);
  assert.deepEqual(N.wert('profil', 'nala'), { name: 'Nala', rasse: 'Sheltie', chip: '276000000000001' });
  assert.deepEqual(N.wert('tage', heute()).gaben, { m_0800: 'da', m_1800: 'neu' });
  assert.deepEqual(N.wert('pflege', 'p').verlauf, ['2026-01-05', '2026-02-02']); assert.equal(N.wert('pflege', 'p').anzahl, 2);
});

test('S4 Pflegeverlauf: weder leeren noch ein neues Datum loescht Tage', async () => {
  const N = H.neu(); N.setzen('pflege', 'p', { titel: 'F', anzahl: 1, einheit: 'tage', ab: '2026-01-01', verlauf: ['2026-01-02', '2026-01-04'] });
  const s = await H.geraet(br, web, N);
  await form(s, 'pflege', 'p'); await s.fill('#f-pflege-letzte', ''); await s.fill('#f-pflege-mittel', 'Kamm'); await speichern(s);
  assert.deepEqual((await daten(s, 'pflege'))[0].verlauf, ['2026-01-02', '2026-01-04']);
  await form(s, 'pflege', 'p'); await s.fill('#f-pflege-letzte', '2026-01-08'); await speichern(s);
  assert.deepEqual((await daten(s, 'pflege'))[0].verlauf, ['2026-01-02', '2026-01-04', '2026-01-08']);
});

test('S5 Medikament aendern: gegebene Dosen bleiben gegeben, vergangene Tage auch', async () => {
  const N = H.neu(), g = heute(-1); N.setzen('medikamente', 'm', { name: 'Herz', start: heute(-5), alleTage: 1, zeiten: ['00:00'] });
  N.setzen('tage', g, { gaben: { m_0000: 'x' } }); N.setzen('tage', heute(), { gaben: { m_0000: 'x' } });
  const s = await H.geraet(br, web, N), an = () => s.evaluate(([a, b]) => { const d = Nala.speicher.daten(); return [a, b].map((t) => Nala.logik.gaben(d.medikamente, d.tage[t], t).map((x) => [x.zeit, !!x.gegeben])); }, [heute(), g]);
  await form(s, 'medikament', 'm'); await s.fill('#f-medikament-zeiten-0', '00:30'); await speichern(s);
  assert.deepEqual(await an(), [[['00:30', true]], [['00:00', true]]]);
  await form(s, 'medikament', 'm'); await s.fill('#f-medikament-alleTage', '3'); await s.fill('#f-medikament-start', heute(1)); await speichern(s);
  assert.deepEqual(await an(), [[['00:00', true]], [['00:00', true]]], 'heute kein Plan mehr, die Gabe bleibt sichtbar');
  await form(s, 'medikament', 'm'); await s.click('label:has(#f-medikament-pausiert)'); await speichern(s);
  assert.deepEqual((await an()).map((x) => x[0][1]), [true, true]);
});

test('M1 Bearbeiten mischt nur geaenderte Felder ein; Geloeschtes wird nicht still wiederbelebt', async () => {
  const N = H.neu(); N.setzen('termine', 't', { titel: 'Alt', datum: '2026-05-01' }); N.setzen('termine', 'u', { titel: 'Weg', datum: '2026-05-01' });
  const s = await H.geraet(br, web, N);
  await form(s, 'termin', 't'); await s.fill('#f-termin-notiz', 'von mir'); N.setzen('termine', 't', { titel: 'Anderswo', datum: '2026-05-01' }); await H.abgleich(s); await speichern(s); await gesichert(s);
  assert.deepEqual([N.wert('termine', 't').titel, N.wert('termine', 't').notiz], ['Anderswo', 'von mir']);
  await form(s, 'termin', 'u'); await s.fill('#f-termin-notiz', 'x'); N.setzen('termine', 'u', null); await H.abgleich(s); await s.click('.formular [type=submit]'); await gemeldet(s, /anderen Gerät gelöscht/); assert.equal(await s.locator('.formular').count(), 1);
  await s.click('.meldung button'); await s.waitForSelector('.formular', { state: 'detached' }); await gesichert(s); assert.equal(N.wert('termine', 'u').notiz, 'x', 'auf Wunsch als neu');
  // offline geaendert, inzwischen woanders geloescht: melden statt wiederbeleben
  N.stoerung = () => 'netz'; await setzen(s, 'termine', 't', { titel: 'Offline', datum: '2026-05-01' }); N.setzen('termine', 't', null); N.stoerung = null; await H.abgleich(s); await gesichert(s);
  assert.equal(N.wert('termine', 't'), null); assert.equal(await s.evaluate(() => Nala.speicher.abgelehnt()[0].grund), 'geloescht');
});

test('M2 Gaben zweier Geraete ueberschreiben sich nicht', async () => {
  const N = H.neu(), a = await H.geraet(br, web, N), b = await H.geraet(br, web, N);
  await a.evaluate((t) => Nala.speicher.gabe(t, 'm_0800', 'A'), heute()); await b.evaluate((t) => Nala.speicher.gabe(t, 'm_1800', 'B'), heute()); await gesichert(a); await gesichert(b);
  assert.deepEqual(N.wert('tage', heute()).gaben, { m_0800: 'A', m_1800: 'B' }); assert.ok(N.protokoll.filter((x) => x.tu === 'schreiben').every((x) => x.aenderungen.every((y) => y.mischen === true)));
});

test('M3 und M4 Folgetermin nur einmal; Kosten sichtbar, vorbelegt, 0 wie leer, Rueckfrage', async () => {
  const s = await H.geraet(br, web), blatt = () => s.evaluate(() => Nala.tu.terminAuf({ dataset: { id: 't' } })), kosten = async () => (await daten(s, 'ausgaben')).map((a) => a.betrag);
  await setzen(s, 'termine', 't', { titel: 'Kontrolle', datum: heute(-1), art: 'tierarzt' });
  await form(s, 'terminFertig', 't'); await s.fill('#f-terminFertig-kosten', '1.250'); await s.fill('#f-terminFertig-folge', heute(30)); await speichern(s);
  assert.deepEqual(await kosten(), [1250], 'M5'); let t = await daten(s, 'termine'); assert.equal(t.length, 2); const folge = t.find((x) => x.id !== 't'); assert.equal(t.find((x) => x.id === 't').folgeId, folge.id);
  await setzen(s, 'termine', folge.id, { titel: 'Von Hand verschoben', datum: heute(40) });
  await blatt(); assert.match(await s.textContent('.blatt'), /1\.250,00/); await s.click('[data-tu=wiederOffen]'); await s.waitForSelector('.blatt.klein'); assert.match(await s.textContent('.blatt.klein'), /1\.250,00/); await s.click('[data-antwort="1"]'); await s.waitForTimeout(100); assert.deepEqual(await kosten(), [1250]);
  await s.evaluate(() => Nala.ui.alleZu()); await s.waitForTimeout(100);
  await form(s, 'terminFertig', 't'); assert.equal(await s.inputValue('#f-terminFertig-kosten'), '1250,00'); assert.equal(await s.locator('#f-terminFertig-folge').count(), 0); assert.match(await s.textContent('.formular'), /Von Hand verschoben/); await s.fill('#f-terminFertig-kosten', '0'); await speichern(s);
  assert.deepEqual(await kosten(), []); assert.equal((await daten(s, 'termine')).length, 2); assert.equal((await daten(s, 'termine')).find((x) => x.id === folge.id).titel, 'Von Hand verschoben');
  await form(s, 'termin', 't'); await s.fill('#f-termin-kosten', '80,555'); await speichern(s); assert.deepEqual(await kosten(), [80.56]);
  await form(s, 'termin', 't'); await s.click('[data-loeschen]'); await s.waitForSelector('.blatt.klein'); await s.click('[data-antwort="0"]'); await gemeldet(s, /gelöscht/); assert.deepEqual(await kosten(), []); await s.click('.meldung button'); await s.waitForTimeout(100); assert.deepEqual(await kosten(), [80.56]); assert.deepEqual(s.fehler, []);
});

test('M6 nichts wird still abgeschnitten', async () => {
  const s = await H.geraet(br, web);
  await form(s, 'tagebuch'); await s.fill('#f-tagebuch-text', 'a'.repeat(4001)); assert.match(await s.textContent('#f-tagebuch-text-f'), /Höchstens 4\.000/); await s.click('.formular [type=submit]'); assert.equal(await s.locator('.formular').count(), 1); await s.fill('#f-tagebuch-text', 'a'.repeat(4000)); await speichern(s); assert.equal((await daten(s, 'tagebuch'))[0].text.length, 4000);
  await form(s, 'tagebuch'); await s.setInputFiles('#f-tagebuch-fotos', Array.from({ length: 22 }, (_, i) => bild(i + '.png'))); await gemeldet(s, /Höchstens 20 Fotos/); await s.waitForFunction(() => document.querySelectorAll('.anhang').length === 20); await speichern(s);
  const v = Array.from({ length: 300 }, (_, i) => heute(-i)).reverse(); await setzen(s, 'pflege', 'p', { titel: 'F', anzahl: 1, einheit: 'tage', ab: '2020-01-01', verlauf: v }); assert.equal((await daten(s, 'pflege'))[0].verlauf.length, 300);
});

test('M7 grosse Sicherung in Paketen bis 200 mit Fortschritt', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); N.stoerung = ({ tu }) => (tu === 'schreiben' && N.eintraege.size >= 400 ? 'netz' : undefined);
  await ort(s, 'mehr-sicherung'); const g = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => ['g' + i, { datum: '2026-01-01', kg: 1 + i / 100 }]));
  await s.setInputFiles('#einspieldatei', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'nala', version: 1, daten: { gewicht: g } })) }); await s.click('[data-ja]');
  await s.waitForFunction(() => /400 von 1000/.test(document.querySelector('.blatt')?.textContent || ''), null, { timeout: 8000 }); await s.waitForFunction(() => Nala.speicher.zustand().art === 'offline'); N.stoerung = null; await s.evaluate(() => Nala.speicher.abgleichen()); await gemeldet(s, /1000 Einträge eingespielt/); await gesichert(s);
  assert.equal(N.eintraege.size, 1000); assert.ok(N.protokoll.filter((x) => x.tu === 'schreiben').every((x) => x.aenderungen.length <= 200));
});

test('M8 haengendes Hochladen laesst sich abbrechen und blockiert das Schliessen nicht', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); N.stoerung = ({ tu }) => (tu === 'PUT' ? 'haengt' : undefined);
  await form(s, 'dokument'); await s.setInputFiles('#f-dokument-dateiId', bild('a.png')); await s.waitForSelector('.ladezeile'); await s.waitForTimeout(150); await s.click('.ladezeile button'); await s.waitForSelector('.ladezeile', { state: 'detached' }); assert.ok(await s.isEnabled('.formular [type=submit]'));
  await s.setInputFiles('#f-dokument-dateiId', bild('a.png')); await s.waitForSelector('.ladezeile'); await s.waitForTimeout(150); await s.click('[data-blatt-zu]'); await s.waitForSelector('.formular', { state: 'detached' });
  await s.evaluate(() => { Nala.speicher.STILLSTAND = 400; }); await form(s, 'dokument'); await s.setInputFiles('#f-dokument-dateiId', bild('a.png')); await gemeldet(s, /antwortet nicht/); await s.waitForTimeout(300); assert.equal(N.dateien.size, 0, 'Reste sind aufgeraeumt'); assert.deepEqual(s.fehler, []);
});

test('M9 einzelnen Pflegetag im Tagebuch entfernen und zurueckholen', async () => {
  const s = await H.geraet(br, web); await setzen(s, 'pflege', 'p', { titel: 'Fell', anzahl: 1, einheit: 'tage', ab: '2026-01-01', verlauf: ['2026-01-02', '2026-01-04'] });
  const v = async () => (await daten(s, 'pflege'))[0].verlauf; await ort(s, 'tagebuch'); await s.click('[data-tu=pflegeTag][data-am="2026-01-02"]'); await s.click('[data-weg]'); await gemeldet(s, /Tag entfernt/); assert.deepEqual(await v(), ['2026-01-04']); await s.click('.meldung button'); await s.waitForTimeout(80); assert.deepEqual(await v(), ['2026-01-02', '2026-01-04']);
});

test('M10 und M11 Fehler beim Speichern: Vorlagen nicht doppelt, Rueckgaengig bleibt moeglich', async () => {
  const s = await H.geraet(br, web), kaputt = (n) => s.evaluate((k) => { const p = IDBObjectStore.prototype; p.echt = p.echt || p.add; let i = 0; p.add = function (...a) { if (++i > k) throw new DOMException('x', 'QuotaExceededError'); return this.echt(...a); }; }, n), heil = () => s.evaluate(() => { IDBObjectStore.prototype.add = IDBObjectStore.prototype.echt; });
  await s.evaluate(() => Nala.tu.vorlagen()); await kaputt(2); await s.click('[data-los]'); await gemeldet(s, /voll/); assert.equal((await daten(s, 'pflege')).length, 0, 'ganz oder gar nicht'); await heil(); await s.click('[data-los]'); await gemeldet(s, /übernommen/); assert.equal((await daten(s, 'pflege')).length, 6);
  await setzen(s, 'befunde', 'b', { art: 'allergie', name: 'Huhn' }); await form(s, 'befund', 'b'); await s.click('[data-loeschen]'); await gemeldet(s, /gelöscht/); await kaputt(0); await s.click('.meldung button'); await gemeldet(s, /Noch einmal/); await heil(); await s.click('.meldung button'); await s.waitForTimeout(100); assert.equal((await daten(s, 'befunde')).length, 1);
});

test('M12 und K11 Ausgaben ueber den Jahreswechsel', async () => {
  const s = await H.geraet(br, web), j = +heute().slice(0, 4), text = () => s.textContent('[data-k=m-ausgaben]'); await setzen(s, 'ausgaben', 'a', { datum: `${j - 1}-05-05`, betrag: 40, kategorie: 'futter' }); await ort(s, 'mehr');
  assert.match(await text(), new RegExp(`${j} noch nichts, 40,00.*in ${j - 1}`)); await ort(s, 'mehr-ausgaben'); await form(s, 'ausgabe'); await s.fill('#f-ausgabe-betrag', '7'); await s.fill('#f-ausgabe-datum', `${j - 1}-06-06`); await speichern(s); assert.equal(await s.textContent('[data-tu=jahr][aria-pressed=true]'), String(j - 1));
});

test('K1 und K2 Mitternacht in der Monatsansicht, Geburtstag', async () => {
  const s = await H.geraet(br, web); await s.clock.install({ time: new Date('2027-01-31T23:58:00+01:00') }); await s.reload(); await s.waitForFunction(() => Nala.speicher.bereit());
  await setzen(s, 'profil', 'nala', { name: 'Nala', geburtstag: '2020-02-01' }); await ort(s, 'termine'); await s.click('[data-art=monat]'); assert.equal(await s.getAttribute('.tage .heute', 'aria-pressed'), 'true');
  await s.clock.fastForward('05:00'); await s.waitForTimeout(80); assert.match(await s.textContent('.monatskopf h2'), /Februar 2027/); assert.equal(await s.getAttribute('.tage .heute', 'data-tag'), '2027-02-01'); assert.equal(await s.getAttribute('.tage .heute', 'aria-pressed'), 'true');
  await ort(s, 'nala'); assert.match(await s.textContent('#hundlage'), /Heute hat Nala Geburtstag/);
});

test('K4, K6, K7, K12: Entwurf zu Geloeschtem, Zurueck, Fokus, leeres Blatt', async () => {
  const s = await H.geraet(br, web); await setzen(s, 'termine', 't', { titel: 'Kontrolle', datum: heute(3) });
  await s.evaluate(() => localStorage.setItem('nala.entwurf', JSON.stringify({ typ: 'termin', id: 'gibtsnicht', werte: { titel: 'x' }, am: Date.now() }))); await s.reload(); await gemeldet(s, /nicht mehr gibt/); assert.equal(await s.evaluate(() => localStorage.getItem('nala.entwurf')), null, 'K4');
  await s.evaluate(() => { location.hash = 'termine'; }); await s.waitForSelector('[data-tu=terminAuf]'); await s.focus('[data-tu=terminAuf]'); await s.keyboard.press('Enter'); await s.waitForSelector('.blatt'); await s.click('.blatt [data-tu=aendern]'); await s.waitForSelector('.formular');
  await s.goBack(); await s.waitForSelector('.formular', { state: 'detached' }); assert.equal(await s.locator('.blatt').count(), 1, 'K6: erst das oberste'); await s.goBack(); await s.waitForSelector('.blatt', { state: 'detached' }); assert.equal(new URL(s.url()).hash, '#termine'); await s.waitForTimeout(80); assert.equal(await s.evaluate(() => document.activeElement.dataset.tu), 'terminAuf', 'K7');
  await s.click('[data-tu=terminAuf]'); await s.click('.blatt [data-tu=aendern]'); await s.click('[data-loeschen]'); await gemeldet(s, /gelöscht/); assert.equal(await s.locator('.blatt').count(), 0, 'K12'); await s.waitForTimeout(150); assert.equal(await s.evaluate(() => document.activeElement.id), 'ansicht', 'K7 nach Loeschen');
  await s.goBack(); await s.waitForTimeout(80); assert.equal(await s.locator('.blatt').count(), 0); assert.deepEqual(s.fehler, []);
});
