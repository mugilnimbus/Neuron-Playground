import { useEffect, useId, useRef, useState } from 'react'
import { api } from './api.ts'
import { projectBinding, save, validateProject } from './storage.ts'
import type { Project, ProjectFile } from './storage.ts'

type Catalog = {
  directory: string
  projects: Omit<ProjectFile, 'revision'>[]
}
type Mode = 'new' | 'open' | 'saveAs' | 'replace'
type Props = {
  project: Project
  ready: boolean
  editable: boolean
  open: (project: Project) => void
  create: (name: string) => Project
  rename: (name: string) => void
  status: (message: string) => void
  error: (message: string) => void
}

// Compare contents independently of JSON key order or file formatting.
function signature(project: Project) {
  return JSON.stringify(project, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  )
}
function title(filename: string) {
  return filename.replace(/(?:\.neuron)?\.json$/i, '')
}

export function ProjectMenu({
  project,
  ready,
  editable,
  open,
  create,
  rename,
  status,
  error,
}: Props) {
  const [mode, setMode] = useState<Mode>()
  const [menuOpen, setMenuOpen] = useState(false)
  const [name, setName] = useState('')
  const [active, setActive] = useState<ProjectFile>()
  const [saved, setSaved] = useState('')
  const [catalog, setCatalog] = useState<Catalog>()
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [filter, setFilter] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const menu = useRef<HTMLDetailsElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const pending = useRef<(() => Promise<void>) | undefined>(undefined)
  const current = useRef(project)
  current.current = project
  const cleanAfterOpen = useRef<string | undefined>(undefined)
  const heading = useId()
  function hasUnsavedChanges() {
    return !saved || saved !== signature(current.current)
  }
  const blocked = !ready || busy || checking
  function notify(message: string) {
    status(message)
    error('')
    setProblem('')
  }
  function fail(reason: unknown) {
    const message = (reason as Error).message
    setProblem(message)
    error(message)
  }
  function show(next: Mode) {
    if (menu.current) menu.current.open = false
    setProblem('')
    setName(
      next === 'new'
        ? 'Untitled project'
        : (project.name ?? 'Untitled project'),
    )
    if (next === 'open') setFilter('')
    setMode(next)
  }
  function cancel() {
    if (!busy) {
      pending.current = undefined
      setMode(undefined)
      setProblem('')
    }
  }
  async function remember(
    file?: ProjectFile,
    document = current.current,
  ) {
    try {
      await save(
        document,
        file ? { ...file, projectId: document.id! } : null,
      )
    } catch (reason) {
      error(
        'The project file is safe, but browser recovery could not update: ' +
          (reason as Error).message,
      )
    }
  }
  useEffect(() => {
    if (!ready) return
    let live = true
    const controller = new AbortController()
    projectBinding()
      .then(async (binding) => {
        if (
          !binding ||
          !live ||
          binding.projectId !== current.current.id
        )
          return
        const loaded = await api<{
          file: ProjectFile
          project: Project
        }>(
          'projects/' + encodeURIComponent(binding.filename),
          undefined,
          controller.signal,
        )
        if (
          !live ||
          binding.projectId !== current.current.id ||
          loaded.file.path !== binding.path
        )
          return
        // Keep the previous revision so external edits cannot be overwritten silently.
        setActive(binding)
        if (loaded.file.revision === binding.revision)
          setSaved(signature(validateProject(loaded.project)))
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          error(
            'The last project file could not be reopened. Use Open project or Save project as. ' +
              reason.message,
          )
      })
      .finally(() => {
        if (live) setChecking(false)
      })
    return () => {
      live = false
      controller.abort()
    }
  }, [ready])
  useEffect(() => {
    if (
      cleanAfterOpen.current &&
      project.id === cleanAfterOpen.current
    ) {
      cleanAfterOpen.current = undefined
      setSaved(signature(project))
    }
  }, [project])
  useEffect(() => {
    if (!mode) return
    const element = dialog.current!
    if (!element.open) element.showModal()
    const field = element.querySelector<HTMLInputElement>(
      'input:not([type="file"])',
    )
    field?.focus()
    if (mode !== 'open') field?.select()
    return () => {
      element.close()
      menu.current?.querySelector<HTMLElement>('summary')?.focus()
    }
  }, [mode])
  useEffect(() => {
    if (mode !== 'open') return
    const controller = new AbortController()
    setLoading(true)
    api<Catalog>('projects', undefined, controller.signal)
      .then(setCatalog)
      .catch((reason) => {
        if (!controller.signal.aborted) fail(reason)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [mode])
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (menu.current && !menu.current.contains(event.target as Node))
        menu.current.open = false
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  async function finishPending() {
    const action = pending.current
    setBusy(true)
    try {
      await action?.()
      pending.current = undefined
      setMode(undefined)
    } catch (reason) {
      fail(reason)
    } finally {
      setBusy(false)
    }
  }
  function replace(action: () => Promise<void>) {
    pending.current = action
    if (hasUnsavedChanges()) {
      setMode('replace')
      setProblem('')
    } else {
      return finishPending()
    }
  }
  async function write(as: boolean) {
    if (blocked) return
    if (!as && !active) {
      show('saveAs')
      return
    }
    const nextName = as ? name.trim() : (project.name ?? active!.name)
    if (!nextName || nextName.length > 120) {
      setProblem('Use a project name with 1 to 120 characters.')
      return
    }
    const snapshot = { ...project, name: title(nextName) }
    setBusy(true)
    setProblem('')
    try {
      const file = await api<ProjectFile>(
        'projects/save',
        {
          filename: as ? nextName : active!.filename,
          revision: as ? null : active!.revision,
          project: snapshot,
        },
        AbortSignal.timeout(15000),
      )
      setActive(file)
      setSaved(signature(snapshot))
      rename(snapshot.name)
      notify('Project saved: ' + file.path)
      await remember(file, snapshot)
      await finishPending()
    } catch (reason) {
      fail(reason)
    } finally {
      setBusy(false)
    }
  }
  function saveProject() {
    if (menu.current) menu.current.open = false
    void write(false)
  }
  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (event.key === 'Escape' && menu.current)
        menu.current.open = false
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 's'
      ) {
        event.preventDefault()
        if (!ready || busy || document.querySelector('dialog[open]'))
          return
        if (event.shiftKey) show('saveAs')
        else saveProject()
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [ready, busy, project, active, name])
  async function apply(document: Project, file?: ProjectFile) {
    const normalized = {
      ...document,
      id: document.id ?? crypto.randomUUID(),
      name: document.name ?? file?.name ?? 'Untitled project',
    }
    cleanAfterOpen.current = file ? normalized.id : undefined
    setActive(file)
    setSaved(file ? signature(normalized) : '')
    open(normalized)
    notify(
      file
        ? 'Project opened: ' + file.path
        : 'Project opened. Save project as writes it to .runtime/projects/.',
    )
    await remember(file, normalized)
  }
  async function openFile(filename: string) {
    setBusy(true)
    setProblem('')
    try {
      const loaded = await api<{ file: ProjectFile; project: unknown }>(
        'projects/' + encodeURIComponent(filename),
        undefined,
        AbortSignal.timeout(15000),
      )
      const document = validateProject(loaded.project)
      await replace(() => apply(document, loaded.file))
    } catch (reason) {
      fail(reason)
    } finally {
      setBusy(false)
    }
  }
  function createProject() {
    const next = name.trim()
    if (!next || busy) return
    void replace(async () => {
      setActive(undefined)
      setSaved('')
      const document = create(next)
      cleanAfterOpen.current = document.id
      setSaved(signature(document))
      notify(
        'New project: ' + next + '. Open Dataset Studio to add data.',
      )
      await remember(undefined, document)
    })
  }
  const modalTitle =
    mode === 'new'
      ? 'New project'
      : mode === 'open'
        ? 'Open project'
        : mode === 'saveAs'
          ? 'Save project as'
          : 'Save current project?'
  return (
    <>
      <details
        className="menu project-menu"
        ref={menu}
        onToggle={(event) => {
          setMenuOpen(event.currentTarget.open)
          if (event.currentTarget.open)
            document
              .querySelectorAll<HTMLDetailsElement>(
                'header details[open]',
              )
              .forEach((element) => {
                if (element !== menu.current) element.open = false
              })
        }}
      >
        <summary className="button">Project</summary>
        <div className="submenu">
          <strong>{project.name ?? 'Untitled project'}</strong>
          <p className="muted">
            {active
              ? active.path
              : 'No project file yet · .runtime/projects/'}
            {menuOpen && active && hasUnsavedChanges() ? ' · Unsaved file changes' : ''}
          </p>
          <button
            disabled={blocked || !editable}
            onClick={() => show('new')}
          >
            New project
          </button>
          <button
            disabled={blocked || !editable}
            onClick={() => show('open')}
          >
            Open project
          </button>
          <button disabled={blocked} onClick={() => show('saveAs')}>
            Save project as
          </button>
          <button
            disabled={blocked}
            onClick={async () => {
              if (menu.current) menu.current.open = false
              try {
                await save(project)
                notify(
                  'Project saved in this browser: recovery copy only. Use Save project for a file in .runtime/projects/.',
                )
              } catch (reason) {
                fail(reason)
              } finally {
                setBusy(false)
              }
            }}
          >
            Save in browser
          </button>
          <p className="muted">
            Browser autosave keeps a recovery copy. Save project writes
            a file.
          </p>
        </div>
      </details>
      <button
        className="primary"
        disabled={blocked}
        title={
          active
            ? active.path
            : 'Save a project file in .runtime/projects/'
        }
        onClick={saveProject}
      >
        Save project
      </button>
      {mode && (
        <dialog
          ref={dialog}
          className="project-modal"
          aria-labelledby={heading}
          onCancel={(event) => {
            event.preventDefault()
            cancel()
          }}
        >
          <header className="section-heading">
            <h2 id={heading}>{modalTitle}</h2>
            <button
              disabled={busy}
              onClick={cancel}
              aria-label="Close project dialog"
            >
              Close
            </button>
          </header>
          {mode === 'open' ? (
            <>
              <p>
                Open a saved project from{' '}
                <code>
                  {catalog?.directory ?? '.runtime/projects/'}
                </code>
                .
              </p>
              <label>
                Find a project
                <input
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                />
              </label>
              {loading ? (
                <p role="status">Reading project files…</p>
              ) : (
                <ul className="project-list">
                  {catalog?.projects
                    .filter((file) =>
                      file.filename
                        .toLowerCase()
                        .includes(filter.toLowerCase()),
                    )
                    .map((file) => (
                      <li key={file.filename}>
                        <button
                          disabled={busy}
                          onClick={() => void openFile(file.filename)}
                        >
                          <strong>{file.name}</strong>
                          <small>
                            {file.filename} ·{' '}
                            {new Date(file.modified).toLocaleString()}
                          </small>
                        </button>
                      </li>
                    ))}
                  {catalog &&
                    catalog.projects.length > 0 &&
                    !catalog.projects.some((file) =>
                      file.filename
                        .toLowerCase()
                        .includes(filter.toLowerCase()),
                    ) && <li>No projects match that name.</li>}
                  {catalog?.projects.length === 0 && (
                    <li>
                      No project files yet. Use Save project as to
                      create one.
                    </li>
                  )}
                </ul>
              )}
              <button
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                Import JSON file
              </button>
              <input
                ref={input}
                hidden
                type="file"
                accept=".json,application/json"
                onChange={async (event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) return
                  setBusy(true)
                  setProblem('')
                  try {
                    if (file.size > 32 * 1024 * 1024)
                      throw new Error('Project file exceeds 32 MiB.')
                    const document = validateProject(
                      JSON.parse(await file.text()),
                    )
                    await replace(() =>
                      apply({
                        ...document,
                        name: document.name ?? title(file.name),
                      }),
                    )
                  } catch (reason) {
                    fail(reason)
                  } finally {
                    setBusy(false)
                  }
                }}
              />
            </>
          ) : mode === 'replace' ? (
            <>
              <p>
                The current workspace has no saved file copy of its
                latest changes. Save it before replacing the workspace.
              </p>
              <footer>
                <button disabled={busy} onClick={cancel}>
                  Cancel
                </button>
                <button disabled={busy} onClick={finishPending}>
                  Continue without saving
                </button>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={saveProject}
                >
                  Save current project
                </button>
              </footer>
            </>
          ) : (
            <>
              <p>
                {mode === 'new'
                  ? 'Create a starter network with no dataset. Existing project files stay in the folder.'
                  : 'Save a named JSON project file in .runtime/projects/ at the repository root. Choose a new name; Save project updates an open file.'}
              </p>
              {mode === 'saveAs' && (
                <p className="muted">
                  Includes network parameters, datasets, Studio draft,
                  training snapshots, and layout.
                </p>
              )}
              <label>
                Project name
                <input
                  autoFocus
                  value={name}
                  maxLength={120}
                  onChange={(event) => {
                    setName(event.target.value)
                    setProblem('')
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      event.currentTarget.blur()
                      if (mode === 'saveAs') void write(true)
                      else createProject()
                    }
                  }}
                />
              </label>
              <footer>
                <button disabled={busy} onClick={cancel}>
                  Cancel
                </button>
                <button
                  className="primary"
                  disabled={busy || !name.trim()}
                  onClick={() => {
                    if (mode === 'saveAs') void write(true)
                    else createProject()
                  }}
                >
                  {busy
                    ? 'Saving…'
                    : mode === 'saveAs'
                      ? 'Save project as'
                      : 'Create project'}
                </button>
              </footer>
            </>
          )}
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
        </dialog>
      )}
    </>
  )
}
