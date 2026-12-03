# Local API

Start the app and open [the interactive API docs](http://127.0.0.1:8765/docs) for JSON schemas and request examples. Send POST bodies as JSON. Requests may contain up to 32 MiB.

| Method and path | Request | Response |
| --- | --- | --- |
| GET `/api/projects` | None | Project folder path and saved file metadata. |
| GET `/api/projects/{filename}` | File name | Validated project document and file metadata with revision. |
| POST `/api/projects/save` | `filename`, `project`, optional `revision` | Saved file name, path, revision, UTC modification time, and size. |
| GET `/api/devices` | None | CUDA availability, device name, and automatic device. |
| POST `/api/evaluate` | `graph`, `features`, optional `nodes` | Predictions and selected node signals. |
| POST `/api/datasets/inspect` | Dataset | Train, validation, and test indices. It also returns normalization means and scales. |
| POST `/api/expression` | Arithmetic expression and feature rows | One synthetic target value per row. |
| POST `/api/runs` | `graph`, `dataset`, `settings`, optional `checkpoint` | The newly created run, ready for a training action. |
| GET `/api/runs/{id}` | Run ID | Run status, graph, metrics, checkpoints, and teaching trace. |
| POST `/api/runs/{id}/control` | `action` | Acceptance of the action. Poll the run for its result. |
| POST `/api/runs/{id}/parameters` | Optional `weights` by edge ID and `biases` by neuron ID | Updated paused run and checkpoint. Optimizer memory and progress stay intact. |
| GET `/api/runs/{id}/test` | Completed run ID | Loss on the test split. |
| POST `/api/landscape` | Graph, dataset, loss, two parameter IDs, and radius | Parameter grid and training loss values. |
| POST `/api/project` | `points` with four or more features | Two principal components and their explained variance. |
| POST `/api/export` | `graph` and `target` (`numpy` or `torch`) | Python source as plain text. |

Feature rows follow the order of input nodes in the graph. Placement on the canvas has no effect on that order. Each input consumes as many consecutive columns as its width. Output columns follow the order of output nodes.

The training actions are `forward`, `loss`, `backward`, `update`, `step`, `epoch`, `run`, `pause`, and `stop`. The `speed` action updates pacing. The control body accepts optional `delay_ms` from 0 to 2,000. Zero removes the delay between live batches. Pause and Stop interrupt the delay. A selected batch stays current throughout the four teaching actions. Sets of parameter gradients describe the current batch. Intermediate gradient arrays show the first sample.

Parameter edits require a paused worker with no queued action. All IDs must identify trainable parameters. Values must fit finite float32 numbers. The update is atomic. It clears stale gradients and pending calculations without changing the epoch, batch cursor, run ID, or optimizer state.

A scalar probe move sends one feature row to `POST /api/evaluate`. A sampled curve uses a separate batch. Heatmaps send the feature grid in one batch for all nodes. Evaluation runs on CPU. The device setting on a training run controls its optimizer and forward and backward passes.

The API returns HTTP 422 for invalid graphs, input values, device requests, or training actions. A missing run returns 404. Creating a run returns 409 when all run slots are occupied.

Graphs accept optional `layers` records with `id`, `name`, and `kind` (`input`, `hidden`, or `output`). Nodes reference these records through optional `layer`. Layers describe the editor layout. Connections still determine computation order, including skip connections.

A neuron’s `linear` activation is labelled **None** in the interface. Its `zero` activation returns zero and has zero derivative. Exported NumPy and PyTorch models preserve both choices.

Datasets accept optional `task` (`classification` or `regression`), `featureNames`, and `categories`. Each category has a `name` and a hexadecimal `color`. Categorical targets use integer category indices starting at zero. These fields preserve display information without changing the feature rows.

Project files live in `.runtime/projects/` at repository root by default. `NEURON_PLAYGROUND_PROJECTS` changes this process-level setting. HTTP requests cannot select another directory. File names exclude separators, control characters, hidden names, reserved Windows names, and paths outside the directory. Input names have at most 140 characters and 240 UTF-8 bytes. Names without a JSON extension gain `.neuron.json`. Files and requests have a 32 MiB limit.

A save without a revision creates a new file. An existing destination returns 409. Updating a file requires the SHA-256 revision returned by Open or Save. External modifications or a removed file return 409. Writes replace files atomically through a temporary file in the same directory. Missing files return 404. Invalid documents return 422. File permission and storage failures return 500 with a safe explanation.

Project documents retain version 1. Optional `id` and `name` fields identify the editor workspace. Documents include the graph, assigned dataset, Studio draft, named datasets, settings, training snapshots, and preferences. The server validates the version, graph, settings, JSON encoding, and file limits. The browser validates the complete editor snapshot before opening it. File opening restores saved parameters; browser recovery can reconnect to a current training worker.

## App lifecycle commands

App lifecycle control uses `uv run --no-sync python scripts/app.py COMMAND`. Commands are `start`, `stop`, `restart`, `status`, and `open`. This control interface uses local files and does not expose an HTTP shutdown route.

Start and restart accept `--port` and `--no-browser`. Every command accepts `--json`. JSON output has `state`, `url`, `pid`, and `log` fields. States are `running`, `stopped`, and `unresponsive`. A successful query returns exit code 0, including a stopped status. Invalid arguments, failed startup, or an unresponsive process return a nonzero exit code.

Each repository owns `var/app/state.json`, `var/app/command.lock`, `var/app/server.log`, and a random instance directory. The directory contains `heartbeat.json` and an optional stop marker. Commands validate repository and instance identity. Startup waits up to 30 seconds. Shutdown waits up to 15 seconds. A healthy heartbeat is less than five seconds old.

A duplicate start reuses the running process. Repeated stop succeeds. Restart preserves the previous port unless another port is supplied. Open requires a running managed instance. The foreground `scripts/start.py` runner remains available for development and browser tests.

Browser requests add `browser_requested` and `browser_log` to the command result. Browser output goes to `var/app/browser.log`, including output from browser descendants. A successful request does not prove that a page rendered. A failed browser request leaves the server running. The explicit `open` command returns a nonzero exit code when the browser request fails. Start and restart still succeed when the server is ready. Use the printed URL to open the page manually.
