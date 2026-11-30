
import {
  createInspectionRepositoryV2,
} from './inspectionRepositoryV2'

import {
  demoSeedInspections,
  normalizeStoredDemoInspection,
  resolveDemoHealth,
} from '../data/demoScenario'

export const demoInspectionRepository =
  createInspectionRepositoryV2(
    () => window.localStorage,
    demoSeedInspections,
    resolveDemoHealth,
    normalizeStoredDemoInspection,
  )
