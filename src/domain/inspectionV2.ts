
import type {
  PointId,
  InspectionRecord as LegacyInspectionRecord,
} from './types'
import {
  POINT_IDS,
  isValidDate,
  todayKst,
  isInspectionRecord as isLegacyInspectionRecord,
} from './inspections'

export const DOWNTIME_TYPES = {
  fault: '설비 이상',
  maintenance: '점검 및 보수',
  setup: '생산 준비 및 변경',
  unknown: '미분류',
} as const

export const INSPECTION_OUTCOMES = {
  resolved: '조치 완료',
  improved: '상태 개선',
  monitoring: '경과 관찰',
  unknown: '담당자 확인 전',
} as const

export type DowntimeType = keyof typeof DOWNTIME_TYPES
export type InspectionOutcome = keyof typeof INSPECTION_OUTCOMES

export type InspectionSource =
  | 'mock'
  | 'user'
  | 'demo-pdf'
  | 'pdf'

export interface InspectionDraftV2 {
  pointId: PointId | null
  inspectedOn: string
  startedAt: string | null
  endedAt: string | null
  assignee: string
  downtimeType: DowntimeType
  cause: string
  suspectedCause?: string
  action: string
  result: string
  outcome: InspectionOutcome
}

export interface InspectionRecordV2 extends InspectionDraftV2 {
  id: string
  createdAt: string
  updatedAt: string
  confirmedBy?: string
  lastEditedBy?: string
  hiBefore: number | null
  hiAfter: number | null
  source: InspectionSource

  // PDF 원본 및 최초 추출 내용
  documentId: string | null
  originalText: string | null
  demoKey: string | null

  // 이전 버전에서 등록한 데이터 보존
  legacy?: LegacyInspectionRecord
}

export interface InspectionOrigin {
  source: InspectionSource
  documentId?: string
  originalText?: string
  demoKey?: string
}

export interface InspectionHealth {
  hiBefore: number | null
  hiAfter: number | null
}

export interface InspectionImportItem {
  draft: InspectionDraftV2
  origin: InspectionOrigin
}

export type InspectionErrors = Partial<
  Record<keyof InspectionDraftV2, string>
>

export const INSPECTION_AUTHOR_MAX_LENGTH = 80

export function inspectionAuthorError(
  name: string,
  role: '확정자' | '수정자',
): string {
  const length = name.trim().length
  if (!length) return `${role} 이름을 입력하세요.`
  if (length > INSPECTION_AUTHOR_MAX_LENGTH) {
    return `${role} 이름은 ${INSPECTION_AUTHOR_MAX_LENGTH}자 이내로 입력하세요.`
  }
  return ''
}

export function inspectionResultPlaceholder(source?: InspectionSource) {
  return source === 'demo-pdf' ? '원본에 없음' : '결과 미입력'
}

// 날짜 및 일시는 한국 표준시(KST)를 기준으로 관리
// startedAt / endedAt: YYYY-MM-DDTHH:mm
export function parseKstDateTime(
  value: string | null,
): number | null {
  if (!value) return null

  const match = value.match(
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/,
  )

  if (!match) return null
  if (!isValidDate(match[1])) return null
  if (Number(match[2]) > 23) return null
  if (Number(match[3]) > 59) return null

  const timestamp = Date.parse(`${value}:00+09:00`)

  return Number.isFinite(timestamp) ? timestamp : null
}

export function downtimeMinutes(
  draft: InspectionDraftV2,
): number | null {
  const start = parseKstDateTime(draft.startedAt)
  const end = parseKstDateTime(draft.endedAt)

  if (start === null || end === null || end < start) {
    return null
  }

  return (end - start) / 60000
}

export function createInspectionDraft(
  pointId: PointId | null = null,
): InspectionDraftV2 {
  return {
    pointId,
    inspectedOn: todayKst(),
    startedAt: null,
    endedAt: null,
    assignee: '',
    downtimeType: 'unknown',
    cause: '',
    suspectedCause: '',
    action: '',
    result: '',
    outcome: 'unknown',
  }
}

export function validateInspectionV2(
  draft: InspectionDraftV2,
  today = todayKst(),
): InspectionErrors {
  const errors: InspectionErrors = {}

  if (
    draft.pointId !== null &&
    !POINT_IDS.includes(draft.pointId)
  ) {
    errors.pointId = '올바른 진단 지점을 선택하세요.'
  }

  if (!isValidDate(draft.inspectedOn)) {
    errors.inspectedOn = '올바른 일자를 입력하세요.'
  } else if (draft.inspectedOn > today) {
    errors.inspectedOn = '미래 날짜는 등록할 수 없습니다.'
  }

  const start = parseKstDateTime(draft.startedAt)
  const end = parseKstDateTime(draft.endedAt)

  if (start === null) {
    errors.startedAt = '비가동 시작 시각을 입력하세요.'
  } else if (
    draft.startedAt?.slice(0, 10) !== draft.inspectedOn
  ) {
    errors.startedAt = '비가동 일자와 시작 일자가 일치해야 합니다.'
  }

  if (draft.endedAt !== null) {
    if (end === null) {
      errors.endedAt = '올바른 종료 시각을 입력하세요.'
    } else if (start !== null && end < start) {
      errors.endedAt = '종료 시각은 시작 시각 이후여야 합니다.'
    } else if (draft.endedAt.slice(0, 10) > today) {
      errors.endedAt = '미래 날짜는 등록할 수 없습니다.'
    }
  }

  if (!draft.assignee.trim()) {
    errors.assignee = '담당자를 입력하세요.'
  } else if (draft.assignee.trim().length > 80) {
    errors.assignee = '80자 이내로 입력하세요.'
  }

  if (!Object.hasOwn(DOWNTIME_TYPES, draft.downtimeType)) {
    errors.downtimeType = '비가동 유형을 확인하세요.'
  }

  if (!Object.hasOwn(INSPECTION_OUTCOMES, draft.outcome)) {
    errors.outcome = '조치 상태를 확인하세요.'
  }

  for (const field of ['cause', 'suspectedCause', 'action', 'result'] as const) {
    if ((draft[field] ?? '').trim().length > 2000) {
      errors[field] = '2,000자 이내로 입력하세요.'
    }
  }

  return errors
}

export function normalizeDraft(
  draft: InspectionDraftV2,
): InspectionDraftV2 {
  return {
    pointId: draft.pointId,
    inspectedOn: draft.inspectedOn,
    startedAt: draft.startedAt,
    endedAt: draft.endedAt,
    assignee: draft.assignee.trim(),
    downtimeType: draft.downtimeType,
    cause: draft.cause.trim(),
    suspectedCause: draft.suspectedCause?.trim() ?? '',
    action: draft.action.trim(),
    result: draft.result.trim(),
    outcome: draft.outcome,
  }
}

export function isValidHI(value: unknown): boolean {
  return value === null || (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
  )
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

export function isInspectionRecordV2(
  value: unknown,
): value is InspectionRecordV2 {
  if (!value || typeof value !== 'object') return false

  const r = value as Record<string, unknown>

  if (
    typeof r.id !== 'string' ||
    !r.id ||
    typeof r.createdAt !== 'string' ||
    typeof r.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(r.createdAt)) ||
    !Number.isFinite(Date.parse(r.updatedAt)) ||
    (r.pointId !== null &&
      !POINT_IDS.includes(r.pointId as PointId)) ||
    typeof r.inspectedOn !== 'string' ||
    !isValidDate(r.inspectedOn) ||
    !isNullableString(r.startedAt) ||
    !isNullableString(r.endedAt) ||
    !['assignee', 'cause', 'action', 'result'].every(
      (field) => typeof r[field] === 'string',
    ) ||
    !Object.hasOwn(DOWNTIME_TYPES, String(r.downtimeType)) ||
    !Object.hasOwn(INSPECTION_OUTCOMES, String(r.outcome)) ||
    !isValidHI(r.hiBefore) ||
    !isValidHI(r.hiAfter) ||
    !['mock', 'user', 'demo-pdf', 'pdf'].includes(
      String(r.source),
    ) ||
    !isNullableString(r.documentId) ||
    !isNullableString(r.originalText) ||
    !isNullableString(r.demoKey)
  ) {
    return false
  }

  if (
    r.legacy !== undefined &&
    !isLegacyInspectionRecord(r.legacy)
  ) {
    return false
  }

  if (
    (r.suspectedCause !== undefined && typeof r.suspectedCause !== 'string') ||
    (r.confirmedBy !== undefined &&
      (typeof r.confirmedBy !== 'string' || inspectionAuthorError(r.confirmedBy, '확정자'))) ||
    (r.lastEditedBy !== undefined &&
      (typeof r.lastEditedBy !== 'string' || inspectionAuthorError(r.lastEditedBy, '수정자')))
  ) {
    return false
  }

  const record = r as unknown as InspectionRecordV2

  const errors = validateInspectionV2(
    record,
    '9999-12-31',
  )

  // v1에는 시작 시각과 담당자가 없었으므로
  // 이관 기록에 한하여 누락 상태를 허용한다.
  if (record.legacy) {
    if (record.startedAt === null) {
      delete errors.startedAt
    }
    if (!record.assignee.trim()) {
      delete errors.assignee
    }
  }

  return Object.keys(errors).length === 0
}

export function migrateLegacyRecord(
  record: LegacyInspectionRecord,
): InspectionRecordV2 {
  return {
    id: record.id,
    pointId: record.pointId,
    inspectedOn: record.inspectedOn,
    startedAt: null,
    endedAt: null,
    assignee: '',
    downtimeType: 'unknown',
    cause: record.cause,
    action: record.action,
    result: record.result,
    outcome: record.outcome,

    // 기존 HI는 해당 비가동 시점의 측정값이 아니므로
    // 새로운 HI 항목으로 그대로 옮기지 않는다.
    hiBefore: null,
    hiAfter: null,

    createdAt: record.createdAt,
    updatedAt: record.createdAt,
    source: record.source,
    documentId: null,
    originalText: null,
    demoKey: null,

    // 기존 HI 및 작업자 의견을 포함한 원본 데이터 보존
    legacy: { ...record },
  }
}

export function sortInspectionsV2(
  records: readonly InspectionRecordV2[],
): InspectionRecordV2[] {
  return [...records].sort(
    (a, b) =>
      b.inspectedOn.localeCompare(a.inspectedOn) ||
      (b.startedAt ?? '').localeCompare(a.startedAt ?? '') ||
      Date.parse(b.createdAt) - Date.parse(a.createdAt),
  )
}

export function formatDowntime(
  record: InspectionDraftV2,
): string {
  if (!isValidDate(record.inspectedOn)) return '미기록'

  const [, month, day] = record.inspectedOn.split('-')
  const date = `${Number(month)}월 ${Number(day)}일`

  if (!record.startedAt) return `${date} - 시간 미기록`

  const start = record.startedAt.slice(11, 16)

  if (!record.endedAt) return `${date} - ${start}~`

  const end = record.endedAt.slice(11, 16)
  const endDate = record.endedAt.slice(0, 10)

  if (endDate !== record.inspectedOn) {
    const [, endMonth, endDay] = endDate.split('-')

    return `${date} - ${start}~${Number(endMonth)}월 ${Number(endDay)}일 ${end}`
  }

  return `${date} - ${start}~${end}`
}
