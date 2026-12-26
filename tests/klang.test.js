/*
 * Tests für js/klang.js. Aufruf: node tests/klang.test.js
 * Braucht Playwright mit Chromium. Misst jeden Klang per OfflineAudioContext und prüft das Verhalten im Browser.
 */
'use strict';
const path = require('path');
const { chromium } = require('playwright');

const SKRIPT = path.join(__dirname, '..', 'js', 'klang.js');
const NAMEN = ['tippen', 'streicheln', 'freude', 'erledigt', 'gespeichert', 'geloescht', 'hinweis'];
let fehler = 0;

function pruefe(text, ok, zusatz) {
  if (!ok) fehler++;
  console.log((ok ? 'ok      ' : 'FEHLER  ') + text + (!ok && zusatz !== undefined ? '  -> ' + JSON.stringify(zusatz) : ''));
}
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/** Läuft vor klang.js: zählt Kontexte, Quellen und Trennungen, macht Tab und Aktivierung steuerbar. */
function beobachten(vorgabe) {
  const z = window.zaehler = { kontexte: [], quellen: 0, getrennt: 0, angelegt: 0, hidden: false, aktiv: true, fehler: [] };
  window.addEventListener('error', (e) => z.fehler.push(e.message));
  window.addEventListener('unhandledrejection', (e) => z.fehler.push(String(e.reason)));
  Object.defineProperty(document, 'hidden', { get: () => z.hidden });
  Object.defineProperty(navigator, 'userActivation', { get: () => ({ hasBeenActive: z.aktiv }) });
  const Echt = window.AudioContext;
  window.AudioContext = class extends Echt {
    constructor() { super(); z.kontexte.push(this); }
  };
  ['createGain', 'createOscillator', 'createBufferSource', 'createBiquadFilter'].forEach((m) => {
    const alt = BaseAudioContext.prototype[m];
    BaseAudioContext.prototype[m] = function () { z.angelegt++; return alt.call(this); };
  });
  const start = AudioScheduledSourceNode.prototype.start;
  AudioScheduledSourceNode.prototype.start = function (...a) { z.quellen++; return start.apply(this, a); };
  const puffStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { z.quellen++; return puffStart.apply(this, a); };
  const trennen = AudioNode.prototype.disconnect;
  AudioNode.prototype.disconnect = function (...a) { z.getrennt++; return trennen.apply(this, a); };

  if (vorgabe === 'ohneAudio') { delete window.AudioContext; window.AudioContext = undefined; window.webkitAudioContext = undefined; }
  if (vorgabe === 'audioWirft') window.AudioContext = function () { throw new Error('gesperrt'); };
  if (vorgabe === 'ohneSpeicher') Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } });
}

/** Läuft im Browser: berechnet einen Klang und misst ihn. */
async function messen({ name, rate, mal }) {
  const p = Nala.klang._pruefung;
  const beginn = 0.05;
  const ctx = new OfflineAudioContext(1, rate * 1.2, rate);
  const aus = p.ausgangBauen(ctx);
  let ende = 0;
  for (let i = 0; i < mal; i++) ende = Math.max(ende, p.bauen(ctx, aus, name, beginn).ende);
  const d = (await ctx.startRendering()).getChannelData(0);
  let spitze = 0, nan = 0, quadrat = 0, erster = -1, letzter = 0, sprung = 0, nachEnde = 0, vorBeginn = 0;
  const e = Math.ceil(ende * rate), b = Math.floor(beginn * rate);
  for (let i = 0; i < d.length; i++) {
    if (!Number.isFinite(d[i])) { nan++; continue; }
    const a = Math.abs(d[i]);
    spitze = Math.max(spitze, a);
    quadrat += d[i] * d[i];
    if (a > 0.001) { if (erster < 0) erster = i; letzter = i; }
    if (i) sprung = Math.max(sprung, Math.abs(d[i] - d[i - 1]));
    if (i > e + rate * 0.02) nachEnde = Math.max(nachEnde, a);
    if (i < b) vorBeginn = Math.max(vorBeginn, a);
  }
  // Pegel der letzten 5 ms: ein Abbruch mitten im Ton fiele hier auf
  let schluss = 0;
  for (let i = e - Math.round(rate * 0.005); i < e; i++) schluss = Math.max(schluss, Math.abs(d[i]));
  // Grobes Spektrum (DFT in 50-Hz-Schritten) für Schwerpunkt und Anteil über 5 kHz
  let summe = 0, gewichtet = 0, hoch = 0;
  for (let f = 50; f < 12000; f += 50) {
    let re = 0, im = 0;
    const w = 2 * Math.PI * f / rate;
    for (let i = b; i < e; i++) { re += d[i] * Math.cos(w * i); im += d[i] * Math.sin(w * i); }
    const k = re * re + im * im;
    summe += k; gewichtet += k * f; if (f > 5000) hoch += k;
  }
  return {
    spitze, nan, sprung, nachEnde, vorBeginn, schluss,
    planMs: (ende - beginn) * 1000, hoerbarMs: (letzter - erster) / rate * 1000,
    effektiv: Math.sqrt(quadrat / Math.max(1, letzter - erster)),
    schwerpunkt: gewichtet / summe, hoch: hoch / summe * 100
  };
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  async function seite(vorgabe, umgebung) {
    const u = umgebung || await browser.newContext();
    const s = await u.newPage();
    await s.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Klangtest</title>' }));
    await s.addInitScript(beobachten, vorgabe);
    await s.goto('http://nala.test/');
    await s.addScriptTag({ path: SKRIPT });
    return s;
  }
  const alleSpielen = (s) => s.evaluate((n) => {
    try { n.concat('gibtsnicht', 'toString', undefined, null, {}).forEach((x) => Nala.klang.spiele(x)); return true; } catch (e) { return String(e); }
  }, NAMEN);
  const db = (x) => (20 * Math.log10(x)).toFixed(1);

  // ---------- Messung je Klang
  let s = await seite();
  pruefe('genau die sieben Namen', await s.evaluate((n) => Nala.klang._pruefung.namen.join() === n.join(), NAMEN));
  const tabelle = [];
  for (const name of NAMEN) {
    const laeufe = [];
    // Zufall im Klang: mehrfach messen, das jeweils Schlechteste zählt; 44,1 und 48 kHz
    for (let i = 0; i < 6; i++) laeufe.push(await s.evaluate(messen, { name, rate: i % 2 ? 44100 : 48000, mal: 1 }));
    const m = {};
    Object.keys(laeufe[0]).forEach((k) => { m[k] = Math.max(...laeufe.map((l) => l[k])); });
    const leiseste = Math.min(...laeufe.map((l) => l.spitze));
    pruefe(name + ': keine NaN', m.nan === 0, m.nan);
    pruefe(name + ': hörbar, aber leise (Spitze 0,02 bis 0,2)', leiseste > 0.02 && m.spitze < 0.2, [leiseste, m.spitze]);
    pruefe(name + ': kurz', m.planMs <= (name === 'freude' ? 500 : 400), m.planMs);
    pruefe(name + ': klingt sauber aus', m.schluss < 0.0005 && m.nachEnde < 1e-5 && m.vorBeginn === 0, [m.schluss, m.nachEnde, m.vorBeginn]);
    pruefe(name + ': keine Sprünge im Signal', m.sprung < 0.06, m.sprung);
    pruefe(name + ': warm (unter 1 % Energie über 5 kHz)', m.hoch < 1, m.hoch);
    tabelle.push({ Klang: name, Spitze: m.spitze.toFixed(3), 'Spitze dBFS': db(m.spitze), 'Mittel dBFS': db(m.effektiv),
      'Dauer ms': Math.round(m.planMs), 'hörbar ms': Math.round(m.hoerbarMs), 'Schwerpunkt Hz': Math.round(m.schwerpunkt), '>5 kHz %': m.hoch.toFixed(2) });
    const viele = await s.evaluate(messen, { name, rate: 48000, mal: 25 });
    pruefe(name + ': 25-fach überlagert bleibt unter 0,33', viele.spitze <= 0.33, viele.spitze);
  }

  // ---------- Abspielen im echten Kontext
  s = await seite();
  pruefe('Kontext entsteht nicht beim Laden', await s.evaluate(() => zaehler.kontexte.length) === 0);
  await s.evaluate(() => { zaehler.aktiv = false; Nala.klang.spiele('tippen'); });
  pruefe('ohne Nutzeraktion kein Kontext', await s.evaluate(() => zaehler.kontexte.length) === 0);
  await s.evaluate(() => { zaehler.aktiv = true; Nala.klang.spiele('gespeichert'); });
  await warte(700);
  let z = await s.evaluate(() => ({ k: zaehler.kontexte.length, q: zaehler.quellen, a: zaehler.angelegt, g: zaehler.getrennt, f: zaehler.fehler }));
  pruefe('erster Klang erklingt, ein Kontext', z.k === 1 && z.q > 0 && z.f.length === 0, z);
  pruefe('alle Knoten freigegeben (bis auf den Hauptregler)', z.a - 1 === z.g, z);

  // Drosselung
  const vorher = z.q;
  const proKlang = vorher; // Quellen je "gespeichert"
  await s.evaluate(() => { for (let i = 0; i < 100; i++) Nala.klang.spiele('gespeichert'); });
  await warte(500);
  pruefe('100 Auslösungen auf einmal ergeben einen Klang', await s.evaluate(() => zaehler.quellen) - vorher === proKlang);
  const spitzeStimmen = await s.evaluate(async (n) => {
    const q = zaehler.kontexte.length; n.forEach((x) => Nala.klang.spiele(x));
    await new Promise((r) => setTimeout(r, 900));
    return { kontexte: zaehler.kontexte.length === q, frei: zaehler.angelegt - 1 === zaehler.getrennt };
  }, NAMEN);
  pruefe('alle sieben zugleich: selber Kontext, danach alles frei', spitzeStimmen.kontexte && spitzeStimmen.frei, spitzeStimmen);

  // Versteckter Tab
  await s.evaluate(() => { zaehler.hidden = true; document.dispatchEvent(new Event('visibilitychange')); });
  let q = await s.evaluate(() => zaehler.quellen);
  await alleSpielen(s);
  await warte(900);
  pruefe('versteckter Tab: still', await s.evaluate(() => zaehler.quellen) === q);
  pruefe('versteckter Tab: Kontext schläft', await s.evaluate(() => zaehler.kontexte[0].state) === 'suspended');
  await s.evaluate(() => { zaehler.hidden = false; Nala.klang.spiele('erledigt'); });
  await warte(400);
  pruefe('wieder sichtbar: Kontext wacht auf und spielt', await s.evaluate((v) => zaehler.kontexte[0].state === 'running' && zaehler.quellen > v, q));

  // iOS-Zustände, nachgestellt
  await s.evaluate(async () => {
    const k = zaehler.kontexte[0]; await k.suspend();
    let zustand = 'interrupted'; zaehler.aufgeweckt = 0;
    Object.defineProperty(k, 'state', { configurable: true, get: () => zustand });
    const alt = k.resume.bind(k);
    k.resume = () => { zaehler.aufgeweckt++; return alt().then(() => { zustand = 'running'; }); };
    zaehler.vor = zaehler.quellen; Nala.klang.spiele('freude');
  });
  await warte(300);
  pruefe("'interrupted' wird aufgeweckt und spielt", await s.evaluate(() => zaehler.aufgeweckt === 1 && zaehler.quellen > zaehler.vor));
  await s.evaluate(() => {
    const k = zaehler.kontexte[0];
    Object.defineProperty(k, 'state', { configurable: true, get: () => 'suspended' });
    k.resume = () => Promise.reject(new Error('NotAllowedError'));
    zaehler.vor = zaehler.quellen; Nala.klang.spiele('hinweis');
  });
  await warte(100);
  pruefe('abgelehntes Aufwecken: still, kein Fehler', await s.evaluate(() => zaehler.quellen === zaehler.vor && zaehler.fehler.length === 0));
  await s.evaluate(() => {
    const k = zaehler.kontexte[0]; let zustand = 'suspended';
    Object.defineProperty(k, 'state', { configurable: true, get: () => zustand });
    k.resume = () => new Promise((r) => setTimeout(() => { zustand = 'running'; r(); }, 500));
    Nala.klang.spiele('geloescht');
  });
  await warte(800);
  pruefe('zu spätes Aufwecken: kein verspäteter Klang', await s.evaluate(() => zaehler.quellen === zaehler.vor));
  await s.evaluate(() => {
    const k = zaehler.kontexte[0]; const fest = k.currentTime;
    Object.defineProperty(k, 'state', { configurable: true, get: () => 'running' });
    Object.defineProperty(k, 'currentTime', { get: () => fest });
    Nala.klang.spiele('erledigt');
  });
  await warte(1200);
  await s.evaluate(() => Nala.klang.spiele('erledigt'));
  pruefe('hängender Kontext wird ersetzt', await s.evaluate(() => zaehler.kontexte.length) === 2);

  // ---------- Aus-Schalter und Merken
  const umgebung = await browser.newContext();
  s = await seite(null, umgebung);
  pruefe('Standard ist an', await s.evaluate(() => Nala.klang.an) === true);
  await s.evaluate(() => Nala.klang.setzen(false));
  await alleSpielen(s);
  pruefe('ausgeschaltet: still, nicht einmal ein Kontext', await s.evaluate(() => Nala.klang.an === false && zaehler.kontexte.length === 0));
  s = await seite(null, umgebung);
  pruefe('Aus bleibt nach Neuladen gemerkt', await s.evaluate(() => Nala.klang.an) === false);
  await s.evaluate(() => { Nala.klang.an = true; });
  s = await seite(null, umgebung);
  pruefe('An bleibt nach Neuladen gemerkt', await s.evaluate(() => Nala.klang.an) === true);
  await s.evaluate(async () => {
    Nala.klang.spiele('tippen'); await new Promise((r) => setTimeout(r, 200));
    const k = zaehler.kontexte[0]; zaehler.vor = zaehler.quellen;
    await k.suspend(); Nala.klang.spiele('freude'); Nala.klang.setzen(false);
  });
  await warte(300);
  pruefe('Ausschalten verwirft einen wartenden Klang', await s.evaluate(() => zaehler.quellen === zaehler.vor));

  // ---------- Fehlende Technik
  for (const v of ['ohneAudio', 'audioWirft', 'ohneSpeicher']) {
    s = await seite(v);
    const r = await alleSpielen(s);
    const schalter = await s.evaluate(() => { Nala.klang.setzen(false); const a = Nala.klang.an; Nala.klang.setzen(true); return a === false && Nala.klang.an === true; });
    await warte(100);
    const f = await s.evaluate(() => zaehler.fehler);
    pruefe(v + ': wirft nie, Schalter geht trotzdem', r === true && schalter && f.length === 0, [r, schalter, f]);
  }

  await browser.close();
  console.table(tabelle);
  console.log(fehler ? fehler + ' Prüfung(en) fehlgeschlagen' : 'Alle Prüfungen bestanden');
  process.exit(fehler ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
