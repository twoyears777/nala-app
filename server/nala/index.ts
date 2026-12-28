// Edge-Funktion der Nala-App: einziger Weg zu den Daten. Prueft die Sitzung selbst (eigene Anmeldung, getrennt vom Rest des Projekts).
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { einschaetzen, KI_AN } from "./ki.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const KOPF = {
  "Access-Control-Allow-Origin": "*", // kein Cookie im Spiel: Zugriff gibt nur der Sitzungsschluessel
  "Access-Control-Allow-Headers": "content-type, x-nala-sitzung",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
};
const TYPEN = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];
const MAX_DATEI = 20 * 1024 * 1024, MAX_ANFRAGE = 2_000_000;

const antwort = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...KOPF, "Content-Type": "application/json" } });
class Abbruch extends Error { constructor(public code: string, public status = 400) { super(code); } }
const text = (v: unknown, max: number) => { if (typeof v !== "string" || !v || v.length > max) throw new Abbruch("ungueltig"); return v; };
const ruf = async (name: string, werte: Record<string, unknown>) => {
  const { data, error } = await db.rpc(name, werte);
  if (error) {
    if (error.message.includes("nala_voll")) throw new Abbruch("voll", 507);
    if (error.message.includes("nala_konflikt")) throw new Abbruch("konflikt", 409);
    if (error.code?.startsWith("23") || error.code?.startsWith("22")) throw new Abbruch("ungueltig");
    throw error;
  }
  return data;
};
const neuerSchluessel = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** Hash der Absenderadresse, nur zum Bremsen von Fehlversuchen. Die Adresse selbst wird nirgends gespeichert. */
const quelleVon = async (req: Request) => {
  const adresse = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  // IPv6: Ein Anschluss hat Milliarden Adressen, gemeinsam sind ihnen die ersten vier Bloecke
  const netz = adresse.includes(":") && !adresse.includes(".") ? [...adresse.split("::")[0].split(":"), "0", "0", "0", "0"].slice(0, 4).map((x) => parseInt(x || "0", 16)).join(":") : adresse;
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(netz + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")));
  return [...new Uint8Array(h)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
};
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
    return oeffnen(await ruf("nala_anmelden", { p_kennwort: text(a.kennwort, 200), p_token: s, p_quelle: await quelleVon(req) }), s);
  }
  if (a.tu === "einrichten") {
    const s = neuerSchluessel();
    const code = text(a.code, 60).toUpperCase().replace(/[^A-Z0-9]/g, "");
    return oeffnen(await ruf("nala_einrichten", { p_code: code, p_kennwort: text(a.kennwort, 200), p_token: s, p_quelle: await quelleVon(req) }), s);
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
      return antwort({ ...(await ruf("nala_lesen", { p_seit: seit })), ki: KI_AN });
    }
    case "schreiben": {
      const l = a.aenderungen;
      if (!Array.isArray(l) || !l.length || l.length > 200) throw new Abbruch("ungueltig");
      if (!l.every((x) => typeof x?.sammlung === "string" && /^[\w-]{1,120}$/.test(x.id) && (x.wert === null || typeof x.wert === "object")
        && (x.war === undefined || (Number.isSafeInteger(x.war) && x.war >= 0)) && (x.kennung === undefined || (typeof x.kennung === "string" && /^[\w-]{1,40}$/.test(x.kennung))))) throw new Abbruch("ungueltig");
      return antwort({ ergebnis: await ruf("nala_schreiben", { p: l }) });
    }
    case "datei-hoch": {
      const typ = text(a.typ, 40), groesse = Number(a.groesse);
      if (!TYPEN.includes(typ)) throw new Abbruch("typ");
      if (!Number.isSafeInteger(groesse) || groesse < 1 || groesse > MAX_DATEI) throw new Abbruch("zu_gross", 413);
      const id = neuerSchluessel().slice(0, 32);
      if (!(await ruf("nala_datei_buchen", { p_id: id, p_typ: typ, p_groesse: groesse }))) throw new Abbruch("voll", 507);
      const ziel = await db.storage.from("nala").createSignedUploadUrl(id);
      if (ziel.error) { await db.from("nala_dateien").delete().eq("id", id); throw ziel.error; }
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
    case "bewerten": {
      const fotos = a.fotos ?? [], frage = a.frage ? text(a.frage, 500) : "";
      if (!Array.isArray(fotos) || fotos.length > 4 || !fotos.every((i) => /^[0-9a-f]{32}$/.test(i))) throw new Abbruch("ungueltig");
      if (!KI_AN) throw new Abbruch("ki_aus", 503);
      const id = "ki" + neuerSchluessel().slice(0, 20), grund = { status: "laeuft", am: new Date().toISOString(), fotos, frage, erstellt: Date.now() };
      if (!(await ruf("nala_ki_buchen", { p_id: id }))) throw new Abbruch("ki_grenze", 429); // Bremse gegen Kosten
      await ruf("nala_schreiben", { p: [{ sammlung: "bewertungen", id, wert: grund }] });
      // Laeuft weiter, auch wenn die App geschlossen wird. Das Ergebnis kommt ueber den normalen Abgleich.
      EdgeRuntime.waitUntil((async () => {
        let wert: Record<string, unknown>;
        try {
          const { ergebnis, verbrauch } = await einschaetzen(db, id, fotos, frage);
          wert = { ...grund, ...ergebnis, status: "fertig" };
          await db.from("nala_ki").update(verbrauch).eq("id", id);
        } catch (e) {
          console.error("KI", e instanceof Error ? e.name + ": " + e.message : e);
          wert = { ...grund, status: "fehler" };
        }
        const { data } = await db.from("nala_eintraege").select("wert").eq("sammlung", "bewertungen").eq("id", id).single();
        if (data?.wert) await ruf("nala_schreiben", { p: [{ sammlung: "bewertungen", id, wert }] }); // inzwischen geloescht: nicht wiederbeleben
      })());
      return antwort({ id });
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
