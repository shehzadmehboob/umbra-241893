# AI assistance record

Claude (Anthropic) was used throughout, as the examination permits: reading the requirements, finding starter defects, writing code, interface, tests and these documents.

| Claim considered | How it was checked | Outcome |
|---|---|---|
| Ten starter rules disagree with the agreement | `scripts/baseline-repro.cjs` on the original and new builds | 0 of 10 hold before, 10 of 10 after |
| The search returns the true optimum | Separate enumeration in `tests/reference.cjs`, 40 seeded campaigns and the largest catalogue | Same stations every time |
| The posterior is correct | Pairwise-odds calculation sharing no code | Within 1e-9 |
| Retried commands are recorded once | 12 simultaneous sends to two replicas | One journal entry, identical replies |
| Phone layout fits 390 pixels | Browser test measuring overflow | Failed first at 8 px, then corrected |
| A failed release restores the previous one | Broken image pushed through `ops/release.sh` | Restored, records unchanged |
| The publication prints correctly | Printed to PDF and inspected | Failed first: menu shown and chart cut off. Corrected and tested |
