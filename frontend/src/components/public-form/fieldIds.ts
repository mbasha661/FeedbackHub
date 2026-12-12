/** ids for a field's help/error text and the matching aria-describedby value. */
export function fieldIds(id: string, helpText?: string | null, error?: string) {
  const helpId = `${id}-help`
  const errorId = `${id}-error`
  const ids = [helpText ? helpId : null, error ? errorId : null].filter(Boolean).join(' ')
  return { helpId, errorId, labelId: `${id}-label`, describedBy: ids || undefined }
}
