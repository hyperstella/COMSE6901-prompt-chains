/**
 * Google only accepts sign-ins from origins registered on the OAuth client.
 * This app's own URLs (treendr-chains.vercel.app and every deployment URL)
 * aren't, so on Vercel sign-in takes a detour through Treendr's production
 * site, which is registered and relays the ID token back here:
 *
 *   here /auth/google  →  Google  →  Treendr /auth/callback
 *     →  here /auth/callback (checks the state cookie set at the start)
 *
 * Treendr only relays to hosts on its allowlist (its src/lib/auth-relay.ts).
 * On localhost the normal Google button is used.
 */

/** This project's own hosts: production and the deployment URLs. */
const OWN_HOST = /^treendr-chains(-[a-z0-9-]+-hyperstella)?\.vercel\.app$/;

/** Holds `<state>.<nonce>` between /auth/google and the relayed callback. */
export const RELAY_COOKIE = "google_relay";

/** The registered origin that relays Google's answer to us. Null off Vercel. */
export function relayOrigin() {
  if (!process.env.VERCEL) return null;
  return process.env.GOOGLE_RELAY_ORIGIN ?? "https://comse-6901.vercel.app";
}

export function isOwnOrigin(origin: string) {
  try {
    const url = new URL(origin);
    return url.protocol === "https:" && url.origin === origin && OWN_HOST.test(url.host);
  } catch {
    return false;
  }
}

/** Sign-in on this origin needs the detour. */
export function needsRelay(origin: string) {
  return Boolean(relayOrigin()) && isOwnOrigin(origin);
}

export async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Buffer.from(digest).toString("hex");
}

export function randomToken() {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex");
}

/** Google's state parameter: our random state plus where the token should end up. */
export function packState(state: string, origin: string) {
  return `${state}~${Buffer.from(origin).toString("base64url")}`;
}
