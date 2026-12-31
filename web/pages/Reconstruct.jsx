import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Chords } from "../components/Sky";
import { useRemote } from "../hooks/useRemote";
import { api } from "../lib/api";
import { ms, names, pct, signal } from "../lib/format";
import { useCampaign } from "../state/campaign";
import { useSession } from "../state/session";
const tiny = (n) => (n < 0.001 && n > 0 ? n.toExponential(2) : n.toFixed(4));
export function Reconstruct() {
  const { id, at, night, live, world, say } = useCampaign();
  const { role } = useSession();
  const [, setQuery] = useSearchParams();
  const [what, setWhat] = useState("");
  const [picked, pick] = useState(null);
  // Bound to a version, so a live update cannot disturb a comparison.
  const change =
    what === "*"
      ? "&clouded=all"
      : night.reports.some((r) => r.station === what)
        ? "&omit=" + encodeURIComponent(what)
        : "";
  const review = useRemote(
    `api/night/${id}/review?at=${night.version}${change}`,
  );
  const events = useRemote(`api/night/${id}/events?v=${live?.version ?? 0}`);
  const r = review.data;
  const ranking = r?.ranking ?? night.posterior;
  const h = ranking.find((x) => x.id === picked) ?? ranking[0];
  const conclusion = r ?? night;
  async function save() {
    try {
      const pack = await api(`api/night/${id}/export?at=${night.version}`);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = `${id}-v${night.version}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      say({ tone: "bad", text: e.message });
    }
  }
  return (
    <main>
      {r?.preview && (
        <p className="notice unsure" role="status">
          Temporary comparison{" "}
          {what === "*" ? "with every reading clouded" : `without ${what}`}. The
          official record still says {r.official.verdict}
          {r.changed
            ? ", so this changes the verdict."
            : ", and it holds."}{" "}
          <button onClick={() => setWhat("")}>Restore all readings</button>
        </p>
      )}
      <div className="row gy-5 gx-lg-5">
        <section className="col-lg-7">
          <h1>
            {conclusion.supported
              ? `${conclusion.verdict} is supported`
              : "Inconclusive"}
          </h1>
          <p className="lead">
            {ranking[0].id} leads with {pct(ranking[0].p)} from{" "}
            {conclusion.clear} clear{" "}
            {conclusion.clear === 1 ? "station" : "stations"}. Support needs 80%
            and two.
          </p>
          {night.sites.length ? (
            <>
              <Chords world={world} night={night} candidate={h} />
              <p className="hint">
                Readings in the frame of {h.id}. A heavy line is a measured
                disappearance; it should span the disk.
              </p>
            </>
          ) : (
            <p>No network is saved yet, so there is nothing to compare.</p>
          )}
        </section>
        <section className="col-lg-5">
          <h2>Candidates</h2>
          <ol className="ranking">
            {ranking.map((x) => (
              <li key={x.id}>
                <button aria-pressed={x.id === h.id} onClick={() => pick(x.id)}>
                  <b>{x.id}</b>
                  <span className="bar">
                    <i style={{ width: 100 * x.p + "%" }} />
                  </span>
                  <span className="n">{pct(x.p, 2)}</span>
                  <small>
                    centre {x.centre} km, radius {x.radius} km
                  </small>
                </button>
              </li>
            ))}
          </ol>
          {night.twins.map((g) => (
            <p key={g.join()} className="sentence">
              {g.join(" and ")} predict identical contacts at every deployed
              station. No reading here can separate them; only their priors do.
            </p>
          ))}
          {r && (
            <p className="sentence">
              Most informative next site:{" "}
              {r.next.map((n) => n.station).join(", then ") || "none left"}.
            </p>
          )}
        </section>
      </div>
      <section className="below">
        <h2>Readings against {h.id}</h2>
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Station</th>
                <th>Reading</th>
                <th>Corrected, network ms</th>
                <th>Predicted, network ms</th>
                <th className="n">Residuals</th>
                <th className="n">Factor</th>
                <th>Compare</th>
              </tr>
            </thead>
            <tbody>
              {night.sites.map((s) => {
                const e = night.effective.find((x) => x.station === s);
                const f = h.factors.find((x) => x.station === s);
                const i = world.hypotheses.findIndex((x) => x.id === h.id);
                const p = world.stations.find((x) => x.id === s).predictions[i];
                return (
                  <tr key={s} className={what === s ? "left-out" : ""}>
                    <th scope="row">{s}</th>
                    <td>
                      {e ? `${signal[e.kind]}, r${e.revision}` : "Pending"}
                    </td>
                    <td>
                      {e?.network
                        ? `${e.network.start} to ${e.network.end}`
                        : "none"}
                    </td>
                    <td>{p ? `${p.start} to ${p.end}` : "stays visible"}</td>
                    <td className="n">
                      {f?.residual ? `${f.residual.a}, ${f.residual.b}` : ""}
                    </td>
                    <td className="n">{f ? tiny(f.likelihood) : "1"}</td>
                    <td>
                      {e && (
                        <button
                          aria-pressed={what === s}
                          onClick={() => setWhat(what === s ? "" : s)}
                        >
                          {what === s ? "Put back" : "Remove"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {night.reports.length > 0 && what !== "*" && (
          <button className="mt-3" onClick={() => setWhat("*")}>
            Suppose every station was clouded out
          </button>
        )}
      </section>
      <section className="below">
        <h2>Decisions</h2>
        <p className="acts">
          {role !== "observer" && (
            <button onClick={save}>
              Export evidence at version {night.version}
            </button>
          )}
          <Link
            className="btnlike"
            to={`/c/${id}/publication${at !== null ? "?at=" + at : ""}`}
          >
            Open publication
          </Link>
        </p>
        {events.error && <p role="alert">{events.error.message}</p>}
        <ol className="journal">
          <li>
            <button
              aria-pressed={at === "0"}
              onClick={() => setQuery({ at: "0" })}
            >
              0
            </button>
            <span>Campaign opened</span>
          </li>
          {(events.data ?? []).map((e) => (
            <li key={e.version}>
              <button
                aria-label={"View version " + e.version}
                aria-pressed={at === String(e.version)}
                onClick={() => setQuery({ at: String(e.version) })}
              >
                {e.version}
              </button>
              <span>
                {describe(e)}
                <small>
                  {e.actor}, {e.at.slice(11, 19)} UTC
                </small>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
function describe({ command: c }) {
  if (c.action === "plan") return "Saved " + names(c.sites);
  if (c.action === "lock") return "Locked the network";
  if (c.action === "seal") return "Sealed the campaign";
  return `${c.station}: ${signal[c.kind].toLowerCase()}, revision ${c.revision}${c.kind === "HIT" ? `, ${ms(c.start)} to ${ms(c.end)} local` : ""}`;
}
