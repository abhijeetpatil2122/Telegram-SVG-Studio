import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/** Bottom sheet, portal-rendered to <body>.
 *
 * Why the portal: a sheet rendered inside a card whose entrance
 * animation leaves a transform becomes position:fixed relative to that
 * scrolled card instead of the viewport — it opens below the dock,
 * pre-scrolled by however far the page had scrolled (v5.5 bug).
 * Overlay sits above dock + action bar, sheet scroll resets on open,
 * body scroll locks, drag-down / backdrop / close dismiss. */
export function Sheet({ label, title, onClose, children, headExtra, className }: {
  label: string
  className?: string
  title: string
  onClose: () => void
  children: ReactNode
  headExtra?: ReactNode
}) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const dragStart = useRef<number | null>(null)
  useEffect(() => {
    sheetRef.current?.scrollTo(0, 0)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  return createPortal(
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label={label} onClick={onClose}>
      <div ref={sheetRef} className={`sheet${className ? ` ${className}` : ''}`} onClick={e => e.stopPropagation()}
        onTouchStart={e => { dragStart.current = e.touches[0].clientY }}
        onTouchEnd={e => {
          if (dragStart.current !== null && e.changedTouches[0].clientY - dragStart.current > 80) onClose()
          dragStart.current = null
        }}>
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="sheet-head">
          <strong>{title}</strong>
          {headExtra}
          <button type="button" className="icon-btn" aria-label={`Close ${label.toLowerCase()}`} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
