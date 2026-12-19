import { useWorkspace } from '../../context/workspace'
import type { Source } from '../../types'
import { SourceBadge } from '../Badges'

const MAX_QUESTIONS = 5

/** Ordered by usefulness. A question is offered only when every source it needs has data. */
const QUESTIONS: { text: string; needs: Source[] }[] = [
  { text: 'Which months drained me most, and why?', needs: [] },
  { text: 'What were the turning points of my year?', needs: [] },
  { text: 'What might I be blind to?', needs: [] },
  { text: 'Which piece of work can you trace from ticket to merged pull request?', needs: ['jira', 'github'] },
  { text: 'What were my biggest engineering contributions?', needs: ['github'] },
  { text: 'Which problems kept coming back after I fixed them?', needs: ['jira'] },
  { text: 'What did my meetings lead to?', needs: ['calendar', 'github'] },
  { text: 'Which projects took most of my effort?', needs: ['github'] },
  { text: 'Where did my meeting time go?', needs: ['calendar'] },
  { text: 'How did I help other people’s work through reviews?', needs: ['github'] },
  { text: 'Which tickets took longest to finish?', needs: ['jira'] },
  { text: 'What should I focus on improving next year?', needs: [] },
]

export function StarterQuestions({ onAsk }: { onAsk: (question: string) => void }) {
  const { activities } = useWorkspace()
  const available = new Set(activities.filter((a) => !a.private).map((a) => a.source))
  const questions = QUESTIONS.filter(({ needs }) => needs.every((source) => available.has(source))).slice(0, MAX_QUESTIONS)

  return (
    <section className="starters" aria-labelledby="starters-title">
      <h2 id="starters-title">Or start with one of these</h2>
      <ul>
        {questions.map(({ text, needs }) => (
          <li key={text}>
            <button type="button" className="starter" onClick={() => onAsk(text)}>
              {text}
              {needs.length > 0 && (
                <span className="row">
                  {needs.map((source) => (
                    <SourceBadge key={source} source={source} />
                  ))}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
