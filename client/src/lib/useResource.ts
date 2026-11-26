import { useCallback, useEffect, useRef, useState } from "react";

export interface Resource<T> {
  status: "loading" | "ready" | "error";
  /** The last successful result; kept while reloading or after a failed reload. */
  data: T | null;
  loadedAt: Date | null;
  reload: () => void;
}

/** Loads on mount and whenever `version` changes. `load` must be a stable function. */
export function useResource<T>(load: () => Promise<T>, version: number = 0): Resource<T> {
  const [state, setState] = useState<Omit<Resource<T>, "reload">>({ status: "loading", data: null, loadedAt: null });
  const latest = useRef(0);

  const reload = useCallback(() => {
    const request = ++latest.current; // ignore answers that arrive out of order
    setState((s) => ({ ...s, status: "loading" }));
    load().then(
      (data) => request === latest.current && setState({ status: "ready", data, loadedAt: new Date() }),
      () => request === latest.current && setState((s) => ({ ...s, status: "error" }))
    );
  }, [load]);

  useEffect(reload, [reload, version]);

  return { ...state, reload };
}
