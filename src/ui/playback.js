import { boardSpot, placeTokens } from './board.js';

// Opposite faces add to seven. Each pip occupies one cell of a 3×3 grid.
const pips = [[5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];
const angles = [[0, 0], [0, 90], [90, 0], [-90, 0], [0, -90], [180, 0]];

function face(value) {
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

export function showDice(container, values) {
  container.replaceChildren(...values.map(face));
}

// Use the server's roll for the final orientation. Spin around both axes
// and let the dice settle with a smaller second bounce.
function roll(container, dice, duration) {
  const cubes = dice.map((value, i) => {
    const cube = document.createElement('div');
    cube.className = 'cube';
    angles.forEach(([x, y], j) => {
      const side = face(j + 1);
      side.style.transform = `rotateX(${x}deg) rotateY(${y}deg) translateZ(calc(var(--size) / 2))`;
      cube.append(side);
    });
    const [x, y] = angles[value - 1];
    const pose = (turn, lift) => `translateY(${lift}px) rotateY(${turn * (i ? -540 : 540) - y}deg) rotateX(${turn * 720 - x}deg)`;
    cube.animate({ transform: [pose(1, -15), pose(.62, -42), pose(.28, 0), pose(.12, -13), pose(0, 0)] },
      { duration: duration * .8, easing: 'ease-out', fill: 'forwards' });
    return cube;
  });
  container.replaceChildren(...cubes);
}

function follow(view, spot) {
  if (!view.classList.contains('zoom')) return;
  const x = spot.x / 2000 * view.scrollWidth - view.scrollLeft;
  const y = spot.y / 2000 * view.scrollHeight - view.scrollTop;
  if (Math.min(x, y, view.clientWidth - x, view.clientHeight - y) < 55) {
    view.scrollBy({ left: x - view.clientWidth / 2, top: y - view.clientHeight / 2, behavior: 'smooth' });
  }
}

// Keep one stride cycle going across all the squares in a single run.
async function runPawn(board, positions, active, steps, duration, signal) {
  const player = steps[0].player;
  const pawn = board.tokens.children[player];
  const body = pawn.querySelector('.body');
  const legs = pawn.querySelector('.legs');
  const animations = [];
  const animate = (node, frames, options) => {
    const animation = node.animate(frames, options);
    animations.push(animation);
    return animation;
  };
  const cancel = () => animations.forEach((animation) => animation.cancel());
  signal.addEventListener('abort', cancel, { once: true });
  const extend = async (out) => {
    const options = { duration: 265, easing: 'ease-in-out', fill: 'both', direction: out ? 'normal' : 'reverse' };
    const lift = animate(body, { transform: ['translateY(0)', 'translateY(-44px)'] }, options);
    animate(legs, { transform: ['scaleY(0)', 'scaleY(1)'] }, options);
    await lift.finished;
  };
  const origin = boardSpot(board.lay, positions[player].pos);
  let facing = boardSpot(board.lay, steps[0].pos).x < origin.x ? -1 : 1;
  try {
    legs.style.scale = facing + ' 1';
    legs.removeAttribute('visibility');
    await extend(true);
    const cycle = Math.min(420, duration);
    const stride = (node, angles, delay) => animate(node, {
      transform: angles.map((angle) => `rotate(${angle}deg)`),
    }, { duration: cycle, iterations: Infinity, delay });
    pawn.querySelectorAll('.thigh').forEach((thigh, i) => {
      const delay = -i * cycle / 2;
      stride(thigh, [-54, -27, 6, 28, 36, 15, -24, -48, -54], delay);
      stride(thigh.querySelector('.shin'), [28, 14, 12, 18, 42, 88, 100, 70, 28], delay);
    });
    animate(body, { translate: ['0 0', '0 -8px', '0 0'] },
      { duration: cycle / 2, iterations: Infinity, easing: 'ease-in-out' });
    for (const { pos } of steps) {
      if (signal.aborted || document.hidden) return;
      const from = boardSpot(board.lay, positions[player].pos);
      const to = boardSpot(board.lay, pos);
      if (to.x !== from.x) facing = Math.sign(to.x - from.x);
      legs.style.scale = String(facing) + ' 1';
      body.style.rotate = (facing * 7) + 'deg';
      const start = pawn.style.transform;
      positions[player].pos = pos;
      placeTokens(board, positions, active);
      follow(board.svg.parentElement, to);
      await animate(pawn, { transform: [start, pawn.style.transform] }, { duration }).finished;
    }
    // Blend the final stride back to a standing pose as the body lowers.
    const settle = { duration: 170, easing: 'ease-out', fill: 'forwards' };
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
    signal.removeEventListener('abort', cancel);
    cancel();
    legs.setAttribute('visibility', 'hidden');
    legs.style.scale = body.style.rotate = '';
  }
}

export async function playMove(board, before, frames, signal) {
  const overlay = document.getElementById('rolling');
  const dice = document.getElementById('dice');
  const positions = before.players.map((p) => ({ ...p }));
  const stepDuration = Math.min(760, 11200 / frames.length);
  const rolls = frames.filter((f) => f.dice).length;
  const duration = Math.max(240, Math.min(960, 2400 / Math.max(1, rolls)));
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    if (signal.aborted || document.hidden) return;
    if (frame.dice) {
      roll(overlay, frame.dice, duration);
      await new Promise((resolve) => setTimeout(resolve, duration));
      if (signal.aborted) return;
      showDice(dice, frame.dice);
      overlay.replaceChildren();
      continue;
    }
    const start = i;
    while (frames[i + 1]?.player === frame.player) i++;
    await runPawn(board, positions, before.active, frames.slice(start, i + 1), stepDuration, signal);
  }
}
