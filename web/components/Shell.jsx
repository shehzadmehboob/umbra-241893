import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { useCampaign } from "../state/campaign";
import { useSession } from "../state/session";
const hours = {
  plan: ["dusk", "Plan"],
  observe: ["night", "Observe"],
  reconstruct: ["dawn", "Reconstruct"],
};
export function Shell() {
  const c = useCampaign();
  const { role, signOut } = useSession();
  const go = useNavigate();
  const page = useLocation().pathname.split("/")[3];
  const [hour] = hours[page] ?? ["dawn"];
  const [name, setName] = useState(c.id);
  useEffect(() => setName(c.id), [c.id]);
  useEffect(() => {
    document.documentElement.dataset.hour = hour;
    document.title = `${c.id} | Umbra`;
  }, [hour, c.id]);
  const { night, live, world, at, error, worldError, notice, pending } = c;
  const lost = error || worldError;
  return (
    <div className="room container-fluid px-3 px-lg-5">
      <header className="d-flex flex-wrap align-items-center justify-content-between">
        <span className="mark">Umbra</span>
        <nav aria-label="The night" className="hours">
          {Object.entries(hours).map(([path, [, title]]) => (
            <NavLink key={path} to={`/c/${c.id}/${path}`}>
              {title}
            </NavLink>
          ))}
        </nav>
        <form
          className="open d-flex align-items-center"
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.setItem("umbra:last", name);
            go(`/c/${name}/${page || "plan"}`);
          }}
        >
          <input
            aria-label="Campaign name"
            value={name}
            required
            pattern="[a-z0-9\-]{1,40}"
            title="1 to 40 lowercase letters, digits or hyphens"
            onChange={(e) => setName(e.target.value)}
          />
          <button>Open</button>
        </form>
        <span className="who">
          {role}
          <button className="quiet" onClick={signOut}>
            Sign out
          </button>
        </span>
      </header>
      {night && (
        <p className="where">
          <b>{c.id}</b>
          <span className={"phase " + night.phase}>{night.phase}</span>
          <span>version {night.version}</span>
          {at !== null && (
            <strong className="historic">
              Historical view. Live is at version {live?.version ?? "unknown"}.{" "}
              <button onClick={() => go(`/c/${c.id}/${page}`)}>
                Return to live
              </button>
            </strong>
          )}
        </p>
      )}
      {lost && (
        <p className="notice bad" role="alert">
          {lost.status === 0 || lost.status >= 500
            ? "The observatory is not answering, so this may be out of date. That does not mean the campaign is empty."
            : lost.message}{" "}
          <button onClick={c.refresh}>Try again</button>
        </p>
      )}
      {pending && !c.busy && (
        <p className="notice unsure" role="alert">
          Unconfirmed: {pending.action} {pending.station ?? ""}, based on
          version {pending.version}. It may already be recorded. Sending it
          again is safe and cannot record it twice.{" "}
          <button onClick={c.resend}>Send again</button>
        </p>
      )}
      {notice && !(pending && !c.busy) && (
        <p className={"notice " + notice.tone} role="status">
          {notice.text}
        </p>
      )}
      {world && night ? (
        <Outlet key={c.id} />
      ) : (
        !lost && (
          <p className="loading" role="status">
            Reading the sky
          </p>
        )
      )}
    </div>
  );
}
