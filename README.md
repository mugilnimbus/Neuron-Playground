# Neuron Playground

What changes when you wire two neurons together?

Create a dataset, connect neuron layers, and inspect each neuron’s response. Paint categorical labels or numeric targets in Dataset Studio. Edit connection weights, biases, and activations without training.

[Open the live browser demo](https://mugilnimbus.github.io/Neuron-Playground/)

## Run locally

Install Node.js 24 and [uv](https://docs.astral.sh/uv/getting-started/installation/). The local app targets 64-bit Linux and Windows. Clone the repository and open the clone in a terminal.

```bash
uv run --no-project python scripts/setup.py --yes
uv run --no-sync python scripts/app.py start
```

The manager opens [Neuron Playground](http://127.0.0.1:8765/). The app runs in the background after the terminal closes.

| Action | Command |
| --- | --- |
| Start | `uv run --no-sync python scripts/app.py start` |
| Stop | `uv run --no-sync python scripts/app.py stop` |
| Restart | `uv run --no-sync python scripts/app.py restart` |
| Show status, URL, and logs | `uv run --no-sync python scripts/app.py status` |
| Open the running app | `uv run --no-sync python scripts/app.py open` |

Start reuses an already running instance. Stop is safe to repeat. Restart retains a custom port. Use `start --port 8766` to choose another port. Add `--no-browser` to start without opening a browser. Add `--json` for machine-readable command output.

Commands use the environment installed by setup. `--no-sync` keeps the selected CPU or CUDA build. Logs and disposable control files stay in `var/app/`. Project files stay in `.runtime/projects/`.

Save the current project before Stop or Restart. These commands end live training runs. Saved files and browser recovery remain available.

For development, `uv run --no-sync python scripts/start.py --no-browser` runs in the foreground. Stop that foreground runner with Ctrl+C. The app manager controls only managed background instances.

### NVIDIA GPU

Install a driver compatible with CUDA 12.8. Use the CUDA setup on the same clone.

```bash
uv run --no-project python scripts/setup.py --yes --device cuda
uv run --no-sync python scripts/app.py start
```

The local evaluator runs on CPU. For training, **Auto** selects CUDA when available. The Training card also offers explicit CPU and CUDA choices.

## Browser demo

The GitHub Pages build includes 1D, 2D, and 3D dataset presets. Edit layers, weights, biases, and activations directly in the browser. The local app adds visual dataset creation, CSV import, training, and named project files.

```bash
npm ci --prefix web
npm run dev --prefix web
```

Use the address printed by Vite. To build the Pages artifact, run `npm run build:demo --prefix web`. The **Deploy demo to GitHub Pages** workflow publishes the artifact when started from the Actions tab of a repository configured for Pages.

## From dataset to saved network

The app opens on the network workspace. This walkthrough uses the synthetic Spiral dataset in the local app.

| Step | Action | What to look for |
| --- | --- | --- |
| 1. Create data | Open **Dataset Studio**. Choose **Spiral** and click **Load preset**. | Each row has two input coordinates and one category label. |
| 2. Inspect the draft | Open **Compare** and choose the two feature columns. Open **Histograms** to check category counts. | Point colors show the observed categories. |
| 3. Assign the data | Choose **Save and use in network**. | Each scalar input reads one feature from the same row. The target stays separate. |
| 4. Build the network | Select **Network presets** or add a hidden layer. Select the layer and apply a nonlinear activation such as **tanh** to its neurons. | Follow the edges from both inputs through the hidden neurons to the readout. Use **None** on the final neuron for binary classification. |
| 5. Check one prediction | Select a neuron and click a point in its heatmap. | Inspector shows the parameters. Evaluate shows the signal at that point. You can edit weights before training. |
| 6. Watch learning | Open the **Training** card from **Panels**. Choose **Random weights** under **Start weights**, then **One epoch** or **Start training**. | Compare the output regions with the labelled points. Watch training and validation loss. |
| 7. Save the result | Choose **Stop training**, or **Keep learned network** after completion. Click **Save project** and enter a file name. | **Project → Open project** lists the saved file on this computer. |

### Workspace controls

Drag between node handles to add an edge. Select an edge to change its weight or disconnect it.

**None** activation preserves the weighted sum plus bias. **Zero** activation forces the neuron output to zero. A zero connection weight removes that connection’s contribution. The connection remains editable until you disconnect it.

The app opens on the network workspace. **Panels** shows or hides Graphs, Inspector, Evaluate, and local Training. Network stays visible. Hiding all auxiliary cards gives Network the full workspace. Open Dataset Studio from the top bar.

Click a node, layer, edge, or micro graph to inspect it. Selection restores Inspector when hidden. Click a plot body to set the shared input probe. Click an output handle, then an input handle to connect neurons. Drag a neuron to move it. Drag a layer title or empty background to move all its nodes together. The layer inspector shows incoming weights, biases, and activations. **Apply to all neurons** changes the layer activation in one undoable edit.

Network and Graphs keep their slots. Drag Inspector, Evaluate, or Training onto another movable card to swap positions. Header arrow buttons provide the same action. Visible cards arrange as one full card, two side by side, two above one, a 2×2 grid, or two above three. Drag dividers to adjust row heights and adjacent card widths. Focus a divider and use arrow keys for the same control. Small screens stack cards with individual height controls. Hidden cards retain their state; hiding Training does not pause learning. Local saved projects retain visibility, order, and sizes.

**Undo** and **Redo** in the network toolbar share one history for network and dataset edits. Studio keeps this history after closing. History lasts for the current session; opening a project clears it. Brush strokes count as single edits. Category names, colors, and counts are dataset edits. Removing a category leaves its points unlabelled. Ctrl+Z undoes; Ctrl+Shift+Z or Ctrl+Y redoes. Text fields retain their normal text undo. Card layout and automatic training steps stay outside history. Network undo is available before training and for parameter edits while paused.

**Network presets**, **Reset network**, **Reset weights**, **Undo**, and **Redo** sit beside the layer and neuron controls. Presets retain the dataset and match its feature count.

**Reset weights** opens normal random, bounded uniform random, and fixed-value controls. Choose the whole network, a layer, or a neuron. Bias reset is optional. A seed makes random resets repeatable. Resets update the plots immediately and support Undo.

**Theme settings** in the top-right corner offers Dark or White and seven palettes: Violet, Graphite, Slate, Stone, Amber, Lime, and Yellow. Plot colors use coordinated muted tones. Stored category colors retain their meaning. Appearance survives refresh and is included in local project files.

Scroll over editable number fields or closed dropdowns to change values or selections. Shift + scroll gives finer decimal steps. Alt + scroll gives the finest steps. Bounds and disabled controls remain enforced. Wheel changes follow normal editing and undo rules. Routine messages close after five seconds; errors remain until dismissed.

## Create data visually

![Dataset Studio showing a synthetic quadratic dataset, its editing tools, and the five dataset views](docs/images/dataset-studio.png)

1. Open **Dataset Studio**.
2. Set the input feature count and target type.
3. Select **Scatter points** or **Draw points**.
4. For categories, select a category color and paint the points to label.
5. For numeric targets, set a paint value and select **Paint values**.
6. For one numeric feature, use **Draw curve** to draw X and Y together.
7. Use **Move points**, **Erase**, **Undo**, or **Redo** to refine the dataset.
8. Enter a dataset name.
9. Select **Save and use in network**.

For three features, switch to the 3D preview to see X1, X2, and X3 with target Y shown by color. For more features, choose two axes and set the other feature values to inspect a slice.

| Studio view | Use it to |
| --- | --- |
| Plot | Draw points, paint category labels or numeric targets, and edit a feature slice. |
| Table | Inspect every row through pagination. Check feature values, targets, category names, and sample weights. |
| Histograms | Inspect numeric distributions, missing values, or category counts. Adjust the bin count for numeric data. |
| Compare | Plot a pair of feature or target columns, such as X1 versus X2 or X1 versus Y. |
| Import & edit | Import CSV data, generate a numeric target from an expression, or edit numerical values. Switching views keeps in-progress form entries while Studio stays open. |

**Save dataset** keeps a named dataset in the project's library. **Save and use in network** also assigns it to the network. Applying a different feature count replaces the current wiring with a compatible starter network. Use **Undo** to recover the previous wiring.

To inspect another observation, select an input node and use **Input row** in Inspector. Use **Dataset point** in Evaluate for the same selection. For datasets above 2,000 rows, enter the row number directly. The shared probe moves to that row across all input nodes.

## Save and open projects

The local app saves project files in **`.runtime/projects/` at the repository root**. The Project menu shows the current file path. The folder stays on the computer running the backend and is ignored by Git.

| Control | Result |
| --- | --- |
| Save project | Updates the current file. The first save opens Save project as. Ctrl+S uses the same action. |
| Project → Save project as | Creates a named JSON copy in `.runtime/projects/`. Existing names are protected. Ctrl+Shift+S opens this dialog. |
| Project → Open project | Lists saved files in the project folder. Import JSON file opens a project from another location. |
| Project → New project | Creates a starter network with an empty dataset. Existing files remain in the folder. |
| Project → Save in browser | Updates the browser recovery copy for this address. |
| Export → Download project | Downloads a portable JSON copy through the browser download settings. |
| Export → NumPy or PyTorch | Exports model code with the current connections and parameters. |
| Export → Graph PNG or Graph SVG | Exports an image of the network canvas. |
| Reset network | Replaces the network for the current feature count. |

A project includes its name, network, layers, weights, biases, activations, dataset, saved dataset library, Studio draft, training settings, retained training snapshots, and display settings. Older version 1 project files remain readable.

New and Open offer to save current changes before replacing the workspace. Save refuses files changed elsewhere since they were opened. Use Open project to load the newer file, or Save project as to keep both versions.

Browser autosave keeps one recovery workspace. Refreshing restores its current file association when available. Browser data belongs to the browser and address; project files remain on disk. Copy the JSON files to move projects between browsers or computers. Opening a file restores its saved weights. Browser recovery can reconnect to training on the same running server.

The default folder is independent of the launch directory. Set `NEURON_PLAYGROUND_PROJECTS` before starting the server to choose another folder.

## Inspect the graph

The heatmap background shows the current node response across input coordinates. Dataset points show their targets. Category colors come from Dataset Studio.

Drag a micro graph by its handle, or use its arrow buttons, to reorder it. **Selected plot position** puts the enlarged node plot above or below the micro graphs. Local saved projects retain both choices.

Select pre-activation or output in **Graphs**. Canvas thumbnails show the first vector component for older vector projects. The enlarged view supports a component selector.

For three or more features, **Graphs** keeps the main 3D plot above a 2D slice heatmap for every node. Choose two slice axes and fixed values for the remaining features. All node heatmaps share these coordinates. Click a heatmap to evaluate that full input vector. Observed points stay in the main 3D plot; **Color by** selects targets or network outputs.

Categorical datasets default to **Class regions**. Regression datasets default to **Continuous values**. The **Heatmap view** switch remains available. Region maps split raw signals at zero. Sigmoid and softmax outputs use 0.5. The current weights determine the boundaries. Loading spiral points does not train the network. The Inspector keeps local transfer-function graphs open.

## Watch the network learn

In the local app, create a dataset in Dataset Studio and choose **Save and use in network**. Build the network and select its activations. The separate **Training** card provides **Start training**, **Pause training**, **Resume training**, **Stop training**, **One batch**, and **One epoch**.

The speed control changes the delay between batches. **Full speed** runs without this delay. Settings stay open. They include loss, optimizer, learning rate, batch size, epochs, CPU/CUDA selection, and current or seeded random starting weights. Selecting random weights or changing the seed previews the parameters immediately. Training starts from the displayed parameters. The loss graph shows training and validation loss after each epoch. The existing node plots and heatmaps update as weights change.

Learning-rate arrows adapt to the current magnitude. Type decimal or scientific notation such as `1e-6`. Shift or Alt + scroll provides finer adjustments.

While paused, edit weights and biases in Inspector or use Reset weights. Resume or step applies those edits to the same run. Optimizer memory and progress remain intact. Stop returns learned parameters to the editable network. Dataset assignment, connections, and activations stay fixed until Stop. A completed run offers **Keep learned network**.

Regression uses numeric targets. Binary classification uses labels 0 and 1 with one raw output score. Multiclass training requires one raw output score per category in a compatible graph. Set final classification activations to **None**. Hidden nonlinear activations are needed for curved boundaries. The app does not change activations automatically.

Saved projects retain learned weights and training snapshots. Reloading can reconnect to a run on the same local server. A server restart ends live runs; saved weights remain available. GitHub Pages keeps preset evaluation without training.

## Development

The [development guide](docs/DEVELOPMENT.md) covers setup, the two frontend builds, local checks, and the change and release workflow. The [architecture](docs/ARCHITECTURE.md) explains how the editor updates its plots. The [API reference](docs/API.md) describes the local requests and responses.

## Troubleshooting

| Problem | Action |
| --- | --- |
| The app does not start | Run `status` and read `var/app/server.log`. |
| The port is already in use | Stop the older foreground server with Ctrl+C, or use another port. The manager never kills an unrelated listener. |
| The browser does not open | Use `open`, or enter the URL printed by `status`. Read `var/app/browser.log` for browser diagnostics. |
| Chromium reports a zygote broken pipe | Check `status`. Browser diagnostics do not indicate a server failure. The launcher now writes browser output to `var/app/browser.log`. |
| The local build is missing | Run `npm run build:local --prefix web`, then `start`. |
| A managed process is unresponsive | Run `stop` and read the log. Commands refuse duplicate starts until the old instance is stopped. |
| CUDA is unavailable | Use CPU, or run setup with `--device cuda` after installing a compatible driver. |
| The UI looks old | Refresh after rebuilding. Restart reloads Python code; a frontend source change needs a frontend build. |

## Limits

- The graph supports up to 256 nodes and 1,024 connections. Local datasets support up to 20,000 rows.
- Each connection into a neuron has one weight. On a vector connection, that weight scales every element.
- A loss landscape varies two parameters and holds the rest at the displayed values. Its checkpoint path comes from the full run.
- Checkpoints keep the graph, optimizer state, and batch cursor. CPU and CUDA runs can differ in their last digits. Parity checks use a relative tolerance of 1e-5 and an absolute tolerance of 1e-6.
- CUDA is optional. The standard setup installs the smaller CPU build. Use the CUDA setup when the machine has compatible NVIDIA hardware.

## License and credits

The project uses the [MIT License](LICENSE).

| Component | Role |
| --- | --- |
| React and React Flow | Workspace interface and network editor |
| Plotly.js | Interactive spatial plots |
| PyTorch and NumPy | Local training and numerical operations |
| FastAPI and Uvicorn | Local API and server |
