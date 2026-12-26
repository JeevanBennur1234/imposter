export function Choices<T extends string | number>({
  title,
  values,
  current,
  onChange,
  label = String,
  disabled,
}: {
  title: string
  values: readonly T[]
  current: T
  onChange: (v: T) => void
  label?: (v: T) => string
  disabled?: (v: T) => boolean
}) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="flex flex-wrap gap-2">
        {values.map((v) => (
          <button
            className="chip"
            key={v}
            aria-pressed={v === current}
            disabled={disabled?.(v)}
            onClick={() => onChange(v)}
          >
            {label(v)}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
