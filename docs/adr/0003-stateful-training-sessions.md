# ADR 0003 — Stateful training sessions

| Field | Value |
|---|---|
| Status | Accepted and implemented |
| Baseline | v0.1.0 |
| Requirements | Train and compare |

## Context

Users need to observe learning and resume the same run after editing weights or biases while paused.

## Decision

Keep the model, optimizer, batch cursor, and progress in a local training worker. While safely paused, apply valid weight and bias edits to the existing model parameters. Publish snapshots for the workspace and plots.

## Alternatives and consequences

| Option or effect | Detail |
|---|---|
| Start a new run after every edit | Discards optimizer history and breaks continuity in the loss graph. |
| Edit topology during a run | Requires a policy for migrating parameters and optimizer state. |
| Preserve optimizer history | A resumed run starts with the edited parameters and retains its previous optimizer state. |
| Run-scoped settings | Dataset assignment, activations, and connections require stopping the run before editing. |

[Training API](../API.md) · [User guide](../../README.md)
