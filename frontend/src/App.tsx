import { useState } from 'react'
import { LandingPage } from './features/landing/LandingPage'
import { RoutesPage } from './features/routes/RoutesPage'
import { useRouteSearch } from './features/routes/useRouteSearch'
import type { Trip } from './features/trip-form/TripForm'

export default function App() {
  const [trip, setTrip] = useState<Trip | null>(null)
  const [isPlanning, setIsPlanning] = useState(true)
  const { search, start, cancel } = useRouteSearch()

  const showRoutes = (nextTrip: Trip) => {
    setTrip(nextTrip)
    setIsPlanning(false)
    void start(nextTrip)
  }

  const changeTrip = () => {
    cancel()
    setIsPlanning(true)
  }

  if (isPlanning || !trip) return <LandingPage initialTrip={trip} onPlanTrip={showRoutes} />
  return (
    <RoutesPage
      trip={trip}
      search={search}
      onRetry={() => void start(trip)}
      onChangeTrip={changeTrip}
    />
  )
}
