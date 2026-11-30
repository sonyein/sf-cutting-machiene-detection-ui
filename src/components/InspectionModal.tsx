
import { useState } from 'react'

import type {
  DiagnosticPoint,
  PointId,
} from '../domain/types'

import type {
  InspectionDraftV2,
  InspectionRecordV2,
  InspectionErrors,
} from '../domain/inspectionV2'

import {
  inspectionAuthorError,
  inspectionResultPlaceholder,
  validateInspectionV2,
  normalizeDraft,
} from '../domain/inspectionV2'
import { createDemoInspectionDraft } from '../data/demoScenario'

import {
  demoInspectionRepository,
} from '../services/demoInspectionRepository'

import { InspectionFields } from './InspectionFields'
import { InspectionAuthorField } from './InspectionAuthorField'
import PdfImportPanel from './PdfImportPanel'
import { Dialog } from './Dialog'
import styles from './InspectionModal.module.css'

interface Props {
  points: DiagnosticPoint[]
  initialPoint: PointId
  initialMode: 'pdf' | 'direct'
  record?: InspectionRecordV2
  onClose: () => void
  onSaved: (record: InspectionRecordV2) => void
  onDeleted: () => void
}

export default function InspectionModal({
  points,
  initialPoint,
  initialMode,
  record,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const [tab, setTab] = useState<'pdf' | 'direct'>(
    record ? 'direct' : initialMode,
  )

  const [initialDraft] =
    useState<InspectionDraftV2>(
      () => record
        ? normalizeDraft(record)
        : createDemoInspectionDraft(initialPoint),
    )
  const [draft, setDraft] = useState(initialDraft)
  const [pdfDirty, setPdfDirty] = useState(false)

  const [errors, setErrors] =
    useState<InspectionErrors>({})

  const [saveError, setSaveError] = useState('')
  const [busy, setBusy] = useState(false)
  const [author, setAuthor] = useState('')
  const [authorError, setAuthorError] = useState('')
  const authorRole = record ? '수정자' : '확정자'

  const [confirmDelete, setConfirmDelete] =
    useState(false)

  function close() {
    if (busy) return

    const directDirty = JSON.stringify(normalizeDraft(draft)) !== JSON.stringify(initialDraft) || Boolean(author.trim())
    if ((directDirty || pdfDirty) && !window.confirm('작성 중인 내용을 저장하지 않고 닫을까요?')) return

    onClose()
  }

  function updateDraft(
    next: InspectionDraftV2,
    changed: (keyof InspectionDraftV2)[],
  ) {
    setDraft(next)

    setErrors((previous) => {
      const updated = { ...previous }

      for (const key of changed) {
        delete updated[key]
      }

      return updated
    })

    setSaveError('')
  }

  async function save() {
    if (busy || confirmDelete) return

    const validation =
      validateInspectionV2(draft)

    setErrors(validation)

    if (Object.keys(validation).length) {
      const first = Object.keys(validation)[0]

      document
        .getElementById(`inspection-${first}`)
        ?.focus()

      return
    }

    const nameError = inspectionAuthorError(author, authorRole)
    setAuthorError(nameError)
    if (nameError) {
      document.getElementById('inspection-author')?.focus()
      return
    }

    setBusy(true)

    try {
      const saved = record
        ? await demoInspectionRepository.update(
            record.id,
            draft,
            author,
          )
        : await demoInspectionRepository.save(
            draft,
            undefined,
            author,
          )

      onSaved(saved)
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : '기록을 저장하지 못했습니다.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!record || busy) return

    setBusy(true)

    try {
      await demoInspectionRepository.remove(
        record.id,
      )

      onDeleted()
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : '기록을 삭제하지 못했습니다.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={record ? '점검 기록 수정' : '점검 기록 등록'}
      wide={!record && tab === 'pdf'}
      onClose={close}
    >
      {!record && (
        <div
          className={styles.entryTabs}
          role="tablist"
          aria-label="점검 기록 입력 방식"
        >
          <button
            type="button"
            role="tab"
            id="inspection-pdf-tab"
            aria-controls="inspection-pdf-panel"
            aria-selected={tab === 'pdf'}
            disabled={busy}
            onClick={() => setTab('pdf')}
          >
            PDF 불러오기
          </button>

          <button
            type="button"
            role="tab"
            id="inspection-direct-tab"
            aria-controls="inspection-direct-panel"
            aria-selected={tab === 'direct'}
            disabled={busy}
            onClick={() => setTab('direct')}
          >
            직접 입력
          </button>
        </div>
      )}

      {!record && (
        <div id="inspection-pdf-panel" role="tabpanel" aria-labelledby="inspection-pdf-tab" hidden={tab !== 'pdf'}>
          <PdfImportPanel
            points={points}
            busy={busy}
            setBusy={setBusy}
            onClose={close}
            onSaved={onSaved}
            onDraftChange={setPdfDirty}
          />
        </div>
      )}
      <form
        id="inspection-direct-panel"
        role={record ? undefined : 'tabpanel'}
        aria-labelledby={record ? undefined : 'inspection-direct-tab'}
        hidden={tab !== 'direct'}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className={styles.body}>
          <fieldset
            className={styles.reviewFields}
            disabled={busy}
          >
            <InspectionFields
              points={points}
              draft={draft}
              errors={errors}
              resultPlaceholder={inspectionResultPlaceholder(record?.source)}
              onChange={updateDraft}
            />
          </fieldset>

          <InspectionAuthorField
            role={authorRole}
            name={author}
            error={authorError}
            disabled={busy}
            onChange={(name) => {
              setAuthor(name)
              setAuthorError('')
            }}
          />

          {confirmDelete && (
            <div className={styles.deleteConfirm}>
              <strong>
                이 기록을 삭제할까요?
              </strong>

              <p>
                삭제한 기록은 복구할 수 없습니다.
              </p>

              <div>
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    setConfirmDelete(false)
                  }
                >
                  삭제 취소
                </button>

                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  삭제 확인
                </button>
              </div>
            </div>
          )}

          {saveError && (
            <p className="error-notice" role="alert">
              {saveError}
            </p>
          )}
        </div>

        <div className={styles.footer}>
          {record && (
            <button
              type="button"
              className={`text-button ${styles.deleteButton}`}
              disabled={busy}
              onClick={() =>
                setConfirmDelete(true)
              }
            >
              기록 삭제
            </button>
          )}

          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={close}
          >
            취소
          </button>

          <button
            type="submit"
            className="button primary"
            disabled={busy || confirmDelete}
          >
            {busy
              ? '처리 중…'
              : record
                ? '변경사항 저장'
                : '기록 저장'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
