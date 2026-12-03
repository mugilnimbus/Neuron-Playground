# Architecture

Open [the architecture model](architecture/index.html) for the system structure, journeys, and data contracts.

| Part | Responsibility |
| --- | --- |
| App manager | Owns one background process per clone. Provides start, stop, restart, status, and open. |
| Foreground runner | Serves the local interface and API on loopback. Supports Ctrl+C and managed shutdown. |
| Shared editor | Owns layers, connections, adaptive cards, selection, project metadata, and bounded edit history. |
| TypeScript evaluator | Evaluates hosted presets and their scalar, spatial, and slice plots without a backend. |
| Local service | Validates requests and evaluates networks with PyTorch. Owns named project file operations. |
| Training worker | Owns a run, optimizer memory, batch cursor, metrics, and checkpoints. |
| Project directory | Keeps portable project JSON files in `.runtime/projects/`. |
| Browser storage | Keeps recovery data, file association, and appearance for the browser origin. |

The local interface has Network, Graphs, Inspector, Evaluate, and Training cards. Dataset Studio opens as a separate modal. Hosted builds provide dataset presets; full visual editing and training need the local service.

An edge into a neuron owns one trainable weight. A neuron reduces incoming weighted values, adds a bias, and applies its activation. Output nodes pass through one incoming signal. Layers organize the editor; connections determine evaluation order. Moving a layer changes positions only.

Dataset Studio owns a draft, a saved dataset library, and the action that assigns a dataset to the network. Its views share the same draft. Import and numerical editing controls load on first use and retain their form state until Studio closes.

| Interaction | Work performed |
| --- | --- |
| Drag a node or layer | Update its visual position at most once per animation frame. Commit one network edit on drop. |
| Move the scalar probe | Evaluate the selected input row. Reuse the sampled curve and its SVG geometry. A model or domain edit invalidates the relevant curve. |
| Update heatmaps | Evaluate one shared grid. Reuse each neuron's raster in the canvas, micro plot, and detail plot for the same component. |
| Edit weights during an evaluation | Keep the completed heatmap visible. When the request finishes, evaluate the latest waiting revision. |

Training updates the same network and plots. Paused weight and bias edits preserve the optimizer and run progress. Dataset assignment, activations, and structure stay fixed during a run. Stop returns learned parameters to the editor.

Project files keep the graph, parameters, datasets, Studio draft, training settings, retained snapshots, and view preferences. File revisions prevent stale writes. Atomic replacement protects existing files during failed saves. Browser recovery remains separate from disk saving.

The app manager uses the current Python environment. The manager serializes commands with an operating-system file lock. A detached runner publishes a fresh instance heartbeat under `var/app/`. Stop writes a request for that instance. The runner closes Uvicorn before publishing a stopped state. No shutdown HTTP endpoint is exposed. An occupied port is refused. Startup failures terminate only the child created by that command.

Palette changes redraw existing numerical results. Shared plot colors cover SVG curves, canvas heatmaps, neuron thumbnails, loss graphs, and Plotly scales. Saved categorical colors remain data. Numeric and dropdown wheel changes use the existing edit handlers and validation boundaries.

## Architecture decision records

| Record | Decision |
| --- | --- |
| [ADR 0001](adr/0001-static-demo-and-local-service.md) | Share the editor across a static demo and a local PyTorch service. |
| [ADR 0002](adr/0002-local-project-files-and-browser-recovery.md) | Keep portable project files and browser recovery in separate stores. |
| [ADR 0003](adr/0003-stateful-training-sessions.md) | Preserve run progress and optimizer state when editing paused weights. |
| [ADR 0004](adr/0004-managed-local-process.md) | Manage a detached local server per checkout. |

## Test strategy

| Layer | Check |
| --- | --- |
| Graph engines | Unit tests cover operations, graph validation, and numerical behavior. |
| Local API and runtime | Backend tests cover training controls, project file conflicts, and server lifecycle. |
| Workspace journeys | Chromium tests exercise the hosted build and the local API-backed build. |
| Release candidate | Run the manual Checks workflow on Linux and Windows. Verify an installed build through its main journey. |
