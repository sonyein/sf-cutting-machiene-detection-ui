
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import type {
  DiagnosticPoint,
  PointId,
} from '../domain/types'

import type {
  InspectionRecordV2,
} from '../domain/inspectionV2'

import {
  DOWNTIME_TYPES,
  formatDowntime,
  downtimeMinutes,
} from '../domain/inspectionV2'

import type {
  InspectionFilterV2,
} from '../domain/inspectionQueriesV2'

import {
  buildActionGuideV2,
  filterInspectionsV2,
  findSimilarRecordsV2,
  sharedCauseKeywordsV2,
} from '../domain/inspectionQueriesV2'

import {
  demoInspectionRepository,
} from '../services/demoInspectionRepository'

import { OutcomeBadge } from '../components/OutcomeBadge'
import { StatusBadge } from '../components/StatusBadge'
import { ScrollableTable } from '../components/ScrollableTable'

import {
  MOBILE_TABLE_QUERY,
  STACKED_HISTORY_QUERY,
  useMediaQuery,
} from '../hooks/useMediaQuery'

import styles from './HistoryPage.module.css'
import { OriginalDocument } from '../components/OriginalDocument'

const PAGE_SIZE = 8

const detailTabs = [
  { id: 'details', label: '상세 기록' },
  { id: 'similar', label: '유사 사례' },
  { id: 'guide', label: '조치 참고' },
] as const

function HealthValue({
  label,
  value,
}: {
  label: string
  value: number | null
}) {
  return (
    <div>
      <span>{label}</span>

      <strong>
        {value?.toFixed(2) ?? '—'}
      </strong>

      {value !== null
        ? <StatusBadge hi={value} />
        : <span className={styles.explanation}>
            미수집
          </span>}
    </div>
  )
}

function hiChange(record: InspectionRecordV2) {
  return [
    record.hiBefore?.toFixed(2) ?? '—',
    record.hiAfter?.toFixed(2) ?? '—',
  ].join(' → ')
}

function HistoryDetail({
  record,
  point,
  records,
  onRelated,
  onDiagnosis,
  onEdit,
}: {
  record: InspectionRecordV2
  point?: DiagnosticPoint
  records: InspectionRecordV2[]
  onRelated: (record: InspectionRecordV2) => void
  onDiagnosis: (id: PointId) => void
  onEdit: (record: InspectionRecordV2) => void
}) {
  const [tab, setTab] =
    useState<(typeof detailTabs)[number]['id']>(
      'details',
    )

  const similar = useMemo(
    () => findSimilarRecordsV2(record, records),
    [record, records],
  )

  const guide = useMemo(
    () => buildActionGuideV2(record, records),
    [record, records],
  )

  const duration = downtimeMinutes(record)

  function openRelated(item: InspectionRecordV2) {
    setTab('details')
    onRelated(item)
  }

  return (
    <>
      <div className={styles.detailHeading}>
        <div>
          <span>선택 기록</span>

          <h2>
            {point?.name ?? '미분류 지점'}
          </h2>
        </div>

        <button
          className="button"
          onClick={() => onEdit(record)}
        >
          수정
        </button>
      </div>

      <dl className={styles.fields}>
        <div>
          <dt>비가동 일시</dt>
          <dd>{formatDowntime(record)}</dd>
        </div>

        <div>
          <dt>비가동시간</dt>
          <dd>
            {duration === null
              ? '미기록'
              : `${duration}분`}
          </dd>
        </div>

        <div>
          <dt>담당자</dt>
          <dd>{record.assignee || '미기록'}</dd>
        </div>

        <div>
          <dt>비가동 유형</dt>
          <dd>
            {DOWNTIME_TYPES[record.downtimeType]}
          </dd>
        </div>

        <div>
          <dt>이상 원인</dt>
          <dd>{record.cause || '미기록'}</dd>
        </div>

        <div>
          <dt>조치 상태</dt>
          <dd>
            <OutcomeBadge outcome={record.outcome} />
          </dd>
        </div>
      </dl>

      <div
        className={styles.hiComparison}
        aria-label="선택 기록의 HI 비교"
      >
        <HealthValue
          label="비가동 직전 HI"
          value={record.hiBefore}
        />


      <div className={styles.historyDelta}>
        <span aria-hidden="true">→</span>

        <span>
          {record.hiBefore !== null &&
          record.hiAfter !== null
            ? (
                record.hiAfter - record.hiBefore > 0
                  ? '+'
                  : ''
              ) + (
                record.hiAfter - record.hiBefore
              ).toFixed(2)
            : '—'}
        </span>

        <small>HI 변화량</small>
      </div>


        <HealthValue
          label="가동 재개 후 HI"
          value={record.hiAfter}
        />
      </div>

      <p className={styles.hiNote}>
        가상 HI 시계열에서 비가동 일시에
        대응하는 측정값을 조회한 결과입니다.
        실제 설비의 측정값은 아닙니다.
      </p>

      <div
        className={styles.detailTabs}
        role="tablist"
        aria-label="선택 기록 정보"
      >
        {detailTabs.map((item, index) => (
          <button
            key={item.id}
            id={`history-tab-${item.id}`}
            role="tab"
            aria-selected={tab === item.id}
            aria-controls="history-tab-panel"
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            onKeyDown={(event) => {
              let next: number

              if (event.key === 'ArrowRight') {
                next = (index + 1) % detailTabs.length
              } else if (event.key === 'ArrowLeft') {
                next = (
                  index + detailTabs.length - 1
                ) % detailTabs.length
              } else if (event.key === 'Home') {
                next = 0
              } else if (event.key === 'End') {
                next = detailTabs.length - 1
              } else {
                return
              }

              event.preventDefault()
              setTab(detailTabs[next].id)

              document
                .getElementById(
                  `history-tab-${detailTabs[next].id}`,
                )
                ?.focus()
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section
        id="history-tab-panel"
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={`history-tab-${tab}`}
        className={styles.tabContent}
      >
        {tab === 'details' && (
          <>
            <dl className={styles.fields}>
              <div>
                <dt>조치 내용</dt>
                <dd>{record.action || '미기록'}</dd>
              </div>

              <div>
                <dt>조치 결과</dt>
                <dd>{record.result || '미기록'}</dd>
              </div>
            </dl>

            {record.documentId && (
              <OriginalDocument
                key={record.documentId}
                documentId={record.documentId}
              />
            )}

            {record.originalText && (
              <details className={styles.originalText}>
                <summary>최초 추출 원문</summary>
                <p>{record.originalText}</p>
              </details>
            )}
          </>
        )}

        {tab === 'similar' && (
          <>
            <h3 id="similar-heading">
              과거 유사 사례
            </h3>

            <p className={styles.explanation}>
              동일 지점에서 이전 날짜에 발생한
              기록 중 원인 및 증상 키워드가
              겹치는 사례입니다.
            </p>

            {similar.length ? (
              similar.map((item) => (
                <button
                  className={styles.relatedRecord}
                  key={item.id}
                  onClick={() => openRelated(item)}
                >
                  <span>
                    {formatDowntime(item)}

                    <OutcomeBadge
                      outcome={item.outcome}
                    />
                  </span>

                  <strong>{item.cause}</strong>

                  <span>
                    일치 키워드:{' '}
                    {sharedCauseKeywordsV2(
                      record,
                      item,
                    ).join(', ')}
                  </span>

                  <span>{item.action || '미기록'}</span>
                  <span>HI {hiChange(item)}</span>
                </button>
              ))
            ) : (
              <p className={styles.explanation}>
                관련된 과거 유사 사례가 없습니다.
              </p>
            )}
          </>
        )}

        {tab === 'guide' && (
          <>
            <h3 id="guide-heading">
              기록 기반 조치 참고
            </h3>

            <p className={styles.explanation}>
              과거 유사 사례 중 조치 완료 또는
              상태 개선이 확인된 기록을 활용합니다.
              실제 적용 여부는 담당자가 판단해야 합니다.
            </p>

            {guide.length ? (
              guide.map((item) => (
                <div
                  className={styles.guideItem}
                  key={item.action}
                >
                  <strong>{item.action}</strong>

                  <span>
                    근거 기록 {item.count}건
                  </span>

                  <span>
                    HI {hiChange(item.latest)}
                  </span>

                  <p>{item.latest.result || '미기록'}</p>

                  {item.evidence.map((evidence) => (
                    <button
                      key={evidence.id}
                      className="text-button"
                      onClick={() =>
                        openRelated(evidence)
                      }
                    >
                      근거 기록 보기
                      {' '}
                      ({evidence.inspectedOn})
                    </button>
                  ))}
                </div>
              ))
            ) : (
              <p className={styles.explanation}>
                참고할 과거 완료 또는 개선 기록이
                없습니다.
              </p>
            )}
          </>
        )}
      </section>

      {point && (
        <div className={styles.detailAction}>
          <span>
            현재 예시 진단 HI {point.hi.toFixed(2)}
            {' / '}
            선택 기록과 별도
          </span>

          <button
            className={`button ${styles.diagnosisButton}`}
            onClick={() => onDiagnosis(point.id)}
          >
            이 지점 상세 진단 보기
          </button>
        </div>
      )}
    </>
  )
}

interface Props {
  points: DiagnosticPoint[]
  records: InspectionRecordV2[]
  initialPoint?: PointId | ''
  initialRecord?: string
  onInspect: (id: PointId) => void
  onDiagnosis: (id: PointId) => void
  onEdit: (record: InspectionRecordV2) => void
}

export default function HistoryPage({
  points,
  records,
  initialPoint = '',
  initialRecord,
  onInspect,
  onDiagnosis,
  onEdit,
}: Props) {
  const [filter, setFilter] =
    useState<InspectionFilterV2>({
      pointId: initialPoint,
      start: '',
      end: '',
    })

  const [selectedId, setSelectedId] =
    useState<string | null>(
      initialRecord ?? null,
    )

  const [resetError, setResetError] = useState('')

  const stacked = useMediaQuery(
    STACKED_HISTORY_QUERY,
  )

  const mobileTable = useMediaQuery(
    MOBILE_TABLE_QUERY,
  )

  const listPanel = useRef<HTMLElement>(null)
  const detailPanel = useRef<HTMLElement>(null)

  const pendingDetailFocus = useRef(
    Boolean(initialRecord && stacked),
  )

  const [detailVisit, setDetailVisit] = useState(0)

  const [page, setPage] = useState(() =>
    Math.floor(
      Math.max(
        0,
        records
          .filter(
            (record) =>
              !initialPoint ||
              record.pointId === initialPoint,
          )
          .findIndex(
            (record) =>
              record.id === initialRecord,
          ),
      ) / PAGE_SIZE,
    ) + 1,
  )

  const rangeError = Boolean(
    filter.start &&
    filter.end &&
    filter.start > filter.end,
  )

  const filtered = useMemo(
    () =>
      rangeError
        ? []
        : filterInspectionsV2(records, filter),
    [records, filter, rangeError],
  )

  const pages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE),
  )

  const currentPage = Math.min(page, pages)

  const rows = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )

  const selected =
    rows.find(
      (record) => record.id === selectedId,
    ) ?? rows[0]

  const point = points.find(
    (item) => item.id === selected?.pointId,
  )

  useLayoutEffect(() => {
    if (!pendingDetailFocus.current) return

    pendingDetailFocus.current = false

    detailPanel.current?.focus({
      preventScroll: true,
    })

    detailPanel.current?.scrollIntoView?.({
      block: 'start',
    })
  }, [detailVisit])

  function selectRecord(id: string) {
    setSelectedId(id)

    if (stacked) {
      pendingDetailFocus.current = true
      setDetailVisit((visit) => visit + 1)
    }
  }

  function returnToList() {
    listPanel.current?.scrollIntoView?.({
      block: 'start',
    })

    const selectedButton = [
      ...(
        listPanel.current
          ?.querySelectorAll<HTMLButtonElement>(
            '[data-record-id]',
          ) ?? []
      ),
    ].find(
      (button) =>
        button.dataset.recordId === selected?.id,
    )

    selectedButton?.focus({
      preventScroll: true,
    })

    const bounds =
      selectedButton?.getBoundingClientRect()

    if (
      bounds &&
      (
        bounds.top < 0 ||
        bounds.bottom > window.innerHeight
      )
    ) {
      selectedButton?.scrollIntoView?.({
        block: 'nearest',
      })
    }
  }

  function updateFilter(next: InspectionFilterV2) {
    setFilter(next)
    setPage(1)
    setSelectedId(null)
  }

  function selectRelated(record: InspectionRecordV2) {
    const next: InspectionFilterV2 = {
      pointId: record.pointId ?? 'unknown',
      start: '',
      end: '',
    }

    const matches = filterInspectionsV2(
      records,
      next,
    )

    setFilter(next)

    setPage(
      Math.floor(
        Math.max(
          0,
          matches.findIndex(
            (item) => item.id === record.id,
          ),
        ) / PAGE_SIZE,
      ) + 1,
    )

    selectRecord(record.id)
  }

  async function resetDemo() {
    if (
      !window.confirm(
        '시연 데이터를 초기화할까요? 직접 입력한 기록은 유지됩니다.',
      )
    ) {
      return
    }

    try {
      await demoInspectionRepository.resetDemo()

      setResetError('')

      updateFilter({
        pointId: '',
        start: '',
        end: '',
      })
    } catch (error) {
      setResetError(
        error instanceof Error
          ? error.message
          : '초기화하지 못했습니다.',
      )
    }
  }

  return (
    <>
      <div className={styles.heading}>
        <div>
          <h1>점검 이력</h1>
          <p>
            현장 작업기록을 관리하고
            과거 사례를 확인하세요.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            className={`button ${styles.resetButton}`}
            aria-label="시연 데이터 초기화"
            title="시연 데이터 초기화"
            onClick={resetDemo}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 1 2.6 6.4" />
              <path d="M3 5v7h7" />
            </svg>
          </button>

          <button
            className="button primary"
            onClick={() =>
              onInspect(
                selected?.pointId ??
                (
                  filter.pointId &&
                  filter.pointId !== 'unknown'
                    ? filter.pointId
                    : 'blade'
                ),
              )
            }
          >
            점검 기록 등록
          </button>
        </div>
      </div>

      {resetError && (
        <p className="error-notice" role="alert">
          {resetError}
        </p>
      )}

      <div className="sample-notice">
        <strong>가상 데이터</strong>

        <span>
          시연용 기록과 이 브라우저에
          등록한 기록을 표시합니다.
          HI는 가상 시계열을 기반으로
          자동 매핑합니다.
        </span>
      </div>

      <div className={styles.workspace}>
        <section
          ref={listPanel}
          className={styles.listPanel}
          aria-label="점검 이력 목록"
        >
          <div className={styles.filters}>
            <label>
              진단 지점

              <select
                aria-label="이력 진단 지점 필터"
                value={filter.pointId}
                onChange={(event) =>
                  updateFilter({
                    ...filter,
                    pointId:
                      event.target.value as
                        InspectionFilterV2['pointId'],
                  })
                }
              >
                <option value="">
                  전체 지점
                </option>

                {points.map((point) => (
                  <option
                    key={point.id}
                    value={point.id}
                  >
                    {point.name}
                  </option>
                ))}

                <option value="unknown">
                  미분류
                </option>
              </select>
            </label>

            <label>
              시작일

              <input
                type="date"
                aria-label="이력 시작일"
                value={filter.start}
                onChange={(event) =>
                  updateFilter({
                    ...filter,
                    start: event.target.value,
                  })
                }
              />
            </label>

            <label>
              종료일

              <input
                type="date"
                aria-label="이력 종료일"
                value={filter.end}
                onChange={(event) =>
                  updateFilter({
                    ...filter,
                    end: event.target.value,
                  })
                }
              />
            </label>

            <button
              className="text-button"
              onClick={() =>
                updateFilter({
                  pointId: '',
                  start: '',
                  end: '',
                })
              }
            >
              초기화
            </button>
          </div>

          {rangeError && (
            <p
              className={styles.rangeError}
              role="alert"
            >
              시작일은 종료일보다 늦을 수 없습니다.
            </p>
          )}

          <div className={styles.listHeading}>
            <h2>
              점검 기록
              <span>{filtered.length}건</span>
            </h2>

            <span>비가동 일시 최신순</span>
          </div>

          <ScrollableTable label="점검 이력 표">
            <table
              className={`data-table ${styles.table}`}
            >
              <colgroup>
                <col className={styles.dateColumn} />
                <col className={styles.pointColumn} />
                <col />
                <col className={styles.outcomeColumn} />

                {!mobileTable && (
                  <col className={styles.sourceColumn} />
                )}
              </colgroup>

              <thead>
                <tr>
                  <th>비가동 일시</th>
                  <th>진단 지점</th>
                  <th>이상 원인</th>
                  <th>조치 상태</th>

                  {!mobileTable && <th>담당자</th>}
                </tr>
              </thead>

              <tbody>
                {rows.length ? (
                  rows.map((record) => {
                    const date = formatDowntime(record)
                    const split = date.split(' - ')

                    return (
                      <tr
                        key={record.id}
                        className={
                          record.id === selected?.id
                            ? styles.selectedRow
                            : ''
                        }
                      >
                        <td className={styles.date}>
                          <time
                            dateTime={record.inspectedOn}
                          >
                            <span>{split[0]}</span>

                            <span className={styles.recordTime}>
                              {split[1] ?? ''}
                            </span>
                          </time>
                        </td>

                        <td>
                          {
                            points.find(
                              (item) =>
                                item.id === record.pointId,
                            )?.shortName ?? '미분류'
                          }
                        </td>

                        <td>
                          <button
                            className={styles.causeButton}
                            title={record.cause}
                            data-record-id={record.id}
                            aria-label={`${record.inspectedOn} ${record.cause} 기록 상세 보기`}
                            onClick={() =>
                              selectRecord(record.id)
                            }
                          >
                            {record.cause || '원인 미기록'}
                          </button>

                          {mobileTable && (
                            <span className={styles.mobileSource}>
                              {record.assignee || '미기록'}
                            </span>
                          )}
                        </td>

                        <td>
                          <OutcomeBadge
                            outcome={record.outcome}
                          />
                        </td>

                        {!mobileTable && (
                          <td className={styles.source}>
                            {record.assignee || '미기록'}
                          </td>
                        )}
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td
                      colSpan={mobileTable ? 4 : 5}
                      className={styles.empty}
                    >
                      조건에 맞는 점검 기록이 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </ScrollableTable>

          <div className={styles.pagination}>
            <span>
              {filtered.length
                ? (currentPage - 1) * PAGE_SIZE + 1
                : 0}
              –
              {Math.min(
                currentPage * PAGE_SIZE,
                filtered.length,
              )}
              {' / '}
              {filtered.length}건
            </span>

            <div>
              <button
                className="button"
                disabled={currentPage === 1}
                onClick={() => {
                  setPage(currentPage - 1)
                  setSelectedId(null)
                }}
              >
                이전
              </button>

              <span>
                {currentPage} / {pages}
              </span>

              <button
                className="button"
                disabled={currentPage === pages}
                onClick={() => {
                  setPage(currentPage + 1)
                  setSelectedId(null)
                }}
              >
                다음
              </button>
            </div>
          </div>
        </section>

        <aside
          ref={detailPanel}
          tabIndex={-1}
          className={styles.detailPanel}
          aria-label="점검 상세 정보"
        >
          {stacked && selected && (
            <button
              className={`text-button ${styles.returnButton}`}
              onClick={returnToList}
            >
              목록으로 돌아가기
            </button>
          )}

          {selected ? (
            <HistoryDetail
              key={selected.id}
              record={selected}
              point={point}
              records={records}
              onRelated={selectRelated}
              onDiagnosis={onDiagnosis}
              onEdit={onEdit}
            />
          ) : (
            <div className={styles.empty}>
              목록에서 점검 기록을 선택하세요.
            </div>
          )}
        </aside>
      </div>
    </>
  )
}
