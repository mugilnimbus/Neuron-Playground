import { useEffect, useState } from 'react'
import type { Activation, Graph, Layer } from './graph.ts'
import { activations, names } from './graph.ts'
import { addNeuron } from './layers.ts'
import { NumberInput } from './number-input.tsx'

const activationName = (value: Activation) =>
  value === 'linear' ? 'None' : value === 'zero' ? 'Zero' : value.replaceAll('_', ' ')

export function LayerInspector({
  graph, layer, editable, parameterEditable, commit, select,
}: {
  graph: Graph
  layer: Layer
  editable: boolean
  parameterEditable: boolean
  commit: (graph: Graph) => void
  select: (id: string) => void
}) {
  const members = graph.nodes.filter((n) => n.layer === layer.id)
  const neurons = members.filter((n) => n.kind === 'neuron')
  const ids = new Set(neurons.map((n) => n.id))
  const incoming = graph.edges.filter((e) => ids.has(e.target))
  const sourceIds = new Set(incoming.map((e) => e.source))
  const sources = graph.nodes.filter((n) => sourceIds.has(n.id))
  const connections = new Map(incoming.map((e) => [e.source + ':' + e.target, e]))
  const common = neurons.length && neurons.every((n) => n.activation === neurons[0].activation)
    ? neurons[0].activation : ''
  const [activation, setActivation] = useState<Activation | ''>(common)
  useEffect(() => setActivation(common), [common])
  return (
    <section className="layer-inspector">
      <p>{members.length} nodes · {neurons.length} neurons · {incoming.length} incoming weights</p>
      <div className="layer-identity">
      <label>
        Layer name
        <input
          key={layer.id + layer.name}
          defaultValue={layer.name}
          maxLength={80}
          disabled={!editable}
          onBlur={(event) => {
            const name = event.target.value.trim()
            if (name && name !== layer.name)
              commit({ ...graph, layers: graph.layers!.map((l) => l.id === layer.id ? { ...l, name } : l) })
            else event.target.value = layer.name
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      </label>
      {layer.kind === 'hidden' && (
        <button disabled={!editable} onClick={() => commit(addNeuron(graph, layer.id))}>
          Add neuron to this layer
        </button>
      )}
      </div>
      {neurons.length > 0 ? (
        <>
          <fieldset className="layer-activation" disabled={!editable}>
            <legend>Layer activation</legend>
              <select
                aria-label="Layer activation"
                value={activation}
                onChange={(event) => setActivation(event.target.value as Activation)}
              >
                <option value="" disabled>Mixed activations — choose one</option>
                {activations.map((value) => <option key={value} value={value}>{activationName(value)}</option>)}
              </select>
            <button
              disabled={!activation}
              onClick={() => {
                if (activation)
                  commit({ ...graph, nodes: graph.nodes.map((n) => ids.has(n.id) ? { ...n, activation } : n) })
              }}
            >
              Apply to all neurons
            </button>
          </fieldset>
          {!editable && <p className="muted">Stop training to change activations or the layer structure.</p>}
          <h3>Incoming weights</h3>
          <p className="muted">Rows are neurons; columns are their inputs. — means no connection.</p>
          <div className="table-wrap layer-weights" role="region" aria-label="Layer incoming weights" tabIndex={0}>
            <table>
              <thead><tr>
                <th>Neuron</th>
                {sources.map((source) => <th key={source.id}>From {source.name}</th>)}
              </tr></thead>
              <tbody>
                {neurons.map((neuron) => (
                  <tr key={neuron.id}>
                    <th scope="row"><button className="text-button" onClick={() => select(neuron.id)}>{neuron.name}</button></th>
                    {sources.map((source) => {
                      const connection = connections.get(source.id + ':' + neuron.id)
                      return <td key={source.id}>{connection ? (
                        <NumberInput
                          aria-label={'Weight from ' + source.name + ' to ' + neuron.name}
                          value={connection.weight}
                          step="0.1"
                          disabled={!editable && !parameterEditable}
                          onChange={(event) => commit({ ...graph, edges: graph.edges.map((e) => e.id === connection.id ? { ...e, weight: event.target.valueAsNumber } : e) })}
                        />
                      ) : <span title="No connection">—</span>}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Bias and activation</h3>
          <div className="table-wrap layer-parameters" role="region" aria-label="Layer neuron parameters" tabIndex={0}>
            <table>
              <thead><tr><th>Neuron</th><th>Bias</th><th>Activation</th></tr></thead>
              <tbody>
                {neurons.map((neuron) => (
                  <tr key={neuron.id}>
                    <th scope="row"><button className="text-button" onClick={() => select(neuron.id)}>{neuron.name}</button></th>
                    <td><NumberInput
                      aria-label={'Bias for ' + neuron.name}
                      value={neuron.bias}
                      step="0.1"
                      disabled={!editable && !parameterEditable}
                      onChange={(event) => commit({ ...graph, nodes: graph.nodes.map((n) => n.id === neuron.id ? { ...n, bias: event.target.valueAsNumber } : n) })}
                    /></td>
                    <td><select
                      aria-label={'Activation for ' + neuron.name}
                      value={neuron.activation}
                      disabled={!editable}
                      onChange={(event) => commit({ ...graph, nodes: graph.nodes.map((n) => n.id === neuron.id ? { ...n, activation: event.target.value as Activation } : n) })}
                    >
                      {activations.map((value) => <option key={value} value={value}>{activationName(value)}</option>)}
                    </select></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : <p className="muted">This layer has no neurons with weights, biases, or activation settings.</p>}
      {members.some((n) => n.kind !== 'neuron') && (
        <div className="layer-other-nodes">
          <h3>Other nodes</h3>
          {members.filter((n) => n.kind !== 'neuron').map((n) => (
            <button key={n.id} onClick={() => select(n.id)}>{n.name} · {names[n.kind]}</button>
          ))}
        </div>
      )}
    </section>
  )
}
