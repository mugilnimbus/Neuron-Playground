import { heatChannels, heatColor, usePlotColors } from './plot-theme.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BatchTrace, Dataset, Split } from './api.ts'
import { evaluateGraph } from './api.ts'
import { compile, names } from './graph.ts'
import type { Graph } from './graph.ts'
import { format } from './charts.tsx'
import {
  MicroPlotControls,
  orderedPlots,
  plotDrop,
} from './plot-layout.tsx'
import { NumberInput } from './number-input.tsx'

type Bounds = { min: number; max: number }
type Field = 'a' | 'z'
const resolution = 65
const sampleLimit = 2000

const emptySamples: Dataset['samples'] = []
type Raster = { canvas: HTMLCanvasElement; scale: number }

// Share one grid-sized image between a node, its micro plot, and its detail plot.
function renderSignal(rows: number[][], channel: number, colors: string[], regions: boolean, threshold: number): Raster {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = resolution
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(resolution, resolution)
  const [low, high] = heatChannels(colors)
  let scale = 0.01
  for (const row of rows) {
    const value = row[channel] ?? row[0]
    if (Number.isFinite(value)) scale = Math.max(scale, Math.abs(value))
  }
  for (let i = 0; i < rows.length; i++) {
    const value = rows[i][channel] ?? rows[i][0]
    if (!Number.isFinite(value)) continue
    const t = regions ? Number(value > threshold) : (Math.tanh(value / scale) + 1) / 2
    const pixel = i * 4
    for (let c = 0; c < 3; c++)
      image.data[pixel + c] = Math.round(low[c] + (high[c] - low[c]) * t)
    image.data[pixel + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  return { canvas, scale }
}

function NodeMap({
  label,
  samples,
  categories,
  raster,
  bounds,
  probe,
  pick,
  compact = false,
  theme,
  axisLabels,
}: {
  axisLabels: string[]
  label: string
  samples: Dataset['samples']
  categories?: Dataset['categories']
  raster?: Raster
  bounds: Bounds[]
  theme: string
  probe: number[]
  pick: (point: number[]) => void
  compact?: boolean
}) {
  const colors = usePlotColors()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, setHover] = useState<string>('')
  const size = compact ? 220 : 520
  const inset = compact ? 28 : 46
  const width = size - 2 * inset
  const px = (value: number, axis: number) =>
    inset +
    (width * (value - bounds[axis].min)) /
      (bounds[axis].max - bounds[axis].min)
  const xy = (
    event:
      | React.PointerEvent<HTMLCanvasElement>
      | React.MouseEvent<HTMLCanvasElement>,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) * size) / rect.width
    const y = ((event.clientY - rect.top) * size) / rect.height
    return [
      bounds[0].min +
        ((x - inset) / width) * (bounds[0].max - bounds[0].min),
      bounds[1].max -
        ((y - inset) / width) * (bounds[1].max - bounds[1].min),
    ]
  }
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const context = element.getContext('2d')
    if (!context) return
    const style = getComputedStyle(element)
    context.clearRect(0, 0, size, size)
    context.fillStyle = style.getPropertyValue('--ui-subtle')
    context.fillRect(inset, inset, width, width)
    if (raster) {
      context.imageSmoothingEnabled = false
      context.drawImage(raster.canvas, inset, inset, width, width)
    }
    context.save()
    context.beginPath()
    context.rect(inset, inset, width, width)
    context.clip()
    for (const sample of compact ? [] : samples) {
      context.fillStyle =
        categories?.[sample.y[0]]?.color ??
        (sample.y.length === 1
          ? heatColor(colors, (Math.tanh(sample.y[0]) + 1) / 2)
          : style.getPropertyValue('--ui-text'))
      context.beginPath()
      context.arc(
        px(sample.x[0], 0),
        size - px(sample.x[1], 1),
        compact ? 1.6 : 3.5,
        0,
        Math.PI * 2,
      )
      context.fill()
      if (!compact) {
        context.strokeStyle = style.getPropertyValue('--ui-bg')
        context.lineWidth = 0.7
        context.stroke()
      }
    }
    if (probe.length === 2) {
      const x = px(probe[0], 0),
        y = size - px(probe[1], 1)
      context.strokeStyle = style.getPropertyValue('--ui-text')
      context.lineWidth = 1.5
      context.beginPath()
      context.moveTo(x - 7, y)
      context.lineTo(x + 7, y)
      context.moveTo(x, y - 7)
      context.lineTo(x, y + 7)
      context.stroke()
    }
    context.restore()
    context.font = (compact ? '11px' : '13px') + ' system-ui'
    context.fillStyle = style.getPropertyValue('--ui-muted')
    context.strokeStyle = style.getPropertyValue('--ui-control')
    context.lineWidth = 1
    context.strokeRect(inset, inset, width, width)
    context.textAlign = 'center'
    context.fillText(axisLabels[0], size / 2, size - 4)
    context.textAlign = 'left'
    context.fillText(format(bounds[0].min), inset, size - inset + 15)
    context.textAlign = 'right'
    context.fillText(
      format(bounds[0].max),
      size - inset,
      size - inset + 15,
    )
    context.textAlign = 'center'
    context.save()
    context.translate(12, size / 2)
    context.rotate(-Math.PI / 2)
    context.fillText(axisLabels[1], 0, 0)
    context.restore()
    if (!compact) {
      context.textAlign = 'right'
      context.fillText(format(bounds[1].max), inset - 6, inset + 5)
      context.fillText(format(bounds[1].min), inset - 6, size - inset)
    }
    // Drawing uses the same input coordinates for every map.
  }, [
    samples,
    axisLabels,
    categories,
    raster,
    bounds,
    probe,
    compact,
    size,
    inset,
    width,
    theme,
    colors,
  ])

  return (
    <div className="node-map">
      <canvas
        ref={canvas}
        width={size}
        height={size}
        role="img"
        aria-label={label}
        onPointerMove={(event) => {
          if (compact) return
          const point = xy(event)
          setHover(point.map(format).join(', '))
        }}
        onPointerLeave={() => setHover('')}
        onClick={(event) => {
          const point = xy(event)
          if (
            point.some(
              (value, i) =>
                value < bounds[i].min || value > bounds[i].max,
            )
          )
            return
          const nearest = samples.reduce<
            Dataset['samples'][number] | undefined
          >((best, sample) => {
            const distance = (row: number[]) =>
              row.reduce(
                (sum, value, i) =>
                  sum +
                  ((value - point[i]) /
                    (bounds[i].max - bounds[i].min)) **
                    2,
                0,
              )
            return !best || distance(sample.x) < distance(best.x)
              ? sample
              : best
          }, undefined)
          pick(nearest?.x ?? point)
        }}
      />
      {!compact && (
        <p className="map-readout">
          {hover
            ? 'Input (' + hover + ')'
            : 'Click a point to inspect its values through the network.'}
        </p>
      )}
    </div>
  )
}

export function Signals2D({
  graph,
  dataset,
  selected,
  select,
  probe,
  pick,
  split,
  theme,
  onMaps,
  plotOrder,
  onPlotOrder,
  detailPosition,
}: {
  plotOrder: string[]
  onPlotOrder: (ids: string[]) => void
  detailPosition: 'top' | 'bottom'
  graph: Graph
  dataset: Dataset
  selected: string
  select: (id: string) => void
  probe: number[]
  pick: (point: number[]) => void
  split?: Split
  theme: string
  onMaps: (maps: Record<string, string>) => void
}) {
  const colors = usePlotColors()
  const dims = graph.nodes
    .filter((n) => n.kind === 'input')
    .reduce((sum, n) => sum + n.size, 0)
  const sliced = dims > 2
  const [axes, setAxes] = useState([0, 1])
  const [fixed, setFixed] = useState<number[]>([])
  const axisX = axes[0] < dims ? axes[0] : 0
  const axisY =
    axes[1] < dims && axes[1] !== axisX ? axes[1] : axisX === 0 ? 1 : 0
  const featureName = (i: number) =>
    dataset.featureNames?.[i] ?? 'Feature ' + (i + 1)
  const xLabel = featureName(axisX), yLabel = featureName(axisY)
  const axisLabels = useMemo(() => [xLabel, yLabel], [xLabel, yLabel])
  const [field, setField] = useState<Field>('a')
  const defaultDisplay = dataset.task === 'classification' ? 'regions' : 'continuous'
  const [display, setDisplay] = useState(defaultDisplay)
  useEffect(() => setDisplay(defaultDisplay), [defaultDisplay])
  const regions = display === 'regions'
  const [component, setComponent] = useState(0)
  const [result, setResult] = useState<{
    trace: BatchTrace
    model: Graph
    normalization?: string
    samples: Dataset['samples']
    grid: number[][]
  }>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  // The workspace already strips node positions before passing this model.
  const model = graph
  const layout = useMemo(() => {
    try {
      return { compiled: compile(model), error: '' }
    } catch (e) {
      return { compiled: undefined, error: (e as Error).message }
    }
  }, [model])
  const sampleError = useMemo(() => dataset.samples.some(
    (row) => row.x.length !== dims || row.x.some((v) => !Number.isFinite(v)),
  ), [dataset.samples, dims])
  const samples = useMemo(
    () => dataset.samples.slice(0, sampleLimit),
    [dataset.samples],
  )
  const bounds = useMemo(
    () =>
      [axisX, axisY].map((axis) => {
        const values = samples
          .map((row) => row.x[axis])
          .filter(Number.isFinite)
        const min = values.length ? Math.min(...values) : -3
        const max = values.length ? Math.max(...values) : 3
        const padding = Math.max((max - min) * 0.08, 0.1)
        return { min: min - padding, max: max + padding }
      }),
    [samples, axisX, axisY],
  )
  const grid = useMemo(
    () =>
      Array.from({ length: resolution * resolution }, (_, index) =>
        Array.from({ length: dims }, (_, axis) =>
          axis === axisX
            ? bounds[0].min +
              (((index % resolution) + 0.5) / resolution) *
                (bounds[0].max - bounds[0].min)
            : axis === axisY
              ? bounds[1].max -
                ((Math.floor(index / resolution) + 0.5) / resolution) *
                  (bounds[1].max - bounds[1].min)
              : (fixed[axis] ?? 0),
        ),
      ),
    [bounds, dims, axisX, axisY, fixed],
  )
  const mapSamples = sliced ? emptySamples : samples
  const probeOnSlice =
    !sliced ||
    probe.every(
      (value, axis) =>
        axis === axisX ||
        axis === axisY ||
        value === (fixed[axis] ?? 0),
    )
  const mapProbe = useMemo(() => probeOnSlice
    ? [probe[axisX] ?? 0, probe[axisY] ?? 0]
    : [], [probe, axisX, axisY, probeOnSlice])
  const pickOnMap = (point: number[]) =>
    pick(
      Array.from({ length: dims }, (_, axis) =>
        axis === axisX
          ? point[0]
          : axis === axisY
            ? point[1]
            : (fixed[axis] ?? 0),
      ),
    )
  const [active, setActive] = useState(selected)
  const chosen =
    graph.nodes.find((n) => n.id === selected) ??
    graph.nodes.find((n) => n.id === active) ??
    graph.nodes.at(-1)!
  const width = layout.compiled?.sizes.get(chosen?.id) ?? 1
  const channel = Math.min(component, width - 1)
  const displayedModel = result?.model ?? model
  const boundaries = useMemo(
    () =>
      Object.fromEntries(
        displayedModel.nodes.map((n) => {
          const source =
            n.kind === 'output'
              ? (displayedModel.nodes.find(
                  (p) =>
                    p.id ===
                    displayedModel.edges.find((e) => e.target === n.id)?.source,
                ) ?? n)
              : n
          return [
            n.id,
            field === 'a' &&
            ['sigmoid', 'softmax'].includes(source.activation)
              ? 0.5
              : 0,
          ]
        }),
      ),
    [displayedModel, field],
  )
  const normalization = useMemo(
    () =>
      split && JSON.stringify({ mean: split.mean, scale: split.scale }),
    [split],
  )

  const valid = Boolean(layout.compiled) && !sampleError && Boolean(samples.length)
  const latest = useRef(model)
  const schedule = useRef<() => void>(undefined)
  useEffect(() => {
    latest.current = model
    schedule.current?.()
  }, [model])

  useEffect(() => {
    setError('')
    if (!valid) {
      setPending(false)
      return
    }
    const controller = new AbortController()
    const normal = normalization ? (JSON.parse(normalization) as Split) : undefined
    const features = normal?.mean.length === dims
      ? grid.map(row => row.map((value, i) => (value - normal.mean[i]) / normal.scale[i]))
      : grid
    let busy = false
    let timer: ReturnType<typeof setTimeout> | undefined
    function requestLatest() {
      if (busy || timer !== undefined) return
      timer = setTimeout(refresh, 100)
    }
    async function refresh() {
      timer = undefined
      busy = true
      const requested = latest.current
      setPending(true)
      try {
        const { trace } = await evaluateGraph(requested, features, undefined, controller.signal)
        if (!controller.signal.aborted) {
          setResult({ trace, model: requested, normalization, samples, grid })
          setError('')
        }
      } catch (e) {
        if (!controller.signal.aborted && requested === latest.current)
          setError((e as Error).message)
      } finally {
        busy = false
        if (!controller.signal.aborted) {
          if (requested === latest.current) setPending(false)
          else requestLatest()
        }
      }
    }
    schedule.current = requestLatest
    requestLatest()
    return () => {
      schedule.current = undefined
      clearTimeout(timer)
      controller.abort()
    }
  }, [grid, samples, valid, normalization, dims])

  const trace =
    valid && !error && result?.samples === samples && result.grid === grid &&
    result.normalization === normalization
      ? result.trace
      : undefined
  const rasters = useMemo(() => {
    const rasters: Record<string, Raster> = Object.create(null)
    for (const [id, values] of Object.entries(trace ?? {}))
      rasters[id] = renderSignal(values[field], 0, colors, regions, boundaries[id])
    return rasters
  }, [trace, field, colors, regions, boundaries])
  useEffect(() => {
    const thumbnails: Record<string, string> = Object.create(null)
    for (const [id, raster] of Object.entries(rasters))
      thumbnails[id] = raster.canvas.toDataURL()
    onMaps(thumbnails)
  }, [rasters, onMaps])

  const ids = orderedPlots(
    graph.nodes.map((node) => node.id),
    plotOrder,
  )
  const maps = ids.map((id) =>
    graph.nodes.find((node) => node.id === id)!,
  )
  const selectedRaster = useMemo(() => {
    const id = chosen?.id
    if (!channel || !trace?.[id]) return rasters[id]
    return renderSignal(trace[id][field], channel, colors, regions, boundaries[id])
  }, [chosen?.id, channel, trace, rasters, field, colors, regions, boundaries])
  const scale = selectedRaster?.scale ?? 0.01
  if (sampleError || !samples.length)
    return (
      <p className="notice">
        Select a dataset with matching input features to inspect node
        maps.
      </p>
    )
  return (
    <section
      className="signals-2d"
      aria-label={sliced ? 'Neuron slice heatmaps' : '2D node signals'}
      data-theme={theme}
    >
      {sliced && (
        <>
          <h3>Neuron slice heatmaps</h3>
          <div className="form-row">
            {['Slice horizontal axis', 'Slice vertical axis'].map(
              (label, index) => (
                <label key={label}>
                  {label}
                  <select
                    aria-label={label}
                    value={index === 0 ? axisX : axisY}
                    onChange={(event) => {
                      const next = Number(event.target.value)
                      setAxes(
                        index === 0
                          ? [next, axisY === next ? axisX : axisY]
                          : [axisX === next ? axisY : axisX, next],
                      )
                    }}
                  >
                    {Array.from({ length: dims }, (_, i) => (
                      <option key={i} value={i}>
                        {featureName(i)}
                      </option>
                    ))}
                  </select>
                </label>
              ),
            )}
            {Array.from({ length: dims }, (_, i) => i)
              .filter((i) => i !== axisX && i !== axisY)
              .map((axis) => (
                <label key={axis}>
                  Hold {featureName(axis)} at
                  <NumberInput
                    aria-label={'Slice fixed ' + featureName(axis)}
                    step="0.1"
                    value={fixed[axis] ?? 0}
                    onChange={(event) => {
                      const value = Number(event.target.value)
                      setFixed((previous) =>
                        Array.from({ length: dims }, (_, i) =>
                          i === axis ? value : (previous[i] ?? 0),
                        ),
                      )
                    }}
                  />
                </label>
              ))}
          </div>
          <p className="muted">
            All neuron maps use this slice. Other features stay at the
            values above. Dataset points remain in the main 3D plot.
          </p>
        </>
      )}
      <div className="form-row">
        <label>
          Heatmap view
          <select
            aria-label="Heatmap view"
            value={display}
            onChange={(e) => setDisplay(e.target.value)}
          >
            <option value="continuous">Continuous values</option>
            <option value="regions">Class regions</option>
          </select>
        </label>
        <label>
          Plot node
          <select
            aria-label="Plot node"
            value={chosen.id}
            onChange={(e) => {
              select(e.target.value)
              setActive(e.target.value)
            }}
          >
            {graph.nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Node signal
          <select
            aria-label="Node signal"
            value={field}
            onChange={(e) => setField(e.target.value as Field)}
          >
            <option value="a">Output after activation</option>
            <option value="z">Pre-activation</option>
          </select>
        </label>
        <p className="muted">
          {sliced
            ? 'Shared slice coordinates'
            : samples.length +
              ' of ' +
              dataset.samples.length +
              ' points · shared input coordinates'}
        </p>
        <span role="status">
          {layout.error ||
            error ||
            (pending ||
            result?.model !== model ||
            result?.grid !== grid || result.normalization !== normalization
              ? 'Updating node maps…'
              : 'Node maps ready')}
        </span>
      </div>
      {!(layout.error || error) && (
        <div
          className="node-plot-stack"
          data-detail-position={detailPosition}
        >
          <div className="signal-strip">
            {maps.map((n) => {
              return (
                <article
                  key={n.id}
                  data-plot-id={n.id}
                  {...plotDrop(n.id, ids, onPlotOrder)}
                  className={
                    'signal-card' +
                    (n.id === chosen.id ? ' selected' : '')
                  }
                >
                  <MicroPlotControls
                    id={n.id}
                    name={n.name}
                    ids={ids}
                    update={onPlotOrder}
                  />
                  <button
                    title={'Inspect ' + n.name}
                    onClick={() => {
                      select(n.id)
                      setActive(n.id)
                      setComponent(0)
                    }}
                  >
                    {n.name} <small>{names[n.kind]}</small>
                  </button>
                  <NodeMap
                    categories={
                      dataset.task === 'classification'
                        ? dataset.categories
                        : undefined
                    }
                    theme={theme}
                    label={
                      n.name + (sliced ? ' slice signal' : ' 2D signal')
                    }
                    samples={mapSamples}
                    axisLabels={axisLabels}
                    raster={rasters[n.id]}
                    bounds={bounds}
                    probe={mapProbe}
                    compact
                    pick={(point) => {
                      select(n.id)
                      setActive(n.id)
                      pickOnMap(point)
                    }}
                  />
                </article>
              )
            })}
          </div>
          <div className="dataset-node-detail">
            <article className="panel">
              <h3>Input points</h3>
              <NodeMap
                categories={
                  dataset.task === 'classification'
                    ? dataset.categories
                    : undefined
                }
                theme={theme}
                label="Dataset input points"
                samples={mapSamples}
                axisLabels={axisLabels}
                bounds={bounds}
                probe={mapProbe}
                pick={pickOnMap}
              />
              <p className="muted">
                Point color shows the observed target. Category colors
                come from the dataset.
              </p>
            </article>
            <article className="panel">
              <div className="section-heading">
                <h3>
                  {chosen?.name} ·{' '}
                  {field === 'a' ? 'output' : 'pre-activation'}
                </h3>
                {width > 1 && (
                  <label>
                    Vector component
                    <select
                      value={channel}
                      onChange={(e) =>
                        setComponent(Number(e.target.value))
                      }
                    >
                      {Array.from({ length: width }, (_, i) => (
                        <option key={i} value={i}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <NodeMap
                categories={
                  dataset.task === 'classification'
                    ? dataset.categories
                    : undefined
                }
                theme={theme}
                label="Selected node response"
                samples={mapSamples}
                axisLabels={axisLabels}
                raster={selectedRaster}
                bounds={bounds}
                probe={mapProbe}
                pick={(point) => {
                  select(chosen.id)
                  pickOnMap(point)
                }}
              />
              <p className="map-scale">
                {regions ? (
                  <>
                    Regions split this signal at{' '}
                    {format(boundaries[chosen.id] ?? 0)}. Sigmoid and softmax
                    outputs use 0.5; other signals use 0.{' '}
                    {sliced
                      ? 'The background shows this slice only.'
                      : 'Point colors show observed targets.'}
                  </>
                ) : (
                  <>
                    Background shows the current node value · blue −
                    {format(scale)} · pink +{format(scale)}. Scale
                    saturates smoothly.
                  </>
                )}
              </p>
            </article>
          </div>
        </div>
      )}
    </section>
  )
}
