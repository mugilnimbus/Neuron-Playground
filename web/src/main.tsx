import { NumberInput } from './number-input.tsx'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createRoot } from 'react-dom/client'
import type { CSSProperties } from 'react'
import { PanelMenu, Workspace, defaultDock } from './docking.tsx'
import {
  addLayer,
  addNeuron,
  arrangeLayers,
  blankNetwork,
  networkPreset,
  layered,
} from './layers.ts'
import { ReactFlowProvider } from '@xyflow/react'
import type { Graph, GraphNode, Kind, Trace } from './graph.ts'
import {
  activate,
  activationDerivative,
  activations,
  edge,
  evaluator,
  kinds,
  names,
  node,
  order,
} from './graph.ts'
import { Canvas, formula, symbols } from './canvas.tsx'
import { Chart, downloadFile, format } from './charts.tsx'
import type { Series } from './charts.tsx'
import { api, settingsDefault } from './api.ts'
import type {
  Checkpoint,
  Dataset,
  Evaluation,
  Run,
  SavedDataset,
  Settings,
  Split,
} from './api.ts'
import type { SavedRun } from './lab.tsx'
import type { Project } from './storage.ts'
import {
  MicroPlotControls,
  orderedPlots,
  plotDrop,
} from './plot-layout.tsx'
import { useWorkspaceHistory } from './workspace-history.ts'
import {
  applyGraphEdit,
  resetDefaults,
  resetParameters,
} from './parameters.ts'
import { ResetWeights } from './reset-weights.tsx'
import { ProjectMenu } from './project-menu.tsx'
import { readAppearance, ThemeSettings } from './theme-settings.tsx'
import { useWheelControls } from './wheel-controls.ts'
import { PlotTheme, plotColors } from './plot-theme.ts'
import { LayerInspector } from './layer-inspector.tsx'
import './tokens.css'
import './style.css'

const nimbusLogo = import.meta.env.BASE_URL + 'branding/nimbus-logo.png'
const DEMO = import.meta.env.MODE !== 'local-app'
const Signals2D = lazy(() =>
  import('./signals2d.tsx').then((module) => ({
    default: module.Signals2D,
  })),
)
const Studio = DEMO
  ? null
  : lazy(() =>
      import('./studio.tsx').then((module) => ({
        default: module.Studio,
      })),
    )
const PresetDialog = DEMO
  ? lazy(() =>
      import('./preset-dialog.tsx').then((module) => ({
        default: module.PresetDialog,
      })),
    )
  : null
const Training = DEMO
  ? null
  : lazy(() =>
      import('./training.tsx').then((module) => ({
        default: module.Training,
      })),
    )
const Spatial = lazy(() =>
  import('./spatial.tsx').then((module) => ({
    default: module.Spatial,
  })),
)
const datasetLoss = (data: Dataset): Settings['loss'] =>
  data.task === 'classification'
    ? (data.categories?.length ?? 2) > 2
      ? 'multiclass'
      : 'binary'
    : 'mse'
type Tab = 'Graphs' | 'Data Flow' | 'Values'
const initial = () => blankNetwork(DEMO ? 1 : 2)
const emptyDataset: Dataset = {
  samples: [],
  seed: 7,
  validation: 0.2,
  test: 0.2,
  normalize: false,
}
const emptyTrace = () => Object.create(null) as Trace
const initialPrefs: Project['prefs'] = {
  domain: [-3.5, 3.5],
  samples: 161,
  units: '',
  probe: [-2],
  selected: 'n1',
  theme: 'dark',
  palette: 'violet',
  grid: true,
  legend: true,
}
const fmt = (values?: number[]) =>
  values?.length ? values.map(format).join(', ') : '—'

function InputRowPicker({ samples, features, pick, showTarget = false }: {
  showTarget?: boolean
  samples: Dataset['samples']
  features: number[]
  pick: (row: number[]) => void
}) {
  const width = features.length
  const compatible = useMemo(() => samples.length > 0 &&
    samples.every((row) => row.x.length === width), [samples, width])
  const selected = useMemo(() => samples.findIndex((row) =>
    row.x.length === width && row.x.every((v, i) => v === features[i]),
  ), [samples, width, features])
  const label = showTarget ? 'Dataset point' : 'Input row'
  const placeholder = showTarget ? 'Select a point to inspect' : 'Select a dataset row'
  const options = useMemo(() => samples.length <= 2000 && samples.map((sample, i) => (
    <option key={i} value={i}>
      {i + 1} · {showTarget
        ? '(' + fmt(sample.x) + ') · target ' + fmt(sample.y)
        : fmt(sample.x)}
    </option>
  )), [samples, showTarget])
  if (!compatible) return null
  return (
    <label className={showTarget ? 'dataset-sample-picker' : 'field-row'}>
      {label}
      {samples.length > 2000 ? (
        <NumberInput
          aria-label={label}
          min={1} max={samples.length} step={1}
          placeholder={'1–' + samples.length}
          value={selected < 0 ? '' : selected + 1}
          onChange={(event) => {
            const row = samples[event.target.valueAsNumber - 1]
            if (row) pick(row.x)
          }}
        />
      ) : (
        <select aria-label={label} value={selected < 0 ? '' : selected}
          onChange={(event) => pick(samples[Number(event.target.value)].x)}>
          <option value="" disabled>{placeholder}</option>
          {options}
        </select>
      )}
    </label>
  )
}

function useLocalEvaluation(
  model: Graph,
  rows: number[][],
  training: boolean,
  delay: number,
) {
  const [result, setResult] = useState<{
    model: Graph
    rows: number[][]
    trace?: Evaluation['trace']
    error?: string
  }>()
  useEffect(() => {
    if (DEMO || !rows.length) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const { trace } = await api<Evaluation>(
          'evaluate',
          { graph: model, features: rows },
          controller.signal,
        )
        if (!controller.signal.aborted) setResult({ model, rows, trace })
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ model, rows, error: (error as Error).message })
      }
    }, delay)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [model, rows, delay])
  if (!result || result.rows !== rows) return undefined
  if (result.model === model) return result
  // Keep the last complete training frame while its replacement is evaluated.
  if (
    training && !result.error &&
    result.model.nodes.length === model.nodes.length &&
    result.model.nodes.every((node, i) => node.id === model.nodes[i].id)
  )
    return result
}

function App() {
  useWheelControls()
  const [design, setDesign] = useState<Graph>(initial)
  const [projectId, setProjectId] = useState<string>(() =>
    crypto.randomUUID(),
  )
  const [projectName, setProjectName] = useState('Untitled project')
  const [nodeMaps, setNodeMaps] = useState<Record<string, string>>({})
  const [prefs, setPrefs] = useState(() => ({ ...initialPrefs, ...readAppearance() }))
  const appearanceEdited = useRef(false)
  const colors = useMemo(() => plotColors(prefs.palette ?? 'violet', prefs.theme), [prefs.palette, prefs.theme])
  const [tab, setTab] = useState<Tab>('Graphs')
  const [studioOpen, setStudioOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [layerCount, setLayerCount] = useState(2)
  const [layerChoice, setLayerChoice] = useState('')
  const dock = prefs.dock ?? defaultDock
  const setDock = (next: typeof defaultDock) =>
    setPrefs((p) => ({ ...p, dock: next }))
  const [view, setView] = useState('all')
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState({ message: '' })
  const status = notice.message
  const setStatus = useCallback((message: string) => setNotice({ message }), [])
  useEffect(() => {
    if (!notice.message) return
    const timer = window.setTimeout(() => setNotice({ message: '' }), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])
  const [current, setCurrent] = useState<SavedRun>()
  const [runs, setRuns] = useState<SavedRun[]>([])
  const [replay, setReplay] = useState<Checkpoint>()
  const [dataset, setDataset] = useState<Dataset>(emptyDataset)
  const [datasetDraft, setDatasetDraft] =
    useState<Dataset>(emptyDataset)
  const [savedDatasets, setSavedDatasets] = useState<SavedDataset[]>([])
  const [activeDatasetId, setActiveDatasetId] = useState('')
  const [datasetChoice, setDatasetChoice] = useState('')
  const [settings, setSettings] = useState<Settings>(settingsDefault)
  const [ready, setReady] = useState(DEMO)
  const [connecting, setConnecting] = useState('')
  const [to, setTo] = useState('')
  const [rewire, setRewire] = useState('')
  const [matrix, setMatrix] = useState(false)
  const [suggestion, setSuggestion] = useState(false)
  const inspector = useRef<HTMLElement>(null)
  const [trainingBusy, setTrainingBusy] = useState(false)
  const [parameterDirty, setParameterDirty] = useState(false)
  const pendingParameters = useRef<{
    weights: Record<string, number>
    biases: Record<string, number>
  }>({ weights: {}, biases: {} })
  const [inputSplit, setInputSplit] = useState<Split>()
  const run = current?.run
  const parameterEditable =
    run?.status === 'paused' && !trainingBusy && !replay
  const graph = replay?.graph ?? run?.graph ?? design
  const editable = !replay && !run
  const key = useMemo(
    () =>
      JSON.stringify({
        nodes: graph.nodes.map((n) => ({ ...n, x: 0, y: 0 })),
        edges: graph.edges,
        version: graph.version,
        layers: graph.layers,
      }),
    [graph],
  )
  // Positions are presentation data. Moving a node does not rerun the numerical engine.
  const model = useMemo(() => JSON.parse(key) as Graph, [key])
  const chosen = graph.nodes.find((n) => n.id === prefs.selected)
  const selectedEdge = graph.edges.find((e) => e.id === prefs.selected)
  const inputs = model.nodes.filter((n) => n.kind === 'input')
  const dims = inputs.reduce((v, n) => v + n.size, 0)
  const features = useMemo(
    () => Array.from({ length: dims }, (_, i) => prefs.probe[i] ?? 0),
    [dims, prefs.probe],
  )
  const [lo, hi] = prefs.domain
  const validDomain =
    Number.isFinite(lo) &&
    Number.isFinite(hi) &&
    hi > lo &&
    Number.isInteger(prefs.samples) &&
    prefs.samples >= 2 &&
    prefs.samples <= 1001
  const xValues = useMemo(
    () =>
      validDomain
        ? Array.from(
            { length: prefs.samples },
            (_, i) => lo + ((hi - lo) * i) / (prefs.samples - 1),
          )
        : [],
    [validDomain, prefs.samples, lo, hi],
  )
  function selectItem(id: string) {
    setPrefs((p) => ({
      ...p,
      selected: id,
      dock: id
        ? {
            ...(p.dock ?? defaultDock),
            hidden: p.dock?.hidden?.filter(
              (card) => card !== 'inspector',
            ),
          }
        : p.dock,
    }))
    if (id)
      requestAnimationFrame(() =>
        inspector.current?.scrollTo({ top: 0 }),
      )
  }

  const setPreference = <K extends keyof Project['prefs']>(
    name: K,
    value: Project['prefs'][K],
  ) => {
    if (name === 'selected' && typeof value === 'string')
      selectItem(value)
    else
      setPrefs((p) => (p[name] === value ? p : { ...p, [name]: value }))
  }
  const changeProbe = (index: number, value: number) => {
    if (Number.isFinite(value))
      setPreference(
        'probe',
        Array.from({ length: dims }, (_, i) =>
          i === index ? value : features[i],
        ),
      )
  }
  const demoEngine = useMemo(() => {
    if (!DEMO) return undefined
    try {
      return { evaluate: evaluator(model) }
    } catch (error) {
      return { error: (error as Error).message }
    }
  }, [model])
  const demoProbe = useMemo(() => {
    try {
      return { value: demoEngine?.evaluate?.(features) }
    } catch (error) {
      return { error: (error as Error).message }
    }
  }, [demoEngine, features])
  const demoCurve = useMemo(() => {
    const evaluate = demoEngine?.evaluate
    if (!evaluate || dims !== 1) return undefined
    try {
      return { traces: xValues.map((x) => evaluate([x])) }
    } catch (error) {
      return { error: (error as Error).message }
    }
  }, [demoEngine, dims, xValues])
  const activeSplit = run?.split ?? inputSplit
  const splitKey = useMemo(
    () => activeSplit && JSON.stringify(activeSplit),
    [activeSplit],
  )
  useEffect(() => {
    if (DEMO || !dataset.normalize || !dataset.samples.length) {
      setInputSplit(undefined)
      return
    }
    const controller = new AbortController()
    api<Split>('datasets/inspect', dataset, controller.signal)
      .then(setInputSplit)
      .catch((e) => {
        if (!controller.signal.aborted) setProblem(e.message)
      })
    return () => controller.abort()
  }, [dataset])
  const split = useMemo(
    () =>
      splitKey ? (JSON.parse(splitKey) as Run['split']) : undefined,
    [splitKey],
  )
  const probeRows = useMemo(
    () => [
      split?.mean.length === dims
        ? features.map((v, i) => (v - split.mean[i]) / split.scale[i])
        : features,
    ],
    [dims, features, split],
  )
  const curveRows = useMemo(() => {
    if (DEMO || dims !== 1) return []
    return xValues.map((x) => [
      split?.mean.length === 1 ? (x - split.mean[0]) / split.scale[0] : x,
    ])
  }, [dims, xValues, split])
  const probeResult = useLocalEvaluation(model, probeRows, Boolean(run), 16)
  const curveResult = useLocalEvaluation(model, curveRows, Boolean(run), 80)
  const probe = useMemo(() => {
    if (demoProbe.value) return demoProbe.value
    const at = emptyTrace()
    for (const [id, value] of Object.entries(probeResult?.trace ?? {})) {
      at[id] = {
        z: value.z[0],
        a: value.a[0],
        terms: value.terms?.map((t) => t[0]),
      }
    }
    return at
  }, [demoProbe, probeResult])
  const plotError =
    demoEngine?.error || demoProbe.error || demoCurve?.error ||
    probeResult?.error || curveResult?.error || ''
  const plots = useMemo(
    () =>
      model.nodes.flatMap((n) => {
        const get = (key: 'z' | 'a') =>
          demoCurve?.traces
            ? demoCurve.traces.map((t) => t[n.id][key])
            : (curveResult?.trace?.[n.id]?.[key] ?? [])
        const nodeColors: Record<Kind, string> = {
          input: colors[1], neuron: colors[0], activation: colors[2],
          add: colors[3], multiply: colors[3], output: colors[2],
          select: colors[4], concat: colors[4], constant: colors[4],
        }
        const color = nodeColors[n.kind]
        const series: Series[] = [
          {
            name: n.name,
            color,
            points: get('a')
              .map((a, i) => [xValues[i], a[0]])
              .filter((p) => Number.isFinite(p[0])),
          },
        ]
        if (
          (n.kind === 'neuron' && n.activation !== 'linear') ||
          n.kind === 'activation'
        )
          series.push({
            name: n.name + ' · pre-activation',
            color,
            dashed: true,
            points: get('z')
              .map((z, i) => [xValues[i], z[0]])
              .filter((p) => Number.isFinite(p[0])),
          })
        return [{ node: n, series, color }]
      }),
    [model, demoCurve, curveResult, xValues, colors],
  )
  useLayoutEffect(() => {
    document.documentElement.dataset.palette = prefs.palette ?? 'violet'
    document.documentElement.dataset.theme = prefs.theme
    colors.forEach((color, i) => document.documentElement.style.setProperty('--plot-color-' + i, color))
    // Let recovery restore older projects that have no separate appearance entry.
    if (!ready && !appearanceEdited.current) return
    try {
      localStorage.setItem('neuron-playground-appearance', JSON.stringify({
        theme: prefs.theme, palette: prefs.palette ?? 'violet',
      }))
    } catch { /* Keep controls usable when browser storage is unavailable. */ }
  }, [prefs.theme, prefs.palette, colors, ready])
  function openProject(project: Project, reconnect = false) {
    setProjectId(project.id ?? crypto.randomUUID())
    setProjectName(project.name ?? 'Untitled project')
    const tabs = ['Graphs', 'Data Flow', 'Values']
    if (project.prefs.tab && tabs.includes(project.prefs.tab))
      setTab(project.prefs.tab as Tab)
    else setTab('Graphs')
    setView(project.prefs.view ?? 'all')
    setDesign(layered(project.graph))
    const browserAppearance = reconnect ? readAppearance() : undefined
    setPrefs((current) => ({
      ...initialPrefs,
      ...project.prefs,
      ...browserAppearance,
      ...(reconnect && appearanceEdited.current
        ? { theme: current.theme, palette: current.palette }
        : undefined),
    }))
    setDataset(project.dataset)
    setDatasetDraft(project.datasetDraft ?? project.dataset)
    setSavedDatasets(project.savedDatasets ?? [])
    setActiveDatasetId(project.activeDatasetId ?? '')
    setDatasetChoice(project.activeDatasetId ?? '')
    setSettings(project.settings)
    setRuns(project.runs)
    history.clear()
    setReplay(undefined)
    setCurrent(undefined)
    pendingParameters.current = { weights: {}, biases: {} }
    setParameterDirty(false)
    const live = project.runs.find((item) =>
      ['running', 'paused'].includes(item.run.status),
    )
    if (live && reconnect && !DEMO)
      api<Run>('runs/' + live.run.id)
        .then((latest) => {
          if (
            latest.status === 'paused' &&
            latest.step === live.run.step
          ) {
            const weights = Object.fromEntries(
              live.run.graph.edges
                .filter(
                  (edge) =>
                    edge.weight !==
                    latest.graph.edges.find(
                      (item) => item.id === edge.id,
                    )?.weight,
                )
                .map((edge) => [edge.id, edge.weight]),
            )
            const biases = Object.fromEntries(
              live.run.graph.nodes
                .filter(
                  (node) =>
                    node.kind === 'neuron' &&
                    node.bias !==
                      latest.graph.nodes.find(
                        (item) => item.id === node.id,
                      )?.bias,
                )
                .map((node) => [node.id, node.bias]),
            )
            pendingParameters.current = { weights, biases }
            const dirty =
              Object.keys(weights).length + Object.keys(biases).length >
              0
            setParameterDirty(dirty)
            setCurrent({
              ...live,
              run: {
                ...latest,
                graph: dirty ? live.run.graph : latest.graph,
              },
            })
          } else setCurrent({ ...live, run: latest })
        })
        .catch(() =>
          setStatus(
            'Saved weights restored. The earlier training session is no longer running.',
          ),
        )
    setProblem('')
  }
  useEffect(() => {
    if (DEMO) return
    let active = true
    Promise.all([import('./storage.ts'), import('./presets.ts')])
      .then(async ([storage, data]) => {
        const project = await storage.recover()
        if (!active) return
        if (project) {
          openProject(storage.validateProject(project), true)
          setStatus('Recovered saved workspace.')
        } else {
          const initial = data.initialDataset()
          setDataset(initial)
          setSettings((prior) => ({
            ...prior,
            loss: datasetLoss(initial),
          }))
          setDatasetDraft(initial)
        }
      })
      .catch((error) => {
        if (active) setProblem('Recovery failed. ' + error.message)
      })
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [])
  const projectRuns = useMemo(
    () =>
      current
        ? [
            current,
            ...runs.filter((item) => item.run.id !== current.run.id),
          ].slice(0, 20)
        : runs,
    [current, runs],
  )
  const projectPrefs = useMemo(
    () => ({ ...prefs, tab, view }),
    [prefs, tab, view],
  )
  const project: Project = {
    version: 1,
    id: projectId,
    name: projectName,
    graph: run?.graph ?? design,
    prefs: projectPrefs,
    dataset,
    datasetDraft,
    savedDatasets,
    activeDatasetId,
    settings,
    runs: projectRuns,
  }
  useEffect(() => {
    if (DEMO || !ready) return
    const timer = setTimeout(() => {
      import('./storage.ts')
        .then((storage) =>
          storage.save({
            version: 1,
            id: projectId,
            name: projectName,
            graph: run?.graph ?? design,
            prefs: projectPrefs,
            dataset,
            datasetDraft,
            savedDatasets,
            activeDatasetId,
            settings,
            runs: projectRuns,
          }),
        )
        .catch((e) => setProblem('Autosave failed. ' + e.message))
    }, 600)
    return () => clearTimeout(timer)
  }, [
    ready,
    projectId,
    projectName,
    design,
    run?.graph,
    projectPrefs,
    dataset,
    datasetDraft,
    savedDatasets,
    activeDatasetId,
    settings,
    projectRuns,
  ])
  const runId = run?.id
  useEffect(() => {
    if (DEMO || !runId || !ready) return
    // Save the run identity before frequent live updates can defer autosave.
    import('./storage.ts')
      .then((storage) => storage.save(project))
      .catch((e) => setProblem('Training save failed. ' + e.message))
  }, [runId])
  const inProgress =
    run?.status === 'running' || run?.status === 'paused'
  useEffect(() => {
    if (!runId || !inProgress || trainingBusy) return
    const controller = new AbortController()
    let timer: number
    async function refresh() {
      if (document.hidden) {
        timer = window.setTimeout(refresh, 600)
        return
      }
      try {
        const latest = await api<Run>(
          'runs/' + runId,
          undefined,
          controller.signal,
        )
        if (!controller.signal.aborted)
          setCurrent((prior) => {
            if (!prior || prior.run.id !== runId) return prior
            const old = prior.run
            if (
              old.step === latest.step &&
              old.status === latest.status &&
              old.phase === latest.phase &&
              old.error === latest.error
            )
              return prior
            return { ...prior, run: latest }
          })
      } catch (e) {
        if (!controller.signal.aborted) setProblem((e as Error).message)
      }
      if (!controller.signal.aborted)
        timer = window.setTimeout(refresh, 350)
    }
    timer = window.setTimeout(refresh, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [runId, inProgress, trainingBusy])
  const applyGraph = useCallback(
    (next: Graph) => {
      try {
        order(next)
        if (current) {
          if (current.run.status !== 'paused' || trainingBusy) return
          for (const edge of next.edges) {
            if (
              edge.weight !==
              current.run.graph.edges.find(
                (item) => item.id === edge.id,
              )?.weight
            )
              pendingParameters.current.weights[edge.id] = edge.weight
          }
          for (const node of next.nodes) {
            if (
              node.kind === 'neuron' &&
              node.bias !==
                current.run.graph.nodes.find(
                  (item) => item.id === node.id,
                )?.bias
            )
              pendingParameters.current.biases[node.id] = node.bias
          }
          setCurrent({
            ...current,
            run: { ...current.run, graph: next, details: {} },
          })
          setParameterDirty(true)
          return
        }
        setDesign(next)
        setProblem('')
      } catch (e) {
        setProblem((e as Error).message)
      }
    },
    [current, trainingBusy],
  )
  const history = useWorkspaceHistory(
    {
      graph,
      dataset,
      datasetDraft,
      savedDatasets,
      activeDatasetId,
      settings,
    },
    (from, to) => {
      if (from.graph !== to.graph)
        applyGraph(applyGraphEdit(from.graph, to.graph, graph))
      if (from.dataset !== to.dataset) {
        setDataset(to.dataset)
        setPreference('probe', to.dataset.samples[0]?.x ?? features)
      }
      if (from.datasetDraft !== to.datasetDraft)
        setDatasetDraft(to.datasetDraft)
      if (from.savedDatasets !== to.savedDatasets)
        setSavedDatasets(to.savedDatasets)
      if (from.activeDatasetId !== to.activeDatasetId) {
        setActiveDatasetId(to.activeDatasetId)
        setDatasetChoice(to.activeDatasetId)
      }
      if (from.settings !== to.settings)
        setSettings((prior) => ({
          ...prior,
          ...Object.fromEntries(
            Object.keys(to.settings)
              .filter(
                (key) =>
                  from.settings[key as keyof Settings] !==
                  to.settings[key as keyof Settings],
              )
              .map((key) => [key, to.settings[key as keyof Settings]]),
          ),
        }))
      setProblem('')
    },
    (from, to) => {
      if (replay || trainingBusy) return false
      if (from.dataset !== to.dataset && !editable) return false
      if (from.graph === to.graph) return true
      if (editable) return true
      if (!parameterEditable) return false
      const changed = applyGraphEdit(from.graph, to.graph, graph)
      const topology = (g: Graph) =>
        JSON.stringify({
          ...g,
          nodes: g.nodes.map((n) => ({ ...n, bias: 0 })),
          edges: g.edges.map((e) => ({ ...e, weight: 0 })),
        })
      return topology(changed) === topology(graph)
    },
  )
  const { undo, redo } = history
  function commit(next: Graph) {
    if (!editable && !parameterEditable) return
    try {
      order(next)
      history.record({}, ['graph'])
      applyGraph(next)
    } catch (error) {
      setProblem((error as Error).message)
    }
  }
  function changeTrainingSettings(next: Settings) {
    if (
      editable &&
      next.initialization === 'seeded' &&
      (settings.initialization !== 'seeded' ||
        settings.seed !== next.seed)
    ) {
      try {
        const reset = resetParameters(graph, {
          ...resetDefaults,
          seed: next.seed,
        })
        history.record({}, ['graph', 'settings'])
        applyGraph(reset)
      } catch (error) {
        setProblem((error as Error).message)
        return
      }
    }
    setSettings(next)
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open]') ||
        (e.target as HTMLElement).matches(
          'input, textarea, select, [contenteditable]',
        )
      )
        return
      if (
        (e.ctrlKey || e.metaKey) &&
        ['z', 'y'].includes(e.key.toLowerCase())
      ) {
        e.preventDefault()
        if (e.shiftKey || e.key.toLowerCase() === 'y') redo()
        else undo()
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [undo, redo])
  function insert(kind: Kind, x: number, y: number) {
    if (!editable) return
    const id = crypto.randomUUID()
    const label =
      kind === 'neuron'
        ? 'N' +
          (graph.nodes.filter((n) => n.kind === 'neuron').length + 1)
        : names[kind]
    const next = node(id, kind, label, Math.round(x), Math.round(y), {
      layer: graph.layers?.find((l) => l.kind === 'hidden')?.id,
    })
    commit({ ...graph, nodes: [...graph.nodes, next] })
    setPreference('selected', id)
  }
  function editNode(changes: Partial<GraphNode>) {
    if ((!editable && !parameterEditable) || !chosen) return
    if (!editable && Object.keys(changes).some((key) => key !== 'bias'))
      return
    commit({
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.id === chosen.id ? { ...n, ...changes } : n,
      ),
    })
  }
  function connect(source: string, target: string, previous?: string) {
    if (!editable) return
    const remaining = graph.edges.filter((e) => e.id !== previous)
    const targetNode = graph.nodes.find((n) => n.id === target)
    if (
      ['activation', 'select', 'output'].includes(
        targetNode?.kind ?? '',
      ) &&
      remaining.some((e) => e.target === target)
    ) {
      setProblem('Remove the current input or rewire that connection.')
      return
    }
    const next = edge(
      source,
      target,
      previous && targetNode?.kind === 'neuron'
        ? graph.edges.find((e) => e.id === previous)?.weight
        : 1,
    )
    commit({ ...graph, edges: [...remaining, next] })
  }
  function remove(ids: string[], edges: string[]) {
    if (!editable) return
    ids = [
      ...ids,
      ...graph.nodes
        .filter((n) => ids.includes('layer:' + n.layer))
        .map((n) => n.id),
    ]
    const updated = {
      ...graph,
      layers: graph.layers?.filter(
        (l) => !ids.includes('layer:' + l.id),
      ),
      nodes: graph.nodes.filter((n) => !ids.includes(n.id)),
      edges: graph.edges.filter(
        (e) =>
          !ids.includes(e.source) &&
          !ids.includes(e.target) &&
          !edges.includes(e.id),
      ),
    }
    if (
      updated.nodes.length !== graph.nodes.length ||
      updated.edges.length !== graph.edges.length
    )
      commit(updated)
  }
  function arrange() {
    commit(arrangeLayers(graph))
  }
  async function exportModel(target: 'numpy' | 'torch') {
    try {
      const code = await api<string>('export', { graph, target })
      downloadFile('network-' + target + '.py', code, 'text/x-python')
    } catch (e) {
      setProblem((e as Error).message)
    }
  }
  async function exportCanvas(target: 'svg' | 'png') {
    const element = document.querySelector<HTMLElement>(
      '.canvas .react-flow',
    )
    if (!element) return
    try {
      const { toPng, toSvg } = await import('html-to-image')
      // SVG descendants need their resolved styles in standalone image files.
      const svgStyles = Array.from(
        element.querySelectorAll<SVGElement>(
          'svg path, svg text, svg rect',
        ),
      ).flatMap((node) => {
        const computed = getComputedStyle(node)
        return [
          'fill',
          'stroke',
          'font-size',
          'font-family',
          'font-weight',
          'text-anchor',
        ].map((property) => {
          const before = node.style.getPropertyValue(property)
          const priority = node.style.getPropertyPriority(property)
          const applied = computed.getPropertyValue(property)
          node.style.setProperty(property, applied)
          return { node, property, before, priority, applied }
        })
      })
      try {
        const url = await (target === 'png' ? toPng : toSvg)(element, {
          backgroundColor: getComputedStyle(
            document.documentElement,
          ).getPropertyValue('--ui-surface'),
          filter: (node) =>
            !(
              node instanceof HTMLElement &&
              node.matches('.react-flow__panel')
            ),
        })
        const link = document.createElement('a')
        link.href = url
        link.download = 'network.' + target
        link.click()
      } finally {
        for (const {
          node,
          property,
          before,
          priority,
          applied,
        } of svgStyles) {
          if (node.style.getPropertyValue(property) !== applied)
            continue
          if (before) node.style.setProperty(property, before, priority)
          else node.style.removeProperty(property)
        }
      }
    } catch (e) {
      setProblem((e as Error).message)
    }
  }
  const chosenInputOffset = inputs
    .slice(
      0,
      inputs.findIndex((n) => n.id === chosen?.id),
    )
    .reduce((count, n) => count + n.size, 0)
  const libraryChoice = savedDatasets.find(
    (entry) => entry.id === datasetChoice,
  )
  const selectedFeatureCount =
    libraryChoice?.data.samples[0]?.x.length ?? 0
  function applyInputDataset() {
    if (!editable || !libraryChoice) return
    history.record({}, [
      'graph',
      'dataset',
      'settings',
      'activeDatasetId',
    ])
    if (selectedFeatureCount !== dims) {
      commit(blankNetwork(selectedFeatureCount))
      setPreference('selected', 'x0')
    }
    setDataset(libraryChoice.data)
    setSettings((prior) => ({
      ...prior,
      loss: datasetLoss(libraryChoice.data),
    }))
    setActiveDatasetId(libraryChoice.id)
    setPreference('probe', libraryChoice.data.samples[0].x)
    setStatus('Input dataset selected: ' + libraryChoice.name)
  }
  function saveDataset(name: string, data: Dataset) {
    history.record({}, ['savedDatasets'])
    const id = crypto.randomUUID()
    setSavedDatasets((items) => [...items, { id, name, data }])
    setDatasetChoice(id)
    return id
  }
  function useStudioData(data: Dataset, id = '') {
    if (!editable) {
      setProblem('Stop training before changing the assigned dataset.')
      return
    }
    history.record({}, [
      'graph',
      'dataset',
      'datasetDraft',
      'settings',
      'activeDatasetId',
    ])
    const count = data.samples[0]?.x.length ?? 1
    setDataset(data)
    setSettings((prior) => ({ ...prior, loss: datasetLoss(data) }))
    setActiveDatasetId(id)
    setDatasetChoice(id)
    setDatasetDraft(data)
    setCurrent(undefined)
    setReplay(undefined)
    setTab('Graphs')
    if (count !== dims) {
      commit(blankNetwork(count))
      setPreference('selected', 'x0')
    }
    setPreference('probe', data.samples[0]?.x ?? Array(count).fill(0))
    setStatus('Dataset applied to ' + count + ' input features.')
  }
  const selectedLayer = graph.layers?.find(
    (l) => 'layer:' + l.id === prefs.selected,
  )
  const hiddenLayers =
    graph.layers?.filter((l) => l.kind === 'hidden') ?? []
  const activeLayerId = hiddenLayers.some((l) => l.id === layerChoice)
    ? layerChoice
    : (hiddenLayers[0]?.id ?? '')
  const plotIds = orderedPlots(
    graph.nodes.map((node) => node.id),
    prefs.plotOrder,
  )
  const shown = plotIds
    .map((id) => plots.find((item) => item.node.id === id)!)
    .filter((item) => item && (view === 'all' || view === item.node.id))
  const focusedPlot =
    plots.find((item) => item.node.id === prefs.selected) ??
    plots.at(-1)
  const detailPosition = prefs.plotDetailPosition ?? 'top'
  const learning = chosen && run?.details.trace?.[chosen.id]
  const transfer =
    chosen &&
    ['neuron', 'activation'].includes(chosen.kind) &&
    chosen.activation !== 'softmax'
      ? [
          {
            name: chosen.activation,
            color: colors[0],
            points: Array.from({ length: 81 }, (_, i) => {
              const z = (i - 40) / 8
              return [z, activate([z], chosen.activation)[0]]
            }),
          },
        ]
      : []
  const matrixTargets =
    matrix && tab === 'Data Flow'
      ? graph.nodes.filter((n) => n.kind === 'neuron')
      : []
  const targetIds = new Set(matrixTargets.map((n) => n.id))
  const sourceIds = new Set(
    graph.edges
      .filter((e) => targetIds.has(e.target))
      .map((e) => e.source),
  )
  const matrixSources = graph.nodes.filter((n) => sourceIds.has(n.id))
  const matrixWeights = new Map(
    graph.edges.map((e) => [e.source + ':' + e.target, e.weight]),
  )
  const lastWeight =
    selectedEdge && run?.details.gradients?.weights[selectedEdge.id]
  return (
    <PlotTheme.Provider value={colors}>
      <header className="header">
        <a
          className="brand"
          href="./"
          aria-label="Neuron Playground home"
        >
          <img
            className="brand-icon"
            src={nimbusLogo}
            alt="Nimbus logo"
            width={48}
            height={48}
          />
          <span>
            <strong>Neuron Playground</strong>
            <small
              className={DEMO ? undefined : 'project-title'}
              title={DEMO ? undefined : projectName}
            >
              {DEMO
                ? 'Build a network and see how each signal changes.'
                : projectName}
            </small>
          </span>
        </a>
        <div className="header-actions">
          <PanelMenu layout={dock} set={setDock} local={!DEMO} />
          <button
            className="primary"
            onClick={() => setStudioOpen(true)}
          >
            {DEMO ? 'Dataset presets' : 'Dataset Studio'}
          </button>
          {DEMO ? (
            <button
              className="primary"
              onClick={() => setSuggestion(true)}
            >
              Run locally
            </button>
          ) : (
            <>
              <details className="menu">
                <summary className="button">Export</summary>
                <div className="submenu">
                  <button
                    disabled={!ready}
                    onClick={() =>
                      downloadFile(
                        'neuron-playground.json',
                        JSON.stringify(project, null, 2),
                      )
                    }
                  >
                    Download project
                  </button>
                  <button onClick={() => void exportCanvas('svg')}>
                    Graph SVG
                  </button>
                  <button onClick={() => void exportCanvas('png')}>
                    Graph PNG
                  </button>
                  <button onClick={() => void exportModel('numpy')}>
                    NumPy code
                  </button>
                  <button onClick={() => void exportModel('torch')}>
                    PyTorch code
                  </button>
                </div>
              </details>
              <ProjectMenu
                project={project}
                ready={ready}
                editable={editable}
                open={openProject}
                rename={setProjectName}
                status={setStatus}
                error={setProblem}
                create={(name) => {
                  const next: Project = {
                    version: 1,
                    id: crypto.randomUUID(),
                    name,
                    graph: blankNetwork(2),
                    dataset: {
                      ...emptyDataset,
                      featureNames: ['X1', 'X2'],
                    },
                    datasetDraft: {
                      ...emptyDataset,
                      featureNames: ['X1', 'X2'],
                    },
                    savedDatasets: [],
                    activeDatasetId: '',
                    settings: { ...settingsDefault },
                    runs: [],
                    prefs: {
                      ...initialPrefs,
                      theme: prefs.theme,
                      palette: prefs.palette,
                      dock,
                      tab: 'Graphs',
                      view: 'all',
                    },
                  }
                  openProject(next)
                  return next
                }}
              />
            </>
          )}
          <ThemeSettings
            theme={prefs.theme}
            palette={prefs.palette ?? 'violet'}
            change={(key, value) => {
              appearanceEdited.current = true
              setPreference(key, value)
            }}
          />
        </div>
      </header>
      {suggestion && (
        <section className="local-instructions panel">
          <button
            aria-label="Close setup instructions"
            onClick={() => setSuggestion(false)}
          >
            ×
          </button>
          <h2>Run locally</h2>
          <p>
            Clone the Neuron Playground repository. Install Node.js and
            uv, then run these commands from the clone.
          </p>
          <pre>
            uv run --no-sync python scripts/setup.py{'\n'}uv run --extra
            cpu python scripts/start.py
          </pre>
          {import.meta.env.VITE_REPOSITORY && (
            <a
              href={
                import.meta.env.VITE_REPOSITORY +
                '/blob/main/README.md#run-locally'
              }
            >
              Open setup guide
            </a>
          )}
        </section>
      )}
      {status && (
        <p className="announcement" role="status">
          <span>{status}</span>
          <button
            aria-label="Dismiss message"
            onClick={() => setStatus('')}
          >
            ×
          </button>
        </p>
      )}
      {problem && (
        <p className="error global-error" role="alert">
          {problem}
          <button
            aria-label="Dismiss error"
            onClick={() => setProblem('')}
          >
            ×
          </button>
        </p>
      )}
      {resetOpen && (
        <ResetWeights
          graph={graph}
          selected={prefs.selected}
          seed={settings.seed}
          close={() => setResetOpen(false)}
          apply={(options) => {
            const next = resetParameters(graph, options)
            history.record({}, ['graph', 'settings'])
            applyGraph(next)
            setSettings((prior) => ({
              ...prior,
              initialization: 'graph',
            }))
          }}
        />
      )}
      {studioOpen && ready && (
        <Suspense
          fallback={
            <div className="modal-loading" role="status">
              Opening dataset tools…
            </div>
          }
        >
          {Studio && (
            <Studio
              networkWidth={dims}
              data={datasetDraft}
              set={(data, record = true) => {
                if (record) history.record({}, ['datasetDraft'])
                setDatasetDraft(data)
              }}
              history={{
                ...history,
                record: (before) =>
                  history.record({ datasetDraft: before }, [
                    'datasetDraft',
                  ]),
              }}
              saved={savedDatasets}
              onSave={saveDataset}
              onUse={useStudioData}
              close={() => setStudioOpen(false)}
              theme={prefs.theme}
            />
          )}
          {PresetDialog && (
            <PresetDialog
              use={useStudioData}
              close={() => setStudioOpen(false)}
              theme={prefs.theme}
            />
          )}
        </Suspense>
      )}
      <Workspace
        layout={dock}
        set={setDock}
        local={!DEMO}
        tools={
          <>
            {' '}
            <section
              className="layer-tools"
              aria-label="Layer controls"
            >
              <details className="menu network-presets">
                <summary className="button">Network presets</summary>
                <div className="submenu">
                  <small>Replace the network. Keep the current dataset.</small>
                  {[
                    ['single', 'Single neuron'],
                    ['single-relu', 'Single neuron · ReLU'],
                    ['series', 'Two neurons in series'],
                    ['parallel', 'Two neurons in parallel'],
                    ['absolute', 'V-shape · ReLU pair'],
                    ['piecewise', 'Piecewise linear'],
                    ['mlp', 'MLP · two hidden layers'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      disabled={!editable}
                      onClick={(event) => {
                        commit(networkPreset(key, dims || 1))
                        event.currentTarget.closest('details')?.removeAttribute('open')
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </details>
              <label>
                Neurons in new layer
                <NumberInput
                  aria-label="Neurons in new layer"
                  type="number"
                  min={1}
                  max={16}
                  value={layerCount}
                  onChange={(e) =>
                    setLayerCount(e.target.valueAsNumber)
                  }
                />
              </label>
              <button
                disabled={!editable}
                onClick={() => {
                  try {
                    commit(addLayer(graph, layerCount))
                  } catch (e) {
                    setProblem((e as Error).message)
                  }
                }}
              >
                Add layer
              </button>
              <label>
                Hidden layer
                <select
                  aria-label="Hidden layer"
                  value={activeLayerId}
                  onChange={(e) => setLayerChoice(e.target.value)}
                >
                  {hiddenLayers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={!editable || !hiddenLayers.length}
                onClick={() => {
                  try {
                    commit(addNeuron(graph, activeLayerId))
                  } catch (e) {
                    setProblem((e as Error).message)
                  }
                }}
              >
                Add neuron
              </button>
              <button
                disabled={!editable}
                onClick={() => commit(blankNetwork(dims || 1))}
              >
                Reset network
              </button>
              <button
                disabled={!editable && !parameterEditable}
                onClick={() => setResetOpen(true)}
              >
                Reset weights
              </button>
              <button
                disabled={!history.canUndo}
                onClick={undo}
                title="Undo dataset or network edit (Ctrl+Z)"
              >
                Undo
              </button>
              <button
                disabled={!history.canRedo}
                onClick={redo}
                title="Redo dataset or network edit (Ctrl+Shift+Z or Ctrl+Y)"
              >
                Redo
              </button>
              <span className="dataset-summary">
                {dataset.samples.length} points · {dims} features
              </span>
            </section>
          </>
        }
        panels={{
          network: (
            <Canvas
              graph={graph}
              maps={dims >= 2 ? nodeMaps : undefined}
              selected={prefs.selected}
              locked={!editable}
              select={(id) => setPreference('selected', id)}
              connect={connect}
              drop={insert}
              remove={remove}
              layout={arrange}
              move={(positions) => {
                if (!editable) return
                const nodes = graph.nodes.map((n) => {
                  const position = positions.get(n.id)
                  return position &&
                    (position.x !== n.x || position.y !== n.y)
                    ? { ...n, ...position }
                    : n
                })
                if (nodes.some((n, i) => n !== graph.nodes[i])) {
                  commit({ ...graph, nodes })
                }
              }}
            />
          ),
          graphs: (
            <section
              className="lower panel"
              aria-label="Graph workspace"
            >
              <div className="lower-toolbar">
                <nav aria-label="Workspace views" className="tabs">
                  {(['Graphs', 'Data Flow', 'Values'] as Tab[]).map(
                    (key) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={tab === key}
                        onClick={() => setTab(key)}
                      >
                        {key}
                      </button>
                    ),
                  )}
                </nav>
                {tab === 'Graphs' && (
                  <label className="plot-position-control">
                    Selected plot position
                    <select
                      aria-label="Selected plot position"
                      value={detailPosition}
                      onChange={(event) =>
                        setPreference(
                          'plotDetailPosition',
                          event.target.value as 'top' | 'bottom',
                        )
                      }
                    >
                      <option value="top">Above micro graphs</option>
                      <option value="bottom">Below micro graphs</option>
                    </select>
                  </label>
                )}
                {tab === 'Graphs' && dims === 1 && (
                  <div className="plot-options">
                    <select
                      aria-label="Plot selection"
                      value={view}
                      onChange={(e) => {
                        setView(e.target.value)
                        if (e.target.value !== 'all')
                          setPreference('selected', e.target.value)
                      }}
                    >
                      <option value="all">All nodes</option>
                      {graph.nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </select>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={prefs.grid}
                        onChange={(e) =>
                          setPreference('grid', e.target.checked)
                        }
                      />
                      Grid
                    </label>
                  </div>
                )}
              </div>
              {tab === 'Graphs' && dims >= 3 && (
                <Suspense fallback={<p>Opening feature plot…</p>}>
                  <Spatial
                    graph={model}
                    data={dataset}
                    settings={current?.settings ?? settings}
                    pick={(point) => {
                      selectItem(
                        graph.nodes.find((n) => n.kind === 'output')
                          ?.id ?? prefs.selected,
                      )
                      setPreference('probe', point)
                    }}
                    split={split}
                    theme={prefs.theme}
                  />
                </Suspense>
              )}
              <div hidden={tab !== 'Graphs'}>
                {Signals2D && dims >= 2 && (
                  <Suspense
                    fallback={
                      <p role="status">Opening 2D node maps…</p>
                    }
                  >
                    <Signals2D
                      graph={model}
                      dataset={current?.dataset ?? dataset}
                      selected={prefs.selected}
                      select={(id) => setPreference('selected', id)}
                      probe={features}
                      pick={(point) => setPreference('probe', point)}
                      split={split}
                      theme={prefs.theme}
                      plotOrder={plotIds}
                      onPlotOrder={(ids) =>
                        setPreference('plotOrder', ids)
                      }
                      detailPosition={detailPosition}
                      onMaps={setNodeMaps}
                    />
                  </Suspense>
                )}
              </div>
              {run &&
                ((probeResult && probeResult.model !== model) ||
                  (curveResult && curveResult.model !== model)) && (
                  <p role="status" className="muted">
                    Updating values from the latest training step…
                  </p>
                )}
              {plotError && (
                <p className="notice" role="status">
                  {plotError}
                </p>
              )}
              {!validDomain && tab === 'Graphs' && (
                <p className="notice">
                  Set a valid input range and 2–1,001 plot samples.
                </p>
              )}
              {tab === 'Graphs' && (
                <>
                  {dims === 1 && (
                    <div
                      className="node-plot-stack"
                      data-detail-position={detailPosition}
                    >
                      {focusedPlot && (
                        <article
                          className="selected-node-plot panel"
                          aria-label="Selected node plot"
                        >
                          <h3>{focusedPlot.node.name} · output</h3>
                          <Chart
                            series={focusedPlot.series}
                            probe={features[0]}
                            label="Selected node signal"
                            onProbe={(x) => {
                              selectItem(focusedPlot.node.id)
                              changeProbe(0, x)
                            }}
                            grid={prefs.grid}
                            xLabel="Input x"
                          />
                        </article>
                      )}
                      <div
                        className="signal-strip"
                        aria-label="Individual signals"
                      >
                        {shown.map((p) => (
                          <article
                            key={p.node.id}
                            data-plot-id={p.node.id}
                            {...plotDrop(p.node.id, plotIds, (ids) =>
                              setPreference('plotOrder', ids),
                            )}
                            className={
                              'signal-card' +
                              (p.node.id === prefs.selected
                                ? ' selected'
                                : '')
                            }
                          >
                            <MicroPlotControls
                              id={p.node.id}
                              name={p.node.name}
                              ids={plotIds}
                              update={(ids) =>
                                setPreference('plotOrder', ids)
                              }
                            />
                            <button
                              title={'Inspect ' + p.node.name}
                              onClick={() =>
                                setPreference('selected', p.node.id)
                              }
                            >
                              <span style={{ color: p.color }}>●</span>{' '}
                              {p.node.name}{' '}
                              <small>{names[p.node.kind]}</small>
                            </button>
                            <Chart
                              series={p.series}
                              probe={features[0]}
                              label={p.node.name + ' signal'}
                              onProbe={(x) => {
                                selectItem(p.node.id)
                                changeProbe(0, x)
                              }}
                              compact
                              grid={prefs.grid}
                              xLabel={
                                'Input x' +
                                (prefs.units
                                  ? ' (' + prefs.units + ')'
                                  : '')
                              }
                            />
                            <code>
                              {formula(
                                graph.nodes.find(
                                  (n) => n.id === p.node.id,
                                )!,
                              )}
                            </code>
                          </article>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
              {tab === 'Data Flow' && (
                <section className="studio">
                  <div className="section-heading">
                    <h3>Connections</h3>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={matrix}
                        onChange={(e) => setMatrix(e.target.checked)}
                      />
                      Show weight matrix
                    </label>
                  </div>
                  <fieldset disabled={!editable}>
                    <legend>Connect nodes</legend>
                    <div className="form-row">
                      <label>
                        From
                        <select
                          value={connecting}
                          onChange={(e) =>
                            setConnecting(e.target.value)
                          }
                        >
                          <option value="">Select source</option>
                          {graph.nodes
                            .filter((n) => n.kind !== 'output')
                            .map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        To
                        <select
                          value={to}
                          onChange={(e) => setTo(e.target.value)}
                        >
                          <option value="">Select target</option>
                          {graph.nodes
                            .filter(
                              (n) =>
                                !['input', 'constant'].includes(
                                  n.kind,
                                ) && n.id !== connecting,
                            )
                            .map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button
                        className="primary"
                        disabled={!connecting || !to}
                        onClick={() => connect(connecting, to)}
                      >
                        Connect
                      </button>
                    </div>
                  </fieldset>
                  {matrix && (
                    <div
                      className="table-wrap"
                      tabIndex={0}
                      aria-label="Weight matrix"
                    >
                      <table>
                        <thead>
                          <tr>
                            <th>Target / source</th>
                            {matrixSources.map((n) => (
                              <th key={n.id}>{n.name}</th>
                            ))}
                            <th>Bias</th>
                          </tr>
                        </thead>
                        <tbody>
                          {matrixTargets.map((n) => (
                            <tr key={n.id}>
                              <th>{n.name}</th>
                              {matrixSources.map((source) => {
                                const weight = matrixWeights.get(
                                  source.id + ':' + n.id,
                                )
                                return (
                                  <td key={source.id}>
                                    {weight !== undefined
                                      ? format(weight)
                                      : '—'}
                                  </td>
                                )
                              })}
                              <td>{format(n.bias)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div
                    className="table-wrap connection-table"
                    role="region"
                    aria-label="Connections table"
                    tabIndex={0}
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>Source</th>
                          <th>Target</th>
                          <th>Width</th>
                          <th>Weight</th>
                          {run && <th>Gradient</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {graph.edges.map((e) => (
                          <tr key={e.id}>
                            <td>
                              <button
                                className="text-button"
                                onClick={() =>
                                  setPreference('selected', e.id)
                                }
                              >
                                {
                                  graph.nodes.find(
                                    (n) => n.id === e.source,
                                  )?.name
                                }
                              </button>
                            </td>
                            <td>
                              {
                                graph.nodes.find(
                                  (n) => n.id === e.target,
                                )?.name
                              }
                            </td>
                            <td>{probe[e.source]?.a.length ?? '—'}</td>
                            <td>
                              {graph.nodes.find(
                                (n) => n.id === e.target,
                              )?.kind === 'neuron'
                                ? format(e.weight)
                                : '—'}
                            </td>
                            {run && (
                              <td>
                                {!replay &&
                                run?.details.gradients?.weights[
                                  e.id
                                ] !== undefined
                                  ? format(
                                      run.details.gradients.weights[
                                        e.id
                                      ],
                                    )
                                  : '—'}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
              {tab === 'Values' && (
                <section className="studio">
                  <h3>Node values at the input probe</h3>
                  <div
                    className="table-wrap values-table"
                    role="region"
                    aria-label="Node values table"
                    tabIndex={0}
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>Node</th>
                          <th>Formula</th>
                          <th>Pre-activation</th>
                          <th>Output</th>
                          {run && (
                            <th>Output gradient · batch sample 1</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {graph.nodes.map((n) => (
                          <tr key={n.id}>
                            <td>
                              <button
                                className="text-button"
                                onClick={() =>
                                  setPreference('selected', n.id)
                                }
                              >
                                {n.name}
                              </button>
                            </td>
                            <td>{formula(n)}</td>
                            <td>{fmt(probe[n.id]?.z)}</td>
                            <td>{fmt(probe[n.id]?.a)}</td>
                            {run && (
                              <td>
                                {fmt(
                                  !replay
                                    ? run?.details.trace?.[n.id]
                                        ?.da?.[0]
                                    : undefined,
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </section>
          ),
          inspector: (
            <aside
              ref={inspector}
              className="inspector panel"
              aria-label="Inspector"
            >
              <div className="section-heading">
                <h2>
                  {chosen && (
                    <span className="node-symbol" aria-hidden="true">
                      {symbols[chosen.kind]}
                    </span>
                  )}
                  {selectedLayer?.name ??
                    chosen?.name ??
                    (selectedEdge
                      ? 'Connection'
                      : 'Select a node or layer')}
                </h2>
                {prefs.selected && (
                  <button
                    aria-label="Clear selection"
                    onClick={() => setPreference('selected', '')}
                  >
                    ×
                  </button>
                )}
              </div>
              {selectedLayer && (
                <LayerInspector
                  key={selectedLayer.id}
                  graph={graph}
                  layer={selectedLayer}
                  editable={editable}
                  parameterEditable={parameterEditable}
                  commit={commit}
                  select={(id) => setPreference('selected', id)}
                />
              )}
              {chosen && (
                <>
                  <fieldset
                    className={'node-fields fields-' + chosen.kind}
                    disabled={
                      !editable &&
                      !(parameterEditable && chosen.kind === 'neuron')
                    }
                  >
                    <label className="field-name">
                      Node name
                      <input
                        disabled={!editable}
                        key={chosen.id + chosen.name}
                        defaultValue={chosen.name}
                        maxLength={80}
                        onBlur={(e) => {
                          if (
                            e.target.value.trim() &&
                            e.target.value !== chosen.name
                          )
                            editNode({ name: e.target.value.trim() })
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                        }}
                      />
                    </label>
                    {['neuron', 'activation'].includes(chosen.kind) && (
                      <label>
                        Activation
                        <select
                          aria-label="Activation"
                          disabled={!editable}
                          value={chosen.activation}
                          onChange={(e) =>
                            editNode({
                              activation: e.target
                                .value as GraphNode['activation'],
                            })
                          }
                        >
                          {activations
                            .filter((a) => true)
                            .map((a) => (
                              <option key={a} value={a}>
                                {a === 'linear'
                                  ? 'None'
                                  : a === 'zero'
                                    ? 'Zero'
                                    : a.replaceAll('_', ' ')}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    {chosen.kind === 'neuron' && (
                      <>
                        {graph.edges
                          .filter((e) => e.target === chosen.id)
                          .map((e) => (
                            <label key={e.id}>
                              Weight from{' '}
                              {
                                graph.nodes.find(
                                  (n) => n.id === e.source,
                                )?.name
                              }
                              <NumberInput
                                aria-label={
                                  'Weight from ' +
                                  graph.nodes.find(
                                    (n) => n.id === e.source,
                                  )?.name
                                }
                                type="number"
                                step="0.1"
                                value={e.weight}
                                onChange={(event) => {
                                  if (
                                    Number.isFinite(
                                      event.target.valueAsNumber,
                                    )
                                  )
                                    commit({
                                      ...graph,
                                      edges: graph.edges.map((prior) =>
                                        prior.id === e.id
                                          ? {
                                              ...prior,
                                              weight:
                                                event.target
                                                  .valueAsNumber,
                                            }
                                          : prior,
                                      ),
                                    })
                                }}
                              />
                              <button
                                disabled={!editable}
                                className="disconnect-button"
                                type="button"
                                aria-label={
                                  'Disconnect ' +
                                  graph.nodes.find(
                                    (n) => n.id === e.source,
                                  )?.name
                                }
                                onClick={() => remove([], [e.id])}
                              >
                                Disconnect
                              </button>
                            </label>
                          ))}
                        <label>
                          Bias
                          <NumberInput
                            type="number"
                            step="0.1"
                            aria-label="Bias"
                            value={chosen.bias}
                            onChange={(e) => {
                              if (
                                Number.isFinite(e.target.valueAsNumber)
                              )
                                editNode({
                                  bias: e.target.valueAsNumber,
                                })
                            }}
                          />
                          <input
                            type="range"
                            aria-label="Adjust bias"
                            min={Math.min(-4, chosen.bias)}
                            max={Math.max(4, chosen.bias)}
                            step={0.05}
                            value={chosen.bias}
                            onChange={(e) =>
                              editNode({ bias: e.target.valueAsNumber })
                            }
                          />
                        </label>
                      </>
                    )}
                    {!DEMO && chosen.kind === 'input' && (
                      <section
                        className="input-binding"
                        aria-label="Input data binding"
                      >
                        <label className="field-dataset">
                          Input dataset
                          <select
                            aria-label="Input dataset"
                            value={datasetChoice}
                            onChange={(e) =>
                              setDatasetChoice(e.target.value)
                            }
                          >
                            <option value="">
                              Choose saved points
                            </option>
                            {savedDatasets.map((entry) => (
                              <option key={entry.id} value={entry.id}>
                                {entry.name} ·{' '}
                                {entry.data.samples[0].x.length}{' '}
                                features
                              </option>
                            ))}
                          </select>
                        </label>
                        <p className="muted binding-active">
                          Active:{' '}
                          {savedDatasets.find(
                            (entry) => entry.id === activeDatasetId,
                          )?.name ?? 'Current input points'}{' '}
                          ({dataset.samples.length} points).
                        </p>
                        <button
                          className="binding-apply"
                          disabled={
                            !libraryChoice ||
                            (selectedFeatureCount !== dims &&
                              selectedFeatureCount > 32)
                          }
                          onClick={applyInputDataset}
                        >
                          {libraryChoice &&
                          selectedFeatureCount !== dims
                            ? 'Load a ' +
                              selectedFeatureCount +
                              '-input network and use dataset'
                            : 'Use dataset'}
                        </button>
                        <InputRowPicker
                          samples={dataset.samples}
                          features={features}
                          pick={(row) => setPreference('probe', row)}
                        />
                        {chosen.size === 1 && (
                          <label className="field-value">
                            Input value
                            <NumberInput
                              type="number"
                              step="any"
                              value={features[chosenInputOffset] ?? 0}
                              onChange={(e) =>
                                changeProbe(
                                  chosenInputOffset,
                                  e.target.valueAsNumber,
                                )
                              }
                            />
                          </label>
                        )}
                        <button
                          className="binding-edit"
                          onClick={() => setStudioOpen(true)}
                        >
                          Open Dataset Studio
                        </button>
                        <p className="muted binding-hint">
                          Reads feature {chosenInputOffset + 1}
                          {chosen.size > 1
                            ? ' through ' +
                              (chosenInputOffset + chosen.size)
                            : ''}{' '}
                          from each row.
                        </p>
                      </section>
                    )}
                    {chosen.kind === 'constant' && (
                      <label>
                        Constant
                        <NumberInput
                          type="number"
                          step="any"
                          value={chosen.value}
                          onChange={(e) => {
                            if (Number.isFinite(e.target.valueAsNumber))
                              editNode({
                                value: e.target.valueAsNumber,
                              })
                          }}
                        />
                      </label>
                    )}
                    {chosen.kind === 'select' && (
                      <label>
                        Feature number
                        <NumberInput
                          type="number"
                          min={1}
                          max={256}
                          value={chosen.index + 1}
                          onChange={(e) => {
                            if (
                              Number.isInteger(e.target.valueAsNumber)
                            )
                              editNode({
                                index: e.target.valueAsNumber - 1,
                              })
                          }}
                        />
                      </label>
                    )}
                    {!['input', 'output'].includes(chosen.kind) && (
                      <button
                        disabled={!editable}
                        className="duplicate-node"
                        onClick={() => {
                          const id = crypto.randomUUID()
                          commit({
                            ...graph,
                            edges: [
                              ...graph.edges,
                              ...graph.edges
                                .filter(
                                  (e) =>
                                    e.target === chosen.id ||
                                    (e.source === chosen.id &&
                                      [
                                        'neuron',
                                        'add',
                                        'multiply',
                                        'concat',
                                      ].includes(
                                        graph.nodes.find(
                                          (n) => n.id === e.target,
                                        )!.kind,
                                      )),
                                )
                                .map((e) => ({
                                  ...e,
                                  id: crypto.randomUUID(),
                                  source:
                                    e.source === chosen.id
                                      ? id
                                      : e.source,
                                  target:
                                    e.target === chosen.id
                                      ? id
                                      : e.target,
                                })),
                            ],
                            nodes: [
                              ...graph.nodes,
                              {
                                ...chosen,
                                id,
                                name:
                                  chosen.name.slice(0, 75) + ' copy',
                                x: chosen.x + 44,
                                y: chosen.y + 80,
                              },
                            ],
                          })
                          setPreference('selected', id)
                        }}
                      >
                        Duplicate node
                      </button>
                    )}
                  </fieldset>
                  <section className="readout">
                    <h3>At the input probe</h3>
                    <code>{formula(chosen)}</code>
                    <dl>
                      <dt>Pre-activation</dt>
                      <dd>{fmt(probe[chosen.id]?.z)}</dd>
                      <dt>Output</dt>
                      <dd>{fmt(probe[chosen.id]?.a)}</dd>
                      {probe[chosen.id] &&
                        ['neuron', 'activation'].includes(
                          chosen.kind,
                        ) && (
                          <>
                            <dt>
                              {chosen.activation === 'softmax'
                                ? 'Jacobian diagonal'
                                : 'Activation derivative'}
                            </dt>
                            <dd>
                              {fmt(
                                activationDerivative(
                                  probe[chosen.id].z,
                                  chosen.activation,
                                ),
                              )}
                            </dd>
                          </>
                        )}
                      {probe[chosen.id]?.terms?.map((term, i) => (
                        <div key={i}>
                          <dt>Weighted term {i + 1}</dt>
                          <dd>{fmt(term)}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                  {transfer.length > 0 && (
                    <section className="readout transfer-readout">
                      <h3>Local transfer function</h3>
                      <Chart
                        series={transfer}
                        label="Activation against pre-activation z"
                        xLabel="Pre-activation z"
                        compact
                        probe={probe[chosen.id]?.z[0]}
                      />
                    </section>
                  )}
                  {learning && !replay && (
                    <section className="readout">
                      <h3>First sample in the training batch</h3>
                      <dl>
                        <dt>Pre-activation gradient</dt>
                        <dd>{fmt(learning.dz?.[0])}</dd>
                        <dt>Output gradient</dt>
                        <dd>{fmt(learning.da?.[0])}</dd>
                        <dt>Bias gradient</dt>
                        <dd>
                          {run?.details.gradients?.biases[chosen.id] ===
                          undefined
                            ? '—'
                            : format(
                                run.details.gradients.biases[chosen.id],
                              )}
                        </dd>
                        {run?.details.before &&
                          run.details.after &&
                          chosen.kind === 'neuron' && (
                            <>
                              <dt>Bias update</dt>
                              <dd>
                                {format(
                                  run.details.before.nodes.find(
                                    (n) => n.id === chosen.id,
                                  )!.bias,
                                )}{' '}
                                →{' '}
                                {format(
                                  run.details.after.nodes.find(
                                    (n) => n.id === chosen.id,
                                  )!.bias,
                                )}
                              </dd>
                            </>
                          )}
                      </dl>
                    </section>
                  )}
                </>
              )}
              {selectedEdge && (
                <>
                  <button
                    disabled={!editable}
                    onClick={() => remove([], [selectedEdge.id])}
                  >
                    Disconnect edge
                  </button>
                  <h3>
                    {
                      graph.nodes.find(
                        (n) => n.id === selectedEdge.source,
                      )?.name
                    }{' '}
                    →{' '}
                    {
                      graph.nodes.find(
                        (n) => n.id === selectedEdge.target,
                      )?.name
                    }
                  </h3>
                  <fieldset disabled={!editable && !parameterEditable}>
                    {graph.nodes.find(
                      (n) => n.id === selectedEdge.target,
                    )?.kind === 'neuron' && (
                      <label>
                        Weight
                        <NumberInput
                          type="number"
                          step="0.1"
                          value={selectedEdge.weight}
                          onChange={(e) => {
                            if (Number.isFinite(e.target.valueAsNumber))
                              commit({
                                ...graph,
                                edges: graph.edges.map((item) =>
                                  item.id === selectedEdge.id
                                    ? {
                                        ...item,
                                        weight: e.target.valueAsNumber,
                                      }
                                    : item,
                                ),
                              })
                          }}
                        />
                      </label>
                    )}
                    <label>
                      New target
                      <select
                        disabled={!editable}
                        value={rewire}
                        onChange={(e) => setRewire(e.target.value)}
                      >
                        <option value="">Select node</option>
                        {graph.nodes
                          .filter(
                            (n) =>
                              n.id !== selectedEdge.source &&
                              !['input', 'constant'].includes(n.kind),
                          )
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      disabled={!editable || !rewire}
                      onClick={() => {
                        connect(
                          selectedEdge.source,
                          rewire,
                          selectedEdge.id,
                        )
                        setRewire('')
                      }}
                    >
                      Rewire
                    </button>
                  </fieldset>
                  {!replay && lastWeight !== undefined && (
                    <p>Weight gradient · {format(lastWeight)}</p>
                  )}
                  {!replay &&
                    run?.details.before &&
                    run.details.after && (
                      <p>
                        Weight update ·{' '}
                        {format(
                          run.details.before.edges.find(
                            (e) => e.id === selectedEdge.id,
                          )!.weight,
                        )}{' '}
                        →{' '}
                        {format(
                          run.details.after.edges.find(
                            (e) => e.id === selectedEdge.id,
                          )!.weight,
                        )}
                      </p>
                    )}
                </>
              )}
              {!chosen && !selectedEdge && !selectedLayer && (
                <p className="muted">
                  Select a node or connection to inspect its values.
                </p>
              )}
            </aside>
          ),
          evaluate: (
            <section
              className="probe panel evaluate-panel"
              aria-label="Input probe"
            >
              {dims > 0 && (
                <InputRowPicker
                  showTarget
                  samples={(current?.dataset ?? dataset).samples}
                  features={features}
                  pick={(row) => setPreference('probe', row)}
                />
              )}
              {features.map((value, i) => (
                <div className="probe-input" key={i}>
                  <label>
                    {dims === 1 ? 'Input x' : 'Feature ' + (i + 1)}
                    <NumberInput
                      type="number"
                      step="any"
                      value={value}
                      onChange={(e) =>
                        changeProbe(i, e.target.valueAsNumber)
                      }
                    />
                  </label>
                  {validDomain && (
                    <input
                      type="range"
                      aria-label={'Adjust input ' + (i + 1)}
                      min={lo}
                      max={hi}
                      step={(hi - lo) / 500}
                      value={value}
                      onChange={(e) =>
                        changeProbe(i, e.target.valueAsNumber)
                      }
                    />
                  )}
                </div>
              ))}
              {dims === 1 && (
                <details>
                  <summary>Plot domain</summary>
                  <div className="form-row domain-fields">
                    <label>
                      Minimum
                      <NumberInput
                        type="number"
                        step="any"
                        value={lo}
                        onChange={(e) =>
                          setPreference('domain', [
                            e.target.valueAsNumber,
                            hi,
                          ])
                        }
                      />
                    </label>
                    <label>
                      Maximum
                      <NumberInput
                        type="number"
                        step="any"
                        value={hi}
                        onChange={(e) =>
                          setPreference('domain', [
                            lo,
                            e.target.valueAsNumber,
                          ])
                        }
                      />
                    </label>
                    <label>
                      Samples
                      <NumberInput
                        type="number"
                        min={2}
                        max={1001}
                        value={prefs.samples}
                        onChange={(e) =>
                          setPreference(
                            'samples',
                            e.target.valueAsNumber,
                          )
                        }
                      />
                    </label>
                    <label>
                      X-axis units
                      <input
                        value={prefs.units}
                        maxLength={30}
                        onChange={(e) =>
                          setPreference('units', e.target.value)
                        }
                      />
                    </label>
                  </div>
                </details>
              )}
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Node</th>
                      <th>Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {graph.nodes.map((n) => (
                      <tr key={n.id}>
                        <td>
                          <button
                            className="text-button"
                            onClick={() =>
                              setPreference('selected', n.id)
                            }
                          >
                            {n.name}
                          </button>
                        </td>
                        <td data-testid={'value-' + n.id}>
                          {fmt(probe[n.id]?.a)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ),
          training: (
            <>
              {' '}
              {Training && (
                <Suspense
                  fallback={
                    <p className="training-card panel">
                      Opening training…
                    </p>
                  }
                >
                  <Training
                    docked
                    graph={graph}
                    dataset={dataset}
                    settings={settings}
                    current={current}
                    onSettings={changeTrainingSettings}
                    onReset={() => setResetOpen(true)}
                    onRun={setCurrent}
                    busy={trainingBusy}
                    setBusy={setTrainingBusy}
                    dirty={parameterDirty}
                    ready={ready}
                    beforeAction={async () => {
                      if (!current || !parameterDirty) return
                      const updated = await api<Run>(
                        'runs/' + current.run.id + '/parameters',
                        pendingParameters.current,
                      )
                      setCurrent({ ...current, run: updated })
                      pendingParameters.current = {
                        weights: {},
                        biases: {},
                      }
                      setParameterDirty(false)
                    }}
                    onFinish={(session) => {
                      setDesign(session.run.graph)
                      setSettings((prior) => ({
                        ...prior,
                        initialization: 'graph',
                      }))
                      setRuns((items) =>
                        [
                          session,
                          ...items.filter(
                            (item) => item.run.id !== session.run.id,
                          ),
                        ].slice(0, 20),
                      )
                      setCurrent(undefined)
                      setReplay(undefined)
                      pendingParameters.current = {
                        weights: {},
                        biases: {},
                      }
                      setParameterDirty(false)
                      setStatus(
                        'Learned weights and biases are ready for editing.',
                      )
                    }}
                  />
                </Suspense>
              )}
            </>
          ),
        }}
      />
    </PlotTheme.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <ReactFlowProvider>
    <App />
  </ReactFlowProvider>,
)
