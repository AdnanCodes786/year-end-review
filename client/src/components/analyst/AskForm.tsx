import { useState, type FormEvent } from 'react'
import { useWorkspace } from '../../context/workspace'
import { SOURCE_LABEL, formatNumber } from '../../format'

interface AskFormProps {
  onAsk: (question: string) => void
  busy: boolean
  /** Keeps a compact version of the form at the bottom of the screen during a conversation. */
  docked?: boolean
}

export function AskForm({ onAsk, busy, docked = false }: AskFormProps) {
  const { connections, includedCount } = useWorkspace()
  const [draft, setDraft] = useState('')
  const question = draft.trim()
  const sources = connections.filter((c) => c.connected).map((c) => SOURCE_LABEL[c.source])

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (!question || busy) return
    onAsk(question)
    setDraft('')
  }

  return (
    <form className={docked ? 'ask-docked' : undefined} onSubmit={submit}>
      <div className="ask-box">
        <textarea
          aria-label="Your question"
          value={draft}
          rows={docked ? 1 : 2}
          maxLength={2000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={docked ? 'Ask a follow-up, or disagree with an answer' : 'Which work had the most impact, and why?'}
        />
        <div className="ask-foot">
          <span className="muted small">
            Answers draw on {formatNumber(includedCount)} items{sources.length > 0 && ` from ${sources.join(', ')}`}
          </span>
          <button type="submit" className="btn btn-primary" disabled={busy || !question}>
            Ask
          </button>
        </div>
      </div>
    </form>
  )
}
