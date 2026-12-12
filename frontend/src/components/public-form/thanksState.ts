/** Router state passed from the public form to /f/:slug/thanks. */
export interface ThanksState {
  thankYouMessage: string | null
  title: string
}

export function isThanksState(value: unknown): value is ThanksState {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return typeof v.title === 'string' && (v.thankYouMessage === null || typeof v.thankYouMessage === 'string')
}
