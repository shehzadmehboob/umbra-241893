import React, { useState } from "react";
import { useRemote } from "../hooks/useRemote";
import { pct } from "../lib/format";
const label = {
  constant: "Constant",
  logit: "Logistic",
  table: "Cloud table",
};
export function Reliability({ world, campaign }) {
  const [by, set] = useState("");
  const [kind, value] = by.split("=");
  const { data, error } = useRemote(
    `api/forecast?campaign=${campaign}${by ? `&${kind}=${encodeURIComponent(value)}` : ""}`,
  );
  const zones = [...new Set(world.stations.map((s) => s.zone))].sort();
  const active = data?.models.find((m) => m.kind === data.operational);
  return (
    <>
      <label className="field">
        Nights 91 to 120 for
        <select value={by} onChange={(e) => set(e.target.value)}>
          <option value="">every station</option>
          {zones.map((z) => (
            <option key={z} value={"zone=" + z}>
              zone {z}
            </option>
          ))}
          {world.stations.map((s) => (
            <option key={s.id} value={"station=" + s.id}>
              {s.id}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error.message}</p>}
      {data && (
        <div className="row">
          <div className="col-lg-5">
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th className="n">Nights</th>
                  <th className="n">Brier</th>
                  <th className="n">Usable</th>
                </tr>
              </thead>
              <tbody>
                {data.models.map((m) => (
                  <tr key={m.kind}>
                    <th scope="row">
                      {label[m.kind]}
                      {m.kind === data.operational && " (in use)"}
                    </th>
                    <td className="n">{m.n}</td>
                    <td className="n">{m.brier?.toFixed(4) ?? "none"}</td>
                    <td className="n">
                      {m.usable === null ? "none" : pct(m.usable)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">
              Lower Brier is better. Below about 50 nights, treat a band as
              suggestive only.
            </p>
          </div>
          <div className="col-lg-7">
            <table>
              <thead>
                <tr>
                  <th>Forecast band, {label[active.kind].toLowerCase()}</th>
                  <th className="n">Nights</th>
                  <th className="n">Mean forecast</th>
                  <th className="n">Actually usable</th>
                </tr>
              </thead>
              <tbody>
                {active.bands.map((b) => (
                  <tr key={b.lower}>
                    <th scope="row">
                      {pct(b.lower, 0)} to {pct(b.upper, 0)}
                    </th>
                    <td className="n">{b.n || "no nights"}</td>
                    <td className="n">{b.n ? pct(b.predicted) : ""}</td>
                    <td className="n">{b.n ? pct(b.observed) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="hint">
        Model {world.ids.model}, catalogue {world.ids.catalogue}. Trained on
        synthetic nights; it forecasts usable sky, never a disappearance.
      </p>
    </>
  );
}
