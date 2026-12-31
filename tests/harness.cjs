/**
 * Starts real API processes against a fresh PostgreSQL database and Redis.
 * TEST_DATABASE_URL must point at a server where databases may be created.
 */
const { spawn, spawnSync } = require("node:child_process");
const { Client } = require("pg");
const admin =
  process.env.TEST_DATABASE_URL || "postgres://sky:sky@127.0.0.1:5432/postgres";
const redis = process.env.TEST_REDIS_URL || "redis://127.0.0.1:6379";
const sleep = (n) => new Promise((r) => setTimeout(r, n));
let port = 4100 + (process.pid % 700);
async function database(name = "umbra_test_" + process.pid + "_" + port) {
  const c = new Client(admin);
  await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await c.query(`CREATE DATABASE ${name}`);
  await c.end();
  const url = new URL(admin);
  url.pathname = "/" + name;
  return {
    url: url.href,
    async drop() {
      const d = new Client(admin);
      await d.connect();
      await d.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await d.end();
    },
    async client() {
      const d = new Client(url.href);
      await d.connect();
      return d;
    },
  };
}
const environment = (url, more = {}) => ({
  ...process.env,
  DATABASE_URL: url,
  REDIS_URL: redis,
  JWT_SECRET: "test-only-signing-key-0123456789abcdef",
  DIRECTOR_PASSWORD: "director-local",
  OBSERVER_PASSWORD: "observer-local",
  ANALYST_PASSWORD: "analyst-local",
  RELEASE: "test-" + process.pid + "-" + Date.now(),
  ...more,
});
function migrate(url, ...args) {
  const r = spawnSync(process.execPath, ["dist/migrate.js", ...args], {
    env: environment(url),
    encoding: "utf8",
  });
  if (r.status) throw Error(r.stderr);
  return r.stdout;
}
async function serve(url, instance, more) {
  const mine = port++;
  const base = "http://127.0.0.1:" + mine;
  const logs = [];
  const child = spawn(process.execPath, ["dist/main.js"], {
    env: environment(url, { PORT: mine, INSTANCE: instance, ...more }),
  });
  child.stdout.on("data", (d) => logs.push(String(d)));
  child.stderr.on("data", (d) => logs.push(String(d)));
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw Error(logs.join(""));
    try {
      await fetch(base + "/health");
      break;
    } catch {
      await sleep(100);
    }
  }
  return {
    base,
    logs,
    child,
    stop: (signal = "SIGTERM") =>
      new Promise((r) => {
        if (child.exitCode !== null) return r();
        child.once("exit", r);
        child.kill(signal);
      }),
  };
}
async function call(base, path, token, body, headers = {}) {
  const r = await fetch(base + "/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* metrics are plain text */
  }
  return { status: r.status, data, headers: r.headers, text };
}
async function tokens(base) {
  const out = {};
  for (const name of ["director", "observer", "analyst"])
    out[name] = (
      await call(base, "login", null, { name, password: name + "-local" })
    ).data.token;
  return out;
}
const key = () => crypto.randomUUID();
module.exports = {
  call,
  database,
  environment,
  key,
  migrate,
  serve,
  sleep,
  tokens,
};
