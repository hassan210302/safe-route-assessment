import { create } from 'zustand'

interface UiState {
  /** The route highlighted on the map and in the list. Null follows the recommended route. */
  selectedRoute: number | null
  selectRoute: (index: number | null) => void
  /** Hours after departure shown by the heatmap, 0 to 48. */
  hour: number
  setHour: (hour: number) => void
  isPlaying: boolean
  setPlaying: (isPlaying: boolean) => void
}

/**
 * Fast-changing view state that the map and the panel both need.
 * It lives outside React props so that changing it re-renders only the parts that read it.
 */
export const useUiStore = create<UiState>((set) => ({
  selectedRoute: null,
  selectRoute: (selectedRoute) => set({ selectedRoute }),
  hour: 0,
  setHour: (hour) => set({ hour }),
  isPlaying: false,
  setPlaying: (isPlaying) => set({ isPlaying }),
}))
