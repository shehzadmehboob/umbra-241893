import { View } from "./campaign";
import { Sky } from "./types";
const pct = (n: number) => (100 * n).toFixed(1) + "%";
/** The words Umbra is willing to issue. Never a bare radius. */
export function statement(id: string, v: View) {
  const [lead, next] = v.posterior;
  const scope = `Umbra compared ${v.posterior.length} candidate shadows chosen before the event; it did not measure the asteroid directly.`;
  if (v.supported)
    return `Campaign ${id}, version ${v.version}: ${v.clear} stations with clear readings support candidate ${lead.id} at ${pct(lead.p)}, a disk of radius ${lead.radius} km centred at y = ${lead.centre} km. The next candidate, ${next.id}, holds ${pct(next.p)}. ${scope} The radius is a property of the best-supported candidate, not a measured size.`;
  return `Campaign ${id}, version ${v.version}: the evidence is inconclusive. ${v.clear} station${v.clear === 1 ? "" : "s"} supplied clear readings and the leading candidate, ${lead.id}, holds ${pct(lead.p)}; a supported result needs two clear stations and at least 80%. ${scope} No radius should be quoted.`;
}
/** How each reading moved the leader against its closest rival. */
export function account(v: View, world: Sky) {
  const [lead, rival] = v.posterior;
  return v.reports.map((r) => {
    const a = lead.factors.find((f) => f.station === r.station)!;
    const b = rival.factors.find((f) => f.station === r.station)!;
    const shift = a.logLikelihood - b.logLikelihood;
    const zone = world.stations.find((s) => s.id === r.station)!.zone;
    const effect =
      r.kind === "CLOUD"
        ? "carries no evidence"
        : Math.abs(shift) < 1e-9
          ? `does not separate ${lead.id} from ${rival.id}`
          : shift > 0
            ? `supports ${lead.id} over ${rival.id}`
            : `weakens ${lead.id} against ${rival.id}`;
    return {
      station: r.station,
      zone,
      kind: r.kind,
      revision: r.revision,
      logRatio: shift,
      text: `${r.station} (${r.kind}, revision ${r.revision}) ${effect}.`,
    };
  });
}
