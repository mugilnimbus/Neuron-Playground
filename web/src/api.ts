import { evaluator } from './graph.ts'
import type { Graph } from './graph.ts'

export type Sample = { x: number[]; y: number[]; weight: number }
export type Dataset = {
  samples: Sample[]
  seed: number
  validation: number
  test: number
  normalize: boolean
  task?: 'classification' | 'regression'
  categories?: { name: string; color: string }[]
  featureNames?: string[]
}
export type SavedDataset = { id: string; name: string; data: Dataset }
export type Settings = {
  loss: 'mse' | 'mae' | 'binary' | 'multiclass'
  optimizer: 'sgd' | 'momentum' | 'adam' | 'rmsprop'
  rate: number
  batch: number
  epochs: number
  seed: number
  device: 'auto' | 'cpu' | 'cuda'
  initialization: 'graph' | 'seeded'
  clip: number
  interval: number
}
export type Split = {
  mean: number[]
  scale: number[]
  train: number[]
  validation: number[]
  test: number[]
}
export type Checkpoint = {
  graph: Graph
  epoch: number
  step: number
  cursor: number
  optimizer: Record<string, Record<string, number | number[]>>
}
export type BatchTrace = Record<
  string,
  {
    z: number[][]
    a: number[][]
    terms?: number[][][]
    da?: number[][] | null
    dz?: number[][] | null
  }
>
export type Run = {
  id: string
  graph: Graph
  elapsed: number
  epoch: number
  step: number
  device: 'cpu' | 'cuda'
  status: 'running' | 'paused' | 'completed' | 'stopped' | 'failed'
  phase: 'ready' | 'forward' | 'loss' | 'backward'
  error: string | null
  metrics: {
    epoch: number
    step: number
    training: number
    validation: number
  }[]
  checkpoints: Checkpoint[]
  split: Split
  details: {
    trace?: BatchTrace
    loss?: number
    gradients?: {
      weights: Record<string, number>
      biases: Record<string, number>
    }
    before?: Graph
    after?: Graph
  }
}
export type Evaluation = { predictions: number[][]; trace: BatchTrace }
export const settingsDefault: Settings = {
  loss: 'mse',
  optimizer: 'adam',
  rate: 0.02,
  batch: 32,
  epochs: 50,
  seed: 7,
  device: 'auto',
  initialization: 'graph',
  clip: 0,
  interval: 1,
}
export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api/' + path, {
    signal,
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
  })
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}))
    const detail = problem.detail
    throw new Error(
      typeof detail === 'string'
        ? detail
        : detail
            ?.map(
              (item: { loc: unknown[]; msg: string }) =>
                item.loc.slice(1).join('.') + ' · ' + item.msg,
            )
            .join('; ') || 'Request failed.',
    )
  }
  return response.headers.get('content-type')?.includes('application/json')
    ? response.json()
    : (response.text() as Promise<T>)
}

export async function evaluateGraph(
  graph: Graph,
  features: number[][],
  nodes?: string[],
  signal?: AbortSignal,
): Promise<Evaluation> {
  if (import.meta.env.MODE === 'local-app')
    return api<Evaluation>('evaluate', { graph, features, nodes }, signal)
  const evaluate = evaluator(graph)
  const trace: BatchTrace = Object.create(null)
  const predictions: number[][] = []
  const outputs = graph.nodes.filter((n) => n.kind === 'output')
  for (const row of features) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const result = evaluate(row)
    predictions.push(outputs.flatMap((n) => result[n.id].a))
    for (const [id, value] of Object.entries(result)) {
      if (nodes && !nodes.includes(id)) continue
      trace[id] ??= { z: [], a: [] }
      trace[id].z.push(value.z)
      trace[id].a.push(value.a)
    }
  }
  return { trace, predictions }
}
