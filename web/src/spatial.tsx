import { usePlotColors } from './plot-theme.ts'
import { NumberInput } from './number-input.tsx'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { Graph } from './graph.ts'
import { compile } from './graph.ts'
import { api, evaluateGraph } from './api.ts'
import type { Evaluation, Dataset, Settings, Split } from './api.ts'

type PlotlyApi = {
  react: (
    element: HTMLElement,
    data: object[],
    layout: object,
    config: object,
  ) => Promise<unknown>
  purge: (element: HTMLElement) => void
  Plots: { resize: (element: HTMLElement) => Promise<unknown> }
}
type PointEvent = { points?: { customdata?: number[] }[] }
type PlotElement = HTMLDivElement & {
  on?: (name: string, handler: (event: PointEvent) => void) => void
  removeListener?: (
    name: string,
    handler: (event: PointEvent) => void,
  ) => void
}
export function Plot({
  data,
  label,
  axes,
  theme,
  pick,
}: {
  data: object[]
  label: string
  axes: string[]
  theme: string
  pick?: (features: number[]) => void
}) {
  const colors = usePlotColors()
  const themedData = useMemo(() => data.map((item) => {
    const trace = item as Record<string, unknown>
    const scale = [[0, colors[0]], [0.5, colors[4]], [1, colors[1]]]
    const marker = trace.marker as Record<string, unknown> | undefined
    return {
      ...trace,
      ...(trace.colorscale ? { colorscale: scale } : {}),
      ...(marker?.colorscale ? { marker: { ...marker, colorscale: scale } } : {}),
    }
  }), [data, colors])
  const ref = useRef<PlotElement>(null)
  const pickRef = useRef(pick)
  pickRef.current = pick
  const click = useCallback((event: PointEvent) => {
    const point = event.points?.[0]?.customdata
    if (Array.isArray(point) && point.length && point.every(Number.isFinite))
      pickRef.current?.(point)
  }, [])
  const plotter = useRef<PlotlyApi | null>(null)
  const [xLabel, yLabel, zLabel] = axes
  const id = useId()
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (
          element.clientWidth &&
          element.clientHeight &&
          plotter.current
        )
          void plotter.current.Plots.resize(element).catch(
            (error: Error) => {
              if (
                element.isConnected &&
                element.clientWidth &&
                element.clientHeight
              )
                element.textContent = error.message
            },
          )
      })
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      element.removeListener?.('plotly_click', click)
      plotter.current?.purge(element)
    }
  }, [click])
  useEffect(() => {
    let active = true
    const element = ref.current
    import('plotly.js-dist-min')
      .then((module) => {
        if (!active || !element) return
        const lib = module.default as PlotlyApi
        plotter.current = lib
        const color = getComputedStyle(document.documentElement)
          .getPropertyValue('--ui-text')
          .trim()
        const axis = (title: string) => ({
          title: { text: title },
          gridcolor: getComputedStyle(document.documentElement).getPropertyValue('--ui-border').trim(),
          showbackground: false,
        })
        const drawing = lib.react(
          element,
          themedData,
          {
            autosize: true,
            uirevision: id,
            paper_bgcolor: 'transparent',
            plot_bgcolor: 'transparent',
            font: { color },
            margin: { l: 55, r: 55, b: 67, t: 12 },
            xaxis: { ...axis(xLabel), automargin: true },
            yaxis: { ...axis(yLabel), automargin: true },
            scene: {
              camera: { eye: { x: 1.62, y: 1.62, z: 1.22 } },
              xaxis: axis(xLabel),
              yaxis: axis(yLabel),
              zaxis: axis(zLabel ?? 'Prediction'),
            },
          },
          { responsive: true, displaylogo: false },
        )
        // Plotly exposes its event emitter before the WebGL redraw finishes.
        // Keep the click handler live across redraws and dock resizes.
        const bindClick = () => {
          element.removeListener?.('plotly_click', click)
          element.on?.('plotly_click', click)
        }
        bindClick()
        return drawing.then(() => {
          if (active) {
            bindClick()
            setLoading(false)
          }
        })
      })
      .catch((error: Error) => {
        if (active && element) {
          setLoading(false)
          element.textContent = error.message
        }
      })
    return () => {
      active = false
    }
  }, [themedData, id, xLabel, yLabel, zLabel, theme, click])
  return (
    <>
      {loading && (
        <p role="status" className="muted">
          Loading plot…
        </p>
      )}
      <div ref={ref} className="spatial-plot" aria-label={label} />
    </>
  )
}
const colorScale = [
  [0, '#285aa1'],
  [0.5, '#935cff'],
  [1, '#f58cc7'],
]
const defaultAxes = [0, 1, 2]
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
function prediction(
  row: number[],
  loss: Settings['loss'],
  component: number,
) {
  if (loss === 'binary') return sigmoid(row[0])
  if (loss === 'multiclass') {
    const max = Math.max(...row)
    return (
      Math.exp(row[component] - max) /
      row.reduce((a, b) => a + Math.exp(b - max), 0)
    )
  }
  return row[component]
}
export function Spatial({
  graph,
  data,
  settings,
  split,
  theme,
  pick,
}: {
  graph: Graph
  data: Dataset
  settings: Settings
  split?: Split
  theme: string
  pick?: (features: number[]) => void
}) {
  const [axes, setAxes] = useState(defaultAxes)
  const [fixed, setFixed] = useState<number[]>([])
  const [component, setComponent] = useState(0)
  const [view, setView] = useState('cloud')
  const [cloudColor, setCloudColor] = useState('target')
  const [plots, setPlots] = useState<object[]>([])
  const [status, setStatus] = useState('')
  const [variance, setVariance] = useState<number[]>([])
  const dims = graph.nodes
    .filter((n) => n.kind === 'input')
    .reduce((a, n) => a + n.size, 0)
  const axisX = axes[0] < dims ? axes[0] : 0
  const axisY =
    axes[1] < dims && axes[1] !== axisX ? axes[1] : axisX === 0 ? 1 : 0
  const axisZ =
    [axes[2], ...Array.from({ length: dims }, (_, i) => i)].find(
      (i) => i < dims && i !== axisX && i !== axisY,
    ) ?? 0
  const [low, setLow] = useState(-3),
    [high, setHigh] = useState(3)
  const [a, b, c] = [axisX, axisY, axisZ]
  const outputWidth = (() => {
    try {
      const l = compile(graph)
      return l.outputs.reduce((m, n) => m + l.sizes.get(n.id)!, 0)
    } catch {
      return 1
    }
  })()
  const output = Math.min(component, outputWidth - 1)
  useEffect(() => {
    if (dims < 2) {
      setPlots([])
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setStatus('Evaluating plot…')
      try {
        if (!(high > low))
          throw new Error('Set the maximum above the minimum.')
        const samples = 30
        const steps = Array.from(
          { length: samples },
          (_, i) => low + ((high - low) * i) / (samples - 1),
        )
        const observed = data.samples
          .filter((s) => s.x.length === dims)
          .slice(0, 2500)
        let points: number[][]
        if (view === 'pca' && dims >= 4) {
          if (observed.length < 3)
            throw new Error(
              'Generate or import at least three matching samples for principal component analysis.',
            )
          points = observed.map((s) => s.x)
        } else if (view === 'cloud' && dims >= 3)
          points = observed.length
            ? observed.map((s) => s.x)
            : steps.flatMap((x, i) =>
                steps.map((y, j) =>
                  Array.from({ length: dims }, (_, k) =>
                    k === a
                      ? x
                      : k === b
                        ? y
                        : k === c
                          ? steps[(i + j) % samples]
                          : (fixed[k] ?? 0),
                  ),
                ),
              )
        else if (view === 'boundary' && dims >= 3) {
          const volume = steps.filter((_, i) => i % 2 === 0)
          points = volume.flatMap((x) =>
            volume.flatMap((y) =>
              volume.map((z) =>
                Array.from({ length: dims }, (_, i) =>
                  i === a
                    ? x
                    : i === b
                      ? y
                      : i === c
                        ? z
                        : (fixed[i] ?? 0),
                ),
              ),
            ),
          )
        } else
          points = steps.flatMap((y) =>
            steps.map((x) =>
              Array.from({ length: dims }, (_, i) =>
                i === a ? x : i === b ? y : (fixed[i] ?? 0),
              ),
            ),
          )
        const features = split
          ? points.map((row) =>
              row.map((v, i) => (v - split.mean[i]) / split.scale[i]),
            )
          : points
        const result = await evaluateGraph(
          graph,
          features,
          [],
          controller.signal,
        )
        if (controller.signal.aborted) return
        const signal = result.predictions.map((row) =>
          prediction(row, settings.loss, output),
        )
        if (view === 'pca' && dims >= 4) {
          const projected = await api<{
            points: number[][]
            variance: number[]
          }>('project', { points }, controller.signal)
          if (controller.signal.aborted) return
          setVariance(projected.variance)
          setPlots([
            {
              type: 'scatter',
              mode: 'markers',
              name: 'Predictions',
              customdata: points,
              x: projected.points.map((p) => p[0]),
              y: projected.points.map((p) => p[1]),
              marker: {
                size: 7,
                color: signal,
                colorscale: colorScale,
                showscale: true,
              },
            },
          ])
        } else if (view === 'cloud' && dims >= 3) {
          const targets = cloudColor === 'target' && observed.length > 0
          const rows = targets ? observed.map((p) => p.x) : points
          const categories =
            targets &&
            data.task === 'classification' &&
            data.categories?.length
          setPlots([
            {
              type: 'scatter3d',
              mode: 'markers',
              name: targets ? 'Observed target Y' : 'Network output',
              customdata: rows,
              x: rows.map((p) => p[a]),
              y: rows.map((p) => p[b]),
              z: rows.map((p) => p[c]),
              text: targets
                ? observed.map(
                    (p) =>
                      'Target Y: ' +
                      (data.task === 'classification'
                        ? (data.categories?.[p.y[0]]?.name ?? p.y[0])
                        : p.y[0]),
                  )
                : signal.map((value) => 'Network output: ' + value),
              marker: {
                size: 4,
                color: categories
                  ? observed.map(
                      (p) =>
                        data.categories?.[p.y[0]]?.color ?? '#888888',
                    )
                  : targets
                    ? observed.map((p) => p.y[0])
                    : signal,
                colorscale: colorScale,
                showscale: !categories,
                colorbar: {
                  title: { text: targets ? 'Target Y' : 'Output' },
                  thickness: 12,
                  len: 0.85,
                },
              },
            },
          ])
        } else if (view === 'boundary' && dims >= 3)
          setPlots([
            {
              type: 'isosurface',
              x: points.map((p) => p[a]),
              y: points.map((p) => p[b]),
              z: points.map((p) => p[c]),
              value: signal,
              isomin: 0.4999,
              isomax: 0.5001,
              surface: { count: 1 },
              showscale: false,
              caps: {
                x: { show: false },
                y: { show: false },
                z: { show: false },
              },
              colorscale: colorScale,
            },
          ])
        else {
          const z = steps.map((_, i) =>
            signal.slice(i * samples, (i + 1) * samples),
          )
          const planar = view === 'slice'
          const surface = planar
            ? {
                type: 'contour',
                x: steps,
                y: steps,
                z,
                colorscale: colorScale,
                contours: { coloring: 'heatmap', showlabels: true },
              }
            : {
                type: 'surface',
                x: steps,
                y: steps,
                z,
                colorscale: colorScale,
              }
          const dots = planar
            ? {
                type: 'scatter',
                mode: 'markers',
                x: observed.map((p) => p.x[a]),
                y: observed.map((p) => p.x[b]),
                marker: {
                  size: 5,
                  color: observed.map((p) => p.y[0]),
                  colorscale: colorScale,
                },
                name: 'Observed samples',
              }
            : null
          setPlots(dots ? [surface, dots] : [surface])
        }
        setStatus('')
      } catch (error) {
        if (!controller.signal.aborted) {
          setPlots([])
          setStatus((error as Error).message)
        }
      }
    }, 240)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [
    graph,
    data,
    dims,
    view,
    cloudColor,
    a,
    b,
    c,
    fixed,
    low,
    high,
    output,
    settings.loss,
    split,
  ])
  if (dims < 2)
    return (
      <p className="empty">
        Add at least two input features to plot a surface.
      </p>
    )
  const labels = [
    a,
    b,
    ...(dims >= 3 && ['cloud', 'boundary'].includes(view) ? [c] : []),
  ].map((v) => 'Feature ' + (v + 1))
  if (view === 'pca')
    labels.splice(
      0,
      labels.length,
      'Principal component 1',
      'Principal component 2',
    )
  else
    labels.push(
      settings.loss === 'mse' || settings.loss === 'mae'
        ? 'Prediction'
        : 'Probability',
    )
  return (
    <section aria-label="Spatial plots" className="spatial-controls">
      <div className="form-row">
        <label>
          View
          <select
            value={view}
            onChange={(e) => setView(e.target.value)}
          >
            <option value="surface">3D prediction surface</option>
            <option value="slice">2D feature slice</option>
            {dims >= 3 && (
              <>
                <option value="cloud">3D feature cloud</option>
                {['binary', 'multiclass'].includes(settings.loss) && (
                  <option value="boundary">
                    3D probability boundary
                  </option>
                )}
              </>
            )}
            {dims >= 4 && <option value="pca">PCA projection</option>}
          </select>
        </label>
        {view === 'cloud' && dims >= 3 && (
          <label>
            Color by
            <select
              aria-label="Color by"
              value={data.samples.length ? cloudColor : 'network'}
              onChange={(e) => setCloudColor(e.target.value)}
            >
              <option value="target" disabled={!data.samples.length}>
                Observed target Y
              </option>
              <option value="network">Network output</option>
            </select>
          </label>
        )}
      </div>
      <details className="plot-settings">
        <summary>Axes and plot range</summary>
        <div className="form-row">
          {view !== 'pca' &&
            (dims >= 3 && ['cloud', 'boundary'].includes(view)
              ? [a, b, c]
              : [a, b]
            ).map((axis, i) => (
              <label key={i}>
                Axis {'XYZ'[i]}
                <select
                  value={axis}
                  onChange={(e) =>
                    setAxes((previous) =>
                      previous.map((v, j) =>
                        j === i ? Number(e.target.value) : v,
                      ),
                    )
                  }
                >
                  {Array.from({ length: dims }, (_, feature) => (
                    <option
                      key={feature}
                      value={feature}
                      disabled={
                        [
                          a,
                          b,
                          ...(i === 2 ||
                          ['cloud', 'boundary'].includes(view)
                            ? [c]
                            : []),
                        ].includes(feature) && axis !== feature
                      }
                    >
                      Feature {feature + 1}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          {outputWidth > 1 && (
            <label>
              Output
              <select
                value={output}
                onChange={(e) => setComponent(Number(e.target.value))}
              >
                {Array.from({ length: outputWidth }, (_, i) => (
                  <option key={i} value={i}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Minimum
            <NumberInput
              type="number"
              value={low}
              onChange={(e) => setLow(e.target.valueAsNumber)}
            />
          </label>
          <label>
            Maximum
            <NumberInput
              type="number"
              value={high}
              onChange={(e) => setHigh(e.target.valueAsNumber)}
            />
          </label>
        </div>
        {view === 'pca' && variance.length > 0 && (
          <p>
            Variance shown:{' '}
            {variance
              .map((v) => Math.round(v * 100) + '%')
              .join(' and ')}
            . Color shows prediction.
          </p>
        )}
        {view !== 'pca' && (
          <div className="form-row">
            {Array.from({ length: dims }, (_, i) => i)
              .filter(
                (i) =>
                  i !== a &&
                  i !== b &&
                  (!['cloud', 'boundary'].includes(view) || i !== c),
              )
              .map((i) => (
                <label key={i}>
                  Fixed feature {i + 1}
                  <NumberInput
                    type="number"
                    step="any"
                    value={fixed[i] ?? 0}
                    onChange={(e) =>
                      setFixed(
                        Array.from({ length: dims }, (_, j) =>
                          i === j
                            ? e.target.valueAsNumber
                            : (fixed[j] ?? 0),
                        ),
                      )
                    }
                  />
                </label>
              ))}
          </div>
        )}
      </details>
      <p role="status">{status}</p>
      {plots.length > 0 && (
        <Plot
          data={plots}
          axes={labels}
          label="Interactive feature space plot"
          theme={theme}
          pick={pick}
        />
      )}
      {pick && (
        <p className="muted">
          Click a data point to inspect its input through the network.
        </p>
      )}
    </section>
  )
}
