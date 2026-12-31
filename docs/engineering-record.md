# Engineering record

## How the code is arranged

- `src/domain`: pure rules (geometry, forecast, planning, inference, campaign). No I/O.
- `src/persistence`: entities, migrations and the ledger transaction.
- `src/http`: validation, session guard, controllers and one error shape.
- `src/platform`: cache, metrics and instance identity.
- `src/sky.ts`, `src/night.ts`: the starter's entry points, kept with the same signatures.
- `web/`: Redux holds planning choices shared by the map, table and comparison. Context holds the session and open campaign. `useRemote` owns each remote read. Form fields stay in component state.

The unchanged starter is the Git tag `starter-baseline`.

## Decisions

**1. Exhaustive search.** The largest assessed catalogue has 31,179 possible networks (18 stations, up to 6). Scoring all of them is exact and needs no pruning proof. The reference campaign takes about 7 ms. Reconsider if catalogues grow beyond about 25 stations.

**2. Cache immutable versions, never "the latest".** The key is `umbra:{release}:view:{campaign}:v{n}` with a 300 second expiry. The current version always comes from PostgreSQL's index, so a live read cannot be stale and nothing needs invalidating. The cost is one short index query per read. If Redis is missing or slower than 100 ms, the read uses PostgreSQL. Reconsider if that index query dominates load.

**3. Advisory lock, then row lock.** The first command of a campaign has no row to lock, so each command takes `pg_advisory_xact_lock` on the campaign name first, then its row. Waiting stops after four seconds. Other names do not wait, apart from a rare 64-bit hash collision. Reconsider if waits appear in the logs.

**4. Conditions freeze at the first decision.** The catalogue and model are stored with the campaign at version 1, before locking. A plan is then always scored on the data it was saved with. A new catalogue applies to new campaigns only.

**5. Scientific assumption: one visibility threshold per zone.** Two sites in a zone never add chances together; the clearer one counts. This is a rule of the simulation. Real nearby sites are correlated but not perfectly, so night-by-night records showing one site clear while its neighbour is clouded would be a reason to change it.

**6. Polling every three seconds.** It survives replica changes and proxies with no connection state, and meets the ten second limit. Server-sent events would cut idle requests but need shared fan-out between replicas.

## What survives

| Kept | Rebuilt |
|---|---|
| Opening data (`conditions`) and accepted commands (`decision`) | Scores, posterior, verdict, publication, cache |
| Stored replies, needed only to answer a repeated command | `campaign.state`, equal to the last snapshot |

In the browser, unsent drafts and unconfirmed commands stay in local storage by campaign and operator. The token stays for the tab. Everything else is fetched again. Signing out clears that operator's drafts.

## Self-review: known limits

- One shared account per role, as in the starter. Real operators would need their own identities.
- The local SQL.js profile is for one process only.
- `npm audit` reports 3 moderate issues in dependencies inherited from the starter. The pipeline blocks on high.
- Replicas share one image tag. Only `migrate` builds it, so builds cannot collide.
- Grafana was not started; its queries were checked against live Prometheus (`evidence/dashboard-queries.txt`).
- Not yet done: a usability session with a real person, an Agile board, a reviewed pull request, and a live GitHub Actions run.
