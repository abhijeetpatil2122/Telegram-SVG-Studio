/** Segmented control with a sliding indicator, like Telegram's own pickers. */
export function Segmented<T extends string>({
  options, value, onChange, columns,
}: {
  options: Array<{ value: T; label: string; hint?: string }>
  value: T
  onChange: (value: T) => void
  columns: number
}) {
  const index = Math.max(0, options.findIndex(option => option.value === value))
  const rows = Math.ceil(options.length / columns)
  const column = index % columns
  const row = Math.floor(index / columns)
  return (
    <div
      className={`segmented${rows > 1 ? ' is-multiline' : ''}`}
      role="radiogroup"
      style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
    >
      <span
        className="segmented-indicator"
        style={{
          width: `calc((100% - 10px) / ${columns})`,
          height: `calc((100% - 10px) / ${rows})`,
          transform: `translate(${column * 100}%, ${row * 100}%)`,
        }}
      />
      {options.map(option => (
        <button
          key={option.value}
          role="radio"
          aria-checked={value === option.value}
          className={value === option.value ? 'is-active' : ''}
          onClick={() => onChange(option.value)}
        >
          <strong>{option.label}</strong>
          {option.hint && <small>{option.hint}</small>}
        </button>
      ))}
    </div>
  )
}
