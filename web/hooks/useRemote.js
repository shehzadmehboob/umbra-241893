import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
/**
 * One remote read: loading, ready or failed. A null path means "not needed".
 * Answers for an earlier path are ignored, so a slow reply cannot overwrite
 * the campaign or version now on screen.
 */
export function useRemote(path, { every = 0, wait = 0, accept } = {}) {
  const [state, set] = useState({ path: null, data: null, error: null });
  const current = useRef(path);
  current.current = path;
  const take = useCallback(
    (from, data) =>
      set((old) =>
        from !== current.current ||
        (accept && old.path === from && old.data && !accept(old.data, data))
          ? { ...old, error: null }
          : { path: from, data, error: null },
      ),
    [],
  );
  const refresh = useCallback(async () => {
    const from = current.current;
    if (!from) return;
    try {
      take(from, await api(from));
    } catch (error) {
      if (from === current.current)
        set((old) => ({
          path: from,
          data: old.path === from ? old.data : null,
          error,
        }));
    }
  }, []);
  useEffect(() => {
    if (!path) return;
    const first = setTimeout(refresh, wait);
    const timer = every && setInterval(refresh, every);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [path]);
  const fresh = state.path === path;
  return {
    data: fresh ? state.data : null,
    error: fresh ? state.error : null,
    loading: !!path && (!fresh || (!state.data && !state.error)),
    refresh,
    put: (data) => take(path, data),
  };
}
