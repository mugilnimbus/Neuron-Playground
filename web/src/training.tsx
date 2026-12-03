import { adaptiveStep } from './wheel-controls.ts'
import { usePlotColors } from './plot-theme.ts'
import { useEffect, useState } from 'react'
import { api } from './api.ts'
import type { Dataset, Run, Settings } from './api.ts'
import type { Graph } from './graph.ts'
import type { SavedRun } from './lab.tsx'
import { Chart, format } from './charts.tsx'
import { NumberInput } from './number-input.tsx'

type Props = {
  docked?: boolean
  graph: Graph
  dataset: Dataset
  settings: Settings
  current?: SavedRun
  onReset: () => void
  onSettings: (settings: Settings) => void
  onRun: (session: SavedRun) => void
  onFinish: (session: SavedRun) => void
  beforeAction: () => Promise<void>
  busy: boolean
  setBusy: (busy: boolean) => void
  dirty: boolean
  ready: boolean
}
const speeds = { slow: 500, normal: 100, fast: 20, unlimited: 0 }
export function Training({
  docked = false,
  graph,
  dataset,
  settings,
  current,
  onSettings,
  onReset,
  onRun,
  onFinish,
  beforeAction,
  busy,
  setBusy,
  dirty,
  ready,
}: Props) {
  const [speed, setSpeed] = useState<keyof typeof speeds>('normal')
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<{
    cuda: boolean
    name: string | null
  }>()
  const colors = usePlotColors()
  const run = current?.run
  const running = run?.status === 'running'
  const paused = run?.status === 'paused'
  const ended = !!run && !running && !paused
  useEffect(() => {
    const controller = new AbortController()
    api<typeof devices>('devices', undefined, controller.signal)
      .then(setDevices)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [])
  async function action(
    name: 'run' | 'pause' | 'stop' | 'step' | 'epoch',
  ) {
    setBusy(true)
    setError('')
    try {
      await beforeAction()
      let session = current
      if (!session) {
        const created = await api<Run>('runs', {
          graph,
          dataset,
          // The editor already previews initialization. Train these displayed values.
          settings: { ...settings, initialization: 'graph' },
        })
        session = {
          run: created,
          dataset,
          settings: { ...settings, initialization: 'graph' },
        }
        onRun(session)
      }
      const id = session.run.id
      await api('runs/' + id + '/control', {
        action: name,
        delay_ms: speeds[speed],
      })
      // Observe worker acceptance before enabling a second command or paused edits.
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        const next = await api<Run>('runs/' + id)
        session = { ...session, run: next }
        onRun(session)
        if (next.status === 'failed')
          throw new Error(next.error ?? 'Training failed.')
        const accepted =
          name === 'run'
            ? next.status !== 'paused' ||
              next.step > (current?.run.step ?? 0)
            : name === 'stop'
              ? next.status === 'stopped'
              : name === 'pause'
                ? next.status === 'paused' ||
                  next.status === 'completed'
                : next.status !== 'running' &&
                  next.step > (current?.run.step ?? 0)
        if (accepted) {
          if (name === 'stop') onFinish(session)
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 60))
      }
      throw new Error(
        'Training is still responding. Wait for the run status before trying again.',
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function changeSpeed(value: keyof typeof speeds) {
    setSpeed(value)
    if (!run || ended) return
    try {
      await api('runs/' + run.id + '/control', {
        action: 'speed',
        delay_ms: speeds[value],
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const latest = run?.metrics.at(-1)
  const nonlinear = graph.nodes.some(
    (node) =>
      node.kind === 'neuron' &&
      !['linear', 'zero'].includes(node.activation),
  )
  return (
    <section className="training-card panel" aria-label="Training">
      <div className="training-heading">
        {!docked && <h2>Training</h2>}
        <span role="status" data-testid="training-status">
          {busy
            ? 'Applying action…'
            : run
              ? run.status[0].toUpperCase() + run.status.slice(1)
              : 'Ready'}
          {run
            ? ' · epoch ' +
              run.epoch +
              ' / ' +
              current!.settings.epochs +
              ' · batch steps ' +
              run.step +
              ' · ' +
              run.device.toUpperCase()
            : ''}
        </span>
        <span>
          Loss:{' '}
          <strong data-testid="training-loss">
            {latest ? format(latest.training) : '—'}
          </strong>
          {latest && ' · validation ' + format(latest.validation)}
        </span>
      </div>
      <div className="training-actions">
        <button disabled={busy || running || ended} onClick={onReset}>
          Reset weights
        </button>
        {!ended && (
          <>
            <button
              className="primary"
              disabled={
                busy || !ready || running || !dataset.samples.length
              }
              onClick={() => action('run')}
            >
              {paused ? 'Resume training' : 'Start training'}
            </button>
            <button
              disabled={busy || !running}
              onClick={() => action('pause')}
            >
              Pause training
            </button>
            <button
              disabled={busy || !run}
              onClick={() => action('stop')}
            >
              Stop training
            </button>
            <button
              disabled={
                busy || running || !ready || !dataset.samples.length
              }
              onClick={() => action('step')}
            >
              One batch
            </button>
            <button
              disabled={
                busy || running || !ready || !dataset.samples.length
              }
              onClick={() => action('epoch')}
            >
              One epoch
            </button>
          </>
        )}
        {ended && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => onFinish(current!)}
          >
            Keep learned network
          </button>
        )}
        <label>
          Speed
          <select
            aria-label="Training speed"
            value={speed}
            disabled={busy}
            onChange={(e) =>
              changeSpeed(e.target.value as keyof typeof speeds)
            }
          >
            <option value="slow">Slow</option>
            <option value="normal">Normal</option>
            <option value="fast">Fast</option>
            <option value="unlimited">Full speed</option>
          </select>
        </label>
        {dirty && (
          <span className="muted">
            Paused edits are ready. Resume or step to apply them.
          </span>
        )}
        {!dataset.samples.length && (
          <span className="muted">
            Create a dataset in Dataset Studio, then use it in the
            network.
          </span>
        )}
      </div>
      {(error || run?.error) && (
        <p className="error" role="alert">
          {error || run?.error}
        </p>
      )}
      <section className="training-settings">
        <h3>Training settings and loss graph</h3>
        <fieldset disabled={!!run || busy} className="form-row">
          <label>
            Loss
            <select
              aria-label="Training loss"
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
              <option value="binary">Binary classification</option>
              <option value="multiclass">Multiple categories</option>
            </select>
          </label>
          <label>
            Optimizer
            <select
              aria-label="Optimizer"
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
            Learning rate
            <NumberInput
              aria-label="Learning rate"
              step={adaptiveStep(settings.rate)}
              min={Number.MIN_VALUE}
              max="10"
              value={settings.rate}
              onChange={(e) =>
                onSettings({
                  ...settings,
                  rate: Number(e.target.value),
                })
              }
            />
            <small className="muted">Arrows adapt to the value. Shift + scroll is finer; Alt + scroll is finest. You can type 1e-6.</small>
          </label>
          <label>
            Batch size
            <NumberInput
              min="1"
              max="4096"
              value={settings.batch}
              onChange={(e) =>
                onSettings({
                  ...settings,
                  batch: Number(e.target.value),
                })
              }
            />
          </label>
          <label>
            Epochs
            <NumberInput
              min="1"
              max="1000"
              value={settings.epochs}
              onChange={(e) =>
                onSettings({
                  ...settings,
                  epochs: Number(e.target.value),
                })
              }
            />
          </label>
          <label>
            Device
            <select
              aria-label="Device"
              title={devices?.name ?? undefined}
              value={settings.device}
              onChange={(e) =>
                onSettings({
                  ...settings,
                  device: e.target.value as Settings['device'],
                })
              }
            >
              <option value="auto">Automatic</option>
              <option value="cpu">CPU</option>
              <option value="cuda" disabled={!devices?.cuda}>
                CUDA GPU
              </option>
            </select>
          </label>
          <label>
            Start weights
            <select
              aria-label="Start weights"
              title="Changes preview immediately. Training uses the displayed parameters."
              value={settings.initialization}
              onChange={(e) =>
                onSettings({
                  ...settings,
                  initialization: e.target
                    .value as Settings['initialization'],
                })
              }
            >
              <option
                value="graph"
                title="Keep current weights and biases"
              >
                Current values
              </option>
              <option value="seeded">Random weights</option>
            </select>
          </label>
          <label>
            Random seed
            <NumberInput
              min="0"
              max="4294967295"
              value={settings.seed}
              onChange={(e) =>
                onSettings({
                  ...settings,
                  seed: Number(e.target.value),
                })
              }
            />
          </label>
        </fieldset>
        {!nonlinear && (
          <p className="muted">
            Hidden neurons currently have no nonlinear activation.
            Shapes such as spirals need ReLU, tanh, or another nonlinear
            activation.
          </p>
        )}
        {['binary', 'multiclass'].includes(settings.loss) && (
          <p className="muted">
            Classification training needs raw output scores. Set the
            final neuron's activation to None. Categories use dataset
            labels.
          </p>
        )}
        {latest ? (
          <>
            <h4>Loss by epoch</h4>
            <Chart
              label="Training and validation loss"
              xLabel="Epoch"
              series={[
                {
                  name: 'Training',
                  color: colors[1],
                  points: run!.metrics.map((m) => [
                    m.epoch,
                    m.training,
                  ]),
                },
                {
                  name: 'Validation',
                  color: colors[0],
                  dashed: true,
                  points: run!.metrics.map((m) => [
                    m.epoch,
                    m.validation,
                  ]),
                },
              ]}
            />
            <ul className="legend" aria-label="Loss graph legend">
              <li>
                <span style={{ background: colors[1] }} />
                Training
              </li>
              <li>
                <span style={{ background: colors[0] }} />
                Validation · dashed
              </li>
            </ul>
          </>
        ) : (
          <p className="muted">
            The loss graph appears after the first epoch.
          </p>
        )}
      </section>
      {paused && (
        <p className="muted">
          Edit weights and biases in Inspector. Resume keeps optimizer
          memory and training progress.
        </p>
      )}
    </section>
  )
}
