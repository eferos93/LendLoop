/**
 * HMAC-SHA256 request signing shared by both integration directions.
 *
 *   X-LendLoop-Signature: sha256=<hex(HMAC(secret, rawBody))>
 *
 * The signed JSON body carries `sentAt` (ms since epoch) and a random `nonce`,
 * so the signature also covers freshness and uniqueness. Runs on the Web
 * Crypto API, which the default Convex runtime provides (no Node.js needed).
 * `crypto.subtle.verify` compares in constant time.
 */

const encoder = new TextEncoder();
const SIGNATURE_PREFIX = "sha256=";

async function importKey(secret: string): Promise<CryptoKey> {
  if (secret.length < 32) {
    // Refuse weak keys outright: a short secret is a configuration error.
    throw new Error("Signing secret must be at least 32 characters long.");
  }
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/** Returns the header value for `body` (the exact bytes that will be sent). */
export async function signBody(secret: string, body: string): Promise<string> {
  const key = await importKey(secret);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return SIGNATURE_PREFIX + toHex(mac);
}

/** Constant-time verification of a `sha256=<hex>` header against the raw body. */
export async function verifyBody(
  secret: string,
  body: string,
  header: string | null,
): Promise<boolean> {
  if (header === null || !header.startsWith(SIGNATURE_PREFIX)) return false;
  const signature = fromHex(header.slice(SIGNATURE_PREFIX.length));
  if (signature === null) return false;
  const key = await importKey(secret);
  return await crypto.subtle.verify("HMAC", key, signature, encoder.encode(body));
}

/** Random, URL-safe nonce for signed payloads. */
export function newNonce(): string {
  return crypto.randomUUID().replaceAll("-", "");
}
