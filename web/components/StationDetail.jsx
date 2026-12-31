import React from "react";
import { km, ms, pct, signal } from "../lib/format";
/** Cost, weather, prediction and latest evidence for one site, together. */
export function StationDetail({ world, night, id, candidate }) {
  const i = world.stations.findIndex((s) => s.id === id);
  if (i < 0)
    return (
      <p className="hint">Choose a station on the map to see its details.</p>
    );
  const s = world.stations[i];
  const h = world.hypotheses[candidate];
  const p = s.predictions[candidate];
  const r = night.effective.find((x) => x.station === id);
  const evidence = r
    ? `${signal[r.kind]}, revision ${r.revision}`
    : night.sites.includes(id)
      ? night.phase === "Draft"
        ? "In the saved plan, not yet locked"
        : "Pending"
      : "Not deployed";
  return (
    <section className="detail" aria-live="polite" aria-label={s.id}>
      <h2>{s.id}</h2>
      <p className="big">
        {pct(s.p, 0)} <small>chance of usable sky</small>
      </p>
      <dl>
        <dt>Cost</dt>
        <dd>
          {s.cost} credits, zone {s.zone}
        </dd>
        <dt>Position</dt>
        <dd>
          x {km(s.x)}, y {km(s.y)}
        </dd>
        <dt>Weather</dt>
        <dd>
          cloud {s.cloud}%, humidity {s.humidity}%, wind {s.wind} m/s
        </dd>
        <dt>If {h.id}</dt>
        <dd>
          {p
            ? `dark from ${ms(p.start)} to ${ms(p.end)}, ${s.durations[candidate].toFixed(3)} ms`
            : "no disappearance"}
        </dd>
        <dt>Evidence</dt>
        <dd>
          {evidence}
          {r?.network &&
            `, ${ms(r.network.start)} to ${ms(r.network.end)} network time`}
        </dd>
      </dl>
    </section>
  );
}
