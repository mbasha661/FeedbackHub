import { useEffect, useMemo, useRef } from 'react'

export interface DebouncedCallback<A extends unknown[]> {
  /** Schedule a call; calls within the delay collapse into one with the latest arguments. */
  schedule: (...args: A) => void
  /** Drop the pending call, if any. */
  cancel: () => void
  /** Run the pending call now, if any. */
  flush: () => void
  /** True while a call is waiting for the delay to pass. */
  isPending: () => boolean
}

/**
 * Debounce a callback (e.g. autosave). The latest `fn` is always used. A pending call is
 * flushed on unmount, so edits are not lost when the user navigates away.
 */
export function useDebouncedCallback<A extends unknown[]>(
  fn: (...args: A) => void,
  delay: number,
): DebouncedCallback<A> {
  const fnRef = useRef(fn)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const argsRef = useRef<A | null>(null)

  useEffect(() => {
    fnRef.current = fn
  }, [fn])

  const debounced = useMemo<DebouncedCallback<A>>(() => {
    const clear = () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
    const flush = () => {
      clear()
      const args = argsRef.current
      argsRef.current = null
      if (args) fnRef.current(...args)
    }
    return {
      schedule: (...args: A) => {
        argsRef.current = args
        clear()
        timerRef.current = setTimeout(flush, delay)
      },
      cancel: () => {
        clear()
        argsRef.current = null
      },
      flush,
      isPending: () => argsRef.current !== null,
    }
  }, [delay])

  useEffect(() => () => debounced.flush(), [debounced])

  return debounced
}
