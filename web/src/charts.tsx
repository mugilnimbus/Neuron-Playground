import { useEffect, useId, useMemo, useRef, useState } from 'react'

export type Series = {
  name: string
  color: string
  points: number[][]
  dots?: boolean
  dashed?: boolean
}
export const palette = [
  '#59aaff',
  '#b58bfa',
  '#53d5ac',
  '#eab86d',
  '#f782b5',
  '#7fdbea',
  '#b4da72',
  '#efa285',
]
export function format(value: number) {
  return Math.abs(value) > 9999 ||
    (value !== 0 && Math.abs(value) < 0.001)
    ? value.toExponential(2)
    : Number(value.toFixed(3)).toString()
}
export function Chart({
  series,
  probe,
  grid = true,
  compact = false,
  label,
  onProbe,
  xLabel = 'Original input x',
  exportable = false,
}: {
  series: Series[]
  probe?: number
  grid?: boolean
  compact?: boolean
  label: string
  onProbe?: (x: number) => void
  xLabel?: string
  exportable?: boolean
}) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const [selected, setSelected] = useState<number[] | null>(null)
  const [chartWidth, setChartWidth] = useState(780)
  const samples = useMemo(() =>
    series.flatMap((s) => s.points).filter((p) => p.every(Number.isFinite)),
    [series],
  )
  const width = compact
      ? 220
      : Math.max(280, Math.min(780, chartWidth)),
    height = compact ? 146 : 240
  const left = compact ? 38 : 57,
    right = width - 14,
    top = 12,
    bottom = height - 42
  const geometry = useMemo(() => {
    if (!samples.length) return undefined
    let xmin = Infinity,
      xmax = -Infinity,
      ymin = 0,
      ymax = 0.001
    for (const [x, y] of samples) {
      xmin = Math.min(xmin, x)
      xmax = Math.max(xmax, x)
      ymin = Math.min(ymin, y)
      ymax = Math.max(ymax, y)
    }
    if (xmax === xmin) {
      xmin -= 0.5
      xmax += 0.5
    }
    xmax = Math.max(xmax, xmin + 0.001)
    const pad = (ymax - ymin) * 0.08
    const px = (x: number) =>
      left + ((right - left) * (x - xmin)) / (xmax - xmin)
    const py = (y: number) =>
      bottom -
      ((bottom - top) * (y - ymin + pad)) / (ymax - ymin + 2 * pad)
    const marks = series.map((s) =>
      s.dots || s.points.length === 1 ? (
        <g key={s.name}>
          {s.points.map((p, i) => (
            <circle
              key={i}
              cx={px(p[0])}
              cy={py(p[1])}
              r={2.5}
              fill={s.color}
            />
          ))}
        </g>
      ) : (
        <polyline
          key={s.name}
          points={s.points
            .map((p) => [px(p[0]), py(p[1])].join(','))
            .join(' ')}
          stroke={s.color}
          fill="none"
          strokeWidth={compact ? 2.6 : 2.3}
          strokeDasharray={s.dashed ? '5 5' : undefined}
          vectorEffect="non-scaling-stroke"
        />
      ),
    )
    return { xmin, xmax, ymin, ymax, px, py, marks }
  }, [samples, series, left, right, bottom, compact])
  const populated = samples.length > 0
  useEffect(() => {
    const element = svg.current
    if (!element || compact) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0)
        setChartWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [compact, populated])
  if (!geometry)
    return (
      <div className="chart-empty">
        Connect the graph to see signals.
      </div>
    )
  const { xmin, xmax, ymin, ymax, px, py, marks } = geometry
  const fraction = compact ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]
  function download() {
    const copy = svg.current!.cloneNode(true) as SVGSVGElement
    const style = getComputedStyle(document.documentElement)
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    copy.style.setProperty(
      '--ui-muted',
      style.getPropertyValue('--ui-muted'),
    )
    copy.style.setProperty(
      '--ui-border',
      style.getPropertyValue('--ui-border'),
    )
    copy.style.setProperty(
      '--ui-text',
      style.getPropertyValue('--ui-text'),
    )
    const markup = new XMLSerializer().serializeToString(copy)
    downloadFile(label + '.svg', markup, 'image/svg+xml')
  }
  return (
    <>
      {exportable && (
        <button
          type="button"
          className="subtle chart-export"
          onClick={download}
        >
          Export SVG
        </button>
      )}
      <svg
        ref={svg}
        className="chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        aria-label={label}
        role="img"
        style={onProbe ? { cursor: 'crosshair' } : undefined}
        onPointerLeave={() => setSelected(null)}
        onPointerMove={(event) => {
          if (compact) return
          const matrix = event.currentTarget.getScreenCTM()
          if (!matrix) return
          const loc = new DOMPoint(
            event.clientX,
            event.clientY,
          ).matrixTransform(matrix.inverse())
          const x =
            xmin + ((xmax - xmin) * (loc.x - left)) / (right - left)
          const candidate = samples.reduce((a, b) =>
            Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a,
          )
          setSelected(candidate)
        }}
        onClick={(event) => {
          if (!onProbe) return
          const matrix = event.currentTarget.getScreenCTM()
          if (!matrix) return
          const loc = new DOMPoint(
            event.clientX,
            event.clientY,
          ).matrixTransform(matrix.inverse())
          if (
            loc.x < left ||
            loc.x > right ||
            loc.y < top ||
            loc.y > bottom
          )
            return
          const x =
            xmin + ((xmax - xmin) * (loc.x - left)) / (right - left)
          const candidate = samples.reduce((a, b) =>
            Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a,
          )
          setSelected(candidate)
          onProbe(candidate[0])
        }}
      >
        <defs>
          <clipPath id={id}>
            <rect
              x={left}
              y={top}
              width={right - left}
              height={bottom - top}
            />
          </clipPath>
        </defs>
        {fraction.map((f) => {
          const v = xmin + f * (xmax - xmin)
          const y = ymin + f * (ymax - ymin)
          return (
            <g
              key={f}
              fill="var(--ui-muted)"
              fontSize={compact ? 12 : 13}
              fontFamily="system-ui"
            >
              {grid && (
                <path
                  d={`M${px(v)},${top} V${bottom} M${left},${py(y)} H${right}`}
                  stroke="var(--ui-border)"
                  fill="none"
                />
              )}
              <text x={px(v)} y={bottom + 17} textAnchor="middle">
                {format(v)}
              </text>
              <text x={left - 8} y={py(y) + 4} textAnchor="end">
                {format(y)}
              </text>
            </g>
          )
        })}
        <path
          d={`M${left},${top} V${bottom} H${right}`}
          stroke="var(--ui-muted)"
          fill="none"
        />
        <text
          x={(left + right) / 2}
          y={height - 6}
          textAnchor="middle"
          fill="var(--ui-muted)"
          fontSize={compact ? 11 : 13}
          fontFamily="system-ui"
        >
          {xLabel}
        </text>
        <g clipPath={`url(#${id})`}>
          {probe !== undefined && probe >= xmin && probe <= xmax && (
            <line
              x1={px(probe)}
              x2={px(probe)}
              y1={top}
              y2={bottom}
              stroke="var(--ui-text)"
              opacity="0.48"
              strokeDasharray="4 4"
            />
          )}
          {marks}
          {selected && (
            <line
              x1={px(selected[0])}
              x2={px(selected[0])}
              y1={top}
              y2={bottom}
              stroke="var(--ui-text)"
              opacity="0.45"
            />
          )}
        </g>
        {selected && (
          <text
            x={right - 8}
            y={top + 14}
            textAnchor="end"
            fill="var(--ui-text)"
            fontSize="13"
          >
            {format(selected[0])}
          </text>
        )}
      </svg>
    </>
  )
}
export function downloadFile(
  name: string,
  text: string,
  mime = 'application/json',
) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
