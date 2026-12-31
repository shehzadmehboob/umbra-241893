import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { forecast } from "./forecast";
import { judge, rank, toNetwork, twins } from "./inference";
import { scorePlan } from "./planning";
import { ascii, Conditions, Report } from "./types";
export type Input = {
  key: string;
  version: number;
  action: string;
  sites?: string[];
  station?: string;
  kind?: Report["kind"];
  revision?: number;
  start?: number;
  end?: number;
};
export type State = {
  phase: string;
  version: number;
  sites: string[];
  reports: Report[];
};
export const opening = (): State => ({
  phase: "Draft",
  version: 0,
  sites: [],
  reports: [],
});
const payload: Record<string, (keyof Input)[]> = {
  plan: ["sites"],
  lock: [],
  report: ["station", "kind", "revision", "start", "end"],
  seal: [],
};
const optional: (keyof Input)[] = [
  "sites",
  "station",
  "kind",
  "revision",
  "start",
  "end",
];
export function authorise(action: string, actor: string) {
  if (actor !== (action === "report" ? "observer" : "director"))
    throw new ForbiddenException(
      `The ${actor} console may not ${action} a campaign`,
    );
}
/** One canonical form per meaning: site order is immaterial. */
export function normalise(c: Input): Input {
  const allowed = payload[c.action];
  if (!allowed) throw new BadRequestException("Unknown action");
  const out: Input = { key: c.key, version: c.version, action: c.action };
  for (const k of optional) {
    if (c[k] === undefined) continue;
    if (!allowed.includes(k) || c[k] === null)
      throw new BadRequestException(`${k} does not belong to ${c.action}`);
    Object.assign(out, { [k]: c[k] });
  }
  if (c.action === "plan") {
    if (!out.sites?.length)
      throw new BadRequestException("Select at least one station");
    out.sites = [...out.sites].sort(ascii);
  }
  if (c.action === "report") {
    if (!out.station || !out.kind || !out.revision)
      throw new BadRequestException(
        "An observation needs a station, a kind and a revision",
      );
    const timed = out.start !== undefined || out.end !== undefined;
    if (out.kind !== "HIT" && timed)
      throw new BadRequestException(out.kind + " carries no contact readings");
    if (out.kind === "HIT") {
      for (const v of [out.start, out.end])
        if (!Number.isInteger(v) || Math.abs(v!) > 60000)
          throw new BadRequestException(
            "A HIT needs two whole readings between -60000 and 60000 ms",
          );
      if (out.end! <= out.start!)
        throw new BadRequestException(
          "The last contact must be later than the first",
        );
    }
  }
  return out;
}
export const meaning = (c: Input) => {
  const { key: _key, ...rest } = normalise(c);
  return JSON.stringify(rest);
};
/** Pure transition. Never mutates its input; throws to refuse. */
export function transition(
  before: State,
  input: Input,
  actor: string,
  world: Conditions,
): State {
  authorise(input.action, actor);
  const c = normalise(input);
  if (c.version !== before.version)
    throw new ConflictException(
      `Campaign changed: it is at version ${before.version}, the command was based on ${c.version}`,
    );
  const refuse = (why: string): never => {
    throw new ConflictException("Action unavailable: " + why);
  };
  const state = structuredClone(before);
  const { phase } = before;
  if (c.action === "plan") {
    if (phase !== "Draft") refuse("the network is already locked");
    state.sites = scorePlan(world.catalogue, c.sites!, (s) =>
      forecast(s, world.model),
    ).sites;
  } else if (c.action === "lock") {
    if (phase !== "Draft") refuse("the network is already locked");
    if (!state.sites.length) refuse("save a plan before locking");
    state.phase = "Live";
  } else if (c.action === "report") {
    if (phase !== "Live")
      refuse(`observations need a Live campaign, this one is ${phase}`);
    if (!state.sites.includes(c.station!))
      throw new BadRequestException(c.station + " is not deployed");
    const expected =
      (state.reports.find((r) => r.station === c.station)?.revision ?? 0) + 1;
    if (c.revision !== expected)
      throw new ConflictException(
        `Revision conflict: ${c.station} expects revision ${expected}`,
      );
    state.reports = state.reports.filter((r) => r.station !== c.station);
    state.reports.push({
      station: c.station!,
      kind: c.kind!,
      revision: c.revision!,
      ...(c.kind === "HIT" ? { start: c.start, end: c.end } : {}),
    });
  } else {
    if (phase !== "Live")
      refuse(`only a Live campaign can be sealed, this one is ${phase}`);
    const pending = state.sites.filter(
      (id) => !state.reports.some((r) => r.station === id),
    );
    if (pending.length) refuse("still waiting for " + pending.join(", "));
    state.phase = "Sealed";
  }
  state.version++;
  return state;
}
export function present(s: State, world: Conditions) {
  const { catalogue, model } = world;
  const posterior = rank(catalogue, s.reports);
  return {
    ...s,
    conditions: world.id,
    catalogue: world.catalogueId,
    model: world.modelId,
    plan: s.sites.length
      ? scorePlan(catalogue, s.sites, (x) => forecast(x, model))
      : null,
    pending: s.sites.filter((id) => !s.reports.some((r) => r.station === id)),
    effective: s.reports.map((r) => {
      const clock = catalogue.stations.find((x) => x.id === r.station)!.clock;
      return { ...r, clock, network: toNetwork(r, clock) };
    }),
    posterior,
    ...judge(posterior, s.reports),
    twins: twins(catalogue, s.sites),
  };
}
export type View = ReturnType<typeof present>;
