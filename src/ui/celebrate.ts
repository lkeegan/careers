import { COLOURS, el, group, ink, limb, pawn } from './board.ts';
import { reducedMotion, rotations, standUp } from './motion.ts';
import type { Animate, Timing } from './motion.ts';
import type { Player } from '../types.ts';

const WIDTH = 640, HEIGHT = 380, FLOOR = 350, FEET = 41;
const PODIUM = 48;
const GROW = 700; // legs first, then arms
const PARTY = 500 + 2 * GROW; // when the celebration starts

/** An arm hanging from the shoulder. Turning either part by a positive angle lifts it away from the body. */
function arm(side: number, colour: string) {
  const shoulder = el('g', { transform: `translate(${side * 14} -3) scale(${-side} 1)` });
  const grow = el('g', { class: 'arm' });
  const upper = el('g', { class: 'upper' });
  const elbow = group(0, 17);
  const fore = el('g', { class: 'fore' });
  fore.append(limb(15, 7), el('circle', { cy: 19, r: 6.5, fill: `color-mix(in srgb, ${colour} 80%, white)`, stroke: ink, 'stroke-width': 3 }));
  elbow.append(fore);
  upper.append(limb(17, 7), elbow);
  grow.append(upper);
  shoulder.append(grow);
  return shoulder;
}

type Figure = ReturnType<typeof figure>;
function figure(player: Player, i: number, x: number, y: number, scale: number) {
  const token = pawn(player, i, 'party');
  const body = token.querySelector('.body')!;
  const base = body.previousSibling!;
  body.append(arm(-1, COLOURS[i]), arm(1, COLOURS[i]));
  // The shadow stays on the ground while everything else jumps.
  const flip = el('g', {}, base, body);
  const hop = el('g', {}, flip);
  token.append(hop);
  const place = el('g', { transform: `translate(${x} ${y - FEET * scale}) scale(${scale})` }, token);
  return { place, body, hop, flip, shadow: token.querySelector('ellipse')!, legs: token.querySelector('.legs')!,
    all: (part: string) => [...token.querySelectorAll('.' + part)] };
}

/** Jump, lean and squash, pivoting on the feet. */
type Pose = [y: number, lean: number, wide: number, tall: number];
const pose = ([y, lean, wide, tall]: Pose) =>
  `translate(0px, ${y + FEET}px) rotate(${lean}deg) scale(${wide}, ${tall}) translate(0px, ${-FEET}px)`;

function dance(f: Figure, animate: Animate<void>) {
  const grow: Timing = { duration: GROW, delay: 500, easing: 'cubic-bezier(.3, 1.5, .6, 1)', fill: 'both' };
  f.legs.removeAttribute('visibility');
  standUp(animate, f.body, f.legs, grow);
  for (const node of f.all('arm')) animate(node, { transform: ['scale(0)', 'scale(1)'] }, { ...grow, delay: 500 + GROW });
  // Throw the arms up as they grow, then wave them.
  for (const node of f.all('upper')) {
    animate(node, { transform: rotations([20, 145]) }, { duration: GROW, delay: 500 + GROW, easing: 'ease-out', fill: 'both' });
    animate(node, { transform: rotations([145, 118, 145, 168, 145]) }, { duration: 420, delay: PARTY, iterations: Infinity });
  }
  for (const node of f.all('fore')) {
    animate(node, { transform: rotations([15, 40, 15, -20, 15]) }, { duration: 420, delay: PARTY, iterations: Infinity });
  }

  // Two star jumps, a backflip, then four kicks.
  const offset = [0, .08, .16, .24, .32, .37, .5, .63, .68, .72, .79, .86, .93, 1];
  const party: Timing = { duration: 3400, delay: PARTY, iterations: Infinity, easing: 'linear' };
  const still: Pose = [0, 0, 1, 1], squash: Pose = [0, 0, 1.08, .88];
  const moves: Pose[] = [
    squash, [-36, 0, .97, 1.05], squash, [-36, 0, .97, 1.05], squash, [0, 0, 1.12, .8],
    [-62, 0, 1, 1], [0, 0, 1.12, .82], still,
    [-6, -9, 1, 1], [-6, 9, 1, 1], [-6, -9, 1, 1], [-6, 9, 1, 1], squash];
  animate(f.hop, { offset, easing: 'ease-in-out', transform: moves.map(pose) }, party);
  const spin = (angle: number) => `translate(0px, -20px) rotate(${angle}deg) translate(0px, 20px)`;
  animate(f.flip, { offset: [0, .39, .61, 1], transform: [0, 0, -360, -360].map(spin) }, party);
  animate(f.shadow, { offset: [0, .08, .16, .24, .32, .37, .5, .63, 1],
    transform: [1, .7, 1, .7, 1, 1, .5, 1, 1].map((s) => `scale(${s})`) }, party);
  f.all('thigh').forEach((thigh, i) => {
    const out = i ? -1 : 1;
    const kicks = i ? [0, 58, 0, 58] : [58, 0, 58, 0];
    animate(thigh, { offset, transform: rotations([0, 38, 0, 38, 0, 0, 62, 0, 0, ...kicks, 0].map((a) => a * out)) }, party);
    animate(thigh.querySelector('.shin')!, { offset, transform:
      rotations([0, -8, 0, -8, 0, 0, -95, 0, 0, ...kicks.map((a) => -a / 3), 0].map((a) => a * out)) }, party);
  });
}

function applaud(f: Figure, i: number, facing: number, animate: Animate<void>) {
  const grow: Timing = { duration: GROW, delay: PARTY - 300 + i * 90, easing: 'cubic-bezier(.3, 1.5, .6, 1)', fill: 'both' };
  for (const node of f.all('arm')) animate(node, { transform: ['scale(0)', 'scale(1)'] }, grow);
  // Slightly different speeds, like a real crowd.
  const clap: Timing = { duration: 290 + i * 23, iterations: Infinity, easing: 'ease-in-out' };
  for (const node of f.all('upper')) animate(node, { transform: rotations([42, 25, 42]) }, clap);
  for (const node of f.all('fore')) animate(node, { transform: rotations([-178, -137, -178]) }, clap);
  const moves: Pose[] = [
    [0, 0, 1, 1], [0, facing * 5, 1, 1], [0, facing * 1, 1, 1], [0, facing * 5, 1.05, .93],
    [-14, facing * 4, .98, 1.04], [0, facing * 3, 1.05, .93], [0, 0, 1, 1]];
  animate(f.hop, { offset: [0, .2, .4, .6, .7, .8, 1], transform: moves.map(pose) },
    { duration: 2100 + i * 170, delay: PARTY + i * 210, iterations: Infinity, easing: 'ease-in-out' });
}

/** Let paper fall over the canvas until the returned function is called. */
function rain(canvas: HTMLCanvasElement) {
  const scale = Math.min(2, devicePixelRatio || 1);
  canvas.width = WIDTH * scale;
  canvas.height = HEIGHT * scale;
  const ctx = canvas.getContext('2d')!;
  const colours = [...COLOURS, '#c83325', '#fff2da'];
  const between = (a: number, b: number) => a + Math.random() * (b - a);
  // Starting well above the top spreads out the arrivals.
  const pieces = Array.from({ length: 130 }, (_, i) => ({ x: between(0, WIDTH), y: between(-HEIGHT * 1.2, -10),
    fall: between(95, 190), sway: between(8, 26), phase: between(0, 7), spin: between(2, 7),
    w: between(6, 11), h: between(9, 15), colour: colours[i % colours.length] }));
  let frame = 0;
  let last: number | undefined;
  const draw = (now: number) => {
    const dt = Math.min(.05, (now - (last ?? now)) / 1000);
    last = now;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    for (const p of pieces) {
      p.y += p.fall * dt;
      p.phase += p.spin * dt;
      if (p.y > HEIGHT + 20) { p.y = -20; p.x = between(0, WIDTH); }
      ctx.save();
      ctx.translate(p.x + Math.sin(p.phase * .6) * p.sway, p.y);
      ctx.rotate(p.phase * .7);
      ctx.scale(1, Math.cos(p.phase)); // tumbling
      ctx.fillStyle = p.colour;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    frame = requestAnimationFrame(draw);
  };
  const timer = setTimeout(() => { frame = requestAnimationFrame(draw); }, PARTY - 300);
  return () => { clearTimeout(timer); cancelAnimationFrame(frame); };
}

/** Fill a container with the winner's party. Returns a function that ends it. */
export function celebrate(container: HTMLElement, players: Player[], winner: number) {
  const calm = reducedMotion();
  const animations: Animation[] = [];
  const animate: Animate<void> = (node, frames, options) => {
    const animation = node.animate(frames, options);
    // Without motion, show the moment when the arms are up and the hands are together.
    if (calm) { animation.pause(); animation.currentTime = options.delay ? options.delay + (options.iterations ? 0 : options.duration) : options.duration / 2; }
    animations.push(animation);
  };

  const svg = el('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, 'aria-hidden': 'true' });
  svg.append(el('rect', { width: WIDTH, height: HEIGHT, fill: '#6995a1' }));
  const middle = WIDTH / 2;
  for (let i = 0; i < 12; i++) {
    svg.append(el('path', { d: 'M0 0L-85 -640H85Z', fill: '#fff2da', opacity: .13, transform: `translate(${middle} 210) rotate(${i * 30})` }));
  }
  svg.append(el('rect', { y: FLOOR - 22, width: WIDTH, height: HEIGHT, fill: '#a83213' }),
    el('rect', { y: FLOOR - 26, width: WIDTH, height: 6, fill: '#f1e1c5' }),
    el('path', { d: `M${middle - 78} ${FLOOR}V${FLOOR - PODIUM}H${middle + 78}V${FLOOR}Z`, fill: '#ffcf21', stroke: ink, 'stroke-width': 4 }),
    el('text', { x: middle, y: FLOOR - 11, 'font-size': 36, 'font-weight': 900, fill: ink }, '1'));

  const others = players.map((_, i) => i).filter((i) => i !== winner);
  others.forEach((i, k) => {
    const side = k % 2 ? 1 : -1;
    const f = figure(players[i], i, middle + side * (130 + 71 * Math.floor(k / 2)), FLOOR + 6, 1.05);
    svg.append(f.place);
    applaud(f, k, -side, animate);
  });
  const star = figure(players[winner], winner, middle, FLOOR - PODIUM + 3, 1.4);
  svg.append(star.place);
  dance(star, animate);

  const canvas = document.createElement('canvas');
  container.replaceChildren(svg, canvas);
  const stopRain = calm ? () => {} : rain(canvas);
  return () => {
    stopRain();
    for (const animation of animations) animation.cancel();
    container.replaceChildren();
  };
}
