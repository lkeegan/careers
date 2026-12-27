// A pawn that is sent to Hospital keels over and is fetched by an ambulance.

import { el, group, ink, turn, uprightAt } from './board.ts';
import { takeStage } from './stage.ts';
import type { Board } from './board.ts';
import type { Timing } from './motion.ts';
import type { Step } from './stage.ts';
import type { Player } from '../types.ts';

const HIDDEN = 130; // how far past the edge of the board it is out of sight
const CLEAR = 150; // how far to one side the ambulance passes the patient
const STOP = 250; // how far beyond the patient it stops, with its back doors facing them

/** The ambulance from above, facing right. */
function ambulance() {
  const part = (d: string, fill: string, width = 3) => el('path', { d, fill, stroke: ink, 'stroke-width': width, 'stroke-linejoin': 'round' });
  const wheel = (x: number, y: number) => el('rect', { x: x - 17, y: y - 6, width: 34, height: 12, rx: 4, fill: ink });
  const lamp = (y: number) => el('g', { class: 'lamp' },
    el('circle', { cx: 38, cy: y, r: 34, fill: '#4aa8ff', opacity: .35 }),
    el('rect', { x: 31, y: y - 11, width: 14, height: 22, rx: 5, fill: '#2f8fff', stroke: ink, 'stroke-width': 2 }));
  const door = (side: number) => {
    const hinge = group(-100, side * 42);
    hinge.append(el('path', { class: 'door', d: `M0 0V${-side * 41}`, stroke: ink, 'stroke-width': 8, 'stroke-linecap': 'round' }));
    return hinge;
  };
  return el('g', { class: 'ambulance' },
    ...[-60, 62].flatMap((x) => [wheel(x, -46), wheel(x, 46)]),
    door(-1), door(1),
    part('M-100 -46H52Q102 -44 106 -20V20Q102 44 52 46H-100Z', '#fffdf6'),
    el('path', { d: 'M-98 -36H40M-98 36H40', stroke: '#d8342a', 'stroke-width': 9 }),
    part('M56 -37Q72 -30 74 0Q72 30 56 37L46 32V-32Z', '#7fb4cc', 2.5),
    el('path', { d: 'M96 -33L103 -22M96 33L103 22', stroke: '#ffd84d', 'stroke-width': 7, 'stroke-linecap': 'round' }),
    part('M-47 -24H-29V-9H-14V9H-29V24H-47V9H-62V-9H-47Z', '#d8342a', 2),
    lamp(-16), lamp(16));
}

const stretcher = () => el('g', {},
  el('path', { d: 'M-66 -27H66M-66 27H66', stroke: '#8a8f94', 'stroke-width': 6, 'stroke-linecap': 'round' }),
  el('rect', { x: -57, y: -31, width: 114, height: 62, rx: 9, fill: '#fffdf6', stroke: ink, 'stroke-width': 3 }),
  el('rect', { x: 26, y: -23, width: 24, height: 46, rx: 7, fill: '#cfe3ee', stroke: ink, 'stroke-width': 2 }));

const parts = (node: Element, name: string) => [...node.querySelectorAll('.' + name)];
const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export async function fetchPawn(board: Board, positions: Player[], active: number, step: Step, signal: AbortSignal) {
  const { f, pawn, stage, start, end, from, to, animate, stop } = takeStage(board, positions, active, step, signal);
  for (const arm of f.all('arm')) arm.remove();

  // Drive straight across the board, along whichever side of it Hospital is further away,
  // steering past the patient on the inside and then over to the Hospital's side.
  const sideways = Math.abs(to.x - from.x) > Math.abs(to.y - from.y);
  const [along, across] = sideways ? ['x', 'y'] as const : ['y', 'x'] as const;
  const ahead = Math.sign(to[along] - from[along]);
  const inside = Math.sign(1000 - from[across]) || 1;
  const hospital = Math.abs(to[along] - from[along]);
  const entry = ahead > 0 ? from[along] : 2000 - from[along];
  const swerve = (at: number) => from[across] + (at < STOP
    ? inside * CLEAR * (1 - smooth((at + 100) / (STOP + 100)))
    : (to[across] - from[across]) * smooth((at - STOP) / (hospital - STOP)));
  const heading = (sideways ? 0 : 90) + (ahead > 0 ? 0 : 180);
  const spot = (at: number) => {
    const [a, b] = [from[along] + ahead * at, swerve(at)];
    return sideways ? { x: a, y: b } : { x: b, y: a };
  };
  const pose = (at: number) => {
    const { x, y } = spot(at);
    const lean = Math.atan((swerve(at + 1) - swerve(at - 1)) / 2) * 180 / Math.PI * ahead * (sideways ? 1 : -1);
    return `translate(${x}px, ${y}px) rotate(${heading + lean}deg)`;
  };

  const van = ambulance();
  const bed = stretcher();
  stage.prepend(bed);
  stage.append(van);
  const drive = (a: number, b: number, timing: Timing) => animate(van,
    { transform: Array.from({ length: 41 }, (_, i) => pose(a + (b - a) * i / 40)) }, { fill: 'both', ...timing }).finished;
  const doors = (open: boolean) => Promise.all(parts(van, 'door').map((door, i) => animate(door,
    { transform: ['rotate(0deg)', `rotate(${i ? -115 : 115}deg)`] },
    { duration: 220, easing: 'ease-in-out', fill: 'both', direction: open ? 'normal' : 'reverse' }).finished));
  const slide = (node: Element, transforms: string[], timing: Timing) => animate(node, { transform: transforms }, { fill: 'both', easing: 'ease-in-out', ...timing }).finished;
  const spin = (angles: number[], timing: Timing) => slide(f.flip, angles.map((angle) => `rotate(${angle}deg)`), timing);

  // Lie along the stretcher, as seen on the screen, with as little turning as possible.
  let lying = (heading + turn + 90) % 360;
  if (lying > 180) lying -= 360;
  if (Math.abs(lying) > 90) lying -= 180 * Math.sign(lying);
  const down = lying < 0 ? -90 : 90;
  const at = (distance: number) => uprightAt(distance ? spot(distance) : from);
  const beside = `translate(${from.x}px, ${from.y}px) rotate(${heading}deg)`;

  try {
    parts(van, 'lamp').forEach((lamp, i) => animate(lamp, { opacity: [1, 1, .12, .12], offset: [0, .5, .5, 1] },
      { duration: 460, delay: -i * 230, iterations: Infinity }));
    slide(bed, [pose(STOP), pose(STOP)], { duration: 1 });
    animate(bed, { opacity: [0, 0] }, { duration: 1900 });
    spin([0, -down / 11, down / 9, -down / 12, down, down * .86, down], { duration: 1150 });
    await drive(-entry - HIDDEN, STOP, { duration: 1700, delay: 200, easing: 'cubic-bezier(.25, .6, .35, 1)' });

    await doors(true);
    await slide(bed, [pose(STOP), beside], { duration: 420 });
    slide(pawn, [start, at(0)], { duration: 240 });
    await spin([down, lying], { duration: 240 });
    slide(bed, [beside, pose(STOP)], { duration: 480 });
    await slide(pawn, [at(0), at(STOP)], { duration: 480 });
    await doors(false);

    const ride: Timing = { duration: 1000 + .8 * hospital };
    for (const node of [bed, pawn]) animate(node, { opacity: [0, 0] }, ride);
    slide(bed, [pose(hospital), pose(hospital)], { duration: 1 });
    slide(pawn, [at(hospital), at(hospital)], { duration: 1 });
    await drive(STOP, hospital, { ...ride, easing: 'cubic-bezier(.45, 0, .4, 1)' });

    // The patient is left behind on the stretcher as the ambulance pulls away.
    await doors(true);
    await drive(hospital, 2000 - entry + HIDDEN, { duration: 750, easing: 'cubic-bezier(.5, 0, .9, .6)' });
    animate(bed, { opacity: [1, 0] }, { duration: 420, fill: 'forwards' });
    slide(pawn, [at(hospital), end], { duration: 420 });
    await spin([lying, lying ? -lying / 9 : 6, 0], { duration: 420 });
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    stop();
  }
}
