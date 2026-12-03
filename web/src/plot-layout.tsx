import type { DragEvent } from 'react'
export function orderedPlots(ids: string[], saved: string[] = []) {
  return [
    ...saved.filter((id) => ids.includes(id)),
    ...ids.filter((id) => !saved.includes(id)),
  ]
}
function moved(ids: string[], source: string, target: string) {
  if (
    !ids.includes(source) ||
    !ids.includes(target) ||
    source === target
  )
    return ids
  const result = ids.filter((id) => id !== source)
  result.splice(ids.indexOf(target), 0, source)
  return result
}
export function plotDrop(
  id: string,
  ids: string[],
  update: (ids: string[]) => void,
) {
  return {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (
        event.dataTransfer.types.includes('application/x-neuron-plot')
      )
        event.preventDefault()
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const source = event.dataTransfer.getData(
        'application/x-neuron-plot',
      )
      if (source) {
        event.preventDefault()
        event.stopPropagation()
        update(moved(ids, source, id))
      }
    },
  }
}
export function MicroPlotControls({
  id,
  name,
  ids,
  update,
}: {
  id: string
  name: string
  ids: string[]
  update: (ids: string[]) => void
}) {
  const index = ids.indexOf(id)
  return (
    <div
      className="micro-plot-controls"
      draggable
      title={'Drag ' + name + ' micro graph'}
      onDragStart={(event) => {
        event.dataTransfer.setData('application/x-neuron-plot', id)
        event.dataTransfer.effectAllowed = 'move'
      }}
    >
      <span aria-hidden="true">⠿ Drag</span>
      <button
        aria-label={'Move ' + name + ' micro graph earlier'}
        disabled={index <= 0}
        onClick={() => update(moved(ids, id, ids[index - 1]))}
      >
        ←
      </button>
      <button
        aria-label={'Move ' + name + ' micro graph later'}
        disabled={index >= ids.length - 1}
        onClick={() => update(moved(ids, id, ids[index + 1]))}
      >
        →
      </button>
    </div>
  )
}
