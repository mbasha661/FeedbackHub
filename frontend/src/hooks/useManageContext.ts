import { useOutletContext } from 'react-router-dom'
import type { ManageOutletContext } from '@/components/layout/ManageLayout'

/** In pages nested under ManageLayout: the current form id and manage token (never null there). */
export function useManageContext(): ManageOutletContext {
  return useOutletContext<ManageOutletContext>()
}
