import { drawings } from './illustrations.js';
import { withSymbols } from './symbols.js';

export const COLOURS = ['#ff8a5c', '#5cc8ff', '#b7e36a', '#e79bff', '#ffd84d', '#6fe0c0'];
export const ink = '#231f1b';
const paper = '#fff2da';
const red = '#c83325';
const gold = '#e78a15';
const blue = '#1e5982';
export const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
export const group = (x, y, angle = 0) => el('g', { transform: `translate(${x} ${y}) rotate(${angle})` });
const box = (w, h, fill, r = 0) => el('rect', {
  x: -w / 2, y: -h / 2, width: w, height: h, fill, rx: r, stroke: ink, 'stroke-width': 2.5,
});
let ruler;
function measure(str, size, weight) {
  ruler ??= document.createElement('canvas').getContext('2d');
  ruler.font = `${Math.min(900, Math.round(weight / 100) * 100)} ${size}px 'Arial Narrow', 'Liberation Sans', Arial, sans-serif`;
  return ruler.measureText(str).width;
}
// Every line shares one size and letter shape, chosen so that the longest fits.
// Letters are narrowed as far as squeeze allows before the size is reduced.
function printLines(g, lines, place, size, width, { fill = ink, weight = 600, squeeze = .8 } = {}) {
  const widths = lines.map((str) => measure(str, size, weight));
  const fit = Math.min(1, width / Math.max(...widths));
  const scale = Math.min(1, fit / squeeze);
  lines.forEach((str, i) => g.append(el('text', {
    y: place(i) + size * scale * .34, 'font-size': size * scale, 'font-weight': weight,
    fill: Array.isArray(fill) ? fill[i] : fill,
    ...(fit < 1 && { textLength: widths[i] * fit, lengthAdjust: 'spacingAndGlyphs' }),
  }, ...withSymbols(str, (symbol, kind) => el('tspan', { fill: kind === 'heart' ? red : gold }, symbol)))));
}
const print = (g, str, y, size, width, fill, weight) => printLines(g, [str], () => y, size, width, { fill, weight, squeeze: .6 });
function picture(g, id, y, scale = 1) {
  g.append(el('path', { d: drawings[id], transform: `translate(0 ${y}) scale(${scale}) translate(-50 -35)`,
    fill: '#fff4dc', stroke: ink, 'stroke-width': 1.9, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
}

// Career cells are indexed from the lower left of the 20 × 20 printing grid.
// The outer track starts at the lower right and runs clockwise.
const routes = {
  farming: [[10,3],[10,4],[10,5],[10,6],[9,6],[8,6],[8,5],[8,4],[8,3]],
  university: [[4,3],[4,4],[5,4],[5,5],[5,6],[4,6],[3,6]],
  business: [[3,8],[4,8],[5,8],[6,8],[6,9],[6,10],[6,11],[5,11],[4,11],[4,10],[3,10]],
  sea: [[3,13],[4,13],[5,13],[6,13],[6,14],[6,15],[5,15],[4,15],[4,16]],
  politics: [[8,16],[8,15],[8,14],[8,13],[9,13],[10,13],[11,13],[11,14],[11,15],[10,15],[10,16]],
  hollywood: [[13,16],[13,15],[13,14],[13,13],[14,13],[15,13],[15,14],[15,15],[16,15]],
  uranium: [[16,11],[15,11],[14,11],[13,11],[13,10],[13,9],[13,8],[14,8],[15,8],[15,9],[16,9]],
  moon: [[16,6],[15,6],[14,6],[13,6],[12,6],[11,6],[11,5],[11,4],[12,4],[13,4],[14,4],[15,4],[15,3]],
};
const labels = {
  farming: [9.5, 4.95, 'Farming'], university: [3.55, 4.25, 'University'],
  business: [4.6, 9.5, 'Big Business'], sea: [4.6, 14.5, 'Going to Sea'],
  politics: [9.65, 14.85, 'Politics'], hollywood: [14.5, 15.5, 'Hollywood'],
  uranium: [15.35, 10.5, 'Uranium'], moon: [14.4, 5.5, 'Moon Expedition'],
};
const point = (x, y) => ({ x: x * 100, y: 2000 - y * 100 });
export function layout(c) {
  const ring = c.ring.map((_, i) => {
    const j = i % 8;
    let x = j ? 2 + 2 * j : 1.5, y = 1.5;
    for (let k = 0; k < Math.floor(i / 8); k++) [x, y] = [20 - y, x];
    return point(20 - x, y);
  });
  const lanes = {};
  for (const [id, path] of Object.entries(c.paths)) {
    const start = c.ring.findIndex((s) => s.entrance === id);
    const steps = routes[id].map(([x, y]) => point(x + .5, y + .5));
    lanes[id] = { steps, start, exit: path.exit };
  }
  return { ring, lanes };
}

const captions = {
  0: ['Collect salary as you pass', 'DOUBLE if you land here', '←  START HERE  ←'],
  2: ['Pay tax on salary', 'Up to £3,000 · 10%', '£3,001–9,999 · 50%', '£10,000 or over · 90%', 'Pay in CASH'],
  6: ['Spend up to one', 'year’s salary.', '1 ♥ per £1,000', 'Lose 1 ♥ for', 'just looking.'],
  8: ['Roll 5 or LESS', 'or pay the doctor', 'half your salary.'],
  10: ['Pay ¼ of your', 'cash on hand', 'for groceries.'],
  13: ['Buy up to 2 pictures', 'at £3,000 each.', 'Roll one die for', '★ per picture.'],
  16: ['Roll 7, 11 or doubles', 'or spend half your', 'cash on a new suit.'],
  18: ['Pay ½ your salary', 'for this year’s', 'house payment.', 'Pay in CASH.'],
  21: ['Roll one die.', 'Pay 10% of your', 'cash for each', 'point thrown.'],
  24: ['Score 4 ♥ on arrival.', 'Stay for 2 ♥ on a', 'roll of 7 or less.'],
  26: ['Buy at £3,000', 'per block. Roll', 'once per block.', 'Collect £1,000', 'per pip.'],
  29: ['Buy a yacht', '£2,000 · 4 ♥', '£8,000 · 8 ♥', '£16,000 · 12 ♥'],
  31: ['Buy a statue', '£4,000 · 4 ★', '£8,000 · 10 ★', '£12,000 · 16 ★'],
};
function outside(g, c, s, i, preview = false) {
  const opportunity = !s.corner && !s.entrance && !captions[i];
  g.append(box(s.corner ? 300 : 200, 300, s.corner ? '#b4c6d0' : opportunity ? '#f6c77c' : s.entrance ? paper : '#efa48c'));
  if (opportunity) {
    printLines(g, ['OPPORTUNITY', 'KNOCKS'], (j) => -20 + 42 * j, 34, 177, { weight: 900, squeeze: .7 });
  } else if (s.entrance) {
    const path = c.paths[s.entrance];
    print(g, 'MAY ' + s.name.toUpperCase(), -86, 26, 180, ink, 900);
    const degree = path.degrees === 'any' ? 'Any degree' : path.degrees && path.degrees[0] + ' degree';
    // Longer degrees take two lines, so they do not shrink the rest.
    const requirement = !degree ? [] : degree.length > 12 ? [path.degrees[0].toUpperCase(), 'DEGREE or'] : [degree.toUpperCase() + ' or'];
    const lines = s.entrance === 'university'
      ? ['Pay £500 tuition.', 'Earn a degree', 'and £2,000 raise.', 'Graduates must', 'throw again.']
      : ['Must have', ...requirement, 'prior experience', 'or pay', '£' + path.fee.toLocaleString('en-GB')];
    printLines(g, lines, (j) => -29 + 28 * j, 21, 173);
  } else if (!i) {
    print(g, 'PAYDAY', -40, 62, 244, ink, 950);
    printLines(g, captions[i].slice(0, 2), (j) => [-97, 23][j], 22, 256);
    print(g, captions[i][2], 92, 29, 256);
  } else {
    const panel = group(0, 0, s.corner && !preview ? -45 : 0);
    if (s.corner) panel.setAttribute('class', 'diagonal');
    g.append(panel);
    const w = s.corner ? 196 : i === 10 ? 132 : 178;
    print(panel, s.name.toUpperCase(), -100, 27, w, ink, 900);
    picture(panel, i, -42, 1.12);
    printLines(panel, captions[i], (j) => 19 + j * 25, 21, w);
  }
}

function reward(e) {
  const n = e.amount;
  const symbols = { joy: ['♥', red], renown: ['★', gold], cash: ['£', blue], salary: ['Salary', blue] };
  const [unit, colour] = symbols[e.what] ?? [];
  switch (e.op) {
    case 'gain': return [n >= 1000 ? (e.what === 'salary' ? '↑ ' : '') + '£' + n.toLocaleString('en-GB') : n + ' ' + unit, colour];
    case 'gainPerPip': return [e.what === 'salary' ? '↑ £1k × die' : '£1k × die', blue];
    case 'lose': return ['−' + (e.fraction === 1 ? 'all ' : '½ ') + unit, ink];
    case 'draw': return [e.count + (e.deck === 'invite' ? ' Opp.' : ' Exp.'), ink];
    case 'again': return ['Roll again', ink];
    case 'missTurn': return ['Miss turn', ink];
    case 'send': return [e.corner === 'lost' ? 'Park Bench' : 'Hospital', ink];
    case 'payOr': return ['£2k / Bench', ink];
  }
}

// Round just the outside corner of each bend, leaving adjoining edges flush.
function tile(steps, i) {
  const p = steps[i], a = steps[i - 1], b = steps[i + 1];
  if (!a || !b || a.x === b.x || a.y === b.y) return box(100, 100, paper);
  const x = Math.sign(2 * p.x - a.x - b.x), y = Math.sign(2 * p.y - a.y - b.y);
  return el('path', { d: 'M-50 -50H50V6Q50 50 6 50H-50Z', transform: `scale(${x} ${y})`,
    fill: paper, stroke: ink, 'stroke-width': 2.5 });
}
function inside(g, space, steps, i, angle) {
  const face = group(0, 0, angle);
  g.append(tile(steps, i), face);
  const height = 86 - space.effects.length * 23;
  // Use longer lines only where they allow much larger text. Keep those clear of
  // rounded corners and arrows.
  let lines, size, width, best = 0;
  for (let limit = 10; limit <= 18; limit++) {
    const wrapped = [];
    for (const word of space.name.split(' ')) {
      if (wrapped.length && wrapped.at(-1).length + word.length < limit) wrapped[wrapped.length - 1] += ' ' + word;
      else wrapped.push(word);
    }
    const line = Math.min(18, height / wrapped.length);
    const room = limit === 10 ? 84 : 74;
    const widest = Math.max(...wrapped.map((str) => measure(str, line, 600)));
    const printed = line * Math.min(1, room / widest / .8);
    if (printed > best * 1.2) [lines, size, width, best] = [wrapped, line, room, printed];
  }
  printLines(face, lines, (j) => -43 + height / 2 + (j - (lines.length - 1) / 2) * size, size, width);
  const rewards = space.effects.map(reward);
  printLines(face, rewards.map(([label]) => label), (j) => -31 + height + j * 23, 22, 79,
    { fill: rewards.map(([, colour]) => colour), weight: 850 });
}

function centre(svg) {
  const g = group(1000, 1000);
  svg.append(g);
  for (const [offset, fill] of [[-90, '#f5c66d'], [90, '#ed9b83']]) {
    const deck = group(0, offset);
    deck.append(box(280, 180, fill));
    g.append(deck);
  }
  g.append(el('path', { fill: red, d: 'M-105 -52C-214 -94 -185 -196 -118 -168C-72 -240 25 -142 -105 -52Z' }),
    el('path', { fill: gold, d: 'M92 -225L112 -157 186 -157 127 -116 149 -48 92 -90 32 -48 56 -116 -4 -157 69 -157Z' }));
  print(g, 'CAREERS', 0, 94, 352, ink, 1000);
  const pound = group(-118, 127, 27);
  print(pound, '£', 0, 166, 115, '#efce81', 900);
  pound.lastChild.setAttribute('stroke', ink);
  pound.lastChild.setAttribute('stroke-width', 3);
  g.append(pound);
  printLines(g, ['MONEY', 'FAME', 'HAPPINESS'], (j) => 75 + 28 * j, 19, 140);
}

function arrows(svg, ring, lane, id) {
  const first = lane.steps[0], last = lane.steps.at(-1);
  const entry = group(first.x, first.y, 90 * Math.floor(lane.start / 8));
  entry.append(el('path', { d: 'M0 42L-16 63H-7V76H7V63H16Z', fill: ink, stroke: paper, 'stroke-width': 3 }));
  const target = ring[lane.exit];
  const dx = target.x - last.x, dy = target.y - last.y;
  // The graduation arrow sits diagonally above the printed Food Bills heading.
  const arrow = id === 'university' ? group(305, 1295, 135)
    : group(last.x + dx * .45, last.y + dy * .45, Math.atan2(dy, dx) * 180 / Math.PI);
  if (id !== 'university') arrow.setAttribute('transform', arrow.getAttribute('transform') + ' scale(.7)');
  arrow.append(el('path', { d: 'M-48 -22H29V-34L67 0 29 34V22H-48Z', fill: '#ebae8c', stroke: ink, 'stroke-width': 3 }));
  const label = group(-4, 0, dx < 0 ? 180 : 0);
  printLines(label, id === 'university' ? ['SALARY', '+ £2,000'] : ['COLLECT', 'EXPERIENCE'], (j) => -8 + 17 * j, 15, 76);
  arrow.append(label);
  svg.append(entry, arrow);
}

// Redraw the printed face upright, without the pawn, route arrows or board rotation.
export function squarePreview(c, pos) {
  const svg = el('svg', { 'aria-hidden': 'true' });
  if (pos.path) {
    svg.setAttribute('viewBox', '-52 -52 104 104');
    inside(svg, c.paths[pos.path].spaces[pos.step], [], 0, 0);
  } else {
    const space = c.ring[pos.ring];
    svg.setAttribute('viewBox', space.corner ? '-152 -152 304 304' : '-102 -152 204 304');
    outside(svg, c, space, pos.ring, true);
  }
  return svg;
}

/** How far this screen has turned the board, in degrees clockwise. Kept between games. */
export let turn = 0;

/** Where a spot on the board appears once turned. */
export function turned({ x, y }) {
  for (let i = turn / 90 % 4; i > 0; i--) [x, y] = [2000 - y, x];
  return { x, y };
}

let shown = 0; // the angle on screen, which lags behind turn while the board moves
let frame;

// Set the board and its pawns together. Separate CSS animations drift apart in Safari.
function showTurn({ svg, tokens }, angle) {
  shown = angle;
  const radians = angle * Math.PI / 180;
  tokens.style.setProperty('--turn', `${angle}deg`);
  // Shrink just enough on the way round for the corners to stay within the table.
  svg.style.transform = `rotate(${angle}deg) scale(${1 / (Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians)))})`;
}

export function turnBoard(board) {
  cancelAnimationFrame(frame);
  turn += 90;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return showTurn(board, turn);
  // Give the board its own layer while it turns, so that it is not redrawn each time.
  const { style } = board.svg;
  style.willChange = 'transform';
  const from = shown;
  let start;
  const step = (now) => {
    start ??= now;
    const t = Math.min(1, (now - start) / 700);
    showTurn(board, from + (turn - from) * (1 - Math.cos(t * Math.PI)) / 2);
    if (t < 1) frame = requestAnimationFrame(step);
    else style.willChange = '';
  };
  frame = requestAnimationFrame(step);
}

/** Pointing at a square calls onPick. Clicking it also calls onOpen with its place on the board. */
export function drawBoard(c, onPick, onOpen) {
  const lay = layout(c);
  const svg = el('svg', { viewBox: '-14 -14 2028 2028', 'aria-label': 'Careers board' });
  svg.append(el('rect', { x: -14, y: -14, width: 2028, height: 2028, fill: '#35261c' }),
    el('rect', { width: 2000, height: 2000, fill: '#6995a1' }));
  centre(svg);
  function spaceGroup(space, pos, spot, angle) {
    // Career tiles stay square to the board and only turn their printing.
    const g = group(spot.x, spot.y, pos.path ? 0 : angle);
    g.setAttribute('class', 'space');
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', space.name);
    const pick = () => onPick(space);
    const open = () => { pick(); onOpen(space, { pos, spot, angle }); };
    for (const event of ['mouseenter', 'focus']) g.addEventListener(event, pick);
    g.onclick = open;
    g.onkeydown = (e) => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } };
    svg.append(g);
    return g;
  }
  c.ring.forEach((space, i) => outside(spaceGroup(space, { ring: i }, lay.ring[i], 90 * Math.floor(i / 8)), c, space, i));
  for (const [id, lane] of Object.entries(lay.lanes)) {
    const angle = 90 * Math.floor(lane.start / 8);
    const [x, y, title] = labels[id];
    const spot = point(x, y);
    const label = group(spot.x, spot.y, angle);
    const wide = ['business','sea','moon','uranium'].includes(id);
    const art = group(0, wide ? 62 : 40);
    picture(art, id, 0, .84);
    label.append(art);
    const heading = group(0, wide ? -50 : -30);
    print(heading, title[0], -13, 49, 58, ink, 950);
    print(heading, title.slice(1).toUpperCase(), 22, 20, 86, ink, 800);
    label.append(heading);
    svg.append(label);
    c.paths[id].spaces.forEach((space, i) => inside(spaceGroup(space, { path: id, step: i }, lane.steps[i], angle), space, lane.steps, i, angle));
  }
  const details = el('g', { 'pointer-events': 'none' });
  for (const [id, lane] of Object.entries(lay.lanes)) arrows(details, lay.ring, lane, id);
  svg.append(details);
  const tokens = el('g', { 'pointer-events': 'none' });
  svg.append(tokens);
  cancelAnimationFrame(frame);
  showTurn({ svg, tokens }, turn);
  return { svg, tokens, lay };
}

export const limb = (length, width) => el('path', { d: `M0 0V${length}`, stroke: ink, 'stroke-width': width, 'stroke-linecap': 'round' });

// Joint origins are at the hip and knee. The shoe sits 44 units below the hip.
function leg(colour) {
  const thigh = el('g', { class: 'thigh' });
  const shin = el('g', { class: 'shin' });
  const knee = group(0, 21);
  shin.append(limb(21, 10),
    el('path', { d: 'M-6 15H5L9 19Q19 19 17 26H-7Z', fill: colour, stroke: ink, 'stroke-width': 3 }),
    el('path', { d: 'M-6 24H16', stroke: paper, 'stroke-width': 3 }));
  knee.append(shin);
  thigh.append(limb(21, 10), knee);
  return thigh;
}

export function pawn(player, i, id = 'pawn') {
  const token = el('g', { class: 'token', 'aria-label': player.name });
  const gradient = el('linearGradient', { id: `${id}-${i}` });
  for (const [offset, shade, mix = 'black'] of [[0, '55%'], [.27, '79%', 'white'], [.55, '95%'], [1, '42%']]) {
    gradient.append(el('stop', { offset, 'stop-color': `color-mix(in srgb, ${COLOURS[i]} ${shade}, ${mix})` }));
  }
  const paint = `url(#${id}-${i})`;
  const legs = el('g', { class: 'legs', visibility: 'hidden' });
  for (const x of [-10, 10]) {
    const hip = group(x, -44);
    hip.append(leg(COLOURS[i]));
    legs.append(hip);
  }
  const base = group(0, 38);
  base.append(legs);
  const body = el('g', { class: 'body' });
  token.append(gradient, el('ellipse', { cx: 3, cy: 39, rx: 39, ry: 10, fill: '#20181255' }), base, body);
  body.append(
    el('path', { class: 'pawn-body', fill: paint, stroke: ink, 'stroke-width': 3,
      d: 'M-37 34Q-37 28 -29 24Q-13 10 -13 -9C-29 -21 -21 -49 0 -49C21 -49 29 -21 13 -9Q13 10 29 24Q37 28 37 34C37 48 -37 48 -37 34Z' }),
    el('path', { d: 'M-29 24Q0 34 29 24M-14 -9Q0 -4 14 -9', fill: 'none', stroke: '#231f1b88', 'stroke-width': 3 }),
    el('ellipse', { cx: -8, cy: -39, rx: 6, ry: 4, fill: '#ffffffac' }));
  print(body, player.name[0].toUpperCase(), 12, 23, 26, ink, 900);
  return token;
}

export function boardSpot(lay, pos) {
  return pos.path ? lay.lanes[pos.path].steps[pos.step] : lay.ring[pos.ring];
}

export function placeTokens({ tokens, lay }, players, active) {
  const spots = players.map(({ pos }) => boardSpot(lay, pos));
  spots.forEach((spot, i) => {
    if (!tokens.children[i]) tokens.append(pawn(players[i], i));
    const here = spots.flatMap((s, j) => s === spot ? [j] : []);
    const k = here.indexOf(i);
    const scale = here.length === 1 ? 1 : players[i].pos.path ? .41 : .8;
    const dx = (k % 3 - (Math.min(here.length, 3) - 1) / 2) * 78 * scale;
    const dy = (here.length > 3 ? (k < 3 ? -50 : 50) * scale : 0);
    const token = tokens.children[i];
    // Pawns stay upright and side by side however the board is turned.
    token.style.transform = `translate(${spot.x}px, ${spot.y}px) rotate(calc(-1 * var(--turn))) translate(${dx}px, ${dy}px) scale(${scale})`;
    token.classList.toggle('active', i === active);
  });
}
