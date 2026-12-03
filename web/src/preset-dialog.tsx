import { usePlotColors } from './plot-theme.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { generate, generators } from './presets.ts'
import type { Generator } from './presets.ts'
import type { Dataset } from './api.ts'
import { Plot } from './spatial.tsx'
import { Chart, palette } from './charts.tsx'

export function PresetDialog({
  use,
  close,
  theme,
}: {
  use: (data: Dataset) => void
  close: () => void
  theme: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const colors = usePlotColors()
  const [preset, setPreset] = useState<Generator>('spiral')
  useEffect(() => {
    const element = dialog.current!
    const opener = document.activeElement as HTMLElement | null
    element.showModal()
    return () => {
      element.close()
      opener?.focus()
    }
  }, [])
  const config = generators.find((g) => g[0] === preset)!
  const data = useMemo<Dataset>(
    () => ({
      samples: generate(preset, 300, 3, 0, 7),
      seed: 7,
      validation: 0.2,
      test: 0.2,
      normalize: false,
      task: generators.find((g) => g[0] === preset)![3]
        ? 'classification'
        : 'regression',
      featureNames: Array.from(
        { length: generators.find((g) => g[0] === preset)![2] },
        (_, i) => 'X' + (i + 1),
      ),
      categories: [
        { name: 'Class 1', color: palette[0] },
        { name: 'Class 2', color: palette[4] },
      ],
    }),
    [preset],
  )
  return (
    <dialog
      ref={dialog}
      className="dataset-modal preset-modal"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header className="studio-header">
        <div>
          <h2>Dataset presets</h2>
          <p>Explore a dataset with the network's current parameters.</p>
        </div>
        <button onClick={close}>Close</button>
      </header>
      <div className="preset-body">
        <label>
          Dataset preset
          <select
            aria-label="Dataset preset"
            value={preset}
            onChange={(e) => setPreset(e.target.value as Generator)}
          >
            {generators.map(([id, name, dims]) => (
              <option key={id} value={id}>
                {name} · {dims} features
              </option>
            ))}
          </select>
        </label>
        <p>
          {config[2]} input features ·{' '}
          {config[3] ? 'two target categories' : 'numeric target Y'} · 300
          points
        </p>
        {config[2] === 1 ? (
          <Chart
            label="Preset preview"
            xLabel="X1"
            series={[
              {
                name: 'Target Y',
                color: colors[0],
                dots: true,
                points: data.samples.map((p) => [p.x[0], p.y[0]]),
              },
            ]}
          />
        ) : (
          <Plot
            label="Preset preview"
            theme={theme}
            axes={['X1', 'X2', ...(config[2] === 3 ? ['X3'] : [])]}
            data={[
              {
                type: config[2] === 3 ? 'scatter3d' : 'scatter',
                mode: 'markers',
                x: data.samples.map((p) => p.x[0]),
                y: data.samples.map((p) => p.x[1]),
                ...(config[2] === 3
                  ? { z: data.samples.map((p) => p.x[2]) }
                  : {}),
                marker: {
                  size: config[2] === 3 ? 4 : 7,
                  color: config[3]
                    ? data.samples.map((p) =>
                        p.y[0] === 0 ? palette[0] : palette[4],
                      )
                    : data.samples.map((p) => p.y[0]),
                  colorscale: 'Viridis',
                  showscale: !config[3],
                },
              },
            ]}
          />
        )}
      </div>
      <footer className="studio-footer">
        <p>
          Use the local app to draw points, paint categories, and save your
          own datasets.
        </p>
        <button
          className="primary"
          onClick={() => {
            use(data)
            close()
          }}
        >
          Use preset
        </button>
      </footer>
    </dialog>
  )
}
