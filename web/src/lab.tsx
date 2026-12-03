import { adaptiveStep } from './wheel-controls.ts'
import { useEffect, useState } from 'react'
import { api } from './api.ts'
import type { Checkpoint, Dataset, Run, Settings } from './api.ts'
import { Chart, downloadFile, format, palette } from './charts.tsx'
import type { Series } from './charts.tsx'
import type { Graph } from './graph.ts'
import { Landscape } from './landscape.tsx'
import { Spatial } from './spatial.tsx'

export type SavedRun = { run: Run; dataset: Dataset; settings: Settings }
export type LabTab =
  'Dataset Studio' | 'Training' | 'Spatial plots' | 'Experiments'
type Props = {
  tab: LabTab
  graph: Graph
  dataset: Dataset
  settings: Settings
  current?: SavedRun
  runs: SavedRun[]
  theme: string
  replay?: Checkpoint
  setReplay: (checkpoint: Checkpoint | undefined) => void
  onDataset: (data: Dataset) => void
  onSettings: (settings: Settings) => void
  onRun: (session: SavedRun) => void
  clearRun: () => void
  onGraph: (graph: Graph) => void
  onSaveRun: (session: SavedRun) => void
}
export function Lab({
  tab,
  graph,
  dataset,
  settings,
  current,
  runs,
  theme,
  replay,
  setReplay,
  onDataset,
  onSettings,
  onRun,
  clearRun,
  onGraph,
  onSaveRun,
}: Props) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState<{
    cuda: boolean
    name: string | null
    default: string
  }>()
  const [test, setTest] = useState<number | null>(null)
  const [compare, setCompare] = useState<string[]>([])
  const [trajectory, setTrajectory] = useState('')
  const [testPending, setTestPending] = useState(false)
  const run = current?.run
  const locked = run?.status === 'running' || run?.status === 'paused'
  useEffect(() => {
    const controller = new AbortController()
    api<typeof ready>('devices', undefined, controller.signal)
      .then(setReady)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    setTest(null)
  }, [run?.id])
  async function create(checkpoint?: Checkpoint, source?: SavedRun) {
    const data = source?.dataset ?? dataset
    const configuration = source
      ? { ...source.settings, device: settings.device }
      : settings
    await action(async () => {
      const result = await api<Run>('runs', {
        graph: checkpoint?.graph ?? graph,
        dataset: data,
        settings: configuration,
        checkpoint,
      })
      setReplay(undefined)
      onDataset(data)
      onSettings(configuration)
      onRun({ run: result, dataset: data, settings: configuration })
    })
  }
  async function action(work: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await work()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function control(name: string) {
    if (!current) return
    await action(async () => {
      await api('runs/' + current.run.id + '/control', { action: name })
      await new Promise((resolve) => setTimeout(resolve, 130))
      const next = await api<Run>('runs/' + current.run.id)
      onRun({ ...current, run: next })
    })
  }
  const selectedRuns = runs.filter((s) => compare.includes(s.run.id))
  const compared: Series[] = selectedRuns.flatMap(({ run: r }, i) => [
    {
      name: 'Run ' + r.id.slice(0, 6) + ' training',
      color: palette[i % palette.length],
      points: r.metrics.map((m) => [m.epoch, m.training]),
    },
    {
      name: 'Run ' + r.id.slice(0, 6) + ' validation',
      color: palette[i % palette.length],
      dashed: true,
      points: r.metrics.map((m) => [m.epoch, m.validation]),
    },
  ])
  const output = (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {run?.error && (
        <p className="error" role="alert">
          {run.error}
        </p>
      )}
      {tab === 'Spatial plots' && (
        <Spatial
          graph={graph}
          data={current?.dataset ?? dataset}
          settings={current?.settings ?? settings}
          split={run?.split}
          theme={theme}
        />
      )}
      {tab === 'Training' && (
        <section className="studio" aria-label="Training">
          <fieldset disabled={locked || busy}>
            <legend>Configure a run</legend>
            <div className="form-row">
              <label>
                Loss
                <select
                  value={settings.loss}
                  onChange={(e) =>
                    onSettings({
                      ...settings,
                      loss: e.target.value as Settings['loss'],
                    })
                  }
                >
                  <option value="mse">Mean squared error</option>
                  <option value="mae">Mean absolute error</option>
                  <option value="binary">Binary cross entropy</option>
                  <option value="multiclass">Multiclass cross entropy</option>
                </select>
              </label>
              <label>
                Optimizer
                <select
                  value={settings.optimizer}
                  onChange={(e) =>
                    onSettings({
                      ...settings,
                      optimizer: e.target.value as Settings['optimizer'],
                    })
                  }
                >
                  <option value="adam">Adam</option>
                  <option value="sgd">SGD</option>
                  <option value="momentum">SGD with momentum</option>
                  <option value="rmsprop">RMSprop</option>
                </select>
              </label>
              <label>
                Device
                <select
                  value={settings.device}
                  onChange={(e) =>
                    onSettings({
                      ...settings,
                      device: e.target.value as Settings['device'],
                    })
                  }
                >
                  <option value="auto">
                    Automatic ({ready?.default.toUpperCase() ?? 'checking'})
                  </option>
                  <option value="cpu">CPU</option>
                  <option value="cuda" disabled={!ready?.cuda}>
                    CUDA{ready?.name ? ' · ' + ready.name : ''}
                  </option>
                </select>
              </label>
              <label>
                Initialization
                <select
                  value={settings.initialization}
                  onChange={(e) =>
                    onSettings({
                      ...settings,
                      initialization: e.target
                        .value as Settings['initialization'],
                    })
                  }
                >
                  <option value="graph">Use current graph</option>
                  <option value="seeded">Seeded random</option>
                </select>
              </label>
            </div>
            <div className="form-row">
              {(
                [
                  ['rate', 'Learning rate', Number.MIN_VALUE, 10, 0.01],
                  ['batch', 'Batch size', 1, 4096, 1],
                  ['epochs', 'Epochs', 1, 1000, 1],
                  ['seed', 'Training seed', 0, 4294967295, 1],
                  ['clip', 'Gradient clip (0 = off)', 0, 1000000, 0.1],
                  ['interval', 'Checkpoint interval', 1, 1000, 1],
                ] as const
              ).map(([key, label, min, max, step]) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    value={settings[key]}
                    min={min}
                    max={max}
                    step={key === 'rate' ? adaptiveStep(settings.rate) : step}
                    onChange={(e) =>
                      onSettings({ ...settings, [key]: e.target.valueAsNumber })
                    }
                  />
                </label>
              ))}
              <button
                type="button"
                className="primary"
                onClick={() => void create()}
              >
                Create run
              </button>
            </div>
          </fieldset>
          {run && current && (
            <>
              <div className="section-heading">
                <h3>Run {run.id.slice(0, 6)}</h3>
                <span role="status">
                  {run.status} · {run.device.toUpperCase()} · epoch {run.epoch}{' '}
                  / {current.settings.epochs} · step {run.step} ·{' '}
                  {format(run.elapsed)} s compute
                </span>
              </div>
              <progress
                aria-label="Training progress"
                max={current.settings.epochs}
                value={run.epoch}
              />
              <div className="form-row">
                {(
                  [
                    ['forward', 'Forward', 'ready'],
                    ['loss', 'Loss', 'forward'],
                    ['backward', 'Backward', 'loss'],
                    ['update', 'Update', 'backward'],
                    ['step', 'One step', null],
                    ['epoch', 'One epoch', null],
                    ['run', run.step ? 'Resume' : 'Run', null],
                  ] as const
                ).map(([key, label, phase]) => (
                  <button
                    key={key}
                    disabled={
                      busy ||
                      !!replay ||
                      run.status !== 'paused' ||
                      !!(phase && phase !== run.phase)
                    }
                    className={key === 'run' ? 'primary' : ''}
                    onClick={() => void control(key)}
                  >
                    {label}
                  </button>
                ))}
                <button
                  disabled={busy || run.status !== 'running'}
                  onClick={() => void control('pause')}
                >
                  Pause
                </button>
                <button
                  disabled={busy || !locked}
                  onClick={() => void control('stop')}
                >
                  Stop
                </button>
                <button
                  disabled={locked}
                  onClick={() => {
                    onGraph(run.graph)
                    clearRun()
                    setReplay(undefined)
                  }}
                >
                  Use trained graph
                </button>
                <button onClick={() => onSaveRun(current)}>
                  Save experiment
                </button>
                {run.status === 'completed' && (
                  <button
                    disabled={testPending}
                    onClick={async () => {
                      setTestPending(true)
                      try {
                        setTest(
                          (
                            await api<{ loss: number }>(
                              'runs/' + run.id + '/test',
                            )
                          ).loss,
                        )
                      } catch (e) {
                        setError((e as Error).message)
                      } finally {
                        setTestPending(false)
                      }
                    }}
                  >
                    Evaluate test split
                  </button>
                )}
              </div>
              <p>
                Next stage:{' '}
                {
                  {
                    ready: 'forward',
                    forward: 'loss',
                    loss: 'backward',
                    backward: 'update',
                  }[run.phase]
                }
                .{' '}
                {run.details.loss !== undefined
                  ? 'Batch loss: ' + format(run.details.loss) + '. '
                  : ''}
                {test !== null ? 'Test loss: ' + format(test) + '.' : ''}
              </p>
              {run.metrics.length > 1 &&
                run.metrics.at(-1)!.validation > run.metrics[0].validation && (
                  <p className="notice">
                    Validation loss is higher than at the first epoch.
                  </p>
                )}
              <Chart
                label="Training and validation loss"
                xLabel="Epoch"
                series={[
                  {
                    name: 'Training',
                    color: palette[0],
                    points: run.metrics.map((m) => [m.epoch, m.training]),
                  },
                  {
                    name: 'Validation',
                    color: palette[1],
                    dashed: true,
                    points: run.metrics.map((m) => [m.epoch, m.validation]),
                  },
                ]}
              />
              <div className="form-row loss-key">
                <span>Solid · Training</span>
                <span>Dashed · Validation</span>
              </div>
              {run.checkpoints.length > 1 && (
                <fieldset>
                  <legend>Parameter history</legend>
                  <label>
                    Parameter
                    <select
                      value={trajectory}
                      onChange={(e) => setTrajectory(e.target.value)}
                    >
                      <option value="">Select a weight or bias</option>
                      {run.graph.edges
                        .filter((e) =>
                          run.graph.nodes.some(
                            (n) => n.id === e.target && n.kind === 'neuron',
                          ),
                        )
                        .map((e) => (
                          <option key={e.id} value={'w:' + e.id}>
                            Weight {e.source} → {e.target}
                          </option>
                        ))}
                      {run.graph.nodes
                        .filter((n) => n.kind === 'neuron')
                        .map((n) => (
                          <option key={n.id} value={'b:' + n.id}>
                            Bias {n.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  {trajectory && (
                    <Chart
                      label="Parameter trajectory"
                      xLabel="Optimizer step"
                      series={[
                        {
                          name: 'Parameter',
                          color: palette[2],
                          points: run.checkpoints.flatMap((cp) => {
                            const [kind, id] = trajectory.split(':')
                            const value =
                              kind === 'w'
                                ? cp.graph.edges.find((e) => e.id === id)
                                    ?.weight
                                : cp.graph.nodes.find((n) => n.id === id)?.bias
                            return value === undefined ? [] : [[cp.step, value]]
                          }),
                        },
                      ]}
                    />
                  )}
                </fieldset>
              )}
              {run.status !== 'running' && (
                <Landscape
                  run={run}
                  dataset={current.dataset}
                  settings={current.settings}
                  theme={theme}
                />
              )}
              <fieldset>
                <legend>Replay checkpoints</legend>
                <div className="form-row">
                  <label>
                    Displayed checkpoint
                    <select
                      value={replay?.step ?? ''}
                      onChange={(e) =>
                        setReplay(
                          run.checkpoints.find(
                            (cp) => String(cp.step) === e.target.value,
                          ),
                        )
                      }
                    >
                      <option value="">Current graph</option>
                      {run.checkpoints.map((cp) => (
                        <option key={cp.step} value={cp.step}>
                          Epoch {cp.epoch} · step {cp.step}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    disabled={
                      busy ||
                      locked ||
                      !replay ||
                      replay.epoch >= current.settings.epochs
                    }
                    onClick={() => {
                      if (replay) void create(replay, current)
                    }}
                  >
                    Resume from checkpoint
                  </button>
                </div>
                {replay && (
                  <p className="notice">
                    Replay · epoch {replay.epoch} · step {replay.step}
                  </p>
                )}
              </fieldset>
            </>
          )}
        </section>
      )}
      {tab === 'Experiments' && (
        <section aria-label="Experiments" className="studio">
          <div className="section-heading">
            <h3>Saved experiments</h3>
            <span>
              {runs.length} {runs.length === 1 ? 'run' : 'runs'}
            </span>
          </div>
          {!runs.length && (
            <p className="empty">
              Save a training run to compare its metrics here.
            </p>
          )}
          {runs.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Compare</th>
                    <th>Run / device</th>
                    <th>Graph / parameters</th>
                    <th>Seed / compute</th>
                    <th>Validation loss</th>
                    <th>Export</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((session) => {
                    const r = session.run
                    const final = r.metrics.at(-1)
                    return (
                      <tr key={r.id}>
                        <td>
                          <input
                            aria-label={'Compare run ' + r.id.slice(0, 6)}
                            type="checkbox"
                            checked={compare.includes(r.id)}
                            onChange={(e) =>
                              setCompare((previous) =>
                                e.target.checked
                                  ? [...previous, r.id]
                                  : previous.filter((x) => x !== r.id),
                              )
                            }
                          />
                        </td>
                        <td>
                          {r.id.slice(0, 6)} / {r.device.toUpperCase()}
                        </td>
                        <td>
                          {r.graph.nodes.length} nodes /{' '}
                          {r.graph.nodes.filter((n) => n.kind === 'neuron')
                            .length +
                            r.graph.edges.filter((e) =>
                              r.graph.nodes.some(
                                (n) => n.id === e.target && n.kind === 'neuron',
                              ),
                            ).length}{' '}
                          parameters
                        </td>
                        <td>
                          {session.dataset.seed} / {format(r.elapsed)} s
                        </td>
                        <td>{final ? format(final.validation) : '—'}</td>
                        <td>
                          <button
                            onClick={() =>
                              downloadFile(
                                'experiment-' + r.id.slice(0, 6) + '.json',
                                JSON.stringify(
                                  { version: 1, ...session },
                                  null,
                                  2,
                                ),
                              )
                            }
                          >
                            Bundle
                          </button>{' '}
                          <button
                            onClick={() =>
                              downloadFile(
                                'metrics-' + r.id.slice(0, 6) + '.csv',
                                'epoch,step,training,validation\n' +
                                  r.metrics
                                    .map((m) =>
                                      [
                                        m.epoch,
                                        m.step,
                                        m.training,
                                        m.validation,
                                      ].join(','),
                                    )
                                    .join('\n'),
                                'text/csv',
                              )
                            }
                          >
                            Metrics CSV
                          </button>
                          <button
                            disabled={locked || busy}
                            onClick={() => {
                              onGraph(r.graph)
                              onDataset(session.dataset)
                              onSettings(session.settings)
                              clearRun()
                            }}
                          >
                            Open graph
                          </button>
                          <button
                            disabled={
                              locked ||
                              busy ||
                              !r.checkpoints.some(
                                (cp) => cp.epoch < session.settings.epochs,
                              )
                            }
                            onClick={() => {
                              const cp = r.checkpoints.findLast(
                                (cp) => cp.epoch < session.settings.epochs,
                              )
                              if (cp) void create(cp, session)
                            }}
                          >
                            Resume
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {compared.length > 0 && (
            <>
              <Chart
                label="Experiment comparison"
                xLabel="Epoch"
                series={compared}
                exportable
              />
              <ul className="legend">
                {compared.map((s) => (
                  <li key={s.name}>
                    <span style={{ background: s.color }} />
                    {s.name}
                    {s.dashed ? ' (dashed)' : ''}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  )
  return output
}
