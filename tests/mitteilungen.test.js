/* Mitteilungen aufs Handy: was wann, Verschluesselung, Ein- und Ausschalten, Anzeige. node --test tests/mitteilungen.test.js */
const test = require('node:test'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), H = require('./hilfe.js'), { assert, gemeldet } = H, L = require('../js/logik.js');
const WURZEL = path.join(__dirname, '..'), b64 = (s) => new Uint8Array(Buffer.from(s, 'base64url')), zu = (b) => Buffer.from(b).toString('base64url');
const D = '2027-03-10', t = (n) => L.plusTage(D, n), P = (id, titel, faellig, mehr = {}) => { const p = { id, titel, gruppe: 'vorsorge', anzahl: 3, einheit: 'monate', ...mehr }; return { ...p, ab: L.plusIntervall(t(faellig), -p.anzahl, p.einheit) }; };
const morgens = (d) => L.mitteilungMorgens({ profil: { name: 'Nala' }, termine: [], impfungen: [], pflege: [], medikamente: [], ...d }, D);

test('morgens nur Wichtiges', () => {
  assert.equal(morgens({}), null);
  assert.equal(morgens({ pflege: [P('a', 'Fell bürsten', 0, { gruppe: 'pflege', anzahl: 3, einheit: 'tage' }), P('b', 'Krallen', -3, { gruppe: 'pflege' }), P('c', 'Zecken absuchen', 0, { anzahl: 1, einheit: 'tage' })] }), null, 'Fellpflege und Taegliches nicht');
  assert.deepEqual(morgens({ pflege: [P('z', 'Zecken- und Flohschutz', 0, { gruppe: 'pflege' }), P('e', 'Entwurmung', 0)] }), { titel: 'Heute für Nala', text: 'Entwurmung ist heute dran\nZecken- und Flohschutz ist heute dran' });
  const an = (n) => !!morgens({ pflege: [P('z', 'Zeckenschutz', n)] }); assert.deepEqual([1, 0, -1, -2, -3, -4, -7, -14, -28, -29, -35].filter(an), [0, -3, -7, -14, -28], 'mahnt nicht taeglich');
  assert.equal(morgens({ pflege: [P('z', 'Zeckenschutz', -3)] }).text, 'Zeckenschutz: seit 3 Tagen fällig');
  assert.equal(morgens({ pflege: [{ ...P('z', 'Zeckenschutz', 0), ab: '2026-06-01', von: '04', bis: '09', verlauf: ['2026-09-20'] }] }), null, 'in der Pause still');
  assert.match(L.mitteilungMorgens({ pflege: [{ ...P('z', 'Zeckenschutz', 0), ab: '2026-06-01', von: '04', bis: '09', verlauf: ['2026-09-20'] }] }, '2027-04-01').text, /Zeckenschutz ist heute dran/, 'am Ende der Pause');
  const T = (n, m = {}) => ({ id: 't', titel: 'Kontrolle', art: 'tierarzt', datum: t(n), zeit: '10:30', ...m });
  assert.deepEqual(morgens({ termine: [T(1)] }), { titel: 'Erinnerung für Nala', text: 'Morgen um 10:30 Uhr: Kontrolle' }); assert.deepEqual(morgens({ termine: [T(0, { zeit: undefined })] }), { titel: 'Heute für Nala', text: 'Kontrolle' });
  for (const x of [T(2), T(-1), T(-7), T(0, { erledigt: true })]) assert.equal(morgens({ termine: [x] }), null);
  const i = [{ id: 'i', name: 'Tollwut', datum: '2024-03-24', naechste: t(14) }]; assert.match(morgens({ impfungen: i }).text, /Impfung: Tollwut ist in 2 Wochen fällig/); assert.equal(morgens({ impfungen: i, termine: [T(9, { art: 'impfung' })] }), null, 'Termin steht schon');
  assert.equal(morgens({ profil: { name: 'Nala', geburtstag: '2020-03-10' } }), null);
  assert.match(morgens({ pflege: Array.from({ length: 6 }, (_, n) => P('p' + n, 'Vorsorge ' + n, 0)) }).text, /Vorsorge 3 ist heute dran\nund 2 weitere Sachen$/);
});
test('zur richtigen Zeit, einmal, Medikamente zur Uhrzeit', () => {
  const d = { profil: { name: 'Nala' }, pflege: [P('z', 'Zeckenschutz', 0)], medikamente: [{ id: 'm', name: 'Tropfen', dosis: '5', start: t(-5), alleTage: 1, zeiten: ['08:00', '23:57'] }, { id: 'n', name: 'Tablette', start: t(-5), alleTage: 1, zeiten: ['08:00'] }], tage: {} };
  const s = (jetzt, zeit, x = d) => L.mitteilungen(x, D, jetzt, zeit).map((m) => m.schluessel);
  assert.deepEqual(s('08:59'), [`gabe-${D}-08:00`]); assert.deepEqual(s('09:00'), [`morgens-${D}`]); assert.deepEqual(s('09:55', '10:00'), []); assert.deepEqual(s('10:00', '10:00'), [`morgens-${D}`]); assert.deepEqual(s('11:59'), [`morgens-${D}`]); assert.deepEqual(s('12:00'), []);
  assert.deepEqual(s('07:59'), []); assert.equal(L.mitteilungen(d, D, '08:00')[0].text, 'Tablette\nTropfen, 5'); assert.deepEqual(s('00:00'), [`gabe-${t(-1)}-23:57`], 'ueber Mitternacht');
  assert.equal(L.mitteilungen({ ...d, tage: { [D]: { gaben: { m_0800: 'x' } } } }, D, '08:05')[0].text, 'Tablette', 'Gegebenes nicht mehr'); assert.deepEqual(s('08:05', '09:00', { ...d, tage: { [D]: { gaben: { m_0800: 'x', n_0800: 'x' } } } }), []);
});
test('Verschluesselung und Absender: Beispiel aus RFC 8291, Adressen', async () => {
  const p = await import('../server/nala-mitteilungen/push.ts'), EC = { name: 'ECDH', namedCurve: 'P-256' };
  const oeff = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', roh = b64(oeff), jwk = { kty: 'EC', crv: 'P-256', x: zu(roh.slice(1, 33)), y: zu(roh.slice(33)) };
  const paar = { publicKey: await crypto.subtle.importKey('raw', roh, EC, true, []), privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, EC, false, ['deriveBits']) };
  const abo = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  assert.equal(zu(await p.verschluesseln(new TextEncoder().encode('When I grow up, I want to be a watermelon'), abo, { paar, salz: b64('DGv6ra1nlYgDCS1FRnbzlw') })),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  // Anfrage an den Dienst: Unterschrift und Angaben stimmen
  const eigen = await p.neuesPaar(), holen = globalThis.fetch; let q; globalThis.fetch = async (u, o) => { q = { u, ...o }; return new Response(null, { status: 201 }); };
  try { assert.equal(await p.senden(abo, { titel: 'a', text: 'x'.repeat(5000) }, 60, eigen), 201); } finally { globalThis.fetch = holen; }
  const [, k, i, s, o] = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(q.headers.Authorization), a = JSON.parse(Buffer.from(i, 'base64url'));
  assert.equal(a.aud, 'https://fcm.googleapis.com'); assert.ok(a.exp > Date.now() / 1000 && a.exp < Date.now() / 1000 + 86400); assert.ok(!/@/.test(a.sub), 'keine E-Mail-Adresse'); assert.equal(o, await p.oeffentlich(eigen)); assert.equal(q.headers.TTL, '60'); assert.ok(q.body.length < 4096);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', b64(o), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), b64(s), Buffer.from(`${k}.${i}`)));
  for (const u of ['https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-par02p.notify.windows.com/w/?a=b']) assert.ok(p.zielGueltig(u), u);
  for (const u of ['http://fcm.googleapis.com/a', 'https://fcm.googleapis.com.boese.de/a', 'https://boese.de/fcm.googleapis.com', 'https://a@fcm.googleapis.com/', 'https://fcm.googleapis.com:8080/', 'https://localhost/', 'https://169.254.169.254/', 'https://xpush.apple.com/', 'kaputt', '']) assert.ok(!p.zielGueltig(u), u);
});
test('der Server rechnet mit derselben Logik wie die App', (x) => {
  const stand = /nala-app\/([0-9a-f]{40})\/js\/logik\.js/.exec(fs.readFileSync(path.join(WURZEL, 'server/nala-mitteilungen/index.ts'), 'utf8'))?.[1]; assert.ok(stand, 'fester Stand eingetragen');
  let da; try { da = execFileSync('git', ['show', `${stand}:js/logik.js`], { cwd: WURZEL, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return x.skip('Stand hier nicht vorhanden'); }
  assert.equal(da, fs.readFileSync(path.join(WURZEL, 'js/logik.js'), 'utf8'), 'js/logik.js geändert: Stand in server/nala-mitteilungen/index.ts anpassen und Funktion neu veröffentlichen');
});

let br, web; test.before(async () => { br = await H.browser(); web = await H.webserver(); }); test.after(async () => { await br.close(); web.close(); });
/** Browser ohne echten Mitteilungsdienst: subscribe und Erlaubnis nachgestellt */
const handy = async (N, { erlaubnis = 'default', antwort = 'granted' } = {}) => {
  const s = await H.geraet(br, web, N, { dienst: 'allow', url: '#mehr' });
  const stellen = ([e, a]) => {
    let abo = null; const p = PushManager.prototype; window.erlaubnis = localStorage.getItem('test.erlaubnis') || e;
    p.getSubscription = async () => abo; p.subscribe = async (o) => { if (!o.userVisibleOnly || o.applicationServerKey.length !== 65) throw new Error('falsch'); return (abo = { endpoint: 'https://fcm.googleapis.com/fcm/send/geraet', options: {}, toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'p', auth: 'a' } }; }, unsubscribe: async () => { abo = null; return true; } }); };
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => window.erlaubnis }); Notification.requestPermission = async () => { window.gefragt = (window.gefragt || 0) + 1; localStorage.setItem('test.erlaubnis', (window.erlaubnis = a)); return a; };
  };
  await s.context().addInitScript(stellen, [erlaubnis, antwort]); await s.reload(); await s.waitForFunction(() => Nala.speicher.bereit() && document.querySelector('#mitteilungsschalter')); return s;
};
const an = (s) => s.isChecked('#mitteilungsschalter'), schalter = (s) => s.click('label[for=mitteilungsschalter]');
test('einschalten, Uhrzeit aendern, ausschalten, abmelden', async () => {
  const N = H.neu(), s = await handy(N); assert.equal(await an(s), false); assert.equal(await s.locator('#mitteilungszeit').count(), 0);
  await schalter(s); await gemeldet(s, /Mitteilungen sind an/); assert.ok(await an(s)); assert.equal([...N.push.values()][0].uhrzeit, '09:00'); assert.equal(await s.inputValue('#mitteilungszeit'), '09:00');
  await s.selectOption('#mitteilungszeit', '10:00'); await gemeldet(s, /um 10:00 Uhr/); assert.equal(N.push.size, 1); assert.equal([...N.push.values()][0].uhrzeit, '10:00');
  await s.reload(); await s.waitForSelector('#mitteilungsschalter'); assert.ok(await an(s)); assert.equal(await s.inputValue('#mitteilungszeit'), '10:00');
  // Neu angemeldet (z. B. Kennwort geaendert): meldet sich von selbst wieder beim Server
  N.push.clear(); await s.evaluate((x) => localStorage.setItem('nala.sitzung', JSON.stringify(x)), N.sitzung()); await s.reload(); for (let i = 0; i < 60 && !N.push.size; i++) await s.waitForTimeout(50); assert.equal([...N.push.values()][0]?.uhrzeit, '10:00');
  await s.waitForFunction(() => { const x = document.querySelector('#mitteilungsschalter'); return x && !x.disabled; });
  await schalter(s); await gemeldet(s, /Mitteilungen sind aus/); assert.equal(N.push.size, 0); assert.equal(await an(s), false);
  await s.evaluate(() => Nala.ui.gehe('termine')); await s.click('[data-tu=mitteilungenAn]'); await gemeldet(s, /Mitteilungen sind an/); assert.equal(await s.locator('[data-tu=mitteilungenAn]').count(), 0); assert.equal(N.push.size, 1);
  await s.evaluate(() => Nala.speicher.abmelden()); await s.waitForTimeout(200); assert.equal(await s.evaluate(async () => (await (await navigator.serviceWorker.ready).pushManager.getSubscription()) === null && localStorage.getItem('nala.mitteilungen') === null), true);
  assert.deepEqual(s.fehler, []);
});
test('abgelehnt, Stoerung, ohne Netz', async () => {
  let N = H.neu(), s = await handy(N, { antwort: 'denied' }); await schalter(s); await gemeldet(s, /gesperrt/); assert.equal(await an(s), false); assert.equal(N.push.size, 0);
  N = H.neu(); s = await handy(N); N.pushFehler = true; await schalter(s); await gemeldet(s, /kam auf diesem Handy nicht an/); assert.equal(await an(s), false);
  N.pushFehler = false; N.stoerung = () => 'netz'; await schalter(s); await gemeldet(s, /Keine Verbindung/); assert.equal(await an(s), false); N.stoerung = null;
  await schalter(s); await gemeldet(s, /Mitteilungen sind an/); N.stoerung = () => 'netz'; await schalter(s); await gemeldet(s, /Mitteilungen sind aus/); assert.equal(await an(s), false, 'ohne Netz trotzdem aus');
  const alt = await H.geraet(br, web, H.neu(), { url: '#mehr' }); await alt.context().addInitScript(() => { delete window.PushManager; }); await alt.reload(); await alt.waitForSelector('.mitteilungen'); assert.equal(await alt.locator('#mitteilungsschalter').count(), 0); assert.match(await alt.textContent('.mitteilungen'), /kann keine Mitteilungen/);
});
test('Service Worker zeigt die Mitteilung', async () => {
  const s = await H.geraet(br, web, H.neu(), { dienst: 'allow' }); await s.context().grantPermissions(['notifications']); await s.evaluate(() => navigator.serviceWorker.ready.then(() => 1));
  const c = await s.context().newCDPSession(s), reg = new Promise((r) => c.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && r(e.registrations[0].registrationId))); await c.send('ServiceWorker.enable');
  const registrationId = await reg, schick = (data) => c.send('ServiceWorker.deliverPushMessage', { origin: web.adr.slice(0, -1), registrationId, data });
  // Der Testbrowser zeigt keine Mitteilungen: abfangen, was der Service Worker anzeigen will
  const w = s.context().serviceWorkers()[0]; await w.evaluate(() => { self.gezeigt = []; self.registration.showNotification = async (titel, o) => { self.gezeigt.push([titel, o.body, o.tag]); }; });
  const warte = async (n) => { for (let i = 0; i < 60 && (await w.evaluate(() => self.gezeigt.length)) < n; i++) await s.waitForTimeout(50); return w.evaluate(() => self.gezeigt); };
  await schick(JSON.stringify({ titel: 'Heute für Nala', text: 'Zeckenschutz ist heute dran', marke: 'morgens-x' })); assert.deepEqual(await warte(1), [['Heute für Nala', 'Zeckenschutz ist heute dran', 'morgens-x']]);
  await schick('kaputt'); assert.equal((await warte(2))[1][0], 'Nala', 'Unlesbares zeigt trotzdem etwas');
});
