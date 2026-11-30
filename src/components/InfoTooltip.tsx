import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import styles from './InfoTooltip.module.css'

export function InfoTooltip({ label, children }: { label: string; children: string }) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const tooltip = useRef<HTMLSpanElement>(null)
  const [mode, setMode] = useState<'hover' | 'focus' | 'pinned' | null>(null)
  const open = mode !== null

  useLayoutEffect(() => {
    const button = trigger.current
    const popup = tooltip.current
    if (!open || !button || !popup) return

    const reposition = () => {
      const bounds = button.getBoundingClientRect()
      const { width, height } = popup.getBoundingClientRect()
      const viewport = document.documentElement
      const inset = 8
      const left = bounds.left + (bounds.width - width) / 2
      const maxTop = viewport.clientHeight - height - inset
      const top = bounds.bottom <= maxTop ? bounds.bottom : bounds.top - height

      popup.style.left = `${Math.max(inset, Math.min(left, viewport.clientWidth - width - inset))}px`
      popup.style.top = `${Math.max(inset, Math.min(top, maxTop))}px`
    }

    const closeFromOutside = ({ target }: PointerEvent) => {
      if (target instanceof Node && !button.contains(target) && !popup.contains(target)) setMode(null)
    }
    const closeOnEscape = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') setMode(null)
    }

    reposition()
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    document.addEventListener('pointerdown', closeFromOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
      document.removeEventListener('pointerdown', closeFromOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <span
      className={styles.anchor}
      onMouseEnter={() => setMode((current) => current ?? 'hover')}
      onMouseLeave={() => setMode((current) => current === 'hover' ? null : current)}
    >
      <button
        ref={trigger}
        type="button"
        className={styles.button}
        aria-label={label}
        aria-controls={open ? id : undefined}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onFocus={() => setMode((current) => current === 'pinned' ? current : 'focus')}
        onBlur={() => setMode((current) => current === 'focus' ? null : current)}
        onClick={() => setMode((current) => current === 'pinned' ? null : 'pinned')}
      >
        <Icon name="info" size={16} />
      </button>
      {open && createPortal(
        <span ref={tooltip} className={styles.tooltip} id={id} role="tooltip">{children}</span>,
        document.body,
      )}
    </span>
  )
}
