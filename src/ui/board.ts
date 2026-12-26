import * as printed from '../content/printed.ts';
import { drawings } from './illustrations.ts';
import { reducedMotion } from './motion.ts';
import { withSymbols } from './symbols.ts';
import type { CardFace, Content, Effect, EffectSpace, PathId, Player, Position, RingSpace } from '../types.ts';

export const COLOURS = ['#ff8a5c', '#5cc8ff', '#b7e36a', '#e79bff', '#ffd84d', '#6fe0c0'];
export const ink = '#231f1b';
const paper = '#fff2da';
const red = '#c83325';
const gold = '#e78a15';
const blue = '#1e5982';
const yellow = '#f6c77c'; // Opportunity
const pink = '#efa48c'; // Experience, and squares that cost money
type Attributes = Record<string, string | number>;
export const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attributes = {}, ...kids: (Node | string)[]) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  n.append(...kids);
  return n;
};
export const group = (x: number, y: number, angle = 0) => el('g', { transform: `translate(${x} ${y}) rotate(${angle})` });
const box = (w: number, h: number, fill: string) => el('rect', {
  x: -w / 2, y: -h / 2, width: w, height: h, fill, stroke: ink, 'stroke-width': 2.5,
});
let ruler: CanvasRenderingContext2D | undefined;
function measure(str: string, size: number, weight: number) {
  ruler ??= document.createElement('canvas').getContext('2d')!;
  ruler.font = `${Math.min(900, Math.round(weight / 100) * 100)} ${size}px 'Arial Narrow', 'Liberation Sans', Arial, sans-serif`;
  return ruler.measureText(str).width;
}
// Every line shares one size and letter shape, chosen so that the longest fits.
// Letters are narrowed as far as squeeze allows before the size is reduced.
interface Style { fill?: string | string[]; weight?: number; squeeze?: number }
function printLines(g: SVGElement, lines: string[], place: (line: number) => number, size: number, width: number,
  { fill = ink, weight = 600, squeeze = .8 }: Style = {}) {
  const widths = lines.map((str) => measure(str, size, weight));
  const fit = Math.min(1, width / Math.max(...widths));
  const scale = Math.min(1, fit / squeeze);
  lines.forEach((str, i) => g.append(el('text', {
    y: place(i) + size * scale * .34, 'font-size': size * scale, 'font-weight': weight,
    fill: Array.isArray(fill) ? fill[i] : fill,
    ...(fit < 1 && { textLength: widths[i] * fit, lengthAdjust: 'spacingAndGlyphs' }),
  }, ...withSymbols(str, (symbol, kind) => el('tspan', { fill: kind === 'heart' ? red : gold }, symbol)))));
}
const print = (g: SVGElement, str: string, y: number, size: number, width: number, fill?: string, weight?: number) =>
  printLines(g, [str], () => y, size, width, { fill, weight, squeeze: .6 });
function wrap(text: string, size: number, weight: number, width: number) {
  const lines: string[] = [];
  // Numbers stay with their hearts and stars.
  for (const word of text.replace(/ (?=[♥★]|½$)/g, '\u00a0').split(' ')) {
    const longer = `${lines.at(-1)} ${word}`;
    if (lines.length && measure(longer, size, weight) <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}
// Wrapped paragraphs, centred between two heights in the largest letters that fit.
interface Paragraph { text: string; fill?: string; weight?: number }
function printText(g: SVGElement, paragraphs: Paragraph[], [top, bottom]: [number, number], width: number, largest: number) {
  for (let size = largest; ; size -= .5) {
    const wrapped = paragraphs.map(({ text, weight = 600 }) => {
      let lines = wrap(text, size, weight, width);
      // Even out the lines, rather than leaving a word alone on the last one.
      for (let narrow = width - 4; narrow > width / 2; narrow -= 4) {
        const even = wrap(text, size, weight, narrow);
        if (even.length > lines.length || even.some((line) => measure(line, size, weight) > narrow)) break;
        lines = even;
      }
      return lines;
    });
    const line = size * 1.15, gap = size * .35;
    const height = wrapped.flat().length * line + (wrapped.length - 1) * gap;
    if (height > bottom - top && size > 5) continue;
    let y = (top + bottom - height + line) / 2;
    wrapped.forEach((lines, i) => {
      const from = y;
      printLines(g, lines, (j) => from + j * line, size, width, paragraphs[i]);
      y += lines.length * line + gap;
    });
    return;
  }
}
function picture(g: SVGElement, id: string | number, y: number, scale = 1) {
  g.append(el('path', { d: drawings[id], transform: `translate(0 ${y}) scale(${scale}) translate(-50 -35)`,
    fill: '#fff4dc', stroke: ink, 'stroke-width': 1.9, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
}

// Career cells are indexed from the lower left of the 20 × 20 printing grid.
// The outer track starts at the lower right and runs clockwise.
const routes: Record<PathId, [x: number, y: number][]> = {
  farming: [[10,3],[10,4],[10,5],[10,6],[9,6],[8,6],[8,5],[8,4],[8,3]],
  university: [[4,3],[4,4],[5,4],[5,5],[5,6],[4,6],[3,6]],
  business: [[3,8],[4,8],[5,8],[6,8],[6,9],[6,10],[6,11],[5,11],[4,11],[4,10],[3,10]],
  sea: [[3,13],[4,13],[5,13],[6,13],[6,14],[6,15],[5,15],[4,15],[4,16]],
  politics: [[8,16],[8,15],[8,14],[8,13],[9,13],[10,13],[11,13],[11,14],[11,15],[10,15],[10,16]],
  hollywood: [[13,16],[13,15],[13,14],[13,13],[14,13],[15,13],[15,14],[15,15],[16,15]],
  uranium: [[16,11],[15,11],[14,11],[13,11],[13,10],[13,9],[13,8],[14,8],[15,8],[15,9],[16,9]],
  moon: [[16,6],[15,6],[14,6],[13,6],[12,6],[11,6],[11,5],[11,4],[12,4],[13,4],[14,4],[15,4],[15,3]],
};
const labels: Record<PathId, [x: number, y: number, title: string]> = {
  farming: [9.5, 4.95, 'Farming'], university: [3.55, 4.25, 'University'],
  business: [4.6, 9.5, 'Big Business'], sea: [4.6, 14.5, 'Going to Sea'],
  politics: [9.65, 14.85, 'Politics'], hollywood: [14.5, 15.5, 'Hollywood'],
  uranium: [15.35, 10.5, 'Uranium'], moon: [14.4, 5.5, 'Moon Expedition'],
};
interface Point { x: number; y: number }
interface Lane { steps: Point[]; start: number; exit: number }
interface Layout { ring: Point[]; lanes: Record<PathId, Lane> }
/** Where a square is, and which way up it is printed. */
export interface Place { pos: Position; spot: Point; angle: number }
export interface Board { svg: SVGSVGElement; tokens: SVGGElement; lay: Layout }

const entries = <T>(byPath: Record<PathId, T>) => Object.entries(byPath) as [PathId, T][];
const point = (x: number, y: number): Point => ({ x: x * 100, y: 2000 - y * 100 });
export function layout(c: Content): Layout {
  const ring = c.ring.map((_, i) => {
    const j = i % 8;
    let x = j ? 2 + 2 * j : 1.5, y = 1.5;
    for (let k = 0; k < Math.floor(i / 8); k++) [x, y] = [20 - y, x];
    return point(20 - x, y);
  });
  const lanes = {} as Layout['lanes'];
  for (const [id, path] of entries(c.paths)) {
    const start = c.ring.findIndex((s) => s.entrance === id);
    const steps = routes[id].map(([x, y]) => point(x + .5, y + .5));
    lanes[id] = { steps, start, exit: path.exit };
  }
  return { ring, lanes };
}

const captions: Record<number, string[]> = {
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
const isOpportunity = (s: RingSpace, i: number) => !s.corner && !s.entrance && !captions[i];
const ringBox = (s: RingSpace, i: number) => box(s.corner ? 300 : 200, 300,
  s.corner ? '#b4c6d0' : isOpportunity(s, i) ? yellow : s.entrance ? paper : pink);
function outside(g: SVGElement, c: Content, s: RingSpace, i: number, preview = false) {
  g.append(ringBox(s, i));
  if (isOpportunity(s, i)) {
    printLines(g, ['OPPORTUNITY', 'KNOCKS'], (j) => -20 + 42 * j, 34, 177, { weight: 900, squeeze: .7 });
  } else if (s.entrance) {
    const path = c.paths[s.entrance];
    print(g, 'MAY ' + s.name.toUpperCase(), -86, 26, 180, ink, 900);
    const degree = path.degrees === 'any' ? 'Any degree' : path.degrees && path.degrees[0] + ' degree';
    // Longer degrees take two lines, so they do not shrink the rest.
    const requirement = !degree ? [] : degree.length > 12 ? [path.degrees![0].toUpperCase(), 'DEGREE or'] : [degree.toUpperCase() + ' or'];
    const lines = s.entrance === 'university'
      ? ['Pay £500 tuition.', 'Earn a degree', 'and £2,000 raise.', 'Graduates must', 'throw again.']
      : ['Must have', ...requirement, 'prior experience', 'or pay', '£' + path.fee.toLocaleString('en-GB')];
    printLines(g, lines, (j) => -29 + 28 * j, 21, 173);
  } else if (!i) {
    print(g, 'PAYDAY', -40, 62, 244, ink, 950);
    const lines = preview ? printed.ring[i].slice(1) : captions[i];
    printLines(g, lines.slice(0, 2), (j) => [-97, 23][j], 22, 256);
    print(g, lines[2], 92, 29, 256);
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

type Label = [text: string, colour: string];
const units: Record<string, Label> = { joy: ['♥', red], renown: ['★', gold], cash: ['£', blue], salary: ['Salary', blue] };
function reward(e: Effect): Label {
  switch (e.op) {
    case 'gain': {
      const n = e.amount;
      const [unit, colour] = units[e.what];
      return [n >= 1000 ? (e.what === 'salary' ? '↑ ' : '') + '£' + n.toLocaleString('en-GB') : n + ' ' + unit, colour];
    }
    case 'gainPerPip': return [e.what === 'salary' ? '↑ £1k × die' : '£1k × die', blue];
    case 'lose': return ['−' + (e.fraction === 1 ? 'all ' : '½ ') + units[e.what][0], ink];
    case 'draw': return [e.count + (e.deck === 'invite' ? ' Opp.' : ' Exp.'), ink];
    case 'again': return ['Roll again', ink];
    case 'missTurn': return ['Miss turn', ink];
    case 'send': return [e.corner === 'lost' ? 'Park Bench' : 'Hospital', ink];
    case 'payOr': return ['£2k / Bench', ink];
    default: throw new Error(`No label for ${e.op}`);
  }
}

// Round just the outside corner of each bend, leaving adjoining edges flush.
function tile(steps: Point[], i: number) {
  const p = steps[i], a = steps[i - 1], b = steps[i + 1];
  if (!a || !b || a.x === b.x || a.y === b.y) return box(100, 100, paper);
  const x = Math.sign(2 * p.x - a.x - b.x), y = Math.sign(2 * p.y - a.y - b.y);
  return el('path', { d: 'M-50 -50H50V6Q50 50 6 50H-50Z', transform: `scale(${x} ${y})`,
    fill: paper, stroke: ink, 'stroke-width': 2.5 });
}
function inside(g: SVGElement, space: EffectSpace, steps: Point[], i: number, angle: number) {
  const face = group(0, 0, angle);
  g.append(tile(steps, i), face);
  const height = 86 - space.effects.length * 23;
  // Use longer lines only where they allow much larger text. Keep those clear of
  // rounded corners and arrows.
  let lines: string[] = [], size = 0, width = 0, best = 0;
  for (let limit = 10; limit <= 18; limit++) {
    const wrapped: string[] = [];
    for (const word of space.name.split(' ')) {
      if (wrapped.length && wrapped.at(-1)!.length + word.length < limit) wrapped[wrapped.length - 1] += ' ' + word;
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

function centre(svg: SVGElement) {
  const g = group(1000, 1000);
  svg.append(g);
  for (const [offset, fill] of [[-90, '#f5c66d'], [90, '#ed9b83']] as const) {
    const deck = group(0, offset);
    deck.append(box(280, 180, fill));
    g.append(deck);
  }
  g.append(el('path', { fill: red, d: 'M-105 -52C-214 -94 -185 -196 -118 -168C-72 -240 25 -142 -105 -52Z' }),
    el('path', { fill: gold, d: 'M92 -225L112 -157 186 -157 127 -116 149 -48 92 -90 32 -48 56 -116 -4 -157 69 -157Z' }));
  print(g, 'CAREERS', 0, 94, 352, ink, 1000);
  const pound = group(-118, 127, 27);
  print(pound, '£', 0, 166, 115, '#efce81', 900);
  pound.lastElementChild!.setAttribute('stroke', ink);
  pound.lastElementChild!.setAttribute('stroke-width', '3');
  g.append(pound);
  printLines(g, ['MONEY', 'FAME', 'HAPPINESS'], (j) => 75 + 28 * j, 19, 140);
}

function arrows(svg: SVGElement, ring: Point[], lane: Lane, id: PathId) {
  const first = lane.steps[0], last = lane.steps.at(-1)!;
  const entry = group(first.x, first.y, 90 * Math.floor(lane.start / 8));
  entry.append(el('path', { d: 'M0 42L-16 63H-7V76H7V63H16Z', fill: ink, stroke: paper, 'stroke-width': 3 }));
  const target = ring[lane.exit];
  const dx = target.x - last.x, dy = target.y - last.y;
  // The graduation arrow sits diagonally above the printed Food Bills heading.
  const graduation = id === 'university';
  const arrow = el('g', { transform: graduation ? 'translate(305 1295) rotate(135)'
    : `translate(${last.x + dx * .45} ${last.y + dy * .45}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI}) scale(.7)` });
  arrow.append(el('path', { d: 'M-48 -22H29V-34L67 0 29 34V22H-48Z', fill: '#ebae8c', stroke: ink, 'stroke-width': 3 }));
  const label = group(-4, 0, dx < 0 ? 180 : 0);
  printLines(label, graduation ? ['SALARY', '+ £2,000'] : ['COLLECT', 'EXPERIENCE'], (j) => -8 + 17 * j, 15, 76);
  arrow.append(label);
  svg.append(entry, arrow);
}

/** The same face with everything the original board says. */
export function fullFace(c: Content, pos: Position) {
  const g = el('g');
  if (pos.path) {
    const space = c.paths[pos.path].spaces[pos.step];
    const [fill, ...others] = new Set(space.effects.map((e) => reward(e)[1]));
    g.append(box(100, 100, paper));
    printText(g, [{ text: space.name }, { text: printed.paths[pos.path][pos.step], weight: 850, fill: others.length ? ink : fill }],
      [-45, 45], 86, 15);
    return g;
  }
  const space = c.ring[pos.ring];
  const text = printed.ring[pos.ring];
  // Opportunity Knocks and Payday already fit.
  if (!text || !pos.ring) { outside(g, c, space, pos.ring, true); return g; }
  g.append(ringBox(space, pos.ring));
  const width = space.corner ? 272 : 180;
  const panel = group(0, 0);
  if (space.corner) panel.setAttribute('class', 'diagonal');
  g.append(panel);
  const [heading, ...paragraphs] = text;
  print(panel, heading, -122, 27, width, ink, 900);
  if (!space.entrance) picture(panel, pos.ring, -70, .95);
  printText(panel, paragraphs.map((text) => ({ text })), [space.entrance ? -95 : -32, 142], width, 21);
  return g;
}

// Redraw the printed face upright, without the pawn, route arrows or board rotation.
export function squarePreview(c: Content, pos: Position) {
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

/** A card with everything the original says. */
export function cardFace(card: CardFace) {
  const [heading, ...text] = printed.card(card);
  const label = `${heading} ${text.join(' ')}`;
  const face = el('svg', { 'aria-hidden': 'true', viewBox: '-132 -82 264 164' });
  face.append(box(260, 160, card.deck === 'invite' ? yellow : pink));
  print(face, heading, -54, 25, 236, ink, 900);
  if (card.deck === 'knowhow') {
    // The number is printed much larger than the words around it.
    const [before, after] = text.shift()!.split(String(card.steps));
    face.append(el('text', { y: 8, 'font-size': 19, 'font-weight': 600, fill: ink },
      before, el('tspan', { 'font-size': 50, 'font-weight': 900 }, String(card.steps)), after));
  }
  printText(face, text.map((text) => ({ text })), [card.deck === 'knowhow' ? 20 : -36, 72], 236, 19);
  return { face, label };
}

/** How far this screen has turned the board, in degrees clockwise. Kept between games. */
export let turn = 0;

/** Where a spot on the board appears once turned. */
export function turned({ x, y }: Point): Point {
  for (let i = turn / 90 % 4; i > 0; i--) [x, y] = [2000 - y, x];
  return { x, y };
}

let shown = 0; // the angle on screen, which lags behind turn while the board moves
let frame = 0;

// Set the board and its pawns together. Separate CSS animations drift apart in Safari.
function showTurn({ svg, tokens }: Omit<Board, 'lay'>, angle: number) {
  shown = angle;
  const radians = angle * Math.PI / 180;
  tokens.style.setProperty('--turn', `${angle}deg`);
  // Shrink just enough on the way round for the corners to stay within the table.
  svg.style.transform = `rotate(${angle}deg) scale(${1 / (Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians)))})`;
}

export function turnBoard(board: Board) {
  cancelAnimationFrame(frame);
  turn += 90;
  if (reducedMotion()) { showTurn(board, turn); return; }
  // Give the board its own layer while it turns, so that it is not redrawn each time.
  const { style } = board.svg;
  style.willChange = 'transform';
  const from = shown;
  let start: number | undefined;
  const step = (now: number) => {
    start ??= now;
    const t = Math.min(1, (now - start) / 700);
    showTurn(board, from + (turn - from) * (1 - Math.cos(t * Math.PI)) / 2);
    if (t < 1) frame = requestAnimationFrame(step);
    else style.willChange = '';
  };
  frame = requestAnimationFrame(step);
}

/** Clicking a square calls onOpen with its place on the board. */
export function drawBoard(c: Content, onOpen: (space: RingSpace, place: Place) => void): Board {
  const lay = layout(c);
  const svg = el('svg', { viewBox: '-4 -4 2008 2008', 'aria-label': 'Careers board' });
  svg.append(el('rect', { x: -4, y: -4, width: 2008, height: 2008, fill: '#35261c' }),
    el('rect', { width: 2000, height: 2000, fill: '#6995a1' }));
  centre(svg);
  function spaceGroup(space: RingSpace, pos: Position, spot: Point, angle: number) {
    // Career tiles stay square to the board and only turn their printing.
    const g = group(spot.x, spot.y, pos.path ? 0 : angle);
    g.setAttribute('class', 'space');
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', space.name);
    const open = () => onOpen(space, { pos, spot, angle });
    g.onclick = open;
    g.onkeydown = (e) => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } };
    svg.append(g);
    return g;
  }
  c.ring.forEach((space, i) => outside(spaceGroup(space, { ring: i }, lay.ring[i], 90 * Math.floor(i / 8)), c, space, i));
  for (const [id, lane] of entries(lay.lanes)) {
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
  for (const [id, lane] of entries(lay.lanes)) arrows(details, lay.ring, lane, id);
  svg.append(details);
  const tokens = el('g', { 'pointer-events': 'none' });
  svg.append(tokens);
  cancelAnimationFrame(frame);
  showTurn({ svg, tokens }, turn);
  return { svg, tokens, lay };
}

export const limb = (length: number, width: number) => el('path', { d: `M0 0V${length}`, stroke: ink, 'stroke-width': width, 'stroke-linecap': 'round' });

// Joint origins are at the hip and knee. The shoe sits 44 units below the hip.
function leg(colour: string) {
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

export function pawn(player: Player, i: number, id = 'pawn') {
  const token = el('g', { class: 'token', 'aria-label': player.name });
  const gradient = el('linearGradient', { id: `${id}-${i}` });
  for (const [offset, shade, mix = 'black'] of [[0, '55%'], [.27, '79%', 'white'], [.55, '95%'], [1, '42%']] as const) {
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

export function boardSpot(lay: Layout, pos: Position) {
  return pos.path ? lay.lanes[pos.path].steps[pos.step] : lay.ring[pos.ring];
}

export function placeTokens({ tokens, lay }: Board, players: Player[], active: number) {
  const spots = players.map(({ pos }) => boardSpot(lay, pos));
  spots.forEach((spot, i) => {
    if (!tokens.children[i]) tokens.append(pawn(players[i], i));
    const here = spots.flatMap((s, j) => s === spot ? [j] : []);
    const k = here.indexOf(i);
    const scale = here.length === 1 ? 1 : players[i].pos.path ? .41 : .8;
    const dx = (k % 3 - (Math.min(here.length, 3) - 1) / 2) * 78 * scale;
    const dy = (here.length > 3 ? (k < 3 ? -50 : 50) * scale : 0);
    const token = tokens.children[i] as SVGGElement;
    // Pawns stay upright and side by side however the board is turned.
    token.style.transform = `translate(${spot.x}px, ${spot.y}px) rotate(calc(-1 * var(--turn))) translate(${dx}px, ${dy}px) scale(${scale})`;
    token.classList.toggle('active', i === active);
  });
}
