export function histogram(
  values: (number | undefined)[],
  requestedBins = 10,
) {
  const valid = values.filter((value): value is number =>
    Number.isFinite(value),
  )
  const missing = values.length - valid.length
  if (!valid.length) return { bins: [], missing, count: 0 }
  const min = valid.reduce((a, b) => Math.min(a, b), Infinity)
  const max = valid.reduce((a, b) => Math.max(a, b), -Infinity)
  const count =
    min === max
      ? 1
      : Math.max(1, Math.min(50, Math.floor(requestedBins) || 10))
  const bins = Array.from({ length: count }, (_, i) => ({
    low: min * (1 - i / count) + max * (i / count),
    high: min * (1 - (i + 1) / count) + max * ((i + 1) / count),
    count: 0,
  }))
  for (const value of valid) {
    const index =
      min === max
        ? 0
        : Math.min(
            count - 1,
            Math.floor(
              (Number.isFinite(max - min)
                ? (value - min) / (max - min)
                : (value / 2 - min / 2) / (max / 2 - min / 2)) * count,
            ),
          )
    bins[index].count++
  }
  return { bins, missing, count: valid.length }
}
