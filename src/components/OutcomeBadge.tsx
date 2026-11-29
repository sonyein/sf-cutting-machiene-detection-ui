
import type {
  InspectionOutcome,
} from '../domain/inspectionV2'

import {
  INSPECTION_OUTCOMES,
} from '../domain/inspectionV2'

import styles from './OutcomeBadge.module.css'

export function OutcomeBadge({
  outcome,
}: {
  outcome: InspectionOutcome
}) {
  return (
    <span
      className={`${styles.badge} ${styles[outcome]}`}
    >
      {INSPECTION_OUTCOMES[outcome]}
    </span>
  )
}
