
import type {
  EquipmentSnapshot,
  PointId,
  Reading,
  TrendPeriod,
} from '../domain/types'

import {
  demoEquipment,
  getDemoHealthTrend,
} from '../data/demoScenario'

export interface EquipmentRepository {
  getSnapshot(): Promise<EquipmentSnapshot>

  getHealthTrend(
    pointId: PointId,
    period: TrendPeriod,
  ): Reading[]
}

const cache = new Map<string, Reading[]>()

export const equipmentRepository: EquipmentRepository = {
  getSnapshot() {
    return Promise.resolve(demoEquipment)
  },

  getHealthTrend(pointId, period) {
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
