import { lazy, Suspense, useCallback, useState } from 'react'
import { HighwayBackdrop } from './features/landing/HighwayBackdrop'
import { LandingPage } from './features/landing/LandingPage'
import { SceneBoundary } from './features/landing/SceneBoundary'
import { RoutesPage } from './features/routes/RoutesPage'
import { useTripPlan } from './features/routes/useTripPlan'
import type { Trip } from './features/trip-form/TripForm'
import { useUiStore } from './lib/uiStore'

// Downloaded when the first trip is submitted, while the routes are being found.
const RouteMap = lazy(() => import('./features/route-map/RouteMap'))

export default function App() {
  const [introSkipped, setIntroSkipped] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [trip, setTrip] = useState<Trip | null>(null)
  const [isPlanning, setIsPlanning] = useState(true)
  const [mapFailed, setMapFailed] = useState(false)
  const { plan, weather, assessment, risks, start, loadInterval, cancel } = useTripPlan()

  const reveal = useCallback(() => setRevealed(true), [])
  // Without WebGL the map cannot start; the route list still works on its own.
  const hideMap = useCallback(() => setMapFailed(true), [])

  const skipIntro = () => {
    setIntroSkipped(true)
    reveal()
  }

  const showRoutes = (nextTrip: Trip) => {
    setTrip(nextTrip)
    setIsPlanning(false)
    useUiStore.setState({ selectedRoute: null, hour: 0, isPlaying: false })
    void start(nextTrip)
  }

  const changeTrip = () => {
    cancel()
    setIsPlanning(true)
  }

  const isMapVisible = !isPlanning && plan.status === 'ready' && !mapFailed

  return (
    <>
      <HighwayBackdrop skipped={introSkipped} paused={isMapVisible} onReveal={reveal} />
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
          onIntervalChange={(routes, interval) => void loadInterval(routes, trip, interval)}
          onRetry={() => void start(trip)}
          onChangeTrip={changeTrip}
        />
      )}
      {trip && (
        <SceneBoundary onError={hideMap}>
          <Suspense fallback={null}>
            <RouteMap
              origin={trip.origin}
              destination={trip.destination}
              departure={trip.departure}
              loadWeightLb={trip.loadWeightLb}
              routes={plan.status === 'ready' ? plan.routes : null}
              interval={weather.interval}
              weather={weather.byCheckpoint}
              risks={risks}
              recommended={assessment.status === 'ready' ? assessment.result.recommended : null}
              weatherSettled={assessment.status === 'ready' && weather.waiting === 0}
              visible={isMapVisible}
            />
          </Suspense>
        </SceneBoundary>
      )}
    </>
  )
}
