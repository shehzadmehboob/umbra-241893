export const pct = (n, d = 1) => (100 * n).toFixed(d) + "%";
export const score = (n) => n.toFixed(6);
export const signed = (n, d = 6) =>
  (n > 0 ? "+" : n < 0 ? "\u2212" : "") + Math.abs(n).toFixed(d);
export const ms = (n) =>
  (n < 0 ? "\u2212" : "") + Math.abs(n).toLocaleString("en-GB") + " ms";
export const km = (n) => (n < 0 ? "\u2212" : "") + Math.abs(n) + " km";
export const signal = {
  HIT: "Disappeared",
  MISS: "Stayed visible",
  CLOUD: "Clouded out",
};
export const same = (a, b) =>
  a.length === b.length && a.every((s) => b.includes(s));
export const names = (list) => (list.length ? list.join(", ") : "none");
