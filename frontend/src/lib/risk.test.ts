import { describe, expect, it } from 'vitest'
import { levelOfAverage, RISK_LEVELS, RISK_STYLES } from './risk'

describe('RISK_STYLES', () => {
  it('names the five levels in order of severity', () => {
    expect(RISK_LEVELS.map((level) => RISK_STYLES[level].label)).toEqual([
      'Low',
      'Moderate',
      'High',
      'Severe',
      'No Travel',
    ])
  })

  it('gives every level its own colour, and No Travel a symbol as well', () => {
    expect(new Set(RISK_STYLES.map((style) => style.color)).size).toBe(5)
    expect(RISK_STYLES[4].symbol).not.toBe('')
  })
})

describe('levelOfAverage', () => {
  it('reads an average score as the level whose range holds it', () => {
    expect([0, 0.99, 1, 2.5, 3.2, 4].map(levelOfAverage)).toEqual([0, 0, 1, 2, 3, 4])
  })
})
