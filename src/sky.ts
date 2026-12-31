/**
 * Stable entry point kept from the starter. Signatures and return shapes used
 * by the original scripts and tests are preserved; the rules live in domain/.
 */
import { readFileSync } from "node:fs";
import { admit, conditions } from "./domain/catalogue";
import { forecast } from "./domain/forecast";
import { rank } from "./domain/inference";
import { scorePlan, searchPlans } from "./domain/planning";
import { BadRequestException } from "@nestjs/common";
import { Kind, Model, Report, Sky, Station } from "./domain/types";
export * from "./domain/types";
export { chord, duration } from "./domain/geometry";
export const read = (name: string) =>
  JSON.parse(readFileSync("data/" + name + ".json", "utf8"));
export const sky: Sky = admit(
  process.env.SKY_FILE
    ? JSON.parse(readFileSync(process.env.SKY_FILE, "utf8"))
    : read("sky"),
);
export const model: Model = read("model");
export const current = conditions(sky, model);
export const probability = (s: Station) => forecast(s, model);
export const forecaster =
  (m: Model = model, kind?: Kind) =>
  (s: Station) =>
    forecast(s, m, kind);
export const evaluate = (world: Sky, ids: string[], q = forecaster()) =>
  scorePlan(world, ids, q);
export function search(world: Sky, excluded: string[] = [], q = forecaster()) {
  const best = searchPlans(world, excluded, q);
  if (!best)
    throw new BadRequestException(
      "No deployment: the exclusions leave no affordable station",
    );
  return best;
}
export const infer = (world: Sky, reports: Report[]) => rank(world, reports);
