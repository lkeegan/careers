// A pawn that arrives in Bermuda puts on sunglasses and drinks a cocktail in the sun.

import { el, ink, turned } from './board.ts';
import { FEET, pose } from './figure.ts';
import { rotations } from './motion.ts';
import { takeStage } from './stage.ts';
import type { Board } from './board.ts';
import type { Pose } from './figure.ts';
import type { Timing } from './motion.ts';
import type { Step } from './stage.ts';
import type { Player } from '../types.ts';

const SIZE = 2.4; // so that the drink can be seen
const SUN = 78; // radius, with its rays

/** Upper arm and forearm angles that put the hand this far out from and below the shoulder. */
function reach([out, down]: [number, number]) {
  const [upper, fore] = [17, 19];
  const far = Math.hypot(out, down);
  const lift = Math.atan2(out, down) - Math.acos((upper ** 2 + far ** 2 - fore ** 2) / (2 * upper * far));
  const wrist = Math.atan2(out - upper * Math.sin(lift), down - upper * Math.cos(lift));
  return [lift, wrist - lift].map((angle) => angle * 180 / Math.PI);
}
const REST: [number, number] = [9, 33];
const CHEERS: [number, number] = [25, -15];
const SIP: [number, number] = [10, 13];

/** Drawn around the hand that holds its stem, with the drinker to the right. */
function cocktail() {
  const drink = el('path', { d: 'M0 0L-13 -14H13Z', fill: '#ff7a45' });
  const level = el('g', { transform: 'translate(0 -5)' }, drink);
  const glass = el('g', { class: 'cocktail' },
    el('path', { d: 'M-4 -10L19 -27', stroke: '#e0405a', 'stroke-width': 3.5, 'stroke-linecap': 'round' }),
    el('path', { d: 'M-3 -10L-6 -33', stroke: '#8a5a2b', 'stroke-width': 2 }),
    el('path', { d: 'M-20 -30Q-17 -42 -6 -41Q5 -40 8 -30Z', fill: '#4fc3c7', stroke: ink, 'stroke-width': 2, 'stroke-linejoin': 'round' }),
    level,
    el('path', { d: 'M0 -4L-15 -20H15ZM0 -4V11M-8 11H8', fill: '#ffffff40', stroke: ink, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
    el('circle', { cx: -14, cy: -20, r: 5.5, fill: '#ffc53d', stroke: ink, 'stroke-width': 2 }));
  return { glass, drink };
}

const sunglasses = () => el('g', { class: 'sunglasses' },
  el('path', { d: 'M-22 -36H22', stroke: ink, 'stroke-width': 4 }),
  el('path', { d: 'M-20 -37H-2V-31Q-3 -24 -11 -24Q-19 -24 -20 -31ZM20 -37H2V-31Q3 -24 11 -24Q19 -24 20 -31Z', fill: '#20222e', stroke: ink, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }),
  el('path', { d: 'M-15 -28L-10 -34M7 -28L12 -34', stroke: '#ffffffb0', 'stroke-width': 2.5, 'stroke-linecap': 'round' }));

function sunshine() {
  const rays = el('g');
  for (let i = 0; i < 12; i++) {
    rays.append(el('path', { d: `M-8 -58L0 ${-SUN}L8 -58Z`, fill: '#ffb52e', transform: `rotate(${i * 30})` }));
  }
  const sun = el('g', { class: 'sunshine' }, rays, el('circle', { r: 60, fill: '#ffd95c' }));
  return { sun, rays };
}

export async function drinkCocktail(board: Board, positions: Player[], active: number, step: Step, signal: AbortSignal) {
  const { f, to, grow, animate, stop } = takeStage(board, positions, active, step, signal);
  const { glass, drink } = cocktail();
  const { sun, rays } = sunshine();
  const shades = sunglasses();
  const mouth = el('path', { d: 'M-7 0Q0 7 7 0', fill: 'none', stroke: ink, 'stroke-width': 3, 'stroke-linecap': 'round' });
  const face = el('g', {}, el('g', { transform: 'translate(0 -19)' }, mouth), shades);
  const [upper, fore, thigh] = ['upper', 'fore', 'thigh'].map((part) => f.all(part));
  f.body.insertBefore(face, f.all('arm')[0].parentNode);
  f.hop.prepend(sun);
  fore[1].insertBefore(el('g', { transform: 'translate(0 19)' }, glass), fore[1].lastChild); // held behind the hand

  // Grow from the feet, but keep the whole sun on the board.
  const { x, y } = turned(to);
  const inside = (v: number) => Math.max(SUN * SIZE + 10, Math.min(1990 - SUN * SIZE, v)) - v;
  const middle = -26; // of the figure, where the sun is
  const large = `translate(${inside(x)}px, ${inside(y + FEET + (middle - FEET) * SIZE) + FEET}px) scale(${SIZE}) translate(0px, ${-FEET}px)`;
  const enlarge = (out: boolean) => {
    const timing: Timing = { duration: 420, easing: 'ease-in-out', fill: 'both', direction: out ? 'normal' : 'reverse' };
    for (const node of [f.hop, f.shadow]) animate(node, { transform: [pose([0, 0, 1, 1]), large] }, timing);
    return animate(sun, { transform: [`translate(0px, ${middle}px) scale(0)`, `translate(0px, ${middle}px) scale(1)`] }, timing).finished;
  };
  /** Move the drink from hand position to hand position, keeping it upright. */
  const lift = (places: [number, number][], timing: Timing) => {
    const angles = places.map(reach);
    const options: Timing = { easing: 'ease-in-out', fill: 'forwards', ...timing };
    animate(upper[1], { transform: rotations(angles.map(([a]) => a)) }, options);
    animate(fore[1], { transform: rotations(angles.map(([, b]) => b)) }, options);
    return animate(glass, { transform: rotations(angles.map(([a, b]) => -a - b)) }, options).finished;
  };
  const lean = (poses: Pose[], duration: number) =>
    animate(f.flip, { transform: poses.map(pose), easing: 'ease-in-out' }, { duration, fill: 'forwards' }).finished;
  const sip = async (before: number, after: number) => {
    await lift([CHEERS, SIP], { duration: 320 });
    const duration = 780;
    animate(mouth, { transform: ['scale(1, 1)', 'scale(.35, .7)', 'scale(.35, .7)', 'scale(1, 1)'], offset: [0, .1, .9, 1] }, { duration });
    animate(drink, { transform: [`scale(${before})`, `scale(${after})`] }, { duration, fill: 'forwards' });
    await lean([[0, 0, 1, 1], [0, 0, 1.03, .97], [0, 0, 1, 1], [0, 0, 1.03, .97], [0, 0, 1, 1]], duration);
    // Aah!
    lift([SIP, CHEERS], { duration: 380 });
    await lean([[0, 0, 1, 1], [0, -7, .97, 1.04], [0, -7, .97, 1.04], [0, 0, 1, 1]], 620);
  };

  try {
    f.legs.removeAttribute('visibility');
    glass.setAttribute('opacity', '0');
    shades.setAttribute('opacity', '0');
    animate(upper[0], { transform: rotations([0, 58]) }, { duration: 420, fill: 'forwards' });
    animate(fore[0], { transform: rotations([0, -112]) }, { duration: 420, fill: 'forwards' }); // hand on hip
    lift([REST, REST], { duration: 1 });
    animate(rays, { transform: ['rotate(0deg)', 'rotate(360deg)'] }, { duration: 16_000, iterations: Infinity });
    void enlarge(true).catch(() => {});
    await grow(true);

    animate(shades, { transform: ['translate(0px, -70px) rotate(-200deg)', 'translate(0px, 0px) rotate(0deg)', 'translate(0px, -7px) rotate(0deg)', 'translate(0px, 0px) rotate(0deg)'],
      opacity: [0, 1, 1, 1], offset: [0, .65, .82, 1] }, { duration: 620, delay: 150, fill: 'forwards' });
    await lean([[0, 0, 1, 1], [0, 0, 1, 1], [0, 0, 1.08, .92], [0, 0, 1, 1]], 800);
    animate(glass, { opacity: [0, 1], scale: ['0', '1'] }, { duration: 260, easing: 'cubic-bezier(.3, 1.5, .6, 1)', fill: 'forwards' });
    // Tap a foot while relaxing.
    animate(thigh[1], { transform: rotations([0, -20, 0]) }, { duration: 460, iterations: Infinity, easing: 'ease-in-out' });
    await lift([REST, CHEERS, CHEERS], { duration: 720 });

    await sip(1, .62);
    await sip(.62, 0);

    animate(glass, { opacity: [1, 0], scale: ['1', '0'] }, { duration: 240, fill: 'forwards' });
    animate(shades, { transform: ['translate(0px, 0px)', 'translate(0px, -30px)'], opacity: [1, 0] }, { duration: 300, delay: 100, fill: 'forwards' });
    animate(mouth, { opacity: [1, 0] }, { duration: 300, delay: 100, fill: 'forwards' });
    await lift([CHEERS, REST], { duration: 320 });
    await enlarge(false);
    await grow(false);
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    stop();
    face.remove();
  }
}
