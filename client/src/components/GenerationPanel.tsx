import type { ReactNode } from 'react'
import type { Generated } from '../hooks/useGenerated'
import { CorrectionList } from './Corrections'
import { GenerationProgress } from './GenerationProgress'
import { ErrorAlert, LoadingStatus, Notice } from './Status'

interface GenerationPanelProps {
  generation: Generated<unknown>
  /** What is generated: "plan", "review" or "insights". */
  noun: string
  intro: string
  progressLabel: string
  /** Claims the server discarded because their evidence could not be verified. */
  droppedCount: number
  /** Extra buttons beside the generate button. */
  actions?: ReactNode
  /** The finished result. */
  children: ReactNode
}

/** Shared frame for slow AI results: generate button, progress, error, stale and discarded-claim notices. */
export function GenerationPanel({ generation, noun, intro, progressLabel, droppedCount, actions, children }: GenerationPanelProps) {
  const { data, stale, loading, running, error, run } = generation
  const hasResult = data !== null

  if (loading) return <LoadingStatus label={`Loading your saved ${noun}…`} />

  return (
    <div className="stack">
      <div className="section-head">
        <p className="muted">{intro}</p>
        <div className="row">
          {actions}
          <button type="button" className={`btn ${hasResult ? '' : 'btn-primary'}`} onClick={() => void run()} disabled={running}>
            {running ? 'Generating…' : hasResult ? `Regenerate ${noun}` : `Generate ${noun}`}
          </button>
        </div>
      </div>
      <p className="visually-hidden" role="status">
        {hasResult && !running ? `Your ${noun} ${noun === 'insights' ? 'are' : 'is'} ready.` : ''}
      </p>
      <CorrectionList />
      {error && <ErrorAlert message={error} onRetry={() => void run()} />}
      {running ? (
        <GenerationProgress label={progressLabel} />
      ) : (
        hasResult && (
          <>
            {stale && <Notice tone="warn">Your data or corrections have changed since this was generated. Regenerate to bring it up to date.</Notice>}
            {droppedCount > 0 && (
              <Notice>
                {droppedCount} AI {droppedCount === 1 ? 'claim was' : 'claims were'} removed because their evidence or numbers could
                not be verified.
              </Notice>
            )}
            {children}
          </>
        )
      )}
    </div>
  )
}
