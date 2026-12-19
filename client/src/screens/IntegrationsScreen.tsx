import { CalendarCard } from '../components/integrations/CalendarCard'
import { GithubCard } from '../components/integrations/GithubCard'
import { JiraCard } from '../components/integrations/JiraCard'
import { SampleWorkspace } from '../components/integrations/SampleWorkspace'
import { SetupStatus } from '../components/integrations/SetupStatus'
import { PeriodPanel } from '../components/PeriodPanel'
import { ErrorAlert, PageHeader } from '../components/Status'
import { useWorkspace } from '../context/workspace'
import type { ScreenId } from '../screens'
import type { Source } from '../types'

export function IntegrationsScreen({ onNavigate }: { onNavigate: (id: ScreenId) => void }) {
  const { connections, error, reload } = useWorkspace()
  const find = (source: Source) => connections.find((c) => c.source === source)

  return (
    <>
      <PageHeader title="Integrations" subtitle="Connect the tools you work in. Access is read-only, and GitHub alone is enough to start." />
      {error && <ErrorAlert message={error} onRetry={() => void reload()} />}
      <SetupStatus onNavigate={onNavigate} />

      <section className="section" aria-labelledby="period-title">
        <h2 id="period-title">Period</h2>
        <PeriodPanel />
      </section>

      <section className="section" aria-labelledby="sources-title">
        <h2 id="sources-title">Sources</h2>
        <div>
          <GithubCard connection={find('github')} />
          <JiraCard connection={find('jira')} />
          <CalendarCard connection={find('calendar')} />
        </div>
      </section>

      <SampleWorkspace />
    </>
  )
}
