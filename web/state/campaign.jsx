import React, { createContext, useContext, useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { outbox } from "../lib/outbox";
import { useRemote } from "../hooks/useRemote";
import { useSession } from "./session";
const Campaign = createContext(null);
export const useCampaign = () => useContext(Campaign);
const newer = (old, next) => next.version >= old.version;
/** Live state is polled; a historical view is fetched once and left alone. */
export function CampaignProvider({ children }) {
  const { id } = useParams();
  const [query] = useSearchParams();
  const at = query.get("at");
  const { role } = useSession();
  const live = useRemote(`api/night/${id}`, { every: 3000, accept: newer });
  const past = useRemote(
    at === null ? null : `api/night/${id}?at=${encodeURIComponent(at)}`,
  );
  // Conditions freeze at version 1, so read them again once it exists.
  const opened = live.data ? live.data.version > 0 : null;
  const world = useRemote(
    opened === null
      ? null
      : `api/sky?campaign=${id}${opened ? "&frozen=1" : ""}`,
  );
  const [pending, setPending] = useState(() => outbox.pending(id, role));
  const [notice, say] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPending(outbox.pending(id, role));
    say(null);
  }, [id, role]);
  const remember = (c) => {
    outbox.savePending(id, role, c);
    setPending(c);
  };
  async function deliver(command) {
    setBusy(true);
    say({ tone: "wait", text: "Sending your decision" });
    remember(command);
    try {
      const state = await api(`api/night/${id}`, command);
      remember(null);
      live.put(state);
      say({ tone: "good", text: `Accepted as version ${state.version}` });
      return state;
    } catch (e) {
      if (e.definite && e.status !== 401) {
        remember(null);
        live.refresh();
        say({ tone: "bad", text: e.message + ". Your input is still here." });
      } else
        say({
          tone: "unsure",
          text: "No confirmation arrived, so this may or may not have been recorded.",
        });
      return null;
    } finally {
      setBusy(false);
    }
  }
  const value = {
    id,
    at,
    live: live.data,
    night: at === null ? live.data : past.data,
    world: world.data,
    error: at === null ? live.error : past.error || live.error,
    worldError: world.error,
    refresh: () => {
      live.refresh();
      past.refresh();
      world.refresh();
    },
    pending,
    busy,
    notice,
    say,
    /** A new decision gets a new key; a resend keeps the original one. */
    decide: (body) =>
      deliver({
        ...body,
        key: crypto.randomUUID
          ? crypto.randomUUID()
          : Date.now() + "-" + Math.random().toString(36).slice(2),
        version: live.data.version,
      }),
    resend: () => deliver(pending),
  };
  return <Campaign.Provider value={value}>{children}</Campaign.Provider>;
}
