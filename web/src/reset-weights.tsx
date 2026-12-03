import { useEffect, useRef, useState } from 'react'
import type { Graph } from './graph.ts'
import { NumberInput } from './number-input.tsx'
import { resetDefaults } from './parameters.ts'
import type { ParameterReset } from './parameters.ts'

export function ResetWeights({
  graph,
  selected,
  seed,
  apply,
  close,
}: {
  graph: Graph
  selected: string
  seed: number
  apply: (options: ParameterReset) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [options, setOptions] = useState({ ...resetDefaults, seed })
  const [scope, setScope] = useState(
    selected.startsWith('layer:')
      ? selected
      : graph.nodes.some(
            (n) => n.id === selected && n.kind === 'neuron',
          )
        ? 'node:' + selected
        : 'all',
  )
  const [biases, setBiases] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  function number(label: string, key: keyof typeof options) {
    return (
      <label>
        {label}
        <NumberInput
          value={options[key] as number}
          step="any"
          onChange={(event) =>
            setOptions({
              ...options,
              [key]: event.target.valueAsNumber,
            })
          }
        />
      </label>
    )
  }
  return (
    <dialog
      className="reset-weights-modal"
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <header className="section-heading">
        <h2>Reset weights</h2>
        <button onClick={close} aria-label="Close weight reset">
          Close
        </button>
      </header>
      <p>
        Preview the new parameters in the network and plots. Undo
        restores your previous edits.
      </p>
      <p className="muted">
        The same seed gives the same random weights. Change the seed for
        another sample.
      </p>
      <div className="form-row">
        <label>
          Apply to
          <select
            aria-label="Apply to"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
          >
            <option value="all">Whole network</option>
            {graph.layers
              ?.filter((layer) =>
                graph.nodes.some(
                  (n) => n.layer === layer.id && n.kind === 'neuron',
                ),
              )
              .map((layer) => (
                <option key={layer.id} value={'layer:' + layer.id}>
                  {layer.name} layer
                </option>
              ))}
            {graph.nodes
              .filter((n) => n.kind === 'neuron')
              .map((n) => (
                <option key={n.id} value={'node:' + n.id}>
                  {n.name} neuron
                </option>
              ))}
          </select>
        </label>
        <label>
          Weight distribution
          <select
            aria-label="Weight distribution"
            value={options.mode}
            onChange={(event) =>
              setOptions({
                ...options,
                mode: event.target.value as ParameterReset['mode'],
              })
            }
          >
            <option value="normal">Normal random</option>
            <option value="uniform">
              Uniform random within limits
            </option>
            <option value="fixed">Fixed value</option>
          </select>
        </label>
        {options.mode !== 'fixed' && number('Random seed', 'seed')}
        {options.mode === 'normal' && (
          <>
            {number('Mean weight', 'mean')}
            {number('Standard deviation', 'spread')}
          </>
        )}
        {options.mode === 'uniform' && (
          <>
            {number('Minimum weight', 'min')}
            {number('Maximum weight', 'max')}
          </>
        )}
        {options.mode === 'fixed' && number('Weight value', 'value')}
        <label className="check">
          <input
            type="checkbox"
            checked={biases}
            onChange={(event) => setBiases(event.target.checked)}
          />
          Reset biases
        </label>
        {biases && number('Bias value', 'bias')}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <footer>
        <button
          className="primary"
          onClick={() => {
            try {
              apply({
                ...options,
                bias: biases ? options.bias : undefined,
                nodes:
                  scope === 'all'
                    ? undefined
                    : graph.nodes
                        .filter(
                          (n) =>
                            scope === 'node:' + n.id ||
                            scope === 'layer:' + n.layer,
                        )
                        .map((n) => n.id),
              })
              close()
            } catch (error) {
              setError((error as Error).message)
            }
          }}
        >
          Apply reset
        </button>
      </footer>
    </dialog>
  )
}
