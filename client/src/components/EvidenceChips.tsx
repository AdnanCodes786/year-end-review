import { useWorkspace } from '../context/workspace'
import { SOURCE_LABEL } from '../format'

export function EvidenceChips({ ids }: { ids: string[] }) {
  const { activityById } = useWorkspace()
  if (ids.length === 0) return <p className="muted small">No evidence attached.</p>

  return (
    <ul className="chips" aria-label="Evidence">
      {ids.map((id) => {
        const activity = activityById.get(id)
        if (!activity) {
          return (
            <li key={id}>
              <span className="chip chip-missing" title="This item is no longer in your synced data">
                <span className="chip-text">{id}</span>
              </span>
            </li>
          )
        }
        const tooltip = `${SOURCE_LABEL[activity.source]}: ${activity.title}`
        const className = `chip source-${activity.source}`
        const content = (
          <>
            <span className="source-dot" aria-hidden="true" />
            <span className="chip-text">{activity.source === 'files' ? activity.title : id}</span>
          </>
        )
        return (
          <li key={id}>
            {activity.url ? (
              <a className={className} href={activity.url} target="_blank" rel="noreferrer noopener" title={tooltip}>
                {content}
                <span className="visually-hidden"> ({tooltip}, opens in a new tab)</span>
              </a>
            ) : (
              <span className={className} title={tooltip}>
                {content}
                <span className="visually-hidden"> ({tooltip})</span>
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
