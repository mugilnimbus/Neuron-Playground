import { createContext, useContext } from 'react'

// Muted plot colors are separate from the stronger interface accents.
const anchors: Record<string, Record<string, string[]>> = {
  violet: { dark: ['#b7a3d6', '#7fb5ae', '#c89fb4'], light: ['#7c628f', '#467873', '#8e6379'] },
  graphite: { dark: ['#92aecb', '#c3ad96', '#9da8c4'], light: ['#526f8d', '#866c54', '#66708a'] },
  slate: { dark: ['#8db9c2', '#c3a5ae', '#9cb5ac'], light: ['#4b757e', '#896671', '#5a7568'] },
  stone: { dark: ['#a0bba5', '#b1a8c5', '#c0b59c'], light: ['#5a7561', '#776887', '#796d51'] },
  amber: { dark: ['#cfb58e', '#92adbf', '#c49f92'], light: ['#846a47', '#547387', '#8a665a'] },
  lime: { dark: ['#b5c194', '#9baecd', '#b5bda6'], light: ['#6c7648', '#5e7392', '#6a745b'] },
  yellow: { dark: ['#d6c992', '#a4b3cf', '#c7bb9b'], light: ['#7e6f40', '#5c7394', '#7f6f54'] },
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const hex = (values: number[]) => '#' + values.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
export function plotColors(palette: string, theme: string): string[] {
  const [primary, opposite, secondary] = (anchors[palette] ?? anchors.violet)[theme] ?? anchors.violet.dark
  return [primary, opposite, secondary, ...[0.25, 0.5, 0.75].map((t) =>
    hex(rgb(primary).map((v, i) => v + (rgb(opposite)[i] - v) * t)),
  )]
}
const heatPairs = new WeakMap<string[], number[][]>()
export function heatChannels(colors: string[]) {
  let pair = heatPairs.get(colors)
  if (!pair) {
    pair = [rgb(colors[0]), rgb(colors[1])]
    heatPairs.set(colors, pair)
  }
  return pair
}
export function heatColor(colors: string[], value: number, alpha = 1) {
  const [first, second] = heatChannels(colors)
  return 'rgba(' + [...first.map((v, i) => Math.round(v + (second[i] - v) * value)), alpha].join(',') + ')'
}
export const PlotTheme = createContext(plotColors('violet', 'dark'))
export const usePlotColors = () => useContext(PlotTheme)
