/* Kopie auf dem Geraet, Warteschlange und Abgleich mit dem Server. node --test tests/abgleich.test.js */
const test = require('node:test'), H = require('./hilfe.js'), { assert, daten, gesichert, gemeldet, abgleich, form, speichern } = H;
let web, br; test.before(async () => { web = await H.webserver(); br = await H.browser(); }); test.after(() => br.close());
const setzen = (s, sa, id, w) => s.evaluate(([a, b, c]) => Nala.speicher.setzen(a, b, c), [sa, id, w]);
const G = (kg) => ({ datum: '2026-01-01', kg }), stand = (s) => s.evaluate(() => Nala.speicher.zustand());
const wartet = (s, art) => s.waitForFunction((a) => Nala.speicher.zustand().art === a, art, { timeout: 8000 });

test('offline anlegen, neu laden, online gehen, zweites Geraet', async () => {
  const N = H.neu(), a = await H.geraet(br, web, N), b = await H.geraet(br, web, N);
  N.stoerung = () => 'netz'; await setzen(a, 'gewicht', 'g1', G(9.5)); await wartet(a, 'offline'); assert.match(await a.textContent('#sicherstand'), /Offline, wird später gesichert/);
  await a.reload(); await a.waitForFunction(() => Nala.speicher.bereit()); assert.equal((await daten(a, 'gewicht'))[0].kg, 9.5, 'S2/S3: sofort da, ohne Netz'); assert.equal(N.wert('gewicht', 'g1'), undefined);
  await a.evaluate(() => { location.hash = 'mehr-notfall'; }); await a.waitForTimeout(80); assert.match(await a.textContent('#ansicht'), /9,5 kg[\s\S]*Giftnotruf/);
  N.stoerung = null; await a.evaluate(() => dispatchEvent(new Event('online'))); await gesichert(a); assert.equal(N.wert('gewicht', 'g1').kg, 9.5);
  await b.evaluate(() => dispatchEvent(new Event('online'))); await b.waitForFunction(() => Nala.speicher.daten().gewicht.length === 1);
});
test('echtes Offline des Browsers', async () => {
  const s = await H.geraet(br, web); await s.context().setOffline(true); await setzen(s, 'gewicht', 'g', G(8)); await wartet(s, 'offline'); await s.context().setOffline(false); await gesichert(s); assert.equal(s.N.wert('gewicht', 'g').kg, 8);
});
test('Abgleich ueberschreibt Ungesendetes nicht; verschiedene Felder kommen zusammen; Listen auch', async () => {
  const N = H.neu(); N.setzen('termine', 't', { titel: 'Alt', datum: '2026-05-01', notiz: 'n' }); N.setzen('pflege', 'p', { titel: 'F', anzahl: 1, einheit: 'tage', ab: '2026-01-01', verlauf: ['2026-01-02'] });
  const s = await H.geraet(br, web, N); N.stoerung = ({ tu }) => (tu === 'schreiben' ? 'netz' : undefined);
  await s.evaluate(async () => { const S = Nala.speicher, { id, ...t } = S.hole('termine', 't'), { id: i, ...p } = S.hole('pflege', 'p'); await S.setzen('termine', 't', { ...t, titel: 'Von mir' }); await S.setzen('pflege', 'p', { ...p, verlauf: [...p.verlauf, '2026-01-05'] }); });
  N.setzen('termine', 't', { titel: 'Alt', datum: '2026-06-01', notiz: 'n' }); N.setzen('pflege', 'p', { titel: 'F', anzahl: 1, einheit: 'tage', ab: '2026-01-01', verlauf: ['2026-01-02', '2026-01-04'] });
  await s.reload(); await s.waitForFunction(() => Nala.speicher.hole('termine', 't')?.datum === '2026-06-01'); assert.equal(await s.evaluate(() => Nala.speicher.hole('termine', 't').titel), 'Von mir');
  N.stoerung = null; await abgleich(s); await gesichert(s); assert.deepEqual([N.wert('termine', 't').titel, N.wert('termine', 't').datum], ['Von mir', '2026-06-01']); assert.deepEqual(N.wert('pflege', 'p').verlauf, ['2026-01-02', '2026-01-04', '2026-01-05']);
});
test('401 mitten in der Warteschlange: Anmeldung, nichts verloren', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); let n = 0;
  N.stoerung = ({ tu }) => (tu === 'schreiben' && ++n > 1 ? { status: 401, fehler: 'abgemeldet' } : undefined);
  await s.evaluate(async () => { const t = 'x'.repeat(3900); await Nala.speicher.schreiben(Array.from({ length: 600 }, (_, i) => ({ s: 'tagebuch', id: 't' + i, wert: { art: 'notiz', datum: '2026-01-01', text: t + i } }))); });
  await s.waitForSelector('#anmeldeform'); assert.match(await s.textContent('#ansicht'), /letzten Änderungen sind noch auf diesem Gerät/); assert.ok(N.eintraege.size > 0 && N.eintraege.size < 600);
  N.stoerung = null; await s.reload(); await s.fill('#kennwort', N.kennwort); await s.click('#anmeldeform [type=submit]'); await gesichert(s); assert.equal(N.eintraege.size, 600); assert.equal((await daten(s, 'tagebuch')).length, 600); assert.deepEqual(s.fehler, []);
});
test('400: eine schlechte Aenderung haelt die anderen nicht auf und wird gemeldet', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N);
  N.stoerung = ({ tu, a }) => (tu === 'schreiben' && a.aenderungen.some((x) => x.id === 'boese') ? { status: 400, fehler: 'ungueltig' } : undefined);
  await s.evaluate(() => Nala.speicher.schreiben(Array.from({ length: 30 }, (_, i) => ({ s: 'kontakte', id: i === 13 ? 'boese' : 'k' + i, wert: { name: i === 13 ? 'Praxis Boes' : 'K' + i } }))));
  await gesichert(s); assert.equal(N.eintraege.size, 29); assert.match(await s.textContent('.banner.fehler'), /konnte nicht gesichert/);
  await s.click('.banner.fehler a'); await s.waitForSelector('.abgelehnt'); assert.match(await s.textContent('.abgelehnt'), /Kontakt „Praxis Boes“/);
  N.stoerung = null; await s.click('[data-tu=abgelehntNochmal]'); await s.waitForSelector('.abgelehnt', { state: 'detached' }); await gesichert(s); assert.equal(N.wert('kontakte', 'boese').name, 'Praxis Boes');
});
test('500, Zeitueberschreitung und 507: Zustand sichtbar, spaeter gesichert', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); N.stoerung = ({ tu }) => (tu === 'schreiben' ? { status: 500, fehler: 'server' } : undefined);
  await setzen(s, 'gewicht', 'a', G(1)); await wartet(s, 'offline'); assert.match((await stand(s)).text, /Server antwortet nicht, wird später gesichert/, 'M13'); N.stoerung = null; await gesichert(s); assert.ok(N.wert('gewicht', 'a'), 'versucht es von selbst wieder');
  await s.evaluate(() => { Nala.speicher.zeitlimit = 400; }); N.stoerung = () => 'haengt'; await setzen(s, 'gewicht', 'b', G(2)); await wartet(s, 'offline'); assert.equal((await daten(s, 'gewicht')).length, 2);
  N.stoerung = ({ tu }) => (tu === 'schreiben' ? { status: 507, fehler: 'voll' } : undefined); await abgleich(s); await wartet(s, 'stoerung'); await s.evaluate(() => { location.hash = 'termine'; }); await s.waitForTimeout(80); assert.match(await s.textContent('.banner.fehler'), /Server-Speicher voll/); N.stoerung = null; await abgleich(s); await gesichert(s);
});
test('doppelte Sendung: Antwort geht verloren, es entsteht nichts doppelt', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); let n = 0; N.stoerung = ({ tu }) => (tu === 'schreiben' && !n++ ? { nachher: 'netz' } : undefined);
  await setzen(s, 'gewicht', 'a', G(3)); await wartet(s, 'offline'); await gesichert(s); assert.equal(N.protokoll.filter((a) => a.tu === 'schreiben').length, 1, 'erkennt, dass es schon angekommen war'); assert.equal(N.eintraege.size, 1); assert.equal((await daten(s, 'gewicht')).length, 1);
});
test('zwei Tabs: sehen dasselbe, senden nur einmal', async () => {
  const N = H.neu(), a = await H.geraet(br, web, N), b = await H.tab(a.context(), web); await b.waitForFunction(() => Nala.speicher.bereit()); N.protokoll.length = 0;
  await Promise.all([setzen(a, 'gewicht', 'a', G(1)), setzen(b, 'gewicht', 'b', G(2))]); await gesichert(a); await gesichert(b);
  for (const s of [a, b]) await s.waitForFunction(() => Nala.speicher.daten().gewicht.length === 2);
  assert.equal(N.protokoll.filter((x) => x.tu === 'schreiben').flatMap((x) => x.aenderungen).length, 2);
});
test('Geraetespeicher voll: klare Meldung, Formular bleibt offen', async () => {
  const s = await H.geraet(br, web); await form(s, 'ausgabe'); await s.fill('#f-ausgabe-betrag', '5');
  await s.evaluate(() => { const alt = IDBObjectStore.prototype.add; window.heil = () => { IDBObjectStore.prototype.add = alt; }; IDBObjectStore.prototype.add = () => { throw new DOMException('voll', 'QuotaExceededError'); }; });
  await s.click('.formular [type=submit]'); await gemeldet(s, /Speicher auf diesem Gerät ist voll/); assert.equal(await s.locator('.formular').count(), 1); await s.evaluate(() => window.heil()); await speichern(s); await gesichert(s); assert.equal(s.N.eintraege.size, 1);
});
test('ohne IndexedDB: laeuft, warnt aber', async () => {
  const N = H.neu(), k = await H.geraet(br, web, N); await k.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: { open() { throw new Error('gesperrt'); } } }); }); await k.reload(); await k.waitForFunction(() => Nala.speicher.bereit());
  assert.match(await k.textContent('.banner.fehler'), /keine Kopie/); await setzen(k, 'gewicht', 'a', G(4)); await gesichert(k); assert.equal(N.wert('gewicht', 'a').kg, 4);
});
test('erster Start ohne Netz: nichts behaupten, nichts schreiben, Notfallnummern da', async () => {
  const N = H.neu(); N.stoerung = () => 'netz'; const s = await H.geraet(br, web, N, { angemeldet: false }); await s.evaluate(() => localStorage.setItem('nala.sitzung', JSON.stringify('a'.repeat(64)))); await s.reload(); await s.waitForSelector('.banner');
  assert.ok(!/Heute steht nichts an|Erste Schritte/.test(await s.textContent('#huelle'))); assert.match(await s.textContent('#ansicht'), /Giftnotruf/); await form(s, 'termin'); assert.equal(await s.locator('.formular').count(), 0);
});
