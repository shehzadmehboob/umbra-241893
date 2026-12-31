const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { spawnSync } = require("node:child_process");
const h = require("../harness.cjs");
const { call, key } = h;
const five = ["Bannu", "Dadu", "Gul", "Jhelum", "Kaghan"];
let db, east, west, t;
test.before(async () => {
  db = await h.database();
  h.migrate(db.url);
  const RELEASE = "it-" + key();
  [east, west] = await Promise.all([
    h.serve(db.url, "east", { RELEASE }),
    h.serve(db.url, "west", { RELEASE }),
  ]);
  t = await h.tokens(east.base);
});
test.after(async () => {
  await Promise.all([east?.stop(), west?.stop()]);
  await db?.drop();
});
const send = (s, id, who, body) =>
  call(s.base, "api/night/" + id, t[who], { key: key(), ...body });
const plan = (version, sites = five) => ({ action: "plan", version, sites });
async function locked(id) {
  await send(east, id, "director", plan(0));
  await send(west, id, "director", { action: "lock", version: 1 });
}

test("a token issued by one replica is accepted by the other", async () => {
  const r = await call(west.base, "api/sky", t.analyst);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("x-node"), "west");
});
test("refusals: 400, 401, 403 and 409 share one body", async () => {
  const id = "refusals",
    p = "api/night/" + id;
  const cases = [
    [401, await call(east.base, p)],
    [401, await call(east.base, p, "not.a.token")],
    [
      401,
      await call(east.base, "login", null, {
        name: "analyst",
        password: "wrong-password",
      }),
    ],
    [403, await send(east, id, "analyst", plan(0))],
    [403, await send(east, id, "observer", plan(0))],
    [403, await call(east.base, "api/search", t.observer)],
    [400, await send(east, id, "director", { ...plan(0), extra: 1 })],
    [400, await send(east, id, "director", { ...plan(0), station: "Gul" })],
    [400, await send(east, id, "director", plan(0, ["Gul", "Gul"]))],
    [400, await send(east, id, "director", plan(0, ["Nowhere"]))],
    [400, await send(east, id, "director", { ...plan(0), version: "0" })],
    [400, await call(east.base, p + "?at=", t.analyst)],
    [400, await call(east.base, p + "?at=1", t.analyst)],
    [400, await call(east.base, "api/night/Bad_Name", t.analyst)],
    [400, await call(east.base, "api/score?sites=a&sites=b", t.analyst)],
    [409, await send(east, id, "director", plan(3))],
    [409, await send(east, id, "director", { action: "lock", version: 0 })],
  ];
  cases.forEach(([want, r], i) => {
    assert.equal(r.status, want, `case ${i}: ${r.text}`);
    assert.equal(r.data.statusCode, want);
    assert.equal(r.data.request, r.headers.get("x-request-id"));
    assert.equal(typeof r.data.message, "string");
  });
  const after = await call(west.base, p, t.analyst);
  assert.equal(after.data.version, 0, "nothing was committed");
});
test("an expired session says so", async () => {
  const s = await h.serve(db.url, "brief", { SESSION_TTL: "1s" });
  try {
    const mine = await h.tokens(s.base);
    await h.sleep(2100);
    const r = await call(s.base, "api/sky", mine.analyst);
    assert.equal(r.status, 401);
    assert.match(r.data.message, /expired/);
  } finally {
    await s.stop();
  }
});
test("replay: the same command returns its original reply on any replica", async () => {
  const id = "replay",
    c = { key: "stable-1", ...plan(0) };
  const first = await call(east.base, "api/night/" + id, t.director, c);
  await send(east, id, "director", { action: "lock", version: 1 });
  const again = await call(west.base, "api/night/" + id, t.director, {
    ...c,
    sites: [...five].reverse(),
  });
  assert.equal(again.status, 201);
  assert.equal(again.text, first.text, "byte for byte");
  assert.equal(again.headers.get("x-replayed"), "true");
  for (const changed of [
    { ...c, sites: ["Gul"] },
    { ...c, version: 2 },
    { key: c.key, version: 2, action: "seal" },
  ]) {
    const r = await call(east.base, "api/night/" + id, t.director, changed);
    assert.equal(r.status, 409);
    assert.match(r.data.message, /Key taken/);
  }
  const live = await call(east.base, "api/night/" + id, t.analyst);
  assert.equal(live.data.version, 2);
});
test("race: 24 first decisions across replicas, exactly one wins", async () => {
  const id = "first-race";
  const all = await Promise.all(
    Array.from({ length: 24 }, (_, i) =>
      send(i % 2 ? east : west, id, "director", plan(0, [five[i % 5]])),
    ),
  );
  assert.equal(all.filter((r) => r.status === 201).length, 1);
  assert.equal(all.filter((r) => r.status === 409).length, 23);
  const ev = await call(east.base, `api/night/${id}/events`, t.analyst);
  assert.deepEqual(
    ev.data.map((e) => e.version),
    [1],
  );
});
test("race: one key sent 12 times is recorded once", async () => {
  const id = "key-race",
    c = { key: "only-once", ...plan(0) };
  const all = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      call((i % 2 ? east : west).base, "api/night/" + id, t.director, c),
    ),
  );
  assert.ok(all.every((r) => r.status === 201 && r.text === all[0].text));
  const ev = await call(east.base, `api/night/${id}/events`, t.analyst);
  assert.equal(ev.data.length, 1);
});
test("locks: a busy campaign waits with a bound, others carry on", async () => {
  const holder = await db.client();
  await holder.query("BEGIN");
  await holder.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    "held",
  ]);
  const started = performance.now();
  const waiting = send(east, "held", "director", plan(0));
  await h.sleep(200);
  const other = await send(east, "free", "director", plan(0));
  const free = performance.now() - started;
  assert.equal(other.status, 201);
  assert.ok(free < 2000, "an unrelated campaign was delayed");
  const r = await waiting;
  const waited = performance.now() - started;
  assert.equal(r.status, 503);
  assert.ok(r.headers.get("retry-after"));
  assert.ok(waited > 3500 && waited < 6000, waited + " ms");
  await holder.query("ROLLBACK");
  await holder.end();
  const v = await call(west.base, "api/night/held", t.analyst);
  assert.equal(v.data.version, 0);
});
test("cache: live, historical and cross-replica reads never mix", async () => {
  const id = "cached";
  await locked(id);
  const p = "api/night/" + id;
  const warm = await call(east.base, p, t.analyst);
  await h.sleep(50);
  const again = await call(west.base, p, t.analyst);
  assert.equal(again.headers.get("x-read-source"), "cache");
  assert.equal(again.text, warm.text);
  const old = await call(west.base, p + "?at=1", t.analyst);
  assert.equal(old.data.version, 1);
  assert.equal(old.data.phase, "Draft");
  assert.equal((await call(east.base, p, t.analyst)).data.version, 2);
  assert.equal((await call(east.base, p + "?at=0", t.analyst)).data.version, 0);
  await send(west, id, "observer", {
    action: "report",
    version: 2,
    station: "Gul",
    kind: "CLOUD",
    revision: 1,
  });
  assert.equal((await call(east.base, p, t.analyst)).data.version, 3);
});
test("cache: essential decisions continue without Redis", async () => {
  const s = await h.serve(db.url, "no-cache", {
    REDIS_URL: "redis://127.0.0.1:1",
  });
  try {
    const r = await send(s, "without-redis", "director", plan(0));
    assert.equal(r.status, 201);
    const v = await call(s.base, "api/night/without-redis", t.analyst);
    assert.equal(v.data.version, 1);
    assert.equal(v.headers.get("x-read-source"), "database");
  } finally {
    await s.stop();
  }
});
test("custody: the journal refuses edits, deletion and truncation", async () => {
  await send(east, "custody", "director", plan(0));
  const c = await db.client();
  for (const sql of [
    "UPDATE decision SET actor='observer'",
    "DELETE FROM decision",
    "TRUNCATE decision",
    "UPDATE conditions SET model='{}'",
  ])
    await assert.rejects(c.query(sql), /append-only/);
  await c.end();
});
test("custody: a later catalogue leaves an opened campaign reproducible", async () => {
  const id = "frozen";
  await locked(id);
  const before = await call(east.base, "api/night/" + id, t.analyst);
  const sky = structuredClone(require("../../data/sky.json"));
  sky.stations.forEach((s) => {
    s.clock += 500;
    s.cost = 1;
  });
  const file = path.join(os.tmpdir(), `sky-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify(sky));
  const s = await h.serve(db.url, "changed", { SKY_FILE: file });
  try {
    const after = await call(s.base, "api/night/" + id, t.analyst);
    assert.equal(after.data.plan.cost, before.data.plan.cost);
    assert.equal(after.data.conditions, before.data.conditions);
    const fresh = await call(s.base, "api/night/unopened", t.analyst);
    assert.notEqual(fresh.data.conditions, before.data.conditions);
    const w = await call(s.base, "api/sky?campaign=" + id, t.analyst);
    assert.equal(w.data.stations[0].clock, 40);
  } finally {
    await s.stop();
  }
});
test("start-up refuses a broken catalogue in plain language", async () => {
  const sky = structuredClone(require("../../data/sky.json"));
  sky.stations[1].id = "Astore";
  const file = path.join(os.tmpdir(), `bad-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify(sky));
  await assert.rejects(
    h.serve(db.url, "broken", { SKY_FILE: file }),
    /Astore: duplicate identifier/,
  );
});
test("review: a comparison never touches the sealed record", async () => {
  const id = "sealed";
  let version = 0;
  for (const a of require("../../data/meridian.json")) {
    const who = a.action === "report" ? "observer" : "director";
    const r = await send(version % 2 ? east : west, id, who, {
      ...a,
      version: version++,
    });
    assert.equal(r.status, 201, r.text);
  }
  const p = "api/night/" + id;
  const before = await call(east.base, p, t.analyst);
  const cloudy = await call(east.base, p + "/review?clouded=all", t.analyst);
  assert.equal(cloudy.data.verdict, "Inconclusive");
  assert.equal(cloudy.data.clear, 0);
  await call(east.base, p + "/review?omit=Gul", t.analyst);
  assert.equal((await call(west.base, p, t.analyst)).text, before.text);
  const late = await send(east, id, "observer", {
    action: "report",
    version: 9,
    station: "Gul",
    kind: "CLOUD",
    revision: 3,
  });
  assert.equal(late.status, 409);
});
test("export replays independently and exposes tampering", async () => {
  const pack = (await call(west.base, "api/night/sealed/export", t.analyst))
    .data;
  const file = path.join(os.tmpdir(), `pack-${process.pid}.json`);
  const run = (...args) =>
    spawnSync(process.execPath, ["scripts/replay.cjs", file, ...args], {
      encoding: "utf8",
    });
  fs.writeFileSync(file, JSON.stringify(pack));
  const good = run();
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.equal(JSON.parse(good.stdout).verdict, "H4");
  assert.equal(JSON.parse(run("4").stdout).version, 4);
  // The first five decisions need nothing that was recorded later.
  const half = (
    await call(west.base, "api/night/sealed/export?at=5", t.analyst)
  ).data;
  assert.equal(half.journal.length, 5);
  fs.writeFileSync(file, JSON.stringify(half));
  assert.equal(run().status, 0);
  pack.journal[3].command.start += 40;
  fs.writeFileSync(file, JSON.stringify(pack));
  const bad = run();
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).earliestDivergence.version, 4);
});
test("telemetry: decisions count once, labels stay bounded, no secrets", async () => {
  const count = async () => {
    const all = [];
    for (const s of [east, west]) {
      const m = (await call(s.base, "metrics")).text;
      all.push(
        ...m
          .split("\n")
          .filter((l) => /^umbra_decisions_total\{/.test(l))
          .map((l) => +l.split(" ").at(-1)),
      );
    }
    return all.reduce((a, b) => a + b, 0);
  };
  const before = await count();
  const c = { key: "count-me", ...plan(0) };
  for (const s of [east, west, east])
    await call(s.base, "api/night/counted", t.director, c);
  assert.equal(await count(), before + 1);
  const m = (await call(east.base, "metrics")).text;
  assert.ok(!m.includes("counted"), "campaign names are not labels");
  const logs = [...east.logs, ...west.logs].join("");
  assert.ok(!logs.includes(t.director));
  assert.ok(!logs.includes("director-local"));
  const db1 = await db.client();
  const { rows } = await db1.query(
    "SELECT request FROM decision WHERE campaign='counted'",
  );
  await db1.end();
  assert.ok(logs.includes(rows[0].request), "journal links to the request log");
});
test("upgrade: an inherited database keeps its campaigns", async () => {
  const old = await h.database();
  const c = await old.client();
  await c.query(fs.readFileSync("ops/schema.sql", "utf8"));
  const snap = {
    phase: "Draft",
    version: 1,
    sites: ["Dadu", "Gul"],
    reports: [],
  };
  const cmd = {
    key: "legacy",
    version: 0,
    action: "plan",
    sites: ["Dadu", "Gul"],
  };
  await c.query("INSERT INTO campaign VALUES ('inherited',$1)", [
    JSON.stringify(snap),
  ]);
  await c.query(
    `INSERT INTO decision(campaign,version,actor,key,command,snapshot,"at")
     VALUES ('inherited',1,'director','legacy',$1,$2,'2026-12-30T00:00:00Z')`,
    [JSON.stringify(cmd), JSON.stringify(snap)],
  );
  await c.end();
  assert.match(h.migrate(old.url), /Custody/);
  assert.match(h.migrate(old.url), /"migrations":\[\]/, "repeatable");
  const s = await h.serve(old.url, "upgraded");
  try {
    const v = await call(s.base, "api/night/inherited", t.analyst);
    assert.deepEqual(v.data.sites, ["Dadu", "Gul"]);
    const r = await call(s.base, "api/night/inherited", t.director, cmd);
    assert.equal(r.headers.get("x-replayed"), "true");
    const next = await send(s, "inherited", "director", {
      action: "lock",
      version: 1,
    });
    assert.equal(next.data.version, 2);
  } finally {
    await s.stop();
    await old.drop();
  }
});
test("an unavailable database is not reported as an empty campaign", async () => {
  const own = await h.database();
  h.migrate(own.url);
  const s = await h.serve(own.url, "orphan");
  await own.drop();
  const r = await call(s.base, "api/night/anything", t.analyst);
  await s.stop("SIGKILL");
  assert.equal(r.status, 503, r.text);
  assert.match(r.data.message, /unavailable/);
});
test("killing a replica loses no accepted decision", async () => {
  const s = await h.serve(db.url, "doomed");
  const r = await send(s, "survivor", "director", plan(0));
  await s.stop("SIGKILL");
  assert.equal(r.status, 201);
  const v = await call(west.base, "api/night/survivor", t.analyst);
  assert.equal(v.data.version, 1);
});
