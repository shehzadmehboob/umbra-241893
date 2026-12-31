import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  ArrayMaxSize,
  IsArray,
  Min,
  Max,
  Length,
} from "class-validator";
import { sky, evaluate, infer, Report } from "./sky";
export class Command {
  @Matches(/^[A-Za-z0-9_-]{1,80}$/) key!: string;
  @IsInt() @Min(0) version!: number;
  @IsIn(["plan", "lock", "report", "seal"]) action!: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  sites?: string[];
  @IsOptional() @IsString() station?: string;
  @IsOptional() @IsIn(["HIT", "MISS", "CLOUD"]) kind?: Report["kind"];
  @IsOptional() @IsInt() @Min(1) revision?: number;
  @IsOptional() @IsInt() @Min(-60000) @Max(60000) start?: number;
  @IsOptional() @IsInt() @Min(-60000) @Max(60000) end?: number;
}
export class Login {
  @IsIn(["director", "observer", "analyst"]) name!: string;
  @IsString() @Length(8, 120) password!: string;
}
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
export function decide(before: State, c: Command, actor: string): State {
  if (actor !== (c.action === "report" ? "observer" : "director"))
    throw new ForbiddenException();
  if (c.version !== before.version)
    throw new ConflictException("Campaign changed");
  const state = structuredClone(before);
  if (c.action === "plan" && state.phase === "Draft") {
    state.sites = evaluate(sky, c.sites ?? []).sites;
  } else if (
    c.action === "lock" &&
    state.sites.length &&
    state.phase === "Draft"
  ) {
    state.phase = "Live";
  } else if (c.action === "report" && state.phase === "Live") {
    if (
      !c.station ||
      !state.sites.includes(c.station) ||
      !c.kind ||
      !c.revision
    )
      throw new BadRequestException("Invalid observation");
    if (
      c.kind === "HIT" &&
      (c.start == null || c.end == null || c.end < c.start)
    )
      throw new BadRequestException("Invalid contacts");
    const prior = state.reports.find((r) => r.station === c.station);
    if (prior && prior.revision > c.revision)
      throw new ConflictException("Revision conflict");
    state.reports = state.reports.filter((r) => r.station !== c.station);
    state.reports.push({
      station: c.station,
      kind: c.kind,
      revision: c.revision,
      start: c.start,
      end: c.end,
    });
  } else if (
    c.action === "seal" &&
    state.phase === "Live" &&
    state.reports.length
  ) {
    state.phase = "Sealed";
  } else throw new ConflictException("Action unavailable");
  state.version++;
  return state;
}
export function view(s: State) {
  return {
    ...s,
    plan: s.sites.length ? evaluate(sky, s.sites) : null,
    posterior: infer(sky, s.reports),
  };
}
