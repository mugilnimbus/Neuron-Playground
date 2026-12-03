import { useLayoutEffect, useRef, useState } from 'react'

export function useWorkspaceHistory<T extends object>(
  value: T,
  apply: (from: T, to: T) => void,
  allowed: (from: T, to: T) => boolean,
) {
  const [, refresh] = useState(0)
  const current = useRef(value)
  current.current = value
  const pending = useRef<T | undefined>(undefined)
  const fields = useRef(new Set<keyof T>())
  const [past, setPast] = useState<{ before: T; after: T }[]>([])
  const [future, setFuture] = useState<{ before: T; after: T }[]>([])
  useLayoutEffect(() => {
    const before = pending.current
    pending.current = undefined
    const tracked = [...fields.current]
    fields.current.clear()
    if (
      !before ||
      !tracked.some((key) => !Object.is(before[key], value[key]))
    )
      return
    const after = { ...before }
    for (const key of tracked) after[key] = value[key]
    setPast((items) => [...items.slice(-39), { before, after }])
    setFuture([])
  })
  const canUndo =
    !!past.length && allowed(past.at(-1)!.after, past.at(-1)!.before)
  const canRedo =
    !!future.length && allowed(future[0].before, future[0].after)
  return {
    record: (
      override: Partial<T> = {},
      keys: (keyof T)[] = Object.keys(value) as (keyof T)[],
    ) => {
      pending.current ??= { ...current.current, ...override }
      keys.forEach((key) => fields.current.add(key))
      refresh((n) => n + 1)
    },
    clear: () => {
      pending.current = undefined
      fields.current.clear()
      setPast([])
      setFuture([])
    },
    canUndo,
    canRedo,
    undo: () => {
      if (!canUndo) return
      const edit = past.at(-1)!
      apply(edit.after, edit.before)
      setPast(past.slice(0, -1))
      setFuture([edit, ...future])
    },
    redo: () => {
      if (!canRedo) return
      const edit = future[0]
      apply(edit.before, edit.after)
      setPast([...past, edit])
      setFuture(future.slice(1))
    },
  }
}
