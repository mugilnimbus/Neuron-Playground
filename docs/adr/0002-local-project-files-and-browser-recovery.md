# ADR 0002 — Local project files and browser recovery

| Field | Value |
|---|---|
| Status | Accepted and implemented |
| Baseline | v0.1.0 |
| Requirements | Save work |

## Context

Users need portable, named projects and a way to resume after a browser refresh.

## Decision

Save named projects as versioned JSON under `.runtime/projects/` by default. Keep browser recovery and its file association in IndexedDB. Use a content revision to detect stale writes and replace saved files atomically.

## Alternatives and consequences

| Option or effect | Detail |
|---|---|
| Browser storage alone | Projects would depend on the browser and its origin unless exported manually. |
| Database for named projects | Adds a store to operate and an export path for moving individual projects. |
| Portable files | Users can move saved projects between checkouts or back them up separately. |
| Two recovery paths | Opening a saved file restores its recorded content. Reloading can recover a more recent browser workspace. |

[Project API](../API.md) · [Local data](../SECURITY.md)
