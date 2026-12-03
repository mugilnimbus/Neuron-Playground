export const cardIds = [
  'network',
  'graphs',
  'inspector',
  'evaluate',
  'training',
] as const
export type CardId = (typeof cardIds)[number]
export type Auxiliary = Exclude<CardId, 'network'>
export type Mover = Exclude<Auxiliary, 'graphs'>
export type DockLayout = {
  side: 'graphs' | 'inspector'
  sideWidth: number
  bottomHeight: number
  hidden?: Auxiliary[]
  movers?: Mover[]
  topFraction?: number
  columns?: number[][]
  mobileHeights?: Partial<Record<CardId, number>>
}
export const defaultDock: DockLayout = {
  side: 'graphs',
  sideWidth: 430,
  bottomHeight: 320,
}
export const moverIds: Mover[] = ['inspector', 'evaluate', 'training']
export function visibleCards(
  layout: DockLayout,
  local = true,
): CardId[] {
  const movers = layout.movers ?? moverIds
  return (['network', 'graphs', ...movers] as CardId[]).filter(
    (id) =>
      id === 'network' ||
      (!layout.hidden?.includes(id) && (local || id !== 'training')),
  )
}
export function cardRows(ids: CardId[]): CardId[][] {
  return ids.length <= 2 ? [ids] : [ids.slice(0, 2), ids.slice(2)]
}
export function weights(
  layout: DockLayout,
  row: number,
  count: number,
): number[] {
  const saved = layout.columns?.[row]
  if (
    !saved ||
    saved.length !== count ||
    saved.some((value) => !Number.isFinite(value) || value <= 0)
  )
    return Array.from({ length: count }, () => 1 / count)
  const sum = saved.reduce((a, b) => a + b, 0)
  return saved.map((value) => value / sum)
}
