import { RISK_STYLES, type RiskLevel } from '../lib/risk'
import './risk-chip.css'

interface RiskChipProps {
  level: RiskLevel
  /** Extra text after the level name, e.g. a number of miles. */
  detail?: string
}

/** A risk level as a coloured label. The name is always written out, never colour alone. */
export function RiskChip({ level, detail }: RiskChipProps) {
  const { label, color, ink, symbol } = RISK_STYLES[level]
  return (
    <span className="risk-chip" style={{ background: color, color: ink }}>
      {symbol && <span aria-hidden="true">{symbol} </span>}
      {label}
      {detail && ` ${detail}`}
    </span>
  )
}
