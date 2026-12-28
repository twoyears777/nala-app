/* Bedienteile: Blaetter (Dialoge), Formulare, Meldungen mit Rueckgaengig. */
(() => {
  const N = (window.Nala = window.Nala || {});
  const { h, $, $$ } = N, L = N.logik, S = N.speicher;
  const U = (N.ui = {});
  const stapel = []; // offene Blaetter, oberstes zuletzt

  // ---------- Meldungen ----------
  let meldungUhr;
  const meldeEl = document.createElement('div');
  meldeEl.className = 'meldung'; meldeEl.setAttribute('role', 'status'); meldeEl.hidden = true;
  let meldeEnde = null;
  U.meldungZu = () => { clearTimeout(meldungUhr); meldeEl.hidden = true; const f = meldeEnde; meldeEnde = null; f?.(); };
  /** meldung('Text', {aktion:{text, fn}, art:'fehler', ende: fn wenn die Meldung verschwindet, ohne dass die Aktion benutzt wurde}) */
  U.meldung = (text, { aktion, art, ende } = {}) => {
    U.meldungZu();
    (stapel.at(-1)?.el || document.body).append(meldeEl);
    meldeEl.classList.toggle('fehler', art === 'fehler');
    N.fuelle(meldeEl, h`<span>${text}</span>${aktion && h`<button type="button">${aktion.text}</button>`}`);
    if (aktion) $('button', meldeEl).onclick = () => {
      meldeEnde = null; U.meldungZu();
      // Klappt es nicht, bleibt der Weg offen: gleich noch einmal, mit demselben Aufraeumen am Ende
      Promise.resolve().then(aktion.fn).catch((e) => U.meldung(e.message || 'Das hat nicht geklappt.', { art: 'fehler', aktion: { text: 'Noch einmal', fn: aktion.fn }, ende }));
    };
    meldeEnde = ende || null;
    meldeEl.hidden = false;
    if (art === 'fehler') N.ton('hinweis');
    meldungUhr = setTimeout(U.meldungZu, aktion || art === 'fehler' ? 8000 : Math.max(3500, String(text).length * 70));
  };

  // ---------- Zurueck-Taste ----------
  /* Solange ein Blatt offen ist, liegt ein zusaetzlicher Schritt im Verlauf. "Zurueck" verbraucht ihn und schliesst das oberste Blatt. */
  const wache = () => history.state?.nalaBlatt === true;
  const wacheAn = () => { if (!wache()) history.pushState({ nalaBlatt: true }, ''); };
  let selbst = false; // wir gehen selbst zurueck, kein Blatt schliessen
  const wacheAus = () => setTimeout(() => { if (!stapel.length && wache() && !selbst) { selbst = true; history.back(); } }, 0);
  addEventListener('popstate', () => {
    if (selbst) { selbst = false; if (stapel.length) wacheAn(); return; }
    if (!stapel.length || wache()) return;
    stapel.at(-1).zu();
    if (stapel.length) wacheAn();
  });
  /** Ort wechseln und dabei alle Blaetter schliessen, ohne einen toten Schritt im Verlauf zu lassen */
  U.gehe = (ziel) => {
    const w = wache();
    U.alleZu();
    if (w && !selbst) { history.replaceState(null, '', '#' + ziel); dispatchEvent(new HashChangeEvent('hashchange')); } else location.hash = ziel;
  };
  U.offen = () => stapel.length > 0;

  // ---------- Blaetter ----------
  /** blatt({titel, inhalt: () => html oder null (dann schliesst es sich), fuss, klasse, zu: fn, vorZu: () => bool}) -> {el, zu(), neu()} */
  U.blatt = ({ titel, inhalt, fuss, klasse = '', zu, vorZu }) => {
    if (inhalt && inhalt() === null) return null;
    const el = document.createElement('dialog'), vorher = document.activeElement, vorherK = vorher?.dataset?.k || vorher?.id;
    el.className = 'blatt ' + klasse;
    const id = 'bt-' + N.neueId();
    el.setAttribute('aria-labelledby', id);
    N.fuelle(el, h`<div class="blattrahmen"><header><h2 id="${id}">${titel}</h2><button type="button" class="rund" aria-label="Schließen" data-blatt-zu>${N.symbol('zu')}</button></header><div class="blattinhalt"></div>${fuss && h`<footer>${fuss}</footer>`}</div>`);
    const koerper = $('.blattinhalt', el);
    let geschlossen = false, letzter = null;
    const b = {
      el, koerper,
      neu() {
        if (!inhalt) return;
        const neu = inhalt();
        if (neu === null) return b.zu(true); // Eintrag gibt es nicht mehr
        const html = String(neu);
        if (html === letzter) return; // nichts geaendert: Fokus und Scrollstand bleiben
        const aktiv = document.activeElement, anker = koerper.contains(aktiv) ? aktiv.dataset.k || aktiv.id : null;
        koerper.innerHTML = letzter = html;
        if (anker) ($(`[data-k="${CSS.escape(anker)}"]`, koerper) || document.getElementById(anker))?.focus({ preventScroll: true });
      },
      zu(trotzdem = false) {
        if (geschlossen || (!trotzdem && vorZu && vorZu() === false)) return;
        geschlossen = true;
        stapel.splice(stapel.indexOf(b), 1);
        if (el.contains(meldeEl)) (stapel.at(-1)?.el || document.body).append(meldeEl);
        el.close(); el.remove();
        if (!stapel.length) { document.documentElement.classList.remove('blattoffen'); wacheAus(); }
        zu?.();
        setTimeout(() => { // Knopf von vorhin ist vielleicht neu gezeichnet oder weg: Fokus nicht verlieren
          if (document.activeElement && document.activeElement !== document.body) return;
          const wo = stapel.at(-1)?.el || document;
          const ziel = (vorher?.isConnected && vorher !== document.body && wo.contains(vorher) && vorher) || (vorherK && ($(`[data-k="${CSS.escape(vorherK)}"]`, wo) || document.getElementById(vorherK))) || (stapel.length ? $('h2', wo) : $('#ansicht'));
          if (ziel?.tagName === 'H2') ziel.setAttribute('tabindex', '-1');
          ziel?.focus({ preventScroll: true });
        }, 30);
        if (!stapel.length) N.blaetterZu?.();
      },
    };
    el.addEventListener('cancel', (e) => { if (e.target !== el) return; e.preventDefault(); b.zu(); });
    el.addEventListener('close', () => b.zu(true));
    el.addEventListener('pointerdown', (e) => { if (e.target === el) el.dataset.aussen = '1'; else delete el.dataset.aussen; });
    el.addEventListener('click', (e) => { if (e.target.closest('[data-blatt-zu]') || (e.target === el && el.dataset.aussen)) b.zu(); });
    b.neu();
    document.body.append(el);
    stapel.push(b);
    document.documentElement.classList.add('blattoffen');
    el.showModal();
    wacheAn();
    if (!meldeEl.hidden) el.append(meldeEl);
    return b;
  };
  U.blaetterNeu = () => [...stapel].forEach((b) => b.neu());
  U.alleZu = () => [...stapel].reverse().forEach((b) => b.zu(true));

  /** Rueckfrage mit mehreren Antworten: knoepfe [[wert, text, klasse]] -> wert oder null (abgebrochen) */
  U.wahl = ({ titel, text, knoepfe }) => new Promise((fertig) => {
    let antwort = null;
    const b = U.blatt({ titel, klasse: 'klein', inhalt: () => h`<p>${text}</p>`, fuss: knoepfe.map(([, t, k = ''], i) => h`<button type="button" class="knopf ${k}" data-antwort="${i}" ${i === knoepfe.length - 1 ? h`data-ja` : ''}>${t}</button>`), zu: () => fertig(antwort) });
    $$('[data-antwort]', b.el).forEach((k) => { k.onclick = () => { antwort = knoepfe[+k.dataset.antwort][0]; b.zu(); }; });
  });
  U.frage = async ({ titel, text, ja, nein = 'Abbrechen', gefahr }) => (await U.wahl({ titel, text, knoepfe: [[false, nein], [true, ja, gefahr ? 'gefahr' : 'haupt']] })) === true;

  // ---------- Bilder vom Server ----------
  /** Bild oder ruhiger Platzhalter, bis die Adresse da ist oder wenn es offline fehlt */
  const leerBild = (id, alt) => h`<span class="bildleer" role="img" aria-label="${alt}" data-wartet="${id}">${N.symbol('bild')}</span>`;
  const echtesBild = (id, alt, url) => h`<img src="${url}" alt="${alt}" data-bild="${id}" loading="lazy" decoding="async">`;
  const tausche = (el, html) => { const t = document.createElement('template'); N.fuelle(t, html); el.replaceWith(t.content); };
  N.bild = (id, alt = '') => { const u = S.dateiUrl(id); return u ? echtesBild(id, alt, u) : leerBild(id, alt); };
  /** Platzhalter fuellen, deren Adresse inzwischen da ist (auch in offenen Formularen, die nicht neu gezeichnet werden) */
  N.bilderNeu = () => $$('[data-wartet]').forEach((x) => { const u = S.dateiUrl(x.dataset.wartet); if (u && u !== x.dataset.kaputt) tausche(x, echtesBild(x.dataset.wartet, x.getAttribute('aria-label'), u)); });
  document.addEventListener('error', (e) => {
    const i = e.target;
    if (i.tagName !== 'IMG' || !i.dataset.bild) return;
    const { bild } = i.dataset, url = i.getAttribute('src'), p = i.parentElement;
    tausche(i, leerBild(bild, i.alt));
    $$('[data-wartet]', p).forEach((x) => { if (x.dataset.wartet === bild) x.dataset.kaputt = url; });
    S.dateiUrlKaputt(bild);
  }, true);

  // ---------- Formulare ----------
  /* Feld: {n, l, t:'text|lang|datum|zeit|zahl|wahl|knoepfe|schalter|zeiten|datei|fotos', pflicht, platz, hilfe, einheit, optionen:[[wert,text]], danach:(w)=>({feld: wert}) fuer Felder, die folgen; l darf (w)=>Text sein; t:'info' mit inhalt:(w)=>html zeigt nur an, vorschlaege:[...], wenn:(w)=>bool, schnell:[[text,(w)=>wert]]} */
  const feldHtml = (f, w, praefix) => {
    if (f.t === 'info') { const x = f.inhalt(w); return h`<div class="feld info" data-feld="${f.n}" role="status" ${x ? '' : h`hidden`}>${x}</div>`; }
    if (typeof f.l === 'function') f = { ...f, l: f.l(w) };
    const id = `${praefix}-${f.n}`, v = w[f.n] ?? '';
    const hilfe = f.hilfe && h`<small id="${id}-h">${f.hilfe}</small>`;
    const merk = h`aria-describedby="${f.hilfe ? `${id}-h ` : ''}${id}-f"`;
    const name = h`<label for="${id}">${f.l}${!f.pflicht && !f.stillOptional ? h` <i>freiwillig</i>` : ''}</label>`;
    const typ = { datum: 'date', zeit: 'time' }[f.t] || 'text';
    let innen;
    switch (f.t) {
      case 'lang': innen = h`${name}<textarea id="${id}" name="${f.n}" rows="3" placeholder="${f.platz || ''}" ${merk}>${v}</textarea>`; break;
      case 'wahl': innen = h`${name}<select id="${id}" name="${f.n}" ${merk}>${!f.pflicht && h`<option value="">Keine Angabe</option>`}${f.optionen.map(([a, t]) => h`<option value="${a}" ${a === v ? h`selected` : ''}>${t}</option>`)}</select>`; break;
      case 'knoepfe': innen = h`<fieldset><legend>${f.l}</legend><div class="wahlreihe">${f.optionen.map(([a, t, s], i) => h`<label class="wahl"><input type="radio" id="${id}-${i}" name="${f.n}" value="${a}" ${merk} ${String(a) === String(v) ? h`checked` : ''}><span>${s && N.symbol(s)}${t}</span></label>`)}</div></fieldset>`; break;
      case 'schalter': innen = h`<label class="schalter" for="${id}"><span>${f.l}</span><input type="checkbox" role="switch" id="${id}" name="${f.n}" ${v ? h`checked` : ''} ${merk}></label>`; break;
      case 'zeiten': innen = h`<fieldset><legend>${f.l}</legend><div class="zeiten" data-zeiten="${f.n}">${(w[f.n] || []).map((z, i) => h`<span class="zeitfeld"><input type="time" id="${id}-${i}" value="${z}" aria-label="Uhrzeit ${i + 1}" ${merk}><button type="button" class="rund klein" data-zeit-weg="${i}" aria-label="Uhrzeit ${i + 1} entfernen">${N.symbol('zu')}</button></span>`)}<button type="button" class="knopf" data-zeit-dazu>${N.symbol('plus')} Uhrzeit</button></div></fieldset>`; break;
      case 'datei': case 'fotos': {
        const ids = f.t === 'fotos' ? w[f.n] || [] : v ? [v] : [];
        innen = h`<div class="dateifeld"><span class="feldname">${f.l} <i>freiwillig</i></span>${ids.map((d) => h`<span class="anhang">${f.t === 'fotos' || String(w.typ || f.bild || '').startsWith('image') ? N.bild(d, 'Ausgewähltes Foto') : N.symbol('datei')}<button type="button" class="rund klein" data-datei-weg="${f.n}" data-datei="${d}" aria-label="Datei entfernen">${N.symbol('zu')}</button></span>`)}
          ${f.t === 'fotos' && ids.length >= (f.max || L.MAX_FOTOS) ? h`<small>Mehr als ${f.max || L.MAX_FOTOS} Fotos passen nicht hinein.</small>` : h`<label class="knopf" for="${id}">${N.symbol('bild')} ${f.t === 'fotos' ? 'Fotos hinzufügen' : ids.length ? 'Ersetzen' : 'Auswählen'}</label><input class="unsichtbar" type="file" id="${id}" data-dateifeld="${f.n}" accept="${f.nur || 'image/*'}" ${f.t === 'fotos' ? h`multiple` : ''}>`}</div>`; break;
      }
      default: innen = h`${name}<span class="eingabe"><input type="${typ}" id="${id}" name="${f.n}" value="${f.t === 'zahl' && typeof v === 'number' ? (f.geld ? v.toFixed(2) : String(v)).replace('.', ',') : v}" placeholder="${f.platz || ''}" ${f.t === 'zahl' ? h`inputmode="decimal"` : f.t === 'tel' ? h`inputmode="tel"` : ''} autocomplete="off" ${merk}>${f.einheit && h`<b>${f.einheit}</b>`}</span>`;
    }
    return h`<div class="feld ${f.halb ? 'halb' : ''}" data-feld="${f.n}" ${f.wenn && !f.wenn(w) ? h`hidden` : ''}>${innen}${hilfe}
      ${f.vorschlaege && h`<div class="vorschlaege">${f.vorschlaege.map((x) => h`<button type="button" data-vorschlag="${f.n}" data-wert="${x}">${x}</button>`)}</div>`}
      ${f.schnell && h`<div class="vorschlaege">${f.schnell.map(([t], i) => h`<button type="button" data-schnell="${f.n}" data-nr="${i}">${t}</button>`)}</div>`}
      <p class="feldfehler" id="${id}-f" hidden></p></div>`;
  };

  U.offenesFormular = null; // {typ, id, werte} fuer den Entwurf
  const entwurfMerken = () => {
    const o = U.offenesFormular;
    N.merker.schreiben('entwurf', o && o.beruehrt ? { typ: o.typ, id: o.id, neu: o.neu, werte: o.werte, urspr: o.urspr, am: Date.now() } : null);
  };
  U.entwurfMerken = entwurfMerken;
  const gleich = (a, b) => { const n = (x) => (x === undefined || x === null || x === false || (Array.isArray(x) && !x.length) ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x)); return n(a) === n(b); };
  /**
   * formular({typ, id, sammlung, titel, felder, werte, urspr, speichern: async (werte, geaendert, alsNeu)=>void, loeschen: async ()=>false?, knopf, beruehrt})
   * urspr = Stand beim ersten Oeffnen; geaendert enthaelt nur die Felder, die davon abweichen.
   * speichern bekommt nur gueltige Werte. sammlung liefert die erlaubten Textlaengen. Wirft es, bleibt das Formular offen und zeigt die Meldung.
   */
  U.formular = (o) => {
    U.offenesFormular?.blatt.zu();
    if (U.offenesFormular) return null;
    const w = { ...o.werte }, praefix = `f-${o.typ}`;
    // Nach "Weiter bearbeiten" oder als Entwurf wieder da: schon Hochgeladenes gehoert weiter zu diesem Formular
    const neueDateien = new Set(o.neueDateien);
    if (o.beruehrt && o.urspr) for (const f of o.felder) if (f.t === 'datei' || f.t === 'fotos') [w[f.n]].flat().forEach((d) => { if (d && ![o.urspr[f.n]].flat().includes(d)) neueDateien.add(d); });
    let laeuft = false, gespeichert = false;
    const zustand = { typ: o.typ, id: o.id || null, neu: o.neu, werte: w, beruehrt: !!o.beruehrt, urspr: o.urspr || { ...o.werte } };
    const laenge = (n) => { const x = L.SCHEMA[o.sammlung]?.[n]; return x?.t === 'text' ? x.max : null; };
    let laedt = null; // laufendes Hochladen
    const knopfText = (t) => { const k = $('[type=submit]', b.el); k.disabled = !!t; k.textContent = t || o.knopf || 'Speichern'; };
    const b = U.blatt({
      titel: o.titel, klasse: 'formular',
      fuss: h`${o.loeschen && h`<button type="button" class="knopf rot" data-loeschen>${N.symbol('muell')} Löschen</button>`}<button type="submit" form="${praefix}" class="knopf haupt">${o.knopf || 'Speichern'}</button>`,
      vorZu: () => !laeuft,
      zu: () => {
        clearTimeout(zustand.uhr);
        laedt?.abort();
        U.offenesFormular = null;
        if (zustand.behalten) return; // Sitzung zu Ende: der Entwurf wartet auf die Anmeldung
        entwurfMerken();
        if (gespeichert) return;
        const weg = () => neueDateien.forEach((d) => S.dateiWeg(d));
        if (zustand.beruehrt) U.meldung('Nicht gespeichert.', { aktion: { text: 'Weiter bearbeiten', fn: () => U.formular({ ...o, werte: w, urspr: zustand.urspr, beruehrt: true, neueDateien }) }, ende: weg });
        else weg();
      },
    });
    zustand.blatt = b; U.offenesFormular = zustand;
    const form = document.createElement('form');
    form.id = praefix; form.noValidate = true;
    b.koerper.append(form);
    const zeichnen = (n) => { // einzelnes Feld neu zeichnen, die anderen behalten Fokus und Inhalt
      const f = o.felder.find((x) => x.n === n), t = document.createElement('template');
      N.fuelle(t, feldHtml(f, w, praefix));
      $(`[data-feld="${n}"]`, form).replaceWith(t.content.firstElementChild);
    };
    // Mit der Tastatur im Feld bleiben. Am Handy nicht, sonst springt die Bildschirmtastatur auf.
    const hin = (n) => { if (matchMedia('(pointer:fine)').matches) $$('input,select,textarea', $(`[data-feld="${n}"]`, form)).at(-1)?.focus(); };
    N.fuelle(form, h`${o.hinweis && h`<p class="hinweistext">${o.hinweis}</p>`}<div class="felder">${o.felder.map((f) => feldHtml(f, w, praefix))}</div>`);
    const sichtbar = () => o.felder.forEach((f) => { if (f.wenn) $(`[data-feld="${f.n}"]`, form).hidden = !f.wenn(w); });
    const beruehrt = () => { zustand.beruehrt = true; sichtbar(); clearTimeout(zustand.uhr); zustand.uhr = setTimeout(() => { if (U.offenesFormular === zustand) entwurfMerken(); }, 300); };
    const zuLang = (max, n) => `Höchstens ${L.zahlText(max, 0)} Zeichen, das sind ${L.zahlText(n, 0)}.`;
    const fehlerWeg = (n) => { const p = document.getElementById(`${praefix}-${n}-f`); if (p) { p.hidden = true; $$('[aria-invalid]', p.parentElement).forEach((x) => x.removeAttribute('aria-invalid')); } };
    const fehlerAn = (n, text) => {
      const p = document.getElementById(`${praefix}-${n}-f`); p.textContent = text; p.hidden = false;
      const e = $('input,select,textarea', p.parentElement) || $('button', p.parentElement); e?.setAttribute('aria-invalid', 'true'); return e;
    };
    const folgen = (n) => { const neu = o.felder.find((x) => x.n === n)?.danach?.(w) || {}; for (const [k, v] of Object.entries(neu)) { w[k] = v; zeichnen(k); } };
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.type === 'file') return;
      const z = el.closest('[data-zeiten]');
      if (z) { w[z.dataset.zeiten] = $$('input', z).map((x) => x.value); fehlerWeg(z.dataset.zeiten); return beruehrt(); }
      if (!el.name) return;
      w[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      fehlerWeg(el.name);
      const max = laenge(el.name);
      if (max && el.value.trim().length > max) fehlerAn(el.name, zuLang(max, el.value.trim().length));
      folgen(el.name);
      beruehrt();
    });
    form.addEventListener('change', async (e) => {
      const n = e.target.dataset?.dateifeld;
      if (!n) return;
      const f = o.felder.find((x) => x.n === n); let dateien = [...e.target.files];
      if (!dateien.length || laedt) return;
      const max = f.max || L.MAX_FOTOS;
      if (f.t === 'fotos' && (w[n] || []).length + dateien.length > max) { dateien = dateien.slice(0, max - (w[n] || []).length); U.meldung(`Höchstens ${max} Fotos je Eintrag. Es kommen nur die ersten ${dateien.length} dazu.`); }
      const halt = (laedt = new AbortController());
      const p = document.createElement('p'); p.className = 'ladezeile'; p.setAttribute('role', 'status');
      N.fuelle(p, h`<span>Lädt hoch …</span><button type="button" class="textknopf">Abbrechen</button>`);
      $('button', p).onclick = () => halt.abort();
      e.target.closest('.dateifeld').append(p); e.target.disabled = true; knopfText('Lädt hoch …');
      const abbruch = new Promise((_, nein) => halt.signal.addEventListener('abort', () => nein(new S.Fehler('Hochladen abgebrochen.', 'abgebrochen'))));
      try {
        for (const [i, d] of dateien.entries()) {
          const vor = dateien.length > 1 ? `Foto ${i + 1} von ${dateien.length}: ` : '';
          const lauf = S.hochladen(d, { signal: halt.signal, fortschritt: (x) => { $('span', p).textContent = `${vor}${Math.round(x * 100)} %`; } });
          lauf.then((r) => { if (halt.signal.aborted) S.dateiWeg(r.id); }, () => {}); // kam nach dem Abbrechen noch an
          const r = await Promise.race([lauf, abbruch]); neueDateien.add(r.id);
          if (f.t === 'fotos') w[n] = [...(w[n] || []), r.id]; else { w[n] = r.id; if (f.typfeld) w[f.typfeld] = r.typ; }
        }
      } catch (err) { if (U.offenesFormular === zustand) U.meldung(err.message, { art: err.code === 'abgebrochen' ? undefined : 'fehler' }); }
      laedt = null;
      if (U.offenesFormular !== zustand) return;
      knopfText('');
      zeichnen(n); beruehrt();
    });
    form.addEventListener('click', (e) => {
      const k = e.target.closest('button'); if (!k) return;
      const d = k.dataset, zf = k.closest('[data-zeiten]')?.dataset.zeiten;
      if (d.vorschlag) { w[d.vorschlag] = d.wert; zeichnen(d.vorschlag); folgen(d.vorschlag); hin(d.vorschlag); }
      else if (d.schnell) { const v = o.felder.find((x) => x.n === d.schnell).schnell[+d.nr][1](w); if (!v) return; w[d.schnell] = v; zeichnen(d.schnell); hin(d.schnell); }
      else if ('zeitDazu' in d) { const l = w[zf] || []; w[zf] = [...l, ['08:00', '18:00', '13:00', '22:00', '10:00', '15:00', '20:00'].find((z) => !l.includes(z)) || '']; zeichnen(zf); hin(zf); }
      else if (d.zeitWeg) { w[zf] = w[zf].filter((_, i) => i !== +d.zeitWeg); zeichnen(zf); }
      else if (d.dateiWeg) { const n = d.dateiWeg; w[n] = Array.isArray(w[n]) ? w[n].filter((x) => x !== d.datei) : ''; zeichnen(n); }
      else return;
      beruehrt();
    });
    let alsNeu = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (laeuft || laedt) return;
      const aus = {}; let erster = null, falsch = false;
      for (const f of o.felder) {
        fehlerWeg(f.n);
        if (f.t === 'info' || (f.wenn && !f.wenn(w))) continue;
        let v = typeof w[f.n] === 'string' ? w[f.n].trim() : w[f.n], text = '';
        if (f.t === 'zahl' && v !== '' && v !== undefined && v !== null) {
          const z = f.geld ? L.geld(v) : L.zahl(v);
          if (z === null) text = 'Bitte eine Zahl eingeben, zum Beispiel 12,5.';
          else if ((f.min !== undefined && z < f.min) || (f.max !== undefined && z > f.max)) text = `Möglich sind Werte von ${L.zahlText(f.min, 2)} bis ${L.zahlText(f.max, 2)}.`;
          else if (f.ganz && !Number.isInteger(z)) text = 'Bitte eine ganze Zahl eingeben.';
          v = z;
        }
        const max = laenge(f.n), feld = document.getElementById(`${praefix}-${f.n}`);
        if (max && typeof v === 'string' && v.length > max) text = zuLang(max, v.length);
        // Halb eingetippt: der Browser liefert dann einen leeren Wert, die Angabe ginge still verloren
        if (feld?.validity?.badInput) text = f.t === 'zeit' ? 'Die Uhrzeit ist nicht vollständig.' : 'Das Datum ist nicht vollständig.';
        if (f.t === 'zeiten' && $$('input', $(`[data-feld="${f.n}"]`, form)).some((x) => x.validity.badInput)) text = 'Eine Uhrzeit ist nicht vollständig.';
        if (f.t === 'datum' && v && !L.datumGueltig(v)) text = 'Dieses Datum gibt es nicht.';
        if (!text && f.t === 'zeiten' && !(v || []).filter(L.zeitGueltig).length) text = 'Mindestens eine Uhrzeit wird gebraucht.';
        if (!text && f.t === 'zeiten' && new Set(v).size < v.length) text = 'Eine Uhrzeit steht doppelt da.';
        if (!text && f.pflicht && (v === '' || v === undefined || v === null)) text = f.t === 'datum' ? 'Bitte ein Datum wählen.' : 'Bitte ausfüllen.';
        if (!text && f.pruefe) text = f.pruefe(v, w) || '';
        if (text) { falsch = true; const el = fehlerAn(f.n, text); erster = erster || el; }
        aus[f.n] = v;
      }
      if (falsch) { erster?.focus(); return; }
      laeuft = true; knopfText(o.arbeit || 'Speichert …');
      const geaendert = Object.fromEntries(Object.entries(aus).filter(([k, v]) => !gleich(v, zustand.urspr[k])));
      try {
        await o.speichern(aus, geaendert, alsNeu);
        laeuft = false; gespeichert = true; b.zu(true);
        const benutzt = new Set(Object.values(aus).flat());
        neueDateien.forEach((d) => { if (!benutzt.has(d)) S.dateiWeg(d); });
        // Ersetzte oder entfernte Dateien aufraeumen
        for (const f of o.felder) if (f.t === 'datei' || f.t === 'fotos') [o.werte?.[f.n]].flat().forEach((d) => { if (d && !benutzt.has(d)) setTimeout(() => S.dateiWeg(d), 1500); });
      } catch (err) {
        laeuft = false; knopfText('');
        U.meldung(err.message || 'Speichern hat nicht geklappt.', { art: 'fehler', aktion: err.code === 'geloescht' ? { text: 'Als neuen Eintrag speichern', fn: () => { alsNeu = true; form.requestSubmit(); } } : undefined });
      }
    });
    if (o.loeschen) $('[data-loeschen]', b.el).onclick = async () => {
      if (laeuft) return; laeuft = true;
      try { const r = await o.loeschen(); laeuft = false; if (r === false) return; gespeichert = true; b.zu(true); } catch (err) { laeuft = false; U.meldung(err.message, { art: 'fehler' }); }
    };
    const start = o.fokus && document.getElementById(`${praefix}-${o.fokus}`);
    if (start && matchMedia('(pointer:fine)').matches) start.focus(); else $('h2', b.el).setAttribute('tabindex', '-1'), $('h2', b.el).focus();
    return b;
  };

  // ---------- Bausteine ----------
  /** Zeile: Symbol, Titel, Untertitel, rechts etwas; oeffnet per data-tu */
  U.zeile = ({ symbol, titel, unter, rechts, tu, daten = {}, klasse = '', vorn }) => h`<li class="zeile ${klasse}">${vorn}<button type="button" class="zeilenknopf" data-tu="${tu}" ${Object.entries(daten).map(([k, v]) => h`data-${k}="${v}" `)} data-k="${tu}-${Object.values(daten).join('-')}">${symbol && h`<span class="zsym">${N.symbol(symbol)}</span>`}<span class="ztext"><b>${titel}</b>${unter && h`<small>${unter}</small>`}</span>${rechts !== undefined && rechts !== null && h`<span class="zrechts">${rechts}</span>`}</button></li>`;
  U.leer = ({ symbol, titel, text, tu, daten = {}, knopf }) => h`<div class="leer">${N.symbol(symbol)}<b>${titel}</b><p>${text}</p>${knopf && h`<button type="button" class="knopf haupt" data-tu="${tu}" ${Object.entries(daten).map(([k, v]) => h`data-${k}="${v}" `)}>${knopf}</button>`}</div>`;
})();
