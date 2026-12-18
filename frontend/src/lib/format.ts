const wholeNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const arrivalFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
})
const departureFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export function formatMiles(miles: number): string {
  return `${wholeNumber.format(miles)} mi`
}

export function formatPounds(pounds: number): string {
  return `${wholeNumber.format(pounds)} lb`
}

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes)
  const hours = Math.floor(total / 60)
  return hours > 0 ? `${hours} h ${total % 60} min` : `${total} min`
}

export function formatArrival(time: Date): string {
  return arrivalFormat.format(time)
}

export function formatDeparture(time: Date): string {
  return departureFormat.format(time)
}

export function formatSpeed(mph: number): string {
  return `${Math.round(mph)} mph`
}

/** Rain or snow in inches per hour as a bare number, for table columns that name the unit. */
export function formatInches(inchesPerHour: number): string {
  return inchesPerHour < 0.005 ? '0' : inchesPerHour.toFixed(2)
}

/** Rain or snow in inches per hour. Amounts too small to matter read as "None". */
export function formatPrecipitation(inchesPerHour: number): string {
  return inchesPerHour < 0.005 ? 'None' : `${inchesPerHour.toFixed(2)} in/hr`
}
