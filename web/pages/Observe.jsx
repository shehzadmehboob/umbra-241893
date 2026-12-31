import React, { useEffect, useState } from "react";
import { ms, names, signal } from "../lib/format";
import { outbox } from "../lib/outbox";
import { useCampaign } from "../state/campaign";
import { useSession } from "../state/session";
const blank = { station: "", kind: "", start: "", end: "" };
const whole = (v) => /^-?\d{1,5}$/.test(v) && Math.abs(+v) <= 60000;
/** Phone keypads often lack a minus key, so the sign has its own button. */
function Reading({ label, value, onChange }) {
  const minus = value.startsWith("-");
  const digits = value.replace("-", "");
  return (
    <div className="reading">
      <label>
        {label}
        <span className="d-flex">
          <button
            type="button"
            aria-label={`${label}: ${minus ? "negative" : "positive"}, change sign`}
            onClick={() => onChange(minus ? digits : "-" + digits)}
          >
            {minus ? "\u2212" : "+"}
          </button>
          <input
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            aria-label={label + ", local milliseconds"}
            value={digits}
            onChange={(e) => {
              const raw = e.target.value.replace(/\u2212/g, "-");
              const neg = raw.includes("-") || minus;
              onChange((neg ? "-" : "") + raw.replace(/\D/g, "").slice(0, 5));
            }}
          />
          <span className="unit">ms</span>
        </span>
      </label>
    </div>
  );
}
export function Observe() {
  const { id, live: night, world, decide, busy, pending } = useCampaign();
  const { role } = useSession();
  const [form, set] = useState(() => outbox.draft(id, role) ?? blank);
  const [acknowledged, ack] = useState(null);
  const may = role === "observer" && night.phase === "Live";
  useEffect(() => {
    if (may || form !== blank)
      outbox.saveDraft(id, role, form.kind || form.station ? form : null);
  }, [form]);
  const site = night.sites.includes(form.station)
    ? form.station
    : (night.pending[0] ?? night.sites[0]);
  const found = night.effective.find((r) => r.station === site);
  const clock = world.stations.find((s) => s.id === site)?.clock;
  const revision = (found?.revision ?? 0) + 1;
  const hit = form.kind === "HIT";
  const problem = !form.kind
    ? "Choose what the telescope saw."
    : hit && !(whole(form.start) && whole(form.end))
      ? "Enter two whole readings between \u221260000 and 60000."
      : hit && +form.end <= +form.start
        ? "The star must return after it vanished."
        : "";
  async function submit(e) {
    e.preventDefault();
    if (problem) return;
    const state = await decide({
      action: "report",
      station: site,
      kind: form.kind,
      revision,
      ...(hit ? { start: +form.start, end: +form.end } : {}),
    });
    if (state) {
      ack({ site, revision, version: state.version });
      set(blank);
    }
  }
  const next =
    night.phase === "Draft"
      ? "The director has not locked a network yet. Nothing to report."
      : night.phase === "Sealed"
        ? "This campaign is sealed. Its evidence can no longer change."
        : night.pending.length
          ? `Waiting for ${names(night.pending)}.`
          : "Every station has reported. The director can seal the campaign.";
  return (
    <main className="shift row gy-5 gx-lg-5">
      <section className="col-lg-6">
        <h1>
          {night.phase === "Live"
            ? `${night.reports.length} of ${night.sites.length} have reported`
            : night.phase === "Sealed"
              ? "The night is over"
              : "Standing by"}
        </h1>
        <p className="lead">{next}</p>
        <ul className="posts">
          {night.sites.map((s) => {
            const r = night.effective.find((x) => x.station === s);
            const offset = world.stations.find((x) => x.id === s).clock;
            const Tag = may ? "button" : "div";
            return (
              <li key={s}>
                <Tag
                  className={"site " + (r?.kind ?? "pending")}
                  {...(may && {
                    type: "button",
                    "aria-pressed": s === site,
                    onClick: () => set({ ...form, station: s }),
                  })}
                >
                  <i aria-hidden="true" />
                  <span>
                    <b>{s}</b>
                    <small>
                      clock {offset >= 0 ? "+" : "\u2212"}
                      {Math.abs(offset)} ms
                    </small>
                  </span>
                  <span>
                    <b>{r ? signal[r.kind] : "Pending"}</b>
                    <small>
                      {r
                        ? `revision ${r.revision}${r.network ? `, ${ms(r.start)} to ${ms(r.end)} local` : ""}`
                        : "no report yet"}
                    </small>
                  </span>
                </Tag>
              </li>
            );
          })}
        </ul>
        {role === "director" && night.phase === "Live" && (
          <button
            className="primary"
            disabled={busy || night.pending.length > 0}
            onClick={() =>
              window.confirm(
                "Seal this campaign? No further evidence will be accepted.",
              ) && decide({ action: "seal" })
            }
          >
            Seal campaign
          </button>
        )}
      </section>
      {may && site && (
        <section className="col-lg-6">
          <form className="report" onSubmit={submit}>
            <h2>What did {site} see?</h2>
            <p className="hint">
              {found
                ? `This replaces revision ${found.revision}. The earlier reading stays in the journal.`
                : "First report from this station."}
            </p>
            <fieldset className="saw">
              <legend className="visually-hidden">Observation</legend>
              {[
                ["HIT", "The star vanished"],
                ["MISS", "It stayed visible"],
                ["CLOUD", "Cloud hid the view"],
              ].map(([k, words]) => (
                <label key={k}>
                  <input
                    type="radio"
                    name="kind"
                    value={k}
                    checked={form.kind === k}
                    onChange={() => set({ ...form, station: site, kind: k })}
                  />
                  <span>
                    {words}
                    <small>{k}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            {hit && (
              <>
                <Reading
                  label="Vanished at"
                  value={form.start}
                  onChange={(start) => set({ ...form, station: site, start })}
                />
                <Reading
                  label="Returned at"
                  value={form.end}
                  onChange={(end) => set({ ...form, station: site, end })}
                />
                {!problem && (
                  <p className="sentence">
                    Dark for {ms(form.end - form.start)}. In network time:{" "}
                    {ms(form.start - clock)} to {ms(form.end - clock)}.
                  </p>
                )}
              </>
            )}
            <button
              className="primary"
              disabled={busy || !!problem || !!pending}
            >
              {busy ? "Sending" : `Send revision ${revision}`}
            </button>
            <p className="hint" aria-live="polite">
              {pending
                ? "Resolve the unconfirmed report above first."
                : problem || "Ready to send."}{" "}
              Unsent work is kept on this device.
            </p>
            {acknowledged && (
              <p className="sentence">
                Last acknowledged: {acknowledged.site}, revision{" "}
                {acknowledged.revision}, version {acknowledged.version}.
              </p>
            )}
          </form>
        </section>
      )}
    </main>
  );
}
