import { BadRequestException } from "@nestjs/common";
import { chord, halfPath } from "./geometry";
import { ascii, Report, Sky } from "./types";
const SIGMA = 200;
/** Network time = local reading minus the signed clock offset. */
export function toNetwork(r: Report, clock: number) {
  return r.kind === "HIT"
    ? { start: r.start! - clock, end: r.end! - clock }
    : null;
}
export function rank(world: Sky, reports: Report[]) {
  const rows = world.hypotheses.map((h) => {
    let logL = 0;
    const factors = reports.map((r) => {
      const station = world.stations.find((s) => s.id === r.station);
      if (!station)
        throw new BadRequestException("Unknown station " + r.station);
      const predicted = chord(station, h, world.speed);
      const seen = toNetwork(r, station.clock);
      let log = 0;
      let residual: { a: number; b: number } | null = null;
      if (r.kind === "HIT" && predicted) {
        const a = seen!.start - predicted.start,
          b = seen!.end - predicted.end;
        residual = { a, b };
        log = Math.log(0.98) - (a * a + b * b) / (2 * SIGMA ** 2);
      } else if (r.kind === "HIT") log = Math.log(0.02);
      else if (r.kind === "MISS") log = Math.log(predicted ? 0.02 : 0.98);
      logL += log;
      return {
        station: r.station,
        likelihood: Math.exp(log),
        logLikelihood: log,
        predicted,
        observed: seen,
        residual,
      };
    });
    return { ...h, logL, factors };
  });
  // Shift by the best log-likelihood so at least one weight survives exp().
  const peak = Math.max(...rows.map((r) => Math.log(r.weight) + r.logL));
  const weights = rows.map((r) =>
    reports.length ? Math.exp(Math.log(r.weight) + r.logL - peak) : r.weight,
  );
  const sum = weights.reduce((a, b) => a + b, 0);
  return rows
    .map(({ logL, ...h }, i) => ({
      ...h,
      logLikelihood: logL,
      p: weights[i] / sum,
    }))
    .sort((a, b) => b.p - a.p || ascii(a.id, b.id));
}
export type Ranking = ReturnType<typeof rank>;
export function judge(ranking: Ranking, reports: Report[]) {
  const clear = new Set(
    reports.filter((r) => r.kind !== "CLOUD").map((r) => r.station),
  ).size;
  const supported = clear >= 2 && ranking[0].p >= 0.8;
  return {
    clear,
    supported,
    verdict: supported ? ranking[0].id : "Inconclusive",
  };
}
/** Candidates that no contact reading from these sites could separate. */
export function twins(world: Sky, sites: string[]) {
  const groups = new Map<string, string[]>();
  const deployed = world.stations.filter((s) => sites.includes(s.id));
  if (!deployed.length) return [];
  for (const h of world.hypotheses) {
    const key = JSON.stringify(deployed.map((s) => chord(s, h, world.speed)));
    groups.set(key, [...(groups.get(key) ?? []), h.id].sort(ascii));
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
/** Which single extra site would best separate what is still plausible? */
export function nextSites(
  world: Sky,
  ranking: Ranking,
  used: string[],
  forecast: (s: Sky["stations"][number]) => number,
) {
  return world.stations
    .filter((s) => !used.includes(s.id))
    .map((s) => {
      let split = 0;
      for (let i = 0; i < ranking.length; i++)
        for (let j = i + 1; j < ranking.length; j++)
          if (
            (halfPath(s, ranking[i]) === null) !==
            (halfPath(s, ranking[j]) === null)
          )
            split += ranking[i].p * ranking[j].p;
      return { station: s.id, value: split * forecast(s) };
    })
    .sort((a, b) => b.value - a.value || ascii(a.station, b.station));
}
