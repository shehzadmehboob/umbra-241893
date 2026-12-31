// Measured workload: 100 warm reads, then 1,000 operations from 20 clients.
//   node scripts/load.cjs [label] [seed]
// 850 live reads, 50 historical reads, 100 decisions on 50 campaigns, and
// 10 deliberate conflicts reported apart from the 1,000.
const fs = require("node:fs"),
  os = require("node:os");
const { login } = require("./rehearsal.cjs");
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const label = process.argv[2] || "healthy";
let seed = Number(process.argv[3] || 301);
const pace = Number(process.env.PACE_MS || 0);
const first = seed;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const quantile = (list, p) => list[Math.ceil(list.length * p) - 1] ?? null;
const sleep = (n) => new Promise((r) => setTimeout(r, n));
async function hit(path, token, body, timeout = 10000) {
  const from = performance.now();
  const row = { at: new Date().toISOString(), path, write: !!body };
  try {
    const r = await fetch(base + "/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    await r.text();
    Object.assign(row, {
      status: r.status,
      node: r.headers.get("x-node"),
      request: r.headers.get("x-request-id"),
      source: r.headers.get("x-read-source") ?? undefined,
      replayed: r.headers.get("x-replayed") ?? undefined,
    });
  } catch (e) {
    Object.assign(row, { status: 0, error: e.cause?.code || e.name });
  }
  row.ms = performance.now() - from;
  return row;
}
async function run() {
  const director = await login("director"),
    analyst = await login("analyst");
  const mark = label + "-" + Date.now().toString(36);
  const names = Array.from({ length: 50 }, (_, i) => `load-${mark}-${i}`);
  const target = names[0];
  const command = (i, step) => ({
    key: `${mark}-${i}-${step}`,
    version: step,
    ...(step ? { action: "lock" } : { action: "plan", sites: ["Dadu", "Gul"] }),
  });
  // A campaign with nine versions, so the run needs no earlier data.
  const history = `load-${mark}-history`;
  for (let v = 0; v < 9; v++) {
    const r = await hit("api/night/" + history, director, {
      key: `${mark}-history-${v}`,
      version: v,
      action: "plan",
      sites: v % 2 ? ["Dadu", "Gul"] : ["Bannu", "Kaghan"],
    });
    if (r.status !== 201) throw Error("Could not prepare the history campaign");
  }
  for (let i = 0; i < 100; i++) await hit("api/night/" + history, analyst);
  const jobs = [];
  names.forEach((n, i) => {
    jobs.push({ n, i, step: 0 });
  });
  for (let i = 0; i < 850; i++)
    jobs.push({ path: "api/night/" + (i % 2 ? history : target) });
  for (let i = 0; i < 50; i++)
    jobs.push({ path: `api/night/${history}?at=${i % 10}` });
  for (let i = jobs.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [jobs[i], jobs[j]] = [jobs[j], jobs[i]];
  }
  const rows = [],
    recovered = [],
    unresolved = [];
  const accepted = new Set();
  async function decide(i, step) {
    const c = command(i, step);
    let r = await hit("api/night/" + names[i], director, c);
    r.key = c.key;
    rows.push(r);
    // Same key, same body: the only safe answer to an unknown outcome.
    for (let n = 0; n < 20 && (r.status === 0 || r.status >= 500); n++) {
      await sleep(150);
      r = await hit("api/night/" + names[i], director, c);
      if (r.status === 201) recovered.push({ key: c.key, ...r });
    }
    if (r.status === 201) accepted.add(c.key);
    else unresolved.push({ key: c.key, status: r.status });
  }
  const started = performance.now();
  await Promise.all(
    Array.from({ length: 20 }, async () => {
      for (let job; (job = jobs.shift());) {
        if (pace) await sleep(pace * rand() * 2);
        if (job.path) rows.push(await hit(job.path, analyst));
        else {
          await decide(job.i, 0);
          await decide(job.i, 1);
        }
      }
    }),
  );
  const seconds = (performance.now() - started) / 1000;
  const conflicts = [];
  for (let i = 0; i < 10; i++)
    conflicts.push(
      (
        await hit("api/night/" + names[i], director, {
          ...command(i, 0),
          key: `${mark}-late-${i}`,
        })
      ).status,
    );
  // Reconcile every accepted key against the journal itself.
  const journal = new Map();
  for (const n of names) {
    const r = await fetch(`${base}/api/night/${n}/events`, {
      headers: { Authorization: "Bearer " + analyst },
    });
    for (const e of await r.json())
      journal.set(e.key, (journal.get(e.key) || 0) + 1);
  }
  const good = rows.filter((r) => r.status >= 200 && r.status < 300);
  const stats = (list) => {
    const t = list.map((r) => r.ms).sort((a, b) => a - b);
    return { n: t.length, p50: quantile(t, 0.5), p95: quantile(t, 0.95) };
  };
  const tally = (list, f) =>
    list.reduce((o, r) => ((o[f(r)] = (o[f(r)] || 0) + 1), o), {});
  const report = {
    label,
    seed: first,
    at: new Date().toISOString(),
    hardware: {
      cpu: os.cpus()[0]?.model,
      cores: os.cpus().length,
      memoryGB: Math.round(os.totalmem() / 2 ** 30),
      node: process.version,
    },
    mix: { live: 850, historical: 50, decisions: 100, clients: 20, pace },
    operations: rows.length,
    seconds,
    perSecond: rows.length / seconds,
    all: stats(good),
    liveReads: stats(good.filter((r) => !r.write && !r.path.includes("?"))),
    decisions: stats(good.filter((r) => r.write)),
    unexpectedFailures: rows.length - good.length,
    failureRate: (rows.length - good.length) / rows.length,
    failures: tally(
      rows.filter((r) => !good.includes(r)),
      (r) => r.status || r.error,
    ),
    byReplica: tally(good, (r) => r.node),
    readSource: tally(
      good.filter((r) => r.source),
      (r) => r.source,
    ),
    deliberateConflicts: tally(
      conflicts.map((status) => ({ status })),
      (r) => r.status,
    ),
    reconciliation: {
      acceptedKeys: accepted.size,
      journalKeys: journal.size,
      missing: [...accepted].filter((k) => !journal.has(k)),
      duplicated: [...journal].filter(([, n]) => n > 1).map(([k]) => k),
      recoveredByResend: recovered.map((r) => ({
        key: r.key,
        alreadyCommitted: r.replayed === "true",
      })),
      unresolved,
    },
  };
  fs.mkdirSync("evidence", { recursive: true });
  fs.writeFileSync(
    `evidence/load-${label}.json`,
    JSON.stringify(report, null, 2),
  );
  fs.writeFileSync(
    `evidence/load-${label}-raw.jsonl`,
    rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
  const { missing, duplicated } = report.reconciliation;
  if (
    missing.length ||
    duplicated.length ||
    unresolved.length ||
    report.failureRate >= 0.01
  )
    process.exitCode = 1;
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
