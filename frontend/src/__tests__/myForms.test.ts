import { describe, expect, it } from 'vitest'
import { MY_FORMS_STORAGE_KEY, myForms } from '@/lib/myForms'

describe('myForms', () => {
  it('returns [] for missing or corrupt storage', () => {
    expect(myForms.list()).toEqual([])
    localStorage.setItem(MY_FORMS_STORAGE_KEY, '{not json')
    expect(myForms.list()).toEqual([])
    localStorage.setItem(MY_FORMS_STORAGE_KEY, JSON.stringify([{ id: 1 }, 'x']))
    expect(myForms.list()).toEqual([])
  })

  it('upserts, keeps existing title, updates title and removes', () => {
    myForms.upsert({ id: 'a', token: 't1', title: 'Survey', createdAt: '2026-01-01T00:00:00Z' })
    myForms.upsert({ id: 'a', token: 't2' })
    expect(myForms.get('a')).toEqual({ id: 'a', token: 't2', title: 'Survey', createdAt: '2026-01-01T00:00:00Z' })

    myForms.updateTitle('a', 'Renamed')
    expect(myForms.get('a')?.title).toBe('Renamed')

    myForms.remove('a')
    expect(myForms.get('a')).toBeNull()
  })

  it('lists newest first', () => {
    myForms.upsert({ id: 'old', token: 't', createdAt: '2026-01-01T00:00:00Z' })
    myForms.upsert({ id: 'new', token: 't', createdAt: '2026-06-01T00:00:00Z' })
    expect(myForms.list().map((f) => f.id)).toEqual(['new', 'old'])
  })
})
