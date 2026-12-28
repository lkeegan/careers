import * as printed from '../content/printed.ts';
import { drawings } from './illustrations.ts';
import { reducedMotion } from './motion.ts';
import { withSymbols } from './symbols.ts';
import type { CardFace, Content, Effect, PathId, Player, Position, RingSpace, Stat } from '../types.ts';

export const COLOURS = ['#ff8a5c', '#5cc8ff', '#b7e36a', '#e79bff', '#ffd84d', '#6fe0c0'];
export const ink = '#231f1b';
const paper = '#fff2da';
const red = '#c83325';
const gold = '#e78a15';
const blue = '#1e5982';
const grey = '#b4c6d0';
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
const widths = new Map<string, number>();
/** The width of some text. Measured once, as widths grow in step with the size. */
function measure(str: string, size: number, weight: number) {
  const key = `${weight} ${str}`;
  let width = widths.get(key);
  if (width === undefined) {
    ruler ??= document.createElement('canvas').getContext('2d')!;
    ruler.font = `${Math.min(900, Math.round(weight / 100) * 100)} 100px 'Arial Narrow', 'Liberation Sans', Arial, sans-serif`;
    widths.set(key, width = ruler.measureText(str).width / 100);
  }
  return width * size;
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
interface Paragraph { text: string; fill?: string; weight?: number }
interface Line extends Paragraph { y: number }
/** Wrap paragraphs downwards from a height, where the room may depend on how far down a line reaches. */
function wrap(paragraphs: Paragraph[], size: number, top: number, room: (bottom: number) => number) {
  const height = size * 1.15;
  const placed: Line[] = [];
  let fits = true;
  let y = top;
  for (const { text, fill, weight = 600 } of paragraphs) {
    // Numbers stay with their hearts and stars.
    const words = text.replace(/ (?=[♥★]|½$)/g, '\u00a0').split(' ');
    const within = (inset: number) => {
      const lines = [''];
      let ok = true;
      for (const word of words) {
        const width = () => room(y + lines.length * height) - inset;
        const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
        if (longer === word || measure(longer, size, weight) <= width()) lines[lines.length - 1] = longer;
        else lines.push(word);
        ok &&= measure(lines.at(-1)!, size, weight) <= width();
      }
      return { lines, ok };
    };
    let best = within(0);
    fits &&= best.ok;
    // Even out the lines, rather than leaving a word alone on the last one.
    for (let inset = 4; best.ok; inset += 4) {
      const even = within(inset);
      if (!even.ok || even.lines.length > best.lines.length) break;
      best = even;
    }
    for (const line of best.lines) {
      placed.push({ text: line, fill, weight, y: y + height / 2 });
      y += height;
    }
    y += size * .35;
  }
  return { placed, fits, bottom: y - size * .35 };
}
/** Print paragraphs between two heights in the largest letters that fit. */
function printText(g: SVGElement, paragraphs: Paragraph[], [top, bottom]: [number, number], room: number | ((bottom: number) => number), largest: number) {
  const width = typeof room === 'number' ? () => room : room;
  let size = largest;
  let text = wrap(paragraphs, size, top, width);
  while ((!text.fits || text.bottom > bottom) && size > 5) text = wrap(paragraphs, size -= .5, top, width);
  // Centre the block, unless it has been shaped to fit where it is.
  const down = typeof room === 'number' ? (bottom - text.bottom) / 2 : 0;
  for (const { text: line, y, ...style } of text.placed) printLines(g, [line], () => y + down, size, width(y), style);
}
function picture(g: SVGElement, id: string | number, y: number, scale = 1) {
  g.append(el('path', { d: drawings[id], transform: `translate(0 ${y}) scale(${scale}) translate(-50 -35)`,
    fill: '#fff4dc', stroke: ink, 'stroke-width': 1.9, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
}

// Career cells are indexed from the lower left of the 20 × 20 printing grid.
// The outer track starts at the lower right and runs clockwise.
const routes: Record<PathId, [x: number, y: number][]> = {
  farming: [[9,3],[9,4],[9,5],[9,6],[8,6],[7,6],[7,5],[7,4],[7,3]],
  university: [[4,3],[4,4],[5,4],[5,5],[5,6],[4,6],[3,6]],
  business: [[3,8],[4,8],[5,8],[6,8],[6,9],[6,10],[6,11],[5,11],[4,11],[4,10],[3,10]],
  sea: [[3,13],[4,13],[5,13],[6,13],[6,14],[6,15],[5,15],[4,15],[4,16]],
  politics: [[8,16],[8,15],[8,14],[8,13],[9,13],[10,13],[11,13],[11,14],[11,15],[10,15],[10,16]],
  hollywood: [[13,16],[13,15],[13,14],[13,13],[14,13],[15,13],[15,14],[15,15],[16,15]],
  uranium: [[16,11],[15,11],[14,11],[13,11],[13,10],[13,9],[13,8],[14,8],[15,8],[15,9],[16,9]],
  moon: [[16,6],[15,6],[14,6],[13,6],[12,6],[11,6],[11,5],[11,4],[12,4],[13,4],[14,4],[15,4],[15,3]],
};
// Names are laid out as on the original, around the cell above each picture.
// The words that start with a capital have an oversized first letter.
type Word = [text: string, x: number, y: number, width?: number];
const labels: Record<PathId, { cell: [x: number, y: number]; words: Word[]; art: number }> = {
  farming: { cell: [8, 5], words: [['Farming', 0, 16]], art: 125 },
  university: { cell: [3, 5], words: [['University', 82, 30, 124]], art: 135 },
  business: { cell: [5, 9], words: [['BIG', -112, -8], ['Business', -28, 22, 130]], art: 120 },
  sea: { cell: [5, 14], words: [['GOING TO', 0, -20], ['Sea', 0, 38]], art: 125 },
  politics: { cell: [9, 14], words: [['Politics', -42, 18, 130]], art: 120 },
  hollywood: { cell: [14, 14], words: [['Holly-', 0, 8], ['WOOD', 15, 32]], art: 120 },
  uranium: { cell: [14, 10], words: [['Uranium', -52, 2, 130], ['PROSPECTING', -14, 28, 112], ['in', 0, 76], ['PERU', 0, 100]], art: 162 },
  moon: { cell: [12, 5], words: [['EXPEDITION', 0, -8], ['TO THE', 0, 18], ['Moon', 0, 80]], art: 160 },
};
export interface Point { x: number; y: number }
interface Lane { steps: Point[]; start: number; exit: number }
interface Layout { ring: Point[]; lanes: Record<PathId, Lane> }
/** Where a square is, and which way up it is printed. */
export interface Place { pos: Position; spot: Point; angle: number }
/** Pawns have a drawing of their own on top, so that moving them does not redraw the board. */
export interface Board { svg: SVGSVGElement; tokens: SVGSVGElement; lay: Layout }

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

/** Print a word of a career's name, standing on a line. */
function nameWord(g: SVGElement, [text, x, y, width = 90]: Word) {
  const word = (str: string, x: number, size: number, width: number, weight: number) => {
    const part = group(x, 0);
    print(part, str, y - size * .34, size, width, ink, weight);
    g.append(part);
  };
  if (!/^[A-Z][a-z]/.test(text)) { word(text, x, 20, width, 800); return; }
  const rest = text.slice(1).toUpperCase();
  const initial = measure(text[0], 56, 950) + 2;
  const others = Math.min(measure(rest, 20, 800), width - initial);
  word(text[0], x - others / 2, 56, initial, 950);
  word(rest, x + initial / 2, 20, others, 800);
}

function outside(c: Content, i: number, upright: boolean) {
  const s = c.ring[i];
  const text = printed.ring[i];
  const g = el('g');
  g.append(box(s.corner ? 300 : 200, 300, s.corner ? grey : s.entrance ? paper : text ? pink : yellow));
  if (!text) {
    printLines(g, ['OPPORTUNITY', 'KNOCKS'], (j) => -20 + 42 * j, 34, 177, { weight: 900, squeeze: .7 });
    return g;
  }
  const [heading, ...lines] = text;
  const paragraphs = lines.map((text) => ({ text }));
  if (!i) {
    print(g, heading, -40, 62, 244, ink, 950);
    printLines(g, lines.slice(0, 2), (j) => [-97, 23][j], 22, 256);
    print(g, lines[2], 92, 29, 256);
  } else if (s.corner && !upright) {
    // Printed diagonally, with shorter lines towards the outer corner.
    const panel = group(0, 0, -45);
    panel.setAttribute('class', 'diagonal');
    g.append(panel);
    picture(panel, i, -108, .95);
    print(panel, heading, -56, 27, 270, ink, 900);
    printText(panel, paragraphs, [-36, 185], (bottom) => 2 * (200 - Math.max(40, Math.abs(bottom))), 21);
  } else {
    const panel = el('g', s.corner ? { class: 'diagonal' } : {});
    g.append(panel);
    // Keep clear of the arrows that point in from above.
    const top = s.entrance ? -104 : i === c.paths.university.exit ? -78 : -122;
    const width = s.corner ? 272 : 180;
    print(panel, heading, top, 27, width, ink, 900);
    if (!s.entrance) picture(panel, i, top + 52, .95);
    printText(panel, paragraphs, [top + (s.entrance ? 22 : 90), 142], width, 21);
  }
  return g;
}

const colours: Record<Stat, string> = { joy: red, renown: gold, cash: blue, salary: blue };
const colour = (e: Effect) => (e.op === 'gain' || e.op === 'gainPerPip' ? colours[e.what] : ink);

/** Whether a lane turns at a step. */
function bends(steps: Point[], i: number) {
  const a = steps[i - 1], b = steps[i + 1];
  return !!a && !!b && a.x !== b.x && a.y !== b.y;
}
// Round just the outside corner of each bend, leaving adjoining edges flush.
function tile(steps: Point[], i: number) {
  if (!bends(steps, i)) return box(100, 100, paper);
  const p = steps[i], a = steps[i - 1], b = steps[i + 1];
  const x = Math.sign(2 * p.x - a.x - b.x), y = Math.sign(2 * p.y - a.y - b.y);
  return el('path', { d: 'M-50 -50H50V6Q50 50 6 50H-50Z', transform: `scale(${x} ${y})`,
    fill: paper, stroke: ink, 'stroke-width': 2.5 });
}
function inside(c: Content, path: PathId, step: number, steps: Point[] = [], angle = 0) {
  const space = c.paths[path].spaces[step];
  const [fill, ...others] = new Set(space.effects.map(colour));
  const face = group(0, 0, angle);
  // Keep clear of the arrows into the first square and out of the last one.
  const last = step === steps.length - 1;
  const bottom = last ? 34 : steps.length && !step ? 40 : 44;
  printText(face, [{ text: space.name }, { text: printed.paths[path][step], weight: 850, fill: others.length ? ink : fill }],
    [-44, bottom], last || bends(steps, step) ? 78 : 84, 15);
  const g = el('g');
  g.append(tile(steps, step), face);
  return g;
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

function arrows(svg: SVGElement, lane: Lane, id: PathId) {
  const first = lane.steps[0], last = lane.steps.at(-1)!;
  const entry = group(first.x, first.y, 90 * Math.floor(lane.start / 8));
  entry.append(el('path', { d: 'M0 42L-16 63H-7V76H7V63H16Z', fill: ink, stroke: paper, 'stroke-width': 3 }));
  // As on the original, the back corner of an exit arrow touches the side of the
  // last square, and the arrow points down across the corner of that square.
  const graduation = id === 'university';
  const [height, length, width] = graduation ? [44, 100, 56] : [27, 95, 37];
  const head = length - 34, middle = -width / 2;
  const exit = group(last.x, last.y, 90 * Math.floor(lane.exit / 8));
  const arrow = group(50, 50 - height, 125);
  arrow.append(el('path', { d: `M0 0H${head}V15L${length} ${middle}L${head} ${-width - 15}V${-width}H0Z`,
    fill: graduation ? grey : '#ebae8c', stroke: ink, 'stroke-width': 3 }));
  const label = group(length * .4, middle, 180);
  const words = graduation ? ['INCREASE', 'SALARY BY', '£2,000'] : ['COLLECT', 'EXPERIENCE'];
  printLines(label, words, (j) => (j - (words.length - 1) / 2) * 15, 13, 66);
  arrow.append(label);
  exit.append(arrow);
  svg.append(entry, exit);
}

/** The printed face of a square, without the pawn, route arrows or board rotation. */
export function squareFace(c: Content, pos: Position, upright = true) {
  const size = pos.path ? [104, 104] : c.ring[pos.ring].corner ? [304, 304] : [204, 304];
  return el('svg', { 'aria-hidden': 'true', viewBox: [-size[0] / 2, -size[1] / 2, ...size].join(' ') },
    pos.path ? inside(c, pos.path, pos.step) : outside(c, pos.ring, upright));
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

/** How far this screen has turned the board, in degrees clockwise. Can be negative. Kept between games. */
export let turn = 0;

/** Where a spot on the board appears once turned. */
export function turned({ x, y }: Point): Point {
  for (let i = (turn / 90 % 4 + 4) % 4; i > 0; i--) [x, y] = [2000 - y, x];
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
  svg.style.transform = tokens.style.transform = `rotate(${angle}deg) scale(${1 / (Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians)))})`;
}

/** How long the board takes to turn, in milliseconds. */
export const TURNING = 700;

/** Turn until the squares on a position's side of the board are the right way up. Returns false if they already are. */
export function faceSpot(board: Board, pos: Position) {
  const side = Math.floor((pos.path ? board.lay.lanes[pos.path].start : pos.ring) / 8);
  const quarters = ((-side - turn / 90) % 4 + 4) % 4;
  if (!quarters) return false;
  turnBoard(board, quarters === 3 ? -90 : quarters * 90); // the shorter way round
  return true;
}

export function turnBoard(board: Board, by = 90) {
  cancelAnimationFrame(frame);
  turn += by;
  if (reducedMotion()) { showTurn(board, turn); return; }
  // Give the board its own layer while it turns, so that it is not redrawn each time.
  const { style } = board.svg;
  style.willChange = 'transform';
  const from = shown;
  let start: number | undefined;
  const step = (now: number) => {
    start ??= now;
    const t = Math.min(1, (now - start) / TURNING);
    showTurn(board, from + (turn - from) * (1 - Math.cos(t * Math.PI)) / 2);
    if (t < 1) frame = requestAnimationFrame(step);
    else style.willChange = '';
  };
  frame = requestAnimationFrame(step);
}

/** Clicking a square calls onOpen with its place on the board. */
export function drawBoard(c: Content, onOpen: (space: RingSpace, place: Place) => void): Board {
  const lay = layout(c);
  const viewBox = '-4 -4 2008 2008';
  const svg = el('svg', { viewBox, 'aria-label': 'Careers board' });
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
  c.ring.forEach((space, i) => spaceGroup(space, { ring: i }, lay.ring[i], 90 * Math.floor(i / 8)).append(...outside(c, i, false).childNodes));
  for (const [id, lane] of entries(lay.lanes)) {
    const angle = 90 * Math.floor(lane.start / 8);
    const { cell: [x, y], words, art } = labels[id];
    const spot = point(x + .5, y + .5);
    const label = group(spot.x, spot.y, angle);
    for (const word of words) nameWord(label, word);
    picture(label, id, art, .84);
    svg.append(label);
    c.paths[id].spaces.forEach((space, i) => spaceGroup(space, { path: id, step: i }, lane.steps[i], angle).append(...inside(c, id, i, lane.steps, angle).childNodes));
  }
  const details = el('g', { 'pointer-events': 'none' });
  for (const [id, lane] of entries(lay.lanes)) arrows(details, lane, id);
  svg.append(details);
  const tokens = el('svg', { viewBox, class: 'tokens' });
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
  const shape = 'M-37 34Q-37 28 -29 24Q-13 10 -13 -9C-29 -21 -21 -49 0 -49C21 -49 29 -21 13 -9Q13 10 29 24Q37 28 37 34C37 48 -37 48 -37 34Z';
  body.append(
    // Drawn, as a shadow filter on every pawn slows down each frame.
    el('path', { class: 'shade', fill: '#0007', transform: 'translate(5 6)', d: shape }),
    el('path', { class: 'pawn-body', fill: paint, stroke: ink, 'stroke-width': 3, d: shape }),
    el('path', { d: 'M-29 24Q0 34 29 24M-14 -9Q0 -4 14 -9', fill: 'none', stroke: '#231f1b88', 'stroke-width': 3 }),
    el('ellipse', { cx: -8, cy: -39, rx: 6, ry: 4, fill: '#ffffffac' }));
  print(body, player.name[0].toUpperCase(), 12, 23, 26, ink, 900);
  return token;
}

export function boardSpot(lay: Layout, pos: Position) {
  return pos.path ? lay.lanes[pos.path].steps[pos.step] : lay.ring[pos.ring];
}

/** Stands a pawn on a spot, so that it stays upright however the board is turned. */
export const uprightAt = ({ x, y }: Point, dx = 0, dy = 0, scale = 1) =>
  `translate(${x}px, ${y}px) rotate(calc(-1 * var(--turn))) translate(${dx}px, ${dy}px) scale(${scale})`;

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
    token.style.transform = uprightAt(spot, dx, dy, scale);
    token.classList.toggle('active', i === active);
  });
}
