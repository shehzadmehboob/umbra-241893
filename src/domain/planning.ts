import { BadRequestException } from "@nestjs/common";
import { halfPath } from "./geometry";
import { ascii, Sky, Station } from "./types";
export type Forecast = (s: Station) => number;
const TIE = 1e-9;

/** Score one deployment and show where each pair's value comes from. */
export function scorePlan(world: Sky, ids: string[], forecast: Forecast) {
  const sites = world.stations
    .filter((s) => ids.includes(s.id))
    .sort((a, b) => ascii(a.id, b.id));
  const cost = sites.reduce((n, s) => n + s.cost, 0);
  const refuse = (why: string): never => {
    throw new BadRequestException("Invalid deployment: " + why);
  };
  if (!ids.length) refuse("select at least one station");
  if (new Set(ids).size !== ids.length) refuse("a station is repeated");
  if (sites.length !== ids.length) refuse("a station is not in the catalogue");
  if (sites.length > world.limit)
    refuse(`${sites.length} stations exceed the limit of ${world.limit}`);
  if (cost > world.budget)
    refuse(`${cost} credits exceed the budget of ${world.budget}`);
  const total = world.hypotheses.reduce((n, h) => n + h.weight, 0);
  let score = 0;
  const pairs = [];
  const disks = [...world.hypotheses].sort((a, b) => ascii(a.id, b.id));
  for (let i = 0; i < disks.length; i++)
    for (let j = i + 1; j < disks.length; j++) {
      const a = disks[i],
        b = disks[j];
      const useful = sites.filter(
        (s) => (halfPath(s, a) === null) !== (halfPath(s, b) === null),
      );
      // Stations in a zone share one visibility threshold: only the best counts.
      const best = new Map<string, { q: number; station: string }>();
      for (const s of useful) {
        const q = forecast(s);
        if (q > (best.get(s.zone)?.q ?? -1))
          best.set(s.zone, { q, station: s.id });
      }
      let dark = 1;
      for (const z of best.values()) dark *= 1 - z.q;
      const probability = 1 - dark;
      const gain = probability * (a.weight / total) * (b.weight / total);
      pairs.push({
        left: a.id,
        right: b.id,
        sites: useful.map((s) => s.id),
        zones: [...best].map(([zone, v]) => ({ zone, ...v })),
        probability,
        gain,
      });
      score += gain;
    }
  return {
    sites: sites.map((s) => s.id),
    cost,
    unused: world.budget - cost,
    score,
    pairs,
  };
}
export type Plan = ReturnType<typeof scorePlan>;

/**
 * Exhaustive search. At most C(18,1)+...+C(18,6) = 31,179 subsets exist, so
 * every feasible plan is scored and the optimum needs no pruning argument.
 */
export function searchPlans(
  world: Sky,
  excluded: string[],
  forecast: Forecast,
) {
  const pool = world.stations
    .filter((s) => !excluded.includes(s.id))
    .sort((a, b) => ascii(a.id, b.id));
  const total = world.hypotheses.reduce((n, h) => n + h.weight, 0);
  const zones = [...new Set(pool.map((s) => s.zone))];
  const zoneOf = pool.map((s) => zones.indexOf(s.zone));
  const q = pool.map(forecast);
  const disks = [...world.hypotheses].sort((a, b) => ascii(a.id, b.id));
  const hit = pool.map((s) => disks.map((h) => halfPath(s, h) !== null));
  const pairs: { value: number; splits: boolean[] }[] = [];
  for (let i = 0; i < disks.length; i++)
    for (let j = i + 1; j < disks.length; j++)
      pairs.push({
        value: (disks[i].weight / total) * (disks[j].weight / total),
        splits: hit.map((row) => row[i] !== row[j]),
      });
  const top = new Float64Array(zones.length);
  const value = (picked: number[]) => {
    let score = 0;
    for (const p of pairs) {
      top.fill(0);
      for (const s of picked)
        if (p.splits[s] && q[s] > top[zoneOf[s]]) top[zoneOf[s]] = q[s];
      let dark = 1;
      for (const m of top) dark *= 1 - m;
      score += (1 - dark) * p.value;
    }
    return score;
  };
  let max = -1,
    examined = 0;
  let near: { picked: number[]; cost: number; score: number }[] = [];
  const visit = (from: number, picked: number[], cost: number) => {
    if (picked.length) {
      const score = value(picked);
      examined++;
      if (score > max) {
        max = score;
        near = near.filter((p) => p.score >= max - TIE);
      }
      if (score >= max - TIE) near.push({ picked, cost, score });
    }
    if (picked.length === world.limit) return;
    for (let i = from; i < pool.length; i++)
      if (cost + pool[i].cost <= world.budget)
        visit(i + 1, [...picked, i], cost + pool[i].cost);
  };
  visit(0, [], 0);
  if (!near.length) return null;
  // The pool is in ASCII order, so index order is identifier order.
  const lexical = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  };
  near.sort(
    (a, b) =>
      a.cost - b.cost ||
      a.picked.length - b.picked.length ||
      lexical(a.picked, b.picked),
  );
  const ids = near[0].picked.map((i) => pool[i].id);
  return { ...scorePlan(world, ids, forecast), examined };
}
/** Visit by decreasing forecast, then identifier, keeping each that fits. */
export function greedyPlan(
  world: Sky,
  excluded: string[],
  forecast: Forecast,
  floor = -1,
) {
  const order = world.stations
    .filter((s) => !excluded.includes(s.id) && forecast(s) > floor)
    .sort((a, b) => forecast(b) - forecast(a) || ascii(a.id, b.id));
  let left = world.budget;
  const ids: string[] = [];
  for (const s of order) {
    if (ids.length === world.limit) break;
    if (s.cost > left) continue;
    ids.push(s.id);
    left -= s.cost;
  }
  return {
    qualifying: order.map((s) => s.id),
    plan: ids.length ? scorePlan(world, ids, forecast) : null,
  };
}
/** Pair-by-pair change from one plan to another, largest first. */
export function planDelta(from: Plan, to: Plan) {
  const pairs = to.pairs
    .map((p, i) => ({
      left: p.left,
      right: p.right,
      before: from.pairs[i].gain,
      after: p.gain,
      change: p.gain - from.pairs[i].gain,
      sitesBefore: from.pairs[i].sites,
      sitesAfter: p.sites,
    }))
    .filter((p) => Math.abs(p.change) > 1e-12)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return {
    score: to.score - from.score,
    credits: to.cost - from.cost,
    added: to.sites.filter((s) => !from.sites.includes(s)),
    removed: from.sites.filter((s) => !to.sites.includes(s)),
    pairs,
  };
}
