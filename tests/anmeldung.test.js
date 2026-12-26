/* Anmelden, Einrichten, Kennwort, Abmelden, Darstellung. node --test tests/anmeldung.test.js */
const test = require('node:test'), H = require('./hilfe.js'), { assert, gesichert, gemeldet, form } = H;
let web, br; test.before(async () => { web = await H.webserver(); br = await H.browser(); }); test.after(() => br.close());
const drin = (s) => s.waitForFunction(() => Nala.speicher.bereit());
test('Einrichten per Link, Fehler verstaendlich', async () => {
  const N = H.neu({ kennwort: null, code: 'ABCD-EFGH-1234' }), s = await H.geraet(br, web, N, { angemeldet: false, url: '#einrichten-abcd-efgh-1234' });
  assert.equal(new URL(s.url()).hash, '', 'Code ist aus der Adresse weg'); assert.equal(await s.inputValue('#code'), 'abcd-efgh-1234');
  assert.equal(await s.getAttribute('#neues', 'autocomplete'), 'new-password'); assert.equal(await s.inputValue('#einrichteform [name=username]'), 'nala'); assert.equal(await s.getAttribute('#einrichteform [name=username]', 'autocomplete'), 'username');
  await s.fill('#neues', 'kurz'); await s.click('[type=submit]'); assert.match(await s.textContent('#neues-f'), /Mindestens 10/); await s.fill('#neues', 'ü'.repeat(40)); await s.click('[type=submit]'); assert.match(await s.textContent('#neues-f'), /zu lang/);
  await s.click('[data-zeigen=neues]'); assert.equal(await s.getAttribute('#neues', 'type'), 'text');
  await s.fill('#neues', 'katze sofa regen'); await s.fill('#code', 'FALSCH'); await s.click('[type=submit]'); await s.waitForSelector('#code-f:not([hidden])'); assert.match(await s.textContent('#code-f'), /stimmt nicht oder ist abgelaufen/);
  await s.fill('#code', 'abcd efgh 1234'); await s.click('[type=submit]'); await drin(s); assert.equal(N.kennwort, 'katze sofa regen'); await s.waitForSelector('#tabs', { state: 'visible' }); await s.reload(); await drin(s); assert.deepEqual(s.fehler, []);
});
test('Anmelden: falsch, zu oft, offline, nicht eingerichtet, richtig', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N, { angemeldet: false }), versuch = async (k) => { await s.fill('#kennwort', k); await s.click('#anmeldeform [type=submit]'); await s.waitForFunction(() => !document.querySelector('#ansicht [type=submit]')?.disabled); return s.locator('#kennwort-f').textContent({ timeout: 500 }).catch(() => ''); };
  assert.equal(await s.getAttribute('#kennwort', 'autocomplete'), 'current-password'); assert.match(await versuch(''), /eingeben/); assert.match(await versuch('falsches kennwort'), /stimmt nicht/);
  N.versuche = 10; assert.match(await versuch(N.kennwort), /15 Minuten/); N.versuche = 0; N.stoerung = () => 'netz'; assert.match(await versuch(N.kennwort), /Internet/); N.stoerung = () => ({ status: 500, fehler: 'server' }); assert.match(await versuch(N.kennwort), /Server/); N.stoerung = null;
  assert.match(await s.textContent('#ansicht'), /neuen Einrichtungscode von der Person/); assert.match(await s.textContent('.notnummern'), /0228 19240/);
  const k = N.kennwort; N.kennwort = null; await versuch(k); await s.waitForSelector('#einrichteform'); N.kennwort = k; await s.click('[data-art=anmelden]'); await versuch(k); await drin(s); assert.deepEqual(s.fehler, []);
});
test('Kennwort aendern; andere Geraete werden abgemeldet; offenes Formular geht nicht verloren', async () => {
  const N = H.neu(), a = await H.geraet(br, web, N), b = await H.geraet(br, web, N);
  await a.evaluate(() => { location.hash = 'mehr'; }); await a.click('[data-tu=kennwort]'); await a.fill('#kw-alt', 'falsch falsch'); await a.fill('#kw-neu', 'neues kennwort 1'); await a.click('.blatt [type=submit]'); await a.waitForSelector('#kw-alt-f:not([hidden])'); assert.match(await a.textContent('#kw-alt-f'), /stimmt nicht/);
  assert.equal(await a.evaluate(() => localStorage.getItem('nala.entwurf')), null, 'Kennwoerter landen nie im Entwurf');
  await a.fill('#kw-alt', N.kennwort); await a.click('.blatt [type=submit]'); await gemeldet(a, /Kennwort geändert/); assert.equal(N.kennwort, 'neues kennwort 1');
  await form(b, 'gewicht'); await b.fill('#f-gewicht-kg', '9'); await b.evaluate(() => Nala.speicher.abgleichen()); await b.waitForSelector('#anmeldeform'); assert.equal(await b.locator('.formular').count(), 0); assert.match(await b.evaluate(() => localStorage.getItem('nala.entwurf')), /"kg":"9"/); assert.equal(await b.locator('#kennwort').isVisible(), true);
});
test('Abmelden: raeumt auf, warnt vor Verlust, behaelt die Darstellung', async () => {
  const N = H.neu(), s = await H.geraet(br, web, N); await s.evaluate(() => Nala.speicher.setzen('gewicht', 'a', { datum: '2026-01-01', kg: 9 })); await gesichert(s);
  await s.evaluate(() => { location.hash = 'mehr'; }); await s.click('label:has(#darstellung-dunkel)'); N.stoerung = () => 'netz'; await s.evaluate(() => Nala.speicher.setzen('gewicht', 'b', { datum: '2026-01-02', kg: 8 }));
  await s.click('[data-tu=abmelden]'); await s.waitForSelector('.blatt'); assert.match(await s.textContent('.blatt'), /1 Änderung ist noch nicht auf dem Server/); await s.click('.blatt [data-antwort="0"]');
  N.stoerung = null; await s.evaluate(() => Nala.speicher.abgleichen()); await gesichert(s); await s.click('[data-tu=abmelden]'); await s.waitForSelector('.blatt'); assert.match(await s.textContent('.blatt'), /Alle Einträge werden von diesem Gerät entfernt/); await s.click('[data-ja]'); await s.waitForSelector('#anmeldeform');
  const rest = await s.evaluate(() => new Promise((ja) => { const q = indexedDB.open('nala'); q.onsuccess = () => { const l = [...q.result.objectStoreNames], t = q.result.transaction(l); let n = 0; l.forEach((f) => { t.objectStore(f).count().onsuccess = (e) => { n += e.target.result; }; }); t.oncomplete = () => ja(n); }; }));
  assert.equal(rest, 0); assert.equal(await s.evaluate(() => localStorage.getItem('nala.sitzung')), null); assert.equal(await s.getAttribute('html', 'data-theme'), 'dark'); await s.reload(); await s.waitForSelector('#anmeldeform'); assert.equal(await s.getAttribute('html', 'data-theme'), 'dark'); assert.equal(N.eintraege.size, 2); assert.deepEqual(s.fehler, []);
});
test('Darstellung: Automatisch folgt dem Geraet, Hell und Dunkel bleiben', async () => {
  const s = await H.geraet(br, web); await s.evaluate(() => { location.hash = 'mehr'; }); await s.waitForSelector('.darstellung');
  const lage = () => s.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('meta[name=theme-color]').content]);
  const HELL = ['rgb(255, 255, 255)', '#ffffff'], DUNKEL = ['rgb(22, 18, 17)', '#161211'], ist = async (x, wo) => { await s.waitForTimeout(80); assert.deepEqual(await lage(), x, wo); };
  assert.ok(await s.isChecked('#darstellung-auto')); await ist(HELL, 'auto, Geraet hell'); await s.emulateMedia({ colorScheme: 'dark' }); await ist(DUNKEL, 'auto, Geraet wechselt');
  assert.equal(await s.getByRole('group', { name: 'Darstellung' }).getByRole('radio').count(), 3);
  await s.focus('#darstellung-auto'); await s.keyboard.press('ArrowRight'); await ist(HELL, 'per Tastatur auf Hell'); assert.equal(await s.evaluate(() => document.activeElement.id), 'darstellung-hell');
  await s.keyboard.press('ArrowRight'); await s.emulateMedia({ colorScheme: 'light' }); await ist(DUNKEL, 'Dunkel trotz hellem Geraet');
  // Beim Neuladen schon vor dem ersten Bild richtig: die Seite ist da noch nicht gezeichnet
  await s.addInitScript(() => { new MutationObserver((_, o) => { if (document.body) { window.frueh = document.documentElement.dataset.theme; o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
  await s.reload(); await s.waitForSelector('.darstellung'); assert.equal(await s.evaluate(() => window.frueh), 'dark'); await ist(DUNKEL, 'nach Neuladen'); assert.ok(await s.isChecked('#darstellung-dunkel'));
  await s.click('label:has(#darstellung-auto)'); await ist(HELL, 'zurueck auf Automatisch'); assert.equal(await s.evaluate(() => localStorage.getItem('nala.darstellung')), null); assert.ok(!JSON.stringify(s.N.protokoll).includes('darstellung')); assert.deepEqual(s.fehler, []);
});
