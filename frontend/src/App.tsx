import { useCallback, useState } from 'react'
import { HighwayBackdrop } from './features/landing/HighwayBackdrop'
import { LandingPage } from './features/landing/LandingPage'
import { RoutesPage } from './features/routes/RoutesPage'
import { useTripPlan } from './features/routes/useTripPlan'
import type { Trip } from './features/trip-form/TripForm'

export default function App() {
  const [introSkipped, setIntroSkipped] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [trip, setTrip] = useState<Trip | null>(null)
  const [isPlanning, setIsPlanning] = useState(true)
  const { plan, weather, assessment, risks, start, loadInterval, cancel } = useTripPlan()

  const reveal = useCallback(() => setRevealed(true), [])

  const skipIntro = () => {
    setIntroSkipped(true)
    reveal()
  }

  const showRoutes = (nextTrip: Trip) => {
    setTrip(nextTrip)
    setIsPlanning(false)
    void start(nextTrip)
  }

  const changeTrip = () => {
    cancel()
    setIsPlanning(true)
  }

  return (
    <>
      <HighwayBackdrop skipped={introSkipped} onReveal={reveal} />
      {isPlanning || !trip ? (
        <LandingPage
          revealed={revealed}
          initialTrip={trip}
          onSkipIntro={skipIntro}
          onPlanTrip={showRoutes}
        />
      ) : (
        <RoutesPage
          trip={trip}
          plan={plan}
          weather={weather}
          assessment={assessment}
          risks={risks}
          onIntervalChange={(routes, interval) =>
            void loadInterval(routes, trip, interval)
          }
          onRetry={() => void start(trip)}
          onChangeTrip={changeTrip}
        />
      )}
    </>
  )
}
