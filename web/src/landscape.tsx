import { useState } from 'react'
import { api } from './api.ts'
import type { Dataset, Run, Settings } from './api.ts'
import { Plot } from './spatial.tsx'

export function Landscape({
  run,
  dataset,
  settings,
  theme,
}: {
  run: Run
  dataset: Dataset
  settings: Settings
  theme: string
}) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [radius, setRadius] = useState(1)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ axes: string[]; data: object[] }>()
  const trainable = run.graph.nodes.filter((n) => n.kind === 'neuron')
  const ids = new Set(trainable.map((n) => n.id))
  const items = [
    ...run.graph.edges
      .filter((e) => ids.has(e.target))
      .map((e) => ({
        id: 'w:' + e.id,
        label: 'Weight ' + e.source + ' → ' + e.target,
      })),
    ...trainable.map((n) => ({ id: 'b:' + n.id, label: 'Bias ' + n.name })),
  ]
  async function evaluate() {
    setBusy(true)
    setStatus('Evaluating loss…')
    setResult(undefined)
    try {
      const response = await api<{
        x: number[]
        y: number[]
        z: (number | null)[][]
        samples: number
      }>('landscape', {
        graph: run.graph,
        dataset,
        loss: settings.loss,
        horizontal: a,
        vertical: b,
        radius,
      })
      function position(id: string) {
        const [kind, key] = id.split(':')
        return run.checkpoints.map((cp) =>
          kind === 'w'
            ? cp.graph.edges.find((e) => e.id === key)?.weight
            : cp.graph.nodes.find((n) => n.id === key)?.bias,
        )
      }
      const overlay = {
        x: position(a),
        y: position(b),
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Checkpoint path',
        text: run.checkpoints.map((cp) => 'Step ' + cp.step),
        marker: { color: '#edb6fa' },
        line: { color: '#edb6fa' },
      }
      setResult({
        axes: [a, b].map((id) => items.find((item) => item.id === id)!.label),
        data: [
          {
            type: 'contour',
            x: response.x,
            y: response.y,
            z: response.z,
            colorscale: 'Viridis',
            name: 'Loss',
            colorbar: { title: { text: 'Loss' } },
          },
          overlay,
        ],
      })
      setStatus(
        'Loss over ' +
          response.samples +
          ' training samples. Other parameters stay at their current values.',
      )
    } catch (e) {
      setStatus((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <fieldset>
      <legend>Loss landscape</legend>
      <div className="form-row">
        {(
          [
            ['Horizontal parameter', a, setA],
            ['Vertical parameter', b, setB],
          ] as const
        ).map(([label, val, set]) => (
          <label key={label}>
            {label}
            <select value={val} onChange={(e) => set(e.target.value)}>
              <option value="">Select parameter</option>
              {items.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Range ±
          <input
            type="number"
            min={0.001}
            step={0.1}
            value={radius}
            onChange={(e) => setRadius(e.target.valueAsNumber)}
          />
        </label>
        <button
          disabled={busy || !a || !b || a === b || !(radius > 0)}
          onClick={() => void evaluate()}
        >
          Plot loss landscape
        </button>
      </div>
      {status && <p role="status">{status}</p>}
      {result && (
        <Plot
          {...result}
          label="Loss landscape with checkpoint path"
          theme={theme}
        />
      )}
    </fieldset>
  )
}
