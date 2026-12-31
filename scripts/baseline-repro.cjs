// Minimal reproductions of inherited defects. Run against any build:
//   node scripts/baseline-repro.cjs [path/to/dist]
const path = require("node:path");
const root = path.resolve(process.argv[2] || "dist");
const S = require(root + "/sky");
const N = require(root + "/night");
const world = {
  speed: 8,
  budget: 9,
  limit: 3,
  stations: [
    ["A", 0, "W", 0],
    ["B", 1, "W", 0],
    ["C", 9, "E", 100],
  ].map(([id, y, zone, clock]) => ({
    id,
    x: 0,
    y,
    zone,
    cost: 2,
    clock,
    cloud: 20,
    humidity: 40,
    wind: 20,
  })),
  hypotheses: [
    { id: "P", centre: 0, radius: 4, weight: 1 },
    { id: "Q", centre: 9, radius: 4, weight: 1 },
  ],
};
const attempt = (f) => {
  try {
    return f();
  } catch (e) {
    return "rejected " + (e.status ?? e.message);
  }
};
const st = (o) => ({
  phase: "Live",
  version: 2,
  sites: ["Bannu", "Dadu"],
  reports: [],
  ...o,
});
const rep = (o) => ({
  key: "k",
  version: 2,
  action: "report",
  station: "Dadu",
  revision: 1,
  ...o,
});
const m = require("../data/model.json");
const s0 = S.sky.stations[1];
const x = [1, s0.cloud / 100, s0.humidity / 100, s0.wind / 25];
const trained = 1 / (1 + Math.exp(-x.reduce((a, v, i) => a + v * m.w[i], 0)));
const near = (a, b) => Math.abs(a - b) < 1e-9;
const q = S.probability(world.stations[0]);
const cases = [
  [
    "Grazing station (d = R) is a MISS",
    null,
    attempt(() => S.chord({ x: 0, y: 4 }, { centre: 0, radius: 4 }, 8)),
  ],
  [
    "Local clock offset is subtracted",
    0.98,
    attempt(
      () =>
        S.infer(world, [
          { station: "C", kind: "HIT", start: -400, end: 600, revision: 1 },
        ])
          .find((h) => h.id === "Q")
          .factors.at(0).likelihood,
    ),
  ],
  [
    "MISS against a disk whose first contact is at t = 0",
    0.02,
    attempt(
      () =>
        S.infer({ ...world, stations: [{ ...world.stations[0], x: 4 }] }, [
          { station: "A", kind: "MISS", revision: 1 },
        ]).find((h) => h.id === "P").factors[0].likelihood,
    ),
  ],
  [
    "Same-zone sites share one visibility threshold",
    q * 0.25,
    attempt(() => S.evaluate(world, ["A", "B"]).score),
  ],
  ["Wind is scaled exactly as in training", trained, S.probability(s0)],
  [
    "Posterior stays finite for very unlikely evidence",
    true,
    attempt(() =>
      S.infer(world, [
        { station: "A", kind: "HIT", start: 50000, end: 60000, revision: 1 },
        { station: "C", kind: "HIT", start: 50000, end: 60000, revision: 1 },
      ]).every((h) => Number.isFinite(h.p)),
    ),
  ],
  [
    "HIT with equal contacts is refused",
    "rejected 400",
    attempt(
      () =>
        N.decide(st(), rep({ kind: "HIT", start: 5, end: 5 }), "observer")
          .version,
    ),
  ],
  [
    "First revision must be 1",
    "rejected 409",
    attempt(
      () =>
        N.decide(st(), rep({ kind: "MISS", revision: 4 }), "observer").version,
    ),
  ],
  [
    "MISS may not carry contacts",
    "rejected 400",
    attempt(
      () =>
        N.decide(st(), rep({ kind: "MISS", start: 1, end: 2 }), "observer")
          .version,
    ),
  ],
  [
    "Seal waits for every deployed site",
    "rejected 409",
    attempt(
      () =>
        N.decide(
          st({ reports: [{ station: "Dadu", kind: "MISS", revision: 1 }] }),
          { key: "k", version: 2, action: "seal" },
          "director",
        ).version,
    ),
  ],
];
let bad = 0;
for (const [name, want, got] of cases) {
  const ok =
    typeof want === "number" && typeof got === "number"
      ? near(want, got)
      : want === got;
  if (!ok) bad++;
  console.log((ok ? "PASS " : "FAIL ") + name);
  console.log("     expected", want, "observed", got);
}
console.log(cases.length - bad + " of " + cases.length + " hold");
