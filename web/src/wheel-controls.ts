import { useEffect } from 'react'

export function adaptiveStep(value: number) {
  const exponent = Math.floor(Math.log10(Math.abs(value) || 1)) - 1
  return Math.max(Number.MIN_VALUE, Number((10 ** exponent).toPrecision(12)))
}

export function wheelValue(value: number, step: string, direction: number, fine: number, min: number, max: number) {
  let increment = step === 'any' ? adaptiveStep(value) : Number(step || 1)
  if (!Number.isFinite(increment) || increment <= 0) increment = 1
  increment = Number.isInteger(increment) && increment >= 1
    ? Math.max(1, Math.round(increment * fine))
    : Math.max(Number.MIN_VALUE, increment * fine)
  const next = Math.max(min, Math.min(max, Number((value + direction * increment).toPrecision(15))))
  return Number.isFinite(next) ? next : value
}

export function useWheelControls() {
  useEffect(() => {
    const gestures = new WeakMap<Element, { delta: number; time: number }>()
    function wheel(event: WheelEvent) {
      const rawDelta = event.deltaY || (event.shiftKey ? event.deltaX : 0)
      if (event.ctrlKey || event.metaKey || !rawDelta || !(event.target instanceof Element)) return
      const control = event.target.closest<HTMLInputElement | HTMLSelectElement>('input[type="number"], input[type="range"], select')
      if (!control || control.matches(':disabled') || (control instanceof HTMLInputElement && control.readOnly)) return
      if (control instanceof HTMLSelectElement && (control.multiple || (CSS.supports('selector(:open)') && control.matches(':open')))) return
      event.preventDefault()
      event.stopPropagation()
      const delta = rawDelta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1)
      const previous = gestures.get(control)
      const sum = previous && event.timeStamp - previous.time < 180 && Math.sign(previous.delta) === Math.sign(delta)
        ? previous.delta + delta : delta
      gestures.set(control, { delta: Math.abs(sum) >= 24 ? 0 : sum, time: event.timeStamp })
      if (Math.abs(sum) < 24) return
      const direction = delta < 0 ? 1 : -1
      if (control instanceof HTMLSelectElement) {
        const options = [...control.options].filter(option => !option.disabled && !option.hidden && !(option.parentElement instanceof HTMLOptGroupElement && option.parentElement.disabled))
        const current = options.indexOf(control.selectedOptions[0])
        const next = options[Math.max(0, Math.min(options.length - 1, current - direction))]
        if (next && next.index !== control.selectedIndex) {
          control.selectedIndex = next.index
          control.dispatchEvent(new Event('change', { bubbles: true }))
        }
      } else {
        const value = control.valueAsNumber
        if (!Number.isFinite(value)) return
        const next = wheelValue(value, control.step, direction, event.altKey ? 0.01 : event.shiftKey ? 0.1 : 1,
          control.min ? Number(control.min) : control.type === 'range' ? 0 : -Infinity,
          control.max ? Number(control.max) : control.type === 'range' ? 100 : Infinity)
        if (next !== value) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(control, String(next))
          control.dispatchEvent(new Event('input', { bubbles: true }))
          control.dispatchEvent(new Event('change', { bubbles: true }))
        }
      }
    }
    document.addEventListener('wheel', wheel, { passive: false, capture: true })
    return () => document.removeEventListener('wheel', wheel, true)
  }, [])
}
