import { type Env, json, requireAuth } from '../_lib/auth'

// One row holds the whole program state. It is keyed rather than hard-coded to
// a single row so that adding accounts later is a schema change, not a rewrite.
const STATE_ID = 'me'

interface StateRow {
  state: string
  version: number
}

interface PutBody {
  state?: unknown
  /** The version this edit was based on. 0 means "nothing synced yet". */
  version?: unknown
}

function withRenewal(response: Response, renewed: string | null): Response {
  if (renewed) response.headers.set('X-Renewed-Token', renewed)
  return response
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAuth(request, env)
  if (!auth.ok) return auth.response

  const row = await env.DB.prepare('SELECT state, version FROM app_state WHERE id = ?')
    .bind(STATE_ID)
    .first<StateRow>()

  // No row yet is the expected first-run case, not an error.
  if (!row) return withRenewal(json({ state: null, version: 0 }), auth.renewed)

  return withRenewal(json({ state: JSON.parse(row.state), version: row.version }), auth.renewed)
}

/**
 * Wipes the stored program. Resetting has to reach the server: clearing only
 * the local cache leaves the row behind, and the next device to sync would pull
 * the "deleted" program straight back.
 */
export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAuth(request, env)
  if (!auth.ok) return auth.response
  await env.DB.prepare('DELETE FROM app_state WHERE id = ?').bind(STATE_ID).run()
  return withRenewal(json({ ok: true, version: 0 }), auth.renewed)
}

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAuth(request, env)
  if (!auth.ok) return auth.response

  let body: PutBody
  try {
    body = (await request.json()) as PutBody
  } catch {
    return json({ error: 'bad request' }, { status: 400 })
  }
  if (body.state === undefined || body.state === null || typeof body.version !== 'number') {
    return json({ error: 'state and version are required' }, { status: 400 })
  }

  const expectedVersion = body.version
  const now = Date.now()

  // An edit based on a version means there was a program, so finding none means
  // it was erased from another device. Writing here would bring it back.
  if (expectedVersion !== 0) {
    const exists = await env.DB.prepare('SELECT 1 FROM app_state WHERE id = ?').bind(STATE_ID).first()
    if (!exists) {
      return withRenewal(json({ error: 'conflict', state: null, version: 0 }, { status: 409 }), auth.renewed)
    }
  }
  const serialized = JSON.stringify(body.state)

  // Atomic optimistic write: the upsert only applies when the stored version is
  // the one this edit was based on, so a write from a device holding stale data
  // reports a conflict instead of silently clobbering.
  //
  // A new program starts from the clock rather than from 1. Counting from 1 again
  // after a reset let a device still holding the old program match the new one's
  // number and overwrite it.
  const result = await env.DB.prepare(
    `INSERT INTO app_state (id, state, version, updated_at)
     VALUES (?1, ?2, ?3, ?3)
     ON CONFLICT(id) DO UPDATE SET
       state = excluded.state,
       version = app_state.version + 1,
       updated_at = excluded.updated_at
     WHERE app_state.version = ?4`,
  )
    .bind(STATE_ID, serialized, now, expectedVersion)
    .run()

  if (result.meta.changes === 0) {
    const current = await env.DB.prepare('SELECT state, version FROM app_state WHERE id = ?')
      .bind(STATE_ID)
      .first<StateRow>()
    return withRenewal(
      json(
        {
          error: 'conflict',
          state: current ? JSON.parse(current.state) : null,
          version: current?.version ?? 0,
        },
        { status: 409 },
      ),
      auth.renewed,
    )
  }

  const saved = await env.DB.prepare('SELECT version FROM app_state WHERE id = ?')
    .bind(STATE_ID)
    .first<{ version: number }>()

  return withRenewal(json({ version: saved?.version ?? expectedVersion + 1 }), auth.renewed)
}
