import { lazy, Suspense, useCallback, useState } from 'react'
import { TripForm } from '../trip-form/TripForm'
import type { TripRequest } from '../trip-form/types'
import './landing.css'
import { SceneBoundary } from './SceneBoundary'

const HighwayScene = lazy(() => import('./HighwayScene'))

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface LandingPageProps {
  notice: string
  onPlanTrip: (trip: TripRequest) => void
}

export function LandingPage({ notice, onPlanTrip }: LandingPageProps) {
  const [revealed, setRevealed] = useState(prefersReducedMotion)
  const [skipped, setSkipped] = useState(false)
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
          <TripForm onSubmit={onPlanTrip} />
          <p className="landing__notice" role="status">
            {notice}
          </p>
        </section>
      ) : (
        <button type="button" className="landing__skip" onClick={skip}>
          Skip intro
        </button>
      )}
    </main>
  )
}
