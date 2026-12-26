/* Alle Ansichten in allen Breiten, hell und dunkel: kein seitliches Scrollen, Ziele gross genug, keine Fehler.
   node --test tests/ansichten.test.js     Mit Bildern: BILDER=/pfad node --test tests/ansichten.test.js     Mit 3D: MIT3D=1 */
const test = require('node:test'), H = require('./hilfe.js'), { assert } = H, BILD = process.env.BILDER;
let web, br;
test.before(async () => { web = await H.webserver(); br = await H.browser(); });
test.after(() => br.close());
const ORTE = ['nala', 'termine', 'gesundheit-impfungen', 'gesundheit-medikamente', 'gesundheit-pflege', 'gesundheit-gewicht', 'gesundheit-befunde', 'tagebuch', 'mehr', 'mehr-steckbrief', 'mehr-notfall', 'mehr-kontakte', 'mehr-ausgaben', 'mehr-dokumente', 'mehr-futter', 'mehr-sicherung'];
const tag = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const gefuellt = () => {
  const N = H.neu(), t = tag(0), foto = 'a'.repeat(32); N.dateien.set(foto, { typ: 'image/jpeg', da: true });
  N.setzen('profil', 'nala', { name: 'Nala', rasse: 'Beispielrasse', geburtstag: '2020-03-01', kcal: 350, faktor: 1.6, mahlzeiten: 2, gewichtVon: 9, gewichtBis: 10, fotoId: foto, chip: '276000000000001', notiz: 'Mag keinen Regen' });
  [9.1, 9.4, 9.3, 9.8, 9.6].forEach((kg, i) => N.setzen('gewicht', 'g' + i, { datum: tag(-150 + i * 30), kg }));
  N.setzen('termine', 'a', { titel: 'Jahresuntersuchung', datum: tag(4), zeit: '10:30', art: 'tierarzt', ort: 'Praxis Beispiel' }); N.setzen('termine', 'b', { titel: 'Hundeschule', datum: tag(-9), erledigt: true, erledigtAm: tag(-9), ergebnis: 'Alles gut' });
  N.setzen('impfungen', 'i', { name: 'Staupe, Hepatitis, Parvovirose und noch mehr', datum: '2023-01-02', naechste: '2026-01-02' }); N.setzen('impfungen', 'j', { name: 'Tollwut', datum: tag(-100), naechste: tag(700) });
  N.setzen('medikamente', 'm', { name: 'Tropfen', dosis: '2 Tropfen', start: tag(-4), zeiten: ['00:01', '23:59'] }); N.setzen('tage', t, { gaben: { m_0001: 'x' } });
  N.setzen('pflege', 'p', { titel: 'Fell bürsten', gruppe: 'pflege', zone: 'fell', anzahl: 3, einheit: 'tage', ab: tag(-20), verlauf: [tag(-9), tag(-5)] }); N.setzen('pflege', 'q', { titel: 'Entwurmung', gruppe: 'vorsorge', zone: 'bauch', anzahl: 3, einheit: 'monate', ab: tag(-10) });
  N.setzen('befunde', 'f', { art: 'allergie', name: 'Huhn' }); N.setzen('kontakte', 'k', { rolle: 'tierarzt', name: 'Praxis Beispiel', telefon: '030 555 123', adresse: 'Weg 1' });
  N.setzen('tagebuch', 't', { art: 'gassi', datum: t, zeit: '08:00', minuten: 35, km: 2.5, fotos: [foto] }); N.setzen('tagebuch', 'u', { art: 'symptom', datum: tag(-1), titel: 'Juckreiz', staerke: 2 });
  N.setzen('ausgaben', 'x', { datum: t.slice(0, 4) + '-01-01', betrag: 1250.9, kategorie: 'versicherung' }); N.setzen('ausgaben', 'y', { datum: t, betrag: 40, kategorie: 'futter', titel: 'Futter' });
  N.setzen('dokumente', 'd', { titel: 'Impfpass', kategorie: 'foto', datum: t, dateiId: foto, typ: 'image/jpeg' }); return N;
};
const pruefen = async (s, wo) => {
  const r = await s.evaluate(() => [document.documentElement.scrollWidth, innerWidth, [...document.querySelectorAll('button,a,select,input:not(.unsichtbar)')].filter((e) => e.offsetParent && !e.closest('dialog,.wahl') && e.getBoundingClientRect().height < 43.5 && !e.matches('[role=switch]')).map((e) => e.outerHTML.slice(0, 90))]);
  assert.ok(r[0] <= r[1], `${wo}: seitlich ${r[0]} > ${r[1]}`); assert.deepEqual(r[2], [], `${wo}: zu kleine Ziele`);
};
const bildVon = (s, name, ganz) => (BILD ? s.screenshot({ path: `${BILD}/${name}.png`, fullPage: ganz }) : null);

const BREITEN = [[360, 700, 0], [390, 844, 0], [390, 844, 1], [720, 900, 0], [720, 900, 1], [1280, 860, 0], [1280, 860, 1]];
for (const [b, h, dunkel] of BREITEN) test(`${b} px ${dunkel ? 'dunkel' : 'hell'}`, { concurrency: 2 }, async () => {
  const n = `${b}${dunkel ? 'd' : ''}`, a = await H.geraet(br, web, H.neu(), { b, h, dunkel, angemeldet: false });
  await a.waitForSelector('#anmeldeform'); await pruefen(a, n + ' anmelden'); await bildVon(a, n + '-anmelden', b < 900); await a.click('[data-art=einrichten]'); await a.click('.notnummern summary'); await pruefen(a, n + ' einrichten'); await bildVon(a, n + '-einrichten', b < 900); assert.deepEqual(a.fehler, []); await a.context().close();
  const s = await H.geraet(br, web, gefuellt(), { b, h, dunkel }); if (process.env.MIT3D) await s.waitForSelector('#buehne.da', { timeout: 40000 });
  for (const o of ORTE) { await s.evaluate((x) => { location.hash = x; }, o); await s.waitForTimeout(90); await pruefen(s, `${n} ${o}`); await bildVon(s, `${n}-${o}`, b < 900 && o !== 'nala'); }
  await s.evaluate(() => { location.hash = 'termine'; }); await s.waitForTimeout(80); await s.click('[data-art=monat]'); await s.click('[data-um="1"]'); await pruefen(s, n + ' Monat'); await bildVon(s, n + '-monat', b < 900); await s.click('[data-art=liste]');
  for (const t of ['tagebuch', 'medikament', 'pflege', 'termin', 'dokument']) { await H.form(s, t); await s.waitForTimeout(230); const w = await s.evaluate(() => { const k = document.querySelector('.blattinhalt'); return k.scrollWidth - k.clientWidth; }); assert.ok(w <= 0, `${n} Formular ${t} ${w}`); await bildVon(s, `${n}-form-${t}`); await s.click('[data-blatt-zu]'); await s.waitForSelector('.formular', { state: 'detached' }); }
  await s.evaluate(() => Nala.tu.pflegeTag({ dataset: { id: 'p', am: Nala.speicher.hole('pflege', 'p').verlauf[0] } })); await s.waitForTimeout(230); await bildVon(s, n + '-pflegetag'); assert.deepEqual(s.fehler, []); await s.context().close();
});

test('Friseur und Gassi nicht mehr waehlbar, aeltere Eintraege bleiben lesbar; Schnellknoepfe', async () => {
  const N = gefuellt(); N.setzen('termine', 'alt', { titel: 'Schneiden', datum: tag(3), art: 'friseur' });
  const s = await H.geraet(br, web, N), zu = async () => { await s.click('.formular [data-blatt-zu]'); await s.waitForSelector('.formular', { state: 'detached' }); };
  assert.doesNotMatch(await s.textContent('.schnell'), /Gassi/);
  await s.setViewportSize({ width: 360, height: 700 }); assert.deepEqual(await s.$$eval('.schnell button', (l) => l.filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.textContent)), [], 'Schnellknoepfe passen');
  for (const t of ['termin', 'kontakt', 'tagebuch']) { await H.form(s, t); const x = await s.textContent('.formular'); assert.doesNotMatch(x, /friseur|gassi/i, t); assert.match(x, /Training|Hundeschule/, t); await zu(); }
  await H.form(s, 'termin', 'alt'); assert.match(await s.textContent('.formular'), /Hundefriseur/); await zu();
  await H.form(s, 'tagebuch', 't'); assert.match(await s.textContent('.formular'), /Gassi/); await H.speichern(s); assert.equal((await H.daten(s, 'tagebuch')).find((x) => x.id === 't').km, 2.5);
  await s.click('.schnell [data-ziel=gesundheit-pflege]'); await s.waitForSelector('[data-tu=erledigen][data-id=p]');
  await s.evaluate(() => { location.hash = 'nala'; }); await s.click('.schnell [data-typ=termin]'); assert.match(await s.textContent('.formular [aria-checked=true], .formular label:has(input:checked)'), /Tierarzt/); assert.deepEqual(s.fehler, []);
});
