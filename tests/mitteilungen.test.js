/* Mitteilungen aufs Handy: was wann, Verschluesselung, Ein- und Ausschalten, Anzeige. node --test tests/mitteilungen.test.js */
const test = require('node:test'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), H = require('./hilfe.js'), { assert, gemeldet } = H, L = require('../js/logik.js');
const WURZEL = path.join(__dirname, '..'), b64 = (s) => new Uint8Array(Buffer.from(s, 'base64url')), zu = (b) => Buffer.from(b).toString('base64url');
const D = '2027-03-10', t = (n) => L.plusTage(D, n), P = (id, titel, faellig, mehr = {}) => { const p = { id, titel, gruppe: 'vorsorge', anzahl: 3, einheit: 'monate', ...mehr }; return { ...p, ab: L.plusIntervall(t(faellig), -p.anzahl, p.einheit) }; };

test('was sich wann meldet', () => {
  const m = (d, jetzt = '09:00', zeit) => L.mitteilungen({ profil: { name: 'Nala' }, ...d }, D, jetzt, zeit);
  const T = (n, art, mehr = {}) => ({ termine: [{ id: 't', titel: 'Kontrolle', art, datum: t(n), zeit: '10:30', ...mehr }] }), I = (n) => ({ impfungen: [{ id: 'i', name: 'Tollwut', datum: '2024-03-24', naechste: t(n) }] });
  const Z = (n, titel = 'Zecken- und Flohschutz', mehr) => ({ pflege: [P('z', titel, n, mehr)] });
  /** An welchen Tagen vorher kommt etwas? */
  const tage = (f) => Array.from({ length: 61 }, (_, i) => 30 - i).filter((n) => m(f(n)).length);
  assert.deepEqual(tage(I), [14]); assert.deepEqual(tage((n) => T(n, 'tierarzt')), [1]); assert.deepEqual(tage((n) => T(n, 'impfung')), [1]);
  for (const art of ['friseur', 'training', 'betreuung', 'sonstiges', undefined]) assert.deepEqual(tage((n) => T(n, art)), [0], art);
  assert.deepEqual(tage((n) => Z(n)), [0]); assert.deepEqual(tage((n) => Z(n, 'Zeckenschutz', { gruppe: 'pflege' })), [0]); assert.deepEqual(tage((n) => Z(n, 'Entwurmung oder Kotprobe')), [0]);
  // Nach dem Namen, nicht nach dem Schalter fuer die Schutzanzeige
  for (const titel of ['Zeckenschutz', 'Zecken', 'Zecken und Flöhe', 'Bravecto', 'Frontline', 'Parasitenschutz', 'Wurmkur', 'Milbemax']) for (const schutz of [undefined, 'ja', 'nein']) assert.deepEqual(tage((n) => Z(n, titel, { schutz })), [0], `${titel} ${schutz}`);
  for (const titel of ['Nach Zecken schauen', 'Zecken absuchen', 'Zeckenzange kaufen', 'Fell bürsten', 'Krallen']) assert.deepEqual(tage((n) => Z(n, titel)), [], titel);
  assert.deepEqual(tage((n) => Z(n, 'Zecken', { anzahl: 1, einheit: 'tage' })), [], 'taeglich ist kein Mittel');
  const eine = (d) => [m(d)[0].titel, m(d)[0].text];
  assert.deepEqual(eine(I(14)), ['Erinnerung für Nala', 'Impfung: Tollwut ist in 2 Wochen fällig']); assert.deepEqual(eine(T(1, 'tierarzt')), ['Erinnerung für Nala', 'Morgen um 10:30 Uhr: Kontrolle']); assert.deepEqual(eine(T(1, 'tierarzt', { zeit: undefined })), ['Erinnerung für Nala', 'Morgen: Kontrolle']);
  assert.deepEqual(eine(T(0, 'training')), ['Heute für Nala', 'Kontrolle um 10:30 Uhr']);
  assert.deepEqual(m({ ...T(1, 'tierarzt'), ...I(14), ...Z(0) }), [{ schluessel: `morgens-${D}`, titel: 'Heute für Nala', text: 'Zecken- und Flohschutz ist heute dran\nMorgen um 10:30 Uhr: Kontrolle\nImpfung: Tollwut ist in 2 Wochen fällig', dauer: 21600 }], 'alles in einer');
  assert.deepEqual(m(T(1, 'tierarzt', { erledigt: true })), []); assert.deepEqual(m({}), []);
  // Neu eingetragen und schon in weniger als 2 Wochen faellig: einmal, am naechsten Morgen
  const N = (n, wann, mehr) => ({ impfungen: [{ id: 'i', name: 'Tollwut', datum: '2024-03-24', naechste: t(n), erstellt: Date.parse(wann), ...mehr }] }), gestern = '2027-03-09T15:00+01:00';
  assert.deepEqual(tage((n) => N(n, gestern)), [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
  for (const wann of ['2027-03-08T23:59+01:00', '2027-03-10T00:01+01:00', '2027-03-10T08:00+01:00', '2027-04-01T08:00+02:00']) assert.deepEqual(tage((n) => N(n, wann)), [14], wann);
  for (const wann of ['2027-03-09T00:01+01:00', '2027-03-09T23:59+01:00']) assert.equal(m(N(5, wann)).length, 1, wann);
  assert.equal(m(N(13, '2027-03-09T08:00+01:00')).length, 0, 'kam gestern schon als "in 2 Wochen"'); assert.equal(m(N(13, '2027-03-09T10:00+01:00')).length, 0); assert.equal(m(N(13, '2027-03-09T12:30+01:00')).length, 1, 'der Morgen war vorbei'); assert.equal(m(N(13, '2027-03-09T12:30+01:00'), '12:00', '12:00').length, 0, 'spaetere Uhrzeit eingestellt');
  assert.deepEqual([10, 1, 0].map((n) => m(N(n, gestern))[0].text), ['Impfung: Tollwut ist in 10 Tagen fällig', 'Impfung: Tollwut ist morgen fällig', 'Impfung: Tollwut ist heute fällig']); assert.equal(m(N(10, gestern), '08:59').length, 0);
  for (const erstellt of [undefined, NaN, 1e20, -1e20, 0]) assert.deepEqual(tage((n) => N(n, gestern, { erstellt })), [14], String(erstellt));
  // Von Tag zu Tag: genau eine je Impfung, egal wann am Tag sie eingetragen wurde
  for (let vorher = 1; vorher <= 20; vorher++) for (const uhr of ['07:00', '11:00', '12:30', '20:00']) {
    const d = { impfungen: [{ id: 'i', name: 'Tollwut', datum: '2024-06-01', naechste: L.plusTage('2027-06-01', vorher), erstellt: Date.parse(`2027-06-01T${uhr}+02:00`) }] };
    let n = 0; for (let x = 0; x <= 25; x++) for (const z of ['09:00', '11:55']) if ((x || z > uhr) && /Impfung/.test(L.mitteilungen(d, L.plusTage('2027-06-01', x), z)[0]?.text)) { n++; break; }
    assert.equal(n, 1, `${vorher} Tage vorher um ${uhr} eingetragen`);
  }
  // Eine Woche kein Training eingetragen: am Morgen danach, dann woechentlich
  const tr = (n, mehr) => ({ tagebuch: [{ id: 'a', art: 'training', datum: t(-n), ...mehr }, { id: 'b', art: 'notiz', datum: t(-1) }, { id: 'c', art: 'training', datum: t(-60) }] }), wochen = (f) => Array.from({ length: 31 }, (_, i) => i).filter((n) => m(f(n)).length);
  assert.deepEqual(wochen(tr), [8, 15, 22, 29]); assert.deepEqual(eine(tr(8)), ['Erinnerung für Nala', 'Seit einer Woche kein Training eingetragen']); assert.equal(eine(tr(22))[1], 'Seit 3 Wochen kein Training eingetragen'); assert.equal(m(tr(8), '08:59').length, 0);
  assert.deepEqual(wochen((n) => ({ termine: [{ id: 'h', art: 'training', titel: 'Hundeschule', datum: t(-n - 1), erledigt: true, erledigtAm: t(-n) }] })), [8, 15, 22, 29], 'erledigter Termin zaehlt'); assert.equal(m({ ...tr(8), termine: [{ id: 'h', art: 'training', titel: 'Hundeschule', datum: t(-3), erledigt: true }] }).length, 0);
  assert.equal(m({ ...tr(8), termine: [{ id: 'h', art: 'training', titel: 'Hundeschule', datum: t(-3) }] }).length, 1, 'nicht abgehakt'); assert.equal(m({ tagebuch: [...tr(8).tagebuch, { id: 'z', art: 'training', datum: t(5) }] }).length, 1, 'Zukunft zaehlt nicht');
  const neu = (n) => ({ pflege: [P('k', 'Krallen', 20, { erstellt: Date.parse(`${t(-n)}T12:00+01:00`) }), P('l', 'Ohren', 20, { erstellt: Date.parse(`${t(3)}T12:00+01:00`) })] }); assert.deepEqual(wochen(neu), [8, 15, 22, 29]); assert.equal(eine(neu(8))[1], 'Noch kein Training eingetragen'); assert.equal(m({ ...neu(8), ...tr(2) }).length, 0);
  assert.deepEqual(eine({ ...tr(8), ...Z(0) }), ['Heute für Nala', 'Zecken- und Flohschutz ist heute dran\nSeit einer Woche kein Training eingetragen']);
  // Wer jede Woche am selben Tag trainiert, hoert nichts
  for (let x = 0; x <= 7; x++) assert.equal(m(tr(x)).length, 0);
  // Alles andere meldet sich nie, zu keiner Uhrzeit
  const rest = { profil: { name: 'Nala', geburtstag: '2020-03-10' }, pflege: [P('u', 'Jahresuntersuchung', 0), P('f', 'Fell bürsten', 0, { gruppe: 'pflege' }), P('s', 'Zecken absuchen', 0)], medikamente: [{ id: 'm', name: 'Tropfen', start: t(-5), alleTage: 1, zeiten: ['08:00', '09:00', '20:00'] }], tage: {} };
  for (let s = 0; s < 24; s++) assert.deepEqual(m(rest, `${String(s).padStart(2, '0')}:00`), [], `${s} Uhr`);
  // Uhrzeit
  const an = (jetzt, zeit) => m(Z(0), jetzt, zeit).length; assert.deepEqual([an('08:59'), an('09:00'), an('11:59'), an('12:00'), an('09:55', '10:00'), an('10:00', '10:00')], [0, 1, 1, 0, 0, 1]);
  // Schutz nur April bis September: im Winter still, am 1. April dran
  const pause = { pflege: [{ ...P('z', 'Zeckenschutz', 0), ab: '2026-06-01', von: '04', bis: '09', verlauf: ['2026-09-20'] }] }; assert.deepEqual(m(pause), []); assert.equal(L.mitteilungen(pause, '2027-04-01', '09:00').length, 1);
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
  await schalter(s); await gemeldet(s, /Mitteilungen sind an/); assert.ok(await an(s)); assert.equal([...N.push.values()][0].uhrzeit, '09:00'); assert.equal([...N.push.values()][0].probe, true); assert.equal(await s.inputValue('#mitteilungszeit'), '09:00');
  await s.selectOption('#mitteilungszeit', '10:00'); await gemeldet(s, /um 10:00 Uhr/); assert.equal(N.push.size, 1); assert.equal([...N.push.values()][0].uhrzeit, '10:00');
  await s.reload(); await s.waitForSelector('#mitteilungsschalter'); assert.ok(await an(s)); assert.equal(await s.inputValue('#mitteilungszeit'), '10:00');
  // Neu angemeldet (z. B. Kennwort geaendert): meldet sich von selbst wieder beim Server
  N.push.clear(); await s.evaluate((x) => localStorage.setItem('nala.sitzung', JSON.stringify(x)), N.sitzung()); await s.reload(); for (let i = 0; i < 60 && !N.push.size; i++) await s.waitForTimeout(50); assert.equal([...N.push.values()][0]?.uhrzeit, '10:00'); assert.equal([...N.push.values()][0].probe, false, 'stilles Auffrischen ohne Probe');
  await s.waitForFunction(() => { const x = document.querySelector('#mitteilungsschalter'); return x && !x.disabled; });
  await schalter(s); await gemeldet(s, /Mitteilungen sind aus/); assert.equal(N.push.size, 0); assert.equal(await an(s), false);
  await schalter(s); await gemeldet(s, /Mitteilungen sind an/); assert.equal(N.push.size, 1);
  await s.evaluate(() => Nala.speicher.abmelden()); await s.waitForTimeout(200); assert.equal(await s.evaluate(async () => (await (await navigator.serviceWorker.ready).pushManager.getSubscription()) === null && localStorage.getItem('nala.mitteilungen') === null), true);
  assert.deepEqual(s.fehler, []);
});
test('abgelehnt, Stoerung, ohne Netz', async () => {
  let N = H.neu(), s = await handy(N, { antwort: 'denied' }); await schalter(s); await gemeldet(s, /gesperrt/); assert.equal(await an(s), false); assert.equal(N.push.size, 0);
  N = H.neu(); s = await handy(N); N.stoerung = () => 'netz'; await schalter(s); await gemeldet(s, /Keine Verbindung/); assert.equal(await an(s), false); N.stoerung = null;
  await schalter(s); await gemeldet(s, /Mitteilungen sind an/); N.stoerung = () => 'netz'; await schalter(s); await gemeldet(s, /Mitteilungen sind aus/); assert.equal(await an(s), false, 'ohne Netz trotzdem aus');
  const abo = (x) => x.evaluate(async () => !!(await (await navigator.serviceWorker.ready).pushManager.getSubscription()));
  // Antwort auf das Einschalten geht verloren: Schalter aus und auch wirklich nichts mehr angemeldet
  N.push.clear(); N.stoerung = ({ tu }) => (tu === 'push-an' ? { nachher: 'netz' } : null); await schalter(s); await gemeldet(s, /Keine Verbindung/); assert.equal(await an(s), false); assert.equal(N.push.size, 0); assert.equal(await abo(s), false); N.stoerung = null;
  // Das Handy laesst sich nicht abmelden: Der Server reicht. Scheitert beides, bleibt der Schalter ehrlich an
  await schalter(s); await gemeldet(s, /Mitteilungen sind an/); await s.evaluate(async () => { (await (await navigator.serviceWorker.ready).pushManager.getSubscription()).unsubscribe = async () => { throw new Error('Unsubscription failed'); }; });
  N.stoerung = () => 'netz'; await schalter(s); await gemeldet(s, /Ausschalten hat nicht geklappt/); assert.equal(await an(s), true); N.stoerung = null;
  await schalter(s); await gemeldet(s, /Mitteilungen sind aus/); assert.equal(await an(s), false); assert.equal(N.push.size, 0);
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
