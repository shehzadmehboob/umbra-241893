const test = require("node:test"),
  assert = require("node:assert/strict");
const S = require("../dist/sky");
const { present, transition } = require("../dist/domain/campaign");
const { conditions, problems } = require("../dist/domain/catalogue");
const { forecast, measure } = require("../dist/domain/forecast");
const { greedyPlan } = require("../dist/domain/planning");
const ref = require("./reference.cjs");
const { sky, model } = S;
const q = S.probability;
const near = (a, b, e = 1e-9) =>
  assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`);
const cond = conditions(sky, model);
const copy = (o) => structuredClone(o);
const seeds = Array.from({ length: 40 }, (_, i) => 301 + i);

test("geometry: a grazing station is a MISS, a sliver inside is a HIT", () => {
  const disk = { centre: 0, radius: 4 };
  assert.equal(S.chord({ x: 0, y: 4 }, disk, 8), null);
  assert.equal(S.chord({ x: 0, y: -4 }, disk, 8), null);
  // Contacts may round together; the geometry still says it disappeared.
  const y = 4 - 1e-9;
  assert.ok(S.chord({ x: 0, y }, disk, 8));
  assert.ok(S.duration({ x: 0, y }, disk, 8) > 0);
});
test("geometry: exact halves round towards positive infinity", () => {
  const at = (x) => S.chord({ x, y: 0 }, { centre: 0, radius: 1 }, 1000);
  assert.deepEqual(at(0.5), { start: 0, end: 2 }); // -0.5 -> 0, 1.5 -> 2
  assert.deepEqual(at(-1.5), { start: -2, end: 0 }); // -2.5 -> -2
  assert.ok(Object.is(at(0.5).start, 0), "never negative zero");
});
test("geometry: every reference contact matches the independent sum", () => {
  for (const s of sky.stations)
    for (const h of sky.hypotheses) {
      const c = S.chord(s, h, sky.speed);
      assert.deepEqual(c && [c.start, c.end], ref.contacts(s, h, sky.speed));
    }
});
test("forecast: serving applies the scales used in training", () => {
  const s = sky.stations[1];
  const x = [1, s.cloud / 100, s.humidity / 100, s.wind / 25];
  const z = x.reduce((n, v, i) => n + v * model.w[i], 0);
  near(q(s), 1 / (1 + Math.exp(-z)), 1e-15);
});
test("forecast: absent or impossible weather is refused by name", () => {
  for (const cloud of [undefined, NaN, -1, 101, "20"])
    assert.throws(
      () => forecast({ id: "Gul", cloud, humidity: 1, wind: 1 }, model),
      /Gul: cloud/,
    );
});
test("forecast: a probability of 1 belongs to the last band", () => {
  const m = measure([{ usable: 1 }, { usable: 0 }], (r) => r.usable);
  assert.deepEqual(
    m.bands.map((b) => b.n),
    [1, 0, 0, 0, 1],
  );
  assert.equal(m.bands[2].predicted, null);
  assert.equal(m.brier, 0);
});
test("planning: one zone shares one visibility threshold", () => {
  const w = copy(sky);
  w.budget = 99;
  w.limit = 6;
  const ids = ["Chitral", "Dadu", "Gul"]; // all in zone C
  near(S.evaluate(w, ids).score, ref.planScore(w, ids, q));
});
test("planning: reference optimum, by independent enumeration", () => {
  const mine = S.search(sky),
    other = ref.optimum(sky, q);
  assert.deepEqual(mine.sites, other.ids);
  assert.equal(mine.examined, other.examined);
  near(mine.score, other.score);
});
test("planning: 40 seeded campaigns agree on the exact selection", () => {
  for (const seed of seeds) {
    const w = ref.synthetic(seed);
    const mine = S.search(w),
      other = ref.optimum(w, q);
    assert.deepEqual(mine.sites, other.ids, "seed " + seed);
    near(mine.score, other.score);
  }
});
test("planning: largest assessed catalogue is exact and quick", () => {
  const w = ref.synthetic(7, 18, 10);
  w.budget = 30;
  w.limit = 6;
  const t = performance.now();
  const mine = S.search(w);
  const took = performance.now() - t;
  const other = ref.optimum(w, q);
  assert.deepEqual(mine.sites, other.ids);
  assert.equal(mine.examined, other.examined);
  assert.ok(took < 2000, took + " ms");
});
test("planning: ties fall to cost, then count, then ASCII order", () => {
  const w = copy(sky);
  // Identical sites: b costs more, a and B tie on everything but the name.
  const twin = (id, cost) => ({ ...sky.stations[3], id, cost });
  w.stations = [twin("b", 3), twin("a", 2), twin("B", 2)];
  assert.deepEqual(S.search(w).sites, ["B"]);
});
test("planning: no feasible plan is a readable refusal", () => {
  assert.throws(
    () =>
      S.search(
        sky,
        sky.stations.map((s) => s.id),
      ),
    /leave no affordable station/,
  );
});
test("planning: the 70% policy may deploy nothing", () => {
  const none = greedyPlan(sky, [], () => 0.7, 0.7);
  assert.equal(none.plan, null);
  assert.equal(none.qualifying.length, 0);
});
test("planning: over budget, over limit and repeats are refused", () => {
  assert.throws(() => S.evaluate(sky, ["Eagle", "Haro", "Indus", "Chitral"]));
  assert.throws(() => S.evaluate(sky, ["Gul", "Gul"]), /repeated/);
  assert.throws(() => S.evaluate(sky, []), /at least one/);
});
test("inference: clock offsets are removed, not added", () => {
  const s = sky.stations.find((x) => x.id === "Jhelum"); // clock +100
  const h = sky.hypotheses[3];
  const c = S.chord(s, h, sky.speed);
  const row = S.infer(sky, [
    {
      station: "Jhelum",
      kind: "HIT",
      revision: 1,
      start: c.start + 100,
      end: c.end + 100,
    },
  ]).find((x) => x.id === h.id);
  near(row.factors[0].likelihood, 0.98);
});
test("inference: a disappearance starting at exactly 0 ms still counts", () => {
  const w = copy(sky);
  w.stations[0] = { ...w.stations[0], x: 4, y: 0, clock: 0 };
  w.hypotheses[0] = { ...w.hypotheses[0], centre: 0, radius: 4 };
  const r = [{ station: w.stations[0].id, kind: "MISS", revision: 1 }];
  const row = S.infer(w, r).find((x) => x.id === w.hypotheses[0].id);
  assert.equal(row.factors[0].predicted.start, 0);
  near(row.factors[0].likelihood, 0.02);
});
test("inference: seeded evidence matches the independent posterior", () => {
  for (const seed of seeds) {
    const w = ref.synthetic(seed),
      r = ref.random(seed + 9000);
    const reports = w.stations.slice(0, 5).map((s) => {
      const c = ref.contacts(s, w.hypotheses[0], w.speed);
      const kind = r() < 0.2 ? "CLOUD" : c ? "HIT" : "MISS";
      const jitter = () => Math.round(400 * (r() - 0.5)) + s.clock;
      return kind === "HIT"
        ? {
            station: s.id,
            kind,
            revision: 1,
            start: c[0] + jitter(),
            end: c[1] + jitter() + 300,
          }
        : { station: s.id, kind, revision: 1 };
    });
    const want = ref.posterior(w, reports);
    const got = S.infer(w, reports);
    got.forEach((h) => near(h.p, want[h.id]));
    near(
      got.reduce((n, h) => n + h.p, 0),
      1,
      1e-6,
    );
  }
});
test("inference: hopeless evidence stays finite and sums to one", () => {
  const reports = sky.stations.slice(0, 6).map((s) => ({
    station: s.id,
    kind: "HIT",
    revision: 1,
    start: 59000,
    end: 60000,
  }));
  const p = S.infer(sky, reports).map((h) => h.p);
  assert.ok(p.every(Number.isFinite));
  near(
    p.reduce((a, b) => a + b, 0),
    1,
    1e-6,
  );
});
test("inference: equal candidates rank by identifier and are reported", () => {
  const w = copy(sky);
  w.hypotheses.push({ ...w.hypotheses[3], id: "A4" });
  const v = present(
    {
      phase: "Live",
      version: 2,
      sites: ["Dadu", "Gul"],
      reports: [{ station: "Dadu", kind: "MISS", revision: 1 }],
    },
    conditions(w, model),
  );
  const order = v.posterior.map((h) => h.id);
  assert.equal(order.indexOf("A4") + 1, order.indexOf("H4"));
  assert.deepEqual(v.twins, [["A4", "H4"]]);
});
test("verdict: a single clear station is never enough", () => {
  const s = sky.stations.find((x) => x.id === "Gul");
  const c = S.chord(s, sky.hypotheses[3], sky.speed);
  const hit = {
    station: "Gul",
    kind: "HIT",
    revision: 1,
    start: c.start + s.clock,
    end: c.end + s.clock,
  };
  const only = present(
    { phase: "Live", version: 3, sites: ["Gul", "Dadu"], reports: [hit] },
    cond,
  );
  assert.ok(only.posterior[0].p >= 0.8);
  assert.equal(only.verdict, "Inconclusive");
});
test("Meridian: corrected contacts, distribution and verdict", () => {
  const actions = require("../data/meridian.json");
  let state = require("../dist/night").opening(),
    early;
  for (const a of actions) {
    state = transition(
      state,
      { ...a, key: "k" + state.version, version: state.version },
      a.action === "report" ? "observer" : "director",
      cond,
    );
    if (state.version === 4) early = present(state, cond);
  }
  const v = present(state, cond);
  const gul = v.effective.find((r) => r.station === "Gul");
  assert.deepEqual(gul.network, { start: -1375, end: 1125 });
  assert.equal(gul.revision, 2);
  for (const [view, reports] of [
    [early, early.reports],
    [v, state.reports],
  ]) {
    const want = ref.posterior(sky, reports);
    view.posterior.forEach((h) => near(h.p, want[h.id]));
  }
  assert.equal(v.verdict, "H4");
  assert.equal(v.phase, "Sealed");
});
test("catalogue: each defect is named in plain language", () => {
  assert.deepEqual(problems(sky), []);
  const cases = [
    [(w) => (w.stations[1].id = "Astore"), /Astore: duplicate/],
    [(w) => (w.stations[0].cost = 0), /Astore: cost/],
    [(w) => (w.hypotheses[0].weight = -1), /H1: weight/],
    [(w) => (w.hypotheses[0].radius = 0), /H1: radius/],
    [(w) => (w.stations[2].x = Infinity), /Chitral: x/],
    [(w) => (w.stations[2].cloud = 140), /Chitral: cloud/],
    [(w) => (w.speed = 0), /speed/],
    [(w) => (w.stations.length = 5), /6 to 18/],
    [(w) => (w.limit = 7), /limit/],
    [(w) => (w.budget = 1), /affordable/],
  ];
  for (const [spoil, message] of cases) {
    const w = copy(sky);
    spoil(w);
    assert.match(problems(w).join("; "), message);
  }
});
test("training: a clean run recreates the committed model", () => {
  const out = require("node:child_process").spawnSync(
    process.execPath,
    ["scripts/train.cjs", "--check"],
    { encoding: "utf8" },
  );
  assert.equal(out.status, 0, out.stdout + out.stderr);
});
