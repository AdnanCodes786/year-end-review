import { useEffect, useRef } from 'react'
import { useWorkspace } from '../context/workspace'
import { formatNumber } from '../format'
import { SCREENS, type ScreenId } from '../screens'
import { SourceBadge } from './Badges'

const ICON_PATHS: Record<ScreenId, string> = {
  analyst: 'M3 4h14v10H9l-4 3v-3H3z M6.5 8h7 M6.5 10.5h4',
  review: 'M4 5h12v12H4z M4 8.5h12 M7 3v3 M13 3v3 M7 13l2 2 4-4',
  explorer: 'M4 5h1 M8 5h8 M4 10h1 M8 10h8 M4 15h1 M8 15h8',
  dashboard: 'M3 17h14 M5 14v-4 M10 14V4 M15 14V7',
  insights: 'M9 4a5 5 0 1 0 0 10A5 5 0 0 0 9 4z M12.5 12.5 17 17',
  integrations: 'M7 3v4 M13 3v4 M5 7h10v3a5 5 0 0 1-10 0z M10 15v3',
}

function NavIcon({ id }: { id: ScreenId }) {
  return (
    <svg className="nav-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d={ICON_PATHS[id]} />
    </svg>
  )
}

export function Sidebar({ active, onSelect }: { active: ScreenId; onSelect: (id: ScreenId) => void }) {
  const { connections } = useWorkspace()
  const listRef = useRef<HTMLUListElement>(null)

  // On small screens the list scrolls sideways; keep the current screen in view.
  useEffect(() => {
    const list = listRef.current
    const current = list?.querySelector<HTMLElement>('[aria-current]')
    if (list && current) list.scrollLeft = current.offsetLeft - (list.clientWidth - current.offsetWidth) / 2
  }, [active])

  return (
    <aside className="sidebar" aria-label="Screens and sources">
      <nav aria-label="Main">
        <ul className="nav-list" ref={listRef}>
          {SCREENS.map(({ id, label, hint }) => (
            <li key={id}>
              <button
                type="button"
                className={`nav-item ${hint ? 'nav-item-lead' : ''}`}
                aria-current={id === active ? 'page' : undefined}
                onClick={() => onSelect(id)}
              >
                <NavIcon id={id} />
                <span>{label}</span>
                {hint && <span className="nav-hint">{hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {connections.length > 0 && (
        <ul className="source-summary" aria-label="Items loaded per source">
          {connections.map((c) => (
            <li key={c.source}>
              <SourceBadge source={c.source} />
              <span className="muted">{c.connected ? `${formatNumber(c.activityCount)} items` : 'Not connected'}</span>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
