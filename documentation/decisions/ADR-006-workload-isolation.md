# ADR-006: Workload isolation — fixed registry, no user code

Status: Accepted

## Context
The platform runs workloads for benchmarking. Executing arbitrary user code
would make the app a command-execution surface and defeat reproducibility.

## Decision
Workloads are a fixed, schema-validated registry (matmul, copy, etc. with
typed parameters). No user-supplied code is ever executed; every workload
runs under a timeout and can be stopped from the UI.

## Consequences
Safe by construction; new workload types are added in app code, not via
upload. Validation happens at the API boundary.
