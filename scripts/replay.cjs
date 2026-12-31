const fs = require("node:fs");
const { opening, decide, view } = require("../dist/night");
const file = process.argv[2];
if (!file) throw Error("Pass an exported journal path");
const rows = JSON.parse(fs.readFileSync(file, "utf8"));
const cut = Number(process.argv[3] ?? rows.length);
if (!Number.isInteger(cut) || cut < 0 || cut > rows.length)
  throw Error("Unknown decision");
let state = opening();
for (const event of rows.slice(0, cut)) {
  if (event.version !== state.version + 1) throw Error("Unexpected sequence");
  state = decide(state, event.command, event.actor);
}
const v = view(state);
console.log(
  JSON.stringify(
    {
      campaign: rows[0]?.campaign,
      version: v.version,
      phase: v.phase,
      sites: v.sites,
      reports: v.reports,
      posterior: v.posterior,
    },
    null,
    2,
  ),
);
