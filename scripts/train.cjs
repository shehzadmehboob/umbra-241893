// Reproducible training. Deterministic: zero start, fixed row order, no seed.
// Fit on 1-75, choose on 76-90, refit on 1-90, report once on 91-120.
//   npm run train             rewrite data/model.json
//   npm run train -- --check  compare with the committed file (tolerance 1e-9)
const fs = require("node:fs");
const rows = require("../data/nights.json");
const scale = { cloud: 100, humidity: 100, wind: 25 };
const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length;
const span = (a, b) => rows.filter((r) => r.night >= a && r.night <= b);
const x = (s) => [1, ...Object.keys(scale).map((k) => s[k] / scale[k])];
const sig = (w, s) =>
  1 / (1 + Math.exp(-x(s).reduce((a, v, i) => a + v * w[i], 0)));
function fitLogit(train) {
  const w = [0, 0, 0, 0];
  for (let epoch = 0; epoch < 160; epoch++)
    for (const s of train) {
      const delta = s.usable - sig(w, s);
      x(s).forEach((v, i) => (w[i] += 0.025 * v * delta));
    }
  return w;
}
// Usable fraction in five cloud bands, with one pseudo-night of each outcome.
function fitTable(train) {
  const width = 20;
  const values = [0, 1, 2, 3, 4].map((b) => {
    const y = train.filter(
      (s) => Math.min(4, Math.floor(s.cloud / width)) === b,
    );
    return (y.reduce((n, s) => n + s.usable, 0) + 1) / (y.length + 2);
  });
  return { width, values };
}
const fit = (train) => ({
  constant: mean(train.map((s) => s.usable)),
  logit: fitLogit(train),
  table: fitTable(train),
});
const predict = (m) => ({
  constant: () => m.constant,
  logit: (s) => sig(m.logit, s),
  table: (s) =>
    m.table.values[Math.min(4, Math.floor(s.cloud / m.table.width))],
});
const brier = (test, f) => mean(test.map((s) => (f(s) - s.usable) ** 2));
const scores = (m, test) =>
  Object.fromEntries(
    Object.entries(predict(m)).map(([k, f]) => [k, brier(test, f)]),
  );
const development = scores(fit(span(1, 75)), span(76, 90));
const selected = Object.entries(development).sort((a, b) => a[1] - b[1])[0][0];
const final = fit(span(1, 90));
const evaluation = scores(final, span(91, 120));
const model = {
  version: "logit-1",
  selected,
  features: Object.keys(scale),
  scale,
  w: final.logit,
  constant: final.constant,
  table: final.table,
  brier: evaluation[selected],
  development,
  evaluation,
  trainingRows: span(1, 90).length,
  split: {
    fit: [1, 75],
    development: [76, 90],
    refit: [1, 90],
    final: [91, 120],
  },
  training: { epochs: 160, rate: 0.025, start: 0, seed: null },
  command: "npm run train",
  tolerance: 1e-9,
};
if (process.argv.includes("--check")) {
  const old = require("../data/model.json");
  const flat = (m) => [...m.w, m.constant, ...m.table.values, m.brier];
  const gap = Math.max(
    ...flat(model).map((v, i) => Math.abs(v - flat(old)[i])),
  );
  console.log("largest difference", gap);
  if (!(gap <= model.tolerance) || old.selected !== selected)
    process.exitCode = 1;
} else {
  fs.writeFileSync("data/model.json", JSON.stringify(model, null, 2) + "\n");
  console.log(model);
}
