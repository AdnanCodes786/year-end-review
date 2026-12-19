import { useWorkspace } from '../../context/workspace'
import { downloadText, formatNumber } from '../../format'
import type { Generated } from '../../hooks/useGenerated'
import type { Mistake, QuarterReview, Source, WorkItem, YearPlanGoal, YearPlanResult } from '../../types'
import { ProvenanceTag } from '../Badges'
import { CorrectClaim } from '../Corrections'
import { EvidenceChips } from '../EvidenceChips'
import { EvidenceMargin, FindingList, InsufficientEvidence } from '../FindingCard'
import { GenerationPanel } from '../GenerationPanel'
import { planToMarkdown, quarterCounts } from './planMarkdown'

function Goal({ goal }: { goal: YearPlanGoal }) {
  return (
    <article className="claim goal">
      <p className="goal-quarter">{goal.quarter}</p>
      <div className="claim-body">
        <div>
          <h3>{goal.title}</h3>
          <p className="muted small">{goal.focusArea}</p>
        </div>
        <p>{goal.rationale}</p>
        <ul className="steps">
          {goal.concreteSteps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ul>
        <CorrectClaim title={goal.title} text={goal.rationale} evidenceIds={goal.evidenceIds} />
      </div>
      <EvidenceMargin confidence={goal.confidence} evidenceIds={goal.evidenceIds} />
    </article>
  )
}

const WORK_GROUPS: { source: Source; title: string; empty: string }[] = [
  { source: 'jira', title: 'Tasks from Jira', empty: 'No Jira tickets in this period support a summary.' },
  { source: 'github', title: 'Code on GitHub', empty: 'No GitHub work in this period supports a summary.' },
  { source: 'calendar', title: 'Meetings', empty: 'No calendar meetings in this period support a summary.' },
  { source: 'files', title: 'From your notes and files', empty: 'No notes or files in this period support a summary.' },
]

function Quarter({ review }: { review: QuarterReview }) {
  const [year, quarter] = review.quarter.split('-')
  const counts = quarterCounts(review)
  return (
    <article className="claim goal">
      <p className="goal-quarter">{quarter}</p>
      <div className="claim-body">
        <p className="muted small">{counts ? `${year}: ${counts}` : `${year}: no recorded activity`}</p>
        {review.summary && <p>{review.summary}</p>}
      </div>
      {review.summary && (
        <div className="claim-margin">
          <ProvenanceTag kind="ai" />
          <EvidenceChips ids={review.evidenceIds} />
        </div>
      )}
    </article>
  )
}

function WorkList({ items, emptyText }: { items: WorkItem[]; emptyText: string }) {
  if (items.length === 0) return <p className="muted">{emptyText}</p>
  return (
    <div>
      {items.map((item, index) => (
        <article key={index} className="claim">
          <div className="claim-body">
            <h3>{item.title}</h3>
            <p>{item.text}</p>
            {item.caveat && (
              <p className="caveat">
                <strong>Caveat:</strong> {item.caveat}
              </p>
            )}
          </div>
          <div className="claim-margin">
            <ProvenanceTag kind="ai" />
            <EvidenceChips ids={item.evidenceIds} />
          </div>
        </article>
      ))}
    </div>
  )
}

function MistakeCard({ mistake }: { mistake: Mistake }) {
  return (
    <article className="claim">
      <div className="claim-body">
        <h3>{mistake.title}</h3>
        <p>{mistake.text}</p>
        <p>
          <strong>Do differently:</strong> {mistake.improvement}
        </p>
        {mistake.caveat && (
          <p className="caveat">
            <strong>Caveat:</strong> {mistake.caveat}
          </p>
        )}
        <CorrectClaim title={mistake.title} text={mistake.text} evidenceIds={mistake.evidenceIds} />
      </div>
      <EvidenceMargin confidence={mistake.confidence} evidenceIds={mistake.evidenceIds} />
    </article>
  )
}

function Plan({ plan }: { plan: YearPlanResult }) {
  return (
    <>
      <section className="section" aria-labelledby="plan-headline">
        <ProvenanceTag kind="ai" />
        <h2 id="plan-headline" className="headline">
          {plan.headline}
        </h2>
        <p className="lead">{plan.yearSummary}</p>
      </section>

      <section className="section" aria-labelledby="timeline-title">
        <h2 id="timeline-title">Your year, quarter by quarter</h2>
        <div>
          {plan.timeline.map((review) => (
            <Quarter key={review.quarter} review={review} />
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="turning-title">
        <h2 id="turning-title">Turning points</h2>
        <FindingList findings={plan.turningPoints} emptyText="Your data shows no clear turning point." />
      </section>

      <section className="section" aria-labelledby="work-title">
        <h2 id="work-title">What you did</h2>
        {WORK_GROUPS.map(({ source, title, empty }) => (
          <section key={source} className="stack" aria-label={title}>
            <p className="muted">{title}</p>
            <WorkList items={plan.workDone.filter((w) => w.source === source)} emptyText={empty} />
          </section>
        ))}
      </section>

      {plan.strengthsObserved.length > 0 && (
        <section className="section" aria-labelledby="strengths-title">
          <h2 id="strengths-title">What worked well</h2>
          <FindingList findings={plan.strengthsObserved} emptyText="" />
        </section>
      )}

      <section className="section" aria-labelledby="blind-title">
        <h2 id="blind-title">Possible blind spots</h2>
        <FindingList
          findings={plan.blindSpots}
          emptyText="No blind spots could be supported with evidence. Adding your own notes makes them easier to find."
        />
      </section>

      <section className="section" aria-labelledby="mistakes-title">
        <h2 id="mistakes-title">Mistakes and how to improve</h2>
        {plan.mistakes.length > 0 ? (
          <div>
            {plan.mistakes.map((mistake, index) => (
              <MistakeCard key={index} mistake={mistake} />
            ))}
          </div>
        ) : (
          <p className="muted">Your data shows no clear mistakes. That may only mean they weren’t recorded.</p>
        )}
      </section>

      <section className="section" aria-labelledby="roadmap-title">
        <h2 id="roadmap-title">Plan for next year</h2>
        {plan.quarterlyRoadmap.length > 0 ? (
          <div>
            {plan.quarterlyRoadmap.map((goal, index) => (
              <Goal key={index} goal={goal} />
            ))}
          </div>
        ) : (
          <p className="muted">There is too little evidence for a realistic plan. Connect another source or add notes, then regenerate.</p>
        )}
      </section>

      <InsufficientEvidence topics={plan.insufficientEvidence} />
    </>
  )
}

export function PlanPanel({ generation }: { generation: Generated<YearPlanResult> }) {
  const { includedCount } = useWorkspace()
  const { data } = generation

  return (
    <GenerationPanel
      generation={generation}
      noun="plan"
      intro={`What you did this year, what went wrong and what to do next, drawn from ${formatNumber(includedCount)} items.`}
      progressLabel="Reviewing your year and building the plan…"
      droppedCount={data?.droppedItems ?? 0}
      actions={
        data && (
          <button type="button" className="btn" onClick={() => downloadText('year-end-plan.md', planToMarkdown(data))}>
            Download (.md)
          </button>
        )
      }
    >
      {data && <Plan plan={data} />}
    </GenerationPanel>
  )
}
