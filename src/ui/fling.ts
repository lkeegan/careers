// A bumped pawn is catapulted to Park Bench, lands in a puff of dust and gets up.

import { COLOURS, boardSpot, el, placeTokens, turned } from './board.ts';
import { figure, pose } from './figure.ts';
import { animator, rotations, standUp } from './motion.ts';
import type { Board } from './board.ts';
import type { Pose } from './figure.ts';
import type { Animate, Timing } from './motion.ts';
import type { Player, Position } from '../types.ts';

const MIDDLE = -25; // of a pawn with its legs out, which it spins around
const LYING = 26; // how far that is from the ground when it lies on its side
const SIZE = 2.5; // at the top of the flight, when it is closest to the viewer

/** Clouds that billow outwards along the ground. */
function puff(place: string, animate: Animate<Animation>) {
  const dust = el('g', { class: 'dust' });
  dust.style.transform = place;
  for (let i = 0; i < 16; i++) {
    const angle = i / 16 * 2 * Math.PI;
    const far = i % 2 ? 1 : .66;
    const cloud = el('circle', { r: 27, fill: ['#e9d9b8', '#d3bd93', '#f6ecd6'][i % 3] });
    const at = (reach: number, rise: number, size: number) =>
      `translate(${Math.cos(angle) * 125 * far * reach}px, ${30 + (Math.sin(angle) * 42 - rise) * reach}px) scale(${size})`;
    animate(cloud, { transform: [at(.15, 0, .3), at(.8, 22, 1.25), at(1, 40, 1.5)], opacity: [.95, .85, 0], offset: [0, .4, 1] },
      { duration: 850 + i % 4 * 90, easing: 'ease-out', fill: 'both' });
    dust.append(cloud);
  }
  return dust;
}

export async function flingPawn(board: Board, positions: Player[], active: number, player: number, pos: Position, signal: AbortSignal) {
  const pawn = board.tokens.children[player] as SVGGElement;
  const spot = () => turned(boardSpot(board.lay, positions[player].pos));
  const start = pawn.style.transform, a = spot();
  positions[player].pos = pos;
  placeTokens(board, positions, active);
  const end = pawn.style.transform, b = spot();
  pawn.style.transform = start;
  const facing = b.x > a.x ? 1 : -1;

  // Fly above the other pawns, keeping this one's place among them.
  const gap = el('g');
  const sky = el('g');
  pawn.replaceWith(gap);
  sky.append(pawn);
  board.tokens.append(sky);
  const f = figure(pawn, COLOURS[player]);
  const { animate, stop } = animator(signal, () => {
    if (!sky.isConnected) return;
    f.restore();
    f.legs.setAttribute('visibility', 'hidden');
    pawn.style.transform = end;
    gap.replaceWith(pawn);
    sky.remove();
  });
  const hop = (poses: Pose[], offset: number[], timing: Timing) =>
    animate(f.hop, { transform: poses.map(pose), offset, easing: 'ease-in-out' }, { fill: 'forwards', ...timing }).finished;
  const spin = (angles: number[], timing: Timing) => animate(f.flip, {
    transform: angles.map((angle) => `translate(0px, ${MIDDLE}px) rotate(${facing * angle}deg) translate(0px, ${-MIDDLE}px)`),
  }, { fill: 'forwards', ...timing });
  /** Bring the arms and legs to rest from wherever they are. */
  const relax = (angles: Record<string, number>, duration: number) => {
    for (const [part, angle] of Object.entries(angles)) {
      f.all(part).forEach((joint, i) => animate(joint, {
        transform: [getComputedStyle(joint).transform, `rotate(${part === 'thigh' && i ? -angle : angle}deg)`],
      }, { duration, easing: 'ease-out', fill: 'forwards' }));
    }
  };
  const grow = async (out: boolean) => {
    const timing: Timing = { duration: 230, easing: out ? 'cubic-bezier(.3, 1.5, .6, 1)' : 'ease-in-out', fill: 'both', direction: out ? 'normal' : 'reverse' };
    for (const arm of f.all('arm')) animate(arm, { transform: ['scale(0)', 'scale(1)'] }, timing);
    await standUp(animate, f.body, f.legs, timing).finished;
  };

  try {
    f.legs.removeAttribute('visibility');
    const flail = (part: string, angles: number[], duration: number) => f.all(part).forEach((joint, i) =>
      animate(joint, { transform: rotations(angles) }, { duration: duration + i * 35, delay: -i * duration * .45, iterations: Infinity }));
    flail('upper', [0, 360], 370);
    flail('fore', [-30, 60, -30], 230);
    flail('thigh', [-70, 65, -70], 290);
    flail('shin', [0, 95, 0], 250);
    hop([[0, 0, 1, 1], [0, -facing * 8, 1.2, .68], [-12, 0, .88, 1.2]], [0, .7, 1], { duration: 300 });
    await grow(true);

    const duration = Math.min(1900, 1050 + .4 * Math.hypot(b.x - a.x, b.y - a.y));
    const flight = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24, height = 4 * t * (1 - t);
      const size = 1 + (SIZE - 1) * height;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t + MIDDLE;
      // Rise up the screen, but keep the whole pawn on the board.
      const inside = (v: number) => Math.max(80 * size, Math.min(2000 - 80 * size, v));
      const lift = LYING * t - 12 * (1 - t);
      return { hop: `translate(${inside(x) - x}px, ${inside(y - 330 * height) - y + lift + MIDDLE}px) scale(${size}) translate(0px, ${-MIDDLE}px)`,
        shadow: `translate(${45 * height}px, ${80 * height}px) scale(${1 - .45 * height})` };
    });
    animate(f.hop, { transform: flight.map((s) => s.hop) }, { duration, fill: 'forwards' });
    animate(f.shadow, { transform: flight.map((s) => s.shadow) }, { duration });
    spin([0, 810], { duration });
    await animate(pawn, { transform: [start, end] }, { duration, fill: 'forwards' }).finished;

    sky.append(puff(end, animate));
    relax({ upper: 105, fore: 25, thigh: 24, shin: 12 }, 160);
    const flat: Pose = [LYING, 0, 1, 1];
    await hop([[LYING, 0, 1.3, .6], [LYING - 38, 0, .96, 1.05], [LYING, 0, 1.12, .84], flat, flat], [0, .22, .42, .52, 1], { duration: 1000 });

    // Get up, shake off the dust, and turn back into an ordinary pawn.
    relax({ upper: 30, fore: 15, thigh: 0, shin: 0 }, 480);
    spin([810, 720], { duration: 480, easing: 'ease-in-out' });
    await hop([flat, [6, 0, 1.08, .9], [0, 0, 1, 1]], [0, .55, 1], { duration: 480 });
    await hop([[0, 0, 1, 1], [0, -9, 1, 1], [0, 8, 1, 1], [0, -6, 1, 1], [0, 0, 1, 1]], [0, .25, .5, .75, 1], { duration: 420 });
    await grow(false);
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    stop();
  }
}
