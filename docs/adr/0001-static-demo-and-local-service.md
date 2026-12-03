# ADR 0001 — Static demo and local service

| Field | Value |
|---|---|
| Status | Accepted and implemented |
| Baseline | v0.1.0 |
| Requirements | Explore a hosted preset, prepare a local dataset, train and compare |

## Context

The public demo must run on static hosting. Full dataset editing, training, and named project files need a local environment.

## Decision

Build both modes from the same React editor. The Pages build evaluates presets in TypeScript. The local build serves the editor and API on loopback. PyTorch evaluates local graphs on CPU and trains on CPU or compatible CUDA hardware.

## Alternatives and consequences

| Option or effect | Detail |
|---|---|
| Remote service for the demo | Adds a server deployment and a network dependency. |
| Put all compute in the browser | Requires a browser training engine and a separate approach to local file storage. |
| Shared editor | Both modes use the same graph representation and interaction model. |
| Two evaluation engines | Shared operations need compatibility checks in both builds. |

[Architecture](../ARCHITECTURE.md) · [Local API](../API.md)
