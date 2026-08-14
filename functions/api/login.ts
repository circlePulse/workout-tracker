import { type Env, issueToken, json, passphraseMatches } from '../_lib/auth'

interface LoginBody {
  passphrase?: unknown
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.APP_PASSPHRASE || !env.TOKEN_SIGNING_KEY) {
    return json({ error: 'server not configured' }, { status: 500 })
  }

  let body: LoginBody
  try {
    body = (await request.json()) as LoginBody
  } catch {
    return json({ error: 'bad request' }, { status: 400 })
  }

  if (!(await passphraseMatches(env.APP_PASSPHRASE, body.passphrase))) {
    return json({ error: 'incorrect passphrase' }, { status: 401 })
  }

  return json({ token: await issueToken(env.TOKEN_SIGNING_KEY) })
}
