// Connection to an online room, with automatic reconnecting.

import type { ClientMessage, RoomView, ServerMessage } from '../server/room.ts';

/** The secret that proves which seat is ours. Kept on this device. */
function seatToken() {
  const key = 'careers-seat';
  let token = localStorage.getItem(key);
  if (!token) {
    token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(key, token);
  }
  return token;
}

interface Handlers {
  onRoom(room: RoomView): void;
  onError(message: string): void;
  onStatus(connected: boolean): void;
}

let ws: WebSocket | undefined;

/** Send something to the server. Returns false if there is no connection. */
export function send(message: ClientMessage) {
  if (ws?.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(message));
  return true;
}

/** Join the room, and rejoin whenever the connection drops. */
export function connect({ onRoom, onError, onStatus }: Handlers) {
  const url = new URL('/api/socket', document.querySelector<HTMLMetaElement>('meta[name="worker"]')!.content || location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  let retry = 0;
  let timer: ReturnType<typeof setTimeout>;
  let heard = 0;

  const open = () => {
    clearTimeout(timer);
    const mine = new WebSocket(url);
    ws = mine;
    ws.onopen = () => { heard = Date.now(); send({ type: 'hello', token: seatToken() }); };
    ws.onmessage = ({ data }) => {
      if (mine !== ws) return;
      heard = Date.now();
      if (data === 'pong') return;
      const msg: ServerMessage = JSON.parse(data);
      retry = 0;
      onStatus(true);
      if (msg.type === 'room') onRoom(msg); else onError(msg.message);
    };
    ws.onclose = () => {
      if (mine !== ws) return;
      onStatus(false);
      timer = setTimeout(open, Math.min(10000, 500 * 2 ** retry++));
    };
  };
  setInterval(() => {
    if (ws?.readyState !== WebSocket.OPEN) return;
    if (Date.now() - heard > 50000) { ws.close(); onStatus(false); open(); } else ws.send('ping');
  }, 20000);
  // Phones drop connections while locked, so check as soon as we are back.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ws && ws.readyState > WebSocket.OPEN) { retry = 0; open(); }
  });
  open();
}
