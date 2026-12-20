Baseline measured on 2026-12-20, AMD Ryzen 3 3250U (4 logical cores), Windows 10.0.26300, Node v24.18.0 (run 1 of 2; a second run differed by more than 25% on several rows, mainly single-run and sub-millisecond ones, so treat small timings as noisy).

# Benchmark results

- Node: v24.18.0
- OS: Windows_NT 10.0.26300 (win32 x64)
- CPU: AMD Ryzen 3 3250U with Radeon Graphics          (4 logical cores)
- GC forced before heap readings: no (global.gc not available)

## 1. findShortestPath (Dijkstra), random connected graphs, avg degree ~4

Median of 20 runs (after 1 warm-up run), random start/end pair per run, seeded RNG.

| Nodes | Edges | Median | Min | Max |
|---:|---:|---:|---:|---:|
| 100 | 200 | 0.319 ms | 0.101 ms | 11.217 ms |
| 1000 | 2000 | 2.855 ms | 0.843 ms | 5.888 ms |
| 10000 | 20000 | 83.210 ms | 29.290 ms | 135.188 ms |

## 2. solveMultiStopRoute (permutation TSP)

Single run per row (no repeats; heap delta = heapUsed after minus before the call, GC NOT forced, so deltas are approximate and can be negative). Loop over a dataset stops once a run exceeds 30 s.

| Dataset | Stops | Permutations | Time | Heap delta |
|---|---:|---:|---:|---:|
| 6-warehouse seed dataset | 3 | 6 | 1.838 ms | 0.09 MB |
| 6-warehouse seed dataset | 4 | 24 | 0.980 ms | 0.19 MB |
| 6-warehouse seed dataset | 5 | 120 | 1.729 ms | 0.63 MB |
| 12-node complete graph | 6 | 720 | 7.667 ms | 4.01 MB |
| 12-node complete graph | 7 | 5,040 | 44.023 ms | 25.78 MB |
| 12-node complete graph | 8 | 40,320 | 214.781 ms | -22.71 MB |
| 12-node complete graph | 9 | 362,880 | 1.88 s | 118.80 MB |
| 12-node complete graph | 10 | 3,628,800 | 33.99 s | 698.12 MB |

Stopped 12-node complete graph loop: 10-stop run took more than 30 s.

## 3. findKShortestPaths (k=2), 1,000-node graph

Median of 5 runs (after 1 warm-up run), random start/end pair per run.

| Nodes | Median | Min | Max |
|---:|---:|---:|---:|
| 1000 | 46.276 ms | 26.203 ms | 55.945 ms |
