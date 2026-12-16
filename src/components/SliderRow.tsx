import type { CSSProperties, ReactNode } from 'react'

/** Thin Telegram-style slider with a filled track and live value. */
export function SliderRow({
  icon, tint, label, value, display, min, max, disabled, onChange,
}: {
  icon: ReactNode
  tint: string
  label: string
  value: number
  display: string
  min: number
  max: number
  disabled?: boolean
  onChange: (value: number) => void
}) {
  const fill = ((value - min) / (max - min)) * 100
  return (
    <div className={`list-row slider-row${disabled ? ' is-disabled' : ''}`}>
      <span className={`row-icon tint-${tint}`}>{icon}</span>
      <div className="row-main">
        <div className="row-head">
          <strong>{label}</strong>
          <span className="row-value">{display}</span>
        </div>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={1}
          value={value}
          disabled={disabled}
          style={{ '--fill': `${fill}%` } as CSSProperties}
          onChange={event => onChange(Number(event.target.value))}
        />
      </div>
    </div>
  )
}

