import { INSPECTION_AUTHOR_MAX_LENGTH } from '../domain/inspectionV2'
import styles from './InspectionModal.module.css'

interface Props {
  id?: string
  role: '확정자' | '수정자'
  name: string
  error: string
  disabled: boolean
  onChange: (name: string) => void
}

export function InspectionAuthorField({ id = 'inspection-author', role, name, error, disabled, onChange }: Props) {
  return (
    <label className={styles.authorField}>
      {role}
      <span className={styles.required}>필수</span>
      <input
        id={id}
        required
        maxLength={INSPECTION_AUTHOR_MAX_LENGTH}
        value={name}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        placeholder={`${role} 이름`}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && <span id={`${id}-error`} className={styles.error} role="alert">{error}</span>}
    </label>
  )
}
