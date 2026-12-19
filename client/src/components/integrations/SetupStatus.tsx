import { useWorkspace } from '../../context/workspace'
import { SOURCE_LABEL, formatNumber } from '../../format'
import type { ScreenId } from '../../screens'

const listFormat = new Intl.ListFormat('en')

/** Answers "what is connected, how much is loaded, and what should I do next?" */
export function SetupStatus({ onNavigate }: { onNavigate: (id: ScreenId) => void }) {
  const { connections } = useWorkspace()
  if (connections.length === 0) return null

  const connected = connections.filter((c) => c.connected)
  const missing = connections.filter((c) => !c.connected).map((c) => SOURCE_LABEL[c.source])
  const items = connected.reduce((sum, c) => sum + c.activityCount, 0)

  const next = () => {
    if (connected.length === 0) return 'Next: choose a period, then connect GitHub or add your own notes. Your activity loads straight away.'
    if (items === 0) return 'Next: nothing was found for these dates. Change the period and sync again.'
    if (missing.length > 0) return `Next: ask the analyst about your work, or add ${listFormat.format(missing)} to link more of it.`
    return 'Next: everything is in place. Ask the analyst about your work.'
  }

  return (
    <section className="setup" aria-label="Setup status">
      <p className="setup-count">
        {connected.length}
        <span> of {connections.length}</span>
      </p>
      <div>
        <h2>
          {connected.length === 0 ? 'No sources connected yet' : `Sources connected, ${formatNumber(items)} items loaded`}
        </h2>
        <p className="muted">{next()}</p>
      </div>
      {items > 0 && (
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('analyst')}>
          Ask the analyst
        </button>
      )}
    </section>
  )
}
