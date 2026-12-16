# Google Sheets export benchmark

The primary metric is median time from calling the session export writer to receiving a spreadsheet link. The target for this pass was a repeatable 20% median improvement for seven tabs, with correct cell values, holiday headers, formatting, and tab links. The search covered three batching variants and used synthetic data with zero live API calls.

## Results

Windows, Node 24.20.0, TypeScript 5.9.3, 45 ms simulated latency per API call, seven runs per revision and fixture. Baseline is commit `5f808ce`. The final comparison alternated baseline and candidate runs.

| Fixture | Baseline p50 / p95 | Final p50 / p95 | Baseline → final API calls |
| --- | ---: | ---: | ---: |
| Create seven tabs, 50 students, 31 days | 1,174 / 1,272 ms | 180 / 211 ms | 22 → 3 |
| Refresh seven tabs, 50 students, 31 days | 1,178 / 1,257 ms | 232 / 239 ms | 22 → 4 |
| Create one tab, 50 students, 1 day | 202 / 216 ms | 149 / 154 ms | 4 → 3 |
| Refresh and expand seven tabs, 71 students, 43 days | 1,529 / 1,612 ms | 313 / 336 ms | 29 → 5 |

All 56 comparison runs passed. The mock verified every output row, the holiday heading, and the formatting requests for dropdowns, coloring, filters, freezing, and the header merge.

- Preparation batching alone cut new seven-tab exports from 22 calls to 16. Existing tabs at the correct size still took 22 calls, so this variant was superseded.
- Batching clears, value writes, and formatting brought new and existing seven-tab exports to 4 calls each. Single-tab exports still took 4 calls.
- Omitting the metadata read for new tabs lowered new exports to 3 calls. Existing tabs still use metadata for resizing and formatting.

Two additional runs per revision checked a large export with 141 students over 247 days across seven tabs and a holiday-only tab with no students. All eight runs passed. The large export split values into two writes and used four calls total, down from 22. The benchmark simulates request latency. It excludes live Google processing, Supabase queries, and browser navigation.

## Reproduce

```powershell
$baselineSheets = Join-Path $env:TEMP 'attendly-sheets-5f808ce.ts'
git show 5f808ce:src/lib/google/sheets.ts | Set-Content -LiteralPath $baselineSheets -Encoding UTF8
node tests/benchmark-sheets-export.mjs $baselineSheets src/lib/google/sheets.ts
$env:SHEETS_BENCHMARK_ACCEPTANCE = '1'
$env:SHEETS_BENCHMARK_RUNS = '2'
node tests/benchmark-sheets-export.mjs $baselineSheets src/lib/google/sheets.ts
```

The change is confined to the session sheet writer in `src/lib/google/sheets.ts`. Reverting that writer to the baseline restores the original per-tab calls.
