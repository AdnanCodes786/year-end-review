import { useState } from 'react'
import { api } from '../../api'
import { downloadText } from '../../format'
import { useAction } from '../../hooks/useAction'
import type { ShareResult } from '../../types'
import { ErrorAlert, LoadingStatus } from '../Status'

export function SharePanel() {
  const [shared, setShared] = useState<ShareResult | null>(null)
  const [copied, setCopied] = useState(false)
  const sharing = useAction()
  const copying = useAction()

  const share = () =>
    void sharing.run(async () => {
      setCopied(false)
      setShared(await api.share())
    })

  const copy = (markdown: string) =>
    void copying.run(async () => {
      await navigator.clipboard.writeText(markdown)
      setCopied(true)
    })

  return (
    <section className="section" aria-labelledby="share-title">
      <div className="section-head">
        <div>
          <h2 id="share-title">Share</h2>
          <p className="muted">Creates a Markdown copy without private items. Nothing is posted anywhere.</p>
        </div>
        <button type="button" className={`btn ${shared ? '' : 'btn-primary'}`} onClick={share} disabled={sharing.busy}>
          {shared ? 'Create again' : 'Create shareable copy'}
        </button>
      </div>
      {sharing.busy && <LoadingStatus label="Preparing your shareable copy…" />}
      {sharing.error && <ErrorAlert message={sharing.error} />}
      {shared && (
        <>
          <div className="section-head">
            <p className="small">
              {shared.excludedCount === 0
                ? 'There were no private items to leave out.'
                : `${shared.excludedCount} private ${shared.excludedCount === 1 ? 'item was' : 'items were'} left out.`}
            </p>
            <div className="row">
              <button type="button" className="btn btn-small" onClick={() => copy(shared.markdown)}>
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className="btn btn-small"
                onClick={() => downloadText('engineering-360-review.md', shared.markdown)}
              >
                Download (.md)
              </button>
              <span className="visually-hidden" role="status">
                {copied ? 'Copied to clipboard' : ''}
              </span>
            </div>
          </div>
          {copying.error && <ErrorAlert message="Could not copy. Select the text below instead." />}
          <textarea className="markdown-preview" aria-label="Shareable Markdown" readOnly rows={14} value={shared.markdown} />
        </>
      )}
    </section>
  )
}
