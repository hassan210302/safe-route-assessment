import { lazy, Suspense, useCallback, useState } from 'react'
import { type Trip, TripForm } from '../trip-form/TripForm'
import './landing.css'
import { SceneBoundary } from './SceneBoundary'

const HighwayScene = lazy(() => import('./HighwayScene'))

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface LandingPageProps {
  /** Set when returning to change a trip, which also skips the intro. */
  initialTrip: Trip | null
  onPlanTrip: (trip: Trip) => void
}

export function LandingPage({ initialTrip, onPlanTrip }: LandingPageProps) {
  const [revealed, setRevealed] = useState(prefersReducedMotion || initialTrip !== null)
  const [skipped, setSkipped] = useState(initialTrip !== null)
  const reveal = useCallback(() => setRevealed(true), [])

  const skip = () => {
    setSkipped(true)
    reveal()
  }

  return (
    <main className="landing">
      <div className="landing__scene" aria-hidden="true">
        <SceneBoundary onError={reveal}>
          <Suspense fallback={null}>
            <HighwayScene skipped={skipped} still={prefersReducedMotion} onReveal={reveal} />
          </Suspense>
        </SceneBoundary>
      </div>

      {revealed ? (
        <section className="landing__panel">
          <h1>Safe Route</h1>
          <p>Compare three routes by the weather your truck will meet on the way.</p>
          <TripForm initialTrip={initialTrip} onSubmit={onPlanTrip} />
        </section>
      ) : (
        <button type="button" className="landing__skip" onClick={skip}>
          Skip intro
        </button>
      )}
    </main>
  )
}
