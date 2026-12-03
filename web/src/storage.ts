import type { Dataset, SavedDataset, Settings } from './api.ts'
import { order } from './graph.ts'
import type { Graph } from './graph.ts'
import type { DockLayout } from './docking.tsx'
import type { SavedRun } from './lab.tsx'

export type Project = {
  version: 1
  id?: string
  name?: string
  graph: Graph
  dataset: Dataset
  datasetDraft?: Dataset
  savedDatasets?: SavedDataset[]
  activeDatasetId?: string
  settings: Settings
  runs: SavedRun[]
  prefs: {
    domain: number[]
    samples: number
    units: string
    probe: number[]
    selected: string
    theme: string
    palette?: string
    grid: boolean
    legend: boolean
    tab?: string
    view?: string
    plotOrder?: string[]
    plotDetailPosition?: 'top' | 'bottom'
    dock?: DockLayout
  }
}
export type ProjectFile = {
  filename: string
  name: string
  path: string
  revision: string
  modified: string
  size: number
}
export type ProjectBinding = ProjectFile & { projectId: string }
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('neuron-playground', 1)
    request.onupgradeneeded = () =>
      request.result.createObjectStore('projects')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function recover(): Promise<Project | undefined> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const tx = database.transaction('projects', 'readonly')
    const request = tx.objectStore('projects').get('current')
    tx.oncomplete = () => {
      database.close()
      resolve(request.result)
    }
    tx.onabort = () => {
      database.close()
      reject(tx.error)
    }
  })
}
export async function save(
  project: Project,
  binding?: ProjectBinding | null,
): Promise<void> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const tx = database.transaction('projects', 'readwrite')
    tx.objectStore('projects').put(project, 'current')
    if (binding === null)
      tx.objectStore('projects').delete('file-binding')
    else if (binding)
      tx.objectStore('projects').put(binding, 'file-binding')
    tx.oncomplete = () => {
      database.close()
      resolve()
    }
    tx.onabort = () => {
      database.close()
      reject(tx.error)
    }
  })
}

export async function projectBinding(): Promise<
  ProjectBinding | undefined
> {
  const database = await open()
  return new Promise((resolve, reject) => {
    const tx = database.transaction('projects', 'readonly')
    const request = tx.objectStore('projects').get('file-binding')
    tx.oncomplete = () => {
      database.close()
      const result = request.result
      resolve(
        result &&
          typeof result.filename === 'string' &&
          typeof result.path === 'string' &&
          typeof result.projectId === 'string' &&
          /^[a-f0-9]{64}$/.test(result.revision)
          ? result
          : undefined,
      )
    }
    tx.onabort = () => {
      database.close()
      reject(tx.error)
    }
  })
}

function object(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' && value !== null && !Array.isArray(value)
  )
}
function numbers(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(Number.isFinite)
}
function dataset(value: unknown, draft = false): value is Dataset {
  return (
    object(value) &&
    (value.task === undefined ||
      value.task === null ||
      ['classification', 'regression'].includes(String(value.task))) &&
    (value.featureNames === undefined ||
      (Array.isArray(value.featureNames) &&
        value.featureNames.length <= 256 &&
        value.featureNames.every(
          (n) => typeof n === 'string' && n.length <= 80,
        ))) &&
    (value.categories === undefined ||
      (Array.isArray(value.categories) &&
        value.categories.length <= 32 &&
        value.categories.every(
          (c) =>
            object(c) &&
            typeof c.name === 'string' &&
            c.name.length <= 80 &&
            typeof c.color === 'string' &&
            /^#[a-fA-F0-9]{6}$/.test(c.color),
        ))) &&
    Array.isArray(value.samples) &&
    value.samples.length <= 20000 &&
    value.samples.every(
      (row) =>
        object(row) &&
        numbers(row.x) &&
        numbers(row.y) &&
        row.x.length > 0 &&
        row.x.length <= 256 &&
        (draft || row.y.length > 0) &&
        row.y.length <= 256 &&
        typeof row.weight === 'number' &&
        Number.isFinite(row.weight) &&
        row.weight > 0,
    ) &&
    Number.isInteger(value.seed) &&
    typeof value.normalize === 'boolean' &&
    typeof value.validation === 'number' &&
    value.validation > 0 &&
    value.validation < 1 &&
    typeof value.test === 'number' &&
    value.test > 0 &&
    value.test < 1 &&
    value.validation + value.test < 1
  )
}
function settings(value: unknown) {
  return (
    object(value) &&
    typeof value.loss === 'string' &&
    ['mse', 'mae', 'binary', 'multiclass'].includes(value.loss) &&
    typeof value.optimizer === 'string' &&
    ['sgd', 'momentum', 'adam', 'rmsprop'].includes(value.optimizer) &&
    typeof value.device === 'string' &&
    ['auto', 'cpu', 'cuda'].includes(value.device) &&
    typeof value.initialization === 'string' &&
    ['graph', 'seeded'].includes(value.initialization) &&
    ['rate', 'clip', 'seed', 'epochs', 'batch', 'interval'].every(
      (key) => Number.isFinite(value[key]),
    )
  )
}
export function validateProject(value: unknown): Project {
  if (
    object(value) &&
    ((value.name !== undefined &&
      (typeof value.name !== 'string' ||
        !value.name.trim() ||
        value.name.length > 120)) ||
      (value.id !== undefined &&
        (typeof value.id !== 'string' ||
          !/^[\w-]{1,80}$/.test(value.id))))
  )
    throw new Error('The project name or identifier is invalid.')
  if (
    !object(value) ||
    value.version !== 1 ||
    !object(value.graph) ||
    !object(value.prefs) ||
    !Array.isArray(value.runs) ||
    value.runs.length > 20 ||
    !dataset(value.dataset) ||
    !settings(value.settings)
  )
    throw new Error('Choose a valid version 1 project file.')
  const p = value.prefs
  if (
    !numbers(p.domain) ||
    p.domain.length !== 2 ||
    !numbers(p.probe) ||
    !Number.isInteger(p.samples) ||
    typeof p.units !== 'string' ||
    typeof p.selected !== 'string' ||
    !['light', 'dark'].includes(String(p.theme)) ||
    (p.palette !== undefined &&
      (typeof p.palette !== 'string' ||
        !['violet', 'graphite', 'slate', 'stone', 'amber', 'lime', 'yellow'].includes(p.palette))) ||
    typeof p.grid !== 'boolean' ||
    typeof p.legend !== 'boolean'
  )
    throw new Error('The project has invalid view settings.')
  if (
    value.datasetDraft !== undefined &&
    !dataset(value.datasetDraft, true)
  )
    throw new Error('The dataset draft is invalid.')
  if (value.savedDatasets !== undefined) {
    if (
      !Array.isArray(value.savedDatasets) ||
      value.savedDatasets.length > 20 ||
      value.savedDatasets.some(
        (saved) =>
          !object(saved) ||
          typeof saved.id !== 'string' ||
          typeof saved.name !== 'string' ||
          !saved.name.trim() ||
          saved.name.length > 80 ||
          !dataset(saved.data) ||
          !saved.data.samples.length,
      )
    ) {
      throw new Error('The saved dataset library is invalid.')
    }
    if (
      new Set(value.savedDatasets.map((saved) => saved.id)).size !==
      value.savedDatasets.length
    )
      throw new Error('Saved dataset IDs must be unique.')
  }
  if (
    value.activeDatasetId !== undefined &&
    typeof value.activeDatasetId !== 'string'
  )
    throw new Error('The input dataset selection is invalid.')
  if (
    p.dock !== undefined &&
    (!object(p.dock) ||
      !['graphs', 'inspector'].includes(String(p.dock.side)) ||
      typeof p.dock.sideWidth !== 'number' ||
      !Number.isFinite(p.dock.sideWidth) ||
      typeof p.dock.bottomHeight !== 'number' ||
      !Number.isFinite(p.dock.bottomHeight))
  )
    throw new Error('The panel layout is invalid.')
  if (
    p.plotOrder !== undefined &&
    (!Array.isArray(p.plotOrder) ||
      p.plotOrder.length > 256 ||
      new Set(p.plotOrder).size !== p.plotOrder.length ||
      p.plotOrder.some(
        (id) => typeof id !== 'string' || id.length > 80,
      ))
  )
    throw new Error('The micro graph order is invalid.')
  if (
    p.plotDetailPosition !== undefined &&
    !['top', 'bottom'].includes(String(p.plotDetailPosition))
  )
    throw new Error('The selected plot position is invalid.')
  if (object(p.dock)) {
    const d = p.dock
    const auxiliaries = ['graphs', 'inspector', 'evaluate', 'training']
    const movers = ['inspector', 'evaluate', 'training']
    if (
      d.hidden !== undefined &&
      (!Array.isArray(d.hidden) ||
        d.hidden.length > 4 ||
        new Set(d.hidden).size !== d.hidden.length ||
        d.hidden.some((id) => !auxiliaries.includes(String(id))))
    )
      throw new Error('The hidden card list is invalid.')
    if (
      d.movers !== undefined &&
      (!Array.isArray(d.movers) ||
        d.movers.length !== 3 ||
        new Set(d.movers).size !== 3 ||
        d.movers.some((id) => !movers.includes(String(id))))
    )
      throw new Error('The movable card order is invalid.')
    if (
      d.topFraction !== undefined &&
      (typeof d.topFraction !== 'number' ||
        !Number.isFinite(d.topFraction) ||
        d.topFraction < 0.2 ||
        d.topFraction > 0.8)
    )
      throw new Error('The row size is invalid.')
    if (
      d.columns !== undefined &&
      (!Array.isArray(d.columns) ||
        d.columns.length !== 2 ||
        d.columns.some(
          (row) =>
            !numbers(row) ||
            row.length > 3 ||
            row.some((value) => value <= 0 || value > 1),
        ))
    )
      throw new Error('The card widths are invalid.')
    if (
      d.mobileHeights !== undefined &&
      (!object(d.mobileHeights) ||
        Object.entries(d.mobileHeights).some(
          ([id, value]) =>
            !['network', ...auxiliaries].includes(id) ||
            typeof value !== 'number' ||
            !Number.isFinite(value) ||
            value < 220 ||
            value > 1200,
        ))
    )
      throw new Error('The mobile card sizes are invalid.')
  }
  const project = value as Project
  order(project.graph)
  for (const saved of project.runs) {
    if (
      !object(saved) ||
      !object(saved.run) ||
      typeof saved.run.id !== 'string' ||
      !settings(saved.settings) ||
      !dataset(saved.dataset) ||
      !Array.isArray(saved.run.checkpoints) ||
      !Array.isArray(saved.run.metrics) ||
      !Number.isFinite(saved.run.elapsed) ||
      !['cpu', 'cuda'].includes(saved.run.device)
    )
      throw new Error('The project has an invalid saved run.')
    order(saved.run.graph)
    for (const cp of saved.run.checkpoints) {
      if (
        !object(cp) ||
        !Number.isInteger(cp.epoch) ||
        !Number.isInteger(cp.step) ||
        !Number.isInteger(cp.cursor) ||
        !object(cp.optimizer)
      )
        throw new Error('The project has an invalid checkpoint.')
      order(cp.graph)
    }
    if (
      saved.run.metrics.some(
        (metric) =>
          !object(metric) ||
          ![
            metric.epoch,
            metric.step,
            metric.training,
            metric.validation,
          ].every(Number.isFinite),
      )
    )
      throw new Error('The project has invalid run metrics.')
  }
  return project
}
