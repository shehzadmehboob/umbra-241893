/**
 * Drafts and unanswered commands live in localStorage, scoped to a campaign
 * and an operator, so a closed browser can still finish or resend safely.
 */
const slot = (what, id, role) => `umbra:${what}:${role}:${id}`;
const get = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
};
const put = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode: work continues without recovery */
  }
};
export const outbox = {
  draft: (id, role) => get(slot("draft", id, role)),
  saveDraft: (id, role, v) => put(slot("draft", id, role), v),
  pending: (id, role) => get(slot("pending", id, role)),
  savePending: (id, role, v) => put(slot("pending", id, role), v),
  forget(role) {
    try {
      Object.keys(localStorage)
        .filter((k) => new RegExp(`^umbra:(draft|pending):${role}:`).test(k))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      /* nothing stored */
    }
  },
};
