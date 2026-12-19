import { useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '../api'
import { AskForm } from '../components/analyst/AskForm'
import { StarterQuestions } from '../components/analyst/StarterQuestions'
import { EvidenceMargin } from '../components/FindingCard'
import { NoActivityState } from '../components/NoActivityState'
import { ErrorAlert, LoadingStatus, Notice } from '../components/Status'
import { useWorkspace } from '../context/workspace'
import type { ScreenId } from '../screens'
import type { ChatAnswer, ChatTurn } from '../types'

const CHALLENGE =
  'Challenge your previous answer: what evidence might contradict it, what are you assuming, and how sure are you really?'

function Question({ text }: { text: string }) {
  return (
    <p className="turn-question">
      <span className="visually-hidden">You asked: </span>
      {text}
    </p>
  )
}

function Answer({ answer, onChallenge }: { answer: ChatAnswer; onChallenge?: () => void }) {
  return (
    <div className="claim">
      <div className="claim-body">
        {answer.thinEvidence && (
          <Notice tone="warn">Your data only weakly supports this answer. Treat it as a hint, not a conclusion.</Notice>
        )}
        <p>{answer.answer}</p>
        {onChallenge && (
          <div>
            <button type="button" className="btn btn-small" onClick={onChallenge}>
              Challenge this answer
            </button>
          </div>
        )}
      </div>
      <EvidenceMargin confidence={answer.confidence} evidenceIds={answer.evidenceIds} />
    </div>
  )
}

export function AnalystScreen({ onNavigate }: { onNavigate: (id: ScreenId) => void }) {
  const { includedCount, activityById } = useWorkspace()
  const [savedTurns, setTurns] = useState<ChatTurn[]>([])
  /** The question being answered, or the one that failed and can be retried. */
  const [pending, setPending] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latestQuestion = useRef<HTMLLIElement>(null)
  const hasAsked = useRef(false)

  // The server forgets answers about items that were made private, so they disappear here too
  const turns = savedTurns.filter((t) => !t.answer.evidenceIds.some((id) => activityById.get(id)?.private))

  useEffect(() => {
    let cancelled = false
    api
      .chatHistory()
      .then((saved) => !cancelled && setTurns(saved))
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setRestoring(false))
    return () => {
      cancelled = true
    }
  }, [])

  const send = async (question: string) => {
    hasAsked.current = true
    setPending(question)
    setLoading(true)
    setError(null)
    try {
      const turn = await api.ask(question)
      setTurns((list) => [...list, turn])
      setPending(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  const clear = async () => {
    if (!window.confirm('Delete this conversation? This cannot be undone.')) return
    try {
      setTurns(await api.clearChat())
      setPending(null)
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  // Start reading at the question, not at the end of a long answer.
  useEffect(() => {
    const question = latestQuestion.current
    question?.scrollIntoView({ block: 'start' })
    // Asking removes the form or button that had keyboard focus
    if (hasAsked.current && document.activeElement === document.body) question?.focus({ preventScroll: true })
  }, [savedTurns, pending])

  const lastIndex = turns.length - 1
  const empty = turns.length === 0 && pending === null
  const onAsk = (question: string) => void send(question)

  if (restoring) return <LoadingStatus label="Loading your conversation…" />

  return (
    <div className="analyst">
      {empty ? (
        <header className="analyst-intro">
          <h1>What do you want to know about your year?</h1>
          <p>Ask in plain words. Every answer lists the activity it relies on and how strong that evidence is.</p>
        </header>
      ) : (
        <div className="section-head">
          <h1>AI Analyst</h1>
          <button type="button" className="btn btn-small" onClick={() => void clear()} disabled={loading}>
            Delete conversation
          </button>
        </div>
      )}

      {empty && error && <ErrorAlert message={error} />}
      {includedCount === 0 && empty ? (
        <NoActivityState purpose="ask about your work" onNavigate={onNavigate} />
      ) : empty ? (
        <>
          <AskForm onAsk={onAsk} busy={loading} />
          <StarterQuestions onAsk={onAsk} />
        </>
      ) : (
        <>
          <ol className="conversation" aria-label="Conversation">
            {turns.map((turn, index) => (
              <li key={turn.askedAt} className="turn" tabIndex={-1} ref={index === lastIndex && pending === null ? latestQuestion : undefined}>
                <Question text={turn.question} />
                <Answer
                  answer={turn.answer}
                  onChallenge={index === lastIndex && !loading ? () => onAsk(CHALLENGE) : undefined}
                />
              </li>
            ))}
            {pending !== null && (
              <li className="turn" tabIndex={-1} ref={latestQuestion}>
                <Question text={pending} />
              </li>
            )}
          </ol>
          <p className="visually-hidden" role="status">
            {!loading && pending === null ? 'The answer is ready.' : ''}
          </p>
          {loading && <LoadingStatus label="Reading your activity…" />}
          {error && <ErrorAlert message={error} onRetry={pending === null ? undefined : () => onAsk(pending)} />}
          <AskForm onAsk={onAsk} busy={loading} docked />
        </>
      )}
    </div>
  )
}
