import { api } from '../../api'
import { useWorkspace } from '../../context/workspace'
import { useAction } from '../../hooks/useAction'
import { ErrorAlert } from '../Status'

/** Fictional demo data. Kept below the real sources and unavailable once one of them is connected. */
export function SampleWorkspace() {
  const { connections, setConnections, reload } = useWorkspace()
  const { run, busy, error } = useAction()
  const samples = connections.filter((c) => c.isSample)
  const hasRealSource = connections.some((c) => c.connected && !c.isSample)

  const load = () =>
    void run(async () => {
      setConnections(await api.connectSample())
      await reload()
    })

  const remove = () =>
    void run(async () => {
      for (const { source } of samples) await api.disconnect(source)
      await reload()
    })

  const describe = () => {
    if (samples.length > 0) return 'You are looking at a fictional engineer’s 2026. Remove it before connecting your own sources.'
    if (hasRealSource) return 'Not available while your own sources are connected, because it would replace them.'
    return 'Look around with a fictional engineer’s 2026 across GitHub, Jira, Calendar and a journal. Nothing to connect.'
  }

  return (
    <section className="sample" aria-labelledby="sample-title">
      <div>
        <h2 id="sample-title">
          Just exploring? <span className="tag tag-sample">Sample data</span>
        </h2>
        <p className="muted">{describe()}</p>
      </div>
      {samples.length > 0 ? (
        <button type="button" className="btn" disabled={busy} onClick={remove}>
          {busy ? 'Removing…' : 'Remove sample data'}
        </button>
      ) : (
        !hasRealSource && (
          <button type="button" className="btn" disabled={busy} onClick={load}>
            {busy ? 'Loading…' : 'Load sample workspace'}
          </button>
        )
      )}
      {error && <ErrorAlert message={error} />}
    </section>
  )
}
