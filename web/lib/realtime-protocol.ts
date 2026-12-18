/**
 * Wire protocol between the Room Durable Object and the browser (`useRoom`).
 * Shared by worker/room.ts and hooks/use-room.ts so both ends stay in step.
 */

export const ROOM_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_DISPLAY_NAME_LENGTH = 40;

export type Member = {
  id: string;
  name: string;
  joinedAt: number;
};

export type RoomMessage = {
  id: string;
  memberId: string;
  name: string;
  text: string;
  sentAt: number;
};

/** Server to client. */
export type ServerEvent =
  | { type: "welcome"; self: Member; members: Member[]; history: RoomMessage[] }
  | { type: "presence"; members: Member[] }
  | { type: "message"; message: RoomMessage }
  | { type: "error"; error: string };

/** Client to server. */
export type ClientEvent = { type: "message"; text: string };

/** Heartbeat answered by the runtime without waking the Durable Object. */
export const HEARTBEAT_REQUEST = "ping";
export const HEARTBEAT_RESPONSE = "pong";
