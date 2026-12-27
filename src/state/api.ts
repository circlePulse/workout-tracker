import type { ProgramState } from '../engine/types'

const TOKEN_KEY = 'workout-tracker-token'

/** Thrown when the server rejects our token — the caller should send us back to login. */
export class AuthError extends Error {}
/** Thrown when the network is unreachable, as distinct from the server saying no. */
export class OfflineError extends Error {}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

// Tokens last a year and the server hands back a fresh one once a token passes
// half its life, so an app in regular use never needs a second login.
function absorbRenewal(response: Response) {
  const renewed = response.headers.get('X-Renewed-Token')
  if (renewed) setToken(renewed)
}

// On weak signal a request can hang for minutes without failing, and nothing
// else is sent while one is out. Long enough for the whole program to go up on a
// slow connection.
export const REQUEST_TIMEOUT_MS = 20_000

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getToken()
  let response: Response
  const abort = new AbortController()
  const timeout = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS)
  try {
    const answer = await fetch(path, {
      ...init,
      signal: abort.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    })
    // Read here so that a connection lost halfway through the answer counts as
    // being offline too, and is inside the time limit.
    response = new Response(await answer.text(), { status: answer.status, headers: answer.headers })
  } catch {
    throw new OfflineError('network unreachable')
  } finally {
    clearTimeout(timeout)
  }
  absorbRenewal(response)
  if (response.status === 401) {
    setToken(null)
    throw new AuthError('token rejected')
  }
  return response
}

export async function login(passphrase: string): Promise<void> {
  const response = await request('/api/login', {
    method: 'POST',
    body: JSON.stringify({ passphrase }),
  }).catch((error) => {
    // A wrong passphrase surfaces as 401 from request(); rethrow anything else as-is.
    if (error instanceof AuthError) throw new Error('Incorrect passphrase.')
    throw error
  })
  if (!response.ok) throw new Error('Login failed.')
  const body = (await response.json()) as { token?: string }
  if (!body.token) throw new Error('Login failed.')
  setToken(body.token)
}

export interface RemoteState {
  state: ProgramState | null
  version: number
}

export async function fetchState(): Promise<RemoteState> {
  const response = await request('/api/state')
  if (!response.ok) throw new Error(`Could not load (${response.status}).`)
  return (await response.json()) as RemoteState
}

/** Deletes the stored program server-side. The caller is responsible for the local copy. */
export async function resetState(): Promise<void> {
  const response = await request('/api/state', { method: 'DELETE' })
  if (!response.ok) throw new Error(`Could not reset (${response.status}).`)
}

export type PushResult =
  | { ok: true; version: number }
  | { ok: false; conflict: RemoteState }

export async function pushState(state: ProgramState, version: number): Promise<PushResult> {
  const response = await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ state, version }),
  })
  if (response.status === 409) {
    const body = (await response.json()) as RemoteState
    return { ok: false, conflict: body }
  }
  if (!response.ok) throw new Error(`Could not save (${response.status}).`)
  const body = (await response.json()) as { version: number }
  return { ok: true, version: body.version }
}
