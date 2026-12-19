import { api } from '../../api'
import { useWorkspace } from '../../context/workspace'
import { KIND_LABEL, formatDate } from '../../format'
import { useAction } from '../../hooks/useAction'
import type { Activity } from '../../types'
import { ErrorAlert } from '../Status'

interface ActivityRowProps {
  activity: Activity
  showPrivacyToggle?: boolean
}

export function ActivityRow({ activity, showPrivacyToggle = true }: ActivityRowProps) {
  const { replaceActivity } = useWorkspace()
  const toggle = useAction()

  return (
    <li className={`activity ${activity.private ? 'is-private' : ''}`}>
      <time dateTime={activity.ts}>{formatDate(activity.ts)}</time>
      <span className={`source-label source-${activity.source}`}>
        <span className="source-dot" aria-hidden="true" />
        {KIND_LABEL[activity.kind]}
      </span>
      <div className="activity-main">
        <p className="activity-title">
          {activity.url ? (
            <a href={activity.url} target="_blank" rel="noreferrer noopener">
              {activity.title}
              <span className="visually-hidden"> (opens in a new tab)</span>
            </a>
          ) : (
            activity.title
          )}
        </p>
        <p className="muted mono">{activity.id}</p>
        {activity.private && <span className="tag tag-private">Private, not analysed</span>}
        {toggle.error && <ErrorAlert message={toggle.error} />}
      </div>
      {showPrivacyToggle && (
        <label className="checkbox">
          <input
            type="checkbox"
            checked={activity.private}
            disabled={toggle.busy}
            onChange={(e) =>
              void toggle.run(async () => replaceActivity(await api.setPrivate(activity.id, e.target.checked)))
            }
          />
          <span>
            Private<span className="visually-hidden">: {activity.title}</span>
          </span>
        </label>
      )}
    </li>
  )
}
