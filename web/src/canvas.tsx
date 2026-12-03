import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Background,
  Controls,
  getViewportForBounds,
  Handle,
  Panel,
  Position,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
} from '@xyflow/react'
import type {
  Connection,
  Node,
  NodeProps,
  PositionChange,
  XYPosition,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { names, node } from './graph.ts'
import type { Graph, GraphNode, Kind } from './graph.ts'

export const symbols: Record<Kind, string> = {
  input: '↦',
  neuron: 'Σ',
  activation: '∿',
  add: '+',
  multiply: '×',
  constant: '•',
  concat: '⋈',
  select: '↳',
  output: '↗',
}
export function formula(n: GraphNode): string {
  switch (n.kind) {
    case 'input':
      return n.size > 1 ? n.size + ' features' : 'Input'
    case 'output':
      return 'Output'
    case 'neuron':
      return n.activation === 'linear'
        ? 'z = Σ(w·a) + b'
        : n.activation + '(Σ(w·a) + b)'
    case 'activation':
      return n.activation === 'relu'
        ? 'a = max(0, z)'
        : 'a = ' + n.activation + '(z)'
    case 'add':
      return 'y = Σ a'
    case 'multiply':
      return 'y = Π a'
    case 'constant':
      return 'y = ' + n.value
    case 'select':
      return 'Feature ' + (n.index + 1)
    case 'concat':
      return 'Join signals'
  }
}
type FlowNode = Node<
  { graphNode: GraphNode; map?: string; count?: number },
  'graph' | 'layer'
>
function layerBounds(members: FlowNode[], positions?: ReadonlyMap<string, XYPosition>) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const n of members) {
    const { x, y } = positions?.get(n.id) ?? n.position
    left = Math.min(left, x - 22)
    top = Math.min(top, y - 44)
    right = Math.max(right, x + (n.measured?.width ?? 162) + 22)
    bottom = Math.max(bottom, y + (n.measured?.height ?? (n.data.map ? 132 : 65)) + 22)
  }
  return { left, top, width: right - left, height: bottom - top }
}
function Tile({ data, selected }: NodeProps<FlowNode>) {
  const n = data.graphNode
  return (
    <div
      title={'Click to inspect ' + n.name}
      className={
        'graph-tile kind-' + n.kind + (selected ? ' selected' : '')
      }
    >
      {!['input', 'constant'].includes(n.kind) && (
        <Handle
          type="target"
          position={Position.Left}
          title={
            'Input to ' + n.name + ': click to finish a connection'
          }
        />
      )}
      {data.map && (
        <img
          className="node-signal-preview"
          src={data.map}
          alt={n.name + ' response map'}
          draggable={false}
        />
      )}
      <strong title={n.name}>{n.name}</strong>
      <span title={formula(n)}>{formula(n)}</span>
      {n.kind !== 'output' && (
        <Handle
          type="source"
          position={Position.Right}
          title={
            'Output of ' + n.name + ': click to start a connection'
          }
        />
      )}
    </div>
  )
}
function LayerTile({ data, selected, draggable }: NodeProps<FlowNode>) {
  return (
    <div
      title={draggable ? 'Click to inspect this layer. Drag to move its nodes together.' : 'Click to inspect ' + data.graphNode.name + ' layer'}
      className={'layer-title' + (selected ? ' selected' : '')}
    >
      <strong title={data.graphNode.name}>{data.graphNode.name}</strong>
      <small>{data.count} nodes</small>
    </div>
  )
}
const nodeTypes = { graph: Tile, layer: LayerTile }
const fitPadding = {
  top: '56px',
  bottom: '48px',
  left: '24px',
  right: '60px',
} as const
type Props = {
  graph: Graph
  maps?: Record<string, string>
  selected: string
  locked: boolean
  select: (id: string) => void
  move: (positions: ReadonlyMap<string, XYPosition>) => void
  connect: (source: string, target: string) => void
  drop: (kind: Kind, x: number, y: number) => void
  remove: (ids: string[], edges: string[]) => void
  layout: () => void
}
export function Canvas({
  graph,
  maps,
  selected,
  locked,
  select,
  move,
  connect,
  drop,
  remove,
  layout,
}: Props) {
  const flow = useReactFlow()
  const [dragPositions, setDragPositions] =
    useState<ReadonlyMap<string, XYPosition>>()
  const dragFrame = useRef<number | undefined>(undefined)
  const pendingDrag = useRef<ReadonlyMap<string, XYPosition> | undefined>(undefined)
  useEffect(() => () => cancelAnimationFrame(dragFrame.current ?? 0), [])
  const container = useRef<HTMLDivElement>(null)
  const nodesInitialized = useNodesInitialized()
  const flowRef = useRef(flow)
  flowRef.current = flow
  const [fitting, setFitting] = useState(true)
  const fitTimer = useRef<number | undefined>(undefined)
  const fitVersion = useRef(0)
  const scheduleFit = useCallback((delay: number) => {
    // Previews and resize events can arrive while a node or layer is in motion.
    if (pendingDrag.current) return
    const version = ++fitVersion.current
    clearTimeout(fitTimer.current)
    setFitting(true)
    fitTimer.current = window.setTimeout(() => {
      fitTimer.current = undefined
      const instance = flowRef.current
      const element = container.current
      const nodes = instance.getNodes()
      if (!element || !instance.viewportInitialized || !nodes.length) {
        setFitting(false)
        return
      }
      // Apply the viewport directly. A queued fit can wait indefinitely for
      // another node update when it runs alongside React Flow's initial fit.
      const bounds = instance.getNodesBounds(nodes)
      const viewport = getViewportForBounds(
        bounds, element.clientWidth, element.clientHeight, 0.2, 1, fitPadding,
      )
      void instance.setViewport(viewport).finally(() => {
        if (version === fitVersion.current) setFitting(false)
      })
    }, delay)
  }, [])
  useEffect(() => {
    const element = container.current
    if (!element) return
    let width = element.clientWidth,
      height = element.clientHeight
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.contentRect
      if (
        Math.abs(next.width - width) > 1 ||
        Math.abs(next.height - height) > 1
      ) {
        width = next.width
        height = next.height
        scheduleFit(120)
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [scheduleFit])
  useEffect(
    () => () => {
      ++fitVersion.current
      clearTimeout(fitTimer.current)
    },
    [],
  )
  const structureKey = useMemo(() =>
    (graph.layers ?? []).map((l) => l.id).join('|') +
    graph.nodes
      .map((n) => n.id + ':' + n.layer + ':' + Boolean(maps?.[n.id]))
      .join('|'), [graph.layers, graph.nodes, maps])
  useLayoutEffect(() => {
    scheduleFit(80)
  }, [structureKey, scheduleFit, nodesInitialized, flow.viewportInitialized])
  const [pan, setPan] = useState(false)
  const [multi, setMulti] = useState<string[]>([])
  const [nodeSizes, setNodeSizes] = useState(
    new Map<string, { width: number; height: number }>(),
  )
  const neuronNodes = useMemo(() => graph.nodes.map<FlowNode>((n) => ({
    id: n.id,
    type: 'graph',
    measured: nodeSizes.get(n.id),
    data: { graphNode: n, map: maps?.[n.id] },
    position: { x: n.x, y: n.y },
    selected: selected === n.id || multi.includes(n.id),
    ariaLabel: names[n.kind] + ' ' + n.name,
  })), [graph.nodes, nodeSizes, maps, selected, multi])
  const layerMembers = useMemo(() => {
    const groups = new Map<string, FlowNode[]>()
    for (const n of neuronNodes) {
      const layer = n.data.graphNode.layer
      if (!layer) continue
      const members = groups.get(layer)
      if (members) members.push(n)
      else groups.set(layer, [n])
    }
    return groups
  }, [neuronNodes])
  const layerNodes = useMemo(() => (graph.layers ?? []).flatMap<FlowNode>(
    (layer) => {
      const members = layerMembers.get(layer.id)
      if (!members) return []
      const { left, top, width, height } = layerBounds(members)
      const id = 'layer:' + layer.id
      return [
        {
          id,
          type: 'layer' as const,
          data: {
            graphNode: node(id, 'constant', layer.name, left, top),
            count: members.length,
          },
          position: { x: left, y: top },
          width,
          height,
          style: { width, height },
          zIndex: -1,
          draggable: !locked && !pan,
          connectable: false,
          selected: selected === id,
          ariaLabel: 'Layer ' + layer.name,
        },
      ]
    },
  ), [graph.layers, layerMembers, locked, pan, selected])
  const nodes = useMemo(() => {
    if (!dragPositions) return [...layerNodes, ...neuronNodes]
    const layers = layerNodes.map((layer) => {
      const members = layerMembers.get(layer.id.slice(6))!
      if (!members.some((n) => dragPositions.has(n.id))) return layer
      const { left, top, width, height } = layerBounds(members, dragPositions)
      return { ...layer, position: { x: left, y: top }, width, height, style: { width, height } }
    })
    return [...layers, ...neuronNodes.map((n) => {
      const position = dragPositions.get(n.id)
      return position ? { ...n, position } : n
    })]
  }, [dragPositions, neuronNodes, layerNodes, layerMembers])
  const weighted = Boolean(maps)
  const edges = useMemo(() => {
    const neurons = new Set(graph.nodes.filter((n) => n.kind === 'neuron').map((n) => n.id))
    return graph.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.weight === 1 ? undefined : e.weight.toFixed(2),
      selected: selected === e.id,
      className: selected === e.id ? 'selected' : '',
      ariaLabel: 'Connection ' + e.source + ' to ' + e.target,
      interactionWidth: 28,
      style:
        weighted && neurons.has(e.target)
          ? {
              stroke:
                selected === e.id
                  ? 'var(--ui-text)'
                  : e.weight < 0
                    ? 'var(--plot-color-1, var(--ui-secondary-text))'
                    : 'var(--plot-color-0, var(--ui-accent-text))',
              strokeWidth: 1 + Math.min(4, Math.abs(e.weight)),
              strokeDasharray: e.weight === 0 ? '3 4' : undefined,
            }
          : undefined,
    }))
  }, [graph.nodes, graph.edges, selected, weighted])
  function add(c: Connection) {
    if (c.source && c.target) connect(c.source, c.target)
  }
  return (
    <div
      ref={container}
      className="canvas panel"
      aria-label="Network editor"
      aria-busy={fitting}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const kind = e.dataTransfer.getData(
          'application/x-neuron-kind',
        ) as Kind
        if (!(kind in names) || locked) return
        const p = flow.screenToFlowPosition({
          x: e.clientX,
          y: e.clientY,
        })
        drop(kind, p.x, p.y)
      }}
    >
      <ReactFlow
        elevateNodesOnSelect={false}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        nodesDraggable={!locked && !pan}
        nodesConnectable={!locked}
        onNodeClick={(event, n) => {
          if (event.shiftKey)
            setMulti((items) =>
              [...new Set([...items, selected, n.id])].filter(Boolean),
            )
          else setMulti([])
          select(n.id)
        }}
        onEdgeClick={(_, e) => {
          setMulti([])
          select(e.id)
        }}
        onPaneClick={() => {
          setMulti([])
          select('')
        }}
        onNodesChange={(changes) => {
          const sizes = changes.getByType('dimensions').filter(
            (change) => change.dimensions && !change.id.startsWith('layer:'),
          )
          if (sizes.length)
            setNodeSizes((previous) => {
              const next = new Map(previous)
              let updated = false
              for (const change of sizes) {
                if (change.type !== 'dimensions' || !change.dimensions)
                  continue
                const old = next.get(change.id)
                if (
                  old?.width !== change.dimensions.width ||
                  old?.height !== change.dimensions.height
                ) {
                  next.set(change.id, change.dimensions)
                  updated = true
                }
              }
              return updated ? next : previous
            })
          const positions = changes.getByType('position').filter(
            (change): change is PositionChange & { position: XYPosition } =>
              change.position !== undefined,
          )
          if (positions.length && !locked) {
            const next = new Map<string, XYPosition>()
            for (const { id, position } of positions) {
              if (id.startsWith('layer:')) {
                const members = layerMembers.get(id.slice(6))
                const origin = layerNodes.find((layer) => layer.id === id)?.position
                if (!members || !origin) continue
                for (const member of members)
                  next.set(member.id, {
                    x: member.position.x + position.x - origin.x,
                    y: member.position.y + position.y - origin.y,
                  })
              } else next.set(id, position)
            }
            if (positions.some(({ dragging }) => dragging)) {
              if (fitTimer.current !== undefined) {
                clearTimeout(fitTimer.current)
                fitTimer.current = undefined
                setFitting(false)
              }
              pendingDrag.current = next
              if (dragFrame.current === undefined) {
                dragFrame.current = requestAnimationFrame(() => {
                  dragFrame.current = undefined
                  setDragPositions(pendingDrag.current)
                })
              }
            } else {
              cancelAnimationFrame(dragFrame.current ?? 0)
              dragFrame.current = undefined
              pendingDrag.current = undefined
              setDragPositions(undefined)
              move(next)
            }
          }
          for (const change of changes) {
            if (change.type === 'select' && change.selected)
              select(change.id)
          }
        }}
        onEdgesChange={(changes) => {
          for (const change of changes) {
            if (change.type === 'select' && change.selected)
              select(change.id)
          }
        }}
        onBeforeDelete={async ({ nodes, edges }) => {
          if (!locked)
            remove(
              nodes.map((n) => n.id),
              edges.map((e) => e.id),
            )
          setMulti([])
          return false
        }}
        onConnect={add}
        edgesReconnectable={false}
        minZoom={0.2}
        maxZoom={2}
        panOnDrag={pan ? true : [1, 2]}
        selectionOnDrag={!pan}
        deleteKeyCode={locked ? null : ['Delete', 'Backspace']}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} size={1.2} color="var(--ui-border)" />
        <Panel position="top-left" className="toolbar">
          <button
            type="button"
            title="Select and move nodes"
            aria-pressed={!pan}
            onClick={() => setPan(false)}
          >
            Select
          </button>
          <button
            type="button"
            title="Pan the canvas"
            aria-pressed={pan}
            onClick={() => setPan(true)}
          >
            Pan
          </button>
          <button
            type="button"
            disabled={locked}
            title="Arrange nodes by dependency"
            onClick={layout}
          >
            Arrange
          </button>
          <button
            type="button"
            disabled={locked || !selected}
            aria-label="Delete selected"
            onClick={() => {
              remove(multi.length ? multi : [selected], [selected])
              setMulti([])
            }}
          >
            Delete
          </button>
        </Panel>
        <Controls
          position="top-right"
          showInteractive={false}
          fitViewOptions={{ padding: fitPadding, maxZoom: 1 }}
        />
      </ReactFlow>
    </div>
  )
}
