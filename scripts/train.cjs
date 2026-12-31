const rows = require("../data/nights.json");
const x = (s) => [1, s.cloud / 100, s.humidity / 100, s.wind / 25];
const w = [0, 0, 0, 0];
const predict = (s) =>
  1 / (1 + Math.exp(-x(s).reduce((a, b, i) => a + b * w[i], 0)));
const train = rows.filter((r) => r.night <= 90);
for (let epoch = 0; epoch < 160; epoch++)
  for (const s of train) {
    let delta = s.usable - predict(s);
    x(s).forEach((v, i) => (w[i] += 0.025 * v * delta));
  }
const validation = rows.filter((s) => s.night > 90);
const brier =
  validation.reduce((a, s) => a + (s.usable - predict(s)) ** 2, 0) /
  validation.length;
const model = { version: "logit-1", w, brier, trainingRows: train.length };
require("node:fs").writeFileSync(
  "data/model.json",
  JSON.stringify(model, null, 2),
);
console.log(model);
