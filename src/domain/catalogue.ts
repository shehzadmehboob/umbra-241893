import { createHash } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import { Conditions, Model, Sky } from "./types";

const canonical = (v: unknown): string =>
  Array.isArray(v)
    ? "[" + v.map(canonical).join(",") + "]"
    : v && typeof v === "object"
      ? "{" +
        Object.keys(v)
          .sort()
          .map(
            (k) =>
              JSON.stringify(k) +
              ":" +
              canonical((v as Record<string, unknown>)[k]),
          )
          .join(",") +
        "}"
      : JSON.stringify(v);
export const digest = (v: unknown) =>
  createHash("sha256").update(canonical(v)).digest("hex").slice(0, 16);

/** Returns every problem in plain language; an empty list means admissible. */
export function problems(input: unknown): string[] {
  const out: string[] = [];
  const w = input as Sky;
  if (!w || typeof w !== "object") return ["The catalogue is not an object"];
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const need = (ok: boolean, text: string) => void (ok || out.push(text));
  need(num(w.speed) && w.speed > 0, "speed must be a positive number");
  need(num(w.budget) && w.budget > 0, "budget must be a positive number");
  need(
    Number.isInteger(w.limit) && w.limit >= 1 && w.limit <= 6,
    "limit must be a whole number from 1 to 6",
  );
  const stations = Array.isArray(w.stations) ? w.stations : [];
  const disks = Array.isArray(w.hypotheses) ? w.hypotheses : [];
  need(
    stations.length >= 6 && stations.length <= 18,
    `stations: expected 6 to 18, found ${stations.length}`,
  );
  need(
    disks.length >= 3 && disks.length <= 10,
    `hypotheses: expected 3 to 10, found ${disks.length}`,
  );
  const ident = (list: { id: string }[], what: string) => {
    const seen = new Set<string>();
    list.forEach((s, i) => {
      const id = s?.id;
      need(
        typeof id === "string" &&
          /^[\x21-\x7e]([\x20-\x7e]{0,38}[\x21-\x7e])?$/.test(id) &&
          !id.includes(","),
        `${what} ${i + 1}: identifier must be 1 to 40 printable ASCII characters without commas`,
      );
      need(!seen.has(id), `${what} ${id}: duplicate identifier`);
      seen.add(id);
    });
  };
  ident(stations, "station");
  ident(disks, "candidate");
  for (const s of stations) {
    if (!s) continue;
    for (const k of ["x", "y"] as const)
      need(num(s[k]), `station ${s.id}: ${k} must be a finite number`);
    need(
      Number.isInteger(s.clock),
      `station ${s.id}: clock must be a whole number of milliseconds`,
    );
    need(
      num(s.cost) && s.cost > 0,
      `station ${s.id}: cost must be greater than zero`,
    );
    need(
      typeof s.zone === "string" && s.zone.length > 0,
      `station ${s.id}: zone is missing`,
    );
    for (const k of ["cloud", "humidity"] as const)
      need(
        num(s[k]) && s[k] >= 0 && s[k] <= 100,
        `station ${s.id}: ${k} must be between 0 and 100 percent`,
      );
    need(
      num(s.wind) && s.wind >= 0,
      `station ${s.id}: wind must be zero or more metres per second`,
    );
  }
  for (const h of disks) {
    if (!h) continue;
    need(num(h.centre), `candidate ${h.id}: centre must be a finite number`);
    need(
      num(h.radius) && h.radius > 0,
      `candidate ${h.id}: radius must be greater than zero`,
    );
    need(
      num(h.weight) && h.weight > 0,
      `candidate ${h.id}: weight must be greater than zero`,
    );
  }
  need(
    Number.isFinite(disks.reduce((n, h) => n + (h?.weight ?? 0), 0)),
    "candidate weights: their sum is not finite",
  );
  if (!out.length)
    need(
      stations.some((s) => s.cost <= w.budget),
      "no single station is affordable within the budget",
    );
  return out;
}
export function admit(input: unknown): Sky {
  const list = problems(input);
  if (list.length)
    throw new BadRequestException("Catalogue rejected: " + list.join("; "));
  return input as Sky;
}
export function conditions(catalogue: Sky, model: Model): Conditions {
  const catalogueId = digest(catalogue);
  const modelId = model.version + "@" + digest(model).slice(0, 8);
  return {
    id: digest([catalogueId, modelId]),
    catalogueId,
    modelId,
    catalogue,
    model,
  };
}
