import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  PipeTransform,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { register } from "prom-client";
import { duration, chord } from "../domain/geometry";
import { forecast, measure } from "../domain/forecast";
import { judge, nextSites, rank } from "../domain/inference";
import { greedyPlan, planDelta } from "../domain/planning";
import { statement, account } from "../domain/publication";
import { Conditions, Kind } from "../domain/types";
import { db } from "../persistence/database";
import { Ledger } from "../persistence/ledger";
import { instance, release } from "../platform/runtime";
import { evaluate, forecaster, read, search } from "../sky";
import { Command, Login } from "./dto";
import { Allow, Call, Role, SessionGuard, signIn } from "./session";

const named = /^[a-z0-9-]{1,40}$/;
class CampaignName implements PipeTransform {
  transform(v: unknown) {
    if (typeof v !== "string" || !named.test(v))
      throw new BadRequestException(
        "A campaign name is 1 to 40 lowercase letters, digits or hyphens",
      );
    return v;
  }
}
const text = (v: unknown, what: string) => {
  if (v === undefined) return "";
  if (typeof v !== "string") throw new BadRequestException("Repeated " + what);
  return v;
};
const list = (v: unknown, what: string) =>
  text(v, what).split(",").filter(Boolean);
const version = (v: unknown) => {
  if (v === undefined) return undefined;
  if (typeof v !== "string" || !/^\d{1,9}$/.test(v))
    throw new BadRequestException("A version is a whole number from zero");
  return Number(v);
};
const model = (v: unknown): Kind | undefined => {
  const k = text(v, "model");
  if (!k) return undefined;
  if (!["logit", "constant", "table"].includes(k))
    throw new BadRequestException("Unknown forecast " + k);
  return k as Kind;
};
const present = (w: Conditions, ids: string[]) => {
  const missing = ids.find(
    (id) => !w.catalogue.stations.some((s) => s.id === id),
  );
  if (missing)
    throw new BadRequestException(`${missing} is not in the catalogue`);
  return ids;
};
let archive: any[] | undefined;

@Controller()
export class PublicController {
  @Get("health") async health() {
    await db.query("SELECT 1");
    return { ok: true, node: instance, release };
  }
  @Get("metrics")
  @Header("Content-Type", "text/plain; version=0.0.4")
  metrics() {
    return register.metrics();
  }
  @Post("login") login(@Body() input: Login) {
    return signIn(input.name as Role, input.password);
  }
}

@Controller("api")
@UseGuards(SessionGuard)
export class ConsoleController {
  constructor(private readonly ledger: Ledger) {}
  private world(campaign: unknown) {
    const id = text(campaign, "campaign");
    return this.ledger.conditions(
      id ? new CampaignName().transform(id) : undefined,
    );
  }
  @Get("sky") async catalogue(@Query("campaign") campaign?: string) {
    const w = await this.world(campaign);
    const { catalogue: sky } = w;
    return {
      ...sky,
      model: w.model,
      ids: {
        conditions: w.id,
        catalogue: w.catalogueId,
        model: w.modelId,
        release,
      },
      stations: sky.stations.map((s) => ({
        ...s,
        p: forecast(s, w.model),
        predictions: sky.hypotheses.map((h) => chord(s, h, sky.speed)),
        durations: sky.hypotheses.map((h) => duration(s, h, sky.speed)),
      })),
    };
  }
  @Get("search") @Allow("director", "analyst") async solve(
    @Query("exclude") exclude?: string,
    @Query("campaign") campaign?: string,
    @Query("model") kind?: string,
  ) {
    const w = await this.world(campaign);
    return search(
      w.catalogue,
      present(w, list(exclude, "exclude")),
      forecaster(w.model, model(kind)),
    );
  }
  @Get("score") @Allow("director", "analyst") async score(
    @Query("sites") sites?: string,
    @Query("campaign") campaign?: string,
    @Query("model") kind?: string,
  ) {
    const w = await this.world(campaign);
    return evaluate(
      w.catalogue,
      list(sites, "sites"),
      forecaster(w.model, model(kind)),
    );
  }
  /** Every what-if the director may ask. Reads only; nothing is committed. */
  @Get("compare") @Allow("director", "analyst") async plans(
    @Query("exclude") exclude?: string,
    @Query("extra") extra?: string,
    @Query("campaign") campaign?: string,
  ) {
    const w = await this.world(campaign);
    const added = text(extra, "extra") || "0";
    if (!["0", "1"].includes(added))
      throw new BadRequestException("Invalid budget adjustment");
    const out = present(w, list(exclude, "exclude"));
    const q = forecaster(w.model);
    const world = {
      ...w.catalogue,
      budget: w.catalogue.budget + Number(added),
    };
    const original = search(w.catalogue, [], q);
    const optimum = search(world, out, q);
    const greedy = greedyPlan(world, out, q);
    const seventy = greedyPlan(world, out, q, 0.7);
    const flat = search(world, out, forecaster(w.model, "constant"));
    return {
      budget: world.budget,
      excluded: out,
      original,
      optimum,
      change: planDelta(original, optimum),
      greedy: greedy.plan,
      difference: optimum.score - greedy.plan!.score,
      greedyChange: planDelta(greedy.plan!, optimum),
      seventy: {
        qualifying: seventy.qualifying,
        plan: seventy.plan,
        note: seventy.plan
          ? `${seventy.qualifying.length} sites exceed 70%; the decreasing-forecast rule keeps ${seventy.plan.sites.length} of them`
          : "No site exceeds 70%, so this policy makes no deployment",
        change: seventy.plan && planDelta(seventy.plan, optimum),
      },
      constant: {
        sites: flat.sites,
        cost: flat.cost,
        score: evaluate(world, flat.sites, q).score,
        same: flat.sites.join() === optimum.sites.join(),
      },
    };
  }
  @Get("forecast") async reliability(
    @Query("station") station?: string,
    @Query("zone") zone?: string,
    @Query("campaign") campaign?: string,
  ) {
    const w = await this.world(campaign);
    const s = text(station, "station"),
      z = text(zone, "zone");
    archive ??= read("nights") as any[];
    const ids = w.catalogue.stations
      .filter((x) => (!s || x.id === s) && (!z || x.zone === z))
      .map((x) => x.id);
    const rows = archive.filter((r) => r.night > 90 && ids.includes(r.id));
    const kinds: Kind[] = ["constant", "logit", "table"];
    return {
      model: w.modelId,
      operational: w.model.selected ?? "logit",
      nights: [91, 120],
      models: kinds.map((k) => ({
        kind: k,
        ...measure(rows, (r) => forecast(r, w.model, k)),
      })),
    };
  }
  @Get("night/:id") async state(
    @Param("id", CampaignName) id: string,
    @Res({ passthrough: true }) res: Response,
    @Query("at") at?: string,
  ) {
    const { value, source } = await this.ledger.read(id, version(at));
    res.setHeader("X-Read-Source", source);
    return value;
  }
  @Get("night/:id/events") events(@Param("id", CampaignName) id: string) {
    return this.ledger.events(id);
  }
  /** A temporary comparison: the sealed record is only ever read. */
  @Get("night/:id/review") async review(
    @Param("id", CampaignName) id: string,
    @Query("omit") omit?: string,
    @Query("at") at?: string,
    @Query("clouded") clouded?: string,
  ) {
    const { value: s } = await this.ledger.read(id, version(at));
    const { catalogue, model } = await this.ledger.conditions(id);
    const without = text(omit, "omit");
    if (without && !s.reports.some((r) => r.station === without))
      throw new BadRequestException(`${without} has no reading to remove`);
    const reports = s.reports
      .filter((r) => r.station !== without)
      .map((r) =>
        clouded === "all"
          ? { station: r.station, kind: "CLOUD" as const, revision: r.revision }
          : r,
      );
    const ranking = rank(catalogue, reports);
    const q = (x: (typeof catalogue.stations)[number]) => forecast(x, model);
    return {
      version: s.version,
      preview: !!without || clouded === "all",
      ranking,
      ...judge(ranking, reports),
      official: { verdict: s.verdict, leader: s.posterior[0].id },
      changed: s.verdict !== judge(ranking, reports).verdict,
      next: nextSites(
        catalogue,
        ranking,
        reports.filter((r) => r.kind !== "CLOUD").map((r) => r.station),
        q,
      ).slice(0, 3),
    };
  }
  @Get("night/:id/publication") async publication(
    @Param("id", CampaignName) id: string,
    @Query("at") at?: string,
  ) {
    const { value } = await this.ledger.read(id, version(at));
    const { catalogue } = await this.ledger.conditions(id);
    return {
      campaign: id,
      release,
      statement: statement(id, value),
      account: account(value, catalogue),
      view: value,
    };
  }
  @Get("night/:id/export") @Allow("director", "analyst") dossier(
    @Param("id", CampaignName) id: string,
    @Query("at") at?: string,
  ) {
    return this.ledger.dossier(id, version(at));
  }
  @Post("night/:id") async command(
    @Param("id", CampaignName) id: string,
    @Body() c: Command,
    @Req() req: Call,
    @Res({ passthrough: true }) res: Response,
  ) {
    Object.assign(res.locals, { campaign: id, key: c.key, action: c.action });
    const { state, replayed } = await this.ledger.apply(
      id,
      c,
      req.actor,
      req.request,
    );
    res.locals.version = state.version;
    res.locals.outcome = replayed ? "replayed" : "accepted";
    res.setHeader("X-Replayed", String(replayed));
    return state;
  }
}
