// Edge-Funktion der Nala-App: einziger Weg zu den Daten. Prueft die Sitzung selbst (eigene Anmeldung, getrennt vom Rest des Projekts).
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const KOPF = {
  "Access-Control-Allow-Origin": "*", // kein Cookie im Spiel: Zugriff gibt nur der Sitzungsschluessel
  "Access-Control-Allow-Headers": "content-type, x-nala-sitzung",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
};
const TYPEN = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];
const MAX_DATEI = 20 * 1024 * 1024, MAX_GESAMT = 500 * 1024 * 1024, MAX_ANFRAGE = 2_000_000;

const antwort = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...KOPF, "Content-Type": "application/json" } });
class Abbruch extends Error { constructor(public code: string, public status = 400) { super(code); } }
const text = (v: unknown, max: number) => { if (typeof v !== "string" || !v || v.length > max) throw new Abbruch("ungueltig"); return v; };
const ruf = async (name: string, werte: Record<string, unknown>) => {
  const { data, error } = await db.rpc(name, werte);
  if (error) {
    if (error.message.includes("nala_voll")) throw new Abbruch("voll", 507);
    if (error.code?.startsWith("23") || error.code?.startsWith("22")) throw new Abbruch("ungueltig");
    throw error;
  }
  return data;
};
const neuerSchluessel = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
const oeffnen = async (ergebnis: string, sitzung: string) => {
  if (ergebnis === "ok") return antwort({ sitzung });
  throw new Abbruch(ergebnis, ergebnis === "zu_oft" ? 429 : ergebnis === "falsch" ? 403 : 400);
};

async function bearbeiten(req: Request) {
  const rohtext = await req.text();
  if (rohtext.length > MAX_ANFRAGE) throw new Abbruch("zu_gross", 413);
  let a: Record<string, unknown>;
  try { a = JSON.parse(rohtext); } catch { throw new Abbruch("ungueltig"); }
  if (!a || typeof a !== "object") throw new Abbruch("ungueltig");

  if (a.tu === "anmelden") {
    const s = neuerSchluessel();
    return oeffnen(await ruf("nala_anmelden", { p_kennwort: text(a.kennwort, 200), p_token: s }), s);
  }
  if (a.tu === "einrichten") {
    const s = neuerSchluessel();
    const code = text(a.code, 60).toUpperCase().replace(/[^A-Z0-9]/g, "");
    return oeffnen(await ruf("nala_einrichten", { p_code: code, p_kennwort: text(a.kennwort, 200), p_token: s }), s);
  }

  const sitzung = req.headers.get("x-nala-sitzung") ?? "";
  if (!/^[0-9a-f]{64}$/.test(sitzung) || !(await ruf("nala_sitzung", { p_token: sitzung }))) throw new Abbruch("abgemeldet", 401);

  switch (a.tu) {
    case "abmelden":
      await ruf("nala_abmelden", { p_token: sitzung });
      return antwort({ ok: true });
    case "kennwort": {
      const e = await ruf("nala_kennwort", { p_token: sitzung, p_alt: text(a.alt, 200), p_neu: text(a.neu, 200) });
      if (e !== "ok") throw new Abbruch(e, e === "zu_oft" ? 429 : e === "falsch" ? 403 : 400);
      return antwort({ ok: true });
    }
    case "lesen": {
      const seit = Number(a.seit ?? 0);
      if (!Number.isSafeInteger(seit) || seit < 0) throw new Abbruch("ungueltig");
      return antwort(await ruf("nala_lesen", { p_seit: seit }));
    }
    case "schreiben": {
      const l = a.aenderungen;
      if (!Array.isArray(l) || !l.length || l.length > 200) throw new Abbruch("ungueltig");
      return antwort({ ergebnis: await ruf("nala_schreiben", { p: l }) });
    }
    case "datei-hoch": {
      const typ = text(a.typ, 40), groesse = Number(a.groesse);
      if (!TYPEN.includes(typ)) throw new Abbruch("typ");
      if (!Number.isSafeInteger(groesse) || groesse < 1 || groesse > MAX_DATEI) throw new Abbruch("zu_gross", 413);
      const { data: alle, error } = await db.from("nala_dateien").select("groesse");
      if (error) throw error;
      if (alle.reduce((s, d) => s + d.groesse, 0) + groesse > MAX_GESAMT || alle.length >= 990) throw new Abbruch("voll", 507);
      const id = neuerSchluessel().slice(0, 32);
      const ziel = await db.storage.from("nala").createSignedUploadUrl(id);
      if (ziel.error) throw ziel.error;
      const e = await db.from("nala_dateien").insert({ id, typ, groesse });
      if (e.error) throw e.error;
      return antwort({ id, url: ziel.data.signedUrl });
    }
    case "datei-urls": {
      const ids = a.ids;
      if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every((i) => /^[0-9a-f]{32}$/.test(i))) throw new Abbruch("ungueltig");
      const { data, error } = await db.storage.from("nala").createSignedUrls(ids, 86400);
      if (error) throw error;
      return antwort({ urls: Object.fromEntries(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl])) });
    }
    case "datei-weg": {
      const id = text(a.id, 32);
      if (!/^[0-9a-f]{32}$/.test(id)) throw new Abbruch("ungueltig");
      const r = await db.storage.from("nala").remove([id]);
      if (r.error) throw r.error;
      await db.from("nala_dateien").delete().eq("id", id);
      return antwort({ ok: true });
    }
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
