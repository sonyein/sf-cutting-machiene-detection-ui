
import type { PointId } from './types'

import type {
  InspectionRecordV2,
} from './inspectionV2'

import {
  sortInspectionsV2,
} from './inspectionV2'

export interface InspectionFilterV2 {
  pointId: PointId | '' | 'unknown'
  start: string
  end: string
}

export function filterInspectionsV2(
  records: readonly InspectionRecordV2[],
  filter: InspectionFilterV2,
): InspectionRecordV2[] {
  return sortInspectionsV2(
    records.filter((record) => {
      const pointMatches =
        filter.pointId === '' ||
        (
          filter.pointId === 'unknown'
            ? record.pointId === null
            : record.pointId === filter.pointId
        )

      return (
        pointMatches &&
        (!filter.start ||
          record.inspectedOn >= filter.start) &&
        (!filter.end ||
          record.inspectedOn <= filter.end)
      )
    }),
  )
}

const keywords = [
  '마모',
  '손상',
  '진동',
  '윤활',
  '압력',
  '누유',
  '정렬',
  '편차',
  '과열',
  '과전류',
  '소음',
  '체결',
  '베어링',
  '균열',
  '변형',
]

export function sharedCauseKeywordsV2(
  record: InspectionRecordV2,
  other: InspectionRecordV2,
): string[] {
  return keywords.filter(
    (keyword) =>
      record.cause.includes(keyword) &&
      other.cause.includes(keyword),
  )
}

function isFaultRelated(
  record: InspectionRecordV2,
): boolean {
  return (
    record.downtimeType === 'fault' ||
    record.downtimeType === 'maintenance'
  )
}

export function findSimilarRecordsV2(
  record: InspectionRecordV2,
  records: readonly InspectionRecordV2[],
  limit = 5,
): InspectionRecordV2[] {
  if (
    !record.pointId ||
    !isFaultRelated(record)
  ) {
    return []
  }

  return sortInspectionsV2(
    records.filter(
      (other) =>
        other.id !== record.id &&
        other.pointId === record.pointId &&
        other.inspectedOn < record.inspectedOn &&
        isFaultRelated(other),
    ),
  )
    .map((item) => ({
      item,
      score: sharedCauseKeywordsV2(
        record,
        item,
      ).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => item)
}

export interface ActionGuideItemV2 {
  action: string
  count: number
  latest: InspectionRecordV2
  evidence: InspectionRecordV2[]
}

export function buildActionGuideV2(
  record: InspectionRecordV2,
  records: readonly InspectionRecordV2[],
): ActionGuideItemV2[] {
  const groups = new Map<
    string,
    ActionGuideItemV2
  >()

  const candidates = findSimilarRecordsV2(
    record,
    records,
    records.length,
  )

  for (const item of sortInspectionsV2(candidates)) {
    if (
      item.outcome !== 'resolved' &&
      item.outcome !== 'improved'
    ) {
      continue
    }

    const key = item.action
      .trim()
      .replace(/\s+/g, ' ')

    if (!key) continue

    const group = groups.get(key)

    if (group) {
      group.count++
      group.evidence.push(item)
    } else {
      groups.set(key, {
        action: key,
        count: 1,
        latest: item,
        evidence: [item],
      })
    }
  }

  return [...groups.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.latest.inspectedOn.localeCompare(
          a.latest.inspectedOn,
        ),
    )
    .slice(0, 5)
}
