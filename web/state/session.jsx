import React, { createContext, useContext, useEffect, useState } from "react";
import { api } from "../lib/api";
import { outbox } from "../lib/outbox";
import { plan, store } from "./store";
const Session = createContext(null);
export const useSession = () => useContext(Session);
export function SessionProvider({ children }) {
  const [role, setRole] = useState(sessionStorage.role || null);
  const [notice, setNotice] = useState("");
  const end = (why) => {
    sessionStorage.clear();
    store.dispatch(plan.clear());
    setNotice(why);
    setRole(null);
  };
  useEffect(() => {
    // Expiry keeps drafts: the operator did not choose to leave.
    const expired = (e) =>
      end(e.detail + ". Sign in again to carry on where you were.");
    window.addEventListener("umbra:expired", expired);
    return () => window.removeEventListener("umbra:expired", expired);
  }, []);
  const value = {
    role,
    notice,
    async signIn(name, password) {
      const s = await api("login", { name, password }, "");
      sessionStorage.token = s.token;
      sessionStorage.role = s.role;
      setNotice("");
      setRole(s.role);
    },
    signOut() {
      outbox.forget(role);
      end("");
    },
  };
  return <Session.Provider value={value}>{children}</Session.Provider>;
}
