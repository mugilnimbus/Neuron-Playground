# ADR 0004 — Managed local process

| Field | Value |
|---|---|
| Status | Implemented baseline |
| Baseline | v0.1.0 |
| Requirements | Run locally |

## Context

The local app needs terminal controls and should keep running after the starting terminal closes.

## Decision

Use a CLI to manage one detached server per checkout. Serialize lifecycle actions with an operating-system file lock. Track the instance through a heartbeat and request shutdown through an instance-specific control file.

## Alternatives and consequences

| Option or effect | Detail |
|---|---|
| Foreground runner alone | Ties the server lifetime to the terminal. Keep it available for development. |
| System service | Requires platform-specific installation and service management. |
| Per-checkout manager | Works with the selected local Python environment and reports port conflicts. |
| Local control state | Startup and shutdown depend on the state under `var/app/`. Saved project files use their own directory. |

[Architecture](../ARCHITECTURE.md) · [Lifecycle commands](../API.md#app-lifecycle-commands)
