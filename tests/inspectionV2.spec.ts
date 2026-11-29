
import { describe, expect, it } from 'vitest'

import {
  downtimeMinutes,
  formatDowntime,
  validateInspectionV2,
} from '../src/domain/inspectionV2'

import {
  createInspectionRepositoryV2,
  INSPECTION_STORAGE_KEY_V2,
  LEGACY_INSPECTION_STORAGE_KEY,
} from '../src/services/inspectionRepositoryV2'

import type {
  InspectionDraftV2,
} from '../src/domain/inspectionV2'

const draft: InspectionDraftV2 = {
  pointId: 'blade',
  inspectedOn: '2026-11-15',
  startedAt: '2026-11-15T14:20',
  endedAt: '2026-11-15T14:40',
  assignee: '김현우',
  downtimeType: 'fault',
  cause: '절삭 진동 증가',
  action: '체결 상태 재조정',
  result: '',
  outcome: 'improved',
}

function memoryStorage() {
  const data = new Map<string, string>()

  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

describe('점검 기록 v2 데이터 검증', () => {
  it('정상 기록을 검증한다', () => {
    expect(
      validateInspectionV2(draft, '2026-11-29'),
    ).toEqual({})
  })

  it('담당자 누락을 검증한다', () => {
    expect(
      validateInspectionV2({
        ...draft,
        assignee: '',
      }),
    ).toHaveProperty('assignee')
  })

  it('미확인 정보의 저장을 허용한다', () => {
    expect(
      validateInspectionV2({
        ...draft,
        pointId: null,
        endedAt: null,
        cause: '',
        action: '',
        result: '',
        outcome: 'unknown',
        downtimeType: 'unknown',
      }),
    ).toEqual({})
  })

  it('비가동시간을 계산한다', () => {
    expect(downtimeMinutes(draft)).toBe(20)
  })

  it('자정을 넘는 비가동시간을 계산한다', () => {
    expect(
      downtimeMinutes({
        ...draft,
        startedAt: '2026-11-15T23:50',
        endedAt: '2026-11-16T00:20',
      }),
    ).toBe(30)
  })

  it('종료 시각이 시작 시각보다 앞선 기록을 거부한다', () => {
    expect(
      validateInspectionV2({
        ...draft,
        endedAt: '2026-11-15T13:00',
      }),
    ).toHaveProperty('endedAt')
  })

  it('일시 표시 형식을 확인한다', () => {
    expect(formatDowntime(draft)).toBe(
      '11월 15일 - 14:20~14:40',
    )
  })
})

describe('점검 기록 v2 저장소', () => {
  it('저장 후 새로고침해도 기록을 유지한다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    const record = await repo.save(draft)

    const reloaded = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    expect(
      reloaded.getSnapshot().records[0].id,
    ).toBe(record.id)
  })

  it('HI가 없는 경우 임의의 값을 생성하지 않는다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    const record = await repo.save(draft)

    expect(record.hiBefore).toBeNull()
    expect(record.hiAfter).toBeNull()
  })

  it('기록 수정 시 HI를 다시 매핑한다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
      (input) => ({
        hiBefore: input.pointId === 'blade' ? 0.82 : 0.65,
        hiAfter: 0.25,
      }),
    )

    const original = await repo.save(draft)

    const updated = await repo.update(
      original.id,
      {
        ...draft,
        pointId: 'hydraulic',
      },
    )

    expect(updated.hiBefore).toBe(0.65)
    expect(updated.id).toBe(original.id)
  })

  it('기록 수정 시 최초 원문과 PDF 참조를 보존한다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    const original = await repo.save(draft, {
      source: 'demo-pdf',
      documentId: 'sample-document',
      originalText: '절삭 진동 증가, 체결 재조정',
      demoKey: 'sample-row-1',
    })

    const updated = await repo.update(
      original.id,
      {
        ...draft,
        cause: '절삭부 진동 증가',
      },
    )

    expect(updated.originalText).toBe(
      original.originalText,
    )
    expect(updated.documentId).toBe(
      original.documentId,
    )
  })

  it('동일한 PDF 행의 중복 등록을 방지한다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    await repo.save(draft, {
      source: 'demo-pdf',
      demoKey: 'row-1',
    })

    await expect(
      repo.save(
        {
          ...draft,
          cause: '수정된 원인',
        },
        {
          source: 'demo-pdf',
          demoKey: 'row-1',
        },
      ),
    ).rejects.toThrow()
  })

  it('일괄 등록 실패 시 일부 기록만 저장하지 않는다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    await expect(
      repo.saveBatch([
        {
          draft,
          origin: { source: 'demo-pdf' },
        },
        {
          draft: {
            ...draft,
            assignee: '',
          },
          origin: { source: 'demo-pdf' },
        },
      ]),
    ).rejects.toThrow()

    expect(repo.getSnapshot().records).toHaveLength(0)
  })

  it('기록을 삭제할 수 있다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    const record = await repo.save(draft)

    await repo.remove(record.id)

    expect(repo.getSnapshot().records).toHaveLength(0)
  })

  it('초기화 시 직접 등록한 기록을 보존한다', async () => {
    const storage = memoryStorage()

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    const userRecord = await repo.save(draft)

    await repo.save(
      {
        ...draft,
        cause: '커팅날 마모',
      },
      {
        source: 'demo-pdf',
        demoKey: 'row-2',
      },
    )

    await repo.resetDemo()

    expect(
      repo.getSnapshot().records.map((r) => r.id),
    ).toEqual([userRecord.id])
  })

  it('손상된 저장 데이터를 덮어쓰지 않는다', async () => {
    const storage = memoryStorage()

    storage.setItem(
      INSPECTION_STORAGE_KEY_V2,
      'invalid data',
    )

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    await expect(repo.save(draft)).rejects.toThrow()

    expect(
      storage.getItem(INSPECTION_STORAGE_KEY_V2),
    ).toBe('invalid data')
  })

  it('이전 사용자 기록을 누락 정보의 생성 없이 이관한다', async () => {
    const storage = memoryStorage()

    const legacy = {
      id: 'legacy-user-1',
      createdAt: '2026-10-13T08:00:00+09:00',
      inspectedOn: '2026-10-13',
      pointId: 'blade',
      cause: '커팅날 마모',
      action: '커팅날 교체',
      result: '진동 감소',
      outcome: 'resolved',
      notes: '기존 작업자 의견',
      hiBefore: 0.78,
      hiAfter: 0.22,
      source: 'user',
    }

    const original = JSON.stringify({
      version: 1,
      records: [legacy],
    })

    storage.setItem(
      LEGACY_INSPECTION_STORAGE_KEY,
      original,
    )

    const repo = createInspectionRepositoryV2(
      () => storage,
      [],
    )

    const migrated = repo.getSnapshot().records[0]

    expect(migrated.startedAt).toBeNull()
    expect(migrated.assignee).toBe('')
    expect(migrated.hiBefore).toBeNull()
    expect(migrated.legacy?.notes).toBe('기존 작업자 의견')

    await repo.save(draft)

    expect(
      storage.getItem(LEGACY_INSPECTION_STORAGE_KEY),
    ).toBe(original)
  })
})
