import { useEffect, useState } from 'react'
import { LoadingStatus } from './Status'

/** Shown during slow AI calls, with an elapsed-time counter that is not announced every second. */
export function GenerationProgress({ label }: { label: string }) {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className="stack">
      <div className="row">
        <LoadingStatus label={`${label} This usually takes 10 to 40 seconds.`} />
        <span className="muted small" aria-hidden="true">
          {seconds}s
        </span>
      </div>
      <div aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <div key={n} className="skeleton">
            <span />
            <span />
            <span />
          </div>
        ))}
      </div>
    </div>
  )
}
