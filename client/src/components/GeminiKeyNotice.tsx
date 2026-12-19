import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { useAction } from '../hooks/useAction'

/** Shown when the server has no Gemini key, because every AI screen needs one. */
export function GeminiKeyNotice() {
  const [ready, setReady] = useState(false)
  const [key, setKey] = useState('')
  const { run, busy, error } = useAction()

  if (ready) return null

  const save = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const { geminiConfigured } = await api.setGeminiKey(key.trim())
      setReady(geminiConfigured)
      setKey('')
    })
  }

  return (
    <section className="alert alert-warn gemini-key" aria-label="Gemini API key">
      <p>
        <strong>AI features need a Gemini API key.</strong> Paste one from Google AI Studio (kept in server memory only), or
        set <code>GEMINI_API_KEY</code> on the server.
      </p>
      <form onSubmit={save}>
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="Gemini API key"
          aria-label="Gemini API key"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary" disabled={busy || key.trim().length < 20}>
          {busy ? 'Saving…' : 'Save key'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
