import { useEffect, useRef, useState } from 'react'
import { BrandMark } from './components/BrandMark'
import { GeminiKeyNotice } from './components/GeminiKeyNotice'
import { PrivacyNote } from './components/PrivacyNote'
import { Sidebar } from './components/Sidebar'
import { ErrorAlert, LoadingStatus } from './components/Status'
import { useWorkspace } from './context/workspace'
import { WorkspaceProvider } from './context/WorkspaceProvider'
import { useBootstrap } from './hooks/useBootstrap'
import { SCREENS, type ScreenId } from './screens'
import { AnalystScreen } from './screens/AnalystScreen'
import { DashboardScreen } from './screens/DashboardScreen'
import { ExplorerScreen } from './screens/ExplorerScreen'
import { InsightsScreen } from './screens/InsightsScreen'
import { IntegrationsScreen } from './screens/IntegrationsScreen'
import { ReviewScreen } from './screens/ReviewScreen'
import { SignInScreen } from './screens/SignInScreen'

interface HeaderProps {
  authEnabled: boolean
  userLabel: string | null
  userEmail: string | null
  onSignOut: () => void
}

function Header({ authEnabled, userLabel, userEmail, onSignOut }: HeaderProps) {
  const { connections } = useWorkspace()

  return (
    <header className="topbar">
      <span className="brand">
        <BrandMark />
        YearTrace
      </span>
      {connections.some((c) => c.isSample) && (
        <span className="tag tag-sample">
          Sample<span className="wide-only">&nbsp;data</span>
        </span>
      )}
      {authEnabled ? (
        <>
          <span className="account wide-only" title={userEmail ?? undefined}>
            {userLabel ?? 'Engineer'}
          </span>
          <button type="button" className="btn btn-small" onClick={onSignOut}>
            Log out
          </button>
        </>
      ) : (
        <span className="small muted">Sign-in is off (development)</span>
      )}
    </header>
  )
}

function Shell({ geminiConfigured, ...account }: HeaderProps & { geminiConfigured: boolean }) {
  const [active, setActive] = useState<ScreenId>('analyst')
  const mainRef = useRef<HTMLElement>(null)
  const panel = (id: ScreenId) => ({ hidden: id !== active, className: 'screen' })

  useEffect(() => {
    const label = SCREENS.find((s) => s.id === active)?.label
    document.title = `${label} – YearTrace`
    return () => {
      document.title = 'YearTrace'
    }
  }, [active])

  const select = (id: ScreenId) => {
    setActive(id)
    window.scrollTo(0, 0)
  }

  /** For links inside a screen: the clicked button disappears, so focus moves to the new screen. */
  const navigate = (id: ScreenId) => {
    select(id)
    mainRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header {...account} />
      <Sidebar active={active} onSelect={select} />
      <div className="content">
        <main id="main" tabIndex={-1} ref={mainRef}>
          {!geminiConfigured && <GeminiKeyNotice />}
          <div {...panel('analyst')}>
            <AnalystScreen onNavigate={navigate} />
          </div>
          <div {...panel('review')}>
            <ReviewScreen onNavigate={navigate} />
          </div>
          <div {...panel('explorer')}>
            <ExplorerScreen onNavigate={navigate} />
          </div>
          <div {...panel('dashboard')}>
            <DashboardScreen onNavigate={navigate} />
          </div>
          <div {...panel('insights')}>
            <InsightsScreen onNavigate={navigate} />
          </div>
          <div {...panel('integrations')}>
            <IntegrationsScreen onNavigate={navigate} />
          </div>
        </main>
        <PrivacyNote />
      </div>
    </div>
  )
}

export default function App() {
  const { state, retry, signInGoogle, signInEmail, signUpEmail, signInDemo, resetPassword, signOut } = useBootstrap()

  switch (state.phase) {
    case 'loading':
      return (
        <main className="center-screen">
          <LoadingStatus label="Starting YearTrace…" />
        </main>
      )
    case 'error':
      return (
        <main className="center-screen">
          <ErrorAlert message={state.message} onRetry={retry} />
        </main>
      )
    case 'signin':
      return (
        <SignInScreen
          message={state.message}
          info={state.info}
          firebaseEnabled={state.firebaseEnabled}
          onGoogle={signInGoogle}
          onSignIn={signInEmail}
          onSignUp={signUpEmail}
          onDemo={signInDemo}
          onResetPassword={resetPassword}
        />
      )
    case 'ready':
      return (
        <WorkspaceProvider>
          <Shell
            authEnabled={state.authEnabled}
            userLabel={state.userLabel}
            userEmail={state.userEmail}
            geminiConfigured={state.geminiConfigured}
            onSignOut={() => void signOut()}
          />
        </WorkspaceProvider>
      )
  }
}
