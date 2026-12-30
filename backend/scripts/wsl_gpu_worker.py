"""WSL-side GPU matmul worker, launched by the backend via `wsl`.

Windows app-control policy blocks PyTorch's native DLLs on this machine,
so the GPU path runs inside WSL Ubuntu; outputs JSON for the backend to parse.
"""
import json
import statistics
import sys
import time

import torch

size, iterations, warmup = int(sys.argv[1]), max(int(sys.argv[2]), 5), int(sys.argv[3])

if not torch.cuda.is_available():
    print(json.dumps({"error": "no CUDA device in WSL"}))
    sys.exit(1)

gen = torch.Generator(device="cuda").manual_seed(0)
a = torch.randn((size, size), generator=gen, device="cuda")
b = torch.randn((size, size), generator=gen, device="cuda")
for _ in range(warmup):
    a @ b
    torch.cuda.synchronize()

times = []
for _ in range(iterations):
    torch.cuda.synchronize()
    start = time.perf_counter()
    a @ b
    torch.cuda.synchronize()
    times.append(time.perf_counter() - start)
times.sort()

print(json.dumps({
    "device": "gpu",
    "size": size,
    "iterations": iterations,
    "min_s": times[0],
    "median_s": times[len(times) // 2],
    "mean_s": statistics.fmean(times),
    "max_s": times[-1],
    "gpu_name": torch.cuda.get_device_name(0),
    "torch_version": torch.__version__,
}))
