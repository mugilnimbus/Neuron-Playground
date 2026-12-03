import type { Page } from '../web/node_modules/@playwright/test'
import { expect, test } from '../web/node_modules/@playwright/test'

async function appearance(page: Page, theme: 'Dark' | 'White') {
  await page.getByRole('button', { name: 'Theme settings', exact: true }).click()
  await page.getByRole('radio', { name: theme, exact: true }).check()
  await page.getByRole('button', { name: 'Close theme settings', exact: true }).click()
}

async function saveInBrowser(page: Page) {
  await page.getByText('Project',{exact:true}).click()
  await page.getByRole('button',{name:'Save in browser',exact:true}).click()
}

test('hosted presets evaluate 1D, 2D, and 3D graphs without a backend', async ({
  page,
}) => {
  const calls: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/')) calls.push(r.url())
  })
  await page.goto('/neuron-playground/')
  await page
    .getByRole('button', { name: 'Dataset presets', exact: true })
    .click()
  await page
    .getByLabel('Dataset preset', { exact: true })
    .selectOption('spiral')
  await page
    .getByRole('button', { name: 'Use preset', exact: true })
    .click()
  await expect(page.locator('.canvas .node-signal-preview')).toHaveCount(6)
  await page.getByRole('group', { name: 'Neuron N1', exact: true }).click()
  await page.getByLabel('Activation', { exact: true }).selectOption('zero')
  await expect(page.getByTestId('value-n0')).toHaveText('0')
  await page
    .getByLabel('Activation', { exact: true })
    .selectOption('linear')
  await page
    .getByRole('button', { name: 'Dataset presets', exact: true })
    .click()
  await page
    .getByLabel('Dataset preset', { exact: true })
    .selectOption('volume')
  await expect(page.getByLabel('Preset preview')).toBeVisible()
  await page
    .getByRole('button', { name: 'Use preset', exact: true })
    .click()
  await expect(
    page.getByLabel('Interactive feature space plot'),
  ).toBeVisible()
  await page
    .getByLabel('Color by', { exact: true })
    .selectOption('network')
  await expect(page.getByLabel('Color by', { exact: true })).toHaveValue(
    'network',
  )
  await expect
    .poll(async () => {
      const node = (await page
        .getByRole('group', { name: 'Input x3', exact: true })
        .boundingBox())!
      const canvas = (await page
        .getByLabel('Network editor', { exact: true })
        .boundingBox())!
      return canvas.y + canvas.height - node.y - node.height
    })
    .toBeGreaterThan(10)

  await page
    .getByRole('button', { name: 'Dataset presets', exact: true })
    .click()
  await page
    .getByLabel('Dataset preset', { exact: true })
    .selectOption('quadratic')
  await page
    .getByRole('button', { name: 'Use preset', exact: true })
    .click()
  await expect(
    page.getByRole('img', { name: 'x1 signal', exact: true }),
  ).toBeVisible()
  expect(calls).toEqual([])
  await page.screenshot({
    path: '../var/redesign-hosted.png',
    fullPage: true,
  })
})

test('local Studio paints categorical targets, applies data, and edits layers', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page
    .getByRole('button', { name: 'Dataset Studio', exact: true })
    .click()
  const studio = page.getByRole('dialog')
  await expect(
    studio.getByRole('heading', { name: 'Dataset Studio', exact: true }),
  ).toBeVisible()
  await studio.getByLabel('Input features', { exact: true }).fill('2')
  await studio
    .getByLabel('Target type', { exact: true })
    .selectOption('classification')
  await studio.getByLabel('Point count', { exact: true }).fill('30')
  await studio
    .getByRole('button', { name: 'Scatter points', exact: true })
    .click()
  await expect(
    studio.getByText('30 unlabelled points', { exact: true }),
  ).toBeVisible()
  await studio
    .getByLabel('Dataset name', { exact: true })
    .fill('Painted categories')
  await studio
    .getByRole('button', { name: 'Save and use in network', exact: true })
    .click()
  await expect(studio.getByRole('alert')).toContainText('Assign a target')
  await studio
    .getByRole('button', { name: 'Paint Class 1', exact: true })
    .click()
  await studio.getByLabel('Brush radius', { exact: true }).focus()
  await page.keyboard.press('End')
  const canvas = studio.getByRole('img', {
    name: 'Visual dataset editor',
    exact: true,
  })
  // The editor is a canvas with an accessible label.
  const brushCanvas = studio.locator(
    'canvas[aria-label="Visual dataset editor"]',
  )
  const box = (await brushCanvas.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1)
  await page.mouse.down()
  for (let y = 0.12; y < 0.92; y += 0.12)
    for (let x = 0.12; x < 0.92; x += 0.12)
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y)
  await page.mouse.up()
  await expect(
    studio.getByText('All points have targets', { exact: true }),
  ).toBeVisible()
  await studio
    .getByRole('button', { name: 'Undo last edit', exact: true })
    .click()
  await expect(
    studio.getByText('30 unlabelled points', { exact: true }),
  ).toBeVisible()
  await studio
    .getByRole('button', { name: 'Redo last edit', exact: true })
    .click()
  await expect(
    studio.getByText('All points have targets', { exact: true }),
  ).toBeVisible()
  await studio
    .getByRole('button', { name: 'Paint Class 2', exact: true })
    .click()
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(
    box.x + box.width * 0.78,
    box.y + box.height * 0.5,
    {
      steps: 5,
    },
  )
  await page.mouse.up()
  await studio
    .getByRole('button', { name: 'Save and use in network', exact: true })
    .click()
  await expect(studio).toHaveCount(0)
  await expect(page.locator('.canvas .node-signal-preview')).toHaveCount(6)
  await page.getByLabel('Neurons in new layer', { exact: true }).fill('1')
  await page
    .getByRole('button', { name: 'Add layer', exact: true })
    .click()
  await expect(
    page.getByRole('group', { name: 'Layer Hidden 2', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('group', { name: 'Layer Hidden 2', exact: true })
    .locator('.layer-title')
    .click()
  await page
    .getByRole('button', { name: 'Add neuron to this layer', exact: true })
    .click()
  await expect(
    page
      .getByRole('group', { name: 'Layer Hidden 2', exact: true })
      .getByText('2 nodes'),
  ).toBeVisible()
  await page.getByRole('group', { name: 'Neuron N1', exact: true }).click()
  await page.getByLabel('Activation', { exact: true }).selectOption('zero')
  await expect(page.getByTestId('value-n0')).toHaveText('0')
  await page
    .getByLabel('Activation', { exact: true })
    .selectOption('linear')
  await page.screenshot({
    path: '../var/redesign-network.png',
    fullPage: true,
  })
  await saveInBrowser(page)
  await expect(
    page.getByText(/Project saved in this browser:/),
  ).toBeVisible()
})

test('workspace cards resize, reorder movable tools, and recover their layout', async ({page}) => {
  await page.goto('http://127.0.0.1:8767/')
  const inspector=page.getByRole('complementary',{name:'Inspector',exact:true})
  const before=(await inspector.boundingBox())!
  const graph=(await page.getByRole('region',{name:'Graph workspace',exact:true}).boundingBox())!
  await page.getByRole('separator',{name:'Resize workspace rows',exact:true}).focus()
  await page.keyboard.press('ArrowUp')
  await expect.poll(async()=>(await inspector.boundingBox())!.height).toBeGreaterThan(before.height)
  await page.getByRole('button',{name:'Move Inspector later',exact:true}).click()
  expect((await inspector.boundingBox())!.x).toBeGreaterThan((await page.getByRole('region',{name:'Input probe',exact:true}).boundingBox())!.x)
  expect((await page.getByRole('region',{name:'Graph workspace',exact:true}).boundingBox())!.x).toBe(graph.x)
  await saveInBrowser(page)
  await expect(page.getByText(/Project saved in this browser:/)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button',{name:'Move Inspector earlier',exact:true})).toBeEnabled()
  expect((await inspector.boundingBox())!.x).toBeGreaterThan((await page.getByRole('region',{name:'Input probe',exact:true}).boundingBox())!.x)
  await page.setViewportSize({width:420,height:900})
  expect((await page.locator('[data-card=training] > .dock-heading').boundingBox())!.y).toBeLessThan((await page.getByRole('region',{name:'Training',exact:true}).boundingBox())!.y)
  await expect(page.getByLabel('Network editor',{exact:true})).toHaveAttribute('aria-busy','false')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(420)
  await page.screenshot({path:'../var/adaptive-mobile.png',fullPage:true})
})

test('regression curves and 3D presets are editable in Studio', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page
    .getByRole('button', { name: 'Dataset Studio', exact: true })
    .click()
  const studio = page.getByRole('dialog')
  await studio.getByLabel('Input features', { exact: true }).fill('1')
  await studio
    .getByLabel('Target type', { exact: true })
    .selectOption('regression')
  await studio
    .getByRole('button', { name: 'Clear points', exact: true })
    .click()
  await studio
    .getByRole('button', { name: 'Draw curve', exact: true })
    .click()
  const box = (await studio
    .locator('canvas[aria-label="Visual dataset editor"]')
    .boundingBox())!
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.7)
  await page.mouse.down()
  await page.mouse.move(
    box.x + box.width * 0.85,
    box.y + box.height * 0.25,
    {
      steps: 20,
    },
  )
  await page.mouse.up()
  await expect(
    studio.getByText('All points have targets', { exact: true }),
  ).toBeVisible()
  await studio.getByLabel('Dataset name', { exact: true }).fill('My curve')
  await studio
    .getByRole('button', { name: 'Save dataset', exact: true })
    .click()
  await expect(studio.getByText(/Dataset saved/)).toBeVisible()
  await studio
    .getByLabel('Dataset preset', { exact: true })
    .selectOption('sphere')
  await studio
    .getByRole('button', { name: 'Load preset', exact: true })
    .click()
  await expect(studio.getByLabel('Dataset 3D preview')).toBeVisible()
  await studio
    .getByRole('button', { name: 'Edit feature slice', exact: true })
    .click()
  await expect(
    studio.getByLabel('Fixed X3', { exact: true }),
  ).toBeVisible()
  await page.screenshot({
    path: '../var/redesign-studio.png',
    fullPage: true,
  })
})

test('node dragging preserves dock bounds and heatmaps', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.canvas .node-signal-preview')).toHaveCount(6)
  const graphs = page.getByRole('region', {
    name: 'Graph workspace',
    exact: true,
  })
  const inspector = page.getByRole('complementary', {
    name: 'Inspector',
    exact: true,
  })
  const before = [
    await graphs.boundingBox(),
    await inspector.boundingBox(),
  ]
  const neuron = page.getByRole('group', {
    name: 'Neuron N1',
    exact: true,
  })
  await page.getByRole('button', { name: 'Fit View', exact: true }).click()
  const box = (await neuron.boundingBox())!
  const preview = await neuron.locator('img').getAttribute('src')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    box.x + box.width / 2 + 30,
    box.y + box.height / 2 + 20,
    { steps: 10 },
  )
  await page.mouse.up()
  const moved = (await neuron.boundingBox())!
  expect(moved.x).toBeGreaterThan(box.x + 20)
  expect(await graphs.boundingBox()).toEqual(before[0])
  expect(await inspector.boundingBox()).toEqual(before[1])
  await expect(neuron.locator('img')).toHaveAttribute('src', preview!)
  await appearance(page, 'White')
  await page.screenshot({
    path: '../var/redesign-white.png',
    fullPage: true,
  })
})

test('workspace keeps four panels and selected layers behind neurons', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const inspector = page.getByRole('complementary', {
    name: 'Inspector',
    exact: true,
  })
  const evaluate = page.getByRole('region', {
    name: 'Input probe',
    exact: true,
  })
  await expect(evaluate).toBeVisible()
  const a = (await inspector.boundingBox())!,
    b = (await evaluate.boundingBox())!
  expect(Math.abs(a.y - b.y)).toBeLessThan(2)
  expect(b.x).toBeGreaterThan(a.x + a.width - 1)
  for (const tab of ['Data Flow', 'Values', 'Graphs']) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await expect(evaluate).toBeVisible()
  }
  const layer = page.getByRole('group', {
    name: 'Layer Hidden 1',
    exact: true,
  })
  await layer.locator('.layer-title').click()
  const layerZ = await layer.evaluate((e) =>
    Number(getComputedStyle(e).zIndex),
  )
  const neuron = page.getByRole('group', {
    name: 'Neuron N1',
    exact: true,
  })
  expect(
    await neuron.evaluate((e) => Number(getComputedStyle(e).zIndex)),
  ).toBeGreaterThan(layerZ)
  await neuron.click()
  await page
    .getByRole('button', { name: 'Duplicate node', exact: true })
    .click()
  await expect(
    page.getByRole('group', { name: 'Neuron N1 copy', exact: true }),
  ).toBeVisible()
  await expect(evaluate.getByText('—', { exact: true })).toHaveCount(0)
  await expect(
    page.getByText('N1 copy needs an input.', { exact: true }),
  ).toHaveCount(0)
  await expect(page.getByLabel('Adjust bias')).toBeVisible()
  await page
    .getByRole('group', { name: 'Neuron Readout', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Duplicate node', exact: true })
    .click()
  await expect(
    page.getByRole('group', { name: 'Neuron Readout copy', exact: true }),
  ).toBeVisible()
  await expect(evaluate.getByText('—', { exact: true })).toHaveCount(0)
  await expect(
    page.getByText('y needs exactly one input.', { exact: true }),
  ).toHaveCount(0)
})

test('dropdowns match the theme and generated numeric curves fit their preview', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page
    .getByRole('button', { name: 'Dataset Studio', exact: true })
    .click()
  const studio = page.getByRole('dialog')
  const preset = studio.getByLabel('Dataset preset', { exact: true })
  await studio.getByLabel('Minimum', { exact: true }).fill('-3')
  await studio.getByLabel('Maximum', { exact: true }).fill('3')
  await preset.selectOption('line')
  await studio
    .getByRole('button', { name: 'Load preset', exact: true })
    .click()
  expect(
    Number(
      await studio
        .getByLabel('Target maximum', { exact: true })
        .inputValue(),
    ),
  ).toBeGreaterThan(4)
  await expect(studio.locator('canvas')).toBeVisible()
  await preset.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(preset).not.toHaveValue('line')
  const appearance = await preset.evaluate(
    (e) => getComputedStyle(e).appearance,
  )
  expect(appearance).toBe('base-select')
  await page.keyboard.press('Escape')
  await expect(studio).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Dataset Studio', exact: true }),
  ).toBeFocused()
})

test('left-click actions select edges, reconnect handles, and keep layer padding', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.locator('.node-signal-preview')).toHaveCount(6)
  for (const [layer, bottom] of [
    ['Inputs', 'Input x2'],
    ['Hidden 1', 'Neuron N2'],
    ['Output', 'Output y'],
  ]) {
    await expect
      .poll(async () => {
        const outer = (await page
          .getByRole('group', { name: 'Layer ' + layer, exact: true })
          .boundingBox())!
        const inner = (await page
          .getByRole('group', { name: bottom, exact: true })
          .boundingBox())!
        return outer.y + outer.height - inner.y - inner.height
      })
      .toBeGreaterThan(10)
  }
  await expect(
    page.getByLabel('Network editor', { exact: true }),
  ).toHaveAttribute('aria-busy', 'false')
  const input = page.getByRole('group', { name: 'Input x1', exact: true })
  const neuron = page.getByRole('group', {
    name: 'Neuron N1',
    exact: true,
  })
  const source = input.locator('.react-flow__handle.source')
  const target = neuron.locator('.react-flow__handle.target')
  const a = (await source.boundingBox())!,
    b = (await target.boundingBox())!
  await page.mouse.click(
    (a.x + a.width / 2 + b.x + b.width / 2) / 2,
    (a.y + a.height / 2 + b.y + b.height / 2) / 2,
  )
  await expect(
    page.getByRole('heading', { name: 'Connection', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Disconnect edge', exact: true })
    .click()
  await expect(page.getByTestId('rf__edge-x0-n0')).toHaveCount(0)
  await source.click()
  await target.click()
  await expect(page.getByTestId('rf__edge-x0-n0')).toHaveCount(1)
  await neuron.click()
  const activation = page.getByLabel('Activation', { exact: true })
  await activation.click()
  await activation
    .getByRole('option', { name: 'relu', exact: true })
    .click()
  await expect(activation).toHaveValue('relu')
})

test('mouse dividers resize cards and movable headers swap without moving pinned Graphs', async ({page}) => {
  await page.goto('http://127.0.0.1:8767/')
  const inspector=page.getByRole('complementary',{name:'Inspector',exact:true})
  const before=(await inspector.boundingBox())!.height
  const divider=(await page.getByRole('separator',{name:'Resize workspace rows',exact:true}).boundingBox())!
  await page.mouse.move(divider.x+divider.width/2,divider.y+divider.height/2)
  await page.mouse.down();await page.mouse.move(divider.x+divider.width/2,divider.y+divider.height/2-40,{steps:8});await page.mouse.up()
  expect((await inspector.boundingBox())!.height).toBeGreaterThan(before+20)
  const graph=(await page.locator('[data-card="graphs"]').boundingBox())!
  await page.locator('[data-card="inspector"] > .dock-heading').dragTo(page.locator('[data-card="training"] > .dock-heading'))
  expect((await inspector.boundingBox())!.x).toBeGreaterThan((await page.locator('[data-card="training"]').boundingBox())!.x)
  expect((await page.locator('[data-card="graphs"]').boundingBox())!.x).toBe(graph.x)
  await expect(page.locator('[data-card="graphs"] > .dock-heading')).toHaveAttribute('draggable','false')
})

test('project buttons save, reset, open, and export real files', async ({
  page,
}) => {
  const { readFile } = await import('node:fs/promises')
  await page.goto('http://127.0.0.1:8767/')
  await page.getByRole('group', { name: 'Neuron N1', exact: true }).click()
  await page.getByLabel('Bias', { exact: true }).fill('1.25')
  await page.getByLabel('Weight from x1', { exact: true }).fill('2.5')
  await saveInBrowser(page)
  await expect(
    page.getByText(/Project saved in this browser:/),
  ).toBeVisible()
  async function download(name: string) {
    await page.getByText('Export', { exact: true }).click()
    const event = page.waitForEvent('download')
    await page.getByRole('button', { name, exact: true }).click()
    const file = await event
    // Close the native export menu if it remains open.
    if (await page.locator('.menu[open]').count())
      await page.getByText('Export', { exact: true }).click()
    return file
  }
  const projectFile = await download('Download project')
  const project = JSON.parse(
    await readFile((await projectFile.path())!, 'utf8'),
  )
  expect(
    project.graph.nodes.find((n: { id: string }) => n.id === 'n0').bias,
  ).toBe(1.25)
  await page
    .getByRole('button', { name: 'Reset network', exact: true })
    .click()
  await expect(page.getByLabel('Bias', { exact: true })).toHaveValue('0')
  await page.getByText('Project',{exact:true}).click()
  await page.getByRole('button',{name:'Open project',exact:true}).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button',{name:'Import JSON file',exact:true}).click()
  await (await chooser).setFiles((await projectFile.path())!)
  await page.getByRole('button',{name:'Continue without saving',exact:true}).click()
  await expect(
    page.getByText(/Project opened\. Save project as/),
  ).toBeVisible()
  await expect(page.getByLabel('Bias', { exact: true })).toHaveValue(
    '1.25',
  )
  for (const label of ['NumPy code', 'PyTorch code']) {
    const file = await download(label)
    expect(await readFile((await file.path())!, 'utf8')).toContain(
      'def predict(',
    )
  }
  const svg = await download('Graph SVG')
  expect(await readFile((await svg.path())!, 'utf8')).toContain('<svg')
  const png = await download('Graph PNG')
  const bytes = await readFile((await png.path())!)
  expect([...bytes.subarray(0, 8)]).toEqual([
    137, 80, 78, 71, 13, 10, 26, 10,
  ])
  await png.saveAs('../var/visual-audit/exported-network.png')
})

test('canvas toolbar supports pan, zoom, arrange, undo, redo, and delete by mouse', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.locator('.node-signal-preview')).toHaveCount(6)
  await expect(
    page.getByLabel('Network editor', { exact: true }),
  ).toHaveAttribute('aria-busy', 'false')
  const viewport = page.locator('.react-flow__viewport')
  await page.getByRole('button', { name: 'Pan', exact: true }).click()
  const box = (await page
    .getByLabel('Network editor', { exact: true })
    .boundingBox())!
  const before = await viewport.getAttribute('style')
  await page.mouse.move(box.x + 15, box.y + 150)
  await page.mouse.down()
  await page.mouse.move(box.x + 55, box.y + 180, { steps: 8 })
  await page.mouse.up()
  await expect(viewport).not.toHaveAttribute('style', before!)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await page.getByRole('button', { name: 'Zoom In', exact: true }).click()
  await page.getByRole('button', { name: 'Zoom Out', exact: true }).click()
  await page.getByRole('button', { name: 'Fit View', exact: true }).click()
  await page.getByRole('group', { name: 'Neuron N1', exact: true }).click()
  await page
    .getByRole('button', { name: 'Duplicate node', exact: true })
    .click()
  await expect(
    page.getByRole('group', { name: 'Neuron N1 copy', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Delete selected', exact: true })
    .click()
  await expect(
    page.getByRole('group', { name: 'Neuron N1 copy', exact: true }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(
    page.getByRole('group', { name: 'Neuron N1 copy', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(
    page.getByRole('group', { name: 'Neuron N1 copy', exact: true }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Arrange', exact: true }).click()
  await expect(
    page.getByRole('group', { name: 'Neuron N1', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('button', { name: 'Data Flow', exact: true })
    .click()
  await page.getByLabel('Show weight matrix', { exact: true }).check()
  await expect(
    page.getByLabel('Weight matrix', { exact: true }),
  ).toBeVisible()
})

test('Studio mouse tools draw, move, erase, undo, and label points', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page
    .getByRole('button', { name: 'Dataset Studio', exact: true })
    .click()
  const studio = page.getByRole('dialog')
  await studio
    .getByRole('button', { name: 'Clear points', exact: true })
    .click()
  await studio
    .getByRole('button', { name: 'Draw points', exact: true })
    .click()
  const canvas = studio.getByRole('img', {
    name: 'Visual dataset editor',
    exact: true,
  })
  const box = (await canvas.boundingBox())!
  for (const [x, y] of [
    [0.2, 0.2],
    [0.5, 0.5],
    [0.8, 0.8],
  ])
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y)
  await expect(studio.getByText(/3 points ·/)).toBeVisible()
  await studio
    .getByRole('button', { name: 'Move points', exact: true })
    .click()
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(
    box.x + box.width * 0.3,
    box.y + box.height * 0.3,
    { steps: 5 },
  )
  await page.mouse.up()
  await studio.getByRole('button', { name: 'Erase', exact: true }).click()
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.8)
  await expect(studio.getByText(/2 points ·/)).toBeVisible()
  await studio
    .getByRole('button', { name: 'Undo last edit', exact: true })
    .click()
  await expect(studio.getByText(/3 points ·/)).toBeVisible()
  await studio
    .getByRole('button', { name: 'Paint Class 2', exact: true })
    .click()
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3)
  await studio
    .getByLabel('Dataset name', { exact: true })
    .fill('Mouse drawn data')
  await studio
    .getByRole('button', { name: 'Save and use in network', exact: true })
    .click()
  await expect(studio).toHaveCount(0)
  await expect(page.locator('.dataset-summary')).toContainText('3 points')
})

test('Graphs shows every node and switches between continuous and class regions', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.locator('.canvas .node-signal-preview')).toHaveCount(6)
  for (const name of ['x1', 'x2', 'N1', 'N2', 'Readout', 'y']) {
    await expect(
      page.getByRole('img', { name: name + ' 2D signal', exact: true }),
    ).toBeVisible()
  }
  const preview = page
    .getByRole('group', { name: 'Neuron N1', exact: true })
    .locator('img')
  await expect(page.getByLabel('Heatmap view', { exact: true })).toHaveValue('regions')
  const regions = await preview.getAttribute('src')
  await page.getByLabel('Heatmap view', { exact: true }).selectOption('continuous')
  await expect(preview).not.toHaveAttribute('src', regions!)
  const continuous = await preview.getAttribute('src')
  const output = await page.getByTestId('value-y').textContent()
  await page
    .getByLabel('Heatmap view', { exact: true })
    .selectOption('regions')
  await expect(preview).not.toHaveAttribute('src', continuous!)
  await expect(page.getByTestId('value-y')).toHaveText(output!)
  await expect(
    page.getByText(/Regions split this signal at/),
  ).toBeVisible()
  await page.screenshot({
    path: '../var/visual-audit/class-regions.png',
    fullPage: true,
  })
  await page
    .getByLabel('Heatmap view', { exact: true })
    .selectOption('continuous')
  await expect(preview).toHaveAttribute('src', continuous!)
})

test('numeric controls preserve negative typing and keep unfinished values out of saved projects', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page.getByRole('group', { name: 'Neuron N1', exact: true }).click()
  const weight = page.getByLabel('Weight from x1', { exact: true })
  await weight.fill('')
  await weight.pressSequentially('-2.5')
  await expect(weight).toHaveValue('-2.5')
  await page.getByLabel('Bias', { exact: true }).fill('')
  await page.getByLabel('Bias', { exact: true }).pressSequentially('-1.75')
  await expect(page.getByLabel('Bias', { exact: true })).toHaveValue(
    '-1.75',
  )
  await weight.fill('')
  await weight.pressSequentially('-')
  await saveInBrowser(page)
  await expect(weight).toHaveValue('-2.5')
  await expect(
    page.getByText(/Project saved in this browser:/),
  ).toBeVisible()
  await page.reload()
  await page.getByRole('group', { name: 'Neuron N1', exact: true }).click()
  await expect(
    page.getByLabel('Weight from x1', { exact: true }),
  ).toHaveValue('-2.5')
  await expect(page.getByLabel('Bias', { exact: true })).toHaveValue(
    '-1.75',
  )
})

test('layer controls explain invalid counts and recover their selection after reset', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page.getByLabel('Neurons in new layer', { exact: true }).fill('0')
  await page
    .getByRole('button', { name: 'Add layer', exact: true })
    .click()
  await expect(page.getByRole('alert')).toContainText(
    'Choose one to 16 neurons.',
  )
  await page.getByLabel('Neurons in new layer', { exact: true }).fill('2')
  await page
    .getByRole('button', { name: 'Add layer', exact: true })
    .click()
  await page
    .getByLabel('Hidden layer', { exact: true })
    .selectOption({ label: 'Hidden 2' })
  await page
    .getByRole('button', { name: 'Reset network', exact: true })
    .click()
  await expect(
    page.getByLabel('Hidden layer', { exact: true }),
  ).toHaveValue('hidden-1')
  await page
    .getByRole('button', { name: 'Add neuron', exact: true })
    .click()
  await expect(
    page
      .getByRole('group', { name: 'Layer Hidden 1', exact: true })
      .getByText('3 nodes', { exact: true }),
  ).toBeVisible()
})

for (const local of [false, true]) {
  test(`${local ? 'local' : 'hosted'} 3D data keeps the main plot and evaluates every neuron on a shared slice`, async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(
      local ? 'http://127.0.0.1:8767/' : '/neuron-playground/',
    )
    await page
      .getByRole('button', {
        name: local ? 'Dataset Studio' : 'Dataset presets',
        exact: true,
      })
      .click()
    const dialog = page.getByRole('dialog')
    await dialog
      .getByLabel('Dataset preset', { exact: true })
      .selectOption('volume')
    if (local)
      await dialog
        .getByRole('button', { name: 'Load preset', exact: true })
        .click()
    await dialog
      .getByRole('button', {
        name: local ? 'Save and use in network' : 'Use preset',
        exact: true,
      })
      .click()
    const maps = page.getByRole('region', {
      name: 'Neuron slice heatmaps',
      exact: true,
    })
    await expect(
      maps.getByText('Node maps ready', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByLabel('Interactive feature space plot'),
    ).toBeVisible()
    const cloud = page.getByLabel('Interactive feature space plot')
    await expect.poll(() => cloud.evaluate(element => (element as HTMLElement & {data?: {customdata?: number[][]}[]}).data?.[0]?.customdata?.length ?? 0)).toBeGreaterThan(0)
    await page.getByRole('button',{name:'Hide Inspector',exact:true}).click()
    const picked = await cloud.evaluate(element => {
      const plot = element as HTMLElement & {data: {customdata: number[][]}[]; emit: (name:string,event:unknown)=>void}
      const point = plot.data[0].customdata[0]
      plot.emit('plotly_click',{points:[{customdata:point}]})
      return point
    })
    await expect(page.locator('[data-card="inspector"]')).toBeVisible()
    for (let axis = 0; axis < 3; axis++) await expect(page.getByLabel('Feature '+(axis+1),{exact:true})).toHaveValue(String(picked[axis]))
    const divider = page.getByRole('separator',{name:'Resize top cards 1',exact:true})
    await divider.focus();await page.keyboard.press('ArrowLeft')
    await expect.poll(() => cloud.evaluate(element => Math.abs(element.clientWidth-(element.querySelector('.svg-container')?.getBoundingClientRect().width ?? 0)))).toBeLessThan(2)
    await expect(maps.locator('.signal-card')).toHaveCount(7)
    await expect(
      page.locator('.canvas .node-signal-preview'),
    ).toHaveCount(7)
    const inputPreview = page
      .getByRole('group', { name: 'Input x3', exact: true })
      .locator('img')
    const zeroSlice = await inputPreview.getAttribute('src')
    await maps
      .getByLabel('Slice fixed X3', { exact: true })
      .fill('1.25')
    await expect(inputPreview).not.toHaveAttribute('src', zeroSlice!)
    await expect(
      maps.getByText('Node maps ready', { exact: true }),
    ).toBeVisible()
    await maps
      .getByRole('img', { name: 'Selected node response', exact: true })
      .click()
    await expect(
      page.getByLabel('Feature 3', { exact: true }),
    ).toHaveValue('1.25')
    await maps
      .getByLabel('Slice horizontal axis', { exact: true })
      .selectOption('2')
    await maps
      .getByLabel('Slice fixed X1', { exact: true })
      .fill('-1.5')
    await expect(
      maps.getByText('Node maps ready', { exact: true }),
    ).toBeVisible()
    await maps
      .getByRole('img', { name: 'Selected node response', exact: true })
      .click()
    await expect(
      page.getByLabel('Feature 1', { exact: true }),
    ).toHaveValue('-1.5')
    const preview = page
      .getByRole('group', { name: 'Input x3', exact: true })
      .locator('img')
    const continuous = await preview.getAttribute('src')
    await maps
      .getByLabel('Heatmap view', { exact: true })
      .selectOption('regions')
    await expect(preview).not.toHaveAttribute('src', continuous!)
    await maps
      .getByLabel('Slice vertical axis', { exact: true })
      .selectOption('2')
    await expect(
      maps.getByLabel('Slice horizontal axis', { exact: true }),
    ).toHaveValue('1')
    await expect(
      maps.getByText('Node maps ready', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByLabel('Interactive feature space plot'),
    ).toBeVisible()
    await maps
      .getByRole('heading', {
        name: 'Neuron slice heatmaps',
        exact: true,
      })
      .evaluate((element) => element.scrollIntoView({ block: 'start' }))
    await page.screenshot({
      path: `../var/slice-${local ? 'local' : 'hosted'}-desktop.png`,
      fullPage: true,
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(
      page.getByLabel('Network editor', { exact: true }),
    ).toHaveAttribute('aria-busy', 'false')
    await maps
      .getByRole('heading', {
        name: 'Neuron slice heatmaps',
        exact: true,
      })
      .evaluate((element) => element.scrollIntoView({ block: 'start' }))
    await expect(
      maps.getByLabel('Slice fixed X1', { exact: true }),
    ).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    await page.screenshot({
      path: `../var/slice-${local ? 'local' : 'hosted'}-phone.png`,
      fullPage: true,
    })
    expect(errors).toEqual([])
  })
}

test('Training learns in place, preserves paused edits and optimizer memory, and returns learned weights to the editor', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page
    .getByRole('button', { name: 'Dataset Studio', exact: true })
    .click()
  const studio = page.getByRole('dialog')
  await studio
    .getByLabel('Dataset preset', { exact: true })
    .selectOption('line')
  await studio
    .getByRole('button', { name: 'Load preset', exact: true })
    .click()
  await studio
    .getByRole('button', {
      name: 'Save and use in network',
      exact: true,
    })
    .click()
  const card = page.getByRole('region', {
    name: 'Training',
    exact: true,
  })
  await card
    .getByText('Training settings and loss graph', { exact: true })
    .click()
  const dividerBox=(await page.getByRole('separator',{name:'Resize top cards 1',exact:true}).boundingBox())!
  const networkBox=(await page.getByLabel('Network editor',{exact:true}).boundingBox())!
  expect(dividerBox.x).toBeGreaterThanOrEqual(networkBox.x+networkBox.width-1)
  await card.getByLabel('Epochs', { exact: true }).fill('20')
  await card.getByLabel('Batch size', { exact: true }).fill('32')
  await card.getByLabel('Device', { exact: true }).selectOption('cpu')
  await card
    .getByLabel('Start weights', { exact: true })
    .selectOption('seeded')
  await page.getByRole('group',{name:'Neuron N1',exact:true}).click()
  const displayedWeight = Number(await page.getByLabel('Weight from x1',{exact:true}).inputValue())
  const createdPromise = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/runs') &&
      response.request().method() === 'POST',
  )
  await card
    .getByRole('button', { name: 'One epoch', exact: true })
    .click()
  const created = await (await createdPromise).json()
  expect(created.graph.edges.find((edge: {target:string}) => edge.target === 'n0').weight).toBeCloseTo(displayedWeight, 6)
  await expect(page.getByTestId('training-status')).toContainText(
    'Paused',
  )
  const first = await (
    await page.request.get(
      'http://127.0.0.1:8767/api/runs/' + created.id,
    )
  ).json()
  expect(first.epoch).toBe(1)
  await expect(card.getByRole('img',{name:'Training and validation loss',exact:true}).locator('circle')).toHaveCount(2)
  const initialLoss = first.metrics[0].training
  await page
    .getByRole('group', { name: 'Neuron N1', exact: true })
    .click()
  await expect(
    page.getByLabel('Activation', { exact: true }),
  ).toBeDisabled()
  const originalWeight = await page.getByLabel('Weight from x1', { exact: true }).inputValue()
  await card.getByRole('button', {name:'Reset weights',exact:true}).click()
  const resetDialog = page.getByRole('dialog')
  await resetDialog.getByLabel('Weight distribution',{exact:true}).selectOption('fixed')
  await resetDialog.getByLabel('Weight value',{exact:true}).fill('0.2')
  await resetDialog.getByRole('button',{name:'Apply reset',exact:true}).click()
  await expect(page.getByLabel('Weight from x1',{exact:true})).toHaveValue('0.2')
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.getByLabel('Weight from x1',{exact:true})).toHaveValue(originalWeight)
  await page.getByRole('button',{name:'Redo',exact:true}).click()
  await expect(page.getByLabel('Weight from x1',{exact:true})).toHaveValue('0.2')
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  // Establish the curve that should stay visible while the next request is held.
  await expect(page.getByRole('img', { name: 'N1 signal', exact: true }).locator('polyline')).toHaveCount(1)
  await expect(page.getByText('Updating values from the latest training step…', { exact: true })).toBeHidden()
  let releaseEvaluation!: () => void
  const evaluationGate = new Promise<void>((resolve) => { releaseEvaluation = resolve })
  await page.route('**/api/evaluate', async (route) => { await evaluationGate; await route.continue() })
  const finishedEvaluation = page.waitForResponse((response) => response.url().endsWith('/api/evaluate'))
  const pendingEvaluation = page.waitForRequest((request) => request.url().endsWith('/api/evaluate'))
  await page.getByLabel('Weight from x1', { exact: true }).fill('-0.25')
  await pendingEvaluation
  await expect(page.getByRole('group', { name: 'Neuron N1', exact: true })).toBeVisible()
  try {
    await expect(page.getByText('Connect the graph to see signals.', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Updating values from the latest training step…', { exact: true })).toBeVisible()
  } finally {
    releaseEvaluation()
    await finishedEvaluation
    await page.unroute('**/api/evaluate')
  }
  await page.getByLabel('Bias', { exact: true }).fill('0.15')
  await saveInBrowser(page)
  await expect(
    page.getByText(/Project saved in this browser:/),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('training-status')).toContainText(
    'Paused',
  )
  await page
    .getByRole('group', { name: 'Neuron N1', exact: true })
    .click()
  await expect(
    page.getByLabel('Weight from x1', { exact: true }),
  ).toHaveValue('-0.25')
  const patchPromise = page.waitForResponse((response) =>
    response.url().endsWith('/parameters'),
  )
  await card
    .getByRole('button', { name: 'One batch', exact: true })
    .click()
  const patched = await (await patchPromise).json()
  expect(patched.id).toBe(created.id)
  expect(patched.epoch).toBe(1)
  expect(patched.checkpoints.at(-1).optimizer).toEqual(
    first.checkpoints.at(-1).optimizer,
  )
  expect(
    patched.graph.nodes.find((node: { id: string }) => node.id === 'n0')
      .bias,
  ).toBeCloseTo(0.15)
  await expect(page.getByTestId('training-status')).toContainText(
    'Paused',
  )
  await card
    .getByLabel('Training speed', { exact: true })
    .selectOption('slow')
  await card
    .getByRole('button', { name: 'Resume training', exact: true })
    .click()
  await expect(page.getByTestId('training-status')).toContainText(
    'Running',
  )
  await page.waitForResponse((response) => response.url().endsWith('/api/runs/' + created.id) && response.request().method() === 'GET')
  await page.reload()
  await expect(page.getByTestId('training-status')).toContainText('Running')
  await page.getByRole('group', { name: 'Neuron N1', exact: true }).click()
  await expect(
    page.getByLabel('Weight from x1', { exact: true }),
  ).toBeDisabled()
  await card
    .getByRole('button', { name: 'Pause training', exact: true })
    .click()
  await expect(page.getByTestId('training-status')).toContainText(
    'Paused',
  )
  await expect(
    page.getByLabel('Weight from x1', { exact: true }),
  ).toBeEnabled()
  await card
    .getByLabel('Training speed', { exact: true })
    .selectOption('unlimited')
  await card
    .getByRole('button', { name: 'Resume training', exact: true })
    .click()
  await expect(page.getByTestId('training-status')).toContainText(
    'Completed',
    { timeout: 15000 },
  )
  const final = await (
    await page.request.get(
      'http://127.0.0.1:8767/api/runs/' + created.id,
    )
  ).json()
  expect(final.metrics.at(-1).training).toBeLessThan(initialLoss)
  await page.screenshot({
    path: '../var/training-desktop.png',
    fullPage: true,
  })
  await card
    .getByRole('button', { name: 'Keep learned network', exact: true })
    .click()
  await expect(
    page.getByLabel('Weight from x1', { exact: true }),
  ).toBeEnabled()
  await expect(
    page.getByRole('button', { name: 'Add layer', exact: true }),
  ).toBeEnabled()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(
    page.getByLabel('Network editor', { exact: true }),
  ).toHaveAttribute('aria-busy', 'false')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: '../var/training-phone.png',
    fullPage: true,
  })
})

test('live classification training updates neuron heatmaps and can stop without losing the learned network', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  const card = page.getByRole('region', {
    name: 'Training',
    exact: true,
  })
  await expect(
    page.getByText('Node maps ready', { exact: true }),
  ).toBeVisible()
  for (const name of ['N1', 'N2']) {
    await page
      .getByRole('group', { name: 'Neuron ' + name, exact: true })
      .click()
    await page
      .getByLabel('Activation', { exact: true })
      .selectOption('tanh')
  }
  await card
    .getByText('Training settings and loss graph', { exact: true })
    .click()
  await card
    .getByLabel('Start weights', { exact: true })
    .selectOption('seeded')
  await card.getByLabel('Epochs', { exact: true }).fill('20')
  await card.getByLabel('Device', { exact: true }).selectOption('cpu')
  const preview = page
    .getByRole('group', { name: 'Neuron N1', exact: true })
    .locator('img')
  const createdPromise = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/runs') &&
      response.request().method() === 'POST',
  )
  await card
    .getByRole('button', { name: 'Start training', exact: true })
    .click()
  const created = await (await createdPromise).json()
  await expect(page.getByTestId('training-status')).toContainText(
    'Running',
  )
  await page.getByText('Panels', { exact: true }).click()
  await page.getByRole('button', { name: 'Hide all cards', exact: true }).click()
  await page.getByText('Panels', { exact: true }).click()
  await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','1')
  const hiddenStep=(await (await page.request.get('http://127.0.0.1:8767/api/runs/'+created.id)).json()).step
  await expect.poll(async () => (await (await page.request.get('http://127.0.0.1:8767/api/runs/'+created.id)).json()).step).toBeGreaterThan(hiddenStep)
  const started = await preview.getAttribute('src')
  await expect(preview).not.toHaveAttribute('src', started!, {
    timeout: 10000,
  })
  await page.getByText('Panels', { exact: true }).click()
  await page.getByRole('button', { name: 'Show all cards', exact: true }).click()
  await page.getByText('Panels', { exact: true }).click()
  await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','5')
  await expect(
    page.getByRole('button', { name: 'Add layer', exact: true }),
  ).toBeDisabled()
  await card
    .getByRole('button', { name: 'Pause training', exact: true })
    .click()
  await expect(page.getByTestId('training-status')).toContainText(
    'Paused',
  )
  await appearance(page, 'White')
  await page.screenshot({
    path: '../var/training-heatmaps-light.png',
    fullPage: true,
  })
  await card
    .getByRole('button', { name: 'Stop training', exact: true })
    .click()
  await expect(
    page.getByRole('button', { name: 'Add layer', exact: true }),
  ).toBeEnabled()
  const final = await (
    await page.request.get(
      'http://127.0.0.1:8767/api/runs/' + created.id,
    )
  ).json()
  expect(final.status).toBe('stopped')
  expect(final.step).toBeGreaterThan(0)
  await expect(page.getByLabel('Bias', { exact: true })).toHaveValue(
    String(
      final.graph.nodes.find((node: { id: string }) => node.id === 'n1')
        .bias,
    ),
  )
})

test('Dataset Studio tables and histograms inspect the full draft without changing it', async ({
  page,
}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page
    .getByRole('button', { name: 'Dataset Studio', exact: true })
    .click()
  const studio = page.getByRole('dialog')
  await studio
    .getByRole('button', { name: 'Table', exact: true })
    .click()
  const table = studio.getByRole('table', {
    name: 'Dataset values',
    exact: true,
  })
  await expect(table.locator('tbody tr')).toHaveCount(100)
  await expect(
    studio.getByText('1–100 of 300 rows', { exact: true }),
  ).toBeVisible()
  await expect(
    table.getByRole('columnheader', { name: 'Target Y', exact: true }),
  ).toBeVisible()
  await expect(table.locator('tbody tr').first()).toContainText(
    'Class 1 (0)',
  )
  await page.screenshot({
    path: '../var/studio-table-desktop.png',
    fullPage: true,
  })
  const first = await table.locator('tbody tr').first().textContent()
  await studio
    .getByRole('button', { name: 'Next rows', exact: true })
    .click()
  await expect(
    studio.getByText('101–200 of 300 rows', { exact: true }),
  ).toBeVisible()
  await studio
    .getByRole('button', { name: 'Histograms', exact: true })
    .click()
  await expect(
    studio.getByRole('img', { name: 'X1 histogram', exact: true }),
  ).toBeVisible()
  await expect(
    studio.getByRole('img', { name: 'X2 histogram', exact: true }),
  ).toBeVisible()
  const categories = studio.getByRole('article', {
    name: 'Target category counts',
    exact: true,
  })
  await expect(
    categories.getByText('150', { exact: true }),
  ).toHaveCount(2)
  await studio.getByLabel('Histogram bins', { exact: true }).fill('4')
  await expect(
    studio
      .getByRole('img', { name: 'X1 histogram', exact: true })
      .locator('rect'),
  ).toHaveCount(4)
  await page.screenshot({
    path: '../var/studio-histograms-desktop.png',
    fullPage: true,
  })
  await studio
    .getByRole('button', { name: 'Table', exact: true })
    .click()
  await studio
    .getByRole('button', { name: 'Previous rows', exact: true })
    .click()
  await expect(table.locator('tbody tr').first()).toHaveText(first!)
  await studio
    .getByRole('button', { name: 'Histograms', exact: true })
    .click()
  await studio
    .getByLabel('Dataset preset', { exact: true })
    .selectOption('line')
  await studio
    .getByRole('button', { name: 'Load preset', exact: true })
    .click()
  await expect(
    studio.getByRole('img', {
      name: 'Target Y histogram',
      exact: true,
    }),
  ).toBeVisible()
  await studio
    .getByRole('button', { name: 'Plot', exact: true })
    .click()
  await expect(
    studio.getByRole('img', {
      name: 'Visual dataset editor',
      exact: true,
    }),
  ).toBeVisible()
  await studio
    .getByLabel('Dataset preset', { exact: true })
    .selectOption('spiral')
  await studio
    .getByRole('button', { name: 'Load preset', exact: true })
    .click()
  await studio
    .getByRole('button', { name: 'Table', exact: true })
    .click()
  await page.setViewportSize({ width: 390, height: 844 })
  await table.scrollIntoViewIfNeeded()
  expect(
    await studio.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: '../var/studio-table-phone.png',
    fullPage: true,
  })
  await studio
    .getByRole('button', { name: 'Close Dataset Studio', exact: true })
    .click()
  await appearance(page, 'White')
  await page
    .getByRole('button', { name: 'Dataset Studio', exact: true })
    .click()
  await studio
    .getByRole('button', { name: 'Histograms', exact: true })
    .click()
  await expect(
    studio.getByRole('img', { name: 'X1 histogram', exact: true }),
  ).toBeVisible()
  await page.screenshot({
    path: '../var/studio-histograms-phone-light.png',
    fullPage: true,
  })
  await studio
    .getByRole('button', { name: 'Clear points', exact: true })
    .click()
  await expect(
    studio.getByText('No numeric values yet.', { exact: true }),
  ).toHaveCount(2)
  await studio
    .getByRole('button', { name: 'Table', exact: true })
    .click()
  await expect(
    studio.getByText('No rows yet', { exact: true }),
  ).toBeVisible()
})

test('Dataset Studio compares any feature pair or feature and target', async ({page}) => {
  await page.goto('http://127.0.0.1:8767/')
  await page.getByRole('button',{name:'Dataset Studio',exact:true}).click()
  const studio=page.getByRole('dialog')
  await studio.getByRole('button',{name:'Compare',exact:true}).click()
  const plot=studio.getByLabel('Dataset comparison plot',{exact:true})
  await expect(plot.locator('.scatterlayer .point')).toHaveCount(300)
  await expect(studio.getByLabel('Compare horizontal axis',{exact:true})).toHaveValue('x:0')
  await expect(studio.getByLabel('Compare vertical axis',{exact:true})).toHaveValue('x:1')
  await studio.getByLabel('Compare vertical axis',{exact:true}).selectOption('y:0')
  await expect(plot.locator('.ytick').filter({hasText:'Class 1 (0)'})).toBeVisible()
  await expect(plot.locator('.scatterlayer .point')).toHaveCount(300)
  await page.screenshot({path:'../var/studio-compare-categories.png',fullPage:true})
  await studio.getByLabel('Dataset preset',{exact:true}).selectOption('volume')
  await studio.getByRole('button',{name:'Load preset',exact:true}).click()
  await studio.getByLabel('Compare horizontal axis',{exact:true}).selectOption('x:2')
  await studio.getByLabel('Compare vertical axis',{exact:true}).selectOption('x:0')
  await expect(plot.locator('.xtitle')).toHaveText('X3')
  await expect(plot.locator('.ytitle')).toHaveText('X1')
  await expect(plot.locator('.scatterlayer .point')).toHaveCount(300)
  await studio.getByLabel('Compare vertical axis',{exact:true}).selectOption('y:0')
  await expect(plot.locator('.ytitle')).toHaveText('Target Y')
  await page.screenshot({path:'../var/studio-compare-regression.png',fullPage:true})
  await studio.getByLabel('Dataset preset',{exact:true}).selectOption('line')
  await studio.getByRole('button',{name:'Load preset',exact:true}).click()
  await expect(studio.getByLabel('Compare horizontal axis',{exact:true})).toHaveValue('x:0')
  await expect(studio.getByLabel('Compare vertical axis',{exact:true})).toHaveValue('y:0')
  await expect(plot.locator('.scatterlayer .point')).toHaveCount(300)
  await page.setViewportSize({width:390,height:844})
  await studio.getByLabel('Compare horizontal axis',{exact:true}).scrollIntoViewIfNeeded()
  await expect.poll(async () => Number(await plot.locator('svg.main-svg').first().getAttribute('width'))).toBeLessThanOrEqual(await plot.evaluate((element) => element.clientWidth + 1))
  expect(await studio.evaluate((element)=>element.scrollWidth<=element.clientWidth)).toBe(true)
  await page.screenshot({path:'../var/studio-compare-phone.png',fullPage:true})
})

test('card visibility selects every grid shape and hiding all fills the workspace with the network',async({page})=>{
 await page.goto('http://127.0.0.1:8767/')
 await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','5')
 const boxes=async(ids:string[])=>Promise.all(ids.map(id=>page.locator('[data-card="'+id+'"]').boundingBox()))
 let [n,g,i,e,t]=await boxes(['network','graphs','inspector','evaluate','training'])
 expect(n!.y).toBe(g!.y);expect(i!.y).toBe(e!.y);expect(e!.y).toBe(t!.y);expect(i!.y).toBeGreaterThan(n!.y)
 await page.getByRole('button',{name:'Hide Training',exact:true}).click()
 await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','4')
 ;[n,g,i,e]=await boxes(['network','graphs','inspector','evaluate']);expect(i!.y).toBe(e!.y);expect(i!.width).toBeCloseTo(e!.width,0)
 await page.getByRole('button',{name:'Hide Evaluate',exact:true}).click()
 await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','3')
 ;[n,g,i]=await boxes(['network','graphs','inspector']);expect(i!.width).toBeGreaterThan(n!.width*1.8)
 await page.getByRole('button',{name:'Hide Inspector',exact:true}).click()
 await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','2')
 ;[n,g]=await boxes(['network','graphs']);expect(n!.y).toBe(g!.y)
 await page.getByRole('button',{name:'Hide Graphs',exact:true}).click()
 await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','1')
 const area=(await page.locator('.adaptive-panels').boundingBox())!,network=(await page.getByLabel('Network editor',{exact:true}).boundingBox())!
 expect(network.width).toBeCloseTo(area.width,0);expect(network.height).toBeCloseTo(area.height,0)
 await saveInBrowser(page);await expect(page.getByText(/Project saved in this browser:/)).toBeVisible();await page.reload()
 await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','1')
 await page.getByText('Panels',{exact:true}).click();await page.getByRole('button',{name:'Show all cards',exact:true}).click()
 await expect(page.locator('.adaptive-workspace')).toHaveAttribute('data-visible-cards','5')
 await page.getByText('Panels',{exact:true}).click()
 await expect(page.getByText('Node maps ready',{exact:true})).toBeVisible()
 await expect(page.getByLabel('Network editor',{exact:true})).toHaveAttribute('aria-busy','false')
 await page.screenshot({path:'../var/adaptive-five-cards.png',fullPage:true})
})

test('micro graphs reorder with buttons and drag, and the selected plot moves above or below them',async({page})=>{
 await page.goto('http://127.0.0.1:8767/')
 const graphs=page.getByRole('region',{name:'Graph workspace',exact:true})
 await expect(page.getByText('Node maps ready',{exact:true})).toBeVisible()
 const order=()=>graphs.locator('.signal-card').evaluateAll(cards=>cards.map(card=>card.getAttribute('data-plot-id')))
 await graphs.getByRole('button',{name:'Move N1 micro graph earlier',exact:true}).click()
 expect((await order())[1]).toBe('n0')
 const source=graphs.getByTitle('Drag N1 micro graph',{exact:true})
 await source.evaluate((element)=>element.scrollIntoView({block:'center'}))
 const from=(await source.boundingBox())!
 await page.mouse.move(from.x+12,from.y+12);await page.mouse.down();await page.mouse.move(from.x+30,from.y+12,{steps:5})
 const target=graphs.locator('.signal-card[data-plot-id="y"]')
 await target.evaluate((element)=>element.scrollIntoView({block:'center'}))
 const to=(await target.boundingBox())!
 await page.mouse.move(to.x+30,to.y+30,{steps:10});await page.mouse.up()
 expect((await order()).at(-1)).toBe('n0')
 const strip=graphs.locator('.signal-strip'),detail=graphs.locator('.dataset-node-detail')
 expect((await detail.boundingBox())!.y).toBeLessThan((await strip.boundingBox())!.y)
 await graphs.getByLabel('Selected plot position',{exact:true}).selectOption('bottom')
 expect((await detail.boundingBox())!.y).toBeGreaterThan((await strip.boundingBox())!.y)
 await saveInBrowser(page);await expect(page.getByText(/Project saved in this browser:/)).toBeVisible();await page.reload()
 await expect(graphs.getByLabel('Selected plot position',{exact:true})).toHaveValue('bottom')
 expect((await order()).at(-1)).toBe('n0')
 await expect(page.getByText('Node maps ready',{exact:true})).toBeVisible()
 await expect(page.getByLabel('Network editor',{exact:true})).toHaveAttribute('aria-busy','false')
 await page.screenshot({path:'../var/micro-graphs-reordered.png',fullPage:true})
})

test('hosted scalar graphs have an enlarged selected plot and reorderable micro graphs',async({page})=>{
 await page.goto('/neuron-playground/')
 const graphs=page.getByRole('region',{name:'Graph workspace',exact:true})
 await expect(graphs.getByRole('img',{name:'Selected node signal',exact:true})).toBeVisible()
 await graphs.getByRole('button',{name:'Move N1 micro graph earlier',exact:true}).click()
 expect(await graphs.locator('.signal-card').first().getAttribute('data-plot-id')).toBe('n0')
 await graphs.getByLabel('Selected plot position',{exact:true}).selectOption('bottom')
 expect((await graphs.locator('.selected-node-plot').boundingBox())!.y).toBeGreaterThan((await graphs.locator('.signal-strip').boundingBox())!.y)
 await expect(page.getByRole('button',{name:'Hide Training',exact:true})).toHaveCount(0)
})

test('single clicks restore Inspector for nodes, layers, edges and graph bodies', async ({page}) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.getByText('Node maps ready',{exact:true})).toBeVisible()
  await expect(page.getByLabel('Network editor',{exact:true})).toHaveAttribute('aria-busy','false')
  const hide=async()=>page.getByRole('button',{name:'Hide Inspector',exact:true}).click()
  await hide()
  await page.getByRole('group',{name:'Neuron N1',exact:true}).locator('.graph-tile').click()
  await expect(page.getByLabel('Activation',{exact:true})).toBeVisible()
  await page.getByRole('complementary',{name:'Inspector',exact:true}).evaluate(element => element.scrollTop = element.scrollHeight)
  await hide()
  await page.getByRole('group',{name:'Layer Hidden 1',exact:true}).locator('.layer-title').click()
  await expect(page.getByLabel('Layer name',{exact:true})).toBeVisible()
  await expect.poll(() => page.getByRole('complementary',{name:'Inspector',exact:true}).evaluate(element => element.scrollTop)).toBe(0)
  await hide()
  const source=(await page.getByRole('group',{name:'Input x1',exact:true}).locator('.source').boundingBox())!
  const target=(await page.getByRole('group',{name:'Neuron N1',exact:true}).locator('.target').boundingBox())!
  await page.mouse.click((source.x+source.width/2+target.x+target.width/2)/2,(source.y+source.height/2+target.y+target.height/2)/2)
  await expect(page.getByRole('heading',{name:'Connection',exact:true})).toBeVisible()
  await hide()
  const map=page.getByRole('img',{name:'N2 2D signal',exact:true})
  await map.scrollIntoViewIfNeeded();await map.click({position:{x:70,y:70}})
  await expect(page.getByRole('heading',{name:'N2',exact:true})).toBeVisible()
  await hide()
  await page.getByRole('img',{name:'Selected node response',exact:true}).click()
  await expect(page.getByRole('heading',{name:'N2',exact:true})).toBeVisible()
})

test('reset controls preview constrained weights immediately and global undo restores them',async({page})=>{
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.getByText('Node maps ready',{exact:true})).toBeVisible()
  await page.getByRole('group',{name:'Neuron N1',exact:true}).locator('.graph-tile').click()
  const preview=()=>page.getByAltText('N1 response map',{exact:true}).getAttribute('src')
  const before=await preview()
  await page.getByRole('region',{name:'Layer controls',exact:true}).getByRole('button',{name:'Reset weights',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Weight distribution',{exact:true}).selectOption('fixed')
  await dialog.getByLabel('Weight value',{exact:true}).fill('-0.5')
  await dialog.getByLabel('Bias value',{exact:true}).fill('0.25')
  await dialog.getByRole('button',{name:'Apply reset',exact:true}).click()
  await expect(page.getByLabel('Weight from x1',{exact:true})).toHaveValue('-0.5')
  await expect.poll(preview).not.toBe(before)
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.getByLabel('Weight from x1',{exact:true})).toHaveValue('1')
  await expect.poll(preview).toBe(before)
  await page.getByRole('button',{name:'Redo',exact:true}).click()
  await expect(page.getByLabel('Bias',{exact:true})).toHaveValue('0.25')
  const training=page.getByRole('region',{name:'Training',exact:true})
  await expect(training.locator('summary')).toHaveCount(0)
  await training.getByLabel('Start weights',{exact:true}).selectOption('seeded')
  const random=await page.getByLabel('Weight from x1',{exact:true}).inputValue()
  expect(random).not.toBe('-0.5')
  await training.getByLabel('Random seed',{exact:true}).fill('42')
  await expect(page.getByLabel('Weight from x1',{exact:true})).not.toHaveValue(random)
  await expect(page.getByTestId('training-status')).toHaveText('Ready')
})

test('global undo keeps dataset strokes after Studio closes and excludes card layouts',async({page})=>{
  await page.goto('http://127.0.0.1:8767/')
  await page.getByRole('group',{name:'Neuron N1',exact:true}).locator('.graph-tile').click()
  await page.getByLabel('Bias',{exact:true}).fill('0.6')
  await page.getByRole('button',{name:'Dataset Studio',exact:true}).click()
  const studio=page.getByRole('dialog')
  await studio.getByRole('button',{name:'Clear points',exact:true}).click()
  await expect(studio.getByText('0 points · 2 input features · 2 categories',{exact:true})).toBeVisible()
  await studio.getByRole('button',{name:'Close Dataset Studio',exact:true}).click()
  await page.getByRole('button',{name:'Hide Training',exact:true}).click()
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.locator('[data-card="training"]')).toBeHidden()
  await page.getByRole('button',{name:'Dataset Studio',exact:true}).click()
  await expect(studio.getByText('300 points · 2 input features · 2 categories',{exact:true})).toBeVisible()
  await studio.getByRole('button',{name:'Close Dataset Studio',exact:true}).click()
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  await expect(page.getByLabel('Bias',{exact:true})).toHaveValue('0')
})

test('scalar graph bodies select the node and move the shared probe by left click',async({page})=>{
  await page.goto('/neuron-playground/')
  await page.getByRole('button',{name:'Hide Inspector',exact:true}).click()
  const plot=page.getByRole('img',{name:'N1 signal',exact:true})
  await plot.scrollIntoViewIfNeeded()
  const box=(await plot.boundingBox())!
  await page.mouse.click(box.x+box.width*0.7,box.y+box.height*0.4)
  await expect(page.getByRole('heading',{name:'N1',exact:true})).toBeVisible()
  await expect(page.getByRole('region',{name:'Input probe',exact:true}).getByLabel('Input x',{exact:true})).not.toHaveValue('-2')
  await page.getByRole('button',{name:'Hide Inspector',exact:true}).click()
  await page.getByRole('img',{name:'Selected node signal',exact:true}).click()
  await expect(page.getByRole('heading',{name:'N1',exact:true})).toBeVisible()
})

test('category metadata survives Studio closing and participates in global undo',async({page})=>{
 await page.goto('http://127.0.0.1:8767/')
 await page.getByRole('button',{name:'Dataset Studio',exact:true}).click()
 const studio=page.getByRole('dialog')
 await studio.getByLabel('Number of categories',{exact:true}).fill('3')
 await studio.getByLabel('Category 3 name',{exact:true}).fill('Third class')
 const color=await studio.getByLabel('Category 3 color',{exact:true}).inputValue()
 await studio.getByLabel('Category 3 color',{exact:true}).fill('#aabbcc')
 await studio.getByRole('button',{name:'Close Dataset Studio',exact:true}).click()
 await page.getByRole('button',{name:'Undo',exact:true}).click()
 await page.getByRole('button',{name:'Dataset Studio',exact:true}).click()
 await expect(studio.getByLabel('Category 3 name',{exact:true})).toHaveValue('Third class')
 await expect(studio.getByLabel('Category 3 color',{exact:true})).toHaveValue(color)
 await studio.getByRole('button',{name:'Undo last edit',exact:true}).click()
 await expect(studio.getByLabel('Category 3 name',{exact:true})).toHaveValue('Class 3')
 await studio.getByRole('button',{name:'Undo last edit',exact:true}).click()
 await expect(studio.getByLabel('Number of categories',{exact:true})).toHaveValue('2')
 await studio.getByLabel('Input features',{exact:true}).fill('3')
 await studio.getByLabel('Horizontal feature',{exact:true}).selectOption('2')
 await studio.getByRole('button',{name:'Undo last edit',exact:true}).click()
 await expect(studio.getByLabel('Input features',{exact:true})).toHaveValue('2')
 await expect(studio.getByText('300 points · 2 input features · 2 categories',{exact:true})).toBeVisible()
 await page.screenshot({path:'../var/category-history-studio.png'})
})

test('card headers and their buttons stay inside every card at desktop and phone widths', async ({page})=>{
 await page.goto('http://127.0.0.1:8767/')
 await expect(page.getByText('Node maps ready',{exact:true})).toBeVisible()
 for(const width of [1440,1024,390]){
  await page.setViewportSize({width,height:1000})
  for(const theme of ['White','Dark'] as const){
   await appearance(page, theme)
   await expect.poll(()=>page.locator('.card-shell:not([hidden]) > .dock-heading').evaluateAll(headers=>headers.every(header=>{
    const card=header.parentElement!.getBoundingClientRect(),rect=header.getBoundingClientRect()
    return rect.top>=card.top&&rect.bottom<=card.bottom&&[...header.querySelectorAll('button,strong')].every(child=>{
     const box=child.getBoundingClientRect();return box.top>=card.top&&box.bottom<=rect.bottom
    })
   }))).toBe(true)
  }
 }
 await page.locator('[data-card=training]').screenshot({path:'../var/card-heading-phone-fixed.png'})
})

async function projectAction(page: Page, name: string) {
 await page.getByText('Project',{exact:true}).click()
 await page.getByRole('button',{name,exact:true}).click()
}

test('local project files save, update, copy, create and reopen with all data preserved',async({page})=>{
 const {readFile}=await import('node:fs/promises')
 await page.goto('http://127.0.0.1:8767/')
 await page.getByRole('group',{name:'Neuron N1',exact:true}).click()
 await page.getByLabel('Bias',{exact:true}).fill('1.25')
 const name='file-workflow-'+Date.now(),copy=name+'-copy'
 await projectAction(page,'Save project as')
 const dialog=page.getByRole('dialog')
 await dialog.getByLabel('Project name',{exact:true}).fill(name)
 let response=page.waitForResponse(r=>r.url().endsWith('/api/projects/save'))
 await dialog.getByRole('button',{name:'Save project as',exact:true}).click()
 const first=await (await response).json()
 expect(first.path).toContain('browser-projects')
 expect(first.filename).toBe(name+'.neuron.json')
 await expect(dialog).toHaveCount(0)
 const saved=JSON.parse(await readFile(first.path,'utf8'))
 expect(saved.graph.nodes.find((n:{id:string})=>n.id==='n0').bias).toBe(1.25)
 expect(saved.dataset.samples).toHaveLength(300)
 expect(saved.datasetDraft.samples).toHaveLength(300)
 await page.getByLabel('Bias',{exact:true}).fill('2.25')
 response=page.waitForResponse(r=>r.url().endsWith('/api/projects/save'))
 await page.getByRole('button',{name:'Save project',exact:true}).click()
 expect((await (await response).json()).filename).toBe(first.filename)
 await projectAction(page,'Save project as')
 await dialog.getByLabel('Project name',{exact:true}).fill(copy)
 response=page.waitForResponse(r=>r.url().endsWith('/api/projects/save'))
 await dialog.getByRole('button',{name:'Save project as',exact:true}).click()
 const second=await (await response).json()
 await expect(dialog).toHaveCount(0)
 expect(JSON.parse(await readFile(first.path,'utf8')).name).toBe(name)
 expect(JSON.parse(await readFile(second.path,'utf8')).name).toBe(copy)
 await page.reload()
 await page.getByRole('group',{name:'Neuron N1',exact:true}).click()
 await expect(page.getByLabel('Bias',{exact:true})).toHaveValue('2.25')
 await page.getByLabel('Bias',{exact:true}).fill('3.25')
 await projectAction(page,'New project')
 await dialog.getByLabel('Project name',{exact:true}).fill('Fresh lesson')
 await dialog.getByRole('button',{name:'Create project',exact:true}).click()
 await expect(dialog.getByRole('heading',{name:'Save current project?',exact:true})).toBeVisible()
 await dialog.getByRole('button',{name:'Cancel',exact:true}).click()
 await expect(page.getByLabel('Bias',{exact:true})).toHaveValue('3.25')
 await projectAction(page,'New project')
 await dialog.getByLabel('Project name',{exact:true}).fill('Fresh lesson')
 await dialog.getByRole('button',{name:'Create project',exact:true}).click()
 await dialog.getByRole('button',{name:'Continue without saving',exact:true}).click()
 await expect(page.locator('.dataset-summary')).toContainText('0 points')
 await projectAction(page,'Open project')
 await dialog.getByLabel('Find a project',{exact:true}).fill(name)
 await dialog.getByRole('button',{name:new RegExp('^'+name+' '+name+'\\.neuron\\.json')}).click()
 await expect(dialog).toHaveCount(0)
 await expect(page.getByLabel('Bias',{exact:true})).toHaveValue('2.25')
 await expect(page.locator('.dataset-summary')).toContainText('300 points')
 await page.screenshot({path:'../var/projects-opened-desktop.png'})
})

test('Save As protects existing files and stale Save revisions without losing editor changes',async({page})=>{
 await page.goto('http://127.0.0.1:8767/')
 const name='protected-project-'+Date.now()
 await projectAction(page,'Save project as')
 const dialog=page.getByRole('dialog')
 await dialog.getByLabel('Project name',{exact:true}).fill(name)
 const response=page.waitForResponse(r=>r.url().endsWith('/api/projects/save'))
 await dialog.getByRole('button',{name:'Save project as',exact:true}).click()
 const file=await (await response).json()
 await expect(dialog).toHaveCount(0)
 await projectAction(page,'Save project as')
 await dialog.getByLabel('Project name',{exact:true}).fill(name)
 await dialog.getByRole('button',{name:'Save project as',exact:true}).click()
 await expect(dialog.getByRole('alert')).toContainText('already exists')
 await dialog.getByRole('button',{name:'Close project dialog',exact:true}).click()
 const loaded=await (await page.request.get('http://127.0.0.1:8767/api/projects/'+encodeURIComponent(file.filename))).json()
 await page.request.post('http://127.0.0.1:8767/api/projects/save',{data:{filename:file.filename,revision:file.revision,project:{...loaded.project,name:'External change'}}})
 await page.getByRole('group',{name:'Neuron N1',exact:true}).click()
 await page.getByLabel('Bias',{exact:true}).fill('4.5')
 await page.getByRole('button',{name:'Save project',exact:true}).click()
 await expect(page.getByRole('alert')).toContainText('changed on disk')
 await expect(page.getByLabel('Bias',{exact:true})).toHaveValue('4.5')
})

test('saving before New preserves work and the file association survives browser recovery',async({page})=>{
 const {readFile}=await import('node:fs/promises')
 const name='before-new-'+Date.now()
 await page.goto('http://127.0.0.1:8767/')
 await page.getByRole('group',{name:'Neuron N1',exact:true}).click()
 await page.getByLabel('Bias',{exact:true}).fill('6.5')
 await projectAction(page,'New project')
 const dialog=page.getByRole('dialog')
 await dialog.getByLabel('Project name',{exact:true}).fill('Blank project')
 await dialog.getByRole('button',{name:'Create project',exact:true}).click()
 await dialog.getByRole('button',{name:'Save current project',exact:true}).click()
 await expect(dialog.getByRole('heading',{name:'Save project as',exact:true})).toBeVisible()
 await dialog.getByLabel('Project name',{exact:true}).fill(name)
 let response=page.waitForResponse(r=>r.url().endsWith('/api/projects/save'))
 await dialog.getByRole('button',{name:'Save project as',exact:true}).click()
 const file=await (await response).json()
 await expect(dialog).toHaveCount(0)
 await expect(page.locator('.dataset-summary')).toContainText('0 points')
 expect(JSON.parse(await readFile(file.path,'utf8')).graph.nodes.find((node:{id:string})=>node.id==='n0').bias).toBe(6.5)
 await projectAction(page,'Open project')
 await dialog.getByLabel('Find a project',{exact:true}).fill(name)
 await dialog.getByRole('button',{name:new RegExp('^'+name+' ')}).click()
 await expect(dialog).toHaveCount(0)
 await page.reload()
 await page.getByRole('group',{name:'Neuron N1',exact:true}).click()
 await expect(page.getByLabel('Bias',{exact:true})).toHaveValue('6.5')
 await expect(page.getByRole('button',{name:'Save project',exact:true})).toBeEnabled()
 await page.getByLabel('Bias',{exact:true}).fill('7.5')
 response=page.waitForResponse(r=>r.url().endsWith('/api/projects/save'))
 await page.keyboard.press('Control+s')
 expect((await (await response).json()).filename).toBe(file.filename)
 await expect(dialog).toHaveCount(0)
 expect(JSON.parse(await readFile(file.path,'utf8')).graph.nodes.find((node:{id:string})=>node.id==='n0').bias).toBe(7.5)
})


for (const local of [false, true]) {
  test(`heatmap defaults follow dataset type in ${local ? 'local Studio' : 'hosted presets'}`, async ({ page }) => {
    await page.goto(local ? 'http://127.0.0.1:8767/' : '/neuron-playground/')
    for (const [preset, mode] of [['surface', 'continuous'], ['spiral', 'regions'], ['volume', 'continuous'], ['helix', 'regions']]) {
      await page.getByRole('button', { name: local ? 'Dataset Studio' : 'Dataset presets', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Dataset preset', { exact: true }).selectOption(preset)
      if (local) await dialog.getByRole('button', { name: 'Load preset', exact: true }).click()
      await dialog.getByRole('button', { name: local ? 'Save and use in network' : 'Use preset', exact: true }).click()
      const view = page.getByLabel('Heatmap view', { exact: true })
      await expect(view).toHaveValue(mode)
      await view.selectOption(mode === 'regions' ? 'continuous' : 'regions')
      await page.getByRole('region', { name: 'Layer controls', exact: true }).getByRole('button', { name: 'Reset network', exact: true }).click()
      await expect(view).toHaveValue(mode === 'regions' ? 'continuous' : 'regions')
      await view.selectOption(mode)
    }
  })
}


for (const local of [false, true]) {
  test(`theme settings expose all preferred palettes in ${local ? 'local app' : 'hosted app'}`, async ({ page }) => {
    await page.goto(local ? 'http://127.0.0.1:8767/' : '/neuron-playground/')
    if (local) await expect(page.getByText('Node maps ready', { exact: true })).toBeVisible({ timeout: 15000 })
    const trigger = page.getByRole('button', { name: 'Theme settings', exact: true })
    await trigger.click()
    const popup = page.getByRole('dialog', { name: 'Theme settings', exact: true })
    await expect(popup).toBeVisible()
    for (const theme of ['White', 'Dark']) {
      await popup.getByRole('radio', { name: theme, exact: true }).check()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme === 'White' ? 'light' : 'dark')
      for (const palette of ['Violet', 'Graphite', 'Slate', 'Stone', 'Amber', 'Lime', 'Yellow']) {
        await popup.getByRole('radio', { name: palette, exact: true }).check()
        await expect(page.locator('html')).toHaveAttribute('data-palette', palette.toLowerCase())
        await expect(popup).toBeVisible()
      }
    }
    await page.keyboard.press('Escape')
    await expect(popup).toBeHidden()
    await expect(trigger).toBeFocused()
    if (local) await saveInBrowser(page)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'yellow')
    await trigger.click()
    await expect(popup.getByRole('radio', { name: 'Yellow', exact: true })).toBeChecked()
    await page.getByRole('button', { name: local ? 'Dataset Studio' : 'Dataset presets', exact: true }).click()
    await expect(popup).toBeHidden()
    if (local) await page.getByRole('button', { name: 'Close Dataset Studio', exact: true }).click()
  })
}


test('browser recovery preserves a newer appearance than the saved workspace', async ({ page }) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.getByText('Node maps ready', { exact: true })).toBeVisible()
  await saveInBrowser(page)
  await expect(page.getByText(/Project saved in this browser:/)).toBeVisible()

  // Appearance is saved immediately. The full workspace snapshot can be older.
  await page.addInitScript(() => {
    localStorage.setItem('neuron-playground-appearance', JSON.stringify({
      theme: 'light', palette: 'yellow',
    }))
  })
  await page.reload()
  await expect(page.getByText('Recovered saved workspace.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Theme settings', exact: true }).click()
  const popup = page.getByRole('dialog', { name: 'Theme settings', exact: true })
  await expect(popup.getByRole('radio', { name: 'White', exact: true })).toBeChecked()
  await expect(popup.getByRole('radio', { name: 'Yellow', exact: true })).toBeChecked()
})

test('project history controls stay with network tools and routine messages expire', async ({ page }) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.getByText('Node maps ready', { exact: true })).toBeVisible()
  const tools = page.getByRole('region', { name: 'Layer controls', exact: true })
  await expect(tools.getByRole('button', { name: 'Undo', exact: true })).toBeVisible()
  await expect(tools.getByRole('button', { name: 'Redo', exact: true })).toBeVisible()
  await expect(page.locator('.header-actions').getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0)
  await page.clock.install()
  await saveInBrowser(page)
  const notice = page.locator('.announcement')
  await expect(notice).toContainText('Project saved in this browser:')
  await page.clock.fastForward(3000)
  await saveInBrowser(page)
  await page.clock.fastForward(3000)
  await expect(notice).toBeVisible()
  await page.clock.fastForward(2100)
  await expect(notice).toHaveCount(0)
  await saveInBrowser(page)
  await page.getByRole('button', { name: 'Dismiss message', exact: true }).click()
  await expect(notice).toHaveCount(0)
  await page.reload()
  await expect(notice).toContainText('Recovered saved workspace.')
  await page.clock.fastForward(5100)
  await expect(notice).toHaveCount(0)
  await tools.getByLabel('Neurons in new layer', { exact: true }).fill('0')
  await tools.getByRole('button', { name: 'Add layer', exact: true }).click()
  const error = page.locator('.global-error')
  await expect(error).toContainText('Choose one to 16 neurons.')
  await page.clock.fastForward(6000)
  await expect(error).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss error', exact: true }).click()
  await expect(error).toHaveCount(0)
})

for (const local of [false, true]) {
  test(`layer inspector edits all neuron parameters in ${local ? 'local app' : 'hosted app'}`, async ({ page }) => {
    await page.goto(local ? 'http://127.0.0.1:8767/' : '/neuron-playground/')
    if (!local) {
      await page.getByRole('button', { name: 'Dataset presets', exact: true }).click()
      await page.getByLabel('Dataset preset', { exact: true }).selectOption('spiral')
      await page.getByRole('button', { name: 'Use preset', exact: true }).click()
    }
    await expect(page.getByText('Node maps ready', { exact: true })).toBeVisible()
    const layer = page.getByRole('group', { name: 'Layer Hidden 1', exact: true })
    await layer.locator('.layer-title').click()
    const inspector = page.getByRole('complementary', { name: 'Inspector', exact: true })
    await expect(inspector.getByText('2 nodes · 2 neurons · 4 incoming weights', { exact: true })).toBeVisible()
    for (const neuron of ['N1', 'N2']) {
      for (const source of ['x1', 'x2'])
        await expect(inspector.getByLabel('Weight from ' + source + ' to ' + neuron, { exact: true })).toHaveValue('1')
      await expect(inspector.getByLabel('Bias for ' + neuron, { exact: true })).toHaveValue('0')
    }
    const layerActivation = inspector.getByLabel('Layer activation', { exact: true })
    const before = await page.getByAltText('N1 response map', { exact: true }).getAttribute('src')
    await layerActivation.selectOption('zero')
    await expect(inspector.getByLabel('Activation for N1', { exact: true })).toHaveValue('linear')
    await inspector.getByRole('button', { name: 'Apply to all neurons', exact: true }).click()
    for (const neuron of ['N1', 'N2'])
      await expect(inspector.getByLabel('Activation for ' + neuron, { exact: true })).toHaveValue('zero')
    await expect(page.getByAltText('N1 response map', { exact: true })).not.toHaveAttribute('src', before!)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    for (const neuron of ['N1', 'N2'])
      await expect(inspector.getByLabel('Activation for ' + neuron, { exact: true })).toHaveValue('linear')
    await inspector.getByLabel('Activation for N1', { exact: true }).selectOption('tanh')
    await expect(layerActivation).toHaveValue('')
    await expect(inspector.getByRole('button', { name: 'Apply to all neurons', exact: true })).toBeDisabled()
    await layerActivation.selectOption('relu')
    await inspector.getByRole('button', { name: 'Apply to all neurons', exact: true }).click()
    for (const neuron of ['N1', 'N2'])
      await expect(inspector.getByLabel('Activation for ' + neuron, { exact: true })).toHaveValue('relu')
    await inspector.getByLabel('Weight from x1 to N2', { exact: true }).fill('-0.5')
    await inspector.getByLabel('Bias for N2', { exact: true }).fill('0.75')
    await inspector.getByRole('region', { name: 'Layer neuron parameters', exact: true }).getByRole('button', { name: 'N2', exact: true }).click()
    await expect(inspector.getByLabel('Weight from x1', { exact: true })).toHaveValue('-0.5')
    await expect(inspector.getByLabel('Bias', { exact: true })).toHaveValue('0.75')
    await page.getByRole('group', { name: 'Layer Inputs', exact: true }).locator('.layer-title').click()
    await expect(inspector.getByText('This layer has no neurons with weights, biases, or activation settings.', { exact: true })).toBeVisible()
    await inspector.getByRole('button', { name: 'x1 · Input', exact: true }).click()
    await expect(inspector.getByLabel('Node name', { exact: true })).toHaveValue('x1')
    await layer.locator('.layer-title').click()
    if (local) {
      const training = page.getByRole('region', { name: 'Training', exact: true })
      await training.getByLabel('Device', { exact: true }).selectOption('cpu')
      await training.getByRole('button', { name: 'One batch', exact: true }).click()
      await expect(page.getByTestId('training-status')).toContainText('Paused')
      await expect(layerActivation).toBeDisabled()
      await expect(inspector.getByLabel('Activation for N1', { exact: true })).toBeDisabled()
      await expect(inspector.getByLabel('Layer name', { exact: true })).toBeDisabled()
      await expect(inspector.getByRole('button', { name: 'Add neuron to this layer', exact: true })).toBeDisabled()
      await inspector.getByLabel('Weight from x1 to N1', { exact: true }).fill('-0.25')
      await inspector.getByLabel('Bias for N1', { exact: true }).fill('-0.4')
      const patch = page.waitForResponse(response => response.url().endsWith('/parameters') && response.request().method() === 'POST')
      await training.getByRole('button', { name: 'One batch', exact: true }).click()
      expect((await patch).status()).toBe(200)
      await training.getByRole('button', { name: 'Stop training', exact: true }).click()
    }
  })
}


for (const local of [false, true]) {
  test(`whole layer surfaces select without blocking neurons in ${local ? 'local app' : 'hosted app'}`, async ({ page }) => {
    await page.goto(local ? 'http://127.0.0.1:8767/' : '/neuron-playground/')
    const layer = page.getByRole('group', { name: 'Layer Hidden 1', exact: true })
    const inspector = page.getByRole('complementary', { name: 'Inspector', exact: true })
    await expect(layer).toBeVisible()
    if (local) await expect(page.locator('.canvas .node-signal-preview')).toHaveCount(6)
    await expect(page.getByLabel('Network editor', { exact: true })).toHaveAttribute('aria-busy', 'false')
    const box = (await layer.boundingBox())!
    await layer.click({ position: { x: 6, y: box.height - 8 } })
    await expect(inspector.getByLabel('Layer activation', { exact: true })).toBeVisible()
    await expect(layer).toHaveClass(/selected/)
    await page.getByRole('group', { name: 'Neuron N1', exact: true }).locator('.graph-tile').click()
    await expect(inspector.getByLabel('Activation', { exact: true })).toBeVisible()
    const transfer = inspector.getByRole('img', { name: 'Activation against pre-activation z', exact: true })
    await expect(transfer).toBeVisible()
    await expect(inspector.locator('details')).toHaveCount(0)
    await inspector.getByLabel('Activation', { exact: true }).selectOption('relu')
    await expect(transfer).toBeVisible()
    await layer.click({ position: { x: 6, y: box.height - 8 } })
    await expect(inspector.getByLabel('Layer activation', { exact: true })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Neuron N1', exact: true })).toBeVisible()
  })
}


test('late heatmap previews keep the viewport fixed during a layer drag', async ({ page }) => {
  const maps = Promise.withResolvers<void>()
  await page.route('**/api/evaluate', async (route) => {
    if (route.request().postDataJSON().features.length > 1)
      await maps.promise
    await route.continue()
  })
  await page.goto('http://127.0.0.1:8767/')
  const canvas = page.getByLabel('Network editor', { exact: true })
  await expect(canvas).toHaveAttribute('aria-busy', 'false')
  const viewport = canvas.locator('.react-flow__viewport')
  const originalTransform = await viewport.evaluate((el) => getComputedStyle(el).transform)
  const title = await canvas.locator('[aria-label="Layer Hidden 1"] .layer-title').boundingBox()
  const x = title!.x + title!.width / 2
  const y = title!.y + title!.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  try {
    await page.mouse.move(x + 40, y + 20, { steps: 10 })
    maps.resolve()
    await expect(canvas.locator('.node-signal-preview')).toHaveCount(6)
    await expect(canvas).toHaveAttribute('aria-busy', 'false')
    expect(await viewport.evaluate((el) => getComputedStyle(el).transform)).toBe(originalTransform)
  } finally {
    maps.resolve()
    await page.mouse.up()
  }
})

for (const local of [false, true]) {
  test(`dragging a layer moves its members together in ${local ? 'local app' : 'hosted app'}`, async ({ page }) => {
    await page.goto(local ? 'http://127.0.0.1:8767/' : '/neuron-playground/')
    if (local) await expect(page.locator('.canvas .node-signal-preview')).toHaveCount(6)
    await expect(page.getByLabel('Network editor', { exact: true })).toHaveAttribute('aria-busy', 'false')
    const layer = page.getByRole('group', { name: 'Layer Hidden 1', exact: true })
    const first = page.getByRole('group', { name: 'Neuron N1', exact: true })
    const second = page.getByRole('group', { name: 'Neuron N2', exact: true })
    const input = page.getByRole('group', { name: 'Input x1', exact: true })
    const before = { first: (await first.boundingBox())!, second: (await second.boundingBox())!, input: (await input.boundingBox())! }
    const cards = await page.locator('[data-card=graphs]').boundingBox()
    const title = (await layer.locator('.layer-title').boundingBox())!
    await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2)
    await page.mouse.down()
    await page.mouse.move(title.x + title.width / 2 + 55, title.y + title.height / 2 + 25, { steps: 12 })
    const during = { first: (await first.boundingBox())!, second: (await second.boundingBox())! }
    expect(during.first.x - before.first.x).toBeGreaterThan(45)
    expect(Math.abs((during.first.x - before.first.x) - (during.second.x - before.second.x))).toBeLessThan(2)
    await page.mouse.up()
    const after = { first: (await first.boundingBox())!, second: (await second.boundingBox())! }
    expect(after.first.x - before.first.x).toBeGreaterThan(45)
    expect(Math.abs((after.first.y - before.first.y) - (after.second.y - before.second.y))).toBeLessThan(2)
    expect(await input.boundingBox()).toEqual(before.input)
    expect(await page.locator('[data-card=graphs]').boundingBox()).toEqual(cards)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect.poll(async () => Math.abs((await first.boundingBox())!.x - before.first.x)).toBeLessThan(2)
    await expect.poll(async () => Math.abs((await second.boundingBox())!.y - before.second.y)).toBeLessThan(2)
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    await expect.poll(async () => Math.abs((await first.boundingBox())!.x - after.first.x)).toBeLessThan(2)
    const rect = (await layer.boundingBox())!
    await page.mouse.move(rect.x + 6, rect.y + rect.height - 8)
    await page.mouse.down()
    await page.mouse.move(rect.x + 26, rect.y + rect.height - 3, { steps: 8 })
    await page.mouse.up()
    await expect.poll(async () => (await first.boundingBox())!.x - after.first.x).toBeGreaterThan(15)
    const single = (await first.boundingBox())!, other = (await second.boundingBox())!
    await page.mouse.move(single.x + single.width / 2, single.y + single.height / 2)
    await page.mouse.down()
    await page.mouse.move(single.x + single.width / 2 + 15, single.y + single.height / 2 + 15, { steps: 8 })
    await page.mouse.up()
    expect((await first.boundingBox())!.x - single.x).toBeGreaterThan(10)
    expect(await second.boundingBox()).toEqual(other)
  })
}

for (const local of [false, true]) {
  test(`plot colors follow the selected palette in ${local ? 'local app' : 'hosted app'}`, async ({ page }) => {
    await page.goto(local ? 'http://127.0.0.1:8767/' : '/neuron-playground/')
    if (local) await expect(page.getByText('Node maps ready', { exact: true })).toBeVisible()
    const graph = page.getByRole('region', { name: 'Graph workspace', exact: true })
    const preview = () => local
      ? page.getByAltText('N1 response map', { exact: true }).getAttribute('src')
      : graph.getByRole('img', { name: 'Selected node signal', exact: true }).locator('polyline[vector-effect]').first().getAttribute('stroke')
    const value = await page.getByTestId('value-y').textContent()
    let previous = await preview()
    await page.getByRole('button', { name: 'Theme settings', exact: true }).click()
    for (const palette of ['Yellow', 'Slate', 'Stone', 'Amber', 'Lime', 'Graphite', 'Violet']) {
      await page.getByRole('radio', { name: palette, exact: true }).check()
      await expect.poll(preview).not.toBe(previous)
      previous = await preview()
      await expect(page.getByTestId('value-y')).toHaveText(value!)
    }
    await page.getByRole('button', { name: 'Close theme settings', exact: true }).click()
    await page.getByRole('button', { name: local ? 'Dataset Studio' : 'Dataset presets', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Dataset preset', { exact: true }).selectOption('volume')
    if (local) await dialog.getByRole('button', { name: 'Load preset', exact: true }).click()
    await dialog.getByRole('button', { name: local ? 'Save and use in network' : 'Use preset', exact: true }).click()
    const plot = page.getByLabel('Interactive feature space plot', { exact: true })
    const scale = () => plot.evaluate(element => JSON.stringify((element as HTMLDivElement & { _fullData?: { marker?: { colorscale?: unknown } }[] })._fullData?.[0]?.marker?.colorscale))
    await expect.poll(scale).toBeTruthy()
    const before = await scale()
    await page.getByRole('button', { name: 'Theme settings', exact: true }).click()
    await page.getByRole('radio', { name: 'Yellow', exact: true }).check()
    await expect.poll(scale).not.toBe(before)
  })
}

test('learning rate supports small values and wheel controls update numbers and dropdowns', async ({ page }) => {
  await page.goto('http://127.0.0.1:8767/')
  await expect(page.getByText('Node maps ready', { exact: true })).toBeVisible()
  const training = page.getByRole('region', { name: 'Training', exact: true })
  const rate = training.getByLabel('Learning rate', { exact: true })
  await rate.fill('0.001')
  await rate.press('ArrowDown')
  await expect.poll(async () => Number(await rate.inputValue())).toBeCloseTo(0.0009, 10)
  await rate.fill('0.000001')
  await rate.hover()
  const scroll = await training.evaluate(element => element.scrollTop)
  await page.mouse.wheel(0, -100)
  await expect.poll(async () => Number(await rate.inputValue())).toBeCloseTo(0.0000011, 12)
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, -100)
  await page.keyboard.up('Shift')
  await expect.poll(async () => Number(await rate.inputValue())).toBeCloseTo(0.00000111, 13)
  await page.keyboard.down('Alt')
  await page.mouse.wheel(0, -100)
  await page.keyboard.up('Alt')
  await expect.poll(async () => Number(await rate.inputValue())).toBeCloseTo(0.000001111, 14)
  expect(await training.evaluate(element => element.scrollTop)).toBe(scroll)
  const optimizer = training.getByLabel('Optimizer', { exact: true })
  await optimizer.selectOption('adam')
  await optimizer.hover()
  await page.mouse.wheel(0, 100)
  await expect(optimizer).toHaveValue('sgd')
  await page.mouse.wheel(0, -100)
  await expect(optimizer).toHaveValue('adam')
  await page.mouse.wheel(0, -100)
  await expect(optimizer).toHaveValue('adam')
  await page.getByRole('group', { name: 'Neuron N1', exact: true }).locator('.graph-tile').click()
  const weight = page.getByLabel('Weight from x1', { exact: true })
  await weight.fill('0.5')
  await weight.hover()
  await page.mouse.wheel(0, -100)
  await expect(weight).toHaveValue('0.6')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(weight).toHaveValue('0.5')
  await page.getByRole('button', { name: 'Dataset Studio', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const count = dialog.getByLabel('Point count', { exact: true })
  await count.fill('3')
  await count.hover()
  await page.mouse.wheel(0, 100)
  await expect(count).toHaveValue('3')
  await page.mouse.wheel(0, -100)
  await expect(count).toHaveValue('4')
  const preset = dialog.getByLabel('Dataset preset', { exact: true })
  await preset.selectOption('spiral')
  await preset.hover()
  await page.mouse.wheel(0, -100)
  await expect(preset).toHaveValue('circles')
  await dialog.getByRole('button', { name: 'Close Dataset Studio', exact: true }).click()
  await training.getByLabel('Device', { exact: true }).selectOption('cpu')
  const created = page.waitForResponse(response => response.url().endsWith('/api/runs') && response.request().method() === 'POST')
  await training.getByRole('button', { name: 'One batch', exact: true }).click()
  const response = await created
  expect(response.status()).toBe(201)
  expect(response.request().postDataJSON().settings.rate).toBeCloseTo(0.000001111, 14)
  await expect(page.getByTestId('training-status')).toContainText('Paused')
  await rate.hover()
  await page.mouse.wheel(0, -100)
  await expect.poll(async () => Number(await rate.inputValue())).toBeCloseTo(0.000001111, 14)
  await training.getByRole('button', { name: 'Stop training', exact: true }).click()
})

test('moving the scalar probe only evaluates its new point and preserves plotted curves', async ({ page }) => {
  await page.goto('http://127.0.0.1:8767/')
  await page.getByRole('button', { name: 'Dataset Studio', exact: true }).click()
  const studio = page.getByRole('dialog')
  await studio.getByLabel('Dataset preset', { exact: true }).selectOption('line')
  await studio.getByRole('button', { name: 'Load preset', exact: true }).click()
  await studio.getByRole('button', { name: 'Save and use in network', exact: true }).click()
  const line = page.getByRole('img', { name: 'N1 signal', exact: true }).locator('polyline').first()
  await expect(line).toHaveAttribute('points', /[\d.]+,[\d.]+ /)
  const curve = await line.getAttribute('points')
  const rows: number[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/evaluate'))
      rows.push(request.postDataJSON().features.length)
  })
  const evaluate = page.getByRole('region', { name: 'Input probe', exact: true })
  for (const value of ['0.25', '-1.5']) {
    await evaluate.getByLabel('Input x', { exact: true }).fill(value)
    await expect(evaluate.getByTestId('value-x0')).toHaveText(value)
    await expect(line).toHaveAttribute('points', curve!)
  }
  expect(rows).toEqual([1, 1])
})

test('Studio preserves a large draft across views and Inspector can probe its last row', async ({ page }) => {
  await page.goto('http://127.0.0.1:8767/')
  await page.getByRole('button', { name: 'Dataset Studio', exact: true }).click()
  const studio = page.getByRole('dialog')
  await studio.getByLabel('Point count', { exact: true }).fill('2001')
  await studio.getByLabel('Dataset preset', { exact: true }).selectOption('line')
  await studio.getByRole('button', { name: 'Load preset', exact: true }).click()
  const table = studio.getByRole('button', { name: 'Table', exact: true })
  await table.click()
  const rows = studio.getByRole('region', { name: 'Dataset rows', exact: true })
  const first = rows.locator('tbody tr').first().getByRole('cell')
  const originalValues = await first.allTextContents()
  await studio.getByRole('button', { name: 'Import & edit', exact: true }).click()
  await expect(studio.getByRole('group', { name: 'Import CSV', exact: true })).toBeVisible()
  await table.click()
  await expect(studio.getByText('1–100 of 2001 rows', { exact: true })).toBeVisible()
  await expect(first).toHaveText(originalValues)
  const next = studio.getByRole('button', { name: 'Next rows', exact: true })
  for (let i = 0; i < 20; i++) await next.click()
  const last = rows.getByRole('row').last()
  await expect(last.getByRole('rowheader')).toHaveText('2001')
  const lastInput = await last.getByRole('cell').first().innerText()
  await expect(studio.getByText(/Save and use creates a new network with 1 input and replaces the current wiring/)).toBeVisible()
  await studio.getByRole('button', { name: 'Save and use in network', exact: true }).click()
  await page.getByRole('group', { name: 'Input x1', exact: true }).click()
  const inspector = page.getByRole('complementary', { name: 'Inspector', exact: true })
  await inspector.getByRole('spinbutton', { name: 'Input row', exact: true }).fill('2001')
  await expect(inspector.getByRole('spinbutton', { name: 'Input value', exact: true })).toHaveValue(lastInput)
  const evaluate = page.getByRole('region', { name: 'Input probe', exact: true })
  await expect(evaluate.getByLabel('Input x', { exact: true })).toHaveValue(lastInput)
  const point = evaluate.getByRole('spinbutton', { name: 'Dataset point', exact: true })
  await expect(point).toHaveValue('2001')
  await point.fill('1')
  await expect(inspector.getByRole('spinbutton', { name: 'Input row', exact: true })).toHaveValue('1')
  await expect(evaluate.getByLabel('Input x', { exact: true })).toHaveValue(originalValues[0])
})

test('slow heatmap evaluations finish while later edits coalesce', async ({ page }) => {
  await page.goto('http://127.0.0.1:8767/')
  const neuron = page.getByRole('group', { name: 'Neuron N1', exact: true })
  const thumbnail = neuron.locator('img')
  await expect(thumbnail).toHaveAttribute('src', /^data:image/)
  await neuron.click()
  const original = await thumbnail.getAttribute('src')
  const biases: number[] = []
  const gates = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
  await page.route('**/api/evaluate', async route => {
    const { features, graph } = route.request().postDataJSON()
    if (features.length > 1) {
      biases.push(graph.nodes.find((node: { id: string }) => node.id === 'n0').bias)
      await gates[biases.length - 1]?.promise
    }
    await route.continue()
  })
  try {
    const bias = page.getByLabel('Bias', { exact: true })
    await bias.fill('0.5')
    await expect.poll(() => biases).toEqual([0.5])
    await bias.fill('0.75')
    await bias.fill('-1')
    await expect(thumbnail).toHaveAttribute('src', original!)
    gates[0].resolve()
    await expect.poll(() => biases).toEqual([0.5, -1])
    await expect(thumbnail).not.toHaveAttribute('src', original!)
    const intermediate = await thumbnail.getAttribute('src')
    gates[1].resolve()
    await expect(page.getByText('Node maps ready', { exact: true })).toBeVisible()
    await expect(thumbnail).not.toHaveAttribute('src', intermediate!)
  } finally {
    for (const gate of gates) gate.resolve()
    await page.unrouteAll({ behavior: 'wait' })
  }
})
