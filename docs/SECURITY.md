# Local data

The launcher binds to the loopback address. The API accepts JSON POST requests from the local interface and checks the request origin when present. The Pages demo runs its graph evaluation in the browser.

CSV and JSON files contain data. The local app validates graph operations against fixed node types. Code export generates source from validated operation names and numbers. The app does not execute exported files.

IndexedDB stores the workspace and checkpoints on the browser origin. Downloaded project files can include the dataset. Remove local browser data to clear recovered workspaces.

Named project files stay under the configured project directory, normally `.runtime/projects/`. The directory is ignored by Git. File requests accept plain file names and refuse traversal, reserved names, and symbolic links outside the directory. Save As cannot overwrite an existing file. Save checks the previous content revision before replacing a file. JSON files use atomic replacement and a 32 MiB limit. The local server origin and content-type checks also cover project writes.

Browser recovery and its file association stay in IndexedDB. Project JSON files stay on disk when browser storage is cleared. Project files can contain complete datasets and training snapshots.

The app manager stores disposable process state under `var/app/`. Per-instance directories restrict access where the operating system supports these permissions. Shutdown uses an instance-specific file request. The manager does not expose a browser shutdown route or terminate an unrelated process by PID. Startup cleanup can terminate only the newly created child. Port conflicts are refused. Saved projects are outside the disposable control directory.

Stop and restart end in-memory training runs. Save a project before either action to retain the desired parameters and snapshots. Startup and shutdown do not delete project files or browser recovery data.
