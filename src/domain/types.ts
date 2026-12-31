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
export type Kind = "logit" | "constant" | "table";
export type Model = {
  version: string;
  w: number[];
  scale?: { cloud: number; humidity: number; wind: number };
  selected?: Kind;
  constant?: number;
  table?: { width: number; values: number[] };
  brier?: number;
  [extra: string]: unknown;
};
/** Everything that must stay fixed for a campaign to remain reproducible. */
export type Conditions = {
  id: string;
  catalogueId: string;
  modelId: string;
  catalogue: Sky;
  model: Model;
};
/** ASCII ordering. localeCompare depends on the host locale, so avoid it. */
export const ascii = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
