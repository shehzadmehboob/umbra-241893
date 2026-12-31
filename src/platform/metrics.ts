import { collectDefaultMetrics, Counter, Histogram } from "prom-client";
collectDefaultMetrics();
/** `route` is the declared pattern, never the raw path, so labels stay bounded. */
export const latency = new Histogram({
  name: "umbra_http_seconds",
  help: "HTTP latency",
  labelNames: ["method", "route", "status"],
  buckets: [0.005, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
});
export const reads = new Counter({
  name: "umbra_cache_reads_total",
  help: "Campaign reads by cache outcome",
  labelNames: ["result"],
});
export const commits = new Counter({
  name: "umbra_decisions_total",
  help: "Distinct accepted scientific decisions",
  labelNames: ["action"],
});
export const replays = new Counter({
  name: "umbra_replayed_commands_total",
  help: "Commands answered from the journal",
});
// Start every series at zero so dashboards and rates work from the first scrape.
for (const result of ["hit", "miss", "bypass"]) reads.inc({ result }, 0);
for (const action of ["plan", "lock", "report", "seal"])
  commits.inc({ action }, 0);
