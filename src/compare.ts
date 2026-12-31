import { BadRequestException } from "@nestjs/common";
import { evaluate, probability, search, sky, infer } from "./sky";
import { State } from "./night";
export function compare(exclude: string[], extra: number) {
  if (![0, 1].includes(extra))
    throw new BadRequestException("Invalid budget adjustment");
  const world = { ...sky, budget: sky.budget + extra };
  let left = world.budget;
  const ids: string[] = [];
  for (const s of [...world.stations].sort(
    (a, b) => probability(b) - probability(a) || a.id.localeCompare(b.id),
  )) {
    if (ids.length === world.limit) break;
    if (exclude.includes(s.id) || s.cost > left) continue;
    ids.push(s.id);
    left -= s.cost;
  }
  const optimum = search(world, exclude);
  const greedy = evaluate(world, ids);
  return {
    budget: world.budget,
    optimum,
    greedy,
    difference: optimum.score - greedy.score,
  };
}
export function review(s: State, omit?: string) {
  const reports = s.reports.filter((r) => r.station !== omit);
  const ranking = infer(sky, reports);
  const clear = reports.filter((r) => r.kind !== "CLOUD").length;
  return {
    ranking,
    clear,
    verdict: clear >= 2 && ranking[0].p >= 0.8 ? ranking[0].id : "Inconclusive",
  };
}
