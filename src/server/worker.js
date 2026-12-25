import { DurableObject } from 'cloudflare:workers';
import { RoomError, handle, newRoom, roomView } from './room.js';

const origins = new Set(['https://keegan.ch', 'https://www.keegan.ch', 'https://lkeegan.github.io']);
const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // rooms are deleted 30 days after the last move
const MAX_SOCKETS = 24;
const MAX_MESSAGE = 4096;

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/socket') return new Response('Not found', { status: 404 });
    const origin = request.headers.get('Origin');
    if (origin !== url.origin && !origins.has(origin)) return new Response('Forbidden', { status: 403 });
    return env.ROOMS.getByName('careers').fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.room = await ctx.storage.get('room') ?? newRoom(); });
  }

  async save(room) {
    this.room = room;
    await this.ctx.storage.put('room', room);
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response('Room is full', { status: 429 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    try {
      if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) throw new RoomError('Message too long.');
      let msg;
      try { msg = JSON.parse(raw); } catch { throw new RoomError('Unreadable message.'); }
      if (!msg || typeof msg !== 'object') throw new RoomError('Unreadable message.');
      if (!this.room) throw new RoomError('This room has closed.');
      if (msg.type === 'hello') {
        if (typeof msg.token !== 'string' || !/^[\w-]{20,64}$/.test(msg.token)) throw new RoomError('Bad sign-in.');
        ws.serializeAttachment({ token: msg.token });
      } else {
        const token = ws.deserializeAttachment()?.token;
        if (!token) throw new RoomError('Not signed in.');
        await this.save(handle(this.room, token, msg, this.online()));
      }
      this.broadcast();
    } catch (e) {
      if (!(e instanceof RoomError)) console.error(e);
      ws.send(JSON.stringify({ type: 'error', message: e instanceof RoomError ? e.message : 'Something went wrong.' }));
    }
  }

  webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* already closed */ }
    this.broadcast(ws);
  }

  webSocketError(ws) { this.broadcast(ws); }

  async alarm() {
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'Room expired');
    this.room = newRoom();
    await this.ctx.storage.deleteAll();
  }

  signedIn(leaving) {
    return this.ctx.getWebSockets().filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN)
      .map((ws) => ({ ws, token: ws.deserializeAttachment()?.token })).filter((x) => x.token);
  }

  online(leaving) { return new Set(this.signedIn(leaving).map((x) => x.token)); }

  broadcast(leaving) {
    if (!this.room) return;
    const online = this.online(leaving);
    for (const { ws, token } of this.signedIn(leaving)) {
      try { ws.send(JSON.stringify(roomView(this.room, token, online))); } catch { /* closing */ }
    }
  }
}
