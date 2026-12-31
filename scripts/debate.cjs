// The second-site debate: same measurements and weights, one zone changed.
//   node scripts/debate.cjs [catalogue] [station] [new zone]
const fs = require("node:fs");
const file = process.argv[2] || "data/second-site.json";
const id = process.argv[3] || "Second";
const zone = process.argv[4] || "R";
const { admit } = require("../dist/domain/catalogue");
const { evaluate, probability, search } = require("../dist/sky");
const world = admit(JSON.parse(fs.readFileSync(file, "utf8")));
const moved = structuredClone(world);
moved.stations.find((s) => s.id === id).zone = zone;
const plans = (w) => {
  const out = new Map();
  for (let m = 1; m < 2 ** w.stations.length; m++) {
    const ids = w.stations.filter((_, i) => m & (1 << i)).map((s) => s.id);
    try {
      const p = evaluate(w, ids);
      out.set(p.sites.join(" + "), p);
    } catch {
      /* not feasible */
    }
  }
  return out;
};
const a = plans(world),
  b = plans(moved);
const best = [search(world), search(moved)].map((p) => p.sites.join(" + "));
console.log(
  world.stations
    .map((s) => `${s.id}: zone ${s.zone}, q ${probability(s).toFixed(4)}`)
    .join("\n"),
);
console.log(`\n${id} in the shared zone, then in zone ${zone}\n`);
console.log("| Plan | Credits | Shared zone | Separate zone | Change |");
console.log("|---|---:|---:|---:|---:|");
for (const [name, p] of a) {
  const q = b.get(name);
  const star = (i) => (best[i] === name ? " **chosen**" : "");
  console.log(
    `| ${name} | ${p.cost} | ${p.score.toFixed(6)}${star(0)} | ${q.score.toFixed(6)}${star(1)} | ${(q.score - p.score).toFixed(6)} |`,
  );
}
console.log(`\nChosen in the shared zone: ${best[0]}`);
console.log(`Chosen with ${id} in zone ${zone}: ${best[1]}`);
