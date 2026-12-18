import { RiskChip } from '../../components/RiskChip'
import type { RankingRule, RouteAssessment } from '../../lib/api'
import { formatMiles } from '../../lib/format'
import { levelOfAverage, NO_TRAVEL, RISK_LEVELS, RISK_STYLES } from '../../lib/risk'
import './route-risk.css'

interface RouteRiskProps {
  assessment: RouteAssessment
  isRecommended: boolean
  /** Shown in "Route N" form, or null when no route is recommended. */
  recommendedNumber: number | null
}

function reasonNotChosen(rule: RankingRule, recommendedNumber: number): string {
  const winner = `Route ${recommendedNumber}`
  switch (rule) {
    case 'no_travel':
      return 'Not chosen: it has a No Travel stretch.'
    case 'severe_miles':
      return `Not chosen: more Severe miles than ${winner}.`
    case 'high_miles':
      return `Not chosen: same Severe miles as ${winner}, but more High miles.`
    case 'average_risk':
      return `Not chosen: same Severe and High miles as ${winner}, but a higher average risk.`
    case 'travel_time':
      return `Not chosen: same risk as ${winner}, but slower.`
  }
}

/** A route's risk: miles at each level, the average, and why it was or was not chosen. */
export function RouteRisk({ assessment, isRecommended, recommendedNumber }: RouteRiskProps) {
  const { miles_by_risk: milesByRisk, average_risk: averageRisk, unknown_miles: unknownMiles } =
    assessment
  if (!milesByRisk || averageRisk === null) return null

  const noTravelMiles = milesByRisk[NO_TRAVEL] ?? 0
  const present = RISK_LEVELS.filter((level) => (milesByRisk[level] ?? 0) > 0)

  return (
    <div className="route-risk">
      {isRecommended && <p className="route-risk__badge">Recommended</p>}
      {noTravelMiles > 0 && (
        <p className="route-risk__closed" role="alert">
          <span aria-hidden="true">{RISK_STYLES[NO_TRAVEL].symbol}</span> No Travel for{' '}
          {formatMiles(noTravelMiles)}. Do not drive this route at this time.
        </p>
      )}

      <div className="route-risk__bar" aria-hidden="true">
        {present.map((level) => (
          <span
            key={level}
            style={{ flexGrow: milesByRisk[level], background: RISK_STYLES[level].color }}
          />
        ))}
        {unknownMiles > 0 && <span className="route-risk__unknown" style={{ flexGrow: unknownMiles }} />}
      </div>

      <ul aria-label="Miles at each risk level">
        {present.map((level) => (
          <li key={level}>
            <RiskChip level={level} detail={formatMiles(milesByRisk[level] ?? 0)} />
          </li>
        ))}
        {unknownMiles > 0 && <li className="route-risk__chip">Not scored {formatMiles(unknownMiles)}</li>}
      </ul>

      <p>
        Average risk {averageRisk.toFixed(2)} of 4 ({RISK_STYLES[levelOfAverage(averageRisk)].label})
      </p>
      {!isRecommended && assessment.behind_on && recommendedNumber !== null && (
        <p>{reasonNotChosen(assessment.behind_on, recommendedNumber)}</p>
      )}
    </div>
  )
}
