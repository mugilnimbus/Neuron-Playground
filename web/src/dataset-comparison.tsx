import { useMemo, useState } from 'react'
import type { Dataset, Sample } from './api.ts'
import { Plot } from './spatial.tsx'

type Column = {
  id: string
  name: string
  target: boolean
  index: number
}
export function DatasetComparison({
  data,
  features,
  targets,
  task,
  categories,
  theme,
}: {
  data: Dataset
  features: string[]
  targets: string[]
  task: string
  categories: NonNullable<Dataset['categories']>
  theme: string
}) {
  const [horizontal, setHorizontal] = useState('x:0')
  const [vertical, setVertical] = useState(
    features.length > 1 ? 'x:1' : 'y:0',
  )
  const columns: Column[] = [
    ...features.map((name, index) => ({
      id: 'x:' + index,
      name,
      index,
      target: false,
    })),
    ...targets.map((name, index) => ({
      id: 'y:' + index,
      name,
      index,
      target: true,
    })),
  ]
  const x =
    columns.find((column) => column.id === horizontal) ?? columns[0]
  const y =
    columns.find(
      (column) => column.id === vertical && column.id !== x.id,
    ) ?? columns.find((column) => column.id !== x.id)!
  const xKey = JSON.stringify(x),
    yKey = JSON.stringify(y)
  const plot = useMemo(() => {
    const axisX = JSON.parse(xKey) as Column,
      axisY = JSON.parse(yKey) as Column
    function coordinate(
      sample: Sample,
      column: Column,
    ): number | string | undefined {
      const value = (column.target ? sample.y : sample.x)[column.index]
      if (!Number.isFinite(value)) return undefined
      if (column.target && task === 'classification')
        return categories[value]
          ? categories[value].name + ' (' + value + ')'
          : undefined
      return value
    }
    const points = data.samples
      .map((sample) => ({
        sample,
        x: coordinate(sample, axisX),
        y: coordinate(sample, axisY),
      }))
      .filter((point) => point.x !== undefined && point.y !== undefined)
    type Point = (typeof points)[number]
    const trace = (rows: Point[], name: string, marker: object) => ({
      type: 'scatter',
      mode: 'markers',
      name,
      x: rows.map((point) => point.x),
      y: rows.map((point) => point.y),
      marker: { size: 7, opacity: 0.8, ...marker },
    })
    let traces: object[]
    if (task === 'classification') {
      traces = categories.map((entry, index) =>
        trace(
          points.filter((point) => point.sample.y[0] === index),
          entry.name,
          { color: entry.color },
        ),
      )
      const unknown = points.filter(
        (point) => !categories[point.sample.y[0]],
      )
      if (unknown.length)
        traces.push(trace(unknown, 'Unlabelled', { color: '#888888' }))
    } else if (!axisX.target && !axisY.target) {
      const labelled = points.filter((point) =>
        Number.isFinite(point.sample.y[0]),
      )
      traces = [
        trace(labelled, 'Target Y', {
          color: labelled.map((point) => point.sample.y[0]),
          colorscale: [
            [0, '#4685c2'],
            [1, '#c96fab'],
          ],
          showscale: true,
          colorbar: { title: { text: 'Target Y' }, len: 0.7 },
        }),
      ]
      const unknown = points.filter(
        (point) => !Number.isFinite(point.sample.y[0]),
      )
      if (unknown.length)
        traces.push(trace(unknown, 'Unlabelled', { color: '#888888' }))
    } else traces = [trace(points, 'Data points', { color: '#a78bfa' })]
    return { traces, count: points.length }
  }, [data, xKey, yKey, task, categories])
  return (
    <section
      className="dataset-comparison"
      aria-label="Dataset comparison"
    >
      <div className="form-row">
        {[
          {
            label: 'Compare horizontal axis',
            column: x,
            other: y,
            update: setHorizontal,
          },
          {
            label: 'Compare vertical axis',
            column: y,
            other: x,
            update: setVertical,
          },
        ].map(({ label, column, other, update }) => (
          <label key={label}>
            {label}
            <select
              aria-label={label}
              value={column.id}
              onChange={(event) => update(event.target.value)}
            >
              {columns.map((option) => (
                <option
                  key={option.id}
                  value={option.id}
                  disabled={option.id === other.id}
                >
                  {option.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="muted">
        {plot.count} of {data.samples.length} rows plotted ·{' '}
        {data.samples.length - plot.count} missing or invalid axis
        values
      </p>
      {plot.count ? (
        <Plot
          key={x.id + '/' + y.id}
          data={plot.traces}
          axes={[x.name, y.name]}
          label="Dataset comparison plot"
          theme={theme}
        />
      ) : (
        <p className="muted">
          Add values for both selected columns to see their
          relationship.
        </p>
      )}
      <p className="muted">
        {task === 'classification'
          ? 'Colors show target categories. Category axes use names and IDs, not a continuous numeric scale.'
          : x.target || y.target
            ? 'Each point shows the selected feature and target values.'
            : 'Point color shows Target Y. Unlabelled points use gray.'}{' '}
        Compare uses all matching rows, regardless of the current
        editing slice.
      </p>
    </section>
  )
}
