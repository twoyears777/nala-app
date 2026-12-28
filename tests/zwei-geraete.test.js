/* Zwei Geraete, verlorene Antworten, beendete Sitzungen: nichts darf still verschwinden. */
const test = require('node:test'), H = require('./hilfe.js'), { assert } = H;
let web, br; test.before(async () => { web = await H.webserver(); br = await H.browser(); }); test.after(() => br.close());
const setzen = (s, a, i, w) => s.evaluate(([x, y, z]) => { const S = Nala.speicher, { id, ...alt } = S.hole(x, y) || {}; return S.setzen(x, y, z && { ...alt, ...z }); }, [a, i, w]);
const bis = async (fn, ms = 6000) => { const e = Date.now() + ms; while (!(await fn())) { if (Date.now() > e) throw new Error('nicht eingetreten: ' + fn); await new Promise((r) => setTimeout(r, 40)); } };
const T = { titel: 'Kontrolle', art: 'tierarzt', datum: '2030-01-01' };

test('verlorene Antwort: der zweite Versuch ueberschreibt nichts Neueres und belebt nichts wieder', async () => {
  const N = H.neu(); for (const i of ['t', 'u']) N.setzen('termine', i, T); N.setzen('tage', '2026-01-01', { gaben: {} });
  const a = await H.geraet(br, web, N), b = await H.geraet(br, web, N);
  N.stoerung = ({ tu }) => (tu === 'schreiben' ? { nachher: 'netz' } : undefined);
  await a.evaluate((t) => Promise.all([Nala.speicher.schreiben([{ s: 'termine', id: 't', wert: { ...t, titel: 'von A' } }, { s: 'termine', id: 'u', wert: { ...t, titel: 'von A' } }]), Nala.speicher.gabe('2026-01-01', 'm_0800', 'ja')]), T);
  await bis(() => N.wert('termine', 't').titel === 'von A'); N.stoerung = ({ tu }) => (tu === 'schreiben' ? 'netz' : undefined); await a.waitForTimeout(100);
  N.setzen('termine', 't', { ...N.wert('termine', 't'), titel: 'von B', ort: 'Praxis' }); N.setzen('termine', 'u', null); N.eintraege.get('termine/t').kennungen = N.protokoll.filter((p) => p.tu === 'schreiben').flatMap((p) => p.aenderungen).map((x) => x.kennung); N.eintraege.get('termine/u').kennungen = N.eintraege.get('termine/t').kennungen;
  N.stoerung = null; await b.waitForTimeout(50); await H.abgleich(a); await H.gesichert(a);
  assert.equal(N.wert('termine', 't').titel, 'von B'); assert.equal(N.wert('termine', 't').ort, 'Praxis'); assert.equal(N.wert('termine', 'u'), null); assert.equal((await H.daten(a, 'termine')).length, 1); assert.equal(await a.evaluate(() => Nala.speicher.abgelehnt().length), 0);
});
test('Rennen: speichert ein anderes Geraet zwischen Lesen und Schreiben, bleibt beides', async () => {
  const N = H.neu(); N.setzen('termine', 't', T); N.setzen('termine', 'u', T); const a = await H.geraet(br, web, N); let einmal = true;
  N.stoerung = ({ tu }) => { if (tu === 'schreiben' && einmal) { einmal = false; N.setzen('termine', 't', { ...N.wert('termine', 't'), notiz: 'von B' }); N.setzen('termine', 'u', null); } };
  await a.evaluate((t) => Nala.speicher.schreiben([{ s: 'termine', id: 't', wert: { ...Nala.speicher.hole('termine', 't'), id: undefined, titel: 'von A' } }, { s: 'termine', id: 'u', wert: { ...t, titel: 'von A' } }]), T); await bis(() => N.wert('termine', 't').titel === 'von A');
  assert.equal(N.wert('termine', 't').notiz, 'von B'); assert.equal(N.wert('termine', 'u'), null); await bis(() => a.evaluate(() => Nala.speicher.abgelehnt().length === 1));
  // Selbst wenn der Server immer Streit meldet, haengt nichts
  N.stoerung = ({ tu, a: x }) => (tu === 'schreiben' && x.aenderungen.some((y) => y.war !== undefined) ? { status: 409, fehler: 'konflikt' } : undefined); await setzen(a, 'termine', 't', { titel: 'doch' }); await bis(() => N.wert('termine', 't').titel === 'doch');
});
test('Steckbrief auf zwei Geraeten zum ersten Mal ausgefuellt: beides bleibt; Fotos auch', async () => {
  const N = H.neu(), a = await H.geraet(br, web, N), b = await H.geraet(br, web, N), f = (x) => x.repeat(32);
  await setzen(a, 'profil', 'nala', { name: 'Nala', rasse: 'Mix' }); await H.gesichert(a); await setzen(b, 'profil', 'nala', { name: 'Nala', chip: '276000000000000' }); await H.gesichert(b); assert.equal(N.wert('profil', 'nala').rasse, 'Mix'); assert.equal(N.wert('profil', 'nala').chip, '276000000000000');
  for (const x of 'abc') N.dateien.set(f(x), { typ: 'image/png', da: true }); N.setzen('tagebuch', 'n', { art: 'notiz', datum: '2026-01-01', text: 'x', fotos: [f('a')] }); await H.abgleich(a);
  await H.form(a, 'tagebuch', 'n'); N.setzen('tagebuch', 'n', { ...N.wert('tagebuch', 'n'), fotos: [f('a'), f('b')] }); await H.abgleich(a); await a.setInputFiles('#f-tagebuch-fotos', H.bild('c.png')); await bis(() => a.locator('.formular .anhang').count().then((n) => n === 2)); await H.speichern(a); await H.gesichert(a); assert.equal(N.wert('tagebuch', 'n').fotos.length, 3); assert.ok(N.wert('tagebuch', 'n').fotos.includes(f('b')));
});
test('Sitzung endet bei offenem Formular: Text ist nach dem Anmelden wieder da, die Kopie ist weg, Ungesendetes bleibt', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); await setzen(s, 'gewicht', 'g', { datum: '2026-01-01', kg: 7 }); await H.gesichert(s);
  await H.form(s, 'tagebuch'); await s.fill('#f-tagebuch-text', 'mitten im Satz'); N.stoerung = ({ tu }) => (tu === 'schreiben' ? 'netz' : undefined); await setzen(s, 'gewicht', 'h', { datum: '2026-01-02', kg: 8 }); await s.waitForTimeout(150); N.stoerung = null; N.sitzungen.clear(); await H.abgleich(s);
  await s.waitForSelector('#anmeldeform'); assert.equal(await s.locator('.formular').count(), 0); await s.waitForTimeout(200);
  const rest = await s.evaluate(() => new Promise((ja) => { const q = indexedDB.open('nala', 1); q.onsuccess = () => { const t = q.result.transaction(['kopie', 'schlange']), a = t.objectStore('kopie').count(), b = t.objectStore('schlange').count(); t.oncomplete = () => ja([a.result, b.result]); }; })); assert.deepEqual(rest, [0, 1]);
  await s.fill('#kennwort', N.kennwort); await s.click('#anmeldeform [type=submit]'); await s.waitForSelector('.formular'); assert.equal(await s.inputValue('#f-tagebuch-text'), 'mitten im Satz'); await H.speichern(s); await H.gesichert(s); assert.equal(N.wert('gewicht', 'h').kg, 8); assert.equal((await H.daten(s, 'gewicht')).length, 2); assert.equal((await H.daten(s, 'tagebuch'))[0].text, 'mitten im Satz'); assert.deepEqual(s.fehler, []);
});
test('Abmelden wartet nicht auf den Server; Einrichten mit verlorener Antwort meldet an', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); N.stoerung = ({ tu }) => (tu === 'abmelden' ? 'haengt' : undefined); const t = Date.now(); await s.evaluate(() => Nala.speicher.abmelden()); assert.ok(Date.now() - t < 1500); assert.equal(await s.evaluate(() => Nala.speicher.angemeldet()), false);
  N.code = 'ABCD-1234'; N.stoerung = ({ tu }) => (tu === 'einrichten' ? { nachher: 'netz' } : undefined); const los = () => s.evaluate(() => Nala.speicher.einrichten('ABCD-1234', 'ein neues kennwort').then(() => 'da', (e) => e.code)); assert.equal(await los(), 'netz'); N.stoerung = null; assert.equal(await los(), 'da');
  assert.equal(await s.evaluate(() => Nala.speicher.einrichten('FALSCH-99', 'ein anderes kennwort').then(() => 'da', (e) => e.code)), 'falsch');
});
test('Dateien: App zu vor Ende von Rueckgaengig, fremde Kennung; Check mit verlorener Antwort und falscher Uhr', async () => {
  const N = H.neu(), id = 'a'.repeat(32); N.ki = true; N.kiDauer = 60000; N.dateien.set(id, { typ: 'image/png', da: true }); N.setzen('dokumente', 'd', { titel: 'x', datum: '2026-01-01', dateiId: id }); N.setzen('dokumente', 'e', { titel: 'y', datum: '2026-01-01', dateiId: 'asset-123.jpg' });
  const s = await H.geraet(br, web, N); await s.evaluate(async () => { await Nala.entfernen('dokumente', 'e', 'Dokument'); await new Promise((r) => setTimeout(r, 50)); await Nala.entfernen('dokumente', 'd', 'Dokument'); }); await H.gesichert(s); assert.ok(N.dateien.has(id));
  await s.reload(); await s.waitForFunction(() => Nala.speicher.bereit()); await s.evaluate(() => { const d = Date.now; Date.now = () => d() + 120000; }); await H.abgleich(s); await bis(() => !N.dateien.has(id)); await H.gesichert(s);
  N.stoerung = ({ tu }) => (tu === 'bewerten' ? { nachher: 'netz' } : undefined); assert.match(await s.evaluate(() => Nala.speicher.bewerten([], '')), /^ki/); N.stoerung = null; assert.equal(N.kiZahl, 1);
  await s.evaluate(() => { const d = Date.now; Date.now = () => d() + 600000; Nala.ui.gehe('gesundheit-check'); }); await s.waitForTimeout(200); assert.doesNotMatch(await s.textContent('#ansicht'), /nicht geklappt/);
});
test('langsame Leitung: Pakete werden kleiner, bis es durchgeht', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); N.stoerung = ({ tu, a }) => (tu === 'schreiben' && a.aenderungen.length > 30 ? 'haengt' : undefined);
  await s.evaluate(() => { Nala.speicher.zeitlimit = 250; return Nala.speicher.schreiben([...Array(100)].map((_, i) => ({ s: 'gewicht', id: 'g' + i, wert: { datum: '2026-01-01', kg: 5 } }))); });
  for (let i = 0; i < 6; i++) await s.evaluate(() => Nala.speicher.abgleichen()); await bis(() => N.eintraege.size === 100);
});
test('Beide aendern denselben Text oder haken denselben Termin ab: beide Texte bleiben, ein Folgetermin', async () => {
  const N = H.neu(); N.setzen('tagebuch', 'n', { art: 'notiz', datum: '2026-01-01', titel: 'Tag' }); N.setzen('termine', 't', { ...T, datum: '2026-01-01' }); const a = await H.geraet(br, web, N), b = await H.geraet(br, web, N);
  for (const x of [a, b]) await H.form(x, 'tagebuch', 'n');
  await a.fill('#f-tagebuch-text', 'Hat gehumpelt'); await H.speichern(a); await H.gesichert(a); await b.fill('#f-tagebuch-text', 'Viel getrunken'); await H.speichern(b); await H.gesichert(b);
  await bis(() => /Hat gehumpelt/.test(N.wert('tagebuch', 'n').text) && /Viel getrunken/.test(N.wert('tagebuch', 'n').text));
  for (const [x, text] of [[a, 'Blut ok'], [b, 'alles gut']]) { await x.evaluate(() => Nala.tu.erledigen({ dataset: { quelle: 'termine', id: 't' } })); await x.waitForSelector('.formular'); await x.fill('#f-terminFertig-ergebnis', text); await x.fill('#f-terminFertig-folge', '2030-05-05'); }
  await H.speichern(a); await H.gesichert(a); await H.speichern(b); await H.gesichert(b);
  await bis(() => /Blut ok/.test(N.wert('termine', 't').ergebnis) && /alles gut/.test(N.wert('termine', 't').ergebnis)); assert.equal([...N.eintraege.values()].filter((x) => x.wert?.datum === '2030-05-05').length, 1); assert.deepEqual([...a.fehler, ...b.fehler], []);
});
test('Abmelden und gleich wieder anmelden, waehrend das Lesen noch laeuft: die Daten kommen sofort', async () => {
  const N = H.neu(); N.setzen('termine', 't', T); const s = await H.geraet(br, web, N); let bremse = true, los; const frei = new Promise((r) => { los = r; });
  await s.route(/functions\/v1\/nala$/, async (r) => { if (bremse && r.request().postDataJSON()?.tu === 'lesen') { bremse = false; await frei; } await r.fallback(); });
  s.evaluate(() => { Nala.speicher.abgleichen(); }); await bis(() => !bremse); await s.evaluate(() => Nala.speicher.abmelden()); await s.waitForSelector('#anmeldeform'); await s.fill('#kennwort', N.kennwort); await s.click('#anmeldeform [type=submit]'); await s.waitForFunction(() => Nala.speicher.angemeldet()); await s.waitForTimeout(150); los();
  await s.waitForFunction(() => Nala.speicher.bereit() && Nala.speicher.daten().termine.length === 1, null, { timeout: 4000 });
});
