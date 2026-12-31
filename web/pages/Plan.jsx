import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Pairs, SideBySide } from "../components/Comparison";
import { Reliability } from "../components/Reliability";
import { Sky, Timeline } from "../components/Sky";
import { StationDetail } from "../components/StationDetail";
import { useRemote } from "../hooks/useRemote";
import { api } from "../lib/api";
import { km, names, pct, same, score, signed } from "../lib/format";
import { useCampaign } from "../state/campaign";
import { useSession } from "../state/session";
import { plan, toggled } from "../state/store";
export function Plan() {
  const { id, night, world, decide, busy, say } = useCampaign();
  const { role } = useSession();
  const send = useDispatch();
  const s = useSelector((x) => x.planning);
  const [time, setTime] = useState(0);
  const [examined, setExamined] = useState(null);
  const candidate = Math.min(s.candidate, world.hypotheses.length - 1);
  const may = role !== "observer";
  const saved = night.sites;
  const picked = (may && s.picks[id]) || saved;
  const dirty = !same(picked, saved);
  const locked = night.phase !== "Draft";
  const choose = (sites) => {
    setExamined(null);
    send(
      same(sites, saved) ? plan.drop(id) : plan.pick({ campaign: id, sites }),
    );
  };
  const cost = world.stations
    .filter((x) => picked.includes(x.id))
    .reduce((n, x) => n + x.cost, 0);
  const trouble =
    cost > world.budget
      ? `${cost} credits is over the budget of ${world.budget}`
      : picked.length > world.limit
        ? `${picked.length} stations is over the limit of ${world.limit}`
        : "";
  const preview = useRemote(
    may && dirty && picked.length && !trouble
      ? `api/score?campaign=${id}&sites=${encodeURIComponent([...picked].sort().join(","))}`
      : null,
    { wait: 150 },
  );
  const whatIf = useRemote(
    may
      ? `api/compare?campaign=${id}&extra=${s.extra}&exclude=${encodeURIComponent(s.excluded.join(","))}`
      : null,
  );
  const w = whatIf.data;
  async function recommend() {
    try {
      const best = await api(
        `api/search?campaign=${id}&exclude=${encodeURIComponent(s.excluded.join(","))}`,
      );
      choose(best.sites);
      setExamined(best.examined);
    } catch (e) {
      say({ tone: "bad", text: e.message });
    }
  }
  const shown = dirty ? preview.data : night.plan;
  const policies = w && [
    [
      s.excluded.length || s.extra
        ? "Best under these conditions"
        : "Best network",
      w.optimum,
    ],
    ...(s.excluded.length || s.extra
      ? [["Best with nothing changed", w.original]]
      : []),
    ["Clearest skies first", w.greedy],
    ["Every site above 70%", w.seventy.plan],
  ];
  return (
    <main>
      <div className="stage">
        <Sky
          world={world}
          candidate={candidate}
          time={time}
          picked={picked}
          saved={saved}
          locked={locked}
          excluded={s.excluded}
          focus={s.focus}
          onFocus={(x) => send(plan.focus(x))}
        />
        <div className="verdict">
          <p className="mode">
            {dirty
              ? "Previewing an unsaved selection"
              : locked
                ? "The locked network"
                : saved.length
                  ? "The saved plan"
                  : "No plan saved yet"}
          </p>
          <p className="huge">
            {shown ? score(shown.score) : "\u2013"}
            <small>separating power</small>
          </p>
          <p>
            {cost} of {world.budget} credits, {picked.length} of {world.limit}{" "}
            stations
          </p>
          {trouble && <p role="alert">{trouble}</p>}
          {preview.error && <p role="alert">{preview.error.message}</p>}
          {examined && (
            <p>Best of {examined.toLocaleString("en-GB")} feasible networks</p>
          )}
          {may && (
            <div className="acts">
              <button onClick={recommend}>Recommend</button>
              {dirty && (
                <button onClick={() => choose(saved)}>Back to saved</button>
              )}
              {role === "director" && !locked && (
                <>
                  <button
                    className="primary"
                    disabled={busy || !dirty || !!trouble || !picked.length}
                    onClick={async () =>
                      (await decide({ action: "plan", sites: picked })) &&
                      send(plan.drop(id))
                    }
                  >
                    Save plan
                  </button>
                  <button
                    disabled={busy || dirty || !saved.length}
                    onClick={() =>
                      window.confirm(
                        `Lock ${names(saved)}? This commits ${night.plan.cost} credits and cannot be undone.`,
                      ) && decide({ action: "lock" })
                    }
                  >
                    Lock network
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        <div className="inspect">
          <StationDetail
            world={world}
            night={night}
            id={s.focus}
            candidate={candidate}
          />
        </div>
      </div>
      <Timeline
        world={world}
        candidate={candidate}
        setCandidate={(i) => send(plan.candidate(i))}
        time={time}
        setTime={setTime}
      />
      <p className="legend">
        <i className="k on" /> selected <i className="k" /> not selected{" "}
        <i className="k ring" /> {locked ? "locked" : "saved"}{" "}
        <i className="k shade" /> path of {world.hypotheses[candidate].id},
        centre {km(world.hypotheses[candidate].centre)}, radius{" "}
        {world.hypotheses[candidate].radius} km
      </p>
      <div className="row gy-5 gx-lg-5 below">
        <section className="col-lg-6">
          <h2>Stations</h2>
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Zone</th>
                  <th className="n">Credits</th>
                  <th className="n">Usable sky</th>
                  <th>If {world.hypotheses[candidate].id}</th>
                  {may && <th>Set aside</th>}
                </tr>
              </thead>
              <tbody>
                {world.stations.map((x) => {
                  const p = x.predictions[candidate];
                  return (
                    <tr key={x.id} aria-selected={s.focus === x.id}>
                      <th scope="row">
                        <label>
                          {may && (
                            <input
                              type="checkbox"
                              checked={picked.includes(x.id)}
                              onChange={() => choose(toggled(picked, x.id))}
                            />
                          )}
                          {x.id}
                        </label>{" "}
                        {saved.includes(x.id) && (
                          <small>{locked ? "locked" : "saved"}</small>
                        )}
                      </th>
                      <td>{x.zone}</td>
                      <td className="n">{x.cost}</td>
                      <td className="n">{pct(x.p)}</td>
                      <td>
                        {p ? `${p.start} to ${p.end} ms` : "stays visible"}
                      </td>
                      {may && (
                        <td>
                          <input
                            type="checkbox"
                            aria-label={"Set aside " + x.id}
                            checked={s.excluded.includes(x.id)}
                            onChange={() => send(plan.exclude(x.id))}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className="col-lg-6">
          <h2>Before you commit</h2>
          <SideBySide
            saved={night.plan}
            preview={dirty ? preview.data : null}
            locked={locked}
            budget={world.budget}
          />
          {may && (
            <>
              <h2 className="mt-5">What if</h2>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={!!s.extra}
                  onChange={(e) => send(plan.extra(e.target.checked ? 1 : 0))}
                />
                One more credit
              </label>
              <p className="hint">
                {s.excluded.length
                  ? `Without ${names(s.excluded)}.`
                  : "Set a station aside in the list to plan without it."}{" "}
                Nothing here changes the campaign.
              </p>
              {whatIf.error && <p role="alert">{whatIf.error.message}</p>}
              {w && (
                <>
                  <table>
                    <thead>
                      <tr>
                        <th>Policy</th>
                        <th>Network</th>
                        <th className="n">Credits</th>
                        <th className="n">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {policies.map(([title, p]) => (
                        <tr key={title}>
                          <th scope="row">{title}</th>
                          <td>{p ? names(p.sites) : "makes no deployment"}</td>
                          <td className="n">{p?.cost}</td>
                          <td className="n">{p && score(p.score)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="sentence">
                    {w.change.pairs.length
                      ? `Against the original, the score changes by ${signed(w.change.score)}. The biggest move is ${w.change.pairs[0].left} or ${w.change.pairs[0].right}, ${signed(w.change.pairs[0].change)}: ${names(w.change.pairs[0].sitesBefore)} before, ${names(w.change.pairs[0].sitesAfter)} after.`
                      : "These conditions leave the best network unchanged."}{" "}
                    {w.seventy.note}. With the constant forecast the choice{" "}
                    {w.constant.same
                      ? "stays the same."
                      : `becomes ${names(w.constant.sites)}.`}
                  </p>
                </>
              )}
            </>
          )}
        </section>
      </div>
      {may && shown && (
        <details>
          <summary>Which candidate pairs this network separates</summary>
          <Pairs from={dirty ? night.plan : null} to={shown} />
        </details>
      )}
      {may && (
        <details>
          <summary>How far to trust the weather forecast</summary>
          <Reliability world={world} campaign={id} />
        </details>
      )}
    </main>
  );
}
