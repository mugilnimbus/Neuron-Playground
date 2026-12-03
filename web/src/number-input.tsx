import { useEffect, useRef, useState } from 'react'
import type { InputHTMLAttributes } from 'react'

// Keep unfinished text such as a minus sign out of the numerical model.
export function NumberInput({
  value,
  onChange,
  onFocus,
  onBlur,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  const text = () =>
    typeof value === 'number' && !Number.isFinite(value)
      ? ''
      : String(value ?? '')
  const [draft, setDraft] = useState(text)
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setDraft(text())
  }, [value])
  return (
    <input
      {...props}
      type="number"
      value={draft}
      onFocus={(event) => {
        focused.current = true
        onFocus?.(event)
      }}
      onChange={(event) => {
        setDraft(event.currentTarget.value)
        if (Number.isFinite(event.currentTarget.valueAsNumber))
          onChange?.(event)
      }}
      onBlur={(event) => {
        focused.current = false
        setDraft(text())
        onBlur?.(event)
      }}
    />
  )
}
