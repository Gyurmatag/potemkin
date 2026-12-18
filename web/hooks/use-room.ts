"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  HEARTBEAT_REQUEST,
  MAX_MESSAGE_LENGTH,
  type ClientEvent,
  type Member,
  type RoomMessage,
  type ServerEvent,
} from "@/lib/realtime-protocol";

export type RoomStatus = "connecting" | "open" | "reconnecting" | "closed";

const HEARTBEAT_MS = 25_000;
const MAX_BACKOFF_MS = 15_000;

/**
 * Live room over a same-origin WebSocket to the Room Durable Object.
 * Reconnects automatically with exponential backoff and jitter, keeps the
 * presence list and the message history, and sends messages.
 */
export function useRoom(roomId: string, name: string | null) {
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [self, setSelf] = useState<Member | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!name) return;

    let disposed = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined;

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${protocol}//${window.location.host}/api/realtime/${encodeURIComponent(roomId)}?name=${encodeURIComponent(name)}`;
      const socket = new WebSocket(url);
      socketRef.current = socket;
      setStatus(attempt === 0 ? "connecting" : "reconnecting");

      socket.addEventListener("open", () => {
        attempt = 0;
        setStatus("open");
        heartbeatTimer = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send(HEARTBEAT_REQUEST);
        }, HEARTBEAT_MS);
      });

      socket.addEventListener("message", (event) => {
        if (typeof event.data !== "string" || !event.data.startsWith("{")) return;
        const data = JSON.parse(event.data) as ServerEvent;
        switch (data.type) {
          case "welcome":
            setSelf(data.self);
            setMembers(data.members);
            setMessages(data.history);
            break;
          case "presence":
            setMembers(data.members);
            break;
          case "message":
            setMessages((previous) => [...previous, data.message].slice(-200));
            break;
          case "error":
            console.warn("[room]", data.error);
            break;
        }
      });

      socket.addEventListener("close", () => {
        clearInterval(heartbeatTimer);
        if (socketRef.current === socket) socketRef.current = null;
        if (disposed) return;
        attempt += 1;
        setStatus("reconnecting");
        const delay = Math.min(MAX_BACKOFF_MS, 500 * 2 ** attempt) * (0.5 + Math.random() / 2);
        reconnectTimer = setTimeout(connect, delay);
      });
    };

    connect();

    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      clearInterval(heartbeatTimer);
      socketRef.current?.close(1000, "leaving");
      socketRef.current = null;
      setStatus("closed");
    };
  }, [roomId, name]);

  const sendMessage = useCallback((text: string): boolean => {
    const trimmed = text.trim();
    const socket = socketRef.current;
    if (!trimmed || trimmed.length > MAX_MESSAGE_LENGTH || socket?.readyState !== WebSocket.OPEN) {
      return false;
    }
    const event: ClientEvent = { type: "message", text: trimmed };
    socket.send(JSON.stringify(event));
    return true;
  }, []);

  return { status, self, members, messages, sendMessage };
}
