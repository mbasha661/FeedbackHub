import { CalendarDays, FileText, Handshake, Star, UtensilsCrossed, type LucideIcon } from 'lucide-react'
import type { FormTemplate, TemplateInfo } from '@/types/api'

/** Used when GET /templates fails. Mirrors app/services/templates.py. */
export const FALLBACK_TEMPLATES: readonly TemplateInfo[] = [
  { id: 'blank', name: 'Blank', description: 'Start from scratch and add your own questions.', questionCount: 0 },
  {
    id: 'customer_review',
    name: 'Customer review',
    description: 'Overall rating, a short story about the experience and a recommendation.',
    questionCount: 3,
  },
  {
    id: 'restaurant',
    name: 'Restaurant feedback',
    description: 'Rate food, service, ambience and value, plus visit type and comments.',
    questionCount: 6,
  },
  {
    id: 'service',
    name: 'Service feedback',
    description: 'Satisfaction, what went well, what to improve and repeat intent.',
    questionCount: 4,
  },
  {
    id: 'event',
    name: 'Event feedback',
    description: 'Overall rating, favourite parts and what to change next time.',
    questionCount: 3,
  },
]

export const TEMPLATE_ICONS: Record<FormTemplate, LucideIcon> = {
  blank: FileText,
  customer_review: Star,
  restaurant: UtensilsCrossed,
  service: Handshake,
  event: CalendarDays,
}

export const DEFAULT_TEMPLATE: FormTemplate = 'customer_review'
