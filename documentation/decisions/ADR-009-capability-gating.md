# ADR-009: Graceful capability gating when NVIDIA hardware is absent

Status: Accepted

## Context
The platform targets NVIDIA GPUs but must run on machines without one,
without drivers, or without CUDA. It must never invent numbers for missing
capabilities.

## Decision
Hardware detection probes what exists (nvidia-smi, pynvml fallbacks); every
API that needs a missing capability returns an explicit
`{"status": "unsupported", "reason": ...}` — never `null` data or fake
values. CPU-only paths remain fully functional. No RTX-3050-specific
assumptions anywhere in core code.

## Consequences
The app runs on any supported machine; dashboards show a clear
"not available" state instead of zeros or guesses.
