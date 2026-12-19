import { ProvenanceTag, SourceBadge } from '../components/Badges'
import { InitiativeTracks } from '../components/InitiativeTracks'
import { MonthlyChart } from '../components/MonthlyChart'
import { NoActivityState } from '../components/NoActivityState'
import { PeriodPanel } from '../components/PeriodPanel'
import { ErrorAlert, PageHeader } from '../components/Status'
import { useWorkspace } from '../context/workspace'
import { formatDateRange, formatNumber } from '../format'
import type { ScreenId } from '../screens'
import { SOURCES, type Metrics, type Source } from '../types'

const MAX_INITIATIVES = 5
const MAX_PROJECTS = 8

type Figure = [label: string, value: number]

/** The leading figure for each source, then the supporting ones. */
function figuresFor(source: Source, t: Metrics['totals']): [Figure, ...Figure[]] {
  switch (source) {
    case 'github':
      return [
        ['pull requests merged', t.prsMerged],
        ['Pull requests opened', t.prsAuthored],
        ['Reviews given', t.reviewsGiven],
        ['Commits', t.commits],
        ['Repositories', t.reposContributed],
      ]
    case 'jira':
      return [
        ['tickets completed', t.ticketsCompleted],
        ['Tickets assigned', t.ticketsAssigned],
        ['Tickets reopened', t.ticketsReopened],
      ]
    case 'calendar':
      return [
        ['hours in meetings', t.meetingHours],
        ['Meetings', t.meetings],
      ]
    case 'files':
      return [
        ['entries of your own', t.notes + t.fileRecords],
        ['Notes', t.notes],
        ['Rows and events from files', t.fileRecords],
      ]
  }
}

function SourceTotals({ source, metrics, onConnect }: { source: Source; metrics: Metrics; onConnect: () => void }) {
  const [[leadLabel, leadValue], ...rest] = figuresFor(source, metrics.totals)
  return (
    <div className="total">
      <SourceBadge source={source} />
      {metrics.coverage[source] ? (
        <>
          <p className="total-figure">
            <strong>{formatNumber(leadValue)}</strong>
            {leadLabel}
          </p>
          <dl>
            {rest.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{formatNumber(value)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <>
          <p className="muted">{source === 'files' ? 'Nothing added yet.' : 'Not connected, so nothing is counted.'}</p>
          <button type="button" className="btn btn-small" onClick={onConnect}>
            {source === 'files' ? 'Add' : 'Connect'}
          </button>
        </>
      )}
    </div>
  )
}

function ProjectBars({ projects }: { projects: Metrics['byProject'] }) {
  const max = Math.max(1, ...projects.map((p) => p.count))
  return (
    <ul className="bars">
      {projects.map((p) => (
        <li key={`${p.source}-${p.name}`} className={`source-${p.source}`}>
          <span className="source-label">
            <span className="source-dot" aria-hidden="true" />
            {p.name}
          </span>
          <span className="bar-cell">
            <span className="bar-fill" style={{ width: `${(p.count / max) * 80}%` }} />
            <b>{formatNumber(p.count)}</b>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function DashboardScreen({ onNavigate }: { onNavigate: (id: ScreenId) => void }) {
  const { metrics, initiatives, includedCount, error, reload } = useWorkspace()
  const largest = [...initiatives].sort((a, b) => b.activityIds.length - a.activityIds.length).slice(0, MAX_INITIATIVES)

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Counted by code from your synced activity. Nothing on this page is written by AI." />
      {error && <ErrorAlert message={error} onRetry={() => void reload()} />}

      {!metrics || includedCount === 0 ? (
        !error && <NoActivityState purpose="see your numbers" onNavigate={onNavigate} />
      ) : (
        <>
          <PeriodPanel />

          <section className="section" aria-labelledby="totals-title">
            <div className="section-head">
              <h2 id="totals-title">{formatDateRange(metrics.range.from, metrics.range.to)}</h2>
              <ProvenanceTag kind="measured" />
            </div>
            <div className="totals">
              {SOURCES.map((source) => (
                <SourceTotals key={source} source={source} metrics={metrics} onConnect={() => onNavigate('integrations')} />
              ))}
            </div>
          </section>

          <section className="section" aria-labelledby="monthly-title">
            <div className="section-head">
              <h2 id="monthly-title">Items per month</h2>
              <ProvenanceTag kind="measured" />
            </div>
            <MonthlyChart monthly={metrics.monthly} />
          </section>

          <section className="section" aria-labelledby="initiatives-title">
            <div className="section-head">
              <div>
                <h2 id="initiatives-title">Linked initiatives</h2>
                <p className="muted">
                  {metrics.totals.linkedInitiatives === 0
                    ? 'No items refer to each other yet. Connecting more than one source makes this more likely.'
                    : `${formatNumber(metrics.totals.linkedInitiatives)} found. The ones with the most items are shown, which does not mean the most important.`}
                </p>
              </div>
              <ProvenanceTag kind="measured" />
            </div>
            {largest.length > 0 && <InitiativeTracks initiatives={largest} metrics={metrics} />}
          </section>

          <section className="section" aria-labelledby="projects-title">
            <div className="section-head">
              <h2 id="projects-title">Items per project</h2>
              <ProvenanceTag kind="measured" />
            </div>
            <ProjectBars projects={metrics.byProject.slice(0, MAX_PROJECTS)} />
          </section>
        </>
      )}
    </>
  )
}
