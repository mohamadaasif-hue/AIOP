# ADR-010: No hardcoded hardware specifications

Status: Accepted

## Context
The development machine differs from the spec sheet it was bought with
(e.g. an RTX 4050 where a 3050 was documented). Any hardcoded
memory/clock/TDP table would silently lie on other machines.

## Decision
All hardware facts are read at runtime from the OS/vendor tools
(psutil, nvidia-smi). UI and analysis code consume detected values only;
a spec constant that cannot be probed is shown as unknown.

## Consequences
Portable across machines; detection bugs are visible, not hidden by
stale constants.
