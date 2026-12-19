import { useState, type FormEvent } from 'react'
import { BrandMark } from '../components/BrandMark'
import { ErrorAlert, Notice } from '../components/Status'

interface SignInScreenProps {
  message: string | null
  info: string | null
  firebaseEnabled: boolean
  onGoogle: () => Promise<void>
  onSignIn: (email: string, password: string) => Promise<void>
  onSignUp: (name: string, email: string, password: string) => Promise<void>
  onDemo: () => Promise<void>
  onResetPassword: (email: string) => Promise<void>
}

type Mode = 'signin' | 'signup'

const MODES: { id: Mode; label: string }[] = [
  { id: 'signin', label: 'Sign in' },
  { id: 'signup', label: 'Create account' },
]

/** Explains the product with one linked piece of work, as the app would show it. */
function Intro() {
  return (
    <section className="signin-intro" aria-label="About Engineering 360">
      <span className="brand">
        <BrandMark />
        Engineering 360
      </span>
      <div className="signin-pitch">
        <h1>See what your year of engineering adds up to</h1>
        <p>Links your GitHub, Jira and Calendar activity, counts what can be counted, and shows the evidence behind every AI answer.</p>
        <div className="signin-example">
          <p className="muted small">Example: one fix, traced across three tools</p>
          <ol className="trail">
            <li className="source-jira">
              <strong>Customers charged twice after a retry</strong>
              <span className="muted small">Jira ticket, January 12</span>
            </li>
            <li className="source-calendar">
              <strong>Design session: idempotency keys</strong>
              <span className="muted small">Meeting, January 20</span>
            </li>
            <li className="source-github">
              <strong>Add idempotency check to the charge endpoint</strong>
              <span className="muted small">Pull request merged, February 20</span>
            </li>
          </ol>
        </div>
      </div>
    </section>
  )
}

export function SignInScreen({
  message,
  info,
  firebaseEnabled,
  onGoogle,
  onSignIn,
  onSignUp,
  onDemo,
  onResetPassword,
}: SignInScreenProps) {
  const [mode, setMode] = useState<Mode>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const signingUp = mode === 'signup'
  const trimmedEmail = email.trim()
  const error = localError ?? message

  const validate = (): string | null => {
    if (!trimmedEmail.includes('@')) return 'Enter a valid email address.'
    if (!signingUp) return password ? null : 'Enter your password.'
    if (name.trim().length < 2) return 'Enter your full name (at least 2 characters).'
    if (password.length < 8) return 'Password must be at least 8 characters.'
    if (password !== confirm) return 'Passwords do not match.'
    return null
  }

  const run = async (action: () => Promise<void>) => {
    setLocalError(null)
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const problem = validate()
    if (problem) {
      setLocalError(problem)
      return
    }
    void run(() => (signingUp ? onSignUp(name.trim(), trimmedEmail, password) : onSignIn(trimmedEmail, password)))
  }

  const resetPassword = () => {
    if (!trimmedEmail.includes('@')) {
      setLocalError('Enter your email above first, then ask for a reset link.')
      return
    }
    void run(() => onResetPassword(trimmedEmail))
  }

  return (
    <main className="signin">
      <Intro />
      <section className="signin-panel" aria-label="Sign in or create an account">
        <div className="signin-form">
          <div className="segmented" role="group" aria-label="Choose an option">
            {MODES.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={mode === id}
                onClick={() => {
                  setMode(id)
                  setLocalError(null)
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {error && <ErrorAlert message={error} />}
          {info && <Notice tone="warn">{info}</Notice>}

          <form className="form" onSubmit={submit} noValidate>
            {signingUp && (
              <label>
                <span>Full name</span>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
              </label>
            )}
            <label>
              <span>Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <div className="field">
              <label>
                <span>{signingUp ? 'Password (at least 8 characters)' : 'Password'}</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={signingUp ? 'new-password' : 'current-password'}
                  required
                />
              </label>
              <button
                type="button"
                className="btn-text"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {signingUp && (
              <label>
                <span>Confirm password</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </label>
            )}
            {!signingUp && firebaseEnabled && (
              <div>
                <button type="button" className="btn-text" disabled={busy} onClick={resetPassword}>
                  Forgot password?
                </button>
              </div>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Working…' : signingUp ? 'Create account' : 'Sign in'}
            </button>
          </form>

          <p className="divider">{firebaseEnabled ? 'or continue with' : 'or try it first'}</p>

          {firebaseEnabled && (
            <button type="button" className="btn" disabled={busy} onClick={() => void run(onGoogle)}>
              Continue with Google
            </button>
          )}
          <button type="button" className="btn" disabled={busy} onClick={() => void run(onDemo)}>
            Continue as Demo Engineer
          </button>

          <p className="muted small">
            For personal reflection: no team rankings or scores. Saved connections are encrypted, and items you mark private never
            reach Gemini.
          </p>
        </div>
      </section>
    </main>
  )
}
