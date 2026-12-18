import { lazy, Suspense } from 'react'
import './highway-backdrop.css'
import { SceneBoundary } from './SceneBoundary'

const HighwayScene = lazy(() => import('./HighwayScene'))

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface HighwayBackdropProps {
  skipped: boolean
  /** True while the map covers the scene, so it stops using the graphics card. */
  paused: boolean
  /** Called once the camera has come down far enough to show content beside the truck. */
  onReveal: () => void
}

/** Shown for the moment it takes to download and start the 3D scene. */
function SceneLoading() {
  return (
    <div className="scene-loading">
      <p>Safe Route</p>
      <span />
    </div>
  )
}

/** The moving highway scene, kept mounted behind every page so the truck never restarts. */
export function HighwayBackdrop({ skipped, paused, onReveal }: HighwayBackdropProps) {
  return (
    <div
      className={paused ? 'highway-backdrop highway-backdrop--paused' : 'highway-backdrop'}
      aria-hidden="true"
    >
      <SceneBoundary onError={onReveal}>
        <Suspense fallback={<SceneLoading />}>
          <HighwayScene
            skipped={skipped}
            still={prefersReducedMotion}
            paused={paused}
            onReveal={onReveal}
          />
        </Suspense>
      </SceneBoundary>
    </div>
  )
}
