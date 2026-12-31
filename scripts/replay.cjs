// Rebuild a conclusion from opening data and journal alone.
//   node scripts/replay.cjs exports/NAME.json [decision]
// Accepts an exported package (umbra-evidence/1) or a bare journal array.
// Exit code 1 means the record and the recalculation disagree.
const fs = require("node:fs");
const { isDeepStrictEqual } = require("node:util");
const { opening, decide, view } = require("../dist/night");
const { current } = require("../dist/sky");
const { admit, conditions } = require("../dist/domain/catalogue");
const { statement } = require("../dist/domain/publication");
const file = process.argv[2];
if (!file) throw Error("Pass an exported package or journal path");
const input = JSON.parse(fs.readFileSync(file, "utf8"));
const pack = Array.isArray(input) ? null : input;
const rows = pack ? pack.journal : input;
const world = pack
  ? conditions(admit(pack.conditions.catalogue), pack.conditions.model)
  : current;
const divergence = [];
const differ = (version, what, published, recalculated) =>
  divergence.push({ version, what, published, recalculated });
if (pack && world.id !== pack.conditions.id)
  differ(0, "conditions identity", pack.conditions.id, world.id);
if (!pack && rows[0]?.conditions && rows[0].conditions !== world.id)
  throw Error(
    "This journal used other opening data; use the full export instead",
  );
const cut = process.argv[3] === undefined ? rows.length : +process.argv[3];
if (!Number.isInteger(cut) || cut < 0 || cut > rows.length)
  throw Error("Unknown decision");
let state = opening();
for (const event of rows.slice(0, cut)) {
  if (event.version !== state.version + 1) {
    differ(event.version, "sequence", event.version, state.version + 1);
    break;
  }
  try {
    state = decide(state, event.command, event.actor, world);
  } catch (e) {
    differ(event.version, "command refused", event.command, e.message);
    break;
  }
  const clean = JSON.parse(JSON.stringify(state));
  if (event.snapshot && !isDeepStrictEqual(clean, event.snapshot)) {
    differ(event.version, "state", event.snapshot, clean);
    break;
  }
}
const v = view(state, world);
if (pack && cut === rows.length && !divergence.length) {
  if (v.verdict !== pack.result.verdict)
    differ(v.version, "verdict", pack.result.verdict, v.verdict);
  pack.result.distribution.forEach((d, i) => {
    const mine = v.posterior[i];
    if (mine.id !== d.id || Math.abs(mine.p - d.p) > 1e-9)
      differ(v.version, "distribution", d, { id: mine.id, p: mine.p });
  });
}
const campaign = pack?.campaign ?? rows[0]?.campaign;
console.log(
  JSON.stringify(
    {
      campaign,
      version: v.version,
      phase: v.phase,
      sites: v.sites,
      reports: v.reports,
      conditions: world.id,
      verdict: v.verdict,
      sum: v.posterior.reduce((n, h) => n + h.p, 0),
      posterior: v.posterior.map(({ id, centre, radius, p }) => ({
        id,
        centre,
        radius,
        p,
      })),
      statement: statement(campaign, v),
      agrees: !divergence.length,
      earliestDivergence: divergence[0] ?? null,
    },
    null,
    2,
  ),
);
if (divergence.length) process.exitCode = 1;
