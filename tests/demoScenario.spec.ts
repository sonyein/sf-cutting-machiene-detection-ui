
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  DEMO_CAPTURED_AT,
  createDemoInspectionDraft,
  demoEquipment,
  demoSeedInspections,
  getDemoImportItems,
  getDemoReadings,
  getDemoHealthTrend,
  normalizeStoredDemoInspection,
  resolveDemoHealth,
} from '../src/data/demoScenario'

import {
  createInspectionRepositoryV2,
  INSPECTION_STORAGE_KEY_V2,
} from '../src/services/inspectionRepositoryV2'

import {
  parseKstDateTime,
} from '../src/domain/inspectionV2'

function memoryStorage() {
  const data = new Map<string, string>()

  return {
    getItem: (key: string) =>
      data.get(key) ?? null,

    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

describe('시연용 작업기록', () => {
  it('초기 기록 2건을 제공한다', () => {
    expect(demoSeedInspections).toHaveLength(2)

    expect(
      demoSeedInspections.every(
        (record) => record.assignee.length > 0,
      ),
    ).toBe(true)
  })

  it('PDF 추출 기록 3건을 제공한다', () => {
    const items = getDemoImportItems('test-pdf')

    expect(items).toHaveLength(3)

    expect(
      items.every(
        (item) =>
          item.origin.documentId === 'test-pdf' &&
          item.draft.assignee.length > 0,
      ),
    ).toBe(true)
  })

  it('원본에 없는 조치 결과를 생성하지 않는다', () => {
    const items = getDemoImportItems('test-pdf')

    expect(
      items.every(
        (item) =>
          item.draft.result === '' &&
          item.draft.outcome === 'unknown',
      ),
    ).toBe(true)
  })
})

describe('시연용 HI 시계열', () => {
  it('현재 HI와 시계열의 마지막 값이 일치한다', () => {
    for (const point of demoEquipment.points) {
      const readings = getDemoReadings(point.id)

      expect(
        readings.at(-1)?.value,
      ).toBe(point.hi)

      expect(
        readings.at(-1)?.timestamp,
      ).toBe(Date.parse(DEMO_CAPTURED_AT))
    }
  })

  it('HI가 항상 0~1 범위에 존재한다', () => {
    for (const point of demoEquipment.points) {
      expect(
        getDemoReadings(point.id).every(
          (reading) =>
            reading.value >= 0 &&
            reading.value <= 1,
        ),
      ).toBe(true)
    }
  })

  it('조회 기간이 달라도 동일 시계열을 사용한다', () => {
    const short = getDemoHealthTrend(
      'blade',
      '8h',
    )

    const long = getDemoHealthTrend(
      'blade',
      '7d',
    )

    const matching = long.filter(
      (reading) =>
        reading.timestamp >= short[0].timestamp,
    )

    expect(short).toEqual(matching)
  })

  it('비가동 중에는 측정값이 없다', () => {
    const start = parseKstDateTime(
      '2026-11-27T08:30',
    )!

    const end = parseKstDateTime(
      '2026-11-27T09:00',
    )!

    for (const point of demoEquipment.points) {
      expect(
        getDemoReadings(point.id).filter(
          (reading) =>
            reading.timestamp >= start &&
            reading.timestamp < end,
        ),
      ).toHaveLength(0)
    }
  })
})

describe('HI 자동 매핑', () => {
  it('기존 기록의 HI를 정확하게 매핑한다', () => {
    expect(
      resolveDemoHealth(demoSeedInspections[0]),
    ).toEqual({
      hiBefore: 0.71,
      hiAfter: 0.32,
    })

    expect(
      resolveDemoHealth(demoSeedInspections[1]),
    ).toEqual({
      hiBefore: 0.82,
      hiAfter: 0.25,
    })
  })

  it('PDF 기록의 HI를 정확하게 매핑한다', () => {
    const items = getDemoImportItems('test-pdf')

    expect(
      items.map(
        (item) => resolveDemoHealth(item.draft),
      ),
    ).toEqual([
      {
        hiBefore: 0.64,
        hiAfter: 0.28,
      },
      {
        hiBefore: 0.65,
        hiAfter: 0.32,
      },
      {
        hiBefore: 0.78,
        hiAfter: 0.23,
      },
    ])
  })

  it('종료 시각이 없으면 조치 후 HI는 미수집이다', () => {
    expect(
      resolveDemoHealth({
        ...demoSeedInspections[0],
        endedAt: null,
      }),
    ).toEqual({
      hiBefore: 0.71,
      hiAfter: null,
    })
  })

  it('측정 기간 밖의 HI를 임의로 생성하지 않는다', () => {
    expect(
      resolveDemoHealth({
        ...demoSeedInspections[0],
        inspectedOn: '2026-10-01',
        startedAt: '2026-10-01T08:00',
        endedAt: '2026-10-01T08:30',
      }),
    ).toEqual({
      hiBefore: null,
      hiAfter: null,
    })
  })

  it('허용 범위를 초과한 측정값은 사용하지 않는다', () => {
    expect(
      resolveDemoHealth({
        ...demoSeedInspections[0],
        inspectedOn: '2026-11-27',
        startedAt: '2026-11-27T08:50',
        endedAt: '2026-11-27T08:35',
      }),
    ).toEqual({
      hiBefore: null,
      hiAfter: null,
    })

    expect(
      resolveDemoHealth({
        ...demoSeedInspections[0],
        inspectedOn: '2026-11-27',
        startedAt: '2026-11-27T08:50',
        endedAt: '2026-11-27T09:00',
      }),
    ).toEqual({
      hiBefore: null,
      hiAfter: 0.23,
    })
  })
})

describe('발표 시연 전체 데이터 흐름', () => {
  it('시연 범위 이후에 직접 입력을 시작해도 HI를 조회할 수 있는 일자를 기본으로 표시한다', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-11-30T10:00:00+09:00'))
      const draft = createDemoInspectionDraft('blade')

      expect(draft.inspectedOn).toBe('2026-11-28')
      expect(resolveDemoHealth({ ...draft, startedAt: '2026-11-28T10:00', endedAt: '2026-11-28T10:30' })).toEqual({
        hiBefore: expect.any(Number),
        hiAfter: expect.any(Number),
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('이전 시연 레코드의 원래 문구만 증상과 원인으로 분리한다', async () => {
    const storage = memoryStorage()
    const demo = demoSeedInspections.find((record) => record.id === 'demo-seed-02')!
    const oldDemo = { ...demo, cause: '커팅날 마모 및 절삭 진동 증가', suspectedCause: undefined }
    const pdf = {
      ...oldDemo,
      id: 'old-pdf',
      source: 'demo-pdf' as const,
      demoKey: 'demo-pdf-03',
      cause: '절삭 중 진동 증가 및 커팅날 마모',
      documentId: 'original-pdf',
      confirmedBy: '테스트 확정자',
    }
    const edited = { ...pdf, id: 'edited-pdf', lastEditedBy: '테스트 수정자' }
    const direct = { ...oldDemo, id: 'user-record', source: 'user' as const }
    storage.setItem(INSPECTION_STORAGE_KEY_V2, JSON.stringify({ version: 2, records: [oldDemo, pdf, edited, direct] }))
    const repo = createInspectionRepositoryV2(() => storage, demoSeedInspections, resolveDemoHealth, normalizeStoredDemoInspection)
    const records = repo.getSnapshot().records
    expect(records.find((record) => record.id === oldDemo.id)).toMatchObject({ cause: '절삭 중 진동 증가', suspectedCause: '커팅날 마모' })
    expect(records.find((record) => record.id === pdf.id)).toEqual({ ...pdf, cause: '절삭 중 진동 증가', suspectedCause: '커팅날 마모' })
    expect(records.find((record) => record.id === edited.id)?.cause).toBe(edited.cause)
    expect(records.find((record) => record.id === direct.id)?.cause).toBe(direct.cause)
  })

  it('초기 2건에서 PDF 등록 후 5건으로 증가한다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      demoSeedInspections,
      resolveDemoHealth,
    )

    expect(
      repo.getSnapshot().records,
    ).toHaveLength(2)

    const saved = await repo.saveBatch(
      getDemoImportItems('test-pdf'),
    )

    expect(saved).toHaveLength(3)

    expect(
      repo.getSnapshot().records,
    ).toHaveLength(5)

    expect(saved[2].hiBefore).toBe(0.78)
    expect(saved[2].hiAfter).toBe(0.23)

    expect(saved[2].documentId).toBe('test-pdf')

    await repo.resetDemo()

    expect(
      repo.getSnapshot().records,
    ).toHaveLength(2)
  })
})
