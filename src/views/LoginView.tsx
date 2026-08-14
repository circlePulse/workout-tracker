import { useState } from 'react'

export default function LoginView({ onLogin }: { onLogin: (passphrase: string) => Promise<void> }) {
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!passphrase || busy) return
    setBusy(true)
    setError(null)
    try {
      await onLogin(passphrase)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.')
      setBusy(false)
    }
  }

  return (
    <div className="setupwrap">
      <h1>Workout Tracker</h1>
      <form onSubmit={submit} className="loginform">
        <input
          type="password"
          autoFocus
          autoComplete="current-password"
          placeholder="Passphrase"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
        />
        <button className="primary" type="submit" disabled={!passphrase || busy}>
          {busy ? 'Checking…' : 'Unlock'}
        </button>
      </form>
      {error && <div className="loginerror">{error}</div>}
      <p className="note">This device stays unlocked — you won't be asked again.</p>
    </div>
  )
}
