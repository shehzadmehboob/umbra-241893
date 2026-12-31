const test = require("node:test"),
  assert = require("node:assert/strict");
const { decide } = require("../dist/night");
const { meaning } = require("../dist/domain/campaign");
const live = (o) => ({
  phase: "Live",
  version: 2,
  sites: ["Bannu", "Dadu"],
  reports: [],
  ...o,
});
const report = (o) => ({
  key: "k",
  version: 2,
  action: "report",
  station: "Dadu",
  kind: "MISS",
  revision: 1,
  ...o,
});
const refused = (f, status) =>
  assert.throws(f, (e) => e.status === status || assert.fail(e.message));

test("roles: only the right console may act", () => {
  refused(() => decide(live(), report(), "director"), 403);
  refused(() => decide(live(), report(), "analyst"), 403);
  refused(
    () => decide(live(), { key: "k", version: 2, action: "seal" }, "observer"),
    403,
  );
});
test("payload: fields from another action are refused", () => {
  refused(
    () =>
      decide(
        live({ phase: "Draft" }),
        { key: "k", version: 2, action: "lock", sites: ["Gul"] },
        "director",
      ),
    400,
  );
  refused(() => decide(live(), report({ start: 1, end: 2 }), "observer"), 400);
  refused(() => decide(live(), report({ start: null }), "observer"), 400);
});
test("contacts: the second reading must be strictly later", () => {
  const hit = (start, end) => () =>
    decide(live(), report({ kind: "HIT", start, end }), "observer");
  refused(hit(5, 5), 400);
  refused(hit(6, 5), 400);
  refused(hit(-60001, 5), 400);
  assert.equal(hit(-60000, 60000)().reports[0].start, -60000);
});
test("revisions advance by exactly one", () => {
  refused(() => decide(live(), report({ revision: 2 }), "observer"), 409);
  const one = decide(live(), report(), "observer");
  for (const revision of [1, 3])
    refused(
      () => decide(one, report({ version: 3, revision }), "observer"),
      409,
    );
  const two = decide(
    one,
    report({ version: 3, revision: 2, kind: "CLOUD" }),
    "observer",
  );
  assert.equal(two.reports.length, 1);
  assert.equal(two.reports[0].kind, "CLOUD");
});
test("sealing waits for every site, then nothing changes again", () => {
  const seal = (version) => ({ key: "k", version, action: "seal" });
  let s = decide(live(), report(), "observer");
  refused(() => decide(s, seal(3), "director"), 409);
  s = decide(s, report({ version: 3, station: "Bannu" }), "observer");
  s = decide(s, seal(4), "director");
  assert.equal(s.phase, "Sealed");
  refused(
    () => decide(s, report({ version: 5, revision: 2 }), "observer"),
    409,
  );
});
test("a refused command leaves the earlier state untouched", () => {
  const before = live(),
    text = JSON.stringify(before);
  refused(() => decide(before, report({ station: "Gul" }), "observer"), 400);
  assert.equal(JSON.stringify(before), text);
});
test("command meaning ignores the order of selected sites", () => {
  const plan = (sites) => ({ key: "k", version: 0, action: "plan", sites });
  assert.equal(meaning(plan(["Gul", "Dadu"])), meaning(plan(["Dadu", "Gul"])));
  assert.notEqual(meaning(plan(["Gul"])), meaning(plan(["Dadu"])));
});
