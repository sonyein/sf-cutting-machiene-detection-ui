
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
  createInspectionDraft,
  validateInspectionV2,
  normalizeDraft,
} from '../domain/inspectionV2'

import {
  demoInspectionRepository,
} from '../services/demoInspectionRepository'

import { InspectionFields } from './InspectionFields'
import PdfImportPanel from './PdfImportPanel'
import { Dialog } from './Dialog'
import styles from './InspectionModal.module.css'

interface Props {
  points: DiagnosticPoint[]
  initialPoint: PointId
  record?: InspectionRecordV2
  onClose: () => void
  onSaved: (record: InspectionRecordV2) => void
  onDeleted: () => void
}

export default function InspectionModal({
  points,
  initialPoint,
  record,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const [tab, setTab] = useState<'pdf' | 'direct'>(
    record ? 'direct' : 'pdf',
  )

  const [draft, setDraft] =
    useState<InspectionDraftV2>(
      () => record
        ? normalizeDraft(record)
        : createInspectionDraft(initialPoint),
    )

  const [errors, setErrors] =
    useState<InspectionErrors>({})

  const [saveError, setSaveError] = useState('')
  const [busy, setBusy] = useState(false)

  const [confirmDelete, setConfirmDelete] =
    useState(false)

  function close() {
    if (!busy) onClose()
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

    setBusy(true)

    try {
      const saved = record
        ? await demoInspectionRepository.update(
            record.id,
            draft,
          )
        : await demoInspectionRepository.save(
            draft,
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
            aria-selected={tab === 'pdf'}
            disabled={busy}
            onClick={() => setTab('pdf')}
          >
            PDF 자동 입력
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'direct'}
            disabled={busy}
            onClick={() => setTab('direct')}
          >
            직접 입력
          </button>
        </div>
      )}

      {!record && tab === 'pdf' ? (
        <PdfImportPanel
          points={points}
          busy={busy}
          setBusy={setBusy}
          onClose={close}
          onSaved={onSaved}
        />
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className={styles.body}>
            <p className={styles.note}>
              비가동 일시와 진단 지점을 기준으로
              가상 HI 시계열을 자동 조회합니다.
            </p>

            <fieldset
              className={styles.reviewFields}
              disabled={busy}
            >
              <InspectionFields
                points={points}
                draft={draft}
                errors={errors}
                onChange={updateDraft}
              />
            </fieldset>

            <p className={styles.note}>
              해당 시점의 HI 데이터가 없으면
              미수집으로 표시합니다.
            </p>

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
      )}
    </Dialog>
  )
}
