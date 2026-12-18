import type { Assessment } from './useTripPlan'
import './plan-progress.css'

interface PlanProgressProps {
  loaded: number
  total: number
  assessment: Assessment
  /** e.g. "Route 2", or null when no route is recommended. */
  recommended: string | null
}

type StepState = 'done' | 'active' | 'waiting'

/** The stages of working out a trip, with one bar for overall progress. */
export function PlanProgress({ loaded, total, assessment, recommended }: PlanProgressProps) {
  const weatherDone = loaded >= total
  const scored = assessment.status === 'ready'
  const finished = weatherDone && scored

  const steps: { name: string; detail: string; state: StepState }[] = [
    { name: 'Routes', detail: 'Found', state: 'done' },
    {
      name: 'Weather',
      detail: `${loaded} of ${total} checkpoints`,
      state: weatherDone ? 'done' : 'active',
    },
    {
      name: 'Risk',
      detail:
        assessment.status === 'ready'
          ? `${assessment.scored} scored in ${assessment.result.elapsed_ms.toFixed(1)} ms`
          : assessment.status === 'error'
            ? assessment.message
            : assessment.status === 'scoring'
              ? 'Calculating'
              : 'Waiting for weather',
      state: finished ? 'done' : assessment.status === 'waiting' ? 'waiting' : 'active',
    },
    {
      name: 'Best route',
      detail: !scored ? 'Waiting for risk' : (recommended ?? 'None is safe') + (finished ? '' : ' so far'),
      state: finished ? 'done' : scored ? 'active' : 'waiting',
    },
  ]
  // Weather is nearly all of the wait, so it gets nearly all of the bar.
  const progress = total === 0 ? 0 : (loaded / total) * 0.9 + (finished ? 0.1 : 0)

  return (
    <div className="plan-progress" role="status">
      <progress max={1} value={progress} aria-label="Trip calculation progress" />
      <ol>
        {steps.map((step) => (
          <li key={step.name} data-state={step.state}>
            <strong>{step.name}</strong>
            <span>{step.detail}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
