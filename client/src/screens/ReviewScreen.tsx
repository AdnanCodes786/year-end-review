import { useState } from 'react'
import { api } from '../api'
import { NoActivityState } from '../components/NoActivityState'
import { PlanPanel } from '../components/review/PlanPanel'
import { ReportPanel } from '../components/review/ReportPanel'
import { PageHeader } from '../components/Status'
import { Tabs } from '../components/Tabs'
import { useWorkspace } from '../context/workspace'
import { useGenerated } from '../hooks/useGenerated'
import type { ScreenId } from '../screens'

type ReviewTab = 'plan' | 'report'

export function ReviewScreen({ onNavigate }: { onNavigate: (id: ScreenId) => void }) {
  const { dataVersion, includedCount } = useWorkspace()
  const [tab, setTab] = useState<ReviewTab>('plan')
  const plan = useGenerated(api.plan, dataVersion)
  const report = useGenerated(api.report, dataVersion)

  return (
    <>
      <PageHeader title="Year in Review" subtitle="What you did this year, what to improve, and a plan for the next one." />
      {includedCount === 0 ? (
        <NoActivityState purpose="build your review" onNavigate={onNavigate} />
      ) : (
        <div>
          <Tabs
            label="Plan and review"
            active={tab}
            onChange={setTab}
            tabs={[
              { id: 'plan', label: 'Year analysis and plan' },
              { id: 'report', label: 'Review and share' },
            ]}
          >
            {tab === 'plan' ? <PlanPanel generation={plan} /> : <ReportPanel generation={report} />}
          </Tabs>
        </div>
      )}
    </>
  )
}
