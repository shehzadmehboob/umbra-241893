import React from "react";
import { names, score, signed } from "../lib/format";
export function delta(from, to) {
  return to.pairs
    .map((p, i) => ({
      ...p,
      before: from?.pairs[i].gain ?? 0,
      change: p.gain - (from?.pairs[i].gain ?? 0),
    }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}
/** Saved plan and preview, side by side, with the difference in words. */
export function SideBySide({ saved, preview, locked, budget }) {
  const added = preview?.sites.filter((s) => !saved?.sites.includes(s)) ?? [];
  const gone = saved?.sites.filter((s) => !preview?.sites.includes(s)) ?? [];
  const Column = ({ title, plan, empty }) => (
    <div className="col-6">
      <h3>{title}</h3>
      {plan ? (
        <>
          <p className="big">{score(plan.score)}</p>
          <p>
            {plan.cost} credits, {budget - plan.cost} unused
          </p>
          <p>{names(plan.sites)}</p>
        </>
      ) : (
        <p>{empty}</p>
      )}
    </div>
  );
  return (
    <div>
      <div className="row">
        <Column
          title={locked ? "Locked network" : "Saved plan"}
          plan={saved}
          empty="Nothing saved yet"
        />
        <Column
          title="Preview, not saved"
          plan={preview}
          empty="Same as the saved plan"
        />
      </div>
      {preview && saved && (
        <p className="sentence">
          The preview {preview.score >= saved.score ? "gains" : "loses"}{" "}
          {score(Math.abs(preview.score - saved.score))} in score for{" "}
          {signed(preview.cost - saved.cost, 0) || 0} credits. It adds{" "}
          {names(added)} and drops {names(gone)}.
        </p>
      )}
    </div>
  );
}
export function Pairs({ from, to }) {
  return (
    <div className="table-responsive">
      <table>
        <thead>
          <tr>
            <th>Pair</th>
            <th>Told apart by</th>
            <th>Best chance per zone</th>
            <th className="n">Contribution</th>
            {from && <th className="n">Change</th>}
          </tr>
        </thead>
        <tbody>
          {delta(from, to).map((p) => (
            <tr key={p.left + p.right}>
              <th scope="row">
                {p.left} or {p.right}
              </th>
              <td>{names(p.sites)}</td>
              <td>
                {p.zones
                  .map((z) => `${z.zone} ${(100 * z.q).toFixed(1)}%`)
                  .join(", ") || "none"}
              </td>
              <td className="n">{score(p.gain)}</td>
              {from && <td className="n">{signed(p.change)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
