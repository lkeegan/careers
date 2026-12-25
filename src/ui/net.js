// Connection to an online room, with automatic reconnecting.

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

export function connect({ onRoom, onError, onStatus }) {
  const url = new URL('/api/socket', document.querySelector('meta[name="worker"]').content || location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  let ws;
  let closed = false;
  let retry = 0;
  let timer;
  let heard = 0;

  const open = () => {
    clearTimeout(timer);
    ws = new WebSocket(url);
    const mine = ws;
    ws.onopen = () => { heard = Date.now(); ws.send(JSON.stringify({ type: 'hello', token: seatToken() })); };
    ws.onmessage = ({ data }) => {
      if (mine !== ws || closed) return;
      heard = Date.now();
      if (data === 'pong') return;
      const msg = JSON.parse(data);
      retry = 0;
      onStatus(true);
      if (msg.type === 'room') onRoom(msg); else onError(msg.message);
    };
    ws.onclose = () => {
      if (closed || mine !== ws) return;
      onStatus(false);
      timer = setTimeout(open, Math.min(10000, 500 * 2 ** retry++));
    };
  };
  const beat = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (Date.now() - heard > 50000) { ws.close(); onStatus(false); const old = ws; open(); old.onclose = null; } else ws.send('ping');
  }, 20000);
  // Phones drop connections while locked, so check as soon as we are back.
  const wake = () => {
    if (document.visibilityState === 'visible' && ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) { retry = 0; open(); }
  };
  document.addEventListener('visibilitychange', wake);
  open();

  return {
    send(msg) {
      if (ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(msg));
      return true;
    },
    close() { closed = true; clearTimeout(timer); clearInterval(beat); document.removeEventListener('visibilitychange', wake); ws.close(); },
  };
}
