import { DurableObject } from 'cloudflare:workers';
import { RoomError, handle, newRoom, roomView } from './room.ts';
import type { RoomState, ServerMessage, Untrusted } from './room.ts';

interface Env { ROOMS: DurableObjectNamespace<Room> }

const origins = new Set(['https://keegan.ch', 'https://www.keegan.ch', 'https://lkeegan.github.io']);
const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // rooms are deleted 30 days after the last move
const MAX_SOCKETS = 24;
const MAX_MESSAGE = 4096;

const tokenOf = (ws: WebSocket): string | undefined => ws.deserializeAttachment()?.token;
const send = (ws: WebSocket, message: ServerMessage) => ws.send(JSON.stringify(message));

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/socket') return new Response('Not found', { status: 404 });
    const origin = request.headers.get('Origin');
    if (!origin || (origin !== url.origin && !origins.has(origin))) return new Response('Forbidden', { status: 403 });
    return env.ROOMS.getByName('careers').fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  private room = newRoom();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.room = await ctx.storage.get('room') ?? newRoom(); });
  }

  private async save(room: RoomState) {
    this.room = room;
    await this.ctx.storage.put('room', room);
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
  }

  async fetch(request: Request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response('Room is full', { status: 429 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    try {
      if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) throw new RoomError('Message too long.');
      let msg: Untrusted;
      try { msg = JSON.parse(raw); } catch { throw new RoomError('Unreadable message.'); }
      if (!msg || typeof msg !== 'object') throw new RoomError('Unreadable message.');
      if (msg.type === 'hello') {
        if (typeof msg.token !== 'string' || !/^[\w-]{20,64}$/.test(msg.token)) throw new RoomError('Bad sign-in.');
        ws.serializeAttachment({ token: msg.token });
      } else {
        const token = tokenOf(ws);
        if (!token) throw new RoomError('Not signed in.');
        await this.save(handle(this.room, token, msg, this.online()));
      }
      this.broadcast();
    } catch (e) {
      if (!(e instanceof RoomError)) console.error(e);
      send(ws, { type: 'error', message: e instanceof RoomError ? e.message : 'Something went wrong.' });
    }
  }

  webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* already closed */ }
    this.broadcast(ws);
  }

  webSocketError(ws: WebSocket) { this.broadcast(ws); }

  async alarm() {
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'Room expired');
    this.room = newRoom();
    await this.ctx.storage.deleteAll();
  }

  private signedIn(leaving?: WebSocket) {
    return this.ctx.getWebSockets().filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN)
      .flatMap((ws) => { const token = tokenOf(ws); return token ? [{ ws, token }] : []; });
  }

  private online(leaving?: WebSocket) { return new Set(this.signedIn(leaving).map((x) => x.token)); }

  private broadcast(leaving?: WebSocket) {
    const online = this.online(leaving);
    for (const { ws, token } of this.signedIn(leaving)) {
      try { send(ws, roomView(this.room, token, online)); } catch { /* closing */ }
    }
  }
}
