# Operations guide

## Start clean

    node scripts/setup.cjs
    docker compose up -d --build --wait
    export BASE_URL=http://127.0.0.1:8080
    node --env-file=.env scripts/rehearsal.cjs
    node --env-file=.env scripts/field.cjs data/meridian.json meridian
    node scripts/replay.cjs exports/meridian.json

`migrate` runs once before either replica starts. Passwords are in `.env`.

## Use a different catalogue

Replace `data/sky.json` and restart, or set `SKY_FILE`. A broken catalogue stops start-up and names each problem. In Docker, rebuild with `docker compose up -d --build --wait`. Open a new campaign name; older campaigns keep their own data.

## Follow one decision

1. The response header `X-Request-Id` appears in the browser's network panel.
2. Find it: `docker compose logs east west | grep REQUEST_ID`. The line has replica, actor, campaign, key, version and outcome.
3. `SELECT version, actor, key FROM decision WHERE request='REQUEST_ID';`

## Alerts

| Alert | Fires when | First response | Recovered when |
|---|---|---|---|
| RedundancyLost | fewer than 2 replicas up for 15 s | `docker compose up -d --no-build --no-deps east west` | both up and serving |
| ExperienceDegraded | p95 over 500 ms, or over 1% 5xx, for 30 s | check database, lock waits, then cache | clear for one minute |

## Backup and restore

    docker compose exec -T db pg_dump -U sky -Fc sky > umbra.dump
    docker compose exec -T db createdb -U sky restored
    docker compose exec -T db pg_restore -U sky -d restored < umbra.dump

## Release and roll back

`ops/release.sh` takes an image pinned by digest, saves a database dump, starts the release, checks its identifier and runs a full campaign. If any step fails it restores the previous image.

    IMAGE=registry/umbra@sha256:... RELEASE=commit RELEASE_DIR=/private/path bash ops/release.sh

On 31 December 2026 a deliberately broken image was rejected and the previous one restored. Meridian's nine decisions had the same checksum before and after. See `evidence/release-rollback.txt`.

The Compose service runs with the official images in the GitHub pipeline. It was also exercised locally on substitute base images. `evidence/compose-exercise.txt` covers a stopped cache, a stopped and replaced replica, the alert, and load.

## Incident report: lost replica, 31 December 2026

This run used processes started directly on one machine (2 cores, PostgreSQL 16, Redis, NGINX, two Node processes), not in Docker.

- **08:29:51 UTC:** replica `west` was killed (SIGKILL) during 1,000 operations from 20 clients.
- **08:30:12:** RedundancyLost fired, 21 seconds later.
- **08:30:22:** `west` was restarted. By 08:30:40 no alert was active.
- **Effect:** 0 failed operations. `east` served 906 and `west` 94. All 100 accepted keys are in the journal exactly once.
- **Why:** NGINX moved requests to the other replica, and no session lives in a process.

| Run | Operations | p50 | p95 | Live-read p95 | Failures |
|---|---:|---:|---:|---:|---:|
| Healthy, full speed | 1,000 at 620/s | 28.4 ms | 63.7 ms | 59.5 ms | 0 |
| Healthy, paced | 1,000 at 22/s | 4.3 ms | 8.7 ms | 6.7 ms | 0 |
| Interrupted, paced | 1,000 at 22/s | 4.1 ms | 9.0 ms | 6.8 ms | 0 |

Both paced runs use seed 301. Ten deliberate conflicts per run returned 409 and are counted apart. Raw rows are in `evidence/`.
