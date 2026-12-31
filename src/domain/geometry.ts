import { Body, Station } from "./types";
type Place = Pick<Station, "x" | "y">;
type Disk = Pick<Body, "centre" | "radius">;
/** Half-length of the path through the disk, or null when d >= R. */
export function halfPath(s: Place, h: Disk) {
  const d = Math.abs(s.y - h.centre);
  if (d >= h.radius) return null;
  // (R-d)(R+d) keeps precision for grazing paths where R*R - d*d cancels.
  return Math.sqrt((h.radius - d) * (h.radius + d));
}
/** Math.round already sends exact halves towards +infinity; `+ 0` drops -0. */
const nearest = (ms: number) => Math.round(ms) + 0;
export function chord(s: Place, h: Disk, v: number) {
  const half = halfPath(s, h);
  if (half === null) return null;
  return {
    start: nearest((1000 * (s.x - half)) / v),
    end: nearest((1000 * (s.x + half)) / v),
  };
}
/** Unrounded duration in milliseconds, for scientific display. */
export function duration(s: Place, h: Disk, v: number) {
  const half = halfPath(s, h);
  return half === null ? null : (2000 * half) / v;
}
