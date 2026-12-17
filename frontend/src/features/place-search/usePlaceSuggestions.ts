import { useEffect, useState } from 'react'
import { ApiError, type Place, searchPlaces } from '../../lib/api'

const MIN_QUERY_LENGTH = 3
const DEBOUNCE_MS = 250

interface Suggestions {
  query: string
  places: Place[]
  error: string
}

const EMPTY: Suggestions = { query: '', places: [], error: '' }

/** Searches after a short pause in typing and ignores answers to outdated queries. */
export function usePlaceSuggestions(text: string, enabled: boolean) {
  const [result, setResult] = useState(EMPTY)
  const query = text.trim()
  const isActive = enabled && query.length >= MIN_QUERY_LENGTH

  useEffect(() => {
    if (!isActive) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const places = await searchPlaces(query, controller.signal)
        if (!controller.signal.aborted) setResult({ query, places, error: '' })
      } catch (error) {
        if (controller.signal.aborted) return
        const message = error instanceof ApiError ? error.message : 'Search failed. Try again.'
        setResult({ query, places: [], error: message })
      }
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, isActive])

  if (!isActive) return { ...EMPTY, isLoading: false }
  return { ...result, isLoading: result.query !== query }
}
