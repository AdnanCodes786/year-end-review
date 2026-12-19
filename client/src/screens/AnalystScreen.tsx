import { useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '../api'
import { AskForm } from '../components/analyst/AskForm'
import { StarterQuestions } from '../components/analyst/StarterQuestions'
import { EvidenceMargin } from '../components/FindingCard'
import { NoActivityState } from '../components/NoActivityState'
import { ErrorAlert, LoadingStatus, Notice } from '../components/Status'
import { useWorkspace } from '../context/workspace'
import type { ScreenId } from '../screens'
import type { ChatAnswer, ChatMessage } from '../types'

const CHALLENGE =
  'Challenge your previous answer: what evidence might contradict it, what are you assuming, and how sure are you really?'

const MAX_HISTORY = 29

interface Turn {
  message: ChatMessage
  answer?: ChatAnswer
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
  const { includedCount } = useWorkspace()
  const [turns, setTurns] = useState<Turn[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latestQuestion = useRef<HTMLLIElement>(null)

  const ask = async (history: Turn[]) => {
    setLoading(true)
    setError(null)
    try {
      const answer = await api.chat(history.slice(-MAX_HISTORY).map((t) => t.message))
      setTurns([...history, { message: { role: 'assistant', content: answer.answer }, answer }])
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  const send = (content: string) => {
    const history: Turn[] = [...turns, { message: { role: 'user', content } }]
    setTurns(history)
    void ask(history)
  }

  // Start reading at the question, not at the end of a long answer.
  useEffect(() => {
    if (turns.length > 0) latestQuestion.current?.scrollIntoView({ block: 'start' })
  }, [turns])

  const lastIndex = turns.length - 1
  const lastQuestionIndex = turns.findLastIndex((t) => t.message.role === 'user')

  return (
    <div className="analyst">
      {turns.length === 0 ? (
        <header className="analyst-intro">
          <h1>What do you want to know about your year?</h1>
          <p>Ask in plain words. Every answer lists the activity it relies on and how strong that evidence is.</p>
        </header>
      ) : (
        <h1>AI Analyst</h1>
      )}

      {includedCount === 0 && turns.length === 0 ? (
        <NoActivityState purpose="ask about your work" onNavigate={onNavigate} />
      ) : turns.length === 0 ? (
        <>
          <AskForm onAsk={send} busy={loading} />
          <StarterQuestions onAsk={send} />
        </>
      ) : (
        <>
          <ol className="conversation" aria-label="Conversation">
            {turns.map((turn, index) => (
              <li key={index} className="turn" ref={index === lastQuestionIndex ? latestQuestion : undefined}>
                {turn.answer ? (
                  <Answer
                    answer={turn.answer}
                    onChallenge={index === lastIndex && !loading ? () => send(CHALLENGE) : undefined}
                  />
                ) : (
                  <p className="turn-question">
                    <span className="visually-hidden">You asked: </span>
                    {turn.message.content}
                  </p>
                )}
              </li>
            ))}
          </ol>
          {loading && <LoadingStatus label="Reading your activity…" />}
          {error && <ErrorAlert message={error} onRetry={() => void ask(turns)} />}
          <AskForm onAsk={send} busy={loading} docked />
        </>
      )}
    </div>
  )
}
