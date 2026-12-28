/* Mitteilungen aufs Handy: auf diesem Geraet ein- und ausschalten. Was wann kommt, rechnet der Server (server/nala-mitteilungen, L.mitteilungen). */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h } = N, L = N.logik, S = N.speicher, U = N.ui;
  const M = (N.mitteilungen = {}), MERK = 'mitteilungen'; // gemerkt: {uhrzeit, fuer, am}
  let laeuft = false;
  const gemerkt = () => N.merker.lesen(MERK);
  const erlaubt = () => (typeof Notification === 'undefined' ? 'fehlt' : Notification.permission);
  M.moeglich = () => 'serviceWorker' in navigator && 'PushManager' in window && erlaubt() !== 'fehlt';
  M.an = () => M.moeglich() && erlaubt() === 'granted' && !!gemerkt();
  M.uhrzeit = () => gemerkt()?.uhrzeit || L.MORGENS;

  const fehler = (text) => Object.assign(new Error(text), { fertig: true });
  const dienst = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, nein) => setTimeout(() => nein(fehler('Die App ist noch nicht ganz geladen. Bitte gleich noch einmal versuchen.')), 10000))]);
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const passt = (abo, k) => { const da = abo.options?.applicationServerKey; return !da || String(new Uint8Array(da)) === String(k); };
  /** Beim Browser anmelden und dem Server sagen, wohin er schicken soll */
  const verbinden = async (uhrzeit, probe = false) => {
    const reg = await dienst(), k = bytes(await S.push.schluessel()); let abo = await reg.pushManager.getSubscription();
    if (abo && !passt(abo, k)) { await abo.unsubscribe(); abo = null; }
    try { abo = abo || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }); } catch (e) { console.warn(e); throw fehler('Das Handy hat die Mitteilungen nicht eingeschaltet. Bitte Internet prüfen und noch einmal versuchen.'); }
    const { endpoint, keys } = abo.toJSON();
    await S.push.an({ endpoint, keys }, uhrzeit, probe);
    N.merker.schreiben(MERK, { uhrzeit, fuer: S.sitzungskuerzel(), am: Date.now() });
  };
  /** Browser und Server abmelden. Eins von beiden genuegt, damit nichts mehr ankommt: Nur wenn beides scheitert, ist es ein Fehler. */
  const trennen = async ({ server = true } = {}) => {
    const abo = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
    if (!abo) return;
    const { endpoint } = abo, [hier, dort] = await Promise.all([abo.unsubscribe().catch((e) => { console.warn(e); return false; }), server ? S.push.aus(endpoint).then(() => true, () => false) : false]);
    if (!hier && !dort) throw fehler('Das Ausschalten hat nicht geklappt. Bitte gleich noch einmal versuchen.');
  };

  const arbeiten = async (fn) => {
    if (laeuft) return;
    laeuft = true; N.neuZeichnen();
    try { await fn(); } catch (e) { console.warn(e); U.meldung(e.message || 'Das hat nicht geklappt.', { art: 'fehler' }); } finally { laeuft = false; N.neuZeichnen(); }
  };
  M.einschalten = () => arbeiten(async () => {
    if (!M.moeglich()) throw fehler(M.warumNicht());
    // Die Frage muss direkt auf den Tipp folgen, sonst zeigt das Handy sie nicht
    const e = erlaubt() === 'granted' ? 'granted' : await Notification.requestPermission();
    if (e === 'denied') throw fehler('Mitteilungen sind für diese App gesperrt. Erlaube sie in den Einstellungen vom Handy unter „Apps“ oder „Mitteilungen“, dann klappt es hier.');
    if (e !== 'granted') return;
    try { await verbinden(M.uhrzeit(), true); } catch (x) { await trennen().catch(() => {}); throw x; } // sonst kaeme etwas an, obwohl der Schalter aus ist
    U.meldung('Mitteilungen sind an. In 30 Sekunden kommt eine zur Probe, du kannst die App so lange verlassen.');
  });
  M.ausschalten = () => arbeiten(async () => {
    await trennen();
    N.merker.schreiben(MERK, null);
    U.meldung('Mitteilungen sind aus.');
  });
  M.uhrzeitSetzen = (uhrzeit) => arbeiten(async () => { if (!L.zeitGueltig(uhrzeit)) return; await verbinden(uhrzeit); U.meldung(`Mitteilungen kommen jetzt morgens um ${uhrzeit} Uhr.`); });
  /** Beim Abmelden: auf diesem Geraet soll nichts ueber den Hund mehr erscheinen */
  M.vergessen = async () => { if (!gemerkt()) return; N.merker.schreiben(MERK, null); try { await trennen({ server: false }); } catch (e) { console.warn(e); } };
  /** Still auffrischen: nach neuer Anmeldung und einmal am Tag, weil Browser ihre Adresse ab und zu wechseln */
  M.auffrischen = async () => {
    const g = gemerkt();
    if (!g || laeuft || !navigator.onLine || !S.bereit() || !M.moeglich() || (g.fuer === S.sitzungskuerzel() && Date.now() - g.am < 864e5)) return;
    if (erlaubt() !== 'granted') { if (erlaubt() === 'denied') N.merker.schreiben(MERK, null); return; }
    laeuft = true; N.neuZeichnen(); // Schalter solange sperren, sonst ginge ein Tipp verloren
    try { await verbinden(g.uhrzeit); } catch (e) { console.warn('Mitteilungen', e.message); if (gemerkt()) N.merker.schreiben(MERK, { ...gemerkt(), fuer: S.sitzungskuerzel(), am: Date.now() - 864e5 + 6e5 }); } // in 10 Minuten wieder
    laeuft = false; N.neuZeichnen();
  };

  const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  M.warumNicht = () => (iphone() && !navigator.standalone ? 'Auf dem iPhone geht das nur in der App auf dem Startbildschirm. Tippe in Safari auf „Teilen“, dann „Zum Home-Bildschirm“, und schalte sie dort ein.' : iphone() ? 'Dafür braucht das iPhone mindestens iOS 16.4. Aktualisieren kannst du es in den Einstellungen unter „Allgemein“, „Softwareupdate“.' : 'Dieser Browser kann keine Mitteilungen anzeigen. Mit Chrome, Samsung Internet oder der App auf dem Startbildschirm klappt es.');
  const zeiten = () => { const l = Array.from({ length: 7 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`), u = M.uhrzeit(); return l.includes(u) ? l : [...l, u].sort(); };
  /** Zeile unter Mehr, Einstellungen */
  M.zeile = () => h`<li class="zeile mitteilungen">
    ${M.moeglich() ? h`<label class="schalter" for="mitteilungsschalter"><span>${N.symbol('glocke')} Mitteilungen</span><input type="checkbox" role="switch" id="mitteilungsschalter" aria-describedby="mitteilungstext" ${M.an() ? h`checked` : ''} ${laeuft ? h`disabled` : ''}></label>` : h`<b class="schalter"><span>${N.symbol('glocke')} Mitteilungen</span></b>`}
    <p class="hinweistext" id="mitteilungstext">${laeuft ? 'Einen Moment …' : M.moeglich() ? 'Für Zeckenschutz, Entwurmung, Impfungen, Termine und wenn eine Woche kein Training eingetragen ist. Gilt für dieses Handy.' : M.warumNicht()}</p>
    ${M.an() ? h`<label class="morgens" for="mitteilungszeit"><span>Morgens um</span><select id="mitteilungszeit" ${laeuft ? h`disabled` : ''}>${zeiten().map((z) => h`<option value="${z}" ${z === M.uhrzeit() ? h`selected` : ''}>${+z.slice(0, 2)}${z.endsWith(':00') ? '' : z.slice(2)} Uhr</option>`)}</select></label>` : ''}</li>`;
  document.addEventListener('change', (e) => {
    if (e.target.id === 'mitteilungsschalter') { if (e.target.checked) M.einschalten(); else M.ausschalten(); }
    if (e.target.id === 'mitteilungszeit') M.uhrzeitSetzen(e.target.value);
  });
})();
