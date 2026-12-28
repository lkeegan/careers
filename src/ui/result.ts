// What a square did to a player, shown over their pawn until it fades away.

import { turned } from './board.ts';
import { $, h } from './dom.ts';
import { reducedMotion } from './motion.ts';
import type { Point } from './board.ts';

let spot: Point | null = null; // on the unturned board
let fading: Animation | null = null;

export function hideResult() {
  fading?.cancel();
  fading = spot = null;
  $('result').replaceChildren();
}

/** Put the message by its spot. It only slides there to follow the board as it turns. */
export function placeResult(slide = false) {
  if (!spot) return;
  const { x, y } = turned(spot);
  const node = $('result');
  node.style.transition = slide ? 'left .5s, top .5s' : 'none';
  const half = node.offsetWidth / 2 + 6;
  node.style.left = `clamp(${half}px, ${x / 20}%, 100% - ${half}px)`;
  node.style.top = `${y / 20}%`;
  node.classList.toggle('below', y < 500); // no room above
}

export function showResult(at: Point, title: string, lines: string[]) {
  hideResult();
  spot = at;
  const node = $('result');
  node.append(h('p', { textContent: title }), ...lines.map((textContent) => h('p', { className: 'landing-result', textContent })));
  placeResult();
  // Longer messages stay for longer.
  const duration = 2000 + 35 * node.textContent!.length;
  const rise = reducedMotion() ? [0, 0, 0, 0] : [24, 0, 0, -24];
  fading = node.animate({ opacity: [0, 1, 1, 0], translate: rise.map((y) => `0 ${y}px`), offset: [0, 250 / duration, 1 - 450 / duration, 1] },
    { duration, easing: 'ease-out' });
  fading.onfinish = hideResult;
}
