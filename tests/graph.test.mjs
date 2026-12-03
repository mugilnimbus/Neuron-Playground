import { test } from 'node:test'
import assert from 'node:assert/strict'
import { edge, evaluator, example, order } from '../web/src/graph.ts'

test('V-shape traces both branches', () => {
  const trace = evaluator(example('absolute'), true)([-2])
  assert.deepEqual(
    [trace.n1.z[0], trace.h1.a[0], trace.h2.a[0], trace.y.a[0]],
    [-2, 0, 2, 2],
  )
})
test('stacked affine nodes collapse to the same output here', () => {
  const evaluate = evaluator(example('series'), true)
  for (const x of [-3, 0, 2.5]) assert.equal(evaluate([x]).y.a[0], x)
})
test('cycles fail before evaluation', () => {
  const graph = example('series')
  graph.edges.push(edge('n2', 'n1'))
  assert.throws(() => order(graph, true), /cycle/)
})
test('disconnected nodes are reported', () => {
  const graph = example('absolute')
  graph.edges.pop()
  assert.throws(() => evaluator(graph, true), /exactly one/)
})
test('vector graphs are restricted to the local app', () => {
  assert.throws(() => evaluator(example('xor'), true), /local app/)
  assert.equal(evaluator(example('xor'))([0, 1]).y.a.length, 1)
})

test('dataset templates read one scalar column per input node', async () => {
  const { featureExample } = await import('../web/src/graph.ts')
  const graph = featureExample(2)
  assert.equal(graph.nodes.filter((n) => n.kind === 'input').length, 2)
  assert.ok(
    graph.nodes
      .filter((n) => n.kind === 'input')
      .every((n) => n.size === 1),
  )
  assert.ok(Math.abs(evaluator(graph)([1, 2]).y.a[0] - 2.3) < 1e-6)
})

test('saved dataset projects accept older files and preserve an independent draft', async () => {
  const { validateProject } = await import('../web/src/storage.ts')
  const data = {
    samples: [{ x: [1, 2], y: [0], weight: 1 }],
    seed: 7,
    validation: 0.2,
    test: 0.2,
    normalize: false,
  }
  const old = {
    version: 1,
    graph: example('single'),
    dataset: data,
    runs: [],
    settings: {
      loss: 'mse',
      optimizer: 'adam',
      device: 'cpu',
      initialization: 'graph',
      rate: 0.02,
      clip: 0,
      seed: 7,
      epochs: 2,
      batch: 1,
      interval: 1,
    },
    prefs: {
      domain: [-3, 3],
      probe: [0],
      samples: 161,
      units: '',
      selected: 'x',
      theme: 'dark',
      grid: true,
      legend: true,
    },
  }
  assert.equal(validateProject(old).version, 1)
  assert.equal(validateProject({ ...old, prefs: { ...old.prefs, palette: 'yellow' } }).prefs.palette, 'yellow')
  for (const palette of ['unknown', ['violet']])
    assert.throws(() => validateProject({ ...old, prefs: { ...old.prefs, palette } }), /view settings/)
  const saved = {
    ...old,
    savedDatasets: [{ id: 'spiral', name: 'Spiral', data }],
    datasetDraft: { ...data, samples: [{ x: [3, 4], y: [1], weight: 1 }] },
    activeDatasetId: 'spiral',
  }
  const restored = validateProject(JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(restored.savedDatasets[0].data.samples[0].x, [1, 2])
  assert.deepEqual(restored.datasetDraft.samples[0].x, [3, 4])
  assert.throws(
    () =>
      validateProject({
        ...saved,
        savedDatasets: [{ id: 'bad', name: 'Bad', data: {} }],
      }),
    /library/,
  )
})

test('layers connect fully and support sparse skip connections', async () => {
  const { blankNetwork, addLayer, addNeuron } =
    await import('../web/src/layers.ts')
  const original = blankNetwork(3)
  assert.equal(original.nodes.filter((n) => n.kind === 'input').length, 3)
  const next = addLayer(original, 2)
  const layer = next.layers[2]
  const neurons = next.nodes.filter((n) => n.layer === layer.id)
  assert.equal(neurons.length, 2)
  assert.ok(neurons.every((n) => n.activation === 'linear'))
  assert.ok(
    neurons.every(
      (n) => next.edges.filter((e) => e.target === n.id).length === 2,
    ),
  )
  assert.equal(next.edges.filter((e) => e.target === 'readout').length, 2)
  const added = addNeuron(next, layer.id)
  assert.equal(added.nodes.filter((n) => n.layer === layer.id).length, 3)
  // A direct earlier-layer connection remains a valid skip connection.
  added.edges.push(edge('n0', 'readout'))
  order(added)
  assert.equal(evaluator(added)([1, 2, 3]).y.a[0], 42)
})

test('zero activation silences a neuron, and None preserves its weighted sum', async () => {
  const { blankNetwork } = await import('../web/src/layers.ts')
  const graph = blankNetwork(2)
  graph.nodes.find((n) => n.id === 'n0').activation = 'zero'
  assert.equal(evaluator(graph)([2, 3]).n0.a[0], 0)
  assert.equal(evaluator(graph)([2, 3]).y.a[0], 5)
  graph.nodes.find((n) => n.id === 'n0').activation = 'linear'
  assert.equal(evaluator(graph)([2, 3]).y.a[0], 10)
})

test('histograms include boundary values and exclude missing values', async () => {
  const { histogram } = await import('../web/src/distributions.ts')
  const result = histogram([-2, -1, 0, 1, 2, undefined, NaN], 4)
  assert.deepEqual(
    result.bins.map((bin) => bin.count),
    [1, 1, 1, 2],
  )
  assert.equal(result.count, 5)
  assert.equal(result.missing, 2)
  assert.equal(result.bins[0].low, -2)
  assert.equal(result.bins.at(-1).high, 2)
})
test('histograms handle constant and empty columns', async () => {
  const { histogram } = await import('../web/src/distributions.ts')
  assert.deepEqual(histogram([3, 3, 3], 10).bins, [
    { low: 3, high: 3, count: 3 },
  ])
  assert.deepEqual(histogram([undefined], 10), {
    bins: [],
    count: 0,
    missing: 1,
  })
})
test('histograms keep finite bin edges for very wide numeric ranges', async () => {
  const { histogram } = await import('../web/src/distributions.ts')
  const result = histogram([-1e308, 0, 1e308], 2)
  assert.deepEqual(
    result.bins.map((bin) => bin.count),
    [1, 2],
  )
  assert.ok(
    result.bins.every(
      (bin) => Number.isFinite(bin.low) && Number.isFinite(bin.high),
    ),
  )
})

test('workspace visibility always keeps the network and pins Graphs before movable cards', async () => {
 const {visibleCards,cardRows,defaultDock}=await import('../web/src/panel-layout.ts')
 assert.deepEqual(cardRows(visibleCards(defaultDock)),[['network','graphs'],['inspector','evaluate','training']])
 assert.deepEqual(visibleCards({...defaultDock,hidden:['graphs','inspector','evaluate','training']}),['network'])
 assert.deepEqual(visibleCards({...defaultDock,movers:['training','evaluate','inspector']}),['network','graphs','training','evaluate','inspector'])
 assert.deepEqual(cardRows(visibleCards({...defaultDock,hidden:['evaluate','training']})),[['network','graphs'],['inspector']])
 assert.equal(visibleCards(defaultDock,false).includes('training'),false)
})

test('parameter reset respects scope, seed, bounds and bias preservation', async () => {
  const {resetParameters,resetDefaults}=await import('../web/src/parameters.ts')
  const {blankNetwork}=await import('../web/src/layers.ts')
  const graph=blankNetwork(2)
  graph.nodes.find(n=>n.id==='n0').bias=0.75
  const options={...resetDefaults,mode:'uniform',min:-0.2,max:0.3,nodes:['n0'],bias:undefined}
  const reset=resetParameters(graph,options)
  assert.deepEqual(reset,resetParameters(graph,options))
  for(const edge of reset.edges) {
    if(edge.target==='n0') assert.ok(edge.weight>=-0.2&&edge.weight<=0.3)
    else assert.equal(edge.weight,graph.edges.find(e=>e.id===edge.id).weight)
  }
  assert.equal(reset.nodes.find(n=>n.id==='n0').bias,0.75)
  const fixed=resetParameters(graph,{...resetDefaults,mode:'fixed',value:-0.75,bias:2,nodes:['n0']})
  assert.equal(fixed.nodes.find(n=>n.id==='n0').bias,2)
  assert.ok(fixed.edges.filter(e=>e.target==='n0').every(e=>e.weight===-0.75))
  assert.throws(()=>resetParameters(graph,{...options,min:2,max:1}),/minimum/)
  assert.throws(()=>resetParameters(graph,{...resetDefaults,spread:-1}),/deviation/)
  assert.throws(()=>resetParameters(graph,{...resetDefaults,seed:1.5}),/seed/)
})

test('network undo preserves learned values outside the edited fields', async () => {
  const {applyGraphEdit}=await import('../web/src/parameters.ts')
  const {blankNetwork}=await import('../web/src/layers.ts')
  const before=blankNetwork(2),after=structuredClone(before),learned=structuredClone(before)
  after.edges[0].weight=-2
  learned.edges[0].weight=-3;learned.edges[1].weight=0.42;learned.nodes.find(n=>n.id==='n0').bias=0.17
  const undo=applyGraphEdit(after,before,learned)
  assert.equal(undo.edges[0].weight,1)
  assert.equal(undo.edges[1].weight,0.42)
  assert.equal(undo.nodes.find(n=>n.id==='n0').bias,0.17)
})


test('network presets retain feature bindings and integrate activations', async () => {
  const { networkPreset } = await import('../web/src/layers.ts')
  for (const features of [1, 2, 3]) {
    for (const name of ['single', 'single-relu', 'series', 'parallel', 'absolute', 'piecewise', 'mlp']) {
      const graph = networkPreset(name, features)
      assert.equal(graph.nodes.filter(n => n.kind === 'input').length, features)
      assert.ok(graph.nodes.every(n => n.layer && n.kind !== 'activation'))
      assert.ok(graph.nodes.filter(n => n.kind === 'input').every(n => n.size === 1))
      assert.ok(Number.isFinite(evaluator(graph)(Array(features).fill(-0.5)).y.a[0]))
    }
  }
  assert.equal(evaluator(networkPreset('absolute', 1))([-2]).y.a[0], 2)
})


test('plot palettes supply finite, distinct colors for both appearances', async () => {
  const { plotColors, heatColor } = await import('../web/src/plot-theme.ts')
  const palettes = ['violet', 'graphite', 'slate', 'stone', 'amber', 'lime', 'yellow']
  for (const theme of ['dark', 'light']) {
    const sets = palettes.map(palette => plotColors(palette, theme))
    assert.equal(new Set(sets.map(colors => colors[0])).size, 7)
    for (const colors of sets) {
      assert.ok(colors.every(color => /^#[0-9a-f]{6}$/i.test(color)))
      assert.notEqual(colors[0], colors[1])
      assert.match(heatColor(colors, 0.5), /^rgba\(\d+,\d+,\d+,1\)$/)
    }
  }
})


test('wheel adjustments preserve fine rates, bounds, and integer counts', async () => {
  const { adaptiveStep, wheelValue } = await import('../web/src/wheel-controls.ts')
  assert.equal(adaptiveStep(0.001), 0.0001)
  assert.equal(adaptiveStep(0.000001), 0.0000001)
  assert.equal(wheelValue(0.001, String(adaptiveStep(0.001)), -1, 1, Number.MIN_VALUE, 10), 0.0009)
  assert.equal(wheelValue(0.001, '0.0001', -1, 0.01, Number.MIN_VALUE, 10), 0.000999)
  assert.equal(wheelValue(1, '1', -1, 0.01, 1, 16), 1)
  assert.equal(wheelValue(0.95, '0.1', 1, 1, 0, 1), 1)
  assert.equal(wheelValue(-0.1, '0.1', -1, 1, -4, 4), -0.2)
})
