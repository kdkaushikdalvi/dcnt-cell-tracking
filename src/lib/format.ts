export function formatDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value || '—'
  return date.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Grading reading with its unit, or a dash when the cell has not been graded. */
export function formatReading(value: number | undefined, unit: string) {
  return value == null ? '—' : `${value} ${unit}`
}

/** "3.2 – 3.285 V" for a set of readings, a single value when they all match, or a dash when there are none. */
export function formatRange(values: (number | undefined)[], unit: string) {
  const present = values.filter((value): value is number => value != null)
  if (!present.length) return '—'
  const min = Math.min(...present)
  const max = Math.max(...present)
  return min === max ? `${min} ${unit}` : `${min} – ${max} ${unit}`
}
