import { type KeyboardEvent, useId, useRef, useState } from 'react'
import type { Place } from '../../lib/api'
import './place-input.css'
import { usePlaceSuggestions } from './usePlaceSuggestions'

interface PlaceInputProps {
  label: string
  placeholder: string
  value: Place | null
  onChange: (place: Place | null) => void
}

/** A text box that only yields a place once the user picks one of the suggestions. */
export function PlaceInput({ label, placeholder, value, onChange }: PlaceInputProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(value?.label ?? '')
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const { places, error, query, isLoading } = usePlaceSuggestions(text, isOpen)

  const showList = isOpen && places.length > 0
  const message = error || (query && !isLoading && places.length === 0 ? 'No US places found.' : '')

  const select = (place: Place) => {
    setText(place.label)
    setIsOpen(false)
    onChange(place)
    inputRef.current?.setCustomValidity('')
  }

  const handleText = (next: string) => {
    setText(next)
    setIsOpen(true)
    setActiveIndex(0)
    if (value) onChange(null)
    inputRef.current?.setCustomValidity(next ? 'Pick a place from the list.' : '')
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') setIsOpen(false)
    if (!showList) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((activeIndex + step + places.length) % places.length)
    }
    const active = places[activeIndex]
    if (event.key === 'Enter' && active) {
      event.preventDefault()
      if (!isLoading) select(active)
    }
  }

  return (
    <div className="place-input">
      <label htmlFor={id}>{label}</label>
      <input
        ref={inputRef}
        id={id}
        value={text}
        placeholder={placeholder}
        autoComplete="off"
        required
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-activedescendant={showList ? `${id}-${activeIndex}` : undefined}
        onChange={(event) => handleText(event.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => setIsOpen(false)}
      />
      <ul id={`${id}-list`} role="listbox" aria-label={`${label} suggestions`} hidden={!showList}>
        {places.map((place, index) => (
          <li
            key={`${place.label}-${place.position.lat}-${place.position.lon}`}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === activeIndex}
            onPointerMove={() => setActiveIndex(index)}
            // Keeps focus in the input so its blur does not close the list before the click.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => select(place)}
          >
            {place.label}
          </li>
        ))}
      </ul>
      <p className="place-input__message" role="status">
        {message}
      </p>
    </div>
  )
}
