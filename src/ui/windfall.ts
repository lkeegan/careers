// A pawn that lands on Payday dances while its double salary rains down on it.

import { el, ink } from './board.ts';
import { pose } from './figure.ts';
import { rotations } from './motion.ts';
import { takeStage } from './stage.ts';
import type { Board } from './board.ts';
import type { Pose } from './figure.ts';
import type { Step } from './stage.ts';
import type { Player } from '../types.ts';

const RAIN = 2600; // milliseconds until everything has landed
const HEAD = -96; // top of a pawn with its legs out

const between = (a: number, b: number) => a + Math.random() * (b - a);
// Drawn, as moving text is slow in Safari.
const pound = (scale: number) => el('path', { d: 'M4.5 -3.5Q4 -6.5 .5 -6.5Q-3 -6.5 -3 -3V1.5Q-3 4.5 -5 5.5H5M-5.5 -.5H2', transform: `scale(${scale})`,
  fill: 'none', stroke: ink, 'stroke-width': 2.4, 'stroke-linejoin': 'round' });

function note(i: number) {
  const [paper, edge] = [['#a8d29a', '#4f8a4a'], ['#f0c08e', '#b06a35'], ['#a9cbe6', '#4a7ba6']][i % 3];
  return el('g', {},
    el('rect', { x: -29, y: -16, width: 58, height: 32, rx: 2, fill: paper, stroke: ink, 'stroke-width': 2.5 }),
    el('rect', { x: -24, y: -11, width: 48, height: 22, fill: 'none', stroke: edge, 'stroke-width': 2 }),
    el('circle', { r: 10, fill: '#fff2da', stroke: edge, 'stroke-width': 1.5 }),
    pound(.95));
}

const coin = () => el('g', {},
  el('circle', { r: 13, fill: '#f7c531', stroke: ink, 'stroke-width': 2.5 }),
  el('circle', { r: 9, fill: 'none', stroke: '#b98408', 'stroke-width': 1.5 }),
  pound(.85));

/** The places something passes on its way down, evenly spaced in time. */
function fall(isNote: boolean, onHead: boolean, x: number, y: number) {
  const lean = between(-35, 35);
  const side = Math.sign(x);
  const at = (x: number, y: number, angle: number, size = 1) => `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${size})`;
  if (onHead) {
    return [at(side * 6, -640, lean + 200, 1.4), at(side * 6, HEAD - 270, lean + 120, 1.2), at(side * 8, HEAD, lean + 60),
      at(x * .6, HEAD - 32, lean + 20), at(x, y, lean)];
  }
  const sway = isNote ? between(24, 44) * side : 0;
  const turn = isNote ? 28 : 160;
  return [1, .75, .5, .25, 0].map((up, i) =>
    at(x + sway * [0, 1, -1, .6, 0][i], y - 640 * up, lean + turn * (isNote ? [1, -1, 1, -.5, 0][i] : up), 1 + .4 * up));
}

export async function rainMoney(board: Board, positions: Player[], active: number, step: Step, signal: AbortSignal) {
  const { f, stage, start, grow, animate, stop } = takeStage(board, positions, active, step, signal);
  const [behind, before] = [el('g', { class: 'money' }), el('g', { class: 'money' })];
  behind.style.transform = before.style.transform = start;
  stage.prepend(behind);
  stage.append(before);

  try {
    f.legs.removeAttribute('visibility');
    for (const arm of f.all('upper')) animate(arm, { transform: rotations([20, 150]) }, { duration: 230, fill: 'forwards' });
    await grow(true);

    const money = Array.from({ length: 46 }, (_, i) => {
      const isNote = i % 5 < 3;
      const item = isNote ? note(i) : coin();
      // Spread over the ground around the pawn, whose feet are at 41.
      const x = (i % 2 ? 1 : -1) * between(14, 118), y = between(22, 68);
      const path = fall(isNote, i % 6 === 0, x, y);
      const duration = isNote ? between(950, 1150) : between(650, 800);
      (y < 41 ? behind : before).append(item);
      // Out of sight until it starts to fall.
      item.setAttribute('opacity', '0');
      animate(item, { transform: path, opacity: [0, 1, 1, 1, 1] },
        { duration, delay: (RAIN - 1150) * i / 45, easing: isNote ? 'linear' : 'ease-in', fill: 'forwards' });
      return { item, landed: path.at(-1)! };
    });
    f.all('upper').forEach((arm, i) =>
      animate(arm, { transform: rotations([150, 122, 150, 172, 150]) }, { duration: 420 + i * 30, iterations: Infinity }));
    for (const arm of f.all('fore')) animate(arm, { transform: rotations([15, 42, 15, -20, 15]) }, { duration: 390, iterations: Infinity });
    f.all('thigh').forEach((thigh, i) =>
      animate(thigh, { transform: rotations([0, i ? -26 : 26, 0]) }, { duration: RAIN / 4, iterations: 4 }));
    const jump: Pose[] = [[0, 0, 1.07, .9], [-38, -5, .96, 1.05], [0, 0, 1.07, .9], [-38, 5, .96, 1.05], [0, 0, 1.07, .9]];
    await animate(f.hop, { transform: jump.map(pose), easing: 'ease-in-out' }, { duration: RAIN / 2, iterations: 2 }).finished;

    // Gather it all up.
    money.forEach(({ item, landed }, i) => animate(item,
      { transform: [landed, 'translate(0px, -18px) rotate(0deg) scale(.25)'], opacity: [1, 1, 1, 0] },
      { duration: 330, delay: i * 5, easing: 'ease-in', fill: 'forwards' }));
    const gulp: Pose[] = [[0, 0, 1, 1], [0, 0, .94, 1.06], [0, 0, 1.2, .86], [0, 0, 1, 1]];
    await animate(f.hop, { transform: gulp.map(pose), offset: [0, .55, .8, 1] }, { duration: 680 }).finished;
    await grow(false);
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    stop();
  }
}
