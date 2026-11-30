
import type {
  EquipmentSnapshot,
  PointId,
  Reading,
  TrendPeriod,
} from '../domain/types'

import {
  demoEquipment,
  getDemoHealthTrend,
  getDemoReadings,
} from '../data/demoScenario'

export interface HealthTrendRange {
  start: number
  end: number
}

export interface EquipmentRepository {
  getSnapshot(): Promise<EquipmentSnapshot>

  getHealthTrend(
    pointId: PointId,
    period: TrendPeriod | HealthTrendRange,
  ): Reading[]
}

const cache = new Map<string, Reading[]>()

export const equipmentRepository: EquipmentRepository = {
  getSnapshot() {
    return Promise.resolve(demoEquipment)
  },

  getHealthTrend(pointId, period) {
    if (typeof period !== 'string') {
      return getDemoReadings(pointId).filter(
        (reading) => reading.timestamp >= period.start && reading.timestamp <= period.end,
      )
    }

    const key = `${pointId}:${period}`

    const cached = cache.get(key)

    if (cached) return cached

    const readings = getDemoHealthTrend(
      pointId,
      period,
    )

    cache.set(key, readings)

    return readings
  },
}
