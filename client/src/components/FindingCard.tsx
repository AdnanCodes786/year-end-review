import type { Confidence, Finding } from '../types'
import { ConfidenceBadge, ProvenanceTag } from './Badges'
import { CorrectClaim } from './Corrections'
import { EvidenceChips } from './EvidenceChips'

/** The margin beside every AI claim: who wrote it, how sure it is, and what it rests on. */
export function EvidenceMargin({ confidence, evidenceIds }: { confidence: Confidence; evidenceIds: string[] }) {
  return (
    <div className="claim-margin">
      <ProvenanceTag kind="ai" />
      <ConfidenceBadge confidence={confidence} />
      <EvidenceChips ids={evidenceIds} />
    </div>
  )
}

export function FindingCard({ finding }: { finding: Finding }) {
  return (
    <article className="claim">
      <div className="claim-body">
        <h3>{finding.title}</h3>
        <p>{finding.text}</p>
        {finding.caveat && (
          <p className="caveat">
            <strong>Caveat:</strong> {finding.caveat}
          </p>
        )}
        <CorrectClaim title={finding.title} text={finding.text} evidenceIds={finding.evidenceIds} />
      </div>
      <EvidenceMargin confidence={finding.confidence} evidenceIds={finding.evidenceIds} />
    </article>
  )
}

export function FindingList({ findings, emptyText }: { findings: Finding[]; emptyText: string }) {
  if (findings.length === 0) return <p className="muted">{emptyText}</p>
  return (
    <div>
      {findings.map((finding, index) => (
        <FindingCard key={index} finding={finding} />
      ))}
    </div>
  )
}

export function InsufficientEvidence({ topics }: { topics: string[] }) {
  if (topics.length === 0) return null
  return (
    <section className="section" aria-label="Not enough evidence">
      <div>
        <h2>Not enough evidence</h2>
        <p className="muted">Your synced data can’t support conclusions on these topics, so none are given.</p>
      </div>
      <ul className="bullets">
        {topics.map((topic, index) => (
          <li key={index}>{topic}</li>
        ))}
      </ul>
    </section>
  )
}
