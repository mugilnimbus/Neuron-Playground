import { heatColor, usePlotColors } from './plot-theme.ts'
import { NumberInput } from './number-input.tsx'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Dataset, Sample, SavedDataset } from './api.ts'
import { generate, generators } from './presets.ts'
import type { Generator } from './presets.ts'
import { Plot } from './spatial.tsx'
import { DatasetInspection } from './dataset-inspection.tsx'
import { format } from './charts.tsx'

const Datasets = lazy(() =>
  import('./datasets.tsx').then((module) => ({ default: module.Datasets })),
)
const studioViews = {
  plot: 'Plot',
  table: 'Table',
  histograms: 'Histograms',
  compare: 'Compare',
  tools: 'Import & edit',
} as const
type StudioView = keyof typeof studioViews

type Tool = 'points' | 'label' | 'value' | 'move' | 'erase' | 'curve'
const colors = [
  '#62b9ee',
  '#ed8cb8',
  '#80ccaa',
  '#e6ba68',
  '#a78bfa',
  '#ef9178',
  '#a3cb63',
  '#6dcfc8',
]
function category(index: number) {
  return {
    name: 'Class ' + (index + 1),
    color: colors[index % colors.length],
  }
}
function extent(values: number[], fallback = [-3, 3]): number[] {
  const valid = values.filter(Number.isFinite)
  if (!valid.length) return fallback
  const min = valid.reduce(
      (bound, value) => Math.min(bound, value),
      Infinity,
    ),
    max = valid.reduce(
      (bound, value) => Math.max(bound, value),
      -Infinity,
    )
  const padding = Math.max((max - min) * 0.06, 0.1)
  return [
    Math.floor((min - padding) * 1000) / 1000,
    Math.ceil((max + padding) * 1000) / 1000,
  ]
}
export function Studio({
  data,
  set,
  saved,
  onSave,
  onUse,
  close,
  theme,
  networkWidth,
  history,
}: {
  data: Dataset
  set: (data: Dataset, record?: boolean) => void
  saved: SavedDataset[]
  onSave: (name: string, data: Dataset) => string
  onUse: (data: Dataset, id: string) => void
  close: () => void
  theme: string
  networkWidth: number
  history: {
    canUndo: boolean
    canRedo: boolean
    undo: () => void
    redo: () => void
    record: (before: Dataset) => void
  }
}) {
  const plotColors = usePlotColors()
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef(data)
  current.current = data
  const [dimensions, setDimensions] = useState(
    data.samples[0]?.x.length ?? data.featureNames?.length ?? 2,
  )
  const [task, setTask] = useState<NonNullable<Dataset['task']>>(
    data.task ??
      (data.samples.length &&
      data.samples.every((p) => p.y[0] === 0 || p.y[0] === 1)
        ? 'classification'
        : 'regression'),
  )
  const [categories, setCategories] = useState(
    data.categories?.length
      ? data.categories
      : [category(0), category(1)],
  )
  const [selectedClass, setSelectedClass] = useState(0)
  const [target, setTarget] = useState(0)
  const [range, setRange] = useState(() =>
    extent(data.samples.flatMap((p) => p.x)),
  )
  const [targetRange, setTargetRange] = useState(() =>
    extent(data.samples.flatMap((p) => p.y)),
  )
  const [tool, setTool] = useState<Tool>('points')
  const [brush, setBrush] = useState(25)
  const [strength, setStrength] = useState(1)
  const [count, setCount] = useState(300)
  const [seed, setSeed] = useState(data.seed)
  const [name, setName] = useState('')
  const [preset, setPreset] = useState<Generator>('spiral')
  const [inspectionView, setInspectionView] = useState<StudioView>('plot')
  const [toolsOpened, setToolsOpened] = useState(false)
  const workspace = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLElement>(null)
  function showView(id: StudioView) {
    if (id === 'tools') setToolsOpened(true)
    setInspectionView(id)
    workspace.current?.scrollTo({ top: 0 })
    editor.current?.scrollTo({ top: 0 })
  }
  const [view, setView] = useState<'edit' | '3d'>('edit')
  const [axisX, setAxisX] = useState(0),
    [axisY, setAxisY] = useState(1)
  const [fixed, setFixed] = useState<number[]>([])
  const [slice, setSlice] = useState(0.4)
  useEffect(() => {
    const count =
      data.samples[0]?.x.length ?? data.featureNames?.length ?? 2
    if (dimensions !== count) {
      setAxisX(0)
      setAxisY(1)
      setFixed([])
    }
    setDimensions(count)
    setTask(
      data.task ??
        (data.samples.length &&
        data.samples.every((p) => p.y[0] === 0 || p.y[0] === 1)
          ? 'classification'
          : 'regression'),
    )
    if (data.categories?.length) {
      setCategories(data.categories)
      setSelectedClass((index) =>
        Math.min(index, data.categories!.length - 1),
      )
    }
  }, [data])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const drag = useRef<{
    point: number | null
    last: number[]
    before: Dataset
  } | null>(null)
  const boundsValid =
    range.every(Number.isFinite) &&
    range[1] > range[0] &&
    targetRange.every(Number.isFinite) &&
    targetRange[1] > targetRange[0]
  const isCurve = dimensions === 1 && task === 'regression'
  const categorical = task === 'classification'
  const visible = useMemo(() => data.samples
    .map((p, i) => ({ p, i }))
    .filter(
      ({ p }) =>
        p.x.length === dimensions &&
        p.x.every(
          (value, j) =>
            j === axisX ||
            (!isCurve && j === axisY) ||
            Math.abs(value - (fixed[j] ?? 0)) <= slice,
        ),
    ), [data.samples, dimensions, axisX, axisY, isCurve, fixed, slice])
  const unlabelled = data.samples.filter((p) => p.y.length !== 1).length
  const size = 680,
    pad = 46,
    span = size - pad * 2
  useEffect(() => {
    const element = dialog.current!
    const opener = document.activeElement as HTMLElement | null
    element.showModal()
    return () => {
      element.close()
      opener?.focus()
    }
  }, [])
  useEffect(() => {
    const element = canvas.current
    if (!element || !boundsValid || inspectionView !== 'plot') return
    const ctx = element.getContext('2d')
    if (!ctx) return
    const root = getComputedStyle(document.documentElement)
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = root.getPropertyValue('--ui-subtle')
    ctx.fillRect(pad, pad, span, span)
    ctx.strokeStyle = root.getPropertyValue('--ui-border')
    ctx.lineWidth = 1
    for (let i = 0; i <= 6; i++) {
      const x = pad + (i * span) / 6
      ctx.beginPath()
      ctx.moveTo(x, pad)
      ctx.lineTo(x, size - pad)
      ctx.moveTo(pad, x)
      ctx.lineTo(size - pad, x)
      ctx.stroke()
    }
    for (const { p } of visible) {
      const x =
        pad + ((p.x[axisX] - range[0]) / (range[1] - range[0])) * span
      const y =
        size -
        pad -
        (((isCurve ? p.y[0] : dimensions === 1 ? 0 : p.x[axisY]) -
          (isCurve ? targetRange[0] : range[0])) /
          (isCurve
            ? targetRange[1] - targetRange[0]
            : range[1] - range[0])) *
          span
      if (
        !Number.isFinite(x + y) ||
        x < pad ||
        x > size - pad ||
        y < pad ||
        y > size - pad
      )
        continue
      const valid = p.y.length === 1
      const fraction = valid
        ? Math.max(
            0,
            Math.min(
              1,
              (p.y[0] - targetRange[0]) /
                (targetRange[1] - targetRange[0]),
            ),
          )
        : 0
      ctx.fillStyle = !valid
        ? root.getPropertyValue('--ui-muted')
        : categorical
          ? (categories[p.y[0]]?.color ?? '#888888')
          : heatColor(plotColors, fraction)
      ctx.beginPath()
      ctx.arc(x, y, 4.5, 0, Math.PI * 2)
      if (valid) ctx.fill()
      else {
        ctx.strokeStyle = ctx.fillStyle
        ctx.stroke()
      }
    }
    ctx.fillStyle = root.getPropertyValue('--ui-muted')
    ctx.font = '14px system-ui'
    ctx.textAlign = 'center'
    for (let i = 0; i <= 4; i++) {
      ctx.fillText(
        format(range[0] + ((range[1] - range[0]) * i) / 4),
        pad + (span * i) / 4,
        size - pad + 21,
      )
      const limits = isCurve ? targetRange : range
      ctx.fillText(
        format(limits[0] + ((limits[1] - limits[0]) * i) / 4),
        25,
        size - pad - (span * i) / 4 + 4,
      )
    }
    ctx.fillText(
      data.featureNames?.[axisX] ?? 'X' + (axisX + 1),
      size / 2,
      size - 6,
    )
    ctx.save()
    ctx.translate(12, size / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.fillText(
      isCurve
        ? 'Target Y'
        : dimensions === 1
          ? 'Point strip'
          : (data.featureNames?.[axisY] ?? 'X' + (axisY + 1)),
      0,
      0,
    )
    ctx.restore()
  }, [
    data,
    dimensions,
    axisX,
    axisY,
    fixed,
    slice,
    range,
    targetRange,
    categories,
    task,
    theme,
    boundsValid,
    view,
    inspectionView,
    plotColors,
  ])
  function draft(next: Dataset, record = true) {
    set(next, record)
    setMessage('')
    setError('')
  }
  function changeCategories(next: NonNullable<Dataset['categories']>) {
    setCategories(next)
    setSelectedClass((index) => Math.min(index, next.length - 1))
    const removedLabels = current.current.samples.some(
      (row) => row.y[0] >= next.length,
    )
    draft({
      ...current.current,
      task: 'classification',
      categories: next,
      samples: removedLabels
        ? current.current.samples.map((row) =>
            row.y[0] >= next.length ? { ...row, y: [] } : row,
          )
        : current.current.samples,
    })
    if (removedLabels)
      setMessage('Points from removed categories need new labels.')
  }
  function metadata(samples: Sample[]): Dataset {
    return {
      ...current.current,
      samples,
      task,
      categories: categorical ? categories : [],
      featureNames: Array.from(
        { length: dimensions },
        (_, i) => current.current.featureNames?.[i] ?? 'X' + (i + 1),
      ),
      seed,
    }
  }
  function coords(event: ReactPointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) * size) / box.width,
      y = ((event.clientY - box.top) * size) / box.height
    return {
      x,
      y,
      inside:
        x >= pad && x <= size - pad && y >= pad && y <= size - pad,
      values: [
        range[0] + ((x - pad) / span) * (range[1] - range[0]),
        (isCurve ? targetRange[1] : range[1]) -
          ((y - pad) / span) *
            (isCurve
              ? targetRange[1] - targetRange[0]
              : range[1] - range[0]),
      ],
    }
  }
  function paint(
    event: ReactPointerEvent<HTMLCanvasElement>,
    first = false,
  ) {
    const loc = coords(event)
    if (!loc.inside || !boundsValid) return
    const rows = current.current.samples
    const pointOnScreen = (p: Sample) => {
      const x =
        pad + ((p.x[axisX] - range[0]) / (range[1] - range[0])) * span
      const limits = isCurve ? targetRange : range
      const value = isCurve ? p.y[0] : dimensions === 1 ? 0 : p.x[axisY]
      const y =
        size -
        pad -
        ((value - limits[0]) / (limits[1] - limits[0])) * span
      return [x, y]
    }
    const eligible = (p: Sample) =>
      p.x.length === dimensions &&
      p.x.every(
        (value, i) =>
          i === axisX ||
          (!isCurve && i === axisY) ||
          Math.abs(value - (fixed[i] ?? 0)) <= slice,
      )
    const within = (p: Sample) => {
      const [x, y] = pointOnScreen(p)
      return Math.hypot(x - loc.x, y - loc.y) <= brush && eligible(p)
    }
    if (tool === 'points' || tool === 'curve') {
      const last = drag.current?.last
      if (
        !first &&
        last &&
        Math.hypot(loc.x - last[0], loc.y - last[1]) < 7
      )
        return
      if (rows.length >= 20000) {
        setError('Use at most 20,000 points.')
        return
      }
      const x = Array.from({ length: dimensions }, (_, i) =>
        i === axisX
          ? loc.values[0]
          : i === axisY && !isCurve
            ? loc.values[1]
            : (fixed[i] ?? 0),
      )
      const y = isCurve
        ? [loc.values[1]]
        : categorical
          ? [selectedClass]
          : [target]
      draft(metadata([...rows, { x, y, weight: 1 }]), false)
      if (drag.current) drag.current.last = [loc.x, loc.y]
    } else if (tool === 'erase') {
      draft(metadata(rows.filter((p) => !within(p))), false)
    } else if (tool === 'label' || tool === 'value') {
      draft(
        metadata(
          rows.map((p) =>
            within(p)
              ? {
                  ...p,
                  y: categorical
                    ? [selectedClass]
                    : [
                        (p.y[0] ?? target) +
                          (target - (p.y[0] ?? target)) * strength,
                      ],
                }
              : p,
          ),
        ),
        false,
      )
    } else if (tool === 'move') {
      if (first && drag.current) {
        let nearest = -1,
          distance = 18
        rows.forEach((p, i) => {
          if (!eligible(p)) return
          const [x, y] = pointOnScreen(p)
          const d = Math.hypot(x - loc.x, y - loc.y)
          if (d < distance) {
            distance = d
            nearest = i
          }
        })
        drag.current.point = nearest >= 0 ? nearest : null
      }
      const index = drag.current?.point
      if (index !== null && index !== undefined) {
        draft(
          metadata(
            rows.map((p, i) =>
              i !== index
                ? p
                : {
                    ...p,
                    x: p.x.map((v, j) =>
                      j === axisX
                        ? loc.values[0]
                        : j === axisY && !isCurve
                          ? loc.values[1]
                          : v,
                    ),
                    y: isCurve ? [loc.values[1]] : p.y,
                  },
            ),
          ),
          false,
        )
      }
    }
  }
  function restore(next: Dataset) {
    set(next)
    setDimensions(
      next.samples[0]?.x.length ?? next.featureNames?.length ?? 2,
    )
    setTask(next.task ?? 'regression')
    setCategories(
      next.categories?.length
        ? next.categories
        : [category(0), category(1)],
    )
    setAxisX(0)
    setAxisY(1)
    setFixed([])
  }
  function finish() {
    if (!drag.current) return
    const before = drag.current.before
    if (current.current !== before) {
      history.record(before)
    }
    drag.current = null
  }
  function makeRandom() {
    if (
      !boundsValid ||
      !Number.isInteger(count) ||
      count < 3 ||
      count > 20000
    ) {
      setError('Choose a valid range and 3–20,000 points.')
      return
    }
    let state = seed
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 4294967296
    }
    const rows = Array.from({ length: count }, () => ({
      x: Array.from(
        { length: dimensions },
        () => range[0] + random() * (range[1] - range[0]),
      ),
      y: categorical
        ? []
        : [
            targetRange[0] +
              random() * (targetRange[1] - targetRange[0]),
          ],
      weight: 1,
    }))
    draft(metadata(rows))
    if (dimensions >= 3) setView('3d')
  }
  function usePreset() {
    if (
      !boundsValid ||
      !Number.isInteger(count) ||
      count < 3 ||
      count > 20000 ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 2 ** 32 - 1
    ) {
      setError(
        'Choose a valid range, 3–20,000 points, and a seed from 0 to 4,294,967,295.',
      )
      return
    }
    const config = generators.find((g) => g[0] === preset)!
    const samples = generate(
      preset,
      count,
      Math.max(Math.abs(range[0]), Math.abs(range[1])),
      0,
      seed,
    )
    const kind = config[3] ? 'classification' : 'regression'
    setDimensions(config[2])
    setTask(kind)
    if (kind === 'regression')
      setTargetRange(extent(samples.flatMap((p) => p.y)))
    setAxisX(0)
    setAxisY(1)
    setFixed([])
    setName(config[1])
    setCategories([category(0), category(1)])
    draft({
      ...data,
      samples,
      task: kind,
      categories:
        kind === 'classification' ? [category(0), category(1)] : [],
      featureNames: Array.from(
        { length: config[2] },
        (_, i) => 'X' + (i + 1),
      ),
      seed,
    })
    setView(config[2] >= 3 ? '3d' : 'edit')
  }
  function validate(): Dataset {
    if (!Number.isInteger(seed) || seed < 0 || seed > 2 ** 32 - 1)
      throw new Error('Choose a seed from 0 to 4,294,967,295.')
    if (!data.samples.length)
      throw new Error('Create some points first.')
    if (
      data.samples.some(
        (p) =>
          p.x.length !== dimensions ||
          p.y.length !== 1 ||
          ![...p.x, ...p.y, p.weight].every(Number.isFinite),
      )
    )
      throw new Error(
        'Assign a target to every point before saving or using the dataset.',
      )
    if (
      categorical &&
      data.samples.some(
        (p) =>
          !Number.isInteger(p.y[0]) ||
          p.y[0] < 0 ||
          p.y[0] >= categories.length,
      )
    )
      throw new Error('Repaint points whose category was removed.')
    return metadata(data.samples)
  }
  function saveOrUse(use: boolean) {
    setError('')
    try {
      const next = validate()
      if (!name.trim()) throw new Error('Give this dataset a name.')
      const existing = saved.find((entry) => entry.name === name.trim())
      if (
        existing &&
        JSON.stringify(existing.data) !== JSON.stringify(next)
      )
        throw new Error(
          'Choose a new name to save this dataset as another version.',
        )
      const id = existing?.id ?? onSave(name.trim(), next)
      if (use) {
        onUse(next, id)
        close()
      } else
        setMessage(
          'Dataset saved. Choose Save and use to place its features in the network.',
        )
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const preview3D = dimensions >= 3 && view === '3d' && inspectionView === 'plot'
  const plotData = useMemo(() => {
    if (!preview3D) return []
    return [
      {
        type: 'scatter3d',
        mode: 'markers',
        x: data.samples.map((p) => p.x[0]),
        y: data.samples.map((p) => p.x[1]),
        z: data.samples.map((p) => p.x[2]),
        text: data.samples.map((p) =>
          p.y.length ? 'Y = ' + format(p.y[0]) : 'Unlabelled',
        ),
        marker: {
          size: 4,
          color: categorical
            ? data.samples.map((p) =>
                p.y.length
                  ? (categories[p.y[0]]?.color ?? '#888888')
                  : '#888888',
              )
            : data.samples.map((p) => p.y[0]),
          colorscale: 'Viridis',
          showscale: !categorical,
        },
      },
    ]
  }, [preview3D, data.samples, categorical, categories])
  return (
    <dialog
      ref={dialog}
      className="dataset-modal"
      onKeyDown={(event) => {
        if (
          (event.ctrlKey || event.metaKey) &&
          ['z', 'y'].includes(event.key.toLowerCase()) &&
          !(event.target as HTMLElement).matches(
            'input, textarea, select, [contenteditable]',
          )
        ) {
          event.preventDefault()
          event.stopPropagation()
          if (event.shiftKey || event.key.toLowerCase() === 'y')
            history.redo()
          else history.undo()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <header className="studio-header">
        <div>
          <h2>Dataset Studio</h2>
          <p>
            Create points, assign targets, then use them in your
            network.
          </p>
        </div>
        <button aria-label="Close Dataset Studio" onClick={close}>
          Close
        </button>
      </header>
      <nav className="tabs studio-view-tabs" aria-label="Dataset views">
        {(Object.keys(studioViews) as StudioView[]).map((id) => (
          <button
            key={id}
            aria-pressed={inspectionView === id}
            title={id === 'tools' ? 'Import CSV, generate expressions, and edit numeric values' : undefined}
            onClick={() => showView(id)}
          >
            {studioViews[id]}
          </button>
        ))}
      </nav>
      <div ref={workspace} className="visual-studio">
        <section ref={editor} className="studio-editor">
          <div
            className="studio-plot-view"
            hidden={inspectionView !== 'plot'}
          >
            <div
              className="studio-tools"
              aria-label="Point editing tools"
            >
              {(
                [
                  ['points', 'Draw points'],
                  [
                    categorical ? 'label' : 'value',
                    categorical ? 'Paint labels' : 'Paint values',
                  ],
                  ['move', 'Move points'],
                  ['erase', 'Erase'],
                  ...(isCurve ? [['curve', 'Draw curve']] : []),
                ] as [Tool, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={tool === id}
                  onClick={() => {
                    setTool(id)
                    setView('edit')
                  }}
                >
                  {label}
                </button>
              ))}
              <label>
                Brush radius
                <input
                  type="range"
                  min={8}
                  max={100}
                  value={brush}
                  onChange={(e) => setBrush(e.target.valueAsNumber)}
                />
              </label>
              <button
                disabled={!history.canUndo}
                onClick={history.undo}
              >
                Undo last edit
              </button>
              <button
                disabled={!history.canRedo}
                onClick={history.redo}
              >
                Redo last edit
              </button>
            </div>
            {dimensions >= 3 && (
              <div className="form-row">
                <button
                  aria-pressed={view === '3d'}
                  onClick={() => setView('3d')}
                >
                  3D preview
                </button>
                <button
                  aria-pressed={view === 'edit'}
                  onClick={() => setView('edit')}
                >
                  Edit feature slice
                </button>
              </div>
            )}
            {dimensions > 2 && view === 'edit' && (
              <div className="form-row slice-tools">
                {[
                  ['Horizontal feature', axisX, setAxisX],
                  ['Vertical feature', axisY, setAxisY],
                ].map(([label, value, update]) => (
                  <label key={String(label)}>
                    {String(label)}
                    <select
                      aria-label={String(label)}
                      value={value as number}
                      onChange={(e) =>
                        (update as (n: number) => void)(
                          Number(e.target.value),
                        )
                      }
                    >
                      {Array.from({ length: dimensions }, (_, i) => (
                        <option
                          key={i}
                          value={i}
                          disabled={
                            i ===
                            (label === 'Horizontal feature'
                              ? axisY
                              : axisX)
                          }
                        >
                          X{i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                {Array.from({ length: dimensions }, (_, i) => i)
                  .filter((i) => i !== axisX && i !== axisY)
                  .map((i) => (
                    <label key={i}>
                      Fixed X{i + 1}
                      <NumberInput
                        type="number"
                        step="0.1"
                        value={fixed[i] ?? 0}
                        onChange={(e) =>
                          setFixed((values) =>
                            Array.from(
                              { length: dimensions },
                              (_, j) =>
                                j === i
                                  ? e.target.valueAsNumber
                                  : (values[j] ?? 0),
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                <label>
                  Slice tolerance
                  <NumberInput
                    type="number"
                    min={0.01}
                    step={0.1}
                    value={slice}
                    onChange={(e) => setSlice(e.target.valueAsNumber)}
                  />
                </label>
              </div>
            )}
            <div className="studio-stage">
              {preview3D ? (
                <Plot
                  data={plotData}
                  label="Dataset 3D preview"
                  axes={['X1', 'X2', 'X3']}
                  theme={theme}
                />
              ) : (
                <canvas
                  ref={canvas}
                  width={size}
                  height={size}
                  role="img"
                  aria-label="Visual dataset editor"
                  style={{
                    touchAction: 'none',
                    cursor: tool === 'move' ? 'grab' : 'crosshair',
                  }}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(
                      event.pointerId,
                    )
                    drag.current = {
                      point: null,
                      last: [],
                      before: current.current,
                    }
                    paint(event, true)
                  }}
                  onPointerMove={(event) => {
                    if (drag.current) paint(event)
                  }}
                  onPointerUp={finish}
                  onPointerCancel={finish}
                />
              )}
            </div>
          </div>
          {inspectionView !== 'plot' && inspectionView !== 'tools' && (
            <DatasetInspection
              data={data}
              dimensions={dimensions}
              task={task}
              categories={categories}
              view={inspectionView}
              theme={theme}
            />
          )}
          {toolsOpened && (
            <div hidden={inspectionView !== 'tools'}>
              <Suspense fallback={<p role="status">Opening dataset tools…</p>}>
                <Datasets
                  active={inspectionView === 'tools'}
                  data={data}
                  set={(next) => {
                    draft(next)
                    setRange(extent(next.samples.flatMap((p) => p.x)))
                    setTargetRange(extent(next.samples.flatMap((p) => p.y)))
                    setTask(next.task ?? 'regression')
                    if (next.categories?.length)
                      setCategories(next.categories)
                    setDimensions(next.samples[0]?.x.length ?? dimensions)
                    setAxisX(0)
                    setAxisY(1)
                  }}
                  locked={false}
                />
              </Suspense>
            </div>
          )}
          <div className="studio-summary">
            <span>
              {data.samples.length} points · {dimensions} input features
              ·{' '}
              {task === 'classification'
                ? categories.length + ' categories'
                : 'numeric target'}
            </span>
            <span>
              {unlabelled
                ? unlabelled + ' unlabelled points'
                : 'All points have targets'}
            </span>
          </div>
          <div className="studio-feedback">
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {message && <p role="status">{message}</p>}
          </div>
        </section>
        <aside className="studio-settings">
          <label>
            Dataset name
            <input
              value={name}
              maxLength={80}
              placeholder="Untitled dataset"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Saved datasets
            <select
              value=""
              onChange={(e) => {
                const entry = saved.find(
                  (item) => item.id === e.target.value,
                )
                if (!entry) return
                draft(entry.data)
                setName(entry.name + ' copy')
                setRange(extent(entry.data.samples.flatMap((p) => p.x)))
                setTargetRange(
                  extent(entry.data.samples.flatMap((p) => p.y)),
                )
                setDimensions(entry.data.samples[0].x.length)
                setTask(entry.data.task ?? 'regression')
                setCategories(
                  entry.data.categories?.length
                    ? entry.data.categories
                    : [category(0), category(1)],
                )
                setAxisX(0)
                setAxisY(1)
              }}
            >
              <option value="" disabled>
                Open a saved dataset
              </option>
              {saved.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
          <div className="studio-field-pair">
            <label>
              Input features
              <NumberInput
                type="number"
                min={1}
                max={32}
                value={dimensions}
                onChange={(e) => {
                  const count = e.target.valueAsNumber
                  if (
                    !Number.isInteger(count) ||
                    count < 1 ||
                    count > 32
                  )
                    return
                  setDimensions(count)
                  setAxisX(0)
                  setAxisY(1)
                  setFixed([])
                  draft({
                    ...data,
                    samples: [],
                    featureNames: Array.from(
                      { length: count },
                      (_, i) => 'X' + (i + 1),
                    ),
                  })
                }}
              />
            </label>
            <label>
              Target type
              <select
                aria-label="Target type"
                value={task}
                onChange={(e) => {
                  const kind = e.target.value as typeof task
                  setTask(kind)
                  draft({
                    ...data,
                    task: kind,
                    samples: data.samples.map((p) => ({
                      ...p,
                      y: kind === 'regression' ? [target] : [],
                    })),
                  })
                  setTool(kind === 'classification' ? 'label' : 'value')
                }}
              >
                <option value="classification">Categories</option>
                <option value="regression">Numeric Y</option>
              </select>
            </label>
          </div>
          <div className="studio-field-pair">
            {['Minimum', 'Maximum'].map((label, i) => (
              <label key={label}>
                {label}
                <NumberInput
                  type="number"
                  step="any"
                  value={range[i]}
                  onChange={(e) =>
                    setRange((values) =>
                      values.map((v, j) =>
                        i === j ? e.target.valueAsNumber : v,
                      ),
                    )
                  }
                />
              </label>
            ))}
          </div>
          <fieldset>
            <legend>Presets</legend>
            <label>
              Dataset preset
              <select
                aria-label="Dataset preset"
                value={preset}
                onChange={(e) => setPreset(e.target.value as Generator)}
              >
                {generators.map(([id, label, dims]) => (
                  <option key={id} value={id}>
                    {label} · {dims} features
                  </option>
                ))}
              </select>
            </label>
            <button onClick={usePreset}>Load preset</button>
          </fieldset>
          <fieldset>
            <legend>Create points</legend>
            <div className="studio-field-pair">
              <label>
                Point count
                <NumberInput
                  type="number"
                  min={3}
                  max={20000}
                  value={count}
                  onChange={(e) => setCount(e.target.valueAsNumber)}
                />
              </label>
              <label>
                Seed
                <NumberInput
                  type="number"
                  min={0}
                  value={seed}
                  onChange={(e) => setSeed(e.target.valueAsNumber)}
                />
              </label>
            </div>
            <button onClick={makeRandom}>Scatter points</button>
            <button onClick={() => draft(metadata([]))}>
              Clear points
            </button>
          </fieldset>
          {categorical ? (
            <fieldset>
              <legend>Target categories</legend>
              <label>
                Number of categories
                <NumberInput
                  type="number"
                  min={2}
                  max={16}
                  value={categories.length}
                  onChange={(e) => {
                    const n = e.target.valueAsNumber
                    if (Number.isInteger(n) && n >= 2 && n <= 16) {
                      changeCategories(
                        Array.from(
                          { length: n },
                          (_, i) => categories[i] ?? category(i),
                        ),
                      )
                    }
                  }}
                />
              </label>
              <div className="category-list">
                {categories.map((item, i) => (
                  <div
                    key={i}
                    className={selectedClass === i ? 'selected' : ''}
                  >
                    <button
                      aria-label={'Paint ' + item.name}
                      aria-pressed={selectedClass === i}
                      style={{ borderColor: item.color }}
                      onClick={() => {
                        setSelectedClass(i)
                        setTool('label')
                        setView('edit')
                      }}
                    >
                      <span style={{ background: item.color }} />
                      {i}
                    </button>
                    <input
                      aria-label={'Category ' + (i + 1) + ' name'}
                      value={item.name}
                      maxLength={80}
                      onChange={(e) =>
                        changeCategories(
                          categories.map((c, j) =>
                            i === j
                              ? { ...c, name: e.target.value }
                              : c,
                          ),
                        )
                      }
                    />
                    <input
                      aria-label={'Category ' + (i + 1) + ' color'}
                      type="color"
                      value={item.color}
                      onChange={(e) =>
                        changeCategories(
                          categories.map((c, j) =>
                            i === j
                              ? { ...c, color: e.target.value }
                              : c,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          ) : (
            <fieldset>
              <legend>Numeric target Y</legend>
              <div className="studio-field-pair">
                {['Target minimum', 'Target maximum'].map(
                  (label, i) => (
                    <label key={label}>
                      {label}
                      <NumberInput
                        type="number"
                        value={targetRange[i]}
                        onChange={(e) =>
                          setTargetRange((values) =>
                            values.map((v, j) =>
                              i === j ? e.target.valueAsNumber : v,
                            ),
                          )
                        }
                      />
                    </label>
                  ),
                )}
              </div>
              <label>
                Paint value
                <NumberInput
                  type="number"
                  step="any"
                  value={target}
                  onChange={(e) => setTarget(e.target.valueAsNumber)}
                />
              </label>
              <input
                type="range"
                aria-label="Target paint value"
                min={targetRange[0]}
                max={targetRange[1]}
                step={(targetRange[1] - targetRange[0]) / 100}
                value={target}
                onChange={(e) => setTarget(e.target.valueAsNumber)}
              />
              <label>
                Brush strength
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={strength}
                  onChange={(e) => setStrength(e.target.valueAsNumber)}
                />
              </label>
            </fieldset>
          )}
        </aside>
      </div>
      <footer className="studio-footer">
        {dimensions !== networkWidth ? (
          <span id="studio-network-change" role="status">
            Save and use creates a new network with {dimensions} {dimensions === 1 ? 'input' : 'inputs'} and replaces the current wiring. Undo restores it.
          </span>
        ) : (
          <span>Filled points have targets. Outlined points need a label.</span>
        )}
        <button onClick={() => saveOrUse(false)}>Save dataset</button>
        <button className="primary"
          aria-describedby={dimensions !== networkWidth ? 'studio-network-change' : undefined}
          onClick={() => saveOrUse(true)}
        >
          Save and use in network
        </button>
      </footer>
    </dialog>
  )
}
