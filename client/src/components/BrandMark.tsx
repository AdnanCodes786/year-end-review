/** A full circle made of three arcs, one per data source. Same artwork as public/favicon.svg. */
export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" fill="none" strokeWidth="6" aria-hidden="true">
      <circle cx="16" cy="16" r="12" stroke="var(--github)" strokeDasharray="22.1 53.3" transform="rotate(-87 16 16)" />
      <circle cx="16" cy="16" r="12" stroke="var(--jira)" strokeDasharray="22.1 53.3" transform="rotate(33 16 16)" />
      <circle cx="16" cy="16" r="12" stroke="var(--calendar)" strokeDasharray="22.1 53.3" transform="rotate(153 16 16)" />
    </svg>
  )
}
