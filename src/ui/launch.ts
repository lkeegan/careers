// A pawn that stops on a successful take-off stands back and cheers as a rocket leaves the square.

import { el, ink, turned, uprightAt } from './board.ts';
import { FEET, pose } from './figure.ts';
import { puff } from './fling.ts';
import { rotations } from './motion.ts';
import { takeStage } from './stage.ts';
import type { Board } from './board.ts';
import type { Pose } from './figure.ts';
import type { Timing } from './motion.ts';
import type { Step } from './stage.ts';
import type { Player } from '../types.ts';

const SIZE = 1.3; // of the rocket on the ground
const HIGH = 2.1; // and at the top of its flight, when it is closest to the viewer
const TALL = 226;
const ASIDE = 135; // how far away the pawn watches from
const SMOKE = ['#f4efe6', '#d9d4cc', '#fffdf6'];

/** Drawn standing on its fins, with the ground at zero. */
function rocket() {
  const part = (d: string, fill: string) => el('path', { d, fill, stroke: ink, 'stroke-width': 3, 'stroke-linejoin': 'round' });
  const flame = el('g', { class: 'flame' },
    part('M-20 0Q-34 44 0 104Q34 44 20 0Z', '#ff7a2e'),
    el('path', { d: 'M-11 0Q-18 30 0 66Q18 30 11 0Z', fill: '#ffe06a' }));
  const ship = el('g', { class: 'rocket' },
    el('g', { transform: 'translate(0 -25)' }, flame),
    part('M-18 -44H18L24 -24H-24Z', '#8d99a3'),
    part('M-38 -90Q-74 -62 -70 0Q-54 -28 -30 -34ZM38 -90Q74 -62 70 0Q54 -28 30 -34Z', '#d8342a'),
    part(`M-34 -40C-50 -110 -36 -180 0 ${-TALL}C36 -180 50 -110 34 -40Z`, '#fffdf6'),
    part(`M-26 -179C-20 -196 -11 -212 0 ${-TALL}C11 -212 20 -196 26 -179Q0 -169 -26 -179Z`, '#d8342a'),
    part('M0 -82Q10 -42 0 -4Q-10 -42 0 -82Z', '#d8342a'),
    el('circle', { cy: -130, r: 18, fill: '#7fb4cc', stroke: ink, 'stroke-width': 5 }),
    el('path', { d: 'M-9 -132Q-7 -140 1 -141', fill: 'none', stroke: '#fff', 'stroke-width': 4, 'stroke-linecap': 'round' }));
  return { ship, flame };
}

export async function launchRocket(board: Board, positions: Player[], active: number, step: Step, signal: AbortSignal) {
  const { f, pawn, stage, end, to, grow, animate, stop } = takeStage(board, positions, active, step, signal);
  const { x, y } = turned(to);
  const side = x > 1000 ? -1 : 1; // towards the middle of the board
  const { ship, flame } = rocket();
  const shadow = el('ellipse', { rx: 80, ry: 16, fill: '#20181255' });
  const smoke = el('g');
  // Upright on the middle of the square, even if other pawns share it.
  const pad = el('g', {}, el('g', { transform: `translate(0 ${FEET})` }, shadow, ship, smoke));
  pad.style.transform = uprightAt(to);
  stage.prepend(pad);

  const hop = (poses: Pose[], timing: Timing) =>
    animate(f.hop, { transform: poses.map(pose), easing: 'ease-in-out' }, timing).finished;
  const jump = (places: string[]) => {
    animate(pawn, { transform: places }, { duration: 420, easing: 'ease-in-out', fill: 'forwards' });
    return hop([[0, 0, 1.08, .88], [-46, side * 6, .96, 1.05], [0, 0, 1.08, .88], [0, 0, 1, 1]], { duration: 480 });
  };
  const billow = () => stage.insertBefore(puff(uprightAt(to), animate, SMOKE), pawn);

  // Speed up all the way, until even the flame is off the board.
  const flight = { duration: 1900, distance: y + FEET + 130 * HIGH };
  const risen = (t: number) => flight.distance * t ** 2.4;

  try {
    ship.style.transform = 'scale(0)';
    shadow.style.transform = 'scale(0)';
    flame.style.transform = 'scale(0)';
    f.legs.removeAttribute('visibility');
    await grow(true);
    await jump([end, uprightAt(to, side * ASIDE)]);

    const rise: Timing = { duration: 520, easing: 'cubic-bezier(.3, 1.5, .6, 1)', fill: 'forwards' };
    animate(shadow, { transform: ['scale(0)', 'scale(1)'] }, rise);
    await animate(ship, { transform: [`scale(${SIZE}, 0)`, `scale(${SIZE}, ${SIZE})`] }, rise).finished;

    // Strain against the ground as the engine lights.
    const ignition = 850;
    animate(flame, { transform: ['scale(0, 0)', 'scale(.8, .35)', 'scale(1, .5)'] }, { duration: ignition, fill: 'forwards' });
    billow();
    animate(ship, { translate: ['-3px 0', '3px 0', '-3px 0'] }, { duration: 80, iterations: Math.ceil(ignition / 80) });
    await hop([[0, 0, 1, 1], [0, side * 9, 1.04, .94], [0, side * 9, 1.04, .94]], { duration: ignition, fill: 'forwards' });

    billow();
    const { duration } = flight;
    animate(flame, { transform: ['scale(1, .9)', 'scale(1.1, 1.25)', 'scale(.95, 1)', 'scale(1, .9)'] }, { duration: 130, iterations: Infinity });
    animate(shadow, { transform: ['scale(1)', 'scale(.3)'], opacity: [1, 0] }, { duration: duration / 2, fill: 'forwards' });
    for (let i = 1; i <= 16; i++) {
      const t = .25 + .75 * i / 16;
      const cloud = el('circle', { r: 26, fill: SMOKE[i % 3], opacity: 0 });
      const at = (drift: number, size: number) => `translate(${(i % 2 ? 1 : -1) * drift}px, ${60 - risen(t)}px) scale(${size})`;
      animate(cloud, { transform: [at(4, .5), at(16, 1.3), at(26, 1.7)], opacity: [.9, .7, 0] },
        { duration: 800, delay: t * duration, easing: 'ease-out' });
      smoke.append(cloud);
    }
    // Cheer it on its way.
    f.all('upper').forEach((arm, i) => {
      animate(arm, { transform: rotations([0, 150]) }, { duration: 230, fill: 'forwards' });
      animate(arm, { transform: rotations([150, 122, 150, 172, 150]) }, { duration: 420 + i * 30, delay: 230, iterations: Infinity });
    });
    hop([[0, 0, 1.07, .9], [-34, 0, .96, 1.05], [0, 0, 1.07, .9]], { duration: duration / 4, iterations: 4 });
    await animate(ship, { transform: Array.from({ length: 31 }, (_, i) => {
      const t = i / 30;
      return `translate(0px, ${-risen(t)}px) scale(${SIZE + (HIGH - SIZE) * t ** 2})`;
    }) }, { duration, fill: 'forwards' }).finished;

    for (const arm of f.all('upper')) animate(arm, { transform: rotations([150, 0]) }, { duration: 300, fill: 'forwards' });
    await jump([uprightAt(to, side * ASIDE), end]);
    await grow(false);
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    stop();
  }
}
