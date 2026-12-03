export const activations = [
  'linear',
  'zero',
  'relu',
  'leaky_relu',
  'sigmoid',
  'tanh',
  'elu',
  'softplus',
  'gelu',
  'softmax',
] as const
export type Activation = (typeof activations)[number]
export type Kind =
  | 'input'
  | 'neuron'
  | 'activation'
  | 'add'
  | 'multiply'
  | 'constant'
  | 'concat'
  | 'select'
  | 'output'
export type Layer = {
  id: string
  name: string
  kind: 'input' | 'hidden' | 'output'
}
export type GraphNode = {
  layer?: string | null
  id: string
  kind: Kind
  name: string
  x: number
  y: number
  bias: number
  activation: Activation
  value: number
  size: number
  index: number
}
export type Edge = {
  id: string
  source: string
  target: string
  weight: number
}
export type Graph = {
  version: 1
  nodes: GraphNode[]
  edges: Edge[]
  layers?: Layer[]
}
export type Signal = { z: number[]; a: number[]; terms?: number[][] }
export type Trace = Record<string, Signal>
export const kinds: Kind[] = [
  'input',
  'neuron',
  'activation',
  'add',
  'multiply',
  'constant',
  'concat',
  'select',
  'output',
]
export const names: Record<Kind, string> = {
  input: 'Input',
  neuron: 'Neuron',
  activation: 'Activation',
  add: 'Add',
  multiply: 'Multiply',
  constant: 'Constant',
  concat: 'Concatenate',
  select: 'Select feature',
  output: 'Output',
}
export const node = (
  id: string,
  kind: Kind,
  name: string,
  x: number,
  y: number,
  extra: Partial<GraphNode> = {},
): GraphNode => ({
  id,
  kind,
  name,
  x,
  y,
  bias: 0,
  activation: kind === 'activation' ? 'relu' : 'linear',
  value: 0,
  size: 1,
  index: 0,
  ...extra,
})
export const edge = (
  source: string,
  target: string,
  weight = 1,
): Edge => ({
  id: source + '-' + target,
  source,
  target,
  weight,
})

export function order(graph: Graph, demo = false) {
  if (
    graph.version !== 1 ||
    !Array.isArray(graph.nodes) ||
    !Array.isArray(graph.edges)
  )
    throw new Error('Unsupported graph format.')
  if (graph.layers !== undefined) {
    if (
      !Array.isArray(graph.layers) ||
      graph.layers.length > 256 ||
      new Set(graph.layers.map((l) => l.id)).size !==
        graph.layers.length ||
      graph.layers.some(
        (l) =>
          !l ||
          !/^[\w-]{1,80}$/.test(l.id) ||
          typeof l.name !== 'string' ||
          l.name.length > 80 ||
          !['input', 'hidden', 'output'].includes(l.kind),
      )
    )
      throw new Error('Invalid layer data.')
    if (
      graph.nodes.some(
        (n) =>
          n.layer != null && !graph.layers!.some((l) => l.id === n.layer),
      )
    )
      throw new Error('A node refers to a missing layer.')
  }
  const ids = new Map(graph.nodes.map((n) => [n.id, n]))
  if (graph.nodes.length > 256 || graph.edges.length > 1024)
    throw new Error('Maximum graph size is 256 nodes and 1,024 edges.')
  if (
    ids.size !== graph.nodes.length ||
    new Set(graph.edges.map((e) => e.id)).size !== graph.edges.length
  )
    throw new Error('Graph IDs must be unique.')
  if (demo && graph.nodes.filter((n) => n.kind === 'input').length > 1)
    throw new Error('The demo supports one scalar input.')
  const incoming = new Map(graph.nodes.map((n) => [n.id, [] as Edge[]]))
  for (const n of graph.nodes) {
    if (
      !/^[\w-]{1,80}$/.test(n.id) ||
      !kinds.includes(n.kind) ||
      !activations.includes(n.activation) ||
      typeof n.name !== 'string' ||
      n.name.length > 80 ||
      ![n.x, n.y, n.bias, n.value].every(Number.isFinite) ||
      !Number.isInteger(n.size) ||
      n.size < 1 ||
      n.size > 32 ||
      !Number.isInteger(n.index) ||
      n.index < 0 ||
      n.index > 255
    )
      throw new Error('Invalid node.')
    if (
      demo &&
      (['concat', 'select', 'constant'].includes(n.kind) ||
        n.size !== 1 ||
        n.activation === 'softmax')
    )
      throw new Error('This node requires the local app.')
  }
  const pairs = new Set<string>()
  for (const e of graph.edges) {
    const from = ids.get(e.source)
    const to = ids.get(e.target)
    const pair = JSON.stringify([e.source, e.target])
    if (
      !from ||
      !to ||
      from.kind === 'output' ||
      ['input', 'constant'].includes(to.kind) ||
      pairs.has(pair) ||
      !/^[\w-]{1,164}$/.test(e.id) ||
      !Number.isFinite(e.weight) ||
      (to.kind !== 'neuron' && e.weight !== 1)
    )
      throw new Error('Invalid connection.')
    pairs.add(pair)
    incoming.get(e.target)!.push(e)
  }
  const nodes: GraphNode[] = []
  const active = new Set<string>()
  const done = new Set<string>()
  function visit(n: GraphNode) {
    if (active.has(n.id))
      throw new Error('Remove a connection to break the cycle.')
    if (done.has(n.id)) return
    active.add(n.id)
    for (const e of incoming.get(n.id)!) visit(ids.get(e.source)!)
    active.delete(n.id)
    done.add(n.id)
    nodes.push(n)
  }
  for (const n of graph.nodes) visit(n)
  return { nodes, incoming }
}

export function compile(graph: Graph, demo = false) {
  const { nodes, incoming } = order(graph, demo)
  const sizes = new Map<string, number>()
  for (const n of nodes) {
    const widths = incoming.get(n.id)!.map((e) => sizes.get(e.source)!)
    const width = widths[0]
    if (
      ['activation', 'select', 'output'].includes(n.kind) &&
      widths.length !== 1
    )
      throw new Error(n.name + ' needs exactly one input.')
    if (
      ['neuron', 'concat', 'add', 'multiply'].includes(n.kind) &&
      !widths.length
    )
      throw new Error(n.name + ' needs an input.')
    if (
      ['neuron', 'add', 'multiply'].includes(n.kind) &&
      widths.some((w) => w !== width)
    )
      throw new Error(n.name + ' needs inputs with equal widths.')
    if (n.kind === 'select' && n.index >= width)
      throw new Error(n.name + ' selects a feature outside its input.')
    const size =
      n.kind === 'input'
        ? n.size
        : ['constant', 'select'].includes(n.kind)
          ? 1
          : n.kind === 'concat'
            ? widths.reduce((a, b) => a + b, 0)
            : width
    if (size > 256)
      throw new Error(n.name + ' exceeds the vector width limit of 256.')
    if (
      ['neuron', 'activation'].includes(n.kind) &&
      n.activation === 'softmax' &&
      size < 2
    )
      throw new Error('Softmax needs a vector.')
    sizes.set(n.id, size)
  }
  const inputs = graph.nodes.filter((n) => n.kind === 'input')
  const outputs = graph.nodes.filter((n) => n.kind === 'output')
  if (!inputs.length || !outputs.length)
    throw new Error('Add an input and an output.')
  return { nodes, incoming, sizes, inputs, outputs }
}

export function activate(z: number[], kind: Activation): number[] {
  if (kind === 'softmax') {
    const exps = z.map((v) => Math.exp(v - Math.max(...z)))
    const sum = exps.reduce((a, b) => a + b, 0)
    return exps.map((v) => v / sum)
  }
  return z.map((v) => {
    switch (kind) {
      case 'zero':
        return 0
      case 'relu':
        return Math.max(0, v)
      case 'leaky_relu':
        return v >= 0 ? v : 0.01 * v
      case 'sigmoid':
        return v >= 0
          ? 1 / (1 + Math.exp(-v))
          : Math.exp(v) / (1 + Math.exp(v))
      case 'tanh':
        return Math.tanh(v)
      case 'elu':
        return v >= 0 ? v : Math.expm1(v)
      case 'softplus':
        return v > 20 ? v : Math.log1p(Math.exp(v))
      case 'gelu':
        return (
          v *
          0.5 *
          (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (v + 0.044715 * v ** 3)))
        )
      default:
        return v
    }
  })
}

export function evaluator(graph: Graph, demo = false) {
  const { nodes, incoming, sizes, inputs } = compile(graph, demo)
  return (features: number[]): Trace => {
    if (
      features.length !== inputs.reduce((sum, n) => sum + n.size, 0) ||
      !features.every(Number.isFinite)
    )
      throw new Error('Input feature count does not match the graph.')
    const trace: Trace = Object.create(null)
    let cursor = 0
    for (const n of inputs) {
      const a = features.slice(cursor, (cursor += n.size))
      trace[n.id] = { a, z: a }
    }
    for (const n of nodes) {
      if (n.kind === 'input') continue
      const edges = incoming.get(n.id)!
      const values = edges.map((e) => trace[e.source].a)
      const width = sizes.get(n.id)!
      const terms =
        n.kind === 'neuron'
          ? values.map((v, i) => v.map((x) => x * edges[i].weight))
          : undefined
      let z: number[]
      switch (n.kind) {
        case 'constant':
          z = [n.value]
          break
        case 'concat':
          z = values.flat()
          break
        case 'select':
          z = [values[0][n.index]]
          break
        case 'neuron':
          z = Array.from({ length: width }, (_, i) =>
            terms!.reduce((sum, v) => sum + v[i], n.bias),
          )
          break
        case 'add':
          z = Array.from({ length: width }, (_, i) =>
            values.reduce((sum, v) => sum + v[i], 0),
          )
          break
        case 'multiply':
          z = Array.from({ length: width }, (_, i) =>
            values.reduce((product, v) => product * v[i], 1),
          )
          break
        default:
          z = values[0]
      }
      const a =
        n.kind === 'neuron' || n.kind === 'activation'
          ? activate(z, n.activation)
          : z
      if (![...z, ...a].every(Number.isFinite))
        throw new Error('A node produced a non-finite value.')
      trace[n.id] = { z, a, terms }
    }
    return trace
  }
}

export function example(name: string): Graph {
  const x = node('x', 'input', 'x', 35, 112)
  const out = node('y', 'output', 'y', 925, 112)
  const n1 = node('n1', 'neuron', 'N₁', 215, 42)
  const n2 = node('n2', 'neuron', 'N₂', 215, 182)
  const h1 = node('h1', 'activation', 'ReLU₁', 405, 42)
  const h2 = node('h2', 'activation', 'ReLU₂', 405, 182)
  const sum = node('sum', 'add', 'Sum', 660, 112)
  const graph = (nodes: GraphNode[], edges: Edge[]): Graph => ({
    version: 1,
    nodes,
    edges,
  })
  if (name === 'single')
    return graph(
      [x, { ...n1, y: 112 }, { ...out, x: 415 }],
      [edge('x', 'n1'), edge('n1', 'y')],
    )
  if (name === 'series')
    return graph(
      [
        x,
        { ...n1, y: 112 },
        { ...n2, x: 405, y: 112 },
        { ...out, x: 610 },
      ],
      [edge('x', 'n1', 2), edge('n1', 'n2', 0.5), edge('n2', 'y')],
    )
  if (name === 'single-relu')
    return graph(
      [
        x,
        { ...n1, y: 112, bias: -1 },
        { ...h1, y: 112 },
        { ...out, x: 620 },
      ],
      [edge('x', 'n1'), edge('n1', 'h1'), edge('h1', 'y')],
    )
  if (name === 'parallel')
    return graph(
      [x, n1, n2, { ...sum, x: 480 }, { ...out, x: 685 }],
      [
        edge('x', 'n1', 2),
        edge('x', 'n2', -0.5),
        edge('n1', 'sum'),
        edge('n2', 'sum'),
        edge('sum', 'y'),
      ],
    )
  if (name === 'xor') {
    return graph(
      [
        { ...x, size: 2 },
        { ...n1, activation: 'relu', bias: 0.1 },
        { ...n2, activation: 'relu', bias: -1 },
        { ...sum, kind: 'neuron', name: 'Logit' },
        out,
        node('x0', 'select', 'x₁', 30, -25),
        node('x1', 'select', 'x₂', 30, 250, { index: 1 }),
      ],
      [
        edge('x', 'x0'),
        edge('x', 'x1'),
        edge('x0', 'n1', 0.8),
        edge('x1', 'n1', 0.7),
        edge('x0', 'n2', 1),
        edge('x1', 'n2', 1),
        edge('n1', 'sum', 1),
        edge('n2', 'sum', -2),
        edge('sum', 'y'),
      ],
    )
  }
  if (name === 'piecewise' || name === 'mlp') {
    const hidden = [-1.15, -0.25, 0.75, 1.65].map((bias, i) =>
      node('h' + i, 'neuron', 'ReLU ' + (i + 1), 235, i * 95 - 25, {
        bias,
        activation: 'relu',
      }),
    )
    const merge = node('merge', 'neuron', 'Readout', 710, 112)
    const second =
      name === 'mlp'
        ? [-0.2, 0.3].map((bias, i) =>
            node(
              'l' + i,
              'neuron',
              'Layer 2 · ' + (i + 1),
              470,
              42 + i * 140,
              {
                bias,
                activation: 'relu',
              },
            ),
          )
        : []
    const links = hidden.map((n, i) => edge('x', n.id, i % 2 ? -1.1 : 0.9))
    if (second.length) {
      links.push(
        ...second.flatMap((n, j) =>
          hidden.map((h, i) => edge(h.id, n.id, (i + j) % 2 ? -0.6 : 0.7)),
        ),
      )
    }
    links.push(
      ...(second.length ? second : hidden).map((n, i) =>
        edge(n.id, 'merge', i % 2 ? -0.3 : 0.8),
      ),
      edge('merge', 'y'),
    )
    return graph([x, ...hidden, ...second, merge, out], links)
  }
  return graph(
    [x, n1, h1, n2, h2, sum, out],
    [
      edge('x', 'n1'),
      edge('x', 'n2', -1),
      edge('n1', 'h1'),
      edge('n2', 'h2'),
      edge('h1', 'sum'),
      edge('h2', 'sum'),
      edge('sum', 'y'),
    ],
  )
}

export function activationDerivative(
  z: number[],
  kind: Activation,
): number[] {
  const a = activate(z, kind)
  return z.map((x, i) => {
    switch (kind) {
      case 'linear':
        return 1
      case 'zero':
        return 0
      case 'relu':
        return x > 0 ? 1 : 0
      case 'leaky_relu':
        return x > 0 ? 1 : 0.01
      case 'sigmoid':
      case 'softmax':
        return a[i] * (1 - a[i])
      case 'tanh':
        return 1 - a[i] ** 2
      case 'elu':
        return x > 0 ? 1 : Math.exp(x)
      case 'softplus':
        return x > 20 ? 1 : activate([x], 'sigmoid')[0]
      case 'gelu': {
        const t = Math.tanh(
          Math.sqrt(2 / Math.PI) * (x + 0.044715 * x ** 3),
        )
        return (
          0.5 * (1 + t) +
          0.5 *
            x *
            (1 - t * t) *
            Math.sqrt(2 / Math.PI) *
            (1 + 3 * 0.044715 * x * x)
        )
      }
    }
  })
}

export function featureExample(features: number): Graph {
  if (!Number.isInteger(features) || features < 1 || features > 32)
    throw new Error('Use one to 32 input features for this template.')
  const center = (features - 1) * 55
  const inputs = Array.from({ length: features }, (_, i) =>
    node(
      'x' + i,
      'input',
      'x' +
        String(i + 1).replace(
          /\d/g,
          (digit) => '₀₁₂₃₄₅₆₇₈₉'[Number(digit)],
        ),
      30,
      i * 110,
    ),
  )
  const first = node('n1', 'neuron', 'N₁', 250, center - 65, {
    activation: 'relu',
    bias: 0.1,
  })
  const second = node('n2', 'neuron', 'N₂', 250, center + 65, {
    activation: 'relu',
    bias: -0.2,
  })
  const readout = node('sum', 'neuron', 'Logit', 490, center)
  const output = node('y', 'output', 'y', 710, center)
  return {
    version: 1,
    nodes: [...inputs, first, second, readout, output],
    edges: [
      ...inputs.flatMap((n, i) => [
        edge(n.id, 'n1', i === 0 ? 0.8 : 0.7),
        edge(n.id, 'n2', i % 2 ? -1 : 1),
      ]),
      edge('n1', 'sum', 1),
      edge('n2', 'sum', -2),
      edge('sum', 'y'),
    ],
  }
}
