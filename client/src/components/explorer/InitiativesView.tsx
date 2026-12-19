import { useState } from 'react'
import { useWorkspace } from '../../context/workspace'
import { formatDateRange } from '../../format'
import type { Initiative } from '../../types'
import { InitiativeTrack } from '../InitiativeTracks'
import { EmptyState } from '../Status'
import { ActivityRow } from './ActivityRow'
import { LinkInspector } from './LinkInspector'

function InitiativeCard({ initiative }: { initiative: Initiative }) {
  const { activityById } = useWorkspace()
  const [inspecting, setInspecting] = useState(false)
  const items = initiative.activityIds
    .map((id) => activityById.get(id))
    .filter((a) => a !== undefined)
    .sort((a, b) => a.ts.localeCompare(b.ts))

  return (
    <article className="initiative">
      <header>
        <h2>{initiative.title}</h2>
        <p className="muted">
          {formatDateRange(initiative.startTs, initiative.endTs)}. {initiative.summary}
        </p>
      </header>
      <InitiativeTrack initiative={initiative} />
      <ol>
        {items.map((a) => (
          <ActivityRow key={a.id} activity={a} showPrivacyToggle={false} />
        ))}
      </ol>
      <button type="button" className="btn btn-small" aria-expanded={inspecting} onClick={() => setInspecting((v) => !v)}>
        {inspecting ? 'Close links' : 'Check links'}
      </button>
      {inspecting && <LinkInspector initiative={initiative} />}
    </article>
  )
}

export function InitiativesView() {
  const { initiatives } = useWorkspace()
  if (initiatives.length === 0) {
    return (
      <EmptyState title="No initiatives yet">
        An initiative forms when items refer to each other, such as a pull request that names a Jira ticket. Connecting more than
        one source makes this more likely.
      </EmptyState>
    )
  }
  return (
    <div className="stack">
      <p className="muted">
        Grouped by matching rules, not AI: shared ticket keys, pull request links, and similar wording within a few days. Check
        the links and correct any that are wrong.
      </p>
      {initiatives.map((i) => (
        <InitiativeCard key={i.id} initiative={i} />
      ))}
    </div>
  )
}
