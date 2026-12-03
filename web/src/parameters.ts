import type { Graph } from './graph.ts'

export type ParameterReset = {
  mode: 'normal' | 'uniform' | 'fixed'
  seed: number
  mean: number
  spread: number
  min: number
  max: number
  value: number
  bias?: number
  nodes?: string[]
}
export const resetDefaults: ParameterReset = {
  mode: 'normal',
  seed: 7,
  mean: 0,
  spread: 0.5,
  min: -1,
  max: 1,
  value: 0,
  bias: 0,
}
export function resetParameters(
  graph: Graph,
  options: ParameterReset,
): Graph {
  if (
    !Number.isInteger(options.seed) ||
    options.seed < 0 ||
    options.seed > 4294967295
  )
    throw new Error('Use a whole seed from 0 to 4294967295.')
  if (
    ![
      options.mean,
      options.spread,
      options.min,
      options.max,
      options.value,
      options.bias ?? 0,
    ].every(Number.isFinite)
  )
    throw new Error('Reset parameters must be finite numbers.')
  if (options.mode === 'uniform' && options.min > options.max)
    throw new Error('The minimum weight must not exceed the maximum.')
  if (options.mode === 'normal' && options.spread < 0)
    throw new Error('The standard deviation must be zero or greater.')
  let seed = options.seed >>> 0
  const random = () => {
    let value = (seed += 0x6d2b79f5)
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
  const selected = new Set(
    graph.nodes
      .filter(
        (n) =>
          n.kind === 'neuron' &&
          (!options.nodes || options.nodes.includes(n.id)),
      )
      .map((n) => n.id),
  )
  if (!selected.size)
    throw new Error('Select at least one neuron to reset.')
  const weight = () =>
    options.mode === 'fixed'
      ? options.value
      : options.mode === 'uniform'
        ? options.min + random() * (options.max - options.min)
        : options.mean +
          options.spread *
            Math.sqrt(
              -2 * Math.log(Math.max(Number.MIN_VALUE, random())),
            ) *
            Math.cos(2 * Math.PI * random())
  const edges = graph.edges.map((edge) =>
    selected.has(edge.target) ? { ...edge, weight: weight() } : edge,
  )
  if (edges.some((edge) => !Number.isFinite(edge.weight)))
    throw new Error(
      'The reset produced an out-of-range weight. Use smaller values.',
    )
  return {
    ...graph,
    edges,
    nodes: graph.nodes.map((n) =>
      selected.has(n.id) && options.bias !== undefined
        ? { ...n, bias: options.bias }
        : n,
    ),
  }
}

// Change only fields edited by the person. Keep unrelated learned parameters.
export function applyGraphEdit(
  from: Graph,
  to: Graph,
  current: Graph,
): Graph {
  function changed<T extends { id: string }>(
    old: T[],
    next: T[],
    live: T[],
  ): T[] {
    const removed = new Set(
      old
        .filter((item) => !next.some((n) => n.id === item.id))
        .map((item) => item.id),
    )
    const result = live
      .filter((item) => !removed.has(item.id))
      .map((item) => {
        const before = old.find((n) => n.id === item.id),
          after = next.find((n) => n.id === item.id)
        if (!before || !after) return item
        const patch = Object.fromEntries(
          Object.keys(after)
            .filter(
              (key) =>
                !Object.is(
                  before[key as keyof T],
                  after[key as keyof T],
                ),
            )
            .map((key) => [key, after[key as keyof T]]),
        )
        return Object.keys(patch).length ? { ...item, ...patch } : item
      })
    next.forEach((item, index) => {
      if (
        !old.some((n) => n.id === item.id) &&
        !result.some((n) => n.id === item.id)
      )
        result.splice(index, 0, item)
    })
    return result
  }
  return {
    ...current,
    nodes: changed(from.nodes, to.nodes, current.nodes),
    edges: changed(from.edges, to.edges, current.edges),
    layers: changed(
      from.layers ?? [],
      to.layers ?? [],
      current.layers ?? [],
    ),
  }
}
