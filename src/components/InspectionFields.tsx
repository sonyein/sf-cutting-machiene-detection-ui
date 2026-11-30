
import type { DiagnosticPoint, PointId } from '../domain/types'

import type {
  InspectionDraftV2,
  InspectionErrors,
} from '../domain/inspectionV2'

import {
  DOWNTIME_TYPES,
  INSPECTION_OUTCOMES,
  downtimeMinutes,
  parseKstDateTime,
} from '../domain/inspectionV2'

import {
  DEMO_CAPTURED_AT,
  DEMO_START_AT,
  resolveDemoHealth,
} from '../data/demoScenario'
import { formatKstDateTime } from '../domain/time'

import {
  isValidDate,
  todayKst,
} from '../domain/inspections'

import { StatusBadge } from './StatusBadge'
import styles from './InspectionModal.module.css'

export type FieldMessages = Partial<
  Record<keyof InspectionDraftV2, string>
>

interface Props {
  idPrefix?: string
  points: DiagnosticPoint[]
  draft: InspectionDraftV2
  errors?: InspectionErrors
  warnings?: FieldMessages
  missing?: FieldMessages
  resultPlaceholder?: string

  onChange: (
    next: InspectionDraftV2,
    changed: (keyof InspectionDraftV2)[],
  ) => void
}

const demoStart = Date.parse(DEMO_START_AT)
const demoEnd = Date.parse(DEMO_CAPTURED_AT)
const demoDateRange = `${formatKstDateTime(demoStart)}~${formatKstDateTime(demoEnd)} KST`

function addDays(date: string, days: number) {
  if (!isValidDate(date)) return date

  const timestamp = Date.parse(`${date}T00:00:00Z`)

  return new Date(
    timestamp + days * 86400_000,
  ).toISOString().slice(0, 10)
}

export function InspectionFields({
  idPrefix = 'inspection',
  points,
  draft,
  errors = {},
  warnings = {},
  missing = {},
  resultPlaceholder = '결과 미입력',
  onChange,
}: Props) {
  const health = resolveDemoHealth(draft)
  const duration = downtimeMinutes(draft)
  const dateOutsideHiRange = isValidDate(draft.inspectedOn) && (
    draft.inspectedOn < DEMO_START_AT.slice(0, 10) || draft.inspectedOn > DEMO_CAPTURED_AT.slice(0, 10)
  )
  const timeOutsideHiRange = [draft.startedAt, draft.endedAt].some((value) => {
    const timestamp = parseKstDateTime(value)
    return timestamp !== null && (timestamp < demoStart || timestamp > demoEnd)
  })

  const endDate =
    draft.endedAt?.slice(0, 10) ??
    draft.inspectedOn

  const nextDay = endDate !== draft.inspectedOn

  const delta =
    health.hiBefore !== null &&
    health.hiAfter !== null
      ? health.hiAfter - health.hiBefore
      : null

  function update<K extends keyof InspectionDraftV2>(
    key: K,
    value: InspectionDraftV2[K],
  ) {
    onChange(
      { ...draft, [key]: value },
      [key],
    )
  }

  function changeDate(date: string) {
    const offset =
      isValidDate(endDate) &&
      isValidDate(draft.inspectedOn)
        ? Math.round(
            (
              Date.parse(`${endDate}T00:00:00Z`) -
              Date.parse(`${draft.inspectedOn}T00:00:00Z`)
            ) / 86400_000,
          )
        : 0

    onChange({
      ...draft,
      inspectedOn: date,

      startedAt:
        date && draft.startedAt
          ? `${date}T${draft.startedAt.slice(11)}`
          : null,

      endedAt:
        date && draft.endedAt
          ? `${addDays(date, offset)}T${draft.endedAt.slice(11)}`
          : null,
    }, ['inspectedOn', 'startedAt', 'endedAt'])
  }

  function fieldProps(key: keyof InspectionDraftV2) {
    return {
      id: `${idPrefix}-${key}`,
      name: key,
      'aria-invalid': Boolean(errors[key]),
      'aria-describedby':
        errors[key] || warnings[key] || missing[key]
          ? `${idPrefix}-message-${key}`
          : undefined,

      'data-review':
        warnings[key] && !errors[key]
          ? 'true'
          : undefined,
    }
  }

  function message(key: keyof InspectionDraftV2) {
    const value =
      errors[key] ||
      warnings[key] ||
      missing[key]

    if (!value) return null

    return (
      <span
        id={`${idPrefix}-message-${key}`}
        className={
          errors[key]
            ? styles.error
            : warnings[key]
              ? styles.warning
              : styles.missing
        }
      >
        {value}
      </span>
    )
  }

  return (
    <div className={styles.fieldsBody}>
      <p className={styles.note}>시연용 HI 조회 기간 {demoDateRange}</p>
      {(dateOutsideHiRange || timeOutsideHiRange) && (
        <p className={styles.note} role="status">선택한 일시가 조회 기간을 벗어나면 해당 HI는 미수집으로 표시됩니다.</p>
      )}
      <div className={styles.twoColumns}>
        <label>
          비가동 일자
          <span className={styles.required}>필수</span>

          <input
            {...fieldProps('inspectedOn')}
            type="date"
            max={todayKst()}
            value={draft.inspectedOn}
            onChange={(e) => changeDate(e.target.value)}
          />

          {message('inspectedOn')}
        </label>

        <label>
          담당자
          <span className={styles.required}>필수</span>

          <input
            {...fieldProps('assignee')}
            value={draft.assignee}
            maxLength={80}
            placeholder="담당자 이름"
            onChange={(e) =>
              update('assignee', e.target.value)
            }
          />

          {message('assignee')}
        </label>
      </div>

      <div className={styles.twoColumns}>
        <label>
          시작 시각
          <span className={styles.required}>필수</span>

          <input
            {...fieldProps('startedAt')}
            type="text"
            placeholder="HH:mm"
            maxLength={5}
            value={draft.startedAt?.slice(11) ?? ''}
            onChange={(e) =>
              update(
                'startedAt',
                e.target.value
                  ? `${draft.inspectedOn}T${e.target.value}`
                  : null,
              )
            }
          />

          {message('startedAt')}
        </label>

        <label>
          종료 시각

          <input
            {...fieldProps('endedAt')}
            type="text"
            placeholder="HH:mm"
            maxLength={5}
            value={draft.endedAt?.slice(11) ?? ''}
            onChange={(e) =>
              update(
                'endedAt',
                e.target.value
                  ? `${endDate}T${e.target.value}`
                  : null,
              )
            }
          />

          {message('endedAt')}
        </label>
      </div>

      <div className={styles.timeFooter}>
        <span>
          비가동시간:{' '}
          {duration === null ? '미기록' : `${duration}분`}
        </span>

        <label className={styles.checkLabel}>
          <input
            type="checkbox"
            checked={nextDay}
            disabled={!draft.inspectedOn}
            onChange={(e) => {
              const date = e.target.checked
                ? addDays(draft.inspectedOn, 1)
                : draft.inspectedOn

              const time = draft.endedAt?.slice(11) ?? ''

              update(
                'endedAt',
                time || e.target.checked
                  ? `${date}T${time}`
                  : null,
              )
            }}
          />
          다음 날 이후 종료
        </label>
      </div>

      {nextDay && (
        <label>
          종료 일자

          <input
            type="date"
            min={addDays(draft.inspectedOn, 1)}
            max={todayKst()}
            value={endDate}
            onChange={(e) =>
              update(
                'endedAt',
                `${e.target.value}T${draft.endedAt?.slice(11) ?? ''}`,
              )
            }
          />
        </label>
      )}

      <div className={styles.twoColumns}>
        <label>
          진단 지점

          <select
            {...fieldProps('pointId')}
            value={draft.pointId ?? ''}
            onChange={(e) =>
              update(
                'pointId',
                (e.target.value || null) as PointId | null,
              )
            }
          >
            <option value="">미분류</option>

            {points.map((point) => (
              <option key={point.id} value={point.id}>
                {point.name}
              </option>
            ))}
          </select>

          {message('pointId')}
        </label>

        <label>
          비가동 유형

          <select
            {...fieldProps('downtimeType')}
            value={draft.downtimeType}
            onChange={(e) =>
              update(
                'downtimeType',
                e.target.value as InspectionDraftV2['downtimeType'],
              )
            }
          >
            {Object.entries(DOWNTIME_TYPES).map(
              ([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ),
            )}
          </select>

          {message('downtimeType')}
        </label>
      </div>

      {([
        ['cause', '증상/이상 내용'],
        ['suspectedCause', '추정 원인'],
        ['action', '조치 내용'],
        ['result', '조치 결과'],
      ] as const).map(([key, label]) => (
        <label key={key}>
          {label}
          {key === 'suspectedCause' && <span className={styles.optional}>선택</span>}

          <textarea
            {...fieldProps(key)}
            rows={2}
            maxLength={2000}
            value={draft[key] ?? ''}
            placeholder={key === 'result' ? resultPlaceholder : undefined}
            onChange={(e) =>
              update(key, e.target.value)
            }
          />

          {message(key)}
        </label>
      ))}

      <label>
        조치 상태

        <select
          {...fieldProps('outcome')}
          value={draft.outcome}
          onChange={(e) =>
            update(
              'outcome',
              e.target.value as InspectionDraftV2['outcome'],
            )
          }
        >
          {Object.entries(INSPECTION_OUTCOMES).map(
            ([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ),
          )}
        </select>

        {message('outcome')}
      </label>

      <div className={styles.healthPreview}>
        <div>
          <span>비가동 직전 HI</span>

          <strong>
            {health.hiBefore?.toFixed(2) ?? '—'}
          </strong>

          {health.hiBefore !== null
            ? <StatusBadge hi={health.hiBefore} />
            : <span>미수집</span>}
        </div>

        <div className={styles.healthDelta}>
          <span aria-hidden="true">→</span>

          <span
            style={{
              color:
                delta === null
                  ? '#8b95a1'
                  : delta < 0
                    ? '#038c56'
                    : delta > 0
                      ? '#d22030'
                      : '#6b7684',
            }}
          >
            {delta === null
              ? '—'
              : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`}
          </span>

          <span>HI 변화량</span>
        </div>

        <div>
          <span>가동 재개 후 HI</span>

          <strong>
            {health.hiAfter?.toFixed(2) ?? '—'}
          </strong>

          {health.hiAfter !== null
            ? <StatusBadge hi={health.hiAfter} />
            : <span>미수집</span>}
        </div>
      </div>
    </div>
  )
}
