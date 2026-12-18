import { DurableObject } from "cloudflare:workers";
import {
  HEARTBEAT_REQUEST,
  HEARTBEAT_RESPONSE,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_MESSAGE_LENGTH,
  type ClientEvent,
  type Member,
  type RoomMessage,
  type ServerEvent,
} from "../lib/realtime-protocol";

const HISTORY_LIMIT = 50;

/**
 * One live room. SQLite-backed Durable Object using the WebSocket Hibernation API:
 * clients stay connected while the object sleeps, presence survives hibernation
 * through serializeAttachment, and the last messages are kept in SQLite.
 * https://developers.cloudflare.com/durable-objects/best-practices/websockets/
 */
export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep the constructor cheap: it runs again after every hibernation.
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair(HEARTBEAT_REQUEST, HEARTBEAT_RESPONSE),
    );
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY,
          member_id TEXT NOT NULL,
          name TEXT NOT NULL,
          text TEXT NOT NULL,
          sent_at INTEGER NOT NULL
        )
      `);
    });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }

    const url = new URL(request.url);
    const name = sanitizeName(url.searchParams.get("name"));
    const self: Member = { id: crypto.randomUUID(), name, joinedAt: Date.now() };

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(self);

    send(server, {
      type: "welcome",
      self,
      members: this.members(),
      history: this.history(),
    });
    this.broadcast({ type: "presence", members: this.members() });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const sender = ws.deserializeAttachment() as Member | null;
    if (!sender) return;

    const event = parseClientEvent(raw);
    if (!event) {
      send(ws, { type: "error", error: "Invalid message." });
      return;
    }

    const message: RoomMessage = {
      id: crypto.randomUUID(),
      memberId: sender.id,
      name: sender.name,
      text: event.text,
      sentAt: Date.now(),
    };
    this.ctx.storage.sql.exec(
      "INSERT INTO messages (id, member_id, name, text, sent_at) VALUES (?, ?, ?, ?, ?)",
      message.id,
      message.memberId,
      message.name,
      message.text,
      message.sentAt,
    );
    this.ctx.storage.sql.exec(
      "DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY sent_at DESC LIMIT ?)",
      HISTORY_LIMIT,
    );
    this.broadcast({ type: "message", message });
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // Complete the closing handshake, then tell the others who is left.
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      ws.close(code, reason);
    } else {
      ws.close();
    }
    this.broadcast({ type: "presence", members: this.members(ws) }, ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcast({ type: "presence", members: this.members(ws) }, ws);
  }

  /** RPC health check used by /status: proves the object runs and its SQLite answers. */
  async ping(): Promise<{ ok: true; connections: number; storedMessages: number }> {
    const row = this.ctx.storage.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM messages")
      .one();
    return { ok: true, connections: this.ctx.getWebSockets().length, storedMessages: row.count };
  }

  private members(exclude?: WebSocket): Member[] {
    return this.ctx
      .getWebSockets()
      .filter((socket) => socket !== exclude && socket.readyState === WebSocket.OPEN)
      .map((socket) => socket.deserializeAttachment() as Member | null)
      .filter((member): member is Member => member !== null)
      .toSorted((a, b) => a.joinedAt - b.joinedAt);
  }

  private history(): RoomMessage[] {
    return this.ctx.storage.sql
      .exec<{ id: string; member_id: string; name: string; text: string; sent_at: number }>(
        "SELECT id, member_id, name, text, sent_at FROM messages ORDER BY sent_at DESC LIMIT ?",
        HISTORY_LIMIT,
      )
      .toArray()
      .toReversed()
      .map((row) => ({
        id: row.id,
        memberId: row.member_id,
        name: row.name,
        text: row.text,
        sentAt: row.sent_at,
      }));
  }

  private broadcast(event: ServerEvent, exclude?: WebSocket): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== exclude) send(socket, event);
    }
  }
}

function send(ws: WebSocket, event: ServerEvent): void {
  try {
    ws.send(JSON.stringify(event));
  } catch {
    // The socket is closing; the close handler updates presence.
  }
}

function sanitizeName(value: string | null): string {
  const name = (value ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_DISPLAY_NAME_LENGTH);
  return name.length > 0 ? name : "Guest";
}

function parseClientEvent(raw: string | ArrayBuffer): ClientEvent | null {
  if (typeof raw !== "string") return null;
  try {
    const data = JSON.parse(raw) as Partial<ClientEvent>;
    if (data.type !== "message" || typeof data.text !== "string") return null;
    const text = data.text.trim();
    if (text.length === 0 || text.length > MAX_MESSAGE_LENGTH) return null;
    return { type: "message", text };
  } catch {
    return null;
  }
}
