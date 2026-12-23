# Multi-stop benchmark: before vs after

Sources: [benchmarks-baseline.md](benchmarks-baseline.md) (permutation solver) and [benchmarks-after.md](benchmarks-after.md) (Held-Karp), both measured on the same machine (AMD Ryzen 3 3250U, Node v24.18.0). Times and heap values are copied exactly from those files; the ratio is computed from the two copied times only.

Notes:
- "Time" is the Median column. For rows with Runs = 1 in the source, that value is a single run, not a median.
- Heap delta is the memory still retained after one run (after `global.gc()`), not peak memory, so these figures say nothing about peak usage.
- Ratio = before time / after time, with the baseline's seconds converted to ms (1.48 s = 1480 ms, 20.16 s = 20160 ms), shown to 3 significant digits.
- Run-to-run variation exists (see the header of benchmarks-after.md); for example, the 7-stop row's median differed by more than 25% between two runs.

## Before and after, same graph (12-node complete graph)

| Stops | Before: time | Before: heap | After: time | After: heap | Ratio (before / after) |
|---:|---:|---:|---:|---:|---:|
| 6 | 4.298 ms | -0.01 MB | 1.233 ms | -0.02 MB | 3.49 |
| 7 | 15.756 ms | -0.02 MB | 1.551 ms | 0.00 MB | 10.2 |
| 8 | 132.309 ms | -0.02 MB | 2.324 ms | -0.02 MB | 56.9 |
| 9 | 1.48 s | 0.01 MB | 3.044 ms | -0.02 MB | 486 |
| 10 | 20.16 s | -0.79 MB | 3.560 ms | -0.02 MB | 5660 |

## After only, the old solver cannot run these

The baseline has no rows for these. 11 and 12 stops need more than the 12-node graph can hold (at most 11 stops), so they use a 13-node graph; 15 stops uses a 16-node graph. No baseline row exists, so no ratio is given.

| Graph | Stops | Time | Heap delta |
|---|---:|---:|---:|
| 13-node complete graph | 11 | 7.233 ms | -0.02 MB |
| 13-node complete graph | 12 | 7.765 ms | -0.02 MB |
| 16-node complete graph | 15 | 46.583 ms | -0.02 MB |
