import { useState } from 'react'
import { FindingList, InsufficientEvidence } from '../components/FindingCard'
import { GenerationPanel } from '../components/GenerationPanel'
import { NoActivityState } from '../components/NoActivityState'
import { PageHeader } from '../components/Status'
import { Tabs } from '../components/Tabs'
import { useWorkspace } from '../context/workspace'
import { useGenerated } from '../hooks/useGenerated'
import type { ScreenId } from '../screens'
import type { DimensionKey } from '../types'

const DIMENSIONS: { id: DimensionKey; label: string }[] = [
  { id: 'contribution', label: 'Contribution' },
  { id: 'execution', label: 'Execution' },
  { id: 'collaboration', label: 'Collaboration' },
  { id: 'quality', label: 'Quality and ownership' },
  { id: 'growth', label: 'Growth' },
]

export function InsightsScreen({ onNavigate }: { onNavigate: (id: ScreenId) => void }) {
  const { dataVersion, includedCount } = useWorkspace()
  const insights = useGenerated('insights', dataVersion)
  const [tab, setTab] = useState<DimensionKey>('contribution')
  const dimension = insights.data?.dimensions.find((d) => d.key === tab)

  return (
    <>
      <PageHeader
        title="Insights"
        subtitle="What the AI reads into your activity, across five dimensions. These are interpretations, not ratings."
      />
      {includedCount === 0 ? (
        <NoActivityState purpose="get insights" onNavigate={onNavigate} />
      ) : (
        <GenerationPanel
          generation={insights}
          noun="insights"
          intro="Every finding lists its evidence and how strong that evidence is."
          progressLabel="Reading your activity…"
          droppedCount={insights.data?.droppedFindings ?? 0}
        >
          <div>
            <Tabs label="Insight dimensions" tabs={DIMENSIONS} active={tab} onChange={setTab}>
              <div className="stack">
                <h2 className="visually-hidden">{DIMENSIONS.find((d) => d.id === tab)?.label}</h2>
                <FindingList
                  findings={dimension?.findings ?? []}
                  emptyText="Your data did not support any findings for this dimension."
                />
                <InsufficientEvidence topics={dimension?.insufficientEvidence ?? []} />
              </div>
            </Tabs>
          </div>
        </GenerationPanel>
      )}
    </>
  )
}
