import { useEffect } from 'react'
import { formatArrival } from '../../lib/format'
import { useUiStore } from '../../lib/uiStore'
import { LAST_HOUR } from './raster'
import type { CorridorState } from './useCorridor'
import './forecast-slider.css'

const MS_PER_HOUR = 3_600_000
/** Playback speed: forecast hours shown per second. */
const HOURS_PER_SECOND = 4

interface ForecastSliderProps {
  corridor: CorridorState
}

function statusText(status: CorridorState['status']): string {
  switch (status) {
    case 'waiting':
      return 'Heatmap is waiting for the weather service limit. It loads by itself.'
    case 'error':
      return 'The heatmap could not be loaded.'
    default:
      return 'Loading the weather heatmap'
  }
}

/** The 0-48 hour control for the heatmap, with a play button. */
export function ForecastSlider({ corridor }: ForecastSliderProps) {
  const hour = useUiStore((state) => state.hour)
  const isPlaying = useUiStore((state) => state.isPlaying)
  const setHour = useUiStore((state) => state.setHour)
  const setPlaying = useUiStore((state) => state.setPlaying)

  useEffect(() => {
    if (!isPlaying) return
    let frame = 0
    let lastStep = performance.now()

    const tick = (now: number) => {
      // Stepping from the clock keeps the speed steady whatever the screen's refresh rate.
      if (now - lastStep >= 1000 / HOURS_PER_SECOND) {
        lastStep = now
        const { hour: current, setHour: advance } = useUiStore.getState()
        advance(current >= LAST_HOUR ? 0 : current + 1)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const pauseWhenHidden = () => document.hidden && setPlaying(false)
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', pauseWhenHidden)
    }
  }, [isPlaying, setPlaying])

  if (corridor.status !== 'ready') {
    return (
      <p className="forecast-slider forecast-slider--status" role="status">
        {statusText(corridor.status)}
      </p>
    )
  }

  const time = new Date(new Date(corridor.corridor.start).getTime() + hour * MS_PER_HOUR)
  const label = `${formatArrival(time)}, ${hour === 0 ? 'departure' : `${hour} h after departure`}`

  return (
    <div className="forecast-slider">
      <button
        type="button"
        aria-label={isPlaying ? 'Pause the forecast' : 'Play the forecast'}
        onClick={() => setPlaying(!isPlaying)}
      >
        <span aria-hidden="true">{isPlaying ? '❚❚' : '▶'}</span>
      </button>
      <label>
        <span>
          Weather heatmap <output>{label}</output>
        </span>
        <input
          type="range"
          min={0}
          max={LAST_HOUR}
          step={1}
          value={hour}
          aria-valuetext={label}
          onChange={(event) => {
            setPlaying(false)
            setHour(Number(event.target.value))
          }}
        />
      </label>
    </div>
  )
}
