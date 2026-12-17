const milesFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

export function formatMiles(miles: number): string {
  return `${milesFormat.format(miles)} mi`
}

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes)
  const hours = Math.floor(total / 60)
  return hours > 0 ? `${hours} h ${total % 60} min` : `${total} min`
}
