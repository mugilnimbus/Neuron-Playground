import { NumberInput } from './number-input.tsx'
import { useState } from 'react'
import Papa from 'papaparse'
import { api } from './api.ts'
import type { Dataset, Sample, SavedDataset, Split } from './api.ts'
import { Chart, downloadFile, format, palette } from './charts.tsx'

import {generate, generators, initialDataset} from './presets.ts'
import type {Generator} from './presets.ts'
export {generate, initialDataset} from './presets.ts'
type Csv = { headers: string[]; data: string[][] }
export function Datasets({
  data,
  active = true,
  set,
  locked,
  onSave,
  saved = [],
}: {
  data: Dataset
  active?: boolean
  set: (data: Dataset) => void
  locked: boolean
  onSave?: (name: string, data: Dataset) => void
  saved?: SavedDataset[]
}) {
  const [name, setName] = useState('')
  const [savedMessage, setSavedMessage] = useState('')
  const [kind, setKind] = useState<Generator | 'custom'>('quadratic')
  const [expression, setExpression] = useState('sin(x)')
  const [dimensions, setDimensions] = useState(1)
  const [generating, setGenerating] = useState(false)
  const [count, setCount] = useState(160)
  const [range, setRange] = useState(3)
  const [noise, setNoise] = useState(0.1)
  const [csv, setCsv] = useState<Csv | null>(null)
  const [features, setFeatures] = useState<number[]>([])
  const [targets, setTargets] = useState<number[]>([])
  const [weight, setWeight] = useState(-1)
  const [split, setSplit] = useState<Split | null>(null)
  const [error, setError] = useState('')
  const [row, setRow] = useState(0)
  const [point, setPoint] = useState('0')
  const [target, setTarget] = useState('0')
  function change(next: Dataset) {
    setError('')
    setSavedMessage('')
    setSplit(null)
    set(next)
  }
  async function generateDataset() {
    if (kind !== 'custom') {
      const config = generators.find(g => g[0] === kind)!
      change({
        ...data,
        task: config[3] ? 'classification' : 'regression',
        categories: config[3] ? [{name: 'Class 1', color: '#62b9ee'}, {name: 'Class 2', color: '#ed8cb8'}] : [],
        featureNames: Array.from({length: config[2]}, (_, i) => 'X' + (i + 1)),
        samples: generate(kind, count, range, noise, data.seed),
      })
      return
    }
    setGenerating(true)
    try {
      let seed = data.seed
      const rng = () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
        return seed / 4294967296
      }
      const features = Array.from({ length: count }, () =>
        Array.from({ length: dimensions }, () => range * (2 * rng() - 1)),
      )
      const response = await api<{ values: number[] }>('expression', {
        expression,
        features,
      })
      change({
        ...data,
        task: 'regression',
        categories: [],
        featureNames: Array.from({length: dimensions}, (_, i) => 'X' + (i + 1)),
        samples: features.map((x, i) => ({
          x,
          y: [response.values[i] + noise * (2 * rng() - 1)],
          weight: 1,
        })),
      })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setGenerating(false)
    }
  }
  const csvExport = () => {
    const first = data.samples[0]
    if (!first) return
    const headers = [
      ...first.x.map((_, i) => 'x' + (i + 1)),
      ...first.y.map((_, i) => 'y' + (i + 1)),
      'weight',
    ]
    downloadFile(
      'dataset.csv',
      Papa.unparse([
        headers,
        ...data.samples.map((s) => [...s.x, ...s.y, s.weight]),
      ]),
      'text/csv',
    )
  }
  return (
    <section className="studio" aria-label="Dataset Studio">
      {onSave && (
        <fieldset disabled={locked}>
          <legend>Dataset library</legend>
          <div className="form-row">
            <label>
              Dataset name
              <input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button
              disabled={!name.trim() || !data.samples.length}
              onClick={() => {
                setError('')
                setSavedMessage('')
                try {
                  const width = data.samples[0].x.length
                  const targetWidth = data.samples[0].y.length
                  if (
                    !data.samples.every(
                      (row) =>
                        row.x.length === width &&
                        row.y.length === targetWidth &&
                        [...row.x, ...row.y, row.weight].every(
                          Number.isFinite,
                        ) &&
                        row.weight > 0,
                    )
                  )
                    throw new Error(
                      'Fix the dataset shape and invalid values before saving.',
                    )
                  if (saved.some((item) => item.name === name.trim()))
                    throw new Error('Choose a different dataset name.')
                  if (saved.length >= 20)
                    throw new Error(
                      'The library holds up to 20 saved datasets.',
                    )
                  onSave(name.trim(), data)
                  setSavedMessage(
                    'Dataset saved. Select an input node to use it.',
                  )
                } catch (error) {
                  setError((error as Error).message)
                }
              }}
            >
              Save dataset
            </button>
            <label>
              Open saved dataset
              <select
                value=""
                onChange={(e) => {
                  const entry = saved.find((item) => item.id === e.target.value)
                  if (entry) {
                    change(entry.data)
                    setName(entry.name + ' copy')
                  }
                }}
              >
                <option value="" disabled>
                  Select a saved dataset
                </option>
                {saved.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.data.samples.length} points ·{' '}
                    {item.data.samples[0].x.length} features
                  </option>
                ))}
              </select>
            </label>
          </div>
          {savedMessage && <p role="status">{savedMessage}</p>}
        </fieldset>
      )}
      <fieldset disabled={locked}>
        <legend>Generate samples</legend>
        <div className="form-row">
          <label>
            Dataset
            <select
              aria-label="Dataset generator"
              value={kind}
              onChange={(e) => setKind(e.target.value as Generator | 'custom')}
            >
              {generators.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
              <option value="custom">Custom expression</option>
            </select>
          </label>
          <label>
            Samples
            <NumberInput
              type="number"
              min={3}
              max={20000}
              value={count}
              onChange={(e) => setCount(e.target.valueAsNumber)}
            />
          </label>
          <label>
            Range ±
            <NumberInput
              type="number"
              min={0.01}
              step={0.1}
              value={range}
              onChange={(e) => setRange(e.target.valueAsNumber)}
            />
          </label>
          <label>
            Noise
            <NumberInput
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={noise}
              onChange={(e) => setNoise(e.target.valueAsNumber)}
            />
          </label>
          <label>
            Seed
            <NumberInput
              type="number"
              min={0}
              max={4294967295}
              value={data.seed}
              onChange={(e) =>
                change({ ...data, seed: e.target.valueAsNumber })
              }
            />
          </label>
          <button
            className="primary"
            disabled={
              generating ||
              !Number.isInteger(count) ||
              count < 3 ||
              count > 20000 ||
              !(range > 0) ||
              !(noise >= 0 && noise <= 1) ||
              !Number.isInteger(data.seed)
            }
            onClick={() => void generateDataset()}
          >
            Generate
          </button>
        </div>
        {generators.find((entry) => entry[0] === kind)?.[3] && (
          <p className="muted">
            Each sample has numeric feature columns and a target class of 0 or
            1. The two spiral arms use different class labels.
          </p>
        )}
        {kind === 'custom' && (
          <div className="form-row">
            <label>
              Expression
              <input
                value={expression}
                maxLength={256}
                onChange={(e) => setExpression(e.target.value)}
              />
            </label>
            <label>
              Dimensions
              <select
                value={dimensions}
                onChange={(e) => setDimensions(Number(e.target.value))}
              >
                {[1, 2, 3].map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
            <small>
              Use x, x1–x3, +, −, *, /, **, sin, cos, tan, abs, sqrt, tanh, exp,
              and log.
            </small>
          </div>
        )}
      </fieldset>
      <fieldset disabled={locked}>
        <legend>Import CSV</legend>
        <label>
          <input
            type="file"
            aria-label="CSV file"
            accept=".csv,text/csv"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              if (file.size > 10 * 1024 * 1024) {
                setError('Choose a CSV file below 10 MiB.')
                return
              }
              const parsed = Papa.parse<string[]>(await file.text(), {
                skipEmptyLines: 'greedy',
              })
              if (parsed.errors.length || parsed.data.length < 4) {
                setError(
                  'Use a valid CSV with headers and at least three data rows.',
                )
                return
              }
              const [headers, ...rows] = parsed.data
              if (rows.some((r) => r.length !== headers.length)) {
                setError('Every row needs the same number of columns.')
                return
              }
              setCsv({ headers, data: rows })
              setFeatures([0])
              setTargets([headers.length - 1])
              setWeight(-1)
              setError('')
            }}
          />
        </label>
        {csv && (
          <div className="form-row csv-mapping">
            {(
              [
                ['Features', features, setFeatures],
                ['Targets', targets, setTargets],
              ] as const
            ).map(([label, values, update]) => (
              <label key={label}>
                {label}
                <select
                  multiple
                  value={values.map(String)}
                  onChange={(e) =>
                    update(
                      Array.from(e.target.selectedOptions, (o) =>
                        Number(o.value),
                      ),
                    )
                  }
                >
                  {csv.headers.map((header, i) => (
                    <option key={i} value={i}>
                      {i + 1} · {header}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Weights
              <select
                value={weight}
                onChange={(e) => setWeight(Number(e.target.value))}
              >
                <option value={-1}>Uniform</option>
                {csv.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={() => {
                const cols = [
                  ...features,
                  ...targets,
                  ...(weight < 0 ? [] : [weight]),
                ]
                if (
                  !features.length ||
                  !targets.length ||
                  new Set(cols).size !== cols.length
                ) {
                  setError(
                    'Select different columns for features, targets, and weights.',
                  )
                  return
                }
                if (csv.data.length > 20000) {
                  setError('Use at most 20,000 samples.')
                  return
                }
                for (const [i, r] of csv.data.entries())
                  if (
                    cols.some(
                      (c) => !r[c]?.trim() || !Number.isFinite(Number(r[c])),
                    ) ||
                    (weight >= 0 && Number(r[weight]) <= 0)
                  ) {
                    setError(
                      'Fix the missing or invalid value on CSV row ' +
                        (i + 2) +
                        '.',
                    )
                    return
                  }
                change({
                  ...data,
                  samples: csv.data.map((r) => ({
                    x: features.map((i) => Number(r[i])),
                    y: targets.map((i) => Number(r[i])),
                    weight: weight < 0 ? 1 : Number(r[weight]),
                  })),
                })
              }}
            >
              Import mapped columns
            </button>
          </div>
        )}
      </fieldset>
      <fieldset disabled={locked}>
        <legend>Split and normalize</legend>
        <div className="form-row">
          <label>
            Validation fraction
            <NumberInput
              type="number"
              min={0.01}
              max={0.98}
              step={0.05}
              value={data.validation}
              onChange={(e) =>
                change({ ...data, validation: e.target.valueAsNumber })
              }
            />
          </label>
          <label>
            Test fraction
            <NumberInput
              type="number"
              min={0.01}
              max={0.98}
              step={0.05}
              value={data.test}
              onChange={(e) =>
                change({ ...data, test: e.target.valueAsNumber })
              }
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={data.normalize}
              onChange={(e) => change({ ...data, normalize: e.target.checked })}
            />
            Normalize from training split
          </label>
          <button
            onClick={() => {
              setError('')
              api<Split>('datasets/inspect', data)
                .then(setSplit)
                .catch((e) => setError(e.message))
            }}
          >
            Check dataset
          </button>
          <button onClick={csvExport}>Export CSV</button>
        </div>
        {split && (
          <p>
            {split.train.length} training · {split.validation.length} validation
            · {split.test.length} test. Mean:{' '}
            {split.mean.map(format).join(', ')}. Scale:{' '}
            {split.scale.map(format).join(', ')}.
          </p>
        )}
      </fieldset>
      {data.samples[0]?.x.length === 1 && data.samples[0]?.y.length === 1 && (
        <fieldset disabled={locked}>
          <legend>Edit points</legend>
          <div className="form-row">
            <label>
              Sample number
              <NumberInput
                type="number"
                min={1}
                max={data.samples.length}
                value={row + 1}
                onChange={(e) => {
                  const i = e.target.valueAsNumber - 1
                  const s = data.samples[i]
                  if (s) {
                    setRow(i)
                    setPoint(String(s.x[0]))
                    setTarget(String(s.y[0]))
                  }
                }}
              />
            </label>
            <label>
              Input x
              <NumberInput
                type="number"
                step="any"
                value={point}
                onChange={(e) => setPoint(e.target.value)}
              />
            </label>
            <label>
              Target y
              <NumberInput
                type="number"
                step="any"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
            <button
              onClick={() =>
                change({
                  ...data,
                  samples: [
                    ...data.samples,
                    { x: [Number(point)], y: [Number(target)], weight: 1 },
                  ],
                })
              }
            >
              Add point
            </button>
            <button
              onClick={() =>
                change({
                  ...data,
                  samples: data.samples.map((s, i) =>
                    i === row
                      ? { ...s, x: [Number(point)], y: [Number(target)] }
                      : s,
                  ),
                })
              }
            >
              Update point
            </button>
            <button
              disabled={data.samples.length <= 3}
              onClick={() => {
                change({
                  ...data,
                  samples: data.samples.filter((_, i) => i !== row),
                })
                setRow(0)
              }}
            >
              Remove point
            </button>
          </div>
        </fieldset>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {active && data.samples.length > 0 && (
        <>
          <div className="section-heading">
            <h3>Observed samples</h3>
            <span>
              {data.samples.length} rows · {data.samples[0]?.x.length ?? 0} features
            </span>
          </div>
          <Chart
            label="Observed samples"
            xLabel="Feature 1"
            series={
              data.samples[0]?.x.length === 2 &&
              data.samples.every((row) => row.y[0] === 0 || row.y[0] === 1)
                ? [0, 1].map((label) => ({
                    name: 'Class ' + label,
                    color: label === 0 ? palette[0] : palette[4],
                    points: data.samples
                      .filter((row) => row.y[0] === label)
                      .slice(0, 2000)
                      .map((row) => [row.x[0], row.x[1]]),
                    dots: true,
                  }))
                : [
                    {
                      name: 'Target',
                      color: palette[0],
                      points: data.samples
                        .slice(0, 2000)
                        .map((r) => [r.x[0], r.x.length === 2 ? r.x[1] : r.y[0]]),
                      dots: true,
                    },
                  ]
            }
          />
        </>
      )}
    </section>
  )
}
