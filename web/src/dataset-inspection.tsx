import { useMemo, useState } from 'react'
import type { Dataset } from './api.ts'
import { histogram } from './distributions.ts'
import { format } from './charts.tsx'
import { DatasetComparison } from './dataset-comparison.tsx'
import { NumberInput } from './number-input.tsx'

type Props = {
  data: Dataset
  dimensions: number
  task: string
  categories: NonNullable<Dataset['categories']>
  view: 'table' | 'histograms' | 'compare'
  theme: string
}
function Histogram({
  name,
  values,
  bins,
}: {
  name: string
  values: (number | undefined)[]
  bins: number
}) {
  const result = useMemo(() => histogram(values, bins), [values, bins])
  const maximum = Math.max(1, ...result.bins.map((bin) => bin.count))
  return (
    <article className="distribution-chart">
      <h3>{name}</h3>
      {result.count ? (
        <svg
          viewBox="0 0 400 230"
          role="img"
          aria-label={name + ' histogram'}
        >
          <desc>
            {result.bins
              .map(
                (bin) =>
                  format(bin.low) +
                  ' to ' +
                  format(bin.high) +
                  ': ' +
                  bin.count +
                  ' rows',
              )
              .join('; ')}
          </desc>
          <path
            d="M45 15V185H385"
            fill="none"
            stroke="var(--ui-control)"
          />
          <text x="37" y="189" textAnchor="end">
            0
          </text>
          <text x="37" y="25" textAnchor="end">
            {maximum}
          </text>
          <text
            x="12"
            y="100"
            textAnchor="middle"
            transform="rotate(-90 12 100)"
          >
            Count
          </text>
          {result.bins.map((bin, i) => (
            <rect
              key={i}
              x={46 + (338 * i) / result.bins.length}
              y={185 - (160 * bin.count) / maximum}
              width={Math.max(1, 338 / result.bins.length - 2)}
              height={(160 * bin.count) / maximum}
              fill="var(--ui-accent)"
              tabIndex={0}
              aria-label={
                format(bin.low) +
                ' to ' +
                format(bin.high) +
                ': ' +
                bin.count +
                ' rows'
              }
            >
              <title>
                {bin.low === bin.high
                  ? String(bin.low)
                  : '[' +
                    bin.low +
                    ', ' +
                    bin.high +
                    (i === result.bins.length - 1 ? ']' : ')')}
                : {bin.count} rows
              </title>
            </rect>
          ))}
          <text x="45" y="205">
            {format(result.bins[0].low)}
          </text>
          <text x="385" y="205" textAnchor="end">
            {format(result.bins.at(-1)!.high)}
          </text>
          <text x="215" y="225" textAnchor="middle">
            Value
          </text>
        </svg>
      ) : (
        <p className="muted">No numeric values yet.</p>
      )}
      <p className="muted">
        {result.count} values · {result.missing} missing
      </p>
    </article>
  )
}
export function DatasetInspection({
  data,
  dimensions,
  task,
  categories,
  view,
  theme,
}: Props) {
  const [page, setPage] = useState(0)
  const [bins, setBins] = useState(10)
  const pages = Math.max(1, Math.ceil(data.samples.length / 100))
  const activePage = Math.min(page, pages - 1)
  const start = activePage * 100
  const features = Array.from(
    { length: dimensions },
    (_, i) => data.featureNames?.[i] ?? 'X' + (i + 1),
  )
  const targets = Math.max(
    1,
    ...data.samples.map((sample) => sample.y.length),
  )
  const targetNames = Array.from({ length: targets }, (_, i) =>
    targets === 1 ? 'Target Y' : 'Target Y' + (i + 1),
  )
  const categoryCounts = categories.map((entry, index) => ({
    ...entry,
    index,
    count: data.samples.filter((sample) => sample.y[0] === index)
      .length,
  }))
  const unknown = data.samples.filter(
    (sample) =>
      !Number.isInteger(sample.y[0]) || !categories[sample.y[0]],
  ).length
  const maximum = Math.max(
    1,
    ...categoryCounts.map((entry) => entry.count),
  )
  if (view === 'compare')
    return (
      <DatasetComparison
        data={data}
        features={features}
        targets={targetNames}
        task={task}
        categories={categories}
        theme={theme}
      />
    )
  if (view === 'table')
    return (
      <section
        className="dataset-table-view"
        aria-label="Dataset table view"
      >
        <p className="muted">
          Read-only values for all points. Change points and labels in
          Plot. For single-feature numeric data, edit individual values in Import &amp; edit.
        </p>
        <div className="dataset-pagination">
          <span role="status">
            {data.samples.length
              ? start +
                1 +
                '–' +
                Math.min(start + 100, data.samples.length) +
                ' of ' +
                data.samples.length +
                ' rows'
              : 'No rows yet'}
          </span>
          <button
            disabled={!activePage}
            onClick={() => setPage(activePage - 1)}
          >
            Previous rows
          </button>
          <button
            disabled={activePage >= pages - 1}
            onClick={() => setPage(activePage + 1)}
          >
            Next rows
          </button>
        </div>
        <div
          className="table-wrap dataset-table-scroll"
          role="region"
          aria-label="Dataset rows"
          tabIndex={0}
        >
          <table>
            <caption>Dataset values</caption>
            <thead>
              <tr>
                <th scope="col">Row</th>
                {features.map((name, i) => (
                  <th scope="col" key={i}>
                    {name}
                  </th>
                ))}
                {targetNames.map((name) => (
                  <th scope="col" key={name}>
                    {name}
                  </th>
                ))}
                <th scope="col">Weight</th>
              </tr>
            </thead>
            <tbody>
              {data.samples
                .slice(start, start + 100)
                .map((sample, index) => (
                  <tr key={start + index}>
                    <th scope="row">{start + index + 1}</th>
                    {features.map((_, i) => (
                      <td key={i}>{sample.x[i] ?? '—'}</td>
                    ))}
                    {targetNames.map((_, i) => (
                      <td key={i}>
                        {sample.y[i] === undefined
                          ? 'Unlabelled'
                          : task === 'classification'
                            ? (categories[sample.y[i]]?.name ??
                                'Unknown category') +
                              ' (' +
                              sample.y[i] +
                              ')'
                            : String(sample.y[i])}
                      </td>
                    ))}
                    <td>{sample.weight ?? 1}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    )
  return (
    <section
      className="dataset-histograms"
      aria-label="Dataset histograms"
    >
      <div className="form-row">
        <label>
          Histogram bins
          <NumberInput
            min={1}
            max={50}
            value={bins}
            onChange={(event) => {
              const value = Number(event.target.value)
              if (Number.isInteger(value) && value >= 1 && value <= 50)
                setBins(value)
            }}
          />
        </label>
        <p className="muted">
          Each bar counts rows across the full dataset, including points
          outside the visible slice. Missing values are excluded.
        </p>
      </div>
      <div className="distribution-grid">
        {features.map((name, i) => (
          <Histogram
            key={'x' + i}
            name={name}
            bins={bins}
            values={data.samples.map((sample) => sample.x[i])}
          />
        ))}
        {task === 'classification' ? (
          <article
            className="distribution-chart"
            aria-label="Target category counts"
          >
            <h3>Target Y · category counts</h3>
            <div className="category-frequency">
              {categoryCounts.map((entry) => (
                <div key={entry.index}>
                  <span title={entry.name}>
                    {entry.name} ({entry.index})
                  </span>
                  <span className="category-frequency-track">
                    <span
                      style={{
                        width: (100 * entry.count) / maximum + '%',
                        background: entry.color,
                      }}
                    />
                  </span>
                  <strong>{entry.count}</strong>
                </div>
              ))}
            </div>
            <p className="muted">
              {data.samples.length - unknown} labelled · {unknown}{' '}
              missing or unknown
            </p>
          </article>
        ) : (
          targetNames.map((name, i) => (
            <Histogram
              key={'y' + i}
              name={name}
              bins={bins}
              values={data.samples.map((sample) => sample.y[i])}
            />
          ))
        )}
      </div>
    </section>
  )
}
