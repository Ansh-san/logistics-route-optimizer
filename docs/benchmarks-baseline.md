Baseline measured on 2026-12-20, AMD Ryzen 3 3250U (4 logical cores), Windows 10.0.26300, Node v24.18.0 (this is run 1 of 2).

Rows where run 2 differed from run 1 by more than 25%: Dijkstra 1,000 nodes (median 1.563 ms vs 2.050 ms, +31%); findKShortestPaths k=2, 1,000 nodes (median 16.997 ms vs 12.641 ms, -26%). All other rows were within 25%.

# Benchmark results

- Node: v24.18.0
- OS: Windows_NT 10.0.26300 (win32 x64)
- CPU: AMD Ryzen 3 3250U with Radeon Graphics          (4 logical cores)
- global.gc() called before heap readings: yes (--expose-gc)
- Fast rows (first run < 100 ms): 3 warm-up runs, then median/min/max of 25 measured runs. Slower rows: one run.

## 1. findShortestPath (Dijkstra), random connected graphs, avg degree ~4

Median of 25 runs after 3 warm-ups; seeded RNG picks the start/end pairs.

| Nodes | Edges | Median | Min | Max |
|---:|---:|---:|---:|---:|
| 100 | 200 | 0.260 ms | 0.088 ms | 1.345 ms |
| 1000 | 2000 | 1.563 ms | 0.593 ms | 3.690 ms |
| 10000 | 20000 | 40.192 ms | 12.870 ms | 69.175 ms |

\* Each Dijkstra time includes building the adjacency list, because `findShortestPath` rebuilds it on every call.

## 2. solveMultiStopRoute (permutation TSP)

Rows whose first run is under 100 ms report median/min/max of 25 runs after 3 warm-ups; slower rows are a single run (Min/Max shown as "-"). Heap delta = heapUsed after the first run minus before it, with global.gc() called before each reading (so it is the memory still retained, result held, not the peak). The loop for a dataset stops once a run exceeds 30 s.

| Dataset | Stops | Permutations | Runs | Median | Min | Max | Heap delta |
|---|---:|---:|---:|---:|---:|---:|---:|
| 6-warehouse seed dataset | 3 | 6 | 25 | 0.276 ms | 0.246 ms | 0.588 ms | -0.03 MB |
| 6-warehouse seed dataset | 4 | 24 | 25 | 0.526 ms | 0.465 ms | 0.654 ms | 0.00 MB |
| 6-warehouse seed dataset | 5 | 120 | 25 | 0.895 ms | 0.810 ms | 5.887 ms | 0.00 MB |
| 12-node complete graph | 6 | 720 | 25 | 4.298 ms | 2.992 ms | 9.402 ms | -0.01 MB |
| 12-node complete graph | 7 | 5,040 | 25 | 15.756 ms | 14.175 ms | 19.165 ms | -0.02 MB |
| 12-node complete graph | 8 | 40,320 | 1 | 132.309 ms | - | - | -0.02 MB |
| 12-node complete graph | 9 | 362,880 | 1 | 1.48 s | - | - | 0.01 MB |
| 12-node complete graph | 10 | 3,628,800 | 1 | 20.16 s | - | - | -0.79 MB |

## 3. findKShortestPaths (k=2), 1,000-node graph

Median of 25 runs after 3 warm-ups; seeded RNG picks the start/end pairs.

| Nodes | Median | Min | Max |
|---:|---:|---:|---:|
| 1000 | 16.997 ms | 9.821 ms | 28.656 ms |
