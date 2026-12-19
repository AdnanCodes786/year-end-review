import { useState } from 'react'
import { ActivityTimeline } from '../components/explorer/ActivityTimeline'
import { InitiativesView } from '../components/explorer/InitiativesView'
import { NoActivityState } from '../components/NoActivityState'
import { ErrorAlert, PageHeader } from '../components/Status'
import { Tabs } from '../components/Tabs'
import { useWorkspace } from '../context/workspace'
import type { ScreenId } from '../screens'

type ExplorerTab = 'timeline' | 'initiatives'

export function ExplorerScreen({ onNavigate }: { onNavigate: (id: ScreenId) => void }) {
  const { activities, initiatives, error, reload } = useWorkspace()
  const [tab, setTab] = useState<ExplorerTab>('timeline')

  return (
    <>
      <PageHeader
        title="Activity Explorer"
        subtitle="Everything the analysis can see. Mark items private, and correct links that are wrong."
      />
      {error && <ErrorAlert message={error} onRetry={() => void reload()} />}
      {activities.length === 0 ? (
        !error && <NoActivityState purpose="see your timeline" onNavigate={onNavigate} />
      ) : (
        <div>
          <Tabs
            label="Explorer views"
            active={tab}
            onChange={setTab}
            tabs={[
              { id: 'timeline', label: 'Timeline' },
              { id: 'initiatives', label: `Initiatives (${initiatives.length})` },
            ]}
          >
            {tab === 'timeline' ? <ActivityTimeline /> : <InitiativesView />}
          </Tabs>
        </div>
      )}
    </>
  )
}
