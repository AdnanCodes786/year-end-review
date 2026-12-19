import { useWorkspace } from '../context/workspace'
import type { ScreenId } from '../screens'
import { EmptyState, LoadingStatus } from './Status'

interface NoActivityStateProps {
  /** Completes the sentence "Connect a source to …". */
  purpose: string
  onNavigate: (id: ScreenId) => void
}

/** Explains why a screen has nothing to work with and offers the one step that fixes it. */
export function NoActivityState({ purpose, onNavigate }: NoActivityStateProps) {
  const { activities, connections, loading } = useWorkspace()
  const button = (id: ScreenId, label: string) => (
    <button type="button" className="btn btn-primary" onClick={() => onNavigate(id)}>
      {label}
    </button>
  )

  if (loading) return <LoadingStatus label="Loading your activity…" />

  if (activities.length > 0) {
    return (
      <EmptyState title="Every item is marked private" action={button('explorer', 'Review private items')}>
        Private items are left out of counts and AI analysis. Include at least one to continue.
      </EmptyState>
    )
  }
  if (connections.some((c) => c.connected)) {
    return (
      <EmptyState title="No activity in this period" action={button('integrations', 'Change the period')}>
        Your sources are connected, but nothing was found for the selected dates. Choose a different period and sync again.
      </EmptyState>
    )
  }
  return (
    <EmptyState title={`Connect a source to ${purpose}`} action={button('integrations', 'Connect a source')}>
      A public GitHub username or a few notes of your own are enough to start. You can add more later, or try sample data first.
    </EmptyState>
  )
}
