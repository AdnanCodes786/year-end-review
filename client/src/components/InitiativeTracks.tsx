import { useWorkspace } from '../context/workspace'
import { SOURCE_LABEL, formatDateRange, formatMonth } from '../format'
import { SOURCES, type Activity, type Initiative, type Metrics } from '../types'

const MAX_MONTH_LABELS = 12

/** Maps a timestamp to a horizontal position (0–100) within the loaded period. */
function positionIn(range: Metrics['range']) {
  const start = Date.parse(`${range.from}T00:00:00Z`)
  const length = Math.max(1, Date.parse(`${range.to}T23:59:59Z`) - start)
  return (iso: string) => Math.min(100, Math.max(0, ((Date.parse(iso) - start) / length) * 100))
}

function Track({ initiative, metrics }: { initiative: Initiative; metrics: Metrics }) {
  const { activityById } = useWorkspace()
  const position = positionIn(metrics.range)
  const items = initiative.activityIds.map((id) => activityById.get(id)).filter((a): a is Activity => a !== undefined)
  const counts = SOURCES.map((source) => ({ source, count: items.filter((a) => a.source === source).length }))
    .filter(({ count }) => count > 0)
    .map(({ source, count }) => `${count} ${SOURCE_LABEL[source]}`)
  const start = position(initiative.startTs)

  return (
    <div
      className="track"
      role="img"
      aria-label={`${formatDateRange(initiative.startTs, initiative.endTs)}: ${counts.join(', ')}`}
    >
      {metrics.monthly.map(({ month }) => (
        <span key={month} className="track-tick" style={{ left: `${position(`${month}-01T00:00:00Z`)}%` }} />
      ))}
      <span className="track-span" style={{ left: `${start}%`, width: `${position(initiative.endTs) - start}%` }} />
      {items.map((a) => (
        <span key={a.id} className={`track-dot source-${a.source}`} style={{ left: `${position(a.ts)}%` }} title={a.title} />
      ))}
    </div>
  )
}

function MonthAxis({ metrics }: { metrics: Metrics }) {
  const position = positionIn(metrics.range)
  const every = Math.ceil(metrics.monthly.length / MAX_MONTH_LABELS)
  return (
    <div className="track-months" aria-hidden="true">
      {metrics.monthly.map(({ month }, index) =>
        index % every === 0 ? (
          <span key={month} style={{ left: `${position(`${month}-01T00:00:00Z`)}%` }}>
            {formatMonth(month)}
          </span>
        ) : null,
      )}
    </div>
  )
}

/** One initiative on its own time axis. */
export function InitiativeTrack({ initiative }: { initiative: Initiative }) {
  const { metrics } = useWorkspace()
  if (!metrics) return null
  return (
    <div>
      <MonthAxis metrics={metrics} />
      <Track initiative={initiative} metrics={metrics} />
    </div>
  )
}

/** Several initiatives on a shared time axis, so overlaps are visible. */
export function InitiativeTracks({ initiatives, metrics }: { initiatives: Initiative[]; metrics: Metrics }) {
  return (
    <div>
      <div className="track-row track-axis">
        <MonthAxis metrics={metrics} />
      </div>
      <ol>
        {initiatives.map((initiative) => (
          <li key={initiative.id} className="track-row">
            <div>
              <strong>{initiative.title}</strong>
              <p className="muted small">
                {initiative.activityIds.length} items, {formatDateRange(initiative.startTs, initiative.endTs)}
              </p>
            </div>
            <Track initiative={initiative} metrics={metrics} />
          </li>
        ))}
      </ol>
    </div>
  )
}
