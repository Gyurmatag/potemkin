"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type JsonState<T> = { data: T | null; error: string | null; loading: boolean; status: number | null };

/**
 * GET a console API as JSON. Reloads when `url` or `version` changes (an event-driven refetch, never a
 * timer), keeps the last good data while reloading and ignores stale answers.
 * https://react.dev/learn/synchronizing-with-effects#fetching-data (read 2026-12-18)
 */
export function useConsoleJson<T>(url: string | null, version = 0, minIntervalMs = 0): JsonState<T> & { reload: () => void } {
  const [state, setState] = useState<JsonState<T>>({ data: null, error: null, loading: url !== null, status: null });
  const [manual, setManual] = useState(0);
  const lastRun = useRef(0);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    // Throttle: a burst of events causes one trailing reload, not one per event.
    const wait = Math.max(0, lastRun.current + minIntervalMs - Date.now());
    const timer = setTimeout(() => {
      lastRun.current = Date.now();
      setState((previous) => ({ ...previous, loading: true }));
      fetch(url, { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
          if (controller.signal.aborted) return;
          if (!response.ok || body === null) {
            const error = body && typeof body.error === "string" ? body.error : `The console API answered HTTP ${response.status}.`;
            setState((previous) => ({ ...previous, error, loading: false, status: response.status }));
            return;
          }
          setState({ data: body, error: null, loading: false, status: response.status });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setState((previous) => ({ ...previous, error: "The console API did not answer.", loading: false, status: null }));
        });
    }, wait);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `version` and `manual` are the refetch triggers themselves (events and the reload button).
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [url, version, manual, minIntervalMs]);

  const reload = useCallback(() => setManual((value) => value + 1), []);
  return { ...state, reload };
}
