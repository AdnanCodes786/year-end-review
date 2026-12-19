import type { Generated } from '../../hooks/useGenerated'
import type { ReportResult, ReportSectionKey } from '../../types'
import { ProvenanceTag } from '../Badges'
import { FindingList, InsufficientEvidence } from '../FindingCard'
import { GenerationPanel } from '../GenerationPanel'
import { SharePanel } from './SharePanel'

const SECTION_TITLE: Record<ReportSectionKey, string> = {
  contributions: 'Key contributions',
  initiatives: 'Initiatives',
  collaboration: 'Collaboration',
  execution: 'Execution',
  growth: 'Growth',
  challenges: 'Challenges',
  improvements: 'Areas to improve',
  recommendations: 'Recommendations for next year',
}

export function ReportPanel({ generation }: { generation: Generated<ReportResult> }) {
  const { data } = generation

  return (
    <GenerationPanel
      generation={generation}
      noun="review"
      intro="A summary and eight sections you can export with private items removed."
      progressLabel="Writing your year in review…"
      droppedCount={data?.droppedItems ?? 0}
    >
      {data && (
        <>
          <section className="section" aria-labelledby="summary-title">
            <div className="section-head">
              <h2 id="summary-title">Summary</h2>
              <ProvenanceTag kind="ai" />
            </div>
            <p className="lead">{data.summary}</p>
          </section>
          {data.sections.map((section) => (
            <section key={section.key} className="section" aria-labelledby={`section-${section.key}`}>
              <h2 id={`section-${section.key}`}>{SECTION_TITLE[section.key]}</h2>
              <FindingList findings={section.items} emptyText="Nothing here was supported by your data." />
            </section>
          ))}
          <InsufficientEvidence topics={data.insufficientEvidence} />
          <SharePanel />
        </>
      )}
    </GenerationPanel>
  )
}
