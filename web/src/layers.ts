import { edge, example, node, order } from './graph.ts'
import type { Graph, Layer } from './graph.ts'

export function layered(graph: Graph): Graph {
  if (
    graph.layers?.length &&
    graph.nodes.every(
      (n) => n.layer && graph.layers!.some((l) => l.id === n.layer),
    )
  )
    return graph
  const { nodes, incoming } = order(graph)
  const depth = new Map<string, number>()
  for (const n of nodes)
    depth.set(
      n.id,
      n.kind === 'input' || n.kind === 'constant'
        ? 0
        : Math.max(
            1,
            ...incoming
              .get(n.id)!
              .map((e) => (depth.get(e.source) ?? 0) + 1),
          ),
    )
  const max = Math.max(1, ...depth.values())
  const layers: Layer[] = Array.from({ length: max + 1 }, (_, i) => ({
    id: 'layer-' + i,
    name: i === 0 ? 'Inputs' : i === max ? 'Output' : 'Hidden ' + i,
    kind: i === 0 ? 'input' : i === max ? 'output' : 'hidden',
  }))
  return {
    ...graph,
    layers,
    nodes: graph.nodes.map((n) => ({
      ...n,
      layer: 'layer-' + depth.get(n.id),
    })),
  }
}

export function arrangeLayers(graph: Graph): Graph {
  const model = layered(graph)
  const positions = new Map<string, number>()
  return {
    ...model,
    nodes: model.nodes.map((n) => {
      const col = model.layers!.findIndex((l) => l.id === n.layer)
      const row = positions.get(n.layer!) ?? 0
      positions.set(n.layer!, row + 1)
      return { ...n, x: col * 245 + 35, y: row * 150 + 65 }
    }),
  }
}

export function blankNetwork(features: number): Graph {
  const inputs = Array.from({ length: features }, (_, i) =>
    node('x' + i, 'input', 'x' + (i + 1), 35, i * 150 + 65, {
      layer: 'inputs',
    }),
  )
  const hidden = Array.from({ length: 2 }, (_, i) =>
    node('n' + i, 'neuron', 'N' + (i + 1), 280, i * 150 + 65, {
      layer: 'hidden-1',
    }),
  )
  const readout = node('readout', 'neuron', 'Readout', 525, 65, {
    layer: 'output',
  })
  const output = node('y', 'output', 'y', 525, 215, { layer: 'output' })
  return {
    version: 1,
    layers: [
      { id: 'inputs', name: 'Inputs', kind: 'input' },
      { id: 'hidden-1', name: 'Hidden 1', kind: 'hidden' },
      { id: 'output', name: 'Output', kind: 'output' },
    ],
    nodes: [...inputs, ...hidden, readout, output],
    edges: [
      ...hidden.flatMap((n) => inputs.map((x) => edge(x.id, n.id))),
      ...hidden.map((n) => edge(n.id, 'readout')),
      edge('readout', 'y'),
    ],
  }
}

export function addLayer(graph: Graph, count: number): Graph {
  if (!Number.isInteger(count) || count < 1 || count > 16)
    throw new Error('Choose one to 16 neurons.')
  const model = layered(graph)
  const layers = model.layers!
  const outputIndex = layers.findIndex((l) => l.kind === 'output')
  const index = outputIndex < 0 ? layers.length : outputIndex
  const previous = layers[index - 1]
  const output = layers[index]
  const id = 'layer-' + crypto.randomUUID()
  const created = Array.from({ length: count }, (_, i) =>
    node(
      'n-' + crypto.randomUUID(),
      'neuron',
      'N' +
        (model.nodes.filter((n) => n.kind === 'neuron').length + i + 1),
      0,
      0,
      { layer: id },
    ),
  )
  const sources = model.nodes.filter(
    (n) => n.layer === previous?.id && n.kind !== 'output',
  )
  const targets = model.nodes.filter(
    (n) => n.layer === output?.id && n.kind === 'neuron',
  )
  const obsolete = new Set(
    model.edges
      .filter(
        (e) =>
          sources.some((n) => n.id === e.source) &&
          targets.some((n) => n.id === e.target),
      )
      .map((e) => e.id),
  )
  const next = {
    ...model,
    layers: [
      ...layers.slice(0, index),
      {
        id,
        name:
          'Hidden ' +
          (layers.filter((l) => l.kind === 'hidden').length + 1),
        kind: 'hidden' as const,
      },
      ...layers.slice(index),
    ],
    nodes: [...model.nodes, ...created],
    edges: [
      ...model.edges.filter((e) => !obsolete.has(e.id)),
      ...created.flatMap((n) => sources.map((s) => edge(s.id, n.id))),
      ...targets.flatMap((t) => created.map((n) => edge(n.id, t.id))),
    ],
  }
  order(next)
  return arrangeLayers(next)
}

export function addNeuron(graph: Graph, layerId: string): Graph {
  const model = layered(graph)
  const index = model.layers!.findIndex((l) => l.id === layerId)
  const layer = model.layers![index]
  if (!layer || layer.kind !== 'hidden')
    throw new Error('Select a hidden layer.')
  const next = node(
    'n-' + crypto.randomUUID(),
    'neuron',
    'N' + (model.nodes.filter((n) => n.kind === 'neuron').length + 1),
    0,
    0,
    { layer: layer.id },
  )
  const previous = model.layers![index - 1],
    following = model.layers![index + 1]
  const sources = model.nodes.filter(
    (n) => n.layer === previous.id && n.kind !== 'output',
  )
  const targets = model.nodes.filter(
    (n) => n.layer === following?.id && n.kind === 'neuron',
  )
  return arrangeLayers({
    ...model,
    nodes: [...model.nodes, next],
    edges: [
      ...model.edges,
      ...sources.map((n) => edge(n.id, next.id)),
      ...targets.map((n) => edge(next.id, n.id)),
    ],
  })
}

// Reuse the scalar examples with integrated activations and one input per feature.
export function networkPreset(name: string, features: number): Graph {
  if (!Number.isInteger(features) || features < 1 || features > 32)
    throw new Error('Choose one to 32 input features.')
  const model = example(name)
  for (const activation of model.nodes.filter((n) => n.kind === 'activation')) {
    const incoming = model.edges.find((e) => e.target === activation.id)!
    const neuron = model.nodes.find((n) => n.id === incoming.source)!
    neuron.activation = activation.activation
    model.nodes = model.nodes.filter((n) => n.id !== activation.id)
    model.edges = model.edges.filter((e) => e.id !== incoming.id).map((e) =>
      e.source === activation.id ? { ...e, source: neuron.id } : e,
    )
  }
  const input = model.nodes.find((n) => n.kind === 'input')!
  const inputs = Array.from({ length: features }, (_, i) =>
    node('x' + i, 'input', 'x' + (i + 1), 0, 0),
  )
  return arrangeLayers({
    ...model,
    nodes: [...inputs, ...model.nodes.filter((n) => n.id !== input.id)],
    edges: model.edges.flatMap((e) => e.source === input.id
      ? inputs.map((n) => edge(n.id, e.target, e.weight)) : [e]),
  })
}
