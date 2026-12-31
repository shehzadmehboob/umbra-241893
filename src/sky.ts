import { readFileSync } from "node:fs";
import { BadRequestException } from "@nestjs/common";
export type Station = {
  id: string;
  x: number;
  y: number;
  zone: string;
  cost: number;
  clock: number;
  cloud: number;
  humidity: number;
  wind: number;
};
export type Body = {
  id: string;
  centre: number;
  radius: number;
  weight: number;
};
export type Sky = {
  speed: number;
  budget: number;
  limit: number;
  stations: Station[];
  hypotheses: Body[];
};
export type Report = {
  station: string;
  kind: "HIT" | "MISS" | "CLOUD";
  start?: number;
  end?: number;
  revision: number;
};
export const read = (name: string) =>
  JSON.parse(readFileSync("data/" + name + ".json", "utf8"));
export const sky: Sky = read("sky");
export const model = read("model");
export function probability(s: Station) {
  const x = [1, s.cloud / 100, s.humidity / 100, s.wind / 20];
  const z = x.reduce((a, b, i) => a + b * model.w[i], 0);
  return 1 / (1 + Math.exp(-z));
}
export function chord(s: Station, h: Body, v: number) {
  const square = h.radius ** 2 - (s.y - h.centre) ** 2;
  if (square < 0) return null;
  const half = Math.sqrt(square);
  return {
    start: Math.round((1000 * (s.x - half)) / v),
    end: Math.round((1000 * (s.x + half)) / v),
  };
}
export function evaluate(world: Sky, ids: string[]) {
  const sites = world.stations.filter((s) => ids.includes(s.id));
  const cost = sites.reduce((n, s) => n + s.cost, 0);
  if (
    !sites.length ||
    sites.length !== ids.length ||
    cost > world.budget ||
    sites.length > world.limit
  )
    throw new BadRequestException("Invalid deployment");
  const total = world.hypotheses.reduce((n, h) => n + h.weight, 0);
  let score = 0;
  const pairs = [];
  for (const a of world.hypotheses)
    for (const b of world.hypotheses) {
      if (a.id >= b.id) continue;
      const distinguishing = sites.filter(
        (s) => !!chord(s, a, world.speed) !== !!chord(s, b, world.speed),
      );
      const p =
        1 - distinguishing.reduce((m, s) => m * (1 - probability(s)), 1);
      const gain = (p * a.weight * b.weight) / (total * total);
      pairs.push({
        left: a.id,
        right: b.id,
        sites: distinguishing.map((s) => s.id),
        gain,
      });
      score += gain;
    }
  return { sites: sites.map((s) => s.id), cost, score, pairs };
}
export function search(world: Sky, excluded: string[] = []) {
  const pool = world.stations.filter((s) => !excluded.includes(s.id));
  let best: ReturnType<typeof evaluate> | undefined;
  let examined = 0;
  function visit(from: number, ids: string[], cost: number) {
    if (ids.length) {
      const p = evaluate(world, ids);
      examined++;
      if (
        !best ||
        p.score > best.score ||
        (p.score === best.score && p.cost < best.cost)
      )
        best = p;
    }
    if (ids.length === world.limit) return;
    for (let i = from; i < pool.length; i++) {
      const s = pool[i];
      if (s.cost + cost <= world.budget)
        visit(i + 1, [...ids, s.id], s.cost + cost);
    }
  }
  visit(0, [], 0);
  if (!best) throw new BadRequestException("No deployment");
  return { ...best, examined };
}
export function infer(world: Sky, reports: Report[]) {
  const rows = world.hypotheses.map((h) => {
    let value = h.weight;
    const factors = reports.map((r) => {
      const station = world.stations.find((s) => s.id === r.station)!;
      const prediction = chord(station, h, world.speed);
      let likelihood = 1;
      if (r.kind === "HIT" && prediction) {
        const a = r.start! + station.clock - prediction.start,
          b = r.end! + station.clock - prediction.end;
        likelihood = 0.98 * Math.exp(-(a * a + b * b) / (2 * 200 ** 2));
      } else if (r.kind === "HIT") likelihood = 0.02;
      else if (r.kind === "MISS") likelihood = prediction?.start ? 0.02 : 0.98;
      value *= likelihood;
      return { station: r.station, likelihood };
    });
    return { ...h, value, factors };
  });
  const sum = rows.reduce((a, h) => a + h.value, 0);
  return rows
    .map((h) => ({ ...h, p: h.value / sum }))
    .sort((a, b) => b.p - a.p);
}
