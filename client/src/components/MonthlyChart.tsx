import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { formatMonth, formatNumber } from '../format'
import { SOURCES, type Metrics } from '../types'
import { SourceBadge } from './Badges'

const PLOT_HEIGHT = 200
const TOP = 10
const AXIS_WIDTH = 32
const LABEL_HEIGHT = 26
const BAR_GAP = 2
const MIN_BAND = 26
const MAX_BAR = 14

/** Picks a round gridline step that gives about four lines. */
function niceStep(max: number): number {
  const rough = Math.max(1, max / 4)
  const power = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 5, 10].map((n) => n * power).find((step) => step >= rough) ?? rough
}

/** A column with rounded top corners and a square base. */
function columnPath(x: number, width: number, height: number): string {
  const r = Math.min(3, width / 2, height)
  const base = TOP + PLOT_HEIGHT
  return `M${x} ${base}V${base - height + r}q0 ${-r} ${r} ${-r}h${width - 2 * r}q${r} 0 ${r} ${r}V${base}Z`
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

export function MonthlyChart({ monthly }: { monthly: Metrics['monthly'] }) {
  const { ref, width: available } = useWidth()
  const [active, setActive] = useState<number | null>(null)

  const max = Math.max(1, ...monthly.flatMap((m) => SOURCES.map((s) => m[s])))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)

  const band = Math.max(MIN_BAND, (available - AXIS_WIDTH) / Math.max(1, monthly.length))
  const width = AXIS_WIDTH + band * monthly.length
  const bar = Math.min(MAX_BAR, (band * 0.72 - (SOURCES.length - 1) * BAR_GAP) / SOURCES.length)
  const groupWidth = SOURCES.length * bar + (SOURCES.length - 1) * BAR_GAP
  const y = (value: number) => TOP + PLOT_HEIGHT * (1 - value / top)

  const month = active === null ? undefined : monthly[active]
  const monthLabel = (m: string) => `${formatMonth(m)} ${m.slice(0, 4)}`

  const onKeyDown = (event: KeyboardEvent) => {
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (direction === 0 || monthly.length === 0) return
    event.preventDefault()
    setActive((i) => (i === null ? 0 : (i + direction + monthly.length) % monthly.length))
  }

  return (
    <figure className="chart">
      <figcaption className="legend" aria-live="polite">
        <strong>{month ? monthLabel(month.month) : 'Whole period'}</strong>
        {SOURCES.map((source) => (
          <span key={source} className="row">
            <SourceBadge source={source} />
            <b>{formatNumber(month ? month[source] : monthly.reduce((sum, m) => sum + m[source], 0))}</b>
          </span>
        ))}
        {month && (
          <span className="muted">
            {formatNumber(month.meetingHours)} h in meetings, {formatNumber(month.weekendItems)} items on weekends
          </span>
        )}
      </figcaption>
      <div
        ref={ref}
        className="chart-scroll"
        tabIndex={0}
        role="group"
        aria-label="Monthly activity chart. Use the left and right arrow keys to read each month."
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        {available > 0 && (
          <svg width={width} height={TOP + PLOT_HEIGHT + LABEL_HEIGHT} aria-hidden="true">
            {active !== null && (
              <rect className="chart-band is-active" x={AXIS_WIDTH + active * band} y={0} width={band} height={TOP + PLOT_HEIGHT} />
            )}
            {ticks.map((tick) => (
              <g key={tick}>
                <line className={tick === 0 ? 'chart-base' : 'chart-grid'} x1={AXIS_WIDTH} x2={width} y1={y(tick)} y2={y(tick)} />
                <text className="chart-label" x={AXIS_WIDTH - 8} y={y(tick) + 4} textAnchor="end">
                  {formatNumber(tick)}
                </text>
              </g>
            ))}
            {monthly.map((m, index) => {
              const x = AXIS_WIDTH + index * band
              const start = x + (band - groupWidth) / 2
              return (
                <g key={m.month}>
                  {SOURCES.map((source, i) =>
                    m[source] > 0 ? (
                      <path
                        key={source}
                        className={`chart-bar source-${source}`}
                        d={columnPath(start + i * (bar + BAR_GAP), bar, (m[source] / top) * PLOT_HEIGHT)}
                      />
                    ) : null,
                  )}
                  <text className="chart-label" x={x + band / 2} y={TOP + PLOT_HEIGHT + 19} textAnchor="middle">
                    {formatMonth(m.month)}
                  </text>
                  <rect
                    className="chart-band"
                    x={x}
                    y={0}
                    width={band}
                    height={TOP + PLOT_HEIGHT + LABEL_HEIGHT}
                    onPointerEnter={() => setActive(index)}
                  />
                </g>
              )
            })}
          </svg>
        )}
      </div>
      <details className="data-table">
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Month</th>
              {SOURCES.map((source) => (
                <th key={source} scope="col">
                  <SourceBadge source={source} />
                </th>
              ))}
              <th scope="col">Meeting hours</th>
              <th scope="col">On weekends</th>
            </tr>
          </thead>
          <tbody>
            {monthly.map((m) => (
              <tr key={m.month}>
                <th scope="row">{monthLabel(m.month)}</th>
                {SOURCES.map((source) => (
                  <td key={source}>{formatNumber(m[source])}</td>
                ))}
                <td>{formatNumber(m.meetingHours)}</td>
                <td>{formatNumber(m.weekendItems)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
