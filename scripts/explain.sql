-- Query plan on 200,000 synthetic decisions, in a scratch schema.
--   psql "$DATABASE_URL" -f scripts/explain.sql
BEGIN;
CREATE SCHEMA bench;
SET LOCAL search_path = bench;
CREATE TABLE decision (seq serial PRIMARY KEY, campaign varchar NOT NULL, version int NOT NULL,
  key varchar NOT NULL, command text NOT NULL, snapshot text NOT NULL);
INSERT INTO decision(campaign,version,key,command,snapshot)
  SELECT 'c'||(n%20000), n/20000+1, 'k'||n, repeat('x',120), repeat('y',400) FROM generate_series(0,199999) n;
ANALYZE decision;
\echo '--- Latest version without the index'
EXPLAIN (ANALYZE, BUFFERS) SELECT version FROM decision WHERE campaign='c777' ORDER BY version DESC LIMIT 1;
\echo '--- Insert 1,000 events without the index'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) INSERT INTO decision(campaign,version,key,command,snapshot)
  SELECT 'a'||n,1,'a'||n,repeat('x',120),repeat('y',400) FROM generate_series(1,1000) n;
CREATE UNIQUE INDEX by_version ON decision(campaign, version);
CREATE UNIQUE INDEX by_key ON decision(campaign, key);
ANALYZE decision;
\echo '--- Latest version with the unique (campaign, version) index'
EXPLAIN (ANALYZE, BUFFERS) SELECT version FROM decision WHERE campaign='c777' ORDER BY version DESC LIMIT 1;
\echo '--- Insert 1,000 events with both indexes'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) INSERT INTO decision(campaign,version,key,command,snapshot)
  SELECT 'b'||n,1,'b'||n,repeat('x',120),repeat('y',400) FROM generate_series(1,1000) n;
ROLLBACK;
