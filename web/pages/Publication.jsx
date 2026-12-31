import React from "react";
import { Link } from "react-router-dom";
import { Chords } from "../components/Sky";
import { useRemote } from "../hooks/useRemote";
import { pct, signal } from "../lib/format";
import { useCampaign } from "../state/campaign";
export function Publication() {
  const { id, at, night, world } = useCampaign();
  const { data, error } = useRemote(
    `api/night/${id}/publication?at=${night.version}`,
  );
  if (error) return <p role="alert">{error.message}</p>;
  if (!data) return <p role="status">Preparing the publication</p>;
  const v = data.view;
  const lead = v.posterior[0];
  return (
    <main className="paper">
      <p className="screen-only acts">
        <button onClick={() => window.print()}>Print</button>
        <Link
          className="btnlike"
          to={`/c/${id}/reconstruct${at !== null ? "?at=" + at : ""}`}
        >
          Back to the evidence
        </Link>
      </p>
      <h1>{v.supported ? `${lead.id} is supported` : "Inconclusive"}</h1>
      <p className="lead">{data.statement}</p>
      {v.phase !== "Sealed" && (
        <p className="sentence">
          Provisional: this campaign is {v.phase}, not sealed.
        </p>
      )}
      {v.sites.length > 0 && (
        <Chords world={world} night={v} candidate={lead} />
      )}
      <div className="row gy-5 gx-lg-5">
        <section className="col-md-7">
          <h2>What was observed</h2>
          <table>
            <thead>
              <tr>
                <th>Station</th>
                <th>Reading</th>
                <th>Network time, ms</th>
              </tr>
            </thead>
            <tbody>
              {v.effective.map((r) => (
                <tr key={r.station}>
                  <th scope="row">{r.station}</th>
                  <td>
                    {signal[r.kind]}, revision {r.revision}
                  </td>
                  <td>
                    {r.network ? `${r.network.start} to ${r.network.end}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="account">
            {data.account.map((a) => (
              <li key={a.station}>{a.text}</li>
            ))}
          </ul>
        </section>
        <section className="col-md-5">
          <h2>What remains uncertain</h2>
          <table>
            <thead>
              <tr>
                <th>Candidate</th>
                <th className="n">Centre, km</th>
                <th className="n">Radius, km</th>
                <th className="n">Probability</th>
              </tr>
            </thead>
            <tbody>
              {v.posterior.map((x) => (
                <tr key={x.id}>
                  <th scope="row">{x.id}</th>
                  <td className="n">{x.centre}</td>
                  <td className="n">{x.radius}</td>
                  <td className="n">
                    {x.p > 0 && x.p < 0.0001 ? "under 0.01%" : pct(x.p, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {v.twins.map((g) => (
            <p key={g.join()}>
              {g.join(" and ")} cannot be separated by these stations.
            </p>
          ))}
        </section>
      </div>
      <p className="hint">
        Campaign {id}, version {v.version}. Release {data.release}. Conditions{" "}
        {v.conditions}, catalogue {v.catalogue}, model {v.model}. All data is
        synthetic.
      </p>
    </main>
  );
}
