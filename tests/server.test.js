/* Zusagen der Server-Schnittstelle. Ohne Angaben gegen die Nachbildung, sonst gegen den echten Server:
     NALA_KENNWORT='…' node --test tests/server.test.js
   Am echten Server wird nur der Eintrag gewicht/pruefung-… angelegt und wieder geloescht. */
const test = require('node:test'), assert = require('node:assert/strict'), { neu, ADRESSE } = require('./nachbildung.js');
const kennwort = process.env.NALA_KENNWORT, N = kennwort ? null : neu();
const ruf = async (a, sitzung) => {
  if (N) return N.anfrage(a, sitzung);
  const r = await fetch(ADRESSE, { method: 'POST', headers: { 'content-type': 'application/json', ...(sitzung ? { 'x-nala-sitzung': sitzung } : {}) }, body: JSON.stringify(a) });
  return { status: r.status, body: await r.json() };
};
test(`Schnittstelle (${N ? 'Nachbildung' : 'echter Server'})`, async () => {
  assert.deepEqual(await ruf({ tu: 'lesen' }, 'x'), { status: 401, body: { fehler: 'abgemeldet' } });
  assert.deepEqual(await ruf({ tu: 'anmelden', kennwort: 'bestimmt falsch 123' }), { status: 403, body: { fehler: 'falsch' } });
  const an = await ruf({ tu: 'anmelden', kennwort: kennwort || N.kennwort }); assert.equal(an.status, 200); const s = an.body.sitzung; assert.match(s, /^[0-9a-f]{64}$/);
  const id = 'pruefung-' + Date.now(), vorher = (await ruf({ tu: 'lesen', seit: 0 }, s)).body.stand, w = { datum: '2026-01-01', kg: 9.5 };
  const er = await ruf({ tu: 'schreiben', aenderungen: [{ sammlung: 'gewicht', id, wert: w }] }, s); assert.equal(er.status, 200); assert.ok(er.body.ergebnis[0].fassung > vorher);
  const l = (await ruf({ tu: 'lesen', seit: vorher }, s)).body; assert.deepEqual(l.eintraege.find((e) => e.id === id).wert, w); assert.ok(l.stand >= er.body.ergebnis[0].fassung);
  assert.equal((await ruf({ tu: 'lesen', seit: l.stand }, s)).body.eintraege.length, 0);
  // Alles oder nichts
  const schlecht = await ruf({ tu: 'schreiben', aenderungen: [{ sammlung: 'gewicht', id, wert: { ...w, kg: 1 } }, { sammlung: 'gibtsnicht', id: 'x', wert: {} }] }, s); assert.deepEqual([schlecht.status, schlecht.body.fehler], [400, 'ungueltig']);
  assert.equal((await ruf({ tu: 'lesen', seit: 0 }, s)).body.eintraege.find((e) => e.id === id).wert.kg, 9.5);
  await ruf({ tu: 'schreiben', aenderungen: [{ sammlung: 'gewicht', id, wert: null }] }, s);
  assert.equal((await ruf({ tu: 'lesen', seit: l.stand }, s)).body.eintraege.find((e) => e.id === id).wert, null, 'geloescht kommt als null');
  assert.equal((await ruf({ tu: 'datei-hoch', typ: 'text/html', groesse: 5 }, s)).body.fehler, 'typ'); assert.equal((await ruf({ tu: 'datei-hoch', typ: 'image/png', groesse: 21 * 1024 * 1024 }, s)).status, 413);
  assert.equal((await ruf({ tu: 'abmelden' }, s)).status, 200); assert.equal((await ruf({ tu: 'lesen' }, s)).status, 401);
});
