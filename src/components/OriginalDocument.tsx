
import { useEffect, useState } from 'react'

import {
  documentRepository,
} from '../services/documentRepository'

import type {
  StoredDocument,
} from '../services/documentRepository'

import styles from './OriginalDocument.module.css'

interface Props {
  documentId: string
}

export function OriginalDocument({
  documentId,
}: Props) {
  const [data, setData] =
    useState<StoredDocument | null>(null)

  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    let objectUrl = ''

    documentRepository.get(documentId)
      .then((document) => {
        if (cancelled) return

        if (!document) {
          setError('원본 PDF를 찾을 수 없습니다.')
          return
        }

        objectUrl = URL.createObjectURL(
          document.blob,
        )

        setData(document)
        setUrl(objectUrl)
      })
      .catch(() => {
        if (!cancelled) {
          setError('원본 PDF를 불러오지 못했습니다.')
        }
      })

    return () => {
      cancelled = true

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [documentId])

  return (
    <section className={styles.document}>
      <h3>원본 작업기록</h3>

      {error ? (
        <p className={styles.note}>{error}</p>
      ) : data ? (
        <>
          <div className={styles.file}>
            <span title={data.filename}>
              {data.filename}
            </span>

            <a
              className="button"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              원본 보기
            </a>
          </div>

          {data.originalText && (
            <details>
              <summary>전체 문서 추출 원문</summary>

              <p>{data.originalText}</p>
            </details>
          )}
        </>
      ) : (
        <p className={styles.note}>
          원본을 불러오는 중입니다.
        </p>
      )}
    </section>
  )
}
