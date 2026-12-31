const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  sky,
  chord,
  search,
  probability,
  infer,
  evaluate,
} = require("../dist/sky");
const { opening, decide } = require("../dist/night");
test("central transit", () =>
  assert.deepEqual(chord({ x: 0, y: 0 }, { centre: 0, radius: 4 }, 8), {
    start: -500,
    end: 500,
  }));
test("outside disk", () =>
  assert.equal(chord({ x: 3, y: -9 }, { centre: 0, radius: 4 }, 8), null));
test("forecast range", () =>
  sky.stations.forEach((s) =>
    assert.ok(probability(s) > 0 && probability(s) < 1),
  ));
test("initial distribution", () => assert.equal(infer(sky, [])[0].p, 0.22));
test("plan budget", () => assert.ok(search(sky).cost <= sky.budget));
test("draft keeps previous state", () => {
  const s = opening(),
    next = decide(
      s,
      { version: 0, action: "plan", sites: ["Astore"] },
      "director",
    );
  assert.equal(next.version, 1);
  assert.equal(s.version, 0);
});
test("duplicate site", () =>
  assert.throws(() => evaluate(sky, ["Astore", "Astore"])));
