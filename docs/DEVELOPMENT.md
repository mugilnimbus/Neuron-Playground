# Development

Run commands from the repository root. The local app serves a compiled frontend and a Python backend. The Pages demo runs in the browser.

## Set up a clean checkout

1. Install Git, Node.js 24 with npm, and uv.
2. Open the cloned repository in a terminal.
3. Run **one** setup command from the table.
4. Start the app with `uv run --no-sync python scripts/app.py start`.

| Local build | Setup command | Requirements |
| --- | --- | --- |
| CPU | `uv run --no-project python scripts/setup.py --yes --device cpu` | 64-bit x86 Linux or Windows |
| NVIDIA CUDA | `uv run --no-project python scripts/setup.py --yes --device cuda` | Same platforms, compatible NVIDIA GPU and driver for the CUDA 12.8 build |

uv selects Python 3.12 from `.python-version`. Setup installs the locked Python and web dependencies, builds the local frontend, and prints PyTorch's CUDA availability.

## Run during development

| Change | Command | Open or verify |
| --- | --- | --- |
| Edit demo interface code | `npm run dev --prefix web` | Open the Vite URL for automatic browser updates. |
| Edit local interface code | `npm run build:local --prefix web` | Refresh the running local app. |
| Edit Python backend code | `uv run --no-sync python scripts/app.py restart` | Open the URL printed by the manager. Restart ends active training runs. |
| Inspect backend requests | `uv run --no-sync python scripts/start.py --no-browser --port 8766` | Open [interactive API documentation](http://127.0.0.1:8766/docs). Stop this foreground server with Ctrl+C. |
| Build the static demo | `npm run build:demo --prefix web` | The output is `web/dist/demo/`. |
| Serve the compiled demo | `uv run --no-sync python scripts/preview_demo.py` | Open the [demo preview](http://127.0.0.1:4173/neuron-playground/). Stop it before running browser tests. |

### Open an app running on an SSH host

1. On the host, run `uv run --no-sync python scripts/app.py start --no-browser`.
2. On your computer, run `ssh -N -L 8765:127.0.0.1:8765 user@host` with your SSH login.
3. Keep the SSH session open and visit [Neuron Playground](http://127.0.0.1:8765/).

If local port 8765 is busy, change the first port in the tunnel command and use that port in your browser. The backend still binds to loopback on the host.

## Run checks

| Scope | Command |
| --- | --- |
| Web types | `npm run check --prefix web` |
| Browser graph engine unit tests | `npm test --prefix web` |
| Architecture model | `node docs/architecture/check.mjs` |
| Python tests with installed dependencies | `uv run --no-sync pytest -q` |
| Complete CPU checks | `uv run --no-sync python scripts/check.py --device cpu` |
| Complete CUDA checks | `uv run --no-sync python scripts/check.py --device cuda` |

The complete checks run Ruff, Pyright for both target platforms, pytest, TypeScript, graph tests, both frontend builds, and the architecture model checks.

### Browser tests

1. Install Chromium with `npm --prefix web exec -- playwright install chromium`.
2. Keep ports 4173 and 8767 free for the demo and local test server.
3. On a CPU checkout, run `uv run --no-sync python scripts/check.py --device cpu --browser`.

Playwright starts a CPU backend. On a CUDA checkout, use a separate CPU environment to preserve the installed CUDA build.

**Bash**

```bash
UV_PROJECT_ENVIRONMENT="$PWD/var/check-cpu" uv run --locked --extra cpu python scripts/check.py --device cpu --browser
```

**PowerShell** — run this in a separate terminal session.

```powershell
$env:UV_PROJECT_ENVIRONMENT = Join-Path (Get-Location) 'var/check-cpu'
uv run --locked --extra cpu python scripts/check.py --device cpu --browser
```

An absolute environment path lets the Python commands and Playwright child processes use the same environment from different working directories.

## Review dependency updates

Review dependency updates manually in a dedicated change. Keep the resolved versions in `uv.lock` and `web/package-lock.json`.

| Task | Command |
| --- | --- |
| Check Python packages for known vulnerabilities | `uv audit --locked` |
| Check web packages for known vulnerabilities | `npm audit --prefix web` |
| Verify refreshed dependencies | Run **Checks** with **both** after local checks pass. |
| Verify GitHub Pages after a build or deployment action update | Run **Deploy demo to GitHub Pages** and open the demo. |

## Local files

| Path | Contents |
| --- | --- |
| `.runtime/projects/` | Named project files. Back these up before moving a checkout. |
| `var/app/` | Managed server state, server log, and browser launch log. |
| `var/browser-projects/`, `var/playwright/` | Browser test projects and Playwright output. |
| `var/pages/` | Static demo preview under its repository subpath. |
| `web/dist/local/`, `web/dist/demo/` | Rebuildable frontend output. |

## Continue work from GitHub

Open the public repository checkout in your editor. Use GitHub Issues to track defects and planned work.

| Where | What belongs there |
| --- | --- |
| GitHub Issues | Scope, acceptance criteria, reproducible defects, and decisions that contributors need. |
| Repository docs | Setup, user workflows, architecture, and interface contracts. |
| Local `private/` | Working notes, handoff, and unreleased test evidence. |
| Local `var/` | Logs, test artifacts, and build scratch files. |
| Local `.runtime/projects/` | Saved playground projects. Back up these files separately. |

1. Select the issue and review the affected docs.
2. Build the change and run the relevant local checks.
3. Review the staged diff and make a Conventional Commit, such as `fix: preserve the selected dataset row`.
4. Push after owner approval. For cross-platform verification, run **Checks** with **both**.
5. Update the issue with the result and any remaining limits.

## Change and release checks

For a new capability, the software development life cycle uses these gates.

| Phase | Gate |
| --- | --- |
| Planning | Owner decides whether the scope and project risk justify proceeding. |
| Requirements analysis | Owner approves testable acceptance criteria. |
| System design | Owner approves the architecture and interface contracts. |
| Implementation | Each completed change meets its acceptance criteria and passes review. |
| Testing and quality assurance | Integrated checks pass and the owner approves release. |
| Release and deployment | Verify the published version with a short functional check. |

For changes to the existing system, use the appropriate track.

1. Record the request, its affected workflows, and its acceptance criteria in an issue.
2. Choose a change track before implementation.

| Track | Work and approval |
| --- | --- |
| Small fix | Implement the change, run focused regression tests, and submit the result for owner review. |
| Feature within the current architecture | Agree on acceptance criteria, document the design, implement it, and test the integrated feature. |
| Architecture, storage, security, or breaking interface change | Review requirements, record the design decision, and obtain owner approval before implementation. |

3. Verify automated checks, actual application runs, and visual inspection separately. Record any untested platform or workflow.
4. Commit at an approved milestone. Obtain owner approval before pushing or publishing.

| Manual GitHub Actions workflow | Purpose |
| --- | --- |
| **Checks** | Select Linux, Windows, or both. Each job runs CPU setup and the browser suite. |
| **Deploy demo to GitHub Pages** | Set the repository's Pages source to GitHub Actions. Run the workflow to publish `web/dist/demo/`. |

Review the component model, architecture decision records, and API contracts before changing their behavior. [Architecture](ARCHITECTURE.md) · [Local API](API.md) · [Product requirements](REQUIREMENTS.md)
