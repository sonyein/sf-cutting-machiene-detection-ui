
import { useEffect, useRef, useState } from 'react'

import type {
  DiagnosticPoint,
} from '../domain/types'

import type {
  InspectionDraftV2,
  InspectionRecordV2,
  InspectionImportItem,
  InspectionErrors,
} from '../domain/inspectionV2'

import {
  createInspectionDraft,
  formatDowntime,
  inspectionAuthorError,
  inspectionResultPlaceholder,
  validateInspectionV2,
} from '../domain/inspectionV2'

import {
  DEMO_PDF_FILENAME,
  DEMO_PDF_ORIGINAL_TEXT,
  getDemoImportItems,
} from '../data/demoScenario'

import {
  documentRepository,
} from '../services/documentRepository'

import {
  demoInspectionRepository,
} from '../services/demoInspectionRepository'

import {
  InspectionFields,
} from './InspectionFields'
import { InspectionAuthorField } from './InspectionAuthorField'

import type {
  FieldMessages,
} from './InspectionFields'

import styles from './InspectionModal.module.css'

const SAMPLE_URL =
  `${import.meta.env.BASE_URL}sample-work-record.pdf`

interface ImportRow extends InspectionImportItem {
  selected: boolean
  duplicate: boolean
  errors: InspectionErrors
  warnings: FieldMessages
  missing: FieldMessages
}

interface Props {
  points: DiagnosticPoint[]
  busy: boolean
  setBusy: (value: boolean) => void
  onClose: () => void
  onSaved: (record: InspectionRecordV2) => void
  onDraftChange: (dirty: boolean) => void
}

async function matchesSample(
  uploaded: ArrayBuffer,
): Promise<boolean> {
  try {
    const response = await fetch(SAMPLE_URL)

    if (!response.ok) return false

    const expected = await response.arrayBuffer()

    if (uploaded.byteLength !== expected.byteLength) {
      return false
    }

    const left = new Uint8Array(uploaded)
    const right = new Uint8Array(expected)

    return left.every(
      (value, index) => value === right[index],
    )
  } catch {
    return false
  }
}

export default function PdfImportPanel({
  points,
  busy,
  setBusy,
  onClose,
  onSaved,
  onDraftChange,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null)

  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [documentId, setDocumentId] = useState('')
  const [isDemo, setIsDemo] = useState(false)

  const [rows, setRows] = useState<ImportRow[]>([])
  const [active, setActive] = useState(0)

  const [error, setError] = useState('')
  const [author, setAuthor] = useState('')
  const [authorError, setAuthorError] = useState('')
  const [dragging, setDragging] = useState(false)

  const selectedCount = rows.filter(
    (row) => row.selected,
  ).length

  const current = rows[active]

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  async function upload(next: File) {
    if (busy) return

    setError('')

    if (
      !next.name.toLowerCase().endsWith('.pdf')
    ) {
      setError('PDF 파일을 선택하세요.')
      return
    }

    if (next.size > 25 * 1024 * 1024) {
      setError('25MB 이하의 PDF 파일을 선택하세요.')
      return
    }

    setBusy(true)

    try {
      const bytes = await next.arrayBuffer()

      const signature = new TextDecoder().decode(
        bytes.slice(0, 5),
      )

      if (signature !== '%PDF-') {
        throw new Error(
          '올바른 PDF 파일이 아닙니다.',
        )
      }

      const demo = await matchesSample(bytes)

      const id = crypto.randomUUID()

      const existing =
        demoInspectionRepository.getSnapshot().records

      const items: InspectionImportItem[] = demo
        ? getDemoImportItems(id)
        : [{
            draft: createInspectionDraft(),
            origin: {
              source: 'pdf',
              documentId: id,
            },
          }]

      const nextRows = items.map(
        (item, index): ImportRow => {
          const duplicate = Boolean(
            item.origin.demoKey &&
            existing.some(
              (record) =>
                record.demoKey === item.origin.demoKey,
            ),
          )

          const warnings: FieldMessages = demo
            ? {
                pointId: '비가동 내역을 기준으로 분류한 지점입니다.',
                downtimeType: '비가동 내역을 기준으로 분류한 유형입니다.',

                ...(index !== 1
                  ? {
                      cause: '비가동 내역에서 분리한 내용입니다.',
                      action: '비가동 내역에서 분리한 내용입니다.',
                    }
                  : {}),
              }
            : {}

          const missing: FieldMessages = demo
            ? {
                result: 'PDF 원본에 조치 결과가 없습니다.',
              }
            : {}

          return {
            ...item,
            selected: !duplicate,
            duplicate,
            errors: {},
            warnings,
            missing,
          }
        },
      )

      const nextPreview = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
      setFile(next)
      setPreview(nextPreview)

      setDocumentId(id)
      setIsDemo(demo)
      setRows(nextRows)
      setActive(0)
      onDraftChange(nextRows.some((row) => !row.duplicate))
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'PDF 파일을 불러오지 못했습니다.',
      )
    } finally {
      setBusy(false)
    }
  }

  function updateRow(
    next: InspectionDraftV2,
    changed: (keyof InspectionDraftV2)[],
  ) {
    setRows((previous) =>
      previous.map((row, index) => {
        if (index !== active) return row

        const errors = { ...row.errors }
        const warnings = { ...row.warnings }
        const missing = { ...row.missing }

        for (const key of changed) {
          delete errors[key]
          delete warnings[key]
          delete missing[key]
        }

        return {
          ...row,
          draft: next,
          errors,
          warnings,
          missing,
        }
      }),
    )

    setError('')
  }

  async function saveSelected() {
    if (!file || busy || !selectedCount) return

    const validated = rows.map((row) => ({
      ...row,

      errors: row.selected
        ? validateInspectionV2(row.draft)
        : {},
    }))

    setRows(validated)

    const invalid = validated.findIndex(
      (row) =>
        row.selected &&
        Object.keys(row.errors).length > 0,
    )

    if (invalid >= 0) {
      setActive(invalid)
      setError(
        '등록 전 누락된 필수 항목을 확인하세요.',
      )
      return
    }

    const nameError = inspectionAuthorError(author, '확정자')
    setAuthorError(nameError)
    if (nameError) {
      document.getElementById('pdf-inspection-author')?.focus()
      return
    }

    setBusy(true)
    setError('')

    let documentSaved = false
    let committed = false

    try {
      // PDF를 먼저 저장하고 성공한 경우에만
      // 정형화된 기록을 일괄 등록한다.
      await documentRepository.save({
        id: documentId,
        filename: file.name,
        blob: new Blob([file], {
          type: 'application/pdf',
        }),

        originalText:
          isDemo ? DEMO_PDF_ORIGINAL_TEXT : null,

        createdAt: new Date().toISOString(),

        source:
          isDemo ? 'demo-pdf' : 'pdf',
      })

      documentSaved = true

      const saved =
        await demoInspectionRepository.saveBatch(
          validated
            .filter((row) => row.selected)
            .map((row) => ({
              draft: row.draft,
              origin: row.origin,
            })),
          author,
        )

      committed = true

      if (saved.length) {
        onSaved(saved[saved.length - 1])
      }
    } catch (err) {
      // 기록 등록 실패 시 방금 생성한 원본을 정리한다.
      if (documentSaved && !committed) {
        await documentRepository
          .remove(documentId)
          .catch(() => {})
      }

      setError(
        err instanceof Error
          ? err.message
          : '기록을 등록하지 못했습니다.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        accept=".pdf,application/pdf"
        hidden
        onChange={(e) => {
          const next = e.target.files?.[0]

          if (next) void upload(next)

          e.target.value = ''
        }}
      />

      {!file ? (
        <div className={styles.body}>
          <div
            className={`${styles.uploadArea} ${
              dragging ? styles.dragging : ''
            }`}

            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}

            onDragLeave={() =>
              setDragging(false)
            }

            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)

              const next = e.dataTransfer.files[0]

              if (next) void upload(next)
            }}
          >
            <svg
              width="36"
              height="36"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/>
              <path d="M14 2v6h6M12 18v-7m-3 3 3-3 3 3"/>
            </svg>

            <strong>작업기록 PDF를 업로드하세요.</strong>

            <p>
              파일을 선택하거나 이 영역에 끌어다 놓으세요.
            </p>

            <button
              className="button primary"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              {busy ? '불러오는 중…' : '파일 선택'}
            </button>
          </div>

          <div className={styles.downloadRow}>
            <a
              href={SAMPLE_URL}
              download={DEMO_PDF_FILENAME}
            >
              예시 PDF 다운로드
            </a>
          </div>

          <p className={styles.note}>
            예시 PDF만 자동 입력됩니다. 다른 PDF는 원본을 보며 입력하세요.
          </p>
        </div>
      ) : (
        <div className={styles.pdfWorkspace}>
          <section className={styles.pdfPreview}>
            <div className={styles.pdfHeading}>
              <strong title={file.name}>
                {file.name}
              </strong>

              <button
                className="text-button"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                파일 변경
              </button>
            </div>

            <iframe
              src={preview}
              title="작업기록 PDF 원본"
              className={styles.pdfFrame}
            />

            <a
              className={styles.previewLink}
              href={preview}
              target="_blank"
              rel="noopener noreferrer"
            >
              원본 새 탭에서 보기
            </a>
          </section>

          <section className={styles.pdfReview}>
            <div className={styles.reviewHeading}>
              <strong>
                {isDemo
                  ? `추출 기록 ${rows.length}건`
                  : '원본 확인 및 직접 입력'}
              </strong>

              <span>{selectedCount}건 선택</span>
            </div>

            {isDemo && <p className={styles.note}>등록 전 추출 내용을 확인하세요.</p>}

            <div className={styles.importList}>
              {rows.map((row, index) => (
                <div
                  key={index}
                  className={`${styles.importRow} ${
                    index === active
                      ? styles.importSelected
                      : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    aria-label={`${index + 1}번 기록 선택`}
                    checked={row.selected}
                    disabled={row.duplicate || busy}
                    onChange={(e) => {
                      const checked = e.target.checked

                      setRows((previous) =>
                        previous.map((item, i) =>
                          i === index
                            ? { ...item, selected: checked }
                            : item,
                        ),
                      )
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => setActive(index)}
                  >
                    <span>
                      {formatDowntime(row.draft)}
                    </span>

                    <strong>
                      {row.draft.cause || '증상/이상 내용 미입력'}
                    </strong>
                  </button>

                  {row.duplicate && (
                    <span className={styles.missing}>
                      등록 완료
                    </span>
                  )}
                </div>
              ))}
            </div>

            {current && (
              <>
                <div className={styles.reviewTitle}>
                  기록 {active + 1} / {rows.length}
                </div>

                {current.duplicate ? (
                  <p className={styles.note}>
                    이미 등록된 기록입니다.
                    점검 이력에서 수정할 수 있습니다.
                  </p>
                ) : (
                  <fieldset
                    className={styles.reviewFields}
                    disabled={busy}
                  >
                    <InspectionFields
                      idPrefix="pdf-inspection"
                      points={points}
                      draft={current.draft}
                      errors={current.errors}
                      warnings={current.warnings}
                      missing={current.missing}
                      resultPlaceholder={inspectionResultPlaceholder(current.origin.source)}
                      onChange={updateRow}
                    />
                  </fieldset>
                )}
              </>
            )}

            {selectedCount > 0 && (
              <InspectionAuthorField
                id="pdf-inspection-author"
                role="확정자"
                name={author}
                error={authorError}
                disabled={busy}
                onChange={(name) => {
                  setAuthor(name)
                  setAuthorError('')
                }}
              />
            )}
          </section>
        </div>
      )}

      {error && (
        <p
          className={`error-notice ${styles.importError}`}
          role="alert"
        >
          {error}
        </p>
      )}

      <div className={styles.footer}>
        <button
          className="button"
          onClick={onClose}
          disabled={busy}
        >
          취소
        </button>

        {file && (
          <button
            className="button primary"
            disabled={!selectedCount || busy}
            onClick={saveSelected}
          >
            {busy
              ? '처리 중…'
              : `선택 기록 ${selectedCount}건 등록`}
          </button>
        )}
      </div>
    </>
  )
}
