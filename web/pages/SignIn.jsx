import React, { useState } from "react";
import { useSession } from "../state/session";
const roles = {
  director: "Choose and lock the network",
  observer: "Report what the telescope saw",
  analyst: "Weigh the evidence",
};
export function SignIn() {
  const { signIn, notice } = useSession();
  const [form, set] = useState({ name: "director", password: "" });
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    fail("");
    try {
      await signIn(form.name, form.password);
    } catch (x) {
      fail(x.message);
      setBusy(false);
    }
  }
  return (
    <main className="gate" data-hour="dusk">
      <div className="eclipse" aria-hidden="true" />
      <form onSubmit={submit}>
        <h1>Umbra</h1>
        <p className="lead">A star is about to disappear. Take your post.</p>
        {notice && <p role="status">{notice}</p>}
        <fieldset>
          <legend>Console</legend>
          {Object.entries(roles).map(([name, what]) => (
            <label key={name} className="post">
              <input
                type="radio"
                name="role"
                value={name}
                checked={form.name === name}
                onChange={() => set({ ...form, name })}
              />
              <span>
                <b>{name}</b>
                {what}
              </span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            minLength="8"
            value={form.password}
            onChange={(e) => set({ ...form, password: e.target.value })}
          />
        </label>
        <button className="primary" disabled={busy}>
          {busy ? "Signing in" : "Sign in"}
        </button>
        <p role="alert">{error}</p>
      </form>
    </main>
  );
}
