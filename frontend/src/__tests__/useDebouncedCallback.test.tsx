import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDebouncedCallback } from '@/hooks/useDebouncedCallback'

describe('useDebouncedCallback', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('collapses rapid calls into one call with the latest arguments', () => {
    const fn = vi.fn()
    const { result } = renderHook(() => useDebouncedCallback(fn, 600))
    act(() => {
      result.current.schedule('a')
      result.current.schedule('ab')
      vi.advanceTimersByTime(599)
    })
    expect(fn).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith('ab')
  })

  it('cancel drops and unmount flushes the pending call', () => {
    const fn = vi.fn()
    const { result, unmount } = renderHook(() => useDebouncedCallback(fn, 600))
    act(() => {
      result.current.schedule(1)
      result.current.cancel()
      vi.advanceTimersByTime(1000)
    })
    expect(fn).not.toHaveBeenCalled()
    act(() => result.current.schedule(2))
    unmount()
    expect(fn).toHaveBeenCalledWith(2)
  })
})
