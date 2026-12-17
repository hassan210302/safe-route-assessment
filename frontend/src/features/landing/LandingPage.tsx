import { type Trip, TripForm } from '../trip-form/TripForm'
import './landing.css'

interface LandingPageProps {
  /** False while the intro is still playing. */
  revealed: boolean
  initialTrip: Trip | null
  onSkipIntro: () => void
  onPlanTrip: (trip: Trip) => void
}

export function LandingPage({ revealed, initialTrip, onSkipIntro, onPlanTrip }: LandingPageProps) {
  return (
    <main className="stage">
      {revealed ? (
        <section className="landing__panel">
          <h1>Safe Route</h1>
          <p>Compare three routes by the weather your truck will meet on the way.</p>
          <TripForm initialTrip={initialTrip} onSubmit={onPlanTrip} />
        </section>
      ) : (
        <button type="button" className="landing__skip" onClick={onSkipIntro}>
          Skip intro
        </button>
      )}
    </main>
  )
}
