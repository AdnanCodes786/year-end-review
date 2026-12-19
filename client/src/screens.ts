export type ScreenId = 'analyst' | 'review' | 'explorer' | 'dashboard' | 'insights' | 'integrations'

/** Navigation order. Integrations always comes last. */
export const SCREENS: { id: ScreenId; label: string; hint?: string }[] = [
  { id: 'analyst', label: 'AI Analyst', hint: 'Ask about your work' },
  { id: 'review', label: 'Year in Review' },
  { id: 'explorer', label: 'Activity Explorer' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'insights', label: 'Insights' },
  { id: 'integrations', label: 'Integrations' },
]
