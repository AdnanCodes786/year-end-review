/* Mirrors recap/server/src/types.ts and recap/API.md. */

export type Source = 'github' | 'jira' | 'calendar' | 'files'
export const SOURCES: readonly Source[] = ['github', 'jira', 'calendar', 'files']

export type ActivityKind = 'pr' | 'commit' | 'review' | 'issue' | 'ticket' | 'meeting' | 'note' | 'record'
export type Confidence = 'high' | 'medium' | 'thin'
export type LinkBasis = 'jira_key' | 'pr_url' | 'time_window' | 'semantic'
export type LinkStatus = 'auto' | 'confirmed' | 'rejected' | 'manual'

export interface Activity {
  id: string
  source: Source
  kind: ActivityKind
  ts: string
  title: string
  body: string
  url: string
  refs: string[]
  private: boolean
  meta: Record<string, string | number | boolean | null>
}

export interface Link {
  id: string
  from: string
  to: string
  basis: LinkBasis
  confidence: Confidence
  status: LinkStatus
  reason: string
}

export interface Initiative {
  id: string
  title: string
  summary: string
  activityIds: string[]
  sources: Source[]
  startTs: string
  endTs: string
}

export interface Connection {
  source: Source
  connected: boolean
  label: string
  isSample: boolean
  activityCount: number
  error?: string
  warnings?: string[]
}

export interface Metrics {
  range: { from: string; to: string }
  totals: {
    prsAuthored: number
    prsMerged: number
    reviewsGiven: number
    commits: number
    reposContributed: number
    ticketsAssigned: number
    ticketsCompleted: number
    ticketsReopened: number
    meetings: number
    meetingHours: number
    linkedInitiatives: number
    notes: number
    fileRecords: number
  }
  monthly: (Record<Source, number> & { month: string; meetingHours: number; weekendItems: number })[]
  byProject: { name: string; source: Source; count: number }[]
  coverage: Record<Source, boolean>
}

export interface Finding {
  title: string
  text: string
  evidenceIds: string[]
  confidence: Confidence
  caveat: string
}

export type DimensionKey = 'contribution' | 'execution' | 'collaboration' | 'quality' | 'growth'

export interface InsightsResult {
  dimensions: { key: DimensionKey; findings: Finding[]; insufficientEvidence: string[] }[]
  droppedFindings: number
}

export type ReportSectionKey =
  | 'contributions'
  | 'initiatives'
  | 'collaboration'
  | 'execution'
  | 'growth'
  | 'challenges'
  | 'improvements'
  | 'recommendations'

export interface ReportResult {
  summary: string
  sections: { key: ReportSectionKey; items: Finding[] }[]
  insufficientEvidence: string[]
  droppedItems: number
}

export interface ChatAnswer {
  answer: string
  evidenceIds: string[]
  confidence: Confidence
  thinEvidence: boolean
}

export interface AuthUser {
  uid: string
  name: string
  email: string
}

export interface AppConfig {
  authRequired: boolean
  authMode?: 'firebase' | 'local' | 'off'
  geminiConfigured: boolean
  firebase: Record<string, string> | null
}

export interface SyncResult {
  activities: number
  links: number
  initiatives: number
  warnings: string[]
}

export interface LinkUpdate {
  links: Link[]
  initiatives: Initiative[]
}

export interface DateRange {
  from: string
  to: string
}

export interface BulkPrivacy {
  field: 'repo' | 'source'
  value: string
  private: boolean
}

export interface YearPlanGoal {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4'
  title: string
  focusArea: string
  rationale: string
  concreteSteps: string[]
  evidenceIds: string[]
  confidence: Confidence
}

/** Work that was done. Unlike a finding it has no confidence rating, since its evidence is the work itself. */
export interface WorkItem extends Omit<Finding, 'confidence'> {
  source: Source
}

export interface Mistake extends Finding {
  improvement: string
}

/** Counts are measured by the server. The summary is AI text, or null when nothing supports one. */
export interface QuarterReview {
  quarter: string
  prs: number
  commits: number
  reviews: number
  ticketsCreated: number
  ticketsResolved: number
  meetings: number
  fileEntries: number
  summary: string | null
  evidenceIds: string[]
}

export interface YearPlanResult {
  headline: string
  yearSummary: string
  timeline: QuarterReview[]
  workDone: WorkItem[]
  strengthsObserved: Finding[]
  turningPoints: Finding[]
  blindSpots: Finding[]
  mistakes: Mistake[]
  quarterlyRoadmap: YearPlanGoal[]
  insufficientEvidence: string[]
  droppedItems: number
}

export interface AiResults {
  insights: InsightsResult
  report: ReportResult
  plan: YearPlanResult
}

export type ResultKind = keyof AiResults

/** What the user said about an AI claim they disagree with. */
export interface Correction {
  id: string
  claim: string
  note: string
  evidenceIds: string[]
}

/** One saved question and its answer. */
export interface ChatTurn {
  question: string
  answer: ChatAnswer
  askedAt: string
}

export interface ShareResult {
  markdown: string
  excludedCount: number
}
