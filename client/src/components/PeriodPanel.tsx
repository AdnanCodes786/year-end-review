import { useWorkspace } from '../context/workspace'
import { formatDateRange, formatNumber, usefulWarnings } from '../format'
import { useSync } from '../hooks/useSync'
import { DateRangePicker } from './DateRangePicker'
import { ErrorAlert, Notice, WarningList } from './Status'

/** Chooses the analysis period and reloads every connected source for it. */
export function PeriodPanel() {
  const { range, setRange, metrics, connections } = useWorkspace()
  const { sync, syncing, result, error } = useSync()
  const connected = connections.some((c) => c.connected)
  const loaded = metrics?.range
  const outdated = connected && loaded !== undefined && (loaded.from !== range.from || loaded.to !== range.to)

  return (
    <div className="period">
      <div className="period-controls">
        <DateRangePicker range={range} onChange={setRange} />
        {connected && (
          <button type="button" className={`btn ${outdated ? 'btn-primary' : ''}`} disabled={syncing} onClick={() => void sync()}>
            {syncing ? 'Syncing…' : outdated ? 'Sync this period' : 'Sync again'}
          </button>
        )}
      </div>
      {outdated && !syncing && (
        <Notice>
          Loaded data covers {formatDateRange(loaded.from, loaded.to)}. Sync to load the dates you selected.
        </Notice>
      )}
      {error && <ErrorAlert message={error} onRetry={() => void sync()} />}
      <div className="period" role="status" aria-live="polite">
        {result && !syncing && !outdated && (
          <>
            <Notice tone="success">
              Synced {formatNumber(result.activities)} items, with {formatNumber(result.links)} links across{' '}
              {formatNumber(result.initiatives)} initiatives.
            </Notice>
            <WarningList warnings={usefulWarnings(result.warnings)} />
          </>
        )}
      </div>
    </div>
  )
}
