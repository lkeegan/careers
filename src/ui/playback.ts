import content from '../content/careers.ts';
import { spaceAt } from '../engine.ts';
import { TURNING, boardSpot, placeTokens, turned } from './board.ts';
import { fetchPawn } from './ambulance.ts';
import { flingPawn } from './fling.ts';
import { follow } from './follow.ts';
import { launchRocket } from './launch.ts';
import { animator, pace, reducedMotion, rotations, standUp } from './motion.ts';
import { drinkCocktail } from './vacation.ts';
import { rainMoney } from './windfall.ts';
import type { Board } from './board.ts';
import type { Timing } from './motion.ts';
import type { Step } from './stage.ts';
import type { Frame, GameView, Player, Position } from '../types.ts';

// Opposite faces add to seven. Each pip occupies one cell of a 3×3 grid.
const pips = [[5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];
const angles = [[0, 0], [0, 90], [90, 0], [-90, 0], [0, -90], [180, 0]];

function face(value: number) {
  const node = document.createElement('span');
  node.className = 'die';
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', String(value));
  for (const cell of pips[value - 1]) {
    const pip = document.createElement('i');
    pip.style.gridArea = `${Math.ceil(cell / 3)} / ${(cell - 1) % 3 + 1}`;
    node.append(pip);
  }
  return node;
}

// Use the server's roll for the final orientation. Spin around both axes
// and let the dice settle with a smaller second bounce.
function roll(container: HTMLElement, dice: number[], duration: number) {
  const cubes = dice.map((value, i) => {
    const cube = document.createElement('div');
    cube.className = 'cube';
    angles.forEach(([x, y], j) => {
      const side = face(j + 1);
      side.style.transform = `rotateX(${x}deg) rotateY(${y}deg) translateZ(calc(var(--size) / 2))`;
      cube.append(side);
    });
    const [x, y] = angles[value - 1];
    const pose = (turn: number, lift: number) => `translateY(${lift}px) rotateY(${turn * (i ? -540 : 540) - y}deg) rotateX(${turn * 720 - x}deg)`;
    cube.animate({ transform: [pose(1, -15), pose(.62, -42), pose(.28, 0), pose(.12, -13), pose(0, 0)] },
      { duration, easing: 'ease-out', fill: 'forwards' });
    return cube;
  });
  container.replaceChildren(...cubes);
}

// Keep one stride cycle going across all the squares in a single run.
async function runPawn(board: Board, positions: Player[], active: number, steps: Step[], signal: AbortSignal) {
  const player = steps[0].player;
  const pawn = board.tokens.children[player] as SVGGElement;
  const body = pawn.querySelector<SVGGElement>('.body')!;
  const legs = pawn.querySelector<SVGGElement>('.legs')!;
  const { animate, stop } = animator(signal, () => {
    legs.setAttribute('visibility', 'hidden');
    legs.style.scale = body.style.rotate = '';
  });
  const extend = async (out: boolean) => {
    const options: Timing = { duration: 265, easing: 'ease-in-out', fill: 'both', direction: out ? 'normal' : 'reverse' };
    await standUp(animate, body, legs, options).finished;
  };
  const across = (pos: Position) => turned(boardSpot(board.lay, pos)).x;
  let facing = across(steps[0].pos) < across(positions[player].pos) ? -1 : 1;
  try {
    legs.style.scale = `${facing} 1`;
    legs.removeAttribute('visibility');
    await extend(true);
    const cycle = 420;
    const strides: Animation[] = [];
    const stride = (node: Element, angles: number[], delay: number) => strides.push(animate(node, { transform: rotations(angles) },
      { duration: cycle, iterations: Infinity, delay }));
    pawn.querySelectorAll('.thigh').forEach((thigh, i) => {
      const delay = -i * cycle / 2;
      stride(thigh, [-54, -27, 6, 28, 36, 15, -24, -48, -54], delay);
      stride(thigh.querySelector('.shin')!, [28, 14, 12, 18, 42, 88, 100, 70, 28], delay);
    });
    strides.push(animate(body, { translate: ['0 0', '0 -8px', '0 0'] },
      { duration: cycle / 2, iterations: Infinity, easing: 'ease-in-out' }));
    const timings = pace(steps.length);
    let due = Number(document.timeline.currentTime);
    for (const [i, { pos }] of steps.entries()) {
      if (signal.aborted || document.hidden) return;
      follow(board, pos);
      facing = Math.sign(across(pos) - across(positions[player].pos)) || facing;
      legs.style.scale = `${facing} 1`;
      body.style.rotate = `${facing * 7}deg`;
      const start = pawn.style.transform;
      positions[player].pos = pos;
      placeTokens(board, positions, active);
      const { duration, easing } = timings[i];
      for (const animation of strides) animation.updatePlaybackRate(Math.max(1, Math.min(2, 500 / duration)));
      const run = animate(pawn, { transform: [start, pawn.style.transform] }, { duration, easing });
      // Follow straight on from the last square, without waiting for the next frame.
      run.startTime = due;
      due += duration;
      await run.finished;
    }
    // Blend the final stride back to a standing pose as the body lowers.
    const settle: Timing = { duration: 170, easing: 'ease-out', fill: 'forwards' };
    for (const joint of legs.querySelectorAll('.thigh, .shin')) {
      animate(joint, { transform: [getComputedStyle(joint).transform, 'rotate(0deg)'] }, settle);
    }
    animate(body, {
      translate: [getComputedStyle(body).translate, '0 0'],
      rotate: [body.style.rotate, '0deg'],
    }, settle);
    await extend(false);
  } catch (error) {
    if (!signal.aborted) throw error;
  } finally {
    stop();
  }
}

/** Roll the dice and run the pawns. The caller clears the dice away afterwards. */
export async function playMove(board: Board, before: GameView, frames: Frame[], signal: AbortSignal) {
  const overlay = document.getElementById('rolling')!;
  const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
  const still = reducedMotion();
  const positions = before.players.map((p) => ({ ...p }));
  const rolls = frames.filter((f) => f.dice).length;
  const duration = Math.max(240, Math.min(960, 2400 / Math.max(1, rolls)));
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    if (signal.aborted || document.hidden) return;
    if (frame.dice) {
      if (!still) {
        roll(overlay, frame.dice, duration * .8);
        await wait(duration * .8);
        if (signal.aborted) return;
      }
      // Flat dice for the result, as Safari can show the wrong sides of a cube at rest.
      overlay.replaceChildren(...frame.dice.map(face));
      await wait(still ? duration : duration * .2);
      // Leave time to read a roll that nobody moves on.
      if (i === frames.length - 1 && !signal.aborted) await wait(800);
      continue;
    }
    if (still) continue;
    if (frame.by) {
      await { catapult: flingPawn, ambulance: fetchPawn }[frame.by](board, positions, before.active, frame, signal);
      if (signal.aborted) return;
      if (frame.player === before.active && follow(board, frame.pos)) await wait(TURNING);
      continue;
    }
    const start = i;
    while (frames[i + 1]?.player === frame.player && !(frames[i + 1] as Step).by) i++;
    await runPawn(board, positions, before.active, frames.slice(start, i + 1) as Step[], signal);
    const last = frames[i] as Step;
    if (signal.aborted) return;
    const { corner, name } = spaceAt(content, last.pos);
    if (last.double) await rainMoney(board, positions, before.active, last, signal);
    else if (corner === 'holiday') await drinkCocktail(board, positions, before.active, last, signal);
    else if (name === 'Successful take-off') await launchRocket(board, positions, before.active, last, signal);
  }
}
