import { useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'
import {
  cardIds,
  cardRows,
  moverIds,
  visibleCards,
  weights,
} from './panel-layout.ts'
import type {
  Auxiliary,
  CardId,
  DockLayout,
  Mover,
} from './panel-layout.ts'
export { defaultDock } from './panel-layout.ts'
export type { DockLayout } from './panel-layout.ts'
const titles: Record<CardId, string> = {
  network: 'Network',
  graphs: 'Graphs',
  inspector: 'Inspector',
  evaluate: 'Evaluate',
  training: 'Training',
}
export function PanelMenu({
  layout,
  set,
  local,
}: {
  layout: DockLayout
  set: (next: DockLayout) => void
  local: boolean
}) {
  const available = cardIds.filter(
    (id): id is Auxiliary =>
      id !== 'network' && (local || id !== 'training'),
  )
  return (
    <details className="menu panel-menu">
      <summary className="button">Panels</summary>
      <div className="submenu">
        {available.map((id) => (
          <label className="check" key={id}>
            <input
              type="checkbox"
              checked={!layout.hidden?.includes(id)}
              onChange={(event) =>
                set({
                  ...layout,
                  hidden: event.target.checked
                    ? (layout.hidden ?? []).filter(
                        (item) => item !== id,
                      )
                    : [...(layout.hidden ?? []), id],
                })
              }
            />
            {titles[id]}
          </label>
        ))}
        <button onClick={() => set({ ...layout, hidden: [] })}>
          Show all cards
        </button>
        <button onClick={() => set({ ...layout, hidden: available })}>
          Hide all cards
        </button>
      </div>
    </details>
  )
}
export function Workspace({
  layout,
  set,
  local,
  tools,
  panels,
}: {
  layout: DockLayout
  set: (next: DockLayout) => void
  local: boolean
  tools: ReactNode
  panels: Record<CardId, ReactNode>
}) {
  const container = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = container.current!
    const read = () =>
      setSize((old) =>
        old.width === element.clientWidth &&
        old.height === element.clientHeight
          ? old
          : {
              width: element.clientWidth,
              height: element.clientHeight,
            },
      )
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const ids = visibleCards(layout, local),
    rows = cardRows(ids),
    mobile = size.width > 0 && size.width < 736,
    gap = 12
  const heights = ids.map(
    (id) =>
      layout.mobileHeights?.[id] ?? (id === 'network' ? 420 : 360),
  )
  const stacked = mobile && ids.length > 1
  const totalHeight =
    heights.reduce((a, b) => a + b, 0) + gap * (ids.length - 1)
  const topFraction = layout.topFraction ?? 0.55
  const rowHeight =
    rows.length === 1 ? size.height : (size.height - gap) * topFraction
  const rects: Partial<
    Record<
      CardId,
      { left: number; top: number; width: number; height: number }
    >
  > = {}
  const dividers: {
    key: string
    row: number
    index: number
    left: number
    top: number
    width: number
    height: number
  }[] = []
  if (stacked) {
    let top = 0
    ids.forEach((id, index) => {
      rects[id] = {
        left: 0,
        top,
        width: size.width,
        height: heights[index],
      }
      top += heights[index] + gap
    })
  } else
    rows.forEach((row, r) => {
      const fractions = weights(layout, r, row.length),
        width = size.width - gap * (row.length - 1),
        height = r === 0 ? rowHeight : size.height - gap - rowHeight,
        top = r === 0 ? 0 : rowHeight + gap
      let left = 0
      row.forEach((id, index) => {
        const w = width * fractions[index]
        rects[id] = { left, top, width: w, height }
        left += w + gap
        if (index < row.length - 1)
          dividers.push({
            key: r + ':' + index,
            row: r,
            index,
            left: left - gap,
            top,
            width: gap,
            height,
          })
      })
    })
  const drag = useRef<{
    x: number
    y: number
    value: number
    values: number[]
    row: number
    index: number
    id?: CardId
  } | null>(null)
  function move(source: string, target: string) {
    if (
      !moverIds.includes(source as Mover) ||
      !moverIds.includes(target as Mover) ||
      source === target
    )
      return
    const order = [...(layout.movers ?? moverIds)],
      a = order.indexOf(source as Mover),
      b = order.indexOf(target as Mover)
    ;[order[a], order[b]] = [order[b], order[a]]
    set({ ...layout, movers: order })
  }
  function changeColumns(
    row: number,
    index: number,
    values: number[],
    delta: number,
  ) {
    const next = [...values],
      total = next[index] + next[index + 1],
      first = Math.max(
        0.15,
        Math.min(total - 0.15, next[index] + delta),
      )
    next[index] = first
    next[index + 1] = total - first
    const columns = [...(layout.columns ?? [[], []])]
    columns[row] = next
    set({ ...layout, columns })
  }
  function begin(
    event: PointerEvent<HTMLDivElement>,
    row: number,
    index = -1,
    id?: CardId,
  ) {
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      value: id
        ? (layout.mobileHeights?.[id] ?? (id === 'network' ? 420 : 360))
        : topFraction,
      values: row >= 0 ? weights(layout, row, rows[row].length) : [],
      row,
      index,
      id,
    }
  }
  function pointer(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start) return
    if (start.id)
      set({
        ...layout,
        mobileHeights: {
          ...layout.mobileHeights,
          [start.id]: Math.max(
            220,
            Math.min(1200, start.value + event.clientY - start.y),
          ),
        },
      })
    else if (start.index < 0)
      set({
        ...layout,
        topFraction: Math.max(
          0.2,
          Math.min(
            0.8,
            start.value +
              (event.clientY - start.y) /
                Math.max(1, size.height - gap),
          ),
        ),
      })
    else
      changeColumns(
        start.row,
        start.index,
        start.values,
        (event.clientX - start.x) /
          Math.max(1, size.width - gap * (rows[start.row].length - 1)),
      )
  }
  const pointerProps = {
    onPointerMove: pointer,
    onPointerUp: () => {
      drag.current = null
    },
    onLostPointerCapture: () => {
      drag.current = null
    },
  }
  return (
    <main
      className="workspace redesigned adaptive-workspace"
      data-visible-cards={ids.length}
    >
      {tools}
      <div
        className="adaptive-panels"
        ref={container}
        style={
          stacked ? { height: totalHeight, flex: 'none' } : undefined
        }
      >
        {cardIds.map((id) => {
          const rect = rects[id],
            movable = moverIds.includes(id as Mover),
            order = (layout.movers ?? moverIds).filter((item) =>
              ids.includes(item),
            ),
            index = order.indexOf(id as Mover)
          return (
            <div
              key={id}
              className={
                'card-shell ' +
                (id === 'network' ? 'network-shell' : 'panel')
              }
              data-card={id}
              hidden={!rect}
              style={
                rect
                  ? {
                      left: rect.left,
                      top: rect.top,
                      width: rect.width,
                      height: rect.height,
                    }
                  : undefined
              }
              onDragOver={(event) => {
                if (
                  movable &&
                  event.dataTransfer.types.includes(
                    'application/x-neuron-panel',
                  )
                )
                  event.preventDefault()
              }}
              onDrop={(event) => {
                const source = event.dataTransfer.getData(
                  'application/x-neuron-panel',
                )
                if (source) {
                  event.preventDefault()
                  event.stopPropagation()
                  move(source, id)
                }
              }}
            >
              {id !== 'network' && (
                <div
                  className="dock-heading"
                  draggable={movable}
                  onDragStart={(event) => {
                    if (movable) {
                      event.dataTransfer.setData(
                        'application/x-neuron-panel',
                        id,
                      )
                      event.dataTransfer.effectAllowed = 'move'
                    }
                  }}
                >
                  <strong>{titles[id]}</strong>
                  <span className="dock-grip" aria-hidden="true">
                    {movable ? '⠿' : 'Pinned'}
                  </span>
                  {movable && (
                    <>
                      <button
                        aria-label={'Move ' + titles[id] + ' earlier'}
                        disabled={index === 0}
                        onClick={() => move(id, order[index - 1])}
                      >
                        ←
                      </button>
                      <button
                        aria-label={'Move ' + titles[id] + ' later'}
                        disabled={index === order.length - 1}
                        onClick={() => move(id, order[index + 1])}
                      >
                        →
                      </button>
                    </>
                  )}
                  <button
                    aria-label={'Hide ' + titles[id]}
                    onClick={() =>
                      set({
                        ...layout,
                        hidden: [
                          ...(layout.hidden ?? []),
                          id as Auxiliary,
                        ],
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              )}
              {panels[id]}
            </div>
          )
        })}
        {!stacked &&
          dividers.map((divider) => (
            <div
              key={divider.key}
              className="card-divider"
              role="separator"
              tabIndex={0}
              aria-label={
                'Resize ' +
                (divider.row === 0 ? 'top' : 'bottom') +
                ' cards ' +
                (divider.index + 1)
              }
              aria-orientation="vertical"
              aria-valuenow={Math.round(
                weights(layout, divider.row, rows[divider.row].length)[
                  divider.index
                ] * 100,
              )}
              style={{
                left: divider.left,
                top: divider.top,
                width: divider.width,
                height: divider.height,
              }}
              onPointerDown={(event) =>
                begin(event, divider.row, divider.index)
              }
              {...pointerProps}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight'].includes(event.key))
                  return
                event.preventDefault()
                changeColumns(
                  divider.row,
                  divider.index,
                  weights(
                    layout,
                    divider.row,
                    rows[divider.row].length,
                  ),
                  event.key === 'ArrowRight' ? 0.025 : -0.025,
                )
              }}
            />
          ))}
        {!stacked && rows.length === 2 && (
          <div
            className="card-divider row-divider"
            role="separator"
            tabIndex={0}
            aria-label="Resize workspace rows"
            aria-valuenow={Math.round(topFraction * 100)}
            aria-valuemin={20}
            aria-valuemax={80}
            aria-orientation="horizontal"
            style={{
              left: 0,
              top: rowHeight,
              width: size.width,
              height: gap,
            }}
            onPointerDown={(event) => begin(event, -1)}
            {...pointerProps}
            onKeyDown={(event) => {
              if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
              event.preventDefault()
              set({
                ...layout,
                topFraction: Math.max(
                  0.2,
                  Math.min(
                    0.8,
                    topFraction +
                      (event.key === 'ArrowDown' ? 0.025 : -0.025),
                  ),
                ),
              })
            }}
          />
        )}
        {stacked &&
          ids.map((id) => (
            <div
              key={'resize:' + id}
              className="card-divider row-divider"
              role="separator"
              tabIndex={0}
              aria-label={'Resize ' + titles[id] + ' height'}
              aria-valuenow={rects[id]!.height}
              aria-valuemin={220}
              aria-valuemax={1200}
              aria-orientation="horizontal"
              style={{
                left: 0,
                top: rects[id]!.top + rects[id]!.height - 6,
                width: size.width,
                height: 6,
              }}
              onPointerDown={(event) => begin(event, -1, -1, id)}
              {...pointerProps}
              onKeyDown={(event) => {
                if (!['ArrowUp', 'ArrowDown'].includes(event.key))
                  return
                event.preventDefault()
                set({
                  ...layout,
                  mobileHeights: {
                    ...layout.mobileHeights,
                    [id]: Math.max(
                      220,
                      Math.min(
                        1200,
                        rects[id]!.height +
                          (event.key === 'ArrowDown' ? 20 : -20),
                      ),
                    ),
                  },
                })
              }}
            />
          ))}
      </div>
    </main>
  )
}
