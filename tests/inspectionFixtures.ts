import {
  demoInspectionRepository as repository,
} from '../src/services/demoInspectionRepository'

import {
  getDemoImportItems,
} from '../src/data/demoScenario'

import type {
  InspectionImportItem,
} from '../src/domain/inspectionV2'

export async function seedPdfRecords() {
  return repository.saveBatch(
    getDemoImportItems('test-document').map((item) => ({
      draft: item.draft,
      origin: {
        source: 'demo-pdf',
        demoKey: item.origin.demoKey,
        originalText: item.origin.originalText,
      },
    })),
  )
}

export async function seedPaginationRecords() {
  const items: InspectionImportItem[] =
    Array.from({ length: 10 }, (_, index) => {
      const day = String(index + 1).padStart(2, '0')
      const date = `2026-11-${day}`

      return {
        draft: {
          inspectedOn: date,
          startedAt: `${date}T08:00`,
          endedAt: `${date}T08:20`,
          pointId: 'motor',
          assignee: '테스트 담당자',
          downtimeType: 'maintenance',
          cause: `페이지 이동 검증 ${index + 1}`,
          action: '점검',
          result: '',
          outcome: 'unknown',
        },
        origin: { source: 'user' },
      }
    })

  return repository.saveBatch(items)
}