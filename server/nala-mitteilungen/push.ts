// Mitteilungen aufs Handy (Web Push) ohne fremde Bibliothek: Inhalt nach RFC 8291 verschluesselt, Absender nach RFC 8292 (VAPID).
// Google, Apple und Mozilla befoerdern nur, lesen koennen sie den Text nicht.
export type Abo = { endpoint: string; p256dh: string; auth: string };
export type Paar = { privat: JsonWebKey; oeffentlich: JsonWebKey };
type Bytes = Uint8Array<ArrayBuffer>;

const ABSENDER = "https://twoyears777.github.io/nala-app/";
const EC = { name: "ECDH", namedCurve: "P-256" }, SIGN = { name: "ECDSA", namedCurve: "P-256" };
const zuB64 = (b: ArrayBuffer | Bytes) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const ausB64 = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const utf8 = (s: string) => new TextEncoder().encode(s) as Bytes;
const kette = (...t: Bytes[]): Bytes => { const o = new Uint8Array(t.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of t) { o.set(x, i); i += x.length; } return o; };

/** Nur die bekannten Dienste der Browser (jmt17: Chrome in Vorabfassungen). Sonst koennte man den Server beliebige Adressen aufrufen lassen. */
export const zielGueltig = (s: string) => {
  let u: URL; try { u = new URL(s); } catch { return false; }
  return u.protocol === "https:" && !u.port && !u.username && !u.password && /^(fcm\.googleapis\.com|jmt17\.google\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/.test(u.hostname);
};

export const neuesPaar = async (): Promise<Paar> => {
  const k = await crypto.subtle.generateKey(SIGN, true, ["sign", "verify"]) as CryptoKeyPair;
  return { privat: await crypto.subtle.exportKey("jwk", k.privateKey), oeffentlich: await crypto.subtle.exportKey("jwk", k.publicKey) };
};
/** Oeffentlicher Teil, wie ihn der Browser beim Einschalten braucht */
export const oeffentlich = async (p: Paar) => zuB64(await crypto.subtle.exportKey("raw", await crypto.subtle.importKey("jwk", p.oeffentlich, SIGN, true, ["verify"])));

const ausweis = async (endpoint: string, p: Paar) => {
  const kopf = zuB64(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" }))), inhalt = zuB64(utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: ABSENDER })));
  const k = await crypto.subtle.importKey("jwk", p.privat, SIGN, false, ["sign"]);
  return `vapid t=${kopf}.${inhalt}.${zuB64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, utf8(`${kopf}.${inhalt}`)))}, k=${await oeffentlich(p)}`;
};
const hkdf = async (salz: Bytes, geheim: Bytes, info: Bytes, laenge: number): Promise<Bytes> =>
  new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salz, info }, await crypto.subtle.importKey("raw", geheim, "HKDF", false, ["deriveBits"]), laenge * 8));

/** fest: nur fuer die Pruefung gegen das Beispiel aus RFC 8291 */
export const verschluesseln = async (text: Bytes, abo: Abo, fest?: { paar: CryptoKeyPair; salz: Bytes }): Promise<Bytes> => {
  const paar = fest?.paar ?? await crypto.subtle.generateKey(EC, true, ["deriveBits"]) as CryptoKeyPair, salz = fest?.salz ?? crypto.getRandomValues(new Uint8Array(16));
  const ich = new Uint8Array(await crypto.subtle.exportKey("raw", paar.publicKey)), geraet = ausB64(abo.p256dh);
  const gemeinsam = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", geraet, EC, false, []) }, paar.privateKey, 256));
  const ikm = await hkdf(ausB64(abo.auth), gemeinsam, kette(utf8("WebPush: info\0"), geraet, ich), 32);
  const k = await crypto.subtle.importKey("raw", await hkdf(salz, ikm, utf8("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const inhalt = await crypto.subtle.encrypt({ name: "AES-GCM", iv: await hkdf(salz, ikm, utf8("Content-Encoding: nonce\0"), 12) }, k, kette(text, new Uint8Array([2])));
  return kette(salz, new Uint8Array([0, 0, 16, 0, ich.length]), ich, new Uint8Array(inhalt)); // Satzgroesse 4096
};

/** -> HTTP-Status des Dienstes: 201 = angenommen, 404 und 410 = Geraet gibt es nicht mehr */
export const senden = async (abo: Abo, nachricht: Record<string, string>, dauer: number, p: Paar) => {
  if (!zielGueltig(abo.endpoint)) return 410;
  if (nachricht.text.length > 1000) nachricht = { ...nachricht, text: nachricht.text.slice(0, 999) + "…" };
  const r = await fetch(abo.endpoint, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000), body: await verschluesseln(utf8(JSON.stringify(nachricht)), abo),
    headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(dauer), Urgency: "high", Authorization: await ausweis(abo.endpoint, p) },
  });
  await r.body?.cancel();
  return r.status;
};
