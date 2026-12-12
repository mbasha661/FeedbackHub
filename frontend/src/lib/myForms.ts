/**
 * "My forms": the forms this browser created or opened via a manage link.
 * Stored in localStorage under `ffg.myForms`. The token is the secret manage token.
 */

export const MY_FORMS_STORAGE_KEY = 'ffg.myForms'

export interface MyFormEntry {
  id: string
  title: string
  token: string
  /** ISO timestamp */
  createdAt: string
}

export type MyFormInput = Pick<MyFormEntry, 'id' | 'token'> & Partial<Pick<MyFormEntry, 'title' | 'createdAt'>>

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function isEntry(value: unknown): value is MyFormEntry {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' &&
    v.id.length > 0 &&
    typeof v.token === 'string' &&
    v.token.length > 0 &&
    typeof v.title === 'string' &&
    typeof v.createdAt === 'string'
  )
}

function read(): MyFormEntry[] {
  const storage = getStorage()
  if (!storage) return []
  const raw = storage.getItem(MY_FORMS_STORAGE_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isEntry) : []
  } catch {
    return []
  }
}

function write(entries: MyFormEntry[]): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(MY_FORMS_STORAGE_KEY, JSON.stringify(entries))
  } catch {
    // Quota exceeded or storage disabled: ignore
  }
}

/** All saved forms, newest first. */
export function listMyForms(): MyFormEntry[] {
  return read().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function getMyForm(id: string): MyFormEntry | null {
  return read().find((entry) => entry.id === id) ?? null
}

/**
 * Insert or update an entry. Missing title/createdAt keep the existing values
 * (or default to "Untitled form" / now).
 */
export function upsertMyForm(input: MyFormInput): MyFormEntry {
  const entries = read()
  const index = entries.findIndex((entry) => entry.id === input.id)
  const existing = index >= 0 ? entries[index] : null
  const next: MyFormEntry = {
    id: input.id,
    token: input.token,
    title: input.title ?? existing?.title ?? 'Untitled form',
    createdAt: input.createdAt ?? existing?.createdAt ?? new Date().toISOString(),
  }
  if (index >= 0) entries[index] = next
  else entries.push(next)
  write(entries)
  return next
}

export function removeMyForm(id: string): void {
  write(read().filter((entry) => entry.id !== id))
}

/** Update the cached title (no-op if the form is not saved). */
export function updateMyFormTitle(id: string, title: string): void {
  const entries = read()
  const entry = entries.find((e) => e.id === id)
  if (!entry || entry.title === title) return
  entry.title = title
  write(entries)
}

export const myForms = {
  list: listMyForms,
  get: getMyForm,
  upsert: upsertMyForm,
  remove: removeMyForm,
  updateTitle: updateMyFormTitle,
}
