import { CONFIDENCE_LABEL, SOURCE_LABEL } from '../format'
import type { Confidence, Source } from '../types'

const CONFIDENCE_LEVEL: Record<Confidence, number> = { thin: 1, medium: 2, high: 3 }

export function SourceBadge({ source }: { source: Source }) {
  return (
    <span className={`source-label source-${source}`}>
      <span className="source-dot" aria-hidden="true" />
      {SOURCE_LABEL[source]}
    </span>
  )
}

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return (
    <span className={`confidence confidence-${confidence}`}>
      <span className="confidence-bars" aria-hidden="true">
        {[1, 2, 3].map((step) => (
          <i key={step} className={step <= CONFIDENCE_LEVEL[confidence] ? 'on' : undefined} />
        ))}
      </span>
      {CONFIDENCE_LABEL[confidence]}
    </span>
  )
}

/** Marks content as code-computed ("Measured") or model-written ("AI interpretation"). */
export function ProvenanceTag({ kind }: { kind: 'measured' | 'ai' }) {
  return kind === 'measured' ? (
    <span className="tag tag-measured" title="Computed by code from your synced data">
      Measured
    </span>
  ) : (
    <span className="tag tag-ai" title="Written by an AI model. Check it against the evidence.">
      AI interpretation
    </span>
  )
}
