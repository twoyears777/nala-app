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
    if (aktion) $('button', meldeEl).onclick = () => { meldeEnde = null; U.meldungZu(); Promise.resolve().then(aktion.fn).catch((e) => U.meldung(e.message, { art: 'fehler' })); };
    meldeEnde = ende || null;
    meldeEl.hidden = false;
    if (art === 'fehler') N.ton('hinweis');
    meldungUhr = setTimeout(U.meldungZu, aktion || art === 'fehler' ? 8000 : 3500);
  };

  // ---------- Blaetter ----------
  /** blatt({titel, inhalt: () => html, fuss, klasse, zu: fn, vorZu: () => bool}) -> {el, zu(), neu()} */
  U.blatt = ({ titel, inhalt, fuss, klasse = '', zu, vorZu }) => {
    const el = document.createElement('dialog');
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
        const html = String(inhalt());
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
        if (!stapel.length) document.documentElement.classList.remove('blattoffen');
        zu?.();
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
    if (!meldeEl.hidden) el.append(meldeEl);
    return b;
  };
  U.blaetterNeu = () => [...stapel].forEach((b) => b.neu());
  U.alleZu = () => [...stapel].reverse().forEach((b) => b.zu(true));

  U.frage = ({ titel, text, ja, nein = 'Abbrechen', gefahr }) => new Promise((fertig) => {
    let antwort = false;
    const b = U.blatt({ titel, klasse: 'klein', inhalt: () => h`<p>${text}</p>`, fuss: h`<button type="button" class="knopf" data-nein>${nein}</button><button type="button" class="knopf ${gefahr ? 'gefahr' : 'haupt'}" data-ja>${ja}</button>`, zu: () => fertig(antwort) });
    $('[data-nein]', b.el).onclick = () => b.zu();
    $('[data-ja]', b.el).onclick = () => { antwort = true; b.zu(); };
  });

  // ---------- Formulare ----------
  /* Feld: {n, l, t:'text|lang|datum|zeit|zahl|wahl|knoepfe|schalter|zeiten|datei|fotos', pflicht, platz, hilfe, einheit, optionen:[[wert,text]], vorschlaege:[...], wenn:(w)=>bool, schnell:[[text,(w)=>wert]]} */
  const feldHtml = (f, w, praefix) => {
    const id = `${praefix}-${f.n}`, v = w[f.n] ?? '';
    const hilfe = f.hilfe && h`<small id="${id}-h">${f.hilfe}</small>`;
    const merk = f.hilfe ? h`aria-describedby="${id}-h"` : '';
    const name = h`<label for="${id}">${f.l}${!f.pflicht && !f.stillOptional ? h` <i>freiwillig</i>` : ''}</label>`;
    const typ = { datum: 'date', zeit: 'time' }[f.t] || 'text';
    let innen;
    switch (f.t) {
      case 'lang': innen = h`${name}<textarea id="${id}" name="${f.n}" rows="3" placeholder="${f.platz || ''}" ${merk}>${v}</textarea>`; break;
      case 'wahl': innen = h`${name}<select id="${id}" name="${f.n}" ${merk}>${!f.pflicht && h`<option value="">Keine Angabe</option>`}${f.optionen.map(([a, t]) => h`<option value="${a}" ${a === v ? h`selected` : ''}>${t}</option>`)}</select>`; break;
      case 'knoepfe': innen = h`<fieldset><legend>${f.l}</legend><div class="wahlreihe">${f.optionen.map(([a, t, s], i) => h`<label class="wahl"><input type="radio" id="${id}-${i}" name="${f.n}" value="${a}" ${String(a) === String(v) ? h`checked` : ''}><span>${s && N.symbol(s)}${t}</span></label>`)}</div></fieldset>`; break;
      case 'schalter': innen = h`<label class="schalter" for="${id}"><span>${f.l}</span><input type="checkbox" role="switch" id="${id}" name="${f.n}" ${v ? h`checked` : ''} ${merk}></label>`; break;
      case 'zeiten': innen = h`<fieldset><legend>${f.l}</legend><div class="zeiten" data-zeiten="${f.n}">${(w[f.n] || []).map((z, i) => h`<span class="zeitfeld"><input type="time" id="${id}-${i}" value="${z}" aria-label="Uhrzeit ${i + 1}"><button type="button" class="rund klein" data-zeit-weg="${i}" aria-label="Uhrzeit ${i + 1} entfernen">${N.symbol('zu')}</button></span>`)}<button type="button" class="knopf" data-zeit-dazu>${N.symbol('plus')} Uhrzeit</button></div></fieldset>`; break;
      case 'datei': case 'fotos': {
        const ids = f.t === 'fotos' ? w[f.n] || [] : v ? [v] : [];
        innen = h`<div class="dateifeld"><span class="feldname">${f.l} <i>freiwillig</i></span>${ids.map((d) => h`<span class="anhang">${f.t === 'fotos' || String(w.typ || f.bild || '').startsWith('image') ? h`<img src="${S.dateiUrl(d)}" alt="">` : N.symbol('datei')}<button type="button" class="rund klein" data-datei-weg="${f.n}" data-datei="${d}" aria-label="Datei entfernen">${N.symbol('zu')}</button></span>`)}
          ${S.dateien ? h`<label class="knopf" for="${id}">${N.symbol('bild')} ${f.t === 'fotos' ? 'Fotos hinzufügen' : ids.length ? 'Ersetzen' : 'Auswählen'}</label><input class="unsichtbar" type="file" id="${id}" data-dateifeld="${f.n}" accept="${f.nur || 'image/*'}" ${f.t === 'fotos' ? h`multiple` : ''}>` : h`<small>Dateien lassen sich nur in der Claude-App speichern.</small>`}</div>`; break;
      }
      default: innen = h`${name}<span class="eingabe"><input type="${typ}" id="${id}" name="${f.n}" value="${f.t === 'zahl' && typeof v === 'number' ? String(v).replace('.', ',') : v}" placeholder="${f.platz || ''}" ${f.t === 'zahl' ? h`inputmode="decimal"` : f.t === 'tel' ? h`inputmode="tel"` : ''} autocomplete="off" ${merk}>${f.einheit && h`<b>${f.einheit}</b>`}</span>`;
    }
    return h`<div class="feld ${f.halb ? 'halb' : ''}" data-feld="${f.n}" ${f.wenn && !f.wenn(w) ? h`hidden` : ''}>${innen}${hilfe}
      ${f.vorschlaege && h`<div class="vorschlaege">${f.vorschlaege.map((x) => h`<button type="button" data-vorschlag="${f.n}" data-wert="${x}">${x}</button>`)}</div>`}
      ${f.schnell && h`<div class="vorschlaege">${f.schnell.map(([t], i) => h`<button type="button" data-schnell="${f.n}" data-nr="${i}">${t}</button>`)}</div>`}
      <p class="feldfehler" id="${id}-f" hidden></p></div>`;
  };

  U.offenesFormular = null; // {typ, id, werte} fuer den Entwurf
  const entwurfMerken = () => {
    const o = U.offenesFormular;
    N.merker.schreiben('entwurf', o && o.beruehrt ? { typ: o.typ, id: o.id, werte: o.werte, am: Date.now() } : null);
  };
  /**
   * formular({typ, id, titel, felder, werte, speichern: async (werte)=>void, loeschen: async ()=>void, knopf, beruehrt})
   * speichern bekommt nur gueltige Werte. Wirft es, bleibt das Formular offen und zeigt die Meldung.
   */
  U.formular = (o) => {
    U.offenesFormular?.blatt.zu();
    if (U.offenesFormular) return null;
    const w = { ...o.werte }, praefix = `f-${o.typ}`;
    const neueDateien = new Set();
    let laeuft = false, gespeichert = false;
    const zustand = { typ: o.typ, id: o.id || null, werte: w, beruehrt: !!o.beruehrt };
    const b = U.blatt({
      titel: o.titel, klasse: 'formular',
      fuss: h`${o.loeschen && h`<button type="button" class="knopf rot" data-loeschen>${N.symbol('muell')} Löschen</button>`}<button type="submit" form="${praefix}" class="knopf haupt">${o.knopf || 'Speichern'}</button>`,
      vorZu: () => !laeuft,
      zu: () => {
        U.offenesFormular = null; entwurfMerken();
        if (gespeichert) return;
        const weg = () => neueDateien.forEach((d) => S.dateiWeg(d));
        if (zustand.beruehrt) U.meldung('Nicht gespeichert.', { aktion: { text: 'Weiter bearbeiten', fn: () => U.formular({ ...o, werte: w, beruehrt: true }) }, ende: weg });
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
    N.fuelle(form, h`${o.hinweis && h`<p class="hinweistext">${o.hinweis}</p>`}<div class="felder">${o.felder.map((f) => feldHtml(f, w, praefix))}</div>`);
    const sichtbar = () => o.felder.forEach((f) => { if (f.wenn) $(`[data-feld="${f.n}"]`, form).hidden = !f.wenn(w); });
    const beruehrt = () => { zustand.beruehrt = true; sichtbar(); clearTimeout(zustand.uhr); zustand.uhr = setTimeout(() => { if (U.offenesFormular === zustand) entwurfMerken(); }, 300); };
    const fehlerWeg = (n) => { const p = document.getElementById(`${praefix}-${n}-f`); if (p) { p.hidden = true; $$('[aria-invalid]', p.parentElement).forEach((x) => x.removeAttribute('aria-invalid')); } };
    const fehlerAn = (n, text) => {
      const p = document.getElementById(`${praefix}-${n}-f`); p.textContent = text; p.hidden = false;
      const e = $('input,select,textarea', p.parentElement); e?.setAttribute('aria-invalid', 'true'); return e;
    };
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.type === 'file') return;
      const z = el.closest('[data-zeiten]');
      if (z) { w[z.dataset.zeiten] = $$('input', z).map((x) => x.value); fehlerWeg(z.dataset.zeiten); return beruehrt(); }
      if (!el.name) return;
      w[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      fehlerWeg(el.name);
      const f = o.felder.find((x) => x.n === el.name);
      if (f?.danach) { const neu = f.danach(w) || {}; for (const [k, v] of Object.entries(neu)) { w[k] = v; zeichnen(k); } }
      beruehrt();
    });
    form.addEventListener('change', async (e) => {
      const n = e.target.dataset?.dateifeld;
      if (!n) return;
      const f = o.felder.find((x) => x.n === n), dateien = [...e.target.files], knopf = $('[type=submit]', b.el);
      if (!dateien.length) return;
      laeuft = true; knopf.disabled = true; knopf.textContent = 'Lädt hoch …';
      try {
        for (const d of dateien) {
          const r = await S.hochladen(d); neueDateien.add(r.id);
          if (f.t === 'fotos') w[n] = [...(w[n] || []), r.id]; else { w[n] = r.id; if (f.typfeld) w[f.typfeld] = r.typ; }
        }
      } catch (err) { U.meldung(err.message, { art: 'fehler' }); }
      laeuft = false; knopf.disabled = false; knopf.textContent = o.knopf || 'Speichern';
      zeichnen(n); beruehrt();
    });
    form.addEventListener('click', (e) => {
      const k = e.target.closest('button'); if (!k) return;
      const d = k.dataset, zf = k.closest('[data-zeiten]')?.dataset.zeiten;
      if (d.vorschlag) { w[d.vorschlag] = d.wert; zeichnen(d.vorschlag); }
      else if (d.schnell) { const v = o.felder.find((x) => x.n === d.schnell).schnell[+d.nr][1](w); if (!v) return; w[d.schnell] = v; zeichnen(d.schnell); }
      else if ('zeitDazu' in d) { const l = w[zf] || []; w[zf] = [...l, l.length ? '18:00' : '08:00']; zeichnen(zf); }
      else if (d.zeitWeg) { w[zf] = w[zf].filter((_, i) => i !== +d.zeitWeg); zeichnen(zf); }
      else if (d.dateiWeg) { const n = d.dateiWeg; w[n] = Array.isArray(w[n]) ? w[n].filter((x) => x !== d.datei) : ''; zeichnen(n); }
      else return;
      beruehrt();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (laeuft) return;
      const aus = {}; let erster = null;
      for (const f of o.felder) {
        fehlerWeg(f.n);
        if (f.wenn && !f.wenn(w)) continue;
        let v = typeof w[f.n] === 'string' ? w[f.n].trim() : w[f.n], text = '';
        if (f.t === 'zahl' && v !== '' && v !== undefined && v !== null) {
          const z = L.zahl(v);
          if (z === null) text = 'Bitte eine Zahl eingeben, zum Beispiel 12,5.';
          else if ((f.min !== undefined && z < f.min) || (f.max !== undefined && z > f.max)) text = `Möglich sind Werte von ${L.zahlText(f.min, 2)} bis ${L.zahlText(f.max, 2)}.`;
          else if (f.ganz && !Number.isInteger(z)) text = 'Bitte eine ganze Zahl eingeben.';
          v = z;
        }
        if (f.t === 'datum' && v && !L.datumGueltig(v)) text = 'Dieses Datum gibt es nicht.';
        if (f.t === 'zeiten' && !(v || []).filter(L.zeitGueltig).length) text = 'Mindestens eine Uhrzeit wird gebraucht.';
        if (!text && f.pflicht && (v === '' || v === undefined || v === null)) text = f.t === 'datum' ? 'Bitte ein Datum wählen.' : 'Bitte ausfüllen.';
        if (!text && f.pruefe) text = f.pruefe(v, w) || '';
        if (text) { const el = fehlerAn(f.n, text); erster = erster || el; }
        aus[f.n] = v;
      }
      if (erster) { erster.focus(); return; }
      const knopf = $('[type=submit]', b.el);
      laeuft = true; knopf.disabled = true; knopf.textContent = 'Speichert …';
      try {
        await o.speichern(aus);
        laeuft = false; gespeichert = true; b.zu(true);
        const benutzt = new Set(Object.values(aus).flat());
        neueDateien.forEach((d) => { if (!benutzt.has(d)) S.dateiWeg(d); });
        // Ersetzte oder entfernte Dateien aufraeumen
        for (const f of o.felder) if (f.t === 'datei' || f.t === 'fotos') [o.werte?.[f.n]].flat().forEach((d) => { if (d && !benutzt.has(d)) setTimeout(() => S.dateiWeg(d), 1500); });
      } catch (err) {
        laeuft = false; knopf.disabled = false; knopf.textContent = o.knopf || 'Speichern';
        U.meldung(err.message || 'Speichern hat nicht geklappt.', { art: 'fehler' });
      }
    });
    if (o.loeschen) $('[data-loeschen]', b.el).onclick = async () => {
      if (laeuft) return; laeuft = true;
      try { await o.loeschen(); laeuft = false; gespeichert = true; b.zu(true); } catch (err) { laeuft = false; U.meldung(err.message, { art: 'fehler' }); }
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
