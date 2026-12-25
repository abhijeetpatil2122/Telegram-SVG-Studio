import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { sheetDragCanStart } from './sheetDrag'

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
        onTouchStart={e => {
          const target = e.target as Element
          const interactive = Boolean(target.closest?.(
            'button, input, textarea, select, a, label, [role="slider"], [role="button"], [data-no-drag], .picker-square, .picker-hue'))
          const fromHead = Boolean(target.closest?.('.sheet-grabber, .sheet-head'))
          dragStart.current = sheetDragCanStart({
            fromHead, interactive, scrollTop: sheetRef.current?.scrollTop ?? 0,
          }) ? e.touches[0].clientY : null
        }}
        onTouchMove={e => {
          if (dragStart.current === null || !sheetRef.current) return
          const dy = Math.max(0, e.touches[0].clientY - dragStart.current)
          sheetRef.current.style.transition = 'none'
          sheetRef.current.style.transform = `translateY(${dy}px)`
        }}
        onTouchEnd={e => {
          const dy = dragStart.current !== null ? e.changedTouches[0].clientY - dragStart.current : 0
          dragStart.current = null
          if (sheetRef.current) {
            sheetRef.current.style.transition = 'transform .45s cubic-bezier(.32, 1.12, .45, 1)'
            sheetRef.current.style.transform = ''
          }
          if (dy > 90) onClose()
        }}
        onTouchCancel={() => {
          dragStart.current = null
          if (sheetRef.current) sheetRef.current.style.transform = ''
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
