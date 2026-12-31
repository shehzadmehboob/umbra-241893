// Held-out comparison on nights 91-120. Optional: station=Gul or zone=N
const rows = require("../data/nights.json");
const { model, sky } = require("../dist/sky");
const { forecast, measure } = require("../dist/domain/forecast");
const [key, value] = (process.argv[2] || "").split("=");
const ids = sky.stations
  .filter((s) => !key || (key === "zone" ? s.zone : s.id) === value)
  .map((s) => s.id);
const test = rows.filter((r) => r.night > 90 && ids.includes(r.id));
const out = {};
for (const kind of ["constant", "logit", "table"])
  out[kind] = measure(test, (r) => forecast(r, model, kind));
console.log(JSON.stringify(out, null, 2));
