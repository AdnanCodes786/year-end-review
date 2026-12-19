import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { useWorkspace } from '../context/workspace'
import { useAction } from '../hooks/useAction'
import { ErrorAlert } from './Status'

/** Lets the user say what is wrong with one AI claim. Later answers take it into account. */
export function CorrectClaim({ title, text, evidenceIds }: { title: string; text: string; evidenceIds: string[] }) {
  const { corrections, applyCorrections } = useWorkspace()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const action = useAction()
  const claim = `${title}: ${text}`.slice(0, 1500)
  const saved = corrections.find((c) => c.claim === claim)

  if (saved) {
    return (
      <p className="small" role="status">
        <strong>Your correction:</strong> {saved.note}
      </p>
    )
  }
  if (!open) {
    return (
      <button type="button" className="btn-text small" onClick={() => setOpen(true)}>
        This isn’t right<span className="visually-hidden">: {title}</span>
      </button>
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void action.run(async () => applyCorrections(await api.addCorrection(claim, note.trim(), evidenceIds)))
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>
        <span>What is wrong or missing?</span>
        <textarea autoFocus rows={2} maxLength={500} required minLength={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {action.error && <ErrorAlert message={action.error} />}
      <div className="row">
        <button type="submit" className="btn btn-small btn-primary" disabled={action.busy || note.trim().length < 3}>
          Save correction
        </button>
        <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** Every saved correction, so the user can see what shapes the next result and take it back. */
export function CorrectionList() {
  const { corrections, applyCorrections } = useWorkspace()
  const action = useAction()
  if (corrections.length === 0) return null

  return (
    <details className="corrections">
      <summary>
        Your corrections ({corrections.length}), used the next time you generate and in every new answer
      </summary>
      <ul>
        {corrections.map((c) => (
          <li key={c.id}>
            <div>
              <p>{c.note}</p>
              <p className="muted small">About: {c.claim}</p>
            </div>
            <button
              type="button"
              className="btn btn-small"
              disabled={action.busy}
              onClick={() => void action.run(async () => applyCorrections(await api.removeCorrection(c.id)))}
            >
              Remove<span className="visually-hidden"> correction: {c.note}</span>
            </button>
          </li>
        ))}
      </ul>
      {action.error && <ErrorAlert message={action.error} />}
    </details>
  )
}
