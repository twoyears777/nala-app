// node --test tests/logik.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../js/logik.js');

test('Datum: Gueltigkeit, Monatsenden, Schaltjahr', () => {
  assert.ok(L.datumGueltig('2028-02-29')); assert.ok(!L.datumGueltig('2027-02-29')); assert.ok(!L.datumGueltig('2027-13-01')); assert.ok(!L.datumGueltig('')); assert.ok(!L.datumGueltig(null));
  assert.equal(L.plusMonate('2027-01-31', 1), '2027-02-28'); assert.equal(L.plusMonate('2028-01-31', 1), '2028-02-29');
  assert.equal(L.plusMonate('2026-12-31', 2), '2027-02-28'); assert.equal(L.plusMonate('2027-01-15', -1), '2026-12-15'); assert.equal(L.plusMonate('2028-02-29', 12), '2029-02-28');
  assert.equal(L.plusTage('2026-12-31', 1), '2027-01-01'); assert.equal(L.wochentag('2026-12-26'), 5);
});
test('Sommerzeit verschiebt keine Tage', () => {
  assert.equal(L.tageBis('2027-03-27', '2027-03-29'), 2); assert.equal(L.tageBis('2027-10-30', '2027-11-01'), 2); assert.equal(L.plusTage('2027-03-28', 1), '2027-03-29');
  assert.equal(L.heute(new Date(2027, 2, 28, 0, 5)), '2027-03-28'); assert.equal(L.heute(new Date(2027, 2, 28, 23, 55)), '2027-03-28');
});
test('Alter und Geburtstag', () => {
  assert.equal(L.alterText('2020-05-10', '2026-05-09'), '5 Jahre, 11 Monate'); assert.equal(L.alterText('2020-05-10', '2026-05-10'), '6 Jahre'); assert.equal(L.alterText('2025-05-10', '2026-06-10'), '1 Jahr, 1 Monat');
  assert.equal(L.alterText('2026-12-01', '2026-12-26'), '3 Wochen'); assert.equal(L.alterText('2027-01-01', '2026-12-26'), ''); assert.equal(L.alterText('2020-01-01', '2026-12-26', true), 'etwa 6 Jahre');
  assert.equal(L.alter('2027-01-31', '2027-02-28').gesamtMonate, 1);
  assert.deepEqual(L.geburtstag('2020-12-26', '2026-12-26'), { datum: '2026-12-26', wird: 6, tage: 0 }); assert.equal(L.geburtstag('2020-12-25', '2026-12-26').datum, '2027-12-25');
  assert.equal(L.geburtstag('2024-02-29', '2027-02-01').datum, '2027-02-28'); assert.equal(L.geburtstag('2026-12-01', '2026-12-26').wird, 1);
  assert.equal(L.menschenjahre('2024-12-26', '2026-12-26'), 24);
});
test('Zahlen', () => { for (const [a, b] of [['12,5', 12.5], ['12.5', 12.5], ['1.234,56', 1234.56], ['', null], ['abc', null], ['1,2,3', null], [' 7 ', 7], ['-3', -3], [NaN, null]]) assert.equal(L.zahl(a), b, String(a)); });
test('Pflege: Saison mit Pause', () => {
  const z = { anzahl: 3, einheit: 'monate', von: '05', bis: '10', ab: '2026-12-26' }, n = (o, heute) => L.pflegeNaechste({ ...z, ...o }, heute);
  assert.equal(n({}, '2026-12-26'), '2027-05-01', 'im Winter angelegt'); assert.equal(n({ verlauf: ['2027-05-03'] }, '2027-05-03'), '2027-08-03');
  assert.equal(n({ verlauf: ['2027-08-03'] }, '2027-08-03'), '2028-05-01', 'faellt in die Pause'); assert.equal(n({ verlauf: ['2027-05-03'] }, '2027-10-31'), '2027-08-03', 'in der Saison ueberfaellig');
  assert.equal(n({ verlauf: ['2027-05-03'] }, '2027-11-01'), '2028-05-01', 'liegen geblieben, Pause beginnt'); assert.equal(n({ verlauf: ['2027-05-03'] }, '2028-05-20'), '2028-05-01');
  assert.equal(n({ verlauf: ['2027-04-20'] }, '2027-05-02'), '2027-07-20', 'kurz vor dem Start gegeben'); assert.equal(n({ ab: '2027-06-10' }, '2027-06-10'), '2027-09-10');
  const w = { von: '10', bis: '03' }; assert.equal(n({ ...w, ab: '2026-06-01' }, '2026-06-01'), '2026-10-01'); assert.equal(n({ ...w, verlauf: ['2026-12-20'] }, '2027-01-05'), '2027-03-20'); assert.equal(n({ ...w, verlauf: ['2026-09-20'] }, '2027-01-05'), '2026-12-20'); assert.equal(n({ ...w, verlauf: ['2026-02-01'] }, '2027-02-05'), '2026-10-01');
  assert.equal(n({ von: '01', bis: '12' }, '2027-11-01'), '2027-03-26', 'alle Monate = ganzjaehrig'); assert.equal(n({ von: '04', bis: '03' }, '2027-11-01'), '2027-03-26');
  assert.equal(L.saisonText(z), 'Mai bis Oktober'); const f = L.faelligkeiten({ pflege: [{ ...z, id: 'z', titel: 'Z' }] }, '2026-12-26')[0]; assert.equal(f.pauseBis, '2027-05-01'); assert.equal(f.status, 'spaeter');
  assert.equal(L.pruefen('pflege', { ...z, titel: 'Z', von: '13' }).von, undefined);
});
test('Pflege: Schutz wirkt auch in der Pause weiter', () => {
  const z = { titel: 'Zecken- und Flohschutz', anzahl: 3, einheit: 'monate', von: '04', bis: '09', ab: '2027-04-01', verlauf: ['2027-06-10', '2027-09-10'] };
  assert.deepEqual(L.schutz(z, '2027-11-05'), { bis: '2027-12-10', aktiv: true }); assert.equal(L.schutz(z, '2027-12-10').aktiv, true); assert.equal(L.schutz(z, '2027-12-11').aktiv, false); assert.equal(L.pflegeNaechste(z, '2027-11-05'), '2028-04-01');
  assert.equal(L.schutz({ ...z, verlauf: [] }, '2027-11-05'), null); assert.equal(L.schutz({ ...z, schutz: 'nein' }, '2027-11-05'), null);
  for (const [t, ja] of [['Zeckentablette', 1], ['Flöhe vorbeugen', 1], ['Nach Zecken absuchen', 0], ['Zecken-Check', 0], ['Zecken ziehen', 0], ['Flohkamm benutzen', 0], ['Zeckenhalsband kontrollieren', 0], ['Zeckenschutz nach Tierarztbesuch', 1], ['Entwurmung oder Kotprobe', 0], ['Fell bürsten', 0]]) assert.equal(L.hatSchutz({ titel: t }), !!ja, t);
  assert.equal(L.hatSchutz({ titel: 'Halsband', schutz: 'ja' }), true); assert.equal(L.pruefen('pflege', { ...z, schutz: 'ja' }).schutz, 'ja');
});
test('Pflege: Wiederholung', () => {
  const p = { anzahl: 1, einheit: 'monate', ab: '2027-01-31' };
  assert.equal(L.pflegeNaechste(p), '2027-02-28'); assert.equal(L.pflegeNaechste({ ...p, verlauf: ['2027-02-10', '2027-03-31'] }), '2027-04-30'); assert.equal(L.pflegeNaechste({ anzahl: 2, einheit: 'wochen', ab: '2026-12-26' }), '2027-01-09');
});
const h = '2026-12-26';
test('Faelligkeiten: eine Quelle, richtige Reihenfolge', () => {
  const d = { profil: { name: 'Nala', geburtstag: '2020-12-30' },
    termine: [{ id: 'a', titel: 'Kontrolle', datum: h, zeit: '10:00' }, { id: 'b', titel: 'Alt', datum: '2026-12-01', erledigt: true }, { id: 'c', titel: 'Verpasst', datum: '2026-12-20' }],
    impfungen: [{ id: 'i1', name: 'Tollwut', datum: '2023-01-01', naechste: '2026-01-01' }, { id: 'i2', name: 'tollwut ', datum: '2026-01-02', naechste: '2029-01-02' }],
    pflege: [{ id: 'p', titel: 'Bürsten', zone: 'fell', anzahl: 3, einheit: 'tage', ab: '2026-12-20', verlauf: ['2026-12-23'] }] };
  const f = L.faelligkeiten(d, h);
  assert.deepEqual(f.map((x) => x.schluessel), ['termine-c', 'termine-a', 'pflege-p', 'profil-nala', 'impfungen-i2']);
  assert.deepEqual(f.map((x) => x.status), ['ueberfaellig', 'heute', 'heute', 'bald', 'spaeter']);
  assert.deepEqual(L.zonenFaellig(f, []), { fell: 1 });
});
test('Impfung: neuester Eintrag gewinnt auch bei gleichem Datum', () => { assert.equal(L.aktuelleImpfungen([{ id: '1', name: 'A', datum: h, erstellt: 2 }, { id: '2', name: 'A', datum: h, erstellt: 1 }])[0].id, '1'); });
test('Medikamentenplan', () => {
  const m = { id: 'm', name: 'X', start: '2026-12-24', ende: '2026-12-30', alleTage: 2, zeiten: ['08:00', '18:00'] };
  assert.ok(L.medAktivAm(m, h)); assert.ok(!L.medAktivAm(m, '2026-12-25')); assert.ok(!L.medAktivAm(m, '2027-01-01')); assert.ok(!L.medAktivAm(m, '2026-12-22')); assert.ok(!L.medAktivAm({ ...m, pausiert: true }, h));
  const g = L.gaben([m], { gaben: { m_0800: 'x' } }, h, '19:00'); assert.deepEqual(g.map((x) => [x.zeit, !!x.gegeben, x.verpasst]), [['08:00', true, false], ['18:00', false, true]]);
  assert.deepEqual(L.zonenFaellig([], g), { brust: 1 }); assert.equal(L.gaben([m], { gaben: { m_0800: false } }, h, '07:00')[0].gegeben, null);
  assert.equal(L.medStatus(m, '2026-12-31'), 'beendet'); assert.equal(L.medStatus(m, '2026-12-01'), 'geplant');
});
test('Kalenderdatei', () => {
  const f = L.faelligkeiten({ termine: [{ id: 'a', titel: 'Kontrolle; Blut, Zähne', datum: '2026-12-31', zeit: '23:30', ort: 'Straße 1' }, { id: 'b', titel: 'Alt', datum: '2026-12-01', zeit: '09:00' }] }, h);
  const t = L.ics(f, [{ id: 'm', name: 'Herztablette', start: '2026-12-25', alleTage: 2, zeiten: ['08:00', '23:50'], ende: '2027-01-10' }], h, 'Nala', new Date('2026-12-26T07:00:00+01:00'));
  assert.ok(t.startsWith('BEGIN:VCALENDAR\r\n') && t.endsWith('END:VCALENDAR\r\n')); assert.ok(t.includes('DTSTART:20261231T233000') && t.includes('DTEND:20270101T003000')); assert.ok(t.includes('Kontrolle\\; Blut\\, Zähne'));
  assert.ok(t.includes('DTSTART;VALUE=DATE:20261226') && t.includes('DTEND;VALUE=DATE:20261227'), 'Ueberfaelliges auf heute');
  assert.ok(t.includes('DTSTART:20261227T080000') && t.includes('RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20270110T235900'), 'Rhythmus bleibt im Takt'); assert.ok(t.includes('DTEND:20261228T000000'));
  for (const z of t.split('\r\n')) assert.ok(Buffer.byteLength(z) <= 75, z);
  assert.equal((t.match(/BEGIN:VEVENT/g) || []).length, (t.match(/END:VEVENT/g) || []).length);
  assert.ok(L.ics([{ ...f[0], titel: 'ä'.repeat(200) }], [], h).replace(/\r\n /g, '').includes('ä'.repeat(200)));
  const u = new URL(L.googleLink(f[1])); assert.equal(u.searchParams.get('dates'), '20261231T233000/20270101T003000');
});
test('Pruefen: kaputte Daten werden abgewiesen oder bereinigt', () => {
  assert.equal(L.pruefen('gewicht', { datum: h, kg: 'x' }), null); assert.equal(L.pruefen('gewicht', { datum: h, kg: 500 }), null); assert.equal(L.pruefen('gibtsnicht', {}), null); assert.equal(L.pruefen('termine', null), null);
  assert.deepEqual(L.pruefen('termine', { titel: ' A ', datum: h, art: 'quatsch', zeit: '25:00', x: 1 }), { titel: 'A', datum: h });
  assert.equal(L.pruefen('pflege', { titel: 'x', ab: h, einheit: 'jahre', anzahl: 1 }), null); assert.deepEqual(L.pruefen('pflege', { titel: 'x', ab: h, einheit: 'tage', anzahl: 1, verlauf: ['2026-02-01', 'q', '2026-01-01'] }).verlauf, ['2026-01-01', '2026-02-01']);
});
test('Sicherung hin und zurueck', () => {
  const d = { profil: { name: 'Nala' }, gewicht: [{ id: 'g1', datum: h, kg: 9.5 }], tage: { [h]: { gaben: { m_0800: 'x' } } } };
  const r = L.sicherungLesen(JSON.stringify(L.sicherung(d))); assert.equal(r.eintraege.length, 3); assert.equal(r.verworfen, 0);
  assert.ok(L.sicherungLesen('{').fehler); assert.ok(L.sicherungLesen('{"app":"x"}').fehler); assert.ok(L.sicherungLesen('{"app":"nala","version":9,"daten":{}}').fehler); assert.ok(L.sicherungLesen('null').fehler);
  assert.equal(L.sicherungLesen(JSON.stringify({ app: 'nala', version: 1, daten: { gewicht: { '../x': { datum: h, kg: 1 }, ok: { datum: h, kg: 1 } }, tage: { nein: { gaben: {} } } } })).verworfen, 2);
});
test('Futter und Texte', () => {
  assert.equal(L.futter(10, 350, 1.6).kcal, 630); assert.equal(L.futter(10, 350, 1.6).gramm, 180); assert.equal(L.futter(10, null, 1.6).gramm, null); assert.equal(L.futter(0, 1, 1), null);
  assert.equal(L.relativ('2026-12-27', h), 'morgen'); assert.equal(L.relativ('2026-12-28', h), 'Montag, in 2 Tagen'); assert.equal(L.intervallText(1, 'monate'), 'jeden Monat'); assert.equal(L.intervallText(3, 'tage'), 'alle 3 Tage');
});
test('M5 Geld: Tausenderpunkt, Komma, Cent', () => {
  assert.equal(L.geld('1.250'), 1250); assert.equal(L.geld('1.250,50'), 1250.5); assert.equal(L.geld('12,30 €'), 12.3); assert.equal(L.geld('80,555'), 80.56); assert.equal(L.geld('1.5'), 1.5); assert.equal(L.geld('abc'), null); assert.equal(L.geld(''), null);
});
test('S5 Gaben ueberleben jede Aenderung am Plan', () => {
  const g = (m, t, tag = h) => L.gaben([{ id: 'm', name: 'M', start: '2026-12-01', alleTage: 1, ...m }], { gaben: t }, tag).map((x) => [x.zeit, !!x.gegeben]);
  assert.deepEqual(g({ zeiten: ['08:00', '18:00'] }, { m_0800: 'x' }), [['08:00', true], ['18:00', false]]);
  assert.deepEqual(g({ zeiten: ['09:00', '18:00'] }, { m_0800: 'x' }), [['09:00', true], ['18:00', false]], 'verschobene Uhrzeit');
  assert.deepEqual(g({ zeiten: ['09:00'], pausiert: true }, { m_0800: 'x' }), [['08:00', true]], 'pausiert'); assert.deepEqual(g({ zeiten: ['09:00'], start: '2027-01-05' }, { m_0800: 'x' }), [['08:00', true]], 'spaeterer Beginn');
  assert.deepEqual(g({ zeiten: ['08:00'] }, { m_0800: false }), [['08:00', false]]); assert.deepEqual(g({ zeiten: ['08:00'] }, { m_0800: 'x', m_1200: 'x' }), [['08:00', true], ['12:00', true]], 'zu viel gegeben bleibt sichtbar');
});
test('M1 Ungesendetes ueber frischem Stand', () => {
  const basis = { titel: 'a', notiz: 'n', verlauf: ['2026-01-01', '2026-01-02'] };
  assert.deepEqual(L.anwenden({ ...basis, notiz: 'neu' }, { basis, wert: { ...basis, titel: 'b' } }), { ...basis, titel: 'b', notiz: 'neu' });
  assert.deepEqual(L.anwenden({ titel: 'a', verlauf: ['2026-01-02', '2026-01-03'] }, { basis, wert: { titel: 'a', verlauf: ['2026-01-01'] } }).verlauf, ['2026-01-01', '2026-01-03']);
  assert.equal(L.anwenden(null, { basis, wert: basis }), null, 'woanders geloescht'); assert.deepEqual(L.anwenden(null, { wert: basis }), basis); assert.equal(L.anwenden(basis, { wert: null }), null);
  assert.deepEqual(L.anwenden({ gaben: { a: 1 } }, { mischen: true, wert: { gaben: { b: 2 } } }), { gaben: { a: 1, b: 2 } });
});
test('Langer Text auf zwei Geraeten geaendert: beide Fassungen bleiben', () => {
  const t = (v, stand, n) => L.anwenden({ titel: 'a', ...(stand && { notiz: stand }) }, { basis: { titel: 'a', ...(v && { notiz: v }) }, wert: { titel: 'a', ...(n && { notiz: n }) } }).notiz;
  assert.equal(t('', 'von A', 'von B'), 'von A\n\nvon B'); assert.equal(t('alt', 'alt', 'neu'), 'neu'); assert.equal(t('alt', 'alt', ''), undefined, 'gewollt geleert');
  assert.equal(t('alt', 'alt und A', 'alt und B'), 'alt und B und A'); assert.equal(t('alt', 'A vor alt', 'ganz $& anders'), 'A vor ganz $& anders'); assert.equal(t('alt', 'von A', 'alt und B'), 'von A und B');
  assert.equal(t('', 'von A\n\nvon B', 'von B'), 'von A\n\nvon B', 'schon angekommen'); assert.equal(t('', 'gleich', 'gleich'), 'gleich');
});
test('S1 Einspielen mischt', () => {
  // Was seit der Sicherung an Fotos und Dateien dazukam, bleibt am Eintrag
  assert.deepEqual(L.einspielWert('dokumente', { titel: 'Neu', datum: h, dateiId: 'd', typ: 'application/pdf' }, { titel: 'Alt', datum: h }).wert, { titel: 'Alt', datum: h, dateiId: 'd', typ: 'application/pdf' });
  assert.deepEqual(L.einspielWert('tagebuch', { art: 'notiz', datum: h, text: 'neu', fotos: ['a', 'b'] }, { art: 'notiz', datum: h, text: 'alt', fotos: ['a'] }).wert, { art: 'notiz', datum: h, text: 'alt', fotos: ['a', 'b'] });
  assert.equal(L.einspielWert('profil', { name: 'Nala', fotoId: 'neu' }, { name: 'Nala', fotoId: 'alt' }), null); assert.deepEqual(L.einspielWert('dokumente', null, { titel: 'x', dateiId: 'd' }).wert, { titel: 'x', dateiId: 'd' });
  assert.deepEqual(L.einspielWert('profil', { name: 'Nala', chip: '1' }, { name: 'Nala', rasse: 'x' }).wert, { name: 'Nala', chip: '1', rasse: 'x' }); assert.equal(L.einspielWert('profil', { name: 'Nala', chip: '1' }, { name: 'Nala' }), null);
  assert.deepEqual(L.einspielWert('tage', { gaben: { a: 1 } }, { gaben: { a: 9, b: 2 } }), { mischen: true, wert: { gaben: { b: 2 } } });
});
test('K3 und K13 Kalender: Ueberfaelliges nach 9 Uhr auf morgen, CR maskiert', () => {
  const f = [{ typ: 'pflege', id: 'p', titel: 'Fell\rbuersten', datum: '2026-12-20', tage: -6 }], um = (z) => L.ics(f, [], h, 'Nala', new Date(`${h}T${z}:00+01:00`));
  assert.match(um('07:00'), /20261226/); assert.match(um('10:00'), /20261227/); assert.ok(!/\r(?!\n)/.test(um('10:00')));
});

test('Rufnummer: nur die erste, nie eine zusammengeklebte', () => {
  for (const [a, b] of [['0711 123456 / 0172 9876543', '0711123456'], ['0711 123456 (Mo-Fr 8-18 Uhr)', '0711123456'], ['+49 (0)711 1234-0', '+4971112340'], ['(0711) 123456', '0711123456'], ['0711 / 123456', '0711123456'], ['Tel. 0711 123456, privat 0172 1', '0711123456'], ['+49 (711) 123456', '+49711123456'], ['0711 1234 - 0', '071112340'], ['112', '112'], ['0711 123456 0172 9876543', ''], ['abc', ''], [undefined, '']]) assert.equal(L.rufnummer(a), b, String(a));
});
test('Kleinigkeiten aus der Pruefung', () => {
  assert.equal(L.alterText('2026-12-23', '2026-12-26'), '3 Tage'); assert.equal(L.geld('0.500'), 0.5); assert.equal(L.geld('1.250'), 1250);
  const m = { id: 'm', name: 'M', start: '2026-12-01', alleTage: 1, zeiten: ['08:00'] }, neu = { ...m, ...L.planWechsel(m, { ...m, ende: '2026-12-20' }, '2026-12-26') };
  assert.equal(L.gaben([neu], null, '2026-12-20').length, 1); assert.equal(L.gaben([neu], null, '2026-12-22').length, 0, 'nach dem letzten Tag nichts offen');
  const f = (o) => L.ics([{ id: 'x', schluessel: 'x', titel: 'X', datum: '2026-12-26', ...o }], [], '2026-12-26', 'Nala', new Date(L.heute() === '2026-12-26' ? Date.now() : '2026-12-26T12:00:00'));
  assert.match(f({ quelle: 'termine' }), /VALUE=DATE:20261226/, 'ein Termin bleibt auf seinem Tag');
});
