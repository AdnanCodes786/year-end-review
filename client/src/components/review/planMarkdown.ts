import type { Finding, QuarterReview, YearPlanResult } from '../../types'

/** "3 pull requests, 12 commits", leaving out zero counts. Empty when nothing happened. */
export function quarterCounts(q: QuarterReview): string {
  const counts: [number, string, string][] = [
    [q.ticketsCreated, 'ticket created', 'tickets created'],
    [q.ticketsResolved, 'ticket resolved', 'tickets resolved'],
    [q.prs, 'pull request', 'pull requests'],
    [q.commits, 'commit', 'commits'],
    [q.reviews, 'review', 'reviews'],
    [q.meetings, 'meeting', 'meetings'],
    [q.fileEntries, 'entry of your own', 'entries of your own'],
  ]
  return counts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
    .join(', ')
}

const bullet = (f: Pick<Finding, 'title' | 'text' | 'caveat'>) => `- **${f.title}:** ${f.text}${f.caveat ? ` _(${f.caveat})_` : ''}`

/** Formats the year analysis and plan as Markdown for download. */
export function planToMarkdown(plan: YearPlanResult): string {
  const lines: string[] = ['# Year analysis and plan', '', `**${plan.headline}**`, '', plan.yearSummary, '']
  const section = (title: string, body: string[]) => {
    if (body.length > 0) lines.push(`## ${title}`, ...body, '')
  }
  const work = (source: string) => plan.workDone.filter((w) => w.source === source).map(bullet)

  section(
    'Quarter by quarter',
    plan.timeline.map((q) => `- **${q.quarter}** (${quarterCounts(q) || 'no recorded activity'})${q.summary ? `: ${q.summary}` : ''}`),
  )
  section('Tasks from Jira', work('jira'))
  section('Code on GitHub', work('github'))
  section('Meetings', work('calendar'))
  section('From your notes and files', work('files'))
  section('Turning points', plan.turningPoints.map(bullet))
  section('What worked well', plan.strengthsObserved.map(bullet))
  section('Possible blind spots', plan.blindSpots.map(bullet))
  section(
    'Mistakes and how to improve',
    plan.mistakes.flatMap((m) => [bullet(m), `  - Do differently: ${m.improvement}`]),
  )
  section(
    'Plan for next year',
    plan.quarterlyRoadmap.flatMap((g) => [`### ${g.quarter}: ${g.title}`, g.rationale, ...g.concreteSteps.map((s) => `- [ ] ${s}`), '']),
  )
  section('Not enough evidence', plan.insufficientEvidence.map((t) => `- ${t}`))
  return lines.join('\n')
}
