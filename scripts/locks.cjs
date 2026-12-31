// Two independent connections contend for one campaign; a third name is free.
//   DATABASE_URL=... node scripts/locks.cjs
const { Client } = require("pg");
const open = async () => {
  const c = new Client(process.env.DATABASE_URL);
  await c.connect();
  await c.query("BEGIN");
  await c.query("SET LOCAL lock_timeout='4s'");
  return c;
};
const lock = (c, id) =>
  c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [id]);
async function run() {
  const from = performance.now();
  const say = (t) =>
    console.log(`${Math.round(performance.now() - from)} ms  ${t}`);
  const [a, b, c] = [await open(), await open(), await open()];
  await lock(a, "contended");
  say("A holds campaign contended");
  const waiting = lock(b, "contended").then(
    () => say("B acquired it"),
    (e) => say(`B gave up: ${e.code} ${e.message}`),
  );
  await lock(c, "unrelated");
  say("C locked campaign unrelated without waiting");
  await waiting;
  for (const x of [a, b, c]) {
    await x.query("ROLLBACK");
    await x.end();
  }
}
run();
