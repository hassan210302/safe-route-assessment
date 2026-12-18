/** 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel. The server uses the same numbers. */
export type RiskLevel = 0 | 1 | 2 | 3 | 4

export const NO_TRAVEL: RiskLevel = 4

interface RiskStyle {
  label: string
  /** Background colour. */
  color: string
  /** Text colour that stays readable on `color`. */
  ink: string
  /** Shown before the label, so the worst level does not depend on colour alone. */
  symbol: string
}

/** The one place risk colours and names are defined. Index by risk level. */
export const RISK_STYLES: readonly [RiskStyle, RiskStyle, RiskStyle, RiskStyle, RiskStyle] = [
  { label: 'Low', color: '#2e7d32', ink: '#fff', symbol: '' },
  { label: 'Moderate', color: '#f9c80e', ink: '#1c2023', symbol: '' },
  { label: 'High', color: '#f08a24', ink: '#1c2023', symbol: '' },
  { label: 'Severe', color: '#c62828', ink: '#fff', symbol: '' },
  { label: 'No Travel', color: '#3d0c11', ink: '#fff', symbol: '✕' },
]

export const RISK_LEVELS: readonly RiskLevel[] = [0, 1, 2, 3, 4]

/** The level whose range contains an average risk score, e.g. 1.4 reads as Moderate. */
export function levelOfAverage(averageRisk: number): RiskLevel {
  return Math.min(Math.floor(averageRisk), NO_TRAVEL) as RiskLevel
}

/** Colour for road and checkpoints whose weather is not known yet. */
export const UNSCORED_COLOR = '#7c8a90'
