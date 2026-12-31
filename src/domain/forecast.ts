import { BadRequestException } from "@nestjs/common";
import { Kind, Model, Station } from "./types";
type Weather = Pick<Station, "cloud" | "humidity" | "wind"> & { id?: string };

export const features = ["cloud", "humidity", "wind"] as const;
/** The divisors used in training. Serving must use the same ones. */
export const defaultScale = { cloud: 100, humidity: 100, wind: 25 };

export function checkWeather(s: Weather) {
  for (const k of features) {
    const v = s[k];
    if (
      typeof v !== "number" ||
      !Number.isFinite(v) ||
      v < 0 ||
      (k !== "wind" && v > 100)
    )
      throw new BadRequestException(
        `Station ${s.id ?? "unknown"}: ${k} reading is absent or invalid`,
      );
  }
}
/** Probability of a usable sky. Says nothing about a disappearance. */
export function forecast(
  s: Weather,
  model: Model,
  kind: Kind = model.selected ?? "logit",
): number {
  checkWeather(s);
  if (kind === "constant" && model.constant !== undefined)
    return model.constant;
  if (kind === "table" && model.table) {
    const { width, values } = model.table;
    return values[Math.min(values.length - 1, Math.floor(s.cloud / width))];
  }
  if (kind !== "logit")
    throw new BadRequestException("This model has no " + kind + " forecast");
  const scale = model.scale ?? defaultScale;
  const z = features.reduce(
    (sum, k, i) => sum + model.w[i + 1] * (s[k] / scale[k]),
    model.w[0],
  );
  return 1 / (1 + Math.exp(-z));
}
export type ArchiveRow = Weather & {
  night: number;
  id: string;
  usable: number;
};
/** Brier score and five equal-width reliability bands; 1 sits in the last. */
export function measure(
  rows: ArchiveRow[],
  predict: (r: ArchiveRow) => number,
) {
  const bands = Array.from({ length: 5 }, () => ({ n: 0, p: 0, y: 0 }));
  let loss = 0,
    usable = 0;
  for (const r of rows) {
    const q = predict(r);
    const b = bands[Math.min(4, Math.floor(q * 5))];
    b.n++;
    b.p += q;
    b.y += r.usable;
    loss += (q - r.usable) ** 2;
    usable += r.usable;
  }
  const n = rows.length;
  return {
    n,
    brier: n ? loss / n : null,
    usable: n ? usable / n : null,
    bands: bands.map((b, i) => ({
      lower: i / 5,
      upper: (i + 1) / 5,
      n: b.n,
      predicted: b.n ? b.p / b.n : null,
      observed: b.n ? b.y / b.n : null,
    })),
  };
}
