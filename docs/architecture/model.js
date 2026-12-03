window.ARCH_MODEL = {
  name: 'Neuron Playground',
  palette: 'violet',
  note: 'The hosted app evaluates preset datasets and networks in the browser. The local app adds PyTorch training, visual Dataset Studio, project files, and managed terminal controls.',
  data: [
    { id: 'graph', name: 'Graph', fields: { version: '1', nodes: 'node[]', edges: 'edge[]', layers: 'layer[]' } },
    { id: 'layer', name: 'Layer', fields: {id: 'string', name: 'string', kind: 'enum'} },
    { id: 'node', name: 'Node', fields: { id: 'string', kind: 'enum', name: 'string', position: 'x and y', activation: 'enum', bias: 'number', size: 'int', index: 'int', value: 'number', layer: 'layer ID' } },
    { id: 'edge', name: 'Edge', fields: { id: 'string', source: 'node ID', target: 'node ID', weight: 'number' } },
    { id: 'probe', name: 'Evaluation request', fields: { graph: 'graph', features: 'number[][]', nodes: 'node ID[]' } },
    { id: 'trace', name: 'Evaluation result', fields: { predictions: 'number[][]', trace: 'node ID to signals' } },
    { id: 'dataset', name: 'Dataset', fields: { samples: 'sample[]', seed: 'int', validation: 'number', test: 'number', normalize: 'boolean', task: 'enum', categories: 'JSON[]', featureNames: 'string[]' } },
    { id: 'sample', name: 'Sample', fields: { x: 'number[]', y: 'number[]', weight: 'number' } },
    { id: 'run_request', name: 'Run request', fields: { graph: 'graph', dataset: 'dataset', settings: 'JSON', checkpoint: 'checkpoint' } },
    { id: 'checkpoint', name: 'Checkpoint', fields: { graph: 'graph', epoch: 'int', step: 'int', cursor: 'int', optimizer: 'JSON' } },
    { id: 'parameter_edit', name: 'Paused parameter edit', fields: { weights: 'edge ID to finite number', biases: 'neuron ID to finite number' } },
    { id: 'run', name: 'Run status', fields: { id: 'string', graph: 'graph', phase: 'enum', status: 'enum', device: 'cpu or cuda', checkpoints: 'checkpoint[]', metrics: 'JSON[]', details: 'JSON' } },
    { id: 'project', name: 'Project', fields: { version: '1', id: 'string', name: 'string', graph: 'graph', dataset: 'dataset', datasetDraft: 'dataset', savedDatasets: 'saved_dataset[]', activeDatasetId: 'string', settings: 'JSON', runs: 'JSON[]', prefs: 'JSON' } },
    { id: 'saved_dataset', name: 'Saved dataset', fields: { id: 'string', name: 'string', data: 'dataset' } },
    { id: 'project_file', name: 'Project file', fields: { filename: 'string', path: 'string', revision: 'SHA-256', project: 'project' } },
    { id: 'app_control', name: 'App command', fields: { action: 'start, stop, restart, status, or open', port: 'optional int' } },
    { id: 'app_state', name: 'Managed app state', fields: { instance: 'random ID', root: 'repository path', pid: 'int', port: 'int', heartbeat: 'timestamp', phase: 'starting, running, or stopped' } },
    { id: 'error', name: 'Error', fields: { detail: 'string' } }
  ],
  parts: [
    { id: 'terminal', kind: 'ui', name: 'App terminal controls', lane: 'left', does: 'Runs start, stop, restart, status, and open for one local repository. Prints the app URL, process state, and log path.', children: [{ id: 'command', kind: 'event', name: 'Control the local app', trigger: 'A terminal command manages the background app.' }, { id: 'result', kind: 'ui', name: 'Command result', does: 'Shows managed process state, URL, and log location.' }] },
    { id: 'screen', kind: 'ui', name: 'Workspace', lane: 'top', does: 'Opens the network workspace. Dataset Studio opens from the top bar. Five adaptive cards share the available space. Single-click selection restores Inspector. Global history covers dataset and network edits.', code: 'web/src/main.tsx',
      children: [
        { id: 'demo', kind: 'event', name: 'Test a preset signal', trigger: 'The learner selects a hosted 1D, 2D, or 3D preset, edits a parameter, or moves the probe.' },
        { id: 'local', kind: 'event', name: 'Test a local signal', trigger: 'The learner edits a graph or moves the input probe in the local app.' },
        { id: 'dataset', kind: 'event', name: 'Inspect a dataset through the graph', trigger: 'The learner selects saved points in the input inspector, edits a parameter, or probes a sample.' },
        { id: 'training', kind: 'group', name: 'Playground training', code: 'web/src/training.tsx', does: 'Connects the assigned dataset and editable network to local PyTorch training. Progress updates the existing network and plots.', choice: 'A separate Training card keeps settings and the loss graph expanded and provides live speed, batch steps, and epoch steps. Paused parameter edits retain the run and optimizer memory.', why: 'Learners can intervene in training and observe the effect without losing progress.', children: [
        { id: 'train', kind: 'event', name: 'Create a run', trigger: 'The learner starts training the assigned dataset and current graph.' },
        { id: 'edit', kind: 'event', name: 'Edit paused parameters', trigger: 'The learner changes a weight or neuron bias while the run is paused.' },
        { id: 'control', kind: 'event', name: 'Control training', trigger: 'The learner starts, pauses, resumes, stops, changes speed, or advances a batch or epoch.' },
        ] },
        { id: 'persistence', kind: 'group', name: 'Workspace persistence', does: 'Saves and recovers workspace and dataset data.', children: [
        { id: 'save_dataset', kind: 'event', name: 'Edit and save visual data', trigger: 'The learner creates points, paints targets, edits a regression curve, and saves or applies the Dataset Studio draft.' },
        { id: 'files', kind: 'event', name: 'Manage local project files', trigger: 'The learner creates, opens, saves, or saves a named copy of a project in the local app.' },
        { id: 'save', kind: 'event', name: 'Save a project', trigger: 'The learner saves or autosave runs.' },
        { id: 'recover', kind: 'event', name: 'Recover a project', trigger: 'The local app opens.' },
        ] },
        { id: 'outputs', kind: 'ui', name: 'Workspace results', does: 'Shows Network, Graphs, Inspector, Evaluate, and a separate local Training card. Evaluate holds the shared input probe and current node values. Studio and preset dialogs use themed native dropdowns. Three-feature plots color points by the observed target or the network output. Graphs shows every node plot. Higher-dimensional datasets use two-dimensional slices below the main 3D plot. Canvas nodes retain measured dimensions across training updates. During training, plots retain the last result while the latest values load and show an updating status. Heatmap view switches continuous values and binary threshold regions without changing the graph. NumberInput preserves unfinished edits and commits finite numbers only. Shared wheel controls adjust enabled numeric fields and closed dropdowns, with fine decimal modifiers and bounds. Learning-rate steps adapt to magnitude. Theme settings selects Dark or White and seven palettes; plots use softer coordinated tones while saved category colors remain data. Categorical heatmaps default to regions and regression heatmaps to continuous values. Routine notices expire after five seconds; errors remain visible.' }
      ] },
    { id: 'playground', kind: 'group', name: 'Neuron Playground', does: 'Evaluates editable neural networks and explains the effect of training.',
      children: [
        { id: 'launcher', kind: 'group', name: 'App manager', code: 'src/neuron_playground/lifecycle.py', does: 'Owns one detached app per repository and its disposable control files. Uses the installed environment without changing CPU or CUDA dependencies.', children: [
          { id: 'control', kind: 'group', name: 'Command handling', does: 'Serializes commands and routes the lifecycle operation.', children: [
            { id: 'read', kind: 'step', name: 'Read managed state', in: 'app_control', out: 'app_state', does: 'Acquires the command lock and validates repository identity, instance ID, process ID, and heartbeat.', failure: 'Reports corrupt state or a competing command without controlling another process.' },
            { id: 'action', kind: 'decision', name: 'Which command?', test: 'The requested lifecycle operation.', branches: { start: 'playground.launcher.control.start.running', stop: 'playground.launcher.control.stop.request', restart: 'playground.launcher.control.stop.request', otherwise: 'playground.launcher.control.report' } },
            { id: 'start', kind: 'group', name: 'Managed startup', does: 'Reuses a healthy instance or creates one detached process.', children: [
              { id: 'running', kind: 'decision', name: 'Recorded instance state', test: 'The recorded instance is healthy, unresponsive, or stopped.', branches: { running: 'playground.launcher.control.report', unresponsive: 'playground.launcher.control.failure', otherwise: 'playground.launcher.control.start.port' } },
              { id: 'port', kind: 'decision', name: 'Can the port be used?', test: 'The selected port is valid and has no listener.', branches: { yes: 'playground.launcher.control.start.launch', otherwise: 'playground.launcher.control.failure' } },
              { id: 'launch', kind: 'step', name: 'Launch and await readiness', in: 'app_state', out: 'app_state', does: 'Starts the foreground runner detached and waits up to 30 seconds for its running heartbeat. Child output appends to the process log.' },
              { id: 'ready', kind: 'decision', name: 'Did startup succeed?', test: 'The child remains alive and publishes its matching running heartbeat before the timeout.', branches: { yes: 'playground.launcher.control.report', otherwise: 'playground.launcher.control.failure' } }
            ] },
            { id: 'stop', kind: 'group', name: 'Managed shutdown', does: 'Stops only the owned managed instance.', children: [
              { id: 'request', kind: 'step', name: 'Request owned shutdown', in: 'app_state', out: 'app_state', does: 'Writes an instance-specific stop marker and waits up to 15 seconds for Uvicorn to close. Already stopped and stale dead instances need no signal. Saved projects remain unchanged.' },
              { id: 'ended', kind: 'decision', name: 'Did shutdown complete?', test: 'The owned runner published stopped state or its process no longer exists.', branches: { yes: 'playground.launcher.control.restart', otherwise: 'playground.launcher.control.failure' } }
            ] },
            { id: 'restart', kind: 'decision', name: 'Restart requested?', test: 'The original command is restart and shutdown succeeded.', branches: { yes: 'playground.launcher.control.start.running', otherwise: 'playground.launcher.control.report' } },
            { id: 'report', kind: 'step', name: 'Report state or open browser', in: 'app_state', out: 'app_state', does: 'Prints the state, URL, and log path. Open requires a running instance. Start and restart can open the browser after readiness.' },
            { id: 'failure', kind: 'step', name: 'Report lifecycle failure', in: 'app_state', out: 'error', does: 'Prints an actionable error and log path. Startup failure cleans only its newly spawned child. Shutdown timeout retains ownership state. No arbitrary PID is terminated.' }
          ] },
          { id: 'runtime', kind: 'store', name: 'Disposable app control files', keeps: 'app_state', does: 'Keeps repository state, instance heartbeat and stop marker, command lock, and process logs under ignored var/app. Saved projects stay separate in .runtime/projects.' }
        ] },
        { id: 'browser', kind: 'group', name: 'Browser app', does: 'Collects graph edits and displays computation results.',
          children: [
            { id: 'history', kind: 'step', name: 'Undo or redo an edit', code: 'web/src/workspace-history.ts', in: 'project', out: 'project', does: 'Retains bounded reversible dataset and network edits in one timeline. Brush strokes form one edit. Training steps and card layout stay outside history. Parameter undo applies only changed fields to the current graph. Running training blocks network undo; paused parameter undo preserves optimizer memory.' },
            { id: 'parameters', kind: 'step', name: 'Preview reset parameters', code: 'web/src/parameters.ts', in: 'graph', out: 'graph', does: 'Resets all neurons or a selected layer or neuron. Seeded normal random, bounded uniform random, and fixed values support constrained weights. Optional bias reset uses a fixed value. Changes immediately update plots and enter global history. Paused edits retain the current optimizer. Training starts from the displayed parameters.' },
            { id: 'layers', kind: 'step', name: 'Edit layers and neurons', code: 'web/src/layers.ts', in: 'graph', out: 'graph', does: 'Fully connects new hidden layers and neurons to adjacent layers. Preserves explicit skip connections. Each neuron defaults to identity activation. Zero activation suppresses its output. Network presets preserve the dataset feature count. Layer inspection shows incoming weights, biases, mixed activations, and one undoable Apply-to-all activation action.' },
            { id: 'studio', kind: 'step', name: 'Edit visual dataset draft', code: 'web/src/studio.tsx', in: 'dataset', out: 'dataset', does: 'Draws points, paints categorical or numeric targets, moves and erases points, draws regression curves, and edits feature slices. Plot, Table, Histograms, and Compare share the draft. Import & edit opens CSV import, expression generation, and numeric editing on demand. Numeric histograms count equal-width bins; categorical targets show category counts. Category names, colors, and counts update the draft and global history immediately. Removed category labels become unlabelled. Undo restores valid feature slices and category selection. Complete labelled data can enter the saved library or replace graph data.' },
            { id: 'docks', kind: 'step', name: 'Arrange workspace cards', code: 'web/src/docking.tsx', in: 'project', out: 'project', does: 'Pins Network and Graphs. Visible-card counts select one full card, two side by side, two above one, a two by two grid, or two above three. Inspector, Evaluate, and Training move between remaining slots. Pointer and keyboard dividers resize rows and cards. Visibility and size preferences persist. Hidden cards retain state and training continues. Graph micro plots can be reordered, and the selected plot can sit above or below them. Single-click selection restores Inspector; scalar curves, heatmaps, and feature-cloud points update the shared input probe. Layer backgrounds select the whole layer and drag its members as one undoable position edit. Transfer graphs stay open. Undo and reset controls sit in the network toolbar.' },
            { id: 'demo_eval', kind: 'group', name: 'Browser evaluator', does: 'Evaluates typed graphs in TypeScript for hosted presets.', code: 'web/src/graph.ts', children: [
              { id: 'valid', kind: 'decision', name: 'Is the browser graph valid?', test: 'The typed graph has legal connections and all required inputs.',
                branches: { yes: 'playground.browser.demo_eval.forward', otherwise: 'playground.browser.demo_eval.error' } },
              { id: 'forward', kind: 'step', name: 'Evaluate preset graph', in: 'probe', out: 'trace', does: 'Evaluates each node in dependency order.' },
              { id: 'error', kind: 'step', name: 'Describe invalid graph', in: 'graph', out: 'error', does: 'Returns the graph error to the plot area.' }
            ] },
            { id: 'signals2d', kind: 'group', name: '2D node signals', does: 'Plots each node over two selected input features. Higher-dimensional datasets use shared slices alongside the main 3D plot.', code: 'web/src/signals2d.tsx', children: [
              { id: 'sample', kind: 'step', name: 'Prepare dataset evaluation', in: 'dataset', out: 'probe', does: 'Builds a feature grid from the assigned dataset. Slice axes vary across the grid; remaining features retain explicit fixed values. Two-feature maps overlay observed samples on the evaluated grid.' },
              { id: 'display', kind: 'step', name: 'Display node maps', in: 'trace', out: 'trace', does: 'Shares a raster across each node and its plots, styles weighted edges, and lets a point set the full input probe. Shows the last completed frame while sampling the latest waiting revision. Slice clicks retain fixed feature values.' }
            ] },
            { id: 'projects', kind: 'group', name: 'Project storage', does: 'Keeps the last local-file association beside browser recovery. Saves and recovers projects, named datasets, and the separate Dataset Studio draft from IndexedDB.', code: 'web/src/storage.ts', children: [
              { id: 'write', kind: 'step', name: 'Save project snapshot', in: 'project', out: 'project', does: 'Writes the current project and its optional local-file association in one transaction.' },
              { id: 'read', kind: 'step', name: 'Read project snapshot', in: 'project', out: 'project', does: 'Reads and validates the saved snapshot.' },
              { id: 'db', kind: 'store', name: 'IndexedDB', keeps: ['project', 'project_file'], does: 'Stores the current browser recovery workspace and its last local-file association.' }
            ] }
          ] },
        { id: 'service', kind: 'group', name: 'Local Python service', does: 'Runs graph evaluation and training on the same machine.',
          children: [
            { id: 'projects', kind: 'group', name: 'Local project files', code: 'src/neuron_playground/projects.py', does: 'Lists, reads, and atomically saves named JSON project files under the repository .runtime/projects directory. File names cannot escape the directory. Save As creates a new file. Save requires the previous revision and refuses external changes. Browser recovery stays separate from disk saving. New and Open preserve current work until the learner saves or explicitly replaces it.', children: [
              { id: 'request', kind: 'step', name: 'Handle project file action', in: 'project_file', out: 'project_file', does: 'Lists project metadata, validates a selected document, or checks a save request. Enforces JSON size and filename limits. Rejects stale revisions and existing Save As destinations. Completes file replacement before reporting success.' },
              { id: 'disk', kind: 'store', name: 'Project directory', keeps: 'project_file', does: 'Keeps portable JSON files in .runtime/projects at repository root. The directory is ignored by Git.' }
            ] },
            { id: 'evaluation', kind: 'group', name: 'PyTorch graph evaluation', does: 'Validates the graph and evaluates visible operations.', code: 'src/neuron_playground/graph.py', children: [
              { id: 'valid', kind: 'decision', name: 'Is the local request valid?', test: 'The directed graph, node widths, and input batch satisfy the evaluation contract.',
                branches: { yes: 'playground.service.evaluation.forward', otherwise: 'playground.service.evaluation.refuse' } },
              { id: 'forward', kind: 'step', name: 'Evaluate visible operations', in: 'probe', out: 'trace', does: 'Runs each visible node in dependency order and returns its signals.' },
              { id: 'refuse', kind: 'step', name: 'Describe invalid request', in: 'probe', out: 'error', does: 'Returns an actionable validation error.' }
            ] },
            { id: 'training', kind: 'group', name: 'Training worker', does: 'Owns each active run and publishes snapshots.', code: 'src/neuron_playground/training.py', children: [
              { id: 'setup', kind: 'step', name: 'Prepare training data', in: 'run_request', out: 'run_request', does: 'Splits the dataset and fits normalization on the training samples.' },
              { id: 'use_cuda', kind: 'decision', name: 'Use CUDA?', test: 'CUDA is usable and the settings request Auto or CUDA.',
                branches: { yes: 'playground.service.training.cuda', otherwise: 'playground.service.training.cpu' } },
              { id: 'cuda', kind: 'step', name: 'Create CUDA run', in: 'run_request', out: 'run', does: 'Creates the model and batches on the CUDA device.' },
              { id: 'cpu', kind: 'step', name: 'Create CPU run', in: 'run_request', out: 'run', does: 'Creates the model and batches on CPU.' },
              { id: 'update', kind: 'step', name: 'Process training action', in: 'run', out: 'run', does: 'Advances the requested stages and publishes an inspection snapshot. A configurable delay between batches controls live speed. Pause and Stop interrupt this wait.' },
              { id: 'parameters', kind: 'group', name: 'Paused parameter updates', does: 'Applies explicit weight and bias edits without replacing the run or optimizer.', children: [
                { id: 'paused', kind: 'decision', name: 'Is the worker safely paused?', test: 'The worker is paused and no action is queued.', branches: { yes: 'playground.service.training.parameters.valid', otherwise: 'playground.service.training.parameters.refuse' } },
                { id: 'valid', kind: 'decision', name: 'Are the parameters valid?', test: 'Each requested ID is trainable and each value is finite.', branches: { yes: 'playground.service.training.parameters.apply', otherwise: 'playground.service.training.parameters.refuse' } },
                { id: 'apply', kind: 'step', name: 'Apply paused edits', in: 'parameter_edit', out: 'run', does: 'Copies weights and biases into the current model. Preserves optimizer state, epoch, batch cursor, and run ID. Clears stale gradients and publishes a checkpoint before Resume.' },
                { id: 'refuse', kind: 'step', name: 'Refuse unsafe edits', in: 'parameter_edit', out: 'error', does: 'Rejects edits during an active action or edits with invalid parameter IDs or values.' }
              ] }

            ] }
          ] }
      ] }
  ],
  links: [
    'terminal.command -> playground.launcher.control.read : app_control (ui)',
    'playground.launcher.control.read -> playground.launcher.runtime : app_state (store)',
    'playground.launcher.runtime -> playground.launcher.control.read : app_state (store)',
    'playground.launcher.control.read -> playground.launcher.control.action : app_state',
    'playground.launcher.control.start.launch -> playground.launcher.runtime : app_state (store)',
    'playground.launcher.control.start.launch -> playground.launcher.control.start.ready : app_state',
    'playground.launcher.control.stop.request -> playground.launcher.runtime : app_state (store)',
    'playground.launcher.control.stop.request -> playground.launcher.control.stop.ended : app_state',
    'playground.launcher.control.report -> terminal.result : app_state (ui)',
    'playground.launcher.control.failure -> terminal.result : error (ui)',
    'playground.launcher.control.read -> playground.launcher.control.failure : error (error)',

    'screen.persistence.files -> playground.service.projects.request : project_file (ui)',
    'playground.service.projects.request -> playground.service.projects.disk : project_file (store)',
    'playground.service.projects.disk -> playground.service.projects.request : project_file (store)',
    'playground.service.projects.request -> screen.outputs : project_file (ui)',
    'screen.demo -> playground.browser.demo_eval.valid : probe (ui)',
    'playground.browser.demo_eval.forward -> screen.outputs : trace (ui)',
    'playground.browser.demo_eval.error -> screen.outputs : error (ui)',
    'screen.local -> playground.service.evaluation.valid : probe (ui)',
    'playground.service.evaluation.forward -> screen.outputs : trace (ui)',
    'playground.service.evaluation.refuse -> screen.outputs : error (ui)',
    'screen.dataset -> playground.browser.signals2d.sample : dataset (ui)',
    'screen.local -> playground.browser.layers : graph (ui)',
    'screen.local -> playground.browser.history : project (ui)',
    'playground.browser.history -> screen.outputs : project (ui)',
    'screen.local -> playground.browser.parameters : graph (ui)',
    'playground.browser.parameters -> screen.outputs : graph (ui)',
    'playground.browser.layers -> screen.outputs : graph (ui)',
    'screen.persistence.save_dataset -> playground.browser.studio : dataset (ui)',
    'playground.browser.studio -> playground.browser.projects.write : project',
    'screen.persistence.save -> playground.browser.docks : project (ui)',
    'playground.browser.docks -> playground.browser.projects.write : project',
    'playground.browser.signals2d.sample -> playground.browser.demo_eval.valid : probe',
    'playground.browser.demo_eval.forward -> playground.browser.signals2d.display : trace',
    'playground.browser.signals2d.sample -> playground.service.evaluation.valid : probe',
    'playground.service.evaluation.forward -> playground.browser.signals2d.display : trace',
    'playground.browser.signals2d.display -> screen.outputs : trace (ui)',
    'screen.training.train -> playground.service.training.setup : run_request (ui)',
    'playground.service.training.setup -> playground.service.training.use_cuda : run_request',
    'playground.service.training.cpu -> screen.outputs : run (ui)',
    'playground.service.training.cuda -> screen.outputs : run (ui)',
    'screen.training.edit -> playground.service.training.parameters.paused : parameter_edit (ui)',
    'playground.service.training.parameters.apply -> screen.outputs : run (ui)',
    'playground.service.training.parameters.refuse -> screen.outputs : error (ui)',
    'screen.training.control -> playground.service.training.update : training action (ui)',
    'playground.service.training.update -> screen.outputs : run (ui)',
    'screen.persistence.save_dataset -> playground.browser.projects.write : project (ui)',
    'screen.persistence.save -> playground.browser.projects.write : project (ui)',
    'playground.browser.projects.write -> playground.browser.projects.db : project (store, async)',
    'screen.persistence.recover -> playground.browser.projects.db : read saved project (ui)',
    'playground.browser.projects.db -> playground.browser.projects.read : project (store)',
    'playground.browser.projects.read -> screen.outputs : project (ui)'
  ],
  journeys: [
    { id: 'app_lifecycle', name: 'Manage the local app', type: 'user', paths: [
      'terminal.command -> playground.launcher.control.read -> playground.launcher.control.action -> playground.launcher.control.start.running -> playground.launcher.control.start.port -> playground.launcher.control.start.launch -> playground.launcher.control.start.ready -> playground.launcher.control.report -> terminal.result',
      'playground.launcher.control.start.running -> playground.launcher.control.report',
      'playground.launcher.control.start.running -> playground.launcher.control.failure',
      'playground.launcher.control.start.port -> playground.launcher.control.failure -> terminal.result',
      'playground.launcher.control.start.ready -> playground.launcher.control.failure',
      'playground.launcher.control.read -> playground.launcher.control.failure',
      'playground.launcher.control.action -> playground.launcher.control.stop.request -> playground.launcher.control.stop.ended -> playground.launcher.control.restart -> playground.launcher.control.report',
      'playground.launcher.control.stop.ended -> playground.launcher.control.failure',
      'playground.launcher.control.restart -> playground.launcher.control.start.running',
      'playground.launcher.control.action -> playground.launcher.control.report',
      'playground.launcher.control.read -> playground.launcher.runtime -> playground.launcher.control.read',
      'playground.launcher.control.start.launch -> playground.launcher.runtime',
      'playground.launcher.control.stop.request -> playground.launcher.runtime'
    ] },
    { id: 'project_files', name: 'Save and reopen local project files', type: 'user', paths: ['screen.persistence.files -> playground.service.projects.request -> playground.service.projects.disk -> playground.service.projects.request -> screen.outputs'] },
    { id: 'undo_edit', name: 'Undo or redo dataset and network edits', type: 'user', paths: ['screen.local -> playground.browser.history -> screen.outputs'] },
    { id: 'reset_parameters', name: 'Preview and reset network parameters', type: 'user', paths: ['screen.local -> playground.browser.parameters -> screen.outputs'] },
    { id: 'layers', name: 'Build a layered network', type: 'user', paths: ['screen.local -> playground.browser.layers -> screen.outputs'] },
    { id: 'visual_data', name: 'Paint and save targets', type: 'user', paths: ['screen.persistence.save_dataset -> playground.browser.studio -> playground.browser.projects.write -> playground.browser.projects.db'] },
    { id: 'docking', name: 'Keep panel positions', type: 'user', paths: ['screen.persistence.save -> playground.browser.docks -> playground.browser.projects.write -> playground.browser.projects.db'] },
    { id: 'hosted_maps', name: 'Inspect hosted response maps', type: 'user', paths: ['screen.dataset -> playground.browser.signals2d.sample -> playground.browser.demo_eval.valid -> playground.browser.demo_eval.forward -> playground.browser.signals2d.display -> screen.outputs'] },
    { id: 'demo_probe', name: 'Evaluate a demo graph', type: 'user', paths: ['screen.demo -> playground.browser.demo_eval.valid -> playground.browser.demo_eval.forward -> screen.outputs', 'playground.browser.demo_eval.valid -> playground.browser.demo_eval.error -> screen.outputs'] },
    { id: 'local_probe', name: 'Evaluate a local graph', type: 'user', paths: ['screen.local -> playground.service.evaluation.valid -> playground.service.evaluation.forward -> screen.outputs', 'playground.service.evaluation.valid -> playground.service.evaluation.refuse -> screen.outputs'] },
    { id: 'dataset_signals', name: 'Inspect 2D points without training', type: 'user', paths: ['screen.dataset -> playground.browser.signals2d.sample -> playground.service.evaluation.valid -> playground.service.evaluation.forward -> playground.browser.signals2d.display -> screen.outputs', 'playground.service.evaluation.valid -> playground.service.evaluation.refuse -> screen.outputs'] },
    { id: 'start_run', name: 'Create a run', type: 'user', paths: ['screen.training.train -> playground.service.training.setup -> playground.service.training.use_cuda -> playground.service.training.cuda -> screen.outputs', 'playground.service.training.use_cuda -> playground.service.training.cpu -> screen.outputs'] },
    { id: 'edit_paused', name: 'Edit and resume the same run', type: 'user', paths: ['screen.training.edit -> playground.service.training.parameters.paused -> playground.service.training.parameters.valid -> playground.service.training.parameters.apply -> screen.outputs', 'playground.service.training.parameters.paused -> playground.service.training.parameters.refuse -> screen.outputs', 'playground.service.training.parameters.valid -> playground.service.training.parameters.refuse -> screen.outputs'] },
    { id: 'control_run', name: 'Inspect training progress', type: 'user', paths: ['screen.training.control -> playground.service.training.update -> screen.outputs'] },
    { id: 'save_dataset', name: 'Save data for input nodes', type: 'user', paths: ['screen.persistence.save_dataset -> playground.browser.projects.write -> playground.browser.projects.db'] },
    { id: 'save', name: 'Save a workspace', type: 'user', paths: ['screen.persistence.save -> playground.browser.projects.write -> playground.browser.projects.db'] },
    { id: 'recover', name: 'Recover a workspace', type: 'user', paths: ['screen.persistence.recover -> playground.browser.projects.db -> playground.browser.projects.read -> screen.outputs'] }
  ]
}
