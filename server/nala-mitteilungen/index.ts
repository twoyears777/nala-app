// Edge-Funktion fuer Mitteilungen aufs Handy: Geraete ein- und ausschalten (mit Sitzung der App) und alle 5 Minuten senden, was dran ist.
// Getrennt von der Funktion "nala", damit hier nichts den Weg zu den Daten stoeren kann.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { neuesPaar, oeffentlich, senden, zielGueltig, type Abo, type Paar } from "./push.ts";
// App und Server rechnen mit derselben Logik, hier auf einen festen Stand gelegt. Aendert sich js/logik.js: Stand anpassen und neu veroeffentlichen (tests/mitteilungen.test.js achtet darauf).
import "https://raw.githubusercontent.com/twoyears777/nala-app/ddb4c686fed7d10de2ea342b5f28151ccb71ed83/js/logik.js";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }; // laesst die Funktion nach der Antwort weiterarbeiten
type Wert = Record<string, unknown>;
type Mitteilung = { schluessel: string; titel: string; text: string; dauer: number };
type Logik = { zeitGueltig(s: string): boolean; pruefen(sammlung: string, wert: unknown): Wert | null; mitteilungen(d: unknown, heute: string, jetzt: string, morgens: string): Mitteilung[] };
const L = (globalThis as unknown as { Nala: { logik: Logik } }).Nala.logik;
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const KOPF = {
  "Access-Control-Allow-Origin": "*", // wie bei "nala": Zugriff gibt nur der Sitzungsschluessel
  "Access-Control-Allow-Headers": "content-type, x-nala-sitzung",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
};
const antwort = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...KOPF, "Content-Type": "application/json" } });
class Abbruch extends Error { code: string; status: number; constructor(code: string, status = 400) { super(code); this.code = code; this.status = status; } }
const text = (v: unknown, max: number) => { if (typeof v !== "string" || !v || v.length > max) throw new Abbruch("ungueltig"); return v; };
const ruf = async (name: string, werte: Wert) => { const { data, error } = await db.rpc(name, werte); if (error) throw error; return data; };

/** Schluesselpaar des Absenders: entsteht beim ersten Mal auf dem Server und verlaesst ihn nie. */
const paarHolen = async (): Promise<Paar> => (await ruf("nala_push_paar", { p_neu: null })) ?? (await ruf("nala_push_paar", { p_neu: await neuesPaar() }));

/** -> true = angenommen. Gibt es das Geraet beim Dienst nicht mehr, verschwindet es auch hier. */
const schicken = async (abo: Abo, m: Mitteilung, paar: Paar) => {
  const status = await senden(abo, { titel: m.titel, text: m.text, marke: m.schluessel }, m.dauer, paar).catch((e) => { console.error("Mitteilung", e instanceof Error ? e.name : e); return 0; });
  if (status >= 200 && status < 300) return true;
  console.error("Mitteilung", new URL(abo.endpoint).hostname, status);
  if (status === 404 || status === 410) await ruf("nala_push_aus", { p_endpoint: abo.endpoint });
  return false;
};

const probe = async (abo: Abo) => {
  const paar = await paarHolen();
  await new Promise((r) => setTimeout(r, 30000));
  await schicken(abo, { schluessel: "an", titel: "Mitteilungen sind an", text: "Morgens erfährst du hier, wenn Zeckenschutz, Entwurmung, eine Impfung oder ein Termin ansteht und wenn eine Woche kein Training eingetragen ist.", dauer: 600 }, paar);
};

const takt = async () => {
  const t = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  const heute = `${t.year}-${t.month}-${t.day}`, jetzt = `${t.hour}:${t.minute}`;
  const { abos, eintraege } = await ruf("nala_push_lage", {}) as { abos: (Abo & { id: string; uhrzeit: string })[]; eintraege: { sammlung: string; id: string; wert: Wert }[] };
  if (!abos.length) return { geraete: 0, gesendet: 0 };
  // Wie die App: Unlesbares weglassen. Sonst wuerde ein einziger kaputter Eintrag alle Mitteilungen aufhalten.
  const liste = (s: string) => eintraege.filter((e) => e.sammlung === s).flatMap((e) => { const wert = L.pruefen(s, e.wert); return wert ? [{ ...wert, id: e.id }] : []; });
  const d = {
    profil: { name: "Nala", ...liste("profil")[0] }, termine: liste("termine"), impfungen: liste("impfungen"), pflege: liste("pflege"), tagebuch: liste("tagebuch"),
  };
  const paar = await paarHolen(), je = await Promise.all(abos.map(async (abo) => {
    let n = 0;
    for (const m of L.mitteilungen(d, heute, jetzt, abo.uhrzeit)) {
      if (!(await ruf("nala_push_buchen", { p_abo: abo.id, p_schluessel: m.schluessel }))) continue; // hatte es schon
      if (await schicken(abo, m, paar)) n++; else await ruf("nala_push_frei", { p_abo: abo.id, p_schluessel: m.schluessel }); // beim naechsten Mal noch einmal
    }
    return n;
  }));
  return { geraete: abos.length, gesendet: je.reduce((a, b) => a + b, 0) };
};

async function bearbeiten(req: Request) {
  const roh = await req.text(); let a: Wert;
  if (roh.length > 5000) throw new Abbruch("zu_gross", 413);
  try { a = JSON.parse(roh); } catch { throw new Abbruch("ungueltig"); }
  if (!a || typeof a !== "object") throw new Abbruch("ungueltig");
  if (a.tu === "takt") { // nur der Zeitgeber der Datenbank kennt diesen Schluessel
    if (!(await ruf("nala_takt_ok", { p: text(a.schluessel, 100) }))) throw new Abbruch("abgemeldet", 401);
    return antwort(await takt());
  }
  const sitzung = req.headers.get("x-nala-sitzung") ?? "";
  if (!/^[0-9a-f]{64}$/.test(sitzung) || !(await ruf("nala_sitzung", { p_token: sitzung }))) throw new Abbruch("abgemeldet", 401);
  switch (a.tu) {
    case "push-schluessel":
      return antwort({ schluessel: await oeffentlich(await paarHolen()) });
    case "push-an": {
      const { endpoint, keys } = (a.abo ?? {}) as { endpoint?: unknown; keys?: Wert }, uhrzeit = text(a.uhrzeit, 5);
      const abo = { endpoint: text(endpoint, 1000), p256dh: text(keys?.p256dh, 100), auth: text(keys?.auth, 40) };
      if (!zielGueltig(abo.endpoint) || !/^[\w-]{87}=?$/.test(abo.p256dh) || !/^[\w-]{22}(==)?$/.test(abo.auth) || !L.zeitGueltig(uhrzeit)) throw new Abbruch("ungueltig");
      const e = await ruf("nala_push_an", { p_token: sitzung, p_endpoint: abo.endpoint, p_p256dh: abo.p256dh, p_auth: abo.auth, p_uhrzeit: uhrzeit });
      if (e === "voll") throw new Abbruch("push_voll", 429);
      // Gerade eingeschaltet: eine zur Probe, erst nach 30 Sekunden, damit man die App vorher verlassen kann. Nicht beim stillen Auffrischen (probe: false).
      if (e === "neu" && a.probe !== false) EdgeRuntime.waitUntil(probe(abo).catch((x) => console.error("Probe", x)));
      return antwort({ ok: true });
    }
    case "push-aus":
      await ruf("nala_push_aus", { p_endpoint: text(a.endpoint, 1000) });
      return antwort({ ok: true });
  }
  throw new Abbruch("ungueltig");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: KOPF });
  if (req.method !== "POST") return antwort({ fehler: "ungueltig" }, 405);
  try { return await bearbeiten(req); }
  catch (e) {
    if (e instanceof Abbruch) return antwort({ fehler: e.code }, e.status);
    console.error(e);
    return antwort({ fehler: "server" }, 500);
  }
});
