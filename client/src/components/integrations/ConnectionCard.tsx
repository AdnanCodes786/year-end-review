import { useState, type ReactNode } from 'react'
import { api } from '../../api'
import { useWorkspace } from '../../context/workspace'
import { SOURCE_LABEL, formatNumber } from '../../format'
import { useAction } from '../../hooks/useAction'
import type { Connection, Source } from '../../types'
import { ErrorAlert, LoadingStatus, WarningList } from '../Status'

interface ConnectionCardProps {
  source: Source
  connection: Connection | undefined
  /** What the app reads from this source. */
  reads: string
  /** Messages from the last connect request. */
  warnings: string[]
  /** Shows the connect form straight away instead of behind a button. */
  startOpen?: boolean
  /** Keeps the form visible when connected, for sources that are added to over time. */
  alwaysOpen?: boolean
  /** The connect form. */
  children: ReactNode
}

const focusFirstField = (form: HTMLDivElement | null) => form?.querySelector<HTMLElement>('button, input')?.focus()

/** One source: what it reads on the left, its current state or connect form on the right. */
export function ConnectionCard({ source, connection, reads, warnings, startOpen = false, alwaysOpen = false, children }: ConnectionCardProps) {
  const { reload, loading } = useWorkspace()
  const [open, setOpen] = useState(startOpen)
  const disconnect = useAction()
  const label = SOURCE_LABEL[source]

  const onDisconnect = () =>
    void disconnect.run(async () => {
      await api.disconnect(source)
      await reload()
    })

  const renderState = () => {
    if (!connection) {
      return loading ? <LoadingStatus label="Checking connection…" /> : <p className="muted">Status unavailable.</p>
    }
    if (connection.connected) {
      return (
        <>
          <div className="connected">
            <div>
              <p className="row">
                <span className="state-ok">✓ Connected</span>
                {connection.isSample && <span className="tag tag-sample">Sample data</span>}
              </p>
              <p className="connected-count">
                <strong>{formatNumber(connection.activityCount)}</strong> items loaded
              </p>
              <p className="muted small">{connection.label}</p>
            </div>
            <button type="button" className="btn btn-small" disabled={disconnect.busy} onClick={onDisconnect}>
              {disconnect.busy ? 'Disconnecting…' : 'Disconnect'}
              <span className="visually-hidden"> {label}</span>
            </button>
          </div>
          <WarningList warnings={warnings} />
          {alwaysOpen && children}
        </>
      )
    }
    if (alwaysOpen) return children
    return (
      <>
        <p className="muted">Not connected</p>
        {open && startOpen ? (
          children
        ) : open ? (
          <div ref={focusFirstField}>{children}</div>
        ) : (
          <button type="button" className="btn" onClick={() => setOpen(true)}>
            Connect {label}
          </button>
        )}
      </>
    )
  }

  return (
    <section className="connection" aria-labelledby={`conn-${source}`}>
      <div className="connection-about">
        <h3 id={`conn-${source}`} className={`source-${source}`}>
          <span className="source-dot" aria-hidden="true" />
          {label}
        </h3>
        <p className="muted">{reads}</p>
      </div>
      <div className="connection-state">
        {renderState()}
        {connection?.error && <ErrorAlert message={connection.error} />}
        {disconnect.error && <ErrorAlert message={disconnect.error} />}
      </div>
    </section>
  )
}
