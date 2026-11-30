
import type {
  PointId,
  Reading,
  TrendPeriod,
} from '../domain/types'

import type {
  InspectionDraftV2,
  InspectionRecordV2,
  InspectionImportItem,
  InspectionHealth,
} from '../domain/inspectionV2'

import {
  createInspectionDraft,
  parseKstDateTime,
} from '../domain/inspectionV2'
import { formatKstDateTime } from '../domain/time'

import { mockEquipment } from './mockEquipment'

// ==================================================
// 1. 시연 환경 설정
// ==================================================

export const DEMO_CAPTURED_AT =
  '2026-11-29T09:30:00+09:00'

export const DEMO_START_AT =
  '2026-11-01T00:00:00+09:00'

export const SAMPLE_INTERVAL = 5 * 60_000

export const HI_MATCH_TOLERANCE = 15 * 60_000

export const DEMO_PDF_FILENAME =
  '작업기록_2026년_11월_예시.pdf'

const startTime = Date.parse(DEMO_START_AT)
const endTime = Date.parse(DEMO_CAPTURED_AT)

export function createDemoInspectionDraft(pointId: PointId): InspectionDraftV2 {
  const draft = createInspectionDraft(pointId)
  const lastFullDate = formatKstDateTime(endTime - 86_400_000).slice(0, 10).replaceAll('.', '-')
  return draft.inspectedOn <= lastFullDate ? draft : { ...draft, inspectedOn: lastFullDate }
}

// ==================================================
// 2. 시연용 작업기록
// ==================================================

interface DemoEvent {
  id: string
  draft: InspectionDraftV2
  before: number
  after: number
  originalText: string
  pdfRow: boolean
}

const events: DemoEvent[] = [
  {
    id: 'demo-seed-01',
    draft: {
      pointId: 'blade',
      inspectedOn: '2026-11-15',
      startedAt: '2026-11-15T14:20',
      endedAt: '2026-11-15T14:40',
      assignee: '김현우',
      downtimeType: 'fault',
      cause: '절삭 중 진동 증가',
      suspectedCause: '커팅날 체결 불량',
      action: '커팅날 체결 상태 재조정',
      result: '체결 상태 재조정 후 진동 감소 확인',
      outcome: 'improved',
    },
    before: 0.71,
    after: 0.32,
    originalText: '',
    pdfRow: false,
  },
  {
    id: 'demo-seed-02',
    draft: {
      pointId: 'blade',
      inspectedOn: '2026-11-20',
      startedAt: '2026-11-20T13:20',
      endedAt: '2026-11-20T13:40',
      assignee: '박지훈',
      downtimeType: 'fault',
      cause: '절삭 중 진동 증가',
      suspectedCause: '커팅날 마모',
      action: '커팅날 교체',
      result: '교체 후 정상 가동 및 진동 감소 확인',
      outcome: 'resolved',
    },
    before: 0.82,
    after: 0.25,
    originalText: '',
    pdfRow: false,
  },
  {
    id: 'demo-pdf-01',
    draft: {
      pointId: 'hydraulic',
      inspectedOn: '2026-11-23',
      startedAt: '2026-11-23T09:10',
      endedAt: '2026-11-23T09:35',
      assignee: '김현우',
      downtimeType: 'fault',
      cause: '유압 압력 저하',
      action: '유압 오일 보충',
      result: '',
      outcome: 'unknown',
    },
    before: 0.64,
    after: 0.28,
    originalText:
      '11/23 | 09:10~09:35 | 유압 압력 저하 확인 후 오일 보충 | | 김현우',
    pdfRow: true,
  },
  {
    id: 'demo-pdf-02',
    draft: {
      pointId: 'feed',
      inspectedOn: '2026-11-25',
      startedAt: '2026-11-25T10:30',
      endedAt: '2026-11-25T11:00',
      assignee: '박지훈',
      downtimeType: 'fault',
      cause: '이송 위치 편차 발생',
      action: '가이드 재정렬',
      result: '',
      outcome: 'unknown',
    },
    before: 0.65,
    after: 0.32,
    originalText:
      '11/25 | 10:30~11:00 | 이송 위치 편차 발생 | 가이드 재정렬 | 박지훈',
    pdfRow: true,
  },
  {
    id: 'demo-pdf-03',
    draft: {
      pointId: 'blade',
      inspectedOn: '2026-11-27',
      startedAt: '2026-11-27T08:30',
      endedAt: '2026-11-27T09:00',
      assignee: '이민수',
      downtimeType: 'fault',
      cause: '절삭 중 진동 증가',
      suspectedCause: '커팅날 마모',
      action: '커팅날 교체',
      result: '',
      outcome: 'unknown',
    },
    before: 0.78,
    after: 0.23,
    originalText:
      '11/27 | 08:30~09:00 | 절삭 중 진동 증가, 커팅날 마모 확인 후 교체 | | 이민수',
    pdfRow: true,
  },
]

const originalDemoSymptoms = new Map([
  ['demo-seed-01', '절삭 중 진동 증가 및 커팅날 체결 불량'],
  ['demo-seed-02', '커팅날 마모 및 절삭 진동 증가'],
  ['demo-pdf-03', '절삭 중 진동 증가 및 커팅날 마모'],
])

export function normalizeStoredDemoInspection(record: InspectionRecordV2): InspectionRecordV2 {
  if (record.suspectedCause?.trim() || record.lastEditedBy) return record

  const demoId = record.source === 'demo-pdf' ? record.demoKey : record.source === 'mock' ? record.id : null
  if (!demoId || originalDemoSymptoms.get(demoId) !== record.cause) return record

  const draft = events.find((event) => event.id === demoId)?.draft
  if (!draft?.suspectedCause) return record

  return { ...record, cause: draft.cause, suspectedCause: draft.suspectedCause }
}

// ==================================================
// 3. 공통 가상 HI 시계열
// ==================================================

interface Anchor {
  timestamp: number
  value: number
}

const initialValues: Record<PointId, number> = {
  blade: 0.28,
  hydraulic: 0.31,
  motor: 0.20,
  feed: 0.24,
}

const durations: Record<TrendPeriod, number> = {
  '8h': 8 * 3600_000,
  '24h': 24 * 3600_000,
  '7d': 7 * 86400_000,
}

const outages = events.map((event) => ({
  start: parseKstDateTime(event.draft.startedAt)!,
  end: parseKstDateTime(event.draft.endedAt)!,
}))

const seriesCache = new Map<PointId, Reading[]>()

function getAnchors(pointId: PointId): Anchor[] {
  const point = mockEquipment.points.find(
    (item) => item.id === pointId,
  )

  if (!point) {
    throw new Error('진단 지점을 찾을 수 없습니다.')
  }

  const anchors: Anchor[] = [
    {
      timestamp: startTime,
      value: initialValues[pointId],
    },
    {
      timestamp: endTime,
      value: point.hi,
    },
  ]

  for (const event of events) {
    if (event.draft.pointId !== pointId) continue

    const start = parseKstDateTime(
      event.draft.startedAt,
    )!

    const end = parseKstDateTime(
      event.draft.endedAt,
    )!

    anchors.push(
      {
        timestamp: start - SAMPLE_INTERVAL,
        value: event.before,
      },
      {
        timestamp: end,
        value: event.after,
      },
    )
  }

  return anchors.sort(
    (a, b) => a.timestamp - b.timestamp,
  )
}


function seededNoise(
  index: number,
  salt: number,
): number {
  let value = Math.imul(
    index + salt * 7919,
    0x45d9f3b,
  )

  value = Math.imul(
    value ^ (value >>> 16),
    0x45d9f3b,
  )

  value = (value ^ (value >>> 16)) >>> 0

  return (
    value / 4294967295
  ) * 2 - 1
}

function smoothNoise(
  index: number,
  step: number,
  salt: number,
): number {
  const position = index / step

  const left = Math.floor(position)
  const right = left + 1

  const fraction = position - left

  const weight =
    fraction * fraction *
    (3 - 2 * fraction)

  return (
    seededNoise(left, salt) *
      (1 - weight) +
    seededNoise(right, salt) *
      weight
  )
}




function generateSeries(pointId: PointId): Reading[] {
  const anchors = getAnchors(pointId)
  const readings: Reading[] = []

  let segment = 0

  for (
    let timestamp = startTime;
    timestamp <= endTime;
    timestamp += SAMPLE_INTERVAL
  ) {
    // 시연에서는 설비 전체 비가동으로 가정
    // 비가동 중에는 HI 측정값이 존재하지 않음
    if (
      outages.some(
        (outage) =>
          timestamp >= outage.start &&
          timestamp < outage.end,
      )
    ) {
      continue
    }

    while (
      segment < anchors.length - 2 &&
      timestamp > anchors[segment + 1].timestamp
    ) {
      segment++
    }

    const left = anchors[segment]
    const right = anchors[segment + 1]

    const ratio =
      (timestamp - left.timestamp) /
      (right.timestamp - left.timestamp)

    const baseline =
      left.value +
      (right.value - left.value) * ratio

    const index =
      (timestamp - startTime) / SAMPLE_INTERVAL

    // 기준점에서는 변동값이 0이 되도록 설정

    const salt = pointId.charCodeAt(0)

    const envelope = Math.max(
    0,
    Math.min(
        1,
        (timestamp - left.timestamp) /
        (6 * SAMPLE_INTERVAL),

        (right.timestamp - timestamp) /
        (6 * SAMPLE_INTERVAL),
    ),
    )

    const noise = envelope * (
    smoothNoise(index, 24, salt) * 0.020 +
    smoothNoise(index, 6, salt + 1) * 0.012 +
    seededNoise(index, salt + 2) * 0.004
    )


    const value = Number(
      Math.max(
        0,
        Math.min(1, baseline + noise),
      ).toFixed(4),
    )

    readings.push({
      timestamp,
      value,
    })
  }

  return readings
}

export function getDemoReadings(
  pointId: PointId,
): readonly Reading[] {
  const cached = seriesCache.get(pointId)

  if (cached) return cached

  const readings = generateSeries(pointId)

  seriesCache.set(pointId, readings)

  return readings
}

export function getDemoHealthTrend(
  pointId: PointId,
  period: TrendPeriod,
): Reading[] {
  const from = endTime - durations[period]

  return getDemoReadings(pointId).filter(
    (reading) =>
      reading.timestamp >= from &&
      reading.timestamp <= endTime,
  )
}

// ==================================================
// 4. 비가동 시각과 HI 자동 매핑
// ==================================================

function findReading(
  readings: readonly Reading[],
  timestamp: number,
  direction: 'before' | 'after',
): number | null {
  if (
    timestamp < startTime ||
    timestamp > endTime
  ) {
    return null
  }

  if (direction === 'before') {
    for (
      let index = readings.length - 1;
      index >= 0;
      index--
    ) {
      const reading = readings[index]

      if (reading.timestamp <= timestamp) {
        return timestamp - reading.timestamp
          <= HI_MATCH_TOLERANCE
          ? reading.value
          : null
      }
    }
  } else {
    for (const reading of readings) {
      if (reading.timestamp >= timestamp) {
        return reading.timestamp - timestamp
          <= HI_MATCH_TOLERANCE
          ? reading.value
          : null
      }
    }
  }

  return null
}

export function resolveDemoHealth(
  draft: InspectionDraftV2,
): InspectionHealth {
  if (!draft.pointId) {
    return {
      hiBefore: null,
      hiAfter: null,
    }
  }

  const start = parseKstDateTime(draft.startedAt)
  const end = parseKstDateTime(draft.endedAt)

  if (
    start === null ||
    (end !== null && end < start)
  ) {
    return {
      hiBefore: null,
      hiAfter: null,
    }
  }

  const readings = getDemoReadings(draft.pointId)

  return {
    hiBefore: findReading(
      readings,
      start,
      'before',
    ),
    hiAfter:
      end === null
        ? null
        : findReading(readings, end, 'after'),
  }
}

export function getInspectionHiRange(
  draft: Pick<InspectionDraftV2, 'pointId' | 'startedAt' | 'endedAt'>,
) {
  const startedAt = parseKstDateTime(draft.startedAt)
  const endedAt = parseKstDateTime(draft.endedAt)
  if (!draft.pointId || startedAt === null || startedAt > endTime) return null

  const recordEnd = endedAt ?? startedAt
  if (recordEnd < startTime || recordEnd < startedAt) return null

  const hour = 60 * 60_000
  const start = Math.max(startTime, startedAt - hour)
  const end = Math.min(endTime, endedAt === null ? startedAt : endedAt + hour)
  if (start >= end) return null

  const hasReadings = getDemoReadings(draft.pointId).some(
    (reading) => reading.timestamp >= start && reading.timestamp <= end,
  )
  return hasReadings ? { start, end } : null
}

// ==================================================
// 5. 최초 점검 이력 2건
// ==================================================

export const demoSeedInspections:
  InspectionRecordV2[] = events
    .filter((event) => !event.pdfRow)
    .map((event) => ({
      ...event.draft,
      ...resolveDemoHealth(event.draft),

      id: event.id,

      createdAt:
        `${event.draft.endedAt}:00+09:00`,

      updatedAt:
        `${event.draft.endedAt}:00+09:00`,

      source: 'mock',
      documentId: null,
      originalText: null,
      demoKey: null,
    }))

// ==================================================
// 6. 예시 PDF 자동 추출 데이터 3건
// ==================================================

export function getDemoImportItems(
  documentId: string,
): InspectionImportItem[] {
  return events
    .filter((event) => event.pdfRow)
    .map((event) => ({
      draft: {
        ...event.draft,
      },
      origin: {
        source: 'demo-pdf',
        documentId,
        originalText: event.originalText,
        demoKey: event.id,
      },
    }))
}

export const DEMO_PDF_ORIGINAL_TEXT = [
  '2026년 11월 작업기록',
  '일자 | 비가동시간 | 비가동 내역 | 조치내역 | 담당자',
  ...events
    .filter((event) => event.pdfRow)
    .map((event) => event.originalText),
].join('\n')

// ==================================================
// 7. 기존 설비 정보 재사용
// ==================================================

export const demoEquipment = {
  ...mockEquipment,
  capturedAt: DEMO_CAPTURED_AT,
}
