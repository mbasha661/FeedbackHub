import type { KeyboardEvent } from 'react'

/**
 * Next index for radiogroup keyboard navigation (WAI-ARIA radio pattern):
 * arrows move and wrap, Home/End jump. Returns null for other keys.
 */
export function nextRovingIndex(event: KeyboardEvent, current: number, count: number): number | null {
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return current < 0 ? 0 : (current + 1) % count
    case 'ArrowLeft':
    case 'ArrowUp':
      return current < 0 ? count - 1 : (current - 1 + count) % count
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}
