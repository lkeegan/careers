
const NS = 'http://www.w3.org/2000/svg';
export const VIEW = { w: 1080, h: 1080 };
export const COLOURS = ['#ff8a5c', '#5cc8ff', '#b7e36a', '#e79bff', '#ffd84d', '#6fe0c0'];

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

// Each side has a central career and one that turns the corner.
// Rotate the coordinates only, keeping the type upright on all four sides.
function rotate(side, [x, y]) {
  for (let i = 0; i < side; i++) [x, y] = [1080 - y, x];
  return { x, y };
}

const routes = {
  farming: [[540,165],[470,165],[400,165],[400,235],[400,305],[470,305],[540,305],[610,305],[650,235]],
  university: [[900,165],[830,165],[760,165],[760,235],[760,305],[830,305],[900,235]],
  business: [[420,165],[420,235],[365,280],[420,325],[485,325],[550,325],[615,325],[670,280],[615,235],[615,165],[550,165]],
  sea: [[760,165],[760,230],[760,295],[830,295],[830,230],[830,165],[900,165],[900,230],[900,295]],
  moon: [[760,155],[760,214],[760,273],[760,332],[815,332],[870,332],[925,332],[925,273],[870,273],[815,273],[815,214],[815,155],[875,155]],
};
routes.politics = routes.uranium = routes.business;
routes.hollywood = routes.sea;

export function layout(c) {
  const ring = c.ring.map((_, i) => rotate(Math.floor(i / 8), [60 + 120 * (i % 8), 60]));
  const lanes = {};
  for (const [id, path] of Object.entries(c.paths)) {
    const start = c.ring.findIndex((x) => x.entrance === id);
    const side = Math.floor(start / 8);
    const steps = routes[id].map((point) => rotate(side, point));
    const points = [ring[start], ...steps, ring[path.exit]];
    lanes[id] = { steps, points };
  }
  return { ring, lanes };
}

function mark(e) {
  const symbol = { joy: '♥', renown: '★', cash: '£', salary: '↑£' }[e.what];
  const value = e.amount >= 1000 ? e.amount / 1000 + 'k' : e.amount;
  switch (e.op) {
    case 'gain': return symbol + value;
    case 'gainPerPip': return symbol + '?';
    case 'lose': return (e.fraction === 1 ? '−all ' : '−½') + symbol.replace('↑', '');
    case 'draw': return (e.deck === 'invite' ? 'O' : 'E') + '×' + e.count;
    case 'again': return 'Again';
    case 'missTurn': return 'Skip';
    case 'send': return e.corner === 'lost' ? 'Bench' : 'Hosp.';
    case 'payOr': return '£2k?';
  }
}

const titles = {
  farming: 'Farming', university: 'University', business: 'Big Business', sea: 'Sea',
  politics: 'Politics', hollywood: 'Hollywood', uranium: 'Uranium', moon: 'Moon',
};

export function drawBoard(c, onPick) {
  const lay = layout(c);
  const svg = el('svg', { viewBox: '0 0 1080 1080', 'aria-label': 'Careers board' });
  svg.append(el('rect', { width: 1080, height: 1080, fill: '#f6efd8' }));
  for (const { points } of Object.values(lay.lanes)) {
    svg.append(el('polyline', { points: points.map(({ x, y }) => x + ',' + y).join(' '), class: 'lane' }));
    const [a, b] = points.slice(-2);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const x = b.x - Math.cos(angle) * 75, y = b.y - Math.sin(angle) * 75;
    svg.append(el('path', { d: 'M-10,-12 L10,0 -10,12Z', fill: '#294653',
      transform: `translate(${x} ${y}) rotate(${angle * 180 / Math.PI})` }));
  }
  function add(space, p, outer) {
    const kind = space.corner ? 'corner' : space.entrance ? 'entrance' :
      outer ? (space.effects[0].op === 'draw' ? 'invite' : 'bill') : 'step';
    const g = el('g', { class: 'space ' + kind, transform: `translate(${p.x} ${p.y})`,
      tabindex: 0, role: 'button', 'aria-label': space.name });
    const title = titles[space.entrance] ?? space.name;
    const lines = outer ? title.replace('in the', 'in_the').split(' ').map((word) => word.replace('_', ' ')) : space.effects.map(mark);
    const r = outer ? 59 : 26;
    g.append(el('rect', { x: -r, y: -r, width: r * 2, height: r * 2, rx: outer ? 2 : 12 }));
    lines.forEach((line, i) => {
      const y = 6 + (i - (lines.length - 1) / 2) * (outer ? 24 : 18);
      const fill = line.includes('♥') ? '#b02639' : line.includes('★') ? '#b95800' : '#173756';
      g.append(el('text', { y, fill, 'font-size': outer ? Math.min(21, 185 / line.length) : line.length > 4 ? 14 : 17 }, line));
    });
    const pick = () => onPick(space);
    for (const event of ['mouseenter', 'focus', 'click']) g.addEventListener(event, pick);
    g.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    svg.append(g);
  }
  c.ring.forEach((space, i) => add(space, lay.ring[i], true));
  for (const [id, lane] of Object.entries(lay.lanes)) {
    c.paths[id].spaces.forEach((space, i) => add(space, lane.steps[i], false));
  }
  const tokens = el('g');
  svg.append(tokens);
  return { svg, tokens, lay };
}
export function placeTokens(board, players, active) {
  const { tokens, lay } = board;
  while (tokens.childElementCount < players.length) {
    const i = tokens.childElementCount;
    tokens.append(el('g', { class: 'token' },
      el('path', { d: 'M-11,-14 L11,-14 L15,10 L-15,10Z', fill: COLOURS[i] }),
      el('path', { d: 'M-6,-14 Q0,-26 6,-14', class: 'handle' }),
      el('text', { y: 3 }, (players[i].name[0] ?? '?').toUpperCase())));
  }
  const where = players.map((p) => JSON.stringify(p.pos));
  players.forEach((p, i) => {
    const spot = p.pos.path ? lay.lanes[p.pos.path].steps[p.pos.step] : lay.ring[p.pos.ring];
    const group = where.flatMap((w, j) => (w === where[i] ? [j] : []));
    const k = group.indexOf(i);
    const dx = (k - (group.length - 1) / 2) * 17;
    const token = tokens.children[i];
    token.style.transform = `translate(${spot.x + dx}px, ${spot.y + (p.pos.path ? -10 : 31)}px)`;
    token.classList.toggle('active', i === active);
  });
}
