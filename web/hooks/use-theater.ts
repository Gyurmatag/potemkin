"use client";

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { initialTheaterState, theaterReducer, type SessionRow, type TheaterState } from "@/components/theater/model";
import type { TheaterEvent } from "@/lib/types";

/** Parameters. The Theater auto-answers "ping" with "pong" without waking (Hibernation API). */
const HEARTBEAT_MS = 25_000;
/** No message (pong or event) for this long: the socket is dead, reconnect. */
const STALE_MS = HEARTBEAT_MS * 2 + 5_000;
const BASE_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 15_000;
const UNCOUNTED_RELOAD_MS = 3_000;

export type TheaterFeed = {
  state: TheaterState;
  reloadSessions: () => Promise<void>;
  /** False while signed out: no socket is opened and the header shows no stream state. */
  enabled: boolean;
};

const TheaterContext = createContext<TheaterFeed | null>(null);

/**
 * One live feed for the whole console (app/layout.tsx): the ops header shows its connection state and
 * every screen reads the same state, so moving between screens never reconnects or re-snapshots.
 */
export function TheaterProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const { state, reloadSessions } = useTheaterFeed(enabled);
  const value = useMemo<TheaterFeed>(() => ({ state, reloadSessions, enabled }), [state, reloadSessions, enabled]);
  return createElement(TheaterContext.Provider, { value }, children);
}

export function useTheater(): TheaterFeed {
  const feed = useContext(TheaterContext);
  if (!feed) throw new Error("useTheater needs the TheaterProvider from app/layout.tsx.");
  return feed;
}

/**
 * The console's live feed: one WebSocket to /api/theater/ws (snapshot on connect, then every
 * TheaterEvent), reconnecting with exponential backoff and full jitter, plus one read of
 * /api/sessions for the history the snapshot does not carry. No polling.
 * https://developers.cloudflare.com/durable-objects/best-practices/websockets/ (read 2026-12-18)
 */
function useTheaterFeed(enabled: boolean) {
  const [state, dispatch] = useReducer(theaterReducer, initialTheaterState);
  const sessionsAbort = useRef<AbortController | null>(null);

  const loadSessions = useCallback(async () => {
    sessionsAbort.current?.abort();
    const controller = new AbortController();
    sessionsAbort.current = controller;
    try {
      const response = await fetch("/api/sessions", { cache: "no-store", signal: controller.signal });
      if (!response.ok) return;
      const body = (await response.json()) as { sessions?: SessionRow[] };
      if (Array.isArray(body.sessions)) dispatch({ type: "sessions", sessions: body.sessions });
    } catch {
      // Aborted or offline: the stream still fills the list.
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let attempt = 0;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
    let lastMessageAt = 0;

    const scheduleReconnect = () => {
      if (disposed) return;
      attempt += 1;
      dispatch({ type: "connection", status: "reconnecting" });
      // Full jitter: a random delay up to the exponential cap, so many consoles never reconnect in step.
      const cap = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** attempt);
      reconnectTimer = setTimeout(connect, Math.max(BASE_BACKOFF_MS, Math.random() * cap));
    };

    const connect = () => {
      if (disposed) return;
      clearTimeout(reconnectTimer);
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/theater/ws`);
      socket = ws;
      dispatch({ type: "connection", status: attempt === 0 ? "connecting" : "reconnecting" });

      ws.addEventListener("open", () => {
        attempt = 0;
        lastMessageAt = Date.now();
        dispatch({ type: "connection", status: "open" });
        // A reconnect may have missed events: read the session list again once.
        void loadSessions();
        clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (Date.now() - lastMessageAt > STALE_MS) {
            ws.close(4000, "stale");
            return;
          }
          ws.send("ping");
        }, HEARTBEAT_MS);
      });

      ws.addEventListener("message", (message) => {
        lastMessageAt = Date.now();
        if (typeof message.data !== "string" || message.data === "pong" || !message.data.startsWith("{")) return;
        try {
          const event = JSON.parse(message.data) as TheaterEvent;
          if (event && typeof event.type === "string") dispatch({ type: "event", event });
        } catch {
          // A malformed frame is dropped; the next snapshot repairs the view.
        }
      });

      ws.addEventListener("close", () => {
        clearInterval(heartbeatTimer);
        if (socket === ws) socket = null;
        scheduleReconnect();
      });
    };

    // Back on the tab or the network: reconnect now instead of waiting out the backoff.
    const wake = () => {
      if (document.visibilityState === "visible" && socket === null && !disposed) {
        attempt = 0;
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);

    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      clearInterval(heartbeatTimer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      socket?.close(1000, "leaving");
      socket = null;
      sessionsAbort.current?.abort();
      dispatch({ type: "connection", status: "closed" });
    };
  }, [loadSessions, enabled]);

  // Sessions that arrived on the stream without a request count: read the list once more (debounced),
  // once per new set of such sessions, never on a timer loop.
  const uncounted = state.sessions
    .filter((session) => session.requestCount === undefined)
    .map((session) => session.id)
    .join(",");
  useEffect(() => {
    if (!uncounted || !enabled) return;
    const timer = setTimeout(() => void loadSessions(), UNCOUNTED_RELOAD_MS);
    return () => clearTimeout(timer);
  }, [uncounted, loadSessions, enabled]);

  return { state, reloadSessions: loadSessions };
}

/** A clock for relative times ("2 minutes ago"); re-renders only the components that use it. */
export function useNow(intervalMs = 15_000): number {
  const [now, tick] = useReducer(() => Date.now(), 0, () => Date.now());
  useEffect(() => {
    const timer = setInterval(tick, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
