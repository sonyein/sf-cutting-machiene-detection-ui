
import { isInspectionRecord } from '../domain/inspections'

import {
  isInspectionRecordV2,
  isValidHI,
  inspectionAuthorError,
  migrateLegacyRecord,
  normalizeDraft,
  sortInspectionsV2,
  validateInspectionV2,
} from '../domain/inspectionV2'

import type {
  InspectionDraftV2,
  InspectionRecordV2,
  InspectionOrigin,
  InspectionImportItem,
  InspectionHealth,
} from '../domain/inspectionV2'

export const LEGACY_INSPECTION_STORAGE_KEY =
  'cutting-diagnostics:inspections:v1'

export const INSPECTION_STORAGE_KEY_V2 =
  'cutting-diagnostics:inspections:v2'

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface InspectionStateV2 {
  records: InspectionRecordV2[]
  error: string | null
  canSave: boolean
}

type HealthResolver = (
  draft: InspectionDraftV2,
) => InspectionHealth

export interface InspectionRepositoryV2 {
  getSnapshot(): InspectionStateV2
  subscribe(listener: () => void): () => void
  refresh(): void

  save(
    draft: InspectionDraftV2,
    origin?: InspectionOrigin,
    confirmedBy?: string,
  ): Promise<InspectionRecordV2>

  saveBatch(
    items: InspectionImportItem[],
    confirmedBy?: string,
  ): Promise<InspectionRecordV2[]>

  update(
    id: string,
    draft: InspectionDraftV2,
    editedBy?: string,
  ): Promise<InspectionRecordV2>

  remove(id: string): Promise<void>

  resetDemo(): Promise<void>
}

export function createInspectionRepositoryV2(
  getStorage: () => StorageLike,
  seed: InspectionRecordV2[],
  resolveHealth: HealthResolver = () => ({
    hiBefore: null,
    hiAfter: null,
  }),
  normalizeStoredRecord: (record: InspectionRecordV2) => InspectionRecordV2 = (record) => record,
): InspectionRepositoryV2 {
  let state: InspectionStateV2 | undefined
  const listeners = new Set<() => void>()

  const emit = () => {
    listeners.forEach((listener) => listener())
  }

  const success = (
    records: InspectionRecordV2[],
  ): InspectionStateV2 => ({
    records: sortInspectionsV2(records),
    error: null,
    canSave: true,
  })

  function read(): InspectionStateV2 {
    try {
      const storage = getStorage()

      const raw = storage.getItem(
        INSPECTION_STORAGE_KEY_V2,
      )

      // 새로운 스키마가 있으면 우선 사용
      if (raw !== null) {
        const envelope = JSON.parse(raw)

        if (
          !envelope ||
          envelope.version !== 2 ||
          !Array.isArray(envelope.records) ||
          !envelope.records.every(isInspectionRecordV2) ||
          new Set(
            envelope.records.map(
              (r: InspectionRecordV2) => r.id,
            ),
          ).size !== envelope.records.length
        ) {
          throw new Error('Invalid v2 data')
        }

        return success(envelope.records.map(normalizeStoredRecord))
      }

      // v2가 없는 경우 기존 사용자 기록을 확인
      const legacyRaw = storage.getItem(
        LEGACY_INSPECTION_STORAGE_KEY,
      )

      if (legacyRaw === null) {
        return success(seed)
      }

      const legacy = JSON.parse(legacyRaw)

      if (
        !legacy ||
        legacy.version !== 1 ||
        !Array.isArray(legacy.records) ||
        !legacy.records.every(isInspectionRecord) ||
        new Set(
          legacy.records.map(
            (r: { id: string }) => r.id,
          ),
        ).size !== legacy.records.length
      ) {
        throw new Error('Invalid v1 data')
      }

      // 이전의 12개 예시 기록은 교체하지만
      // 사용자가 직접 등록한 기록은 유지한다.
      const migrated = legacy.records
        .filter(
          (record: { source: string }) =>
            record.source === 'user',
        )
        .map(migrateLegacyRecord)

      const combined = [...seed, ...migrated]

      if (
        !combined.every(isInspectionRecordV2) ||
        new Set(combined.map((r) => r.id)).size !== combined.length
      ) {
        throw new Error('Invalid migrated data')
      }

      return success(combined)
    } catch {
      return {
        records: sortInspectionsV2(seed),
        canSave: false,
        error:
          '저장된 이력을 읽을 수 없습니다. 기존 데이터는 변경하지 않았습니다.',
      }
    }
  }

  function readWritable(): InspectionStateV2 {
    const current = read()

    if (!current.canSave) {
      state = current
      emit()

      throw new Error(
        current.error ?? '이력을 저장할 수 없습니다.',
      )
    }

    return current
  }

  function commit(records: InspectionRecordV2[]) {
    const next = success(records)

    if (!next.records.every(isInspectionRecordV2)) {
      throw new Error('저장할 기록의 형식이 올바르지 않습니다.')
    }

    try {
      getStorage().setItem(
        INSPECTION_STORAGE_KEY_V2,
        JSON.stringify({
          version: 2,
          records: next.records,
        }),
      )
    } catch {
      throw new Error(
        '이력을 저장하지 못했습니다. 브라우저 저장 공간과 권한을 확인하세요.',
      )
    }

    state = next
    emit()
  }

  function validate(draft: InspectionDraftV2) {
    const errors = validateInspectionV2(draft)

    if (Object.keys(errors).length > 0) {
      throw new Error('입력값을 확인하세요.')
    }
  }

  function getHealth(
    draft: InspectionDraftV2,
  ): InspectionHealth {
    const health = resolveHealth(draft)

    if (
      !isValidHI(health.hiBefore) ||
      !isValidHI(health.hiAfter)
    ) {
      throw new Error('HI 데이터 형식이 올바르지 않습니다.')
    }

    return health
  }

  function createRecord(
    draft: InspectionDraftV2,
    origin: InspectionOrigin,
    confirmedBy?: string,
    now = new Date().toISOString(),
  ): InspectionRecordV2 {
    const normalized = normalizeDraft(draft)
    validate(normalized)

    return {
      ...normalized,
      ...getHealth(normalized),

      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      confirmedBy,
      source: origin.source,

      documentId: origin.documentId ?? null,
      originalText: origin.originalText ?? null,
      demoKey: origin.demoKey ?? null,
    }
  }

  function normalizeAuthor(
    name: string | undefined,
    role: '확정자' | '수정자',
  ): string | undefined {
    if (name === undefined) return undefined
    const error = inspectionAuthorError(name, role)
    if (error) throw new Error(error)
    return name.trim()
  }

  function isDuplicate(
    record: InspectionRecordV2,
    records: InspectionRecordV2[],
  ): boolean {
    return records.some((other) => {
      // 예시 PDF의 동일 행 중복 등록 방지
      if (
        record.demoKey &&
        record.demoKey === other.demoKey
      ) {
        return true
      }

      // 동일한 내용의 PDF 기록 중복 등록 방지
      return (
        record.startedAt !== null &&
        record.startedAt === other.startedAt &&
        record.endedAt === other.endedAt &&
        record.pointId === other.pointId &&
        record.assignee === other.assignee &&
        record.cause === other.cause &&
        record.action === other.action
      )
    })
  }

  return {
    getSnapshot() {
      return state ??= read()
    },

    subscribe(listener) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },

    refresh() {
      state = read()
      emit()
    },

    async save(
      draft,
      origin = { source: 'user' },
      confirmedBy,
    ) {
      const current = readWritable()
      const author = normalizeAuthor(confirmedBy, '확정자')
      const record = createRecord(draft, origin, author)

      if (isDuplicate(record, current.records)) {
        throw new Error('이미 등록된 기록입니다.')
      }

      commit([record, ...current.records])

      return record
    },

    async saveBatch(items, confirmedBy) {
      const current = readWritable()

      const created: InspectionRecordV2[] = []
      const author = normalizeAuthor(confirmedBy, '확정자')
      const now = new Date().toISOString()

      for (const item of items) {
        const record = createRecord(
          item.draft,
          item.origin,
          author,
          now,
        )

        if (
          isDuplicate(
            record,
            [...current.records, ...created],
          )
        ) {
          throw new Error(
            '중복 기록이 포함되어 있습니다. 등록할 항목을 확인하세요.',
          )
        }

        created.push(record)
      }

      // 모든 항목을 검증한 후 한 번에 저장
      // 중간에 오류가 발생하면 일부만 저장하지 않는다.
      if (created.length > 0) {
        commit([...created, ...current.records])
      }

      return created
    },

    async update(id, draft, editedBy) {
      const current = readWritable()

      const existing = current.records.find(
        (record) => record.id === id,
      )

      if (!existing) {
        throw new Error('수정할 기록을 찾을 수 없습니다.')
      }

      const normalized = normalizeDraft(draft)
      validate(normalized)
      const author = normalizeAuthor(editedBy, '수정자')

      const updated: InspectionRecordV2 = {
        ...existing,
        ...normalized,
        ...getHealth(normalized),
        updatedAt: new Date().toISOString(),
        lastEditedBy: author,
      }

      const others = current.records.filter(
        (record) => record.id !== id,
      )

      if (isDuplicate(updated, others)) {
        throw new Error('동일한 기록이 이미 존재합니다.')
      }

      // PDF 참조 및 최초 원문은 수정하지 않는다.
      commit([updated, ...others])

      return updated
    },

    async remove(id) {
      const current = readWritable()

      if (!current.records.some((r) => r.id === id)) {
        throw new Error('삭제할 기록을 찾을 수 없습니다.')
      }

      commit(
        current.records.filter(
          (record) => record.id !== id,
        ),
      )
    },

    async resetDemo() {
      const current = readWritable()

      const preserved = current.records.filter(
        (record) =>
          record.source !== 'mock' &&
          record.source !== 'demo-pdf',
      )

      commit([...seed, ...preserved])
    },
  }
}
