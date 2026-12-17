export interface TripRequest {
  origin: string
  destination: string
  /** ISO 8601 timestamp in UTC. */
  departureTime: string
  loadWeightLb: number
}
