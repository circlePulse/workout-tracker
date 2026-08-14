// Single-user auth for the workout tracker.
//
// There is one passphrase, held in Cloudflare's encrypted env (never in the
// database and never in the client bundle). A successful login mints a
// long-lived HMAC-signed token that the client stores, so "remember me" is the
// default rather than an option: tokens last a year and renew themselves
// whenever they are more than halfway through that life. In practice you log in
// once per device and never think about it again.
//
// Tokens are stateless — there is no session table. Rotating TOKEN_SIGNING_KEY
// invalidates every issued token, which is the revocation story if you ever
// need one.

export interface Env {
  DB: D1Database
  APP_PASSPHRASE: string
  TOKEN_SIGNING_KEY: string
}

export const TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000
const RENEW_AFTER_MS = TOKEN_TTL_MS / 2

const encoder = new TextEncoder()

function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

// Fixed-time comparison — bails on neither length nor content.
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
}

async function signingKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ])
}

// Compares digests rather than raw strings so the comparison always runs over
// the same number of bytes regardless of what was submitted.
export async function passphraseMatches(expected: string, given: unknown): Promise<boolean> {
  if (typeof given !== 'string' || !expected) return false
  const [a, b] = await Promise.all([sha256(expected), sha256(given)])
  return timingSafeEqual(a, b)
}

export async function issueToken(secret: string, now = Date.now()): Promise<string> {
  const expiry = String(now + TOKEN_TTL_MS)
  const key = await signingKey(secret)
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(expiry)))
  return `${base64url(encoder.encode(expiry))}.${base64url(signature)}`
}

export interface TokenCheck {
  valid: boolean
  /** True once the token is past half its life, so the caller can hand back a fresh one. */
  shouldRenew: boolean
}

export async function verifyToken(secret: string, token: string | null, now = Date.now()): Promise<TokenCheck> {
  const invalid: TokenCheck = { valid: false, shouldRenew: false }
  if (!token) return invalid
  const [expiryPart, signaturePart] = token.split('.')
  if (!expiryPart || !signaturePart) return invalid

  let expiryText: string
  let provided: Uint8Array
  try {
    expiryText = new TextDecoder().decode(fromBase64url(expiryPart))
    provided = fromBase64url(signaturePart)
  } catch {
    return invalid
  }

  const key = await signingKey(secret)
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(expiryText)))
  if (!timingSafeEqual(expected, provided)) return invalid

  const expiry = Number(expiryText)
  if (!Number.isFinite(expiry) || expiry <= now) return invalid
  return { valid: true, shouldRenew: expiry - now < RENEW_AFTER_MS }
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization') ?? ''
  return header.startsWith('Bearer ') ? header.slice(7) : null
}

export function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(init.headers ?? {}) },
  })
}

/** Verifies the request's token, returning a 401 response when it doesn't hold up. */
export async function requireAuth(
  request: Request,
  env: Env,
): Promise<{ ok: true; renewed: string | null } | { ok: false; response: Response }> {
  const check = await verifyToken(env.TOKEN_SIGNING_KEY, bearerToken(request))
  if (!check.valid) {
    return { ok: false, response: json({ error: 'unauthorized' }, { status: 401 }) }
  }
  const renewed = check.shouldRenew ? await issueToken(env.TOKEN_SIGNING_KEY) : null
  return { ok: true, renewed }
}
