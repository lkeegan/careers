import { el, squarePreview, turn, turned } from './board.ts';
import { reducedMotion } from './motion.ts';
import type { Board, Place } from './board.ts';
import type { Timing } from './motion.ts';
import type { Content } from '../types.ts';

/** Take the shorter way round. */
const shortest = (angle: number) => ((angle + 180) % 360 + 360) % 360 - 180;

/** Lift a square off the board, turning it upright. Any click or key puts it back. */
export function zoomSquare(dialog: HTMLDialogElement, content: Content, board: Board, { pos, spot, angle }: Place, label: string) {
  if (dialog.open) return;
  const from = board.svg.parentElement!.getBoundingClientRect();
  const { x, y, width } = board.svg.viewBox.baseVal;
  const scale = from.width / width;
  const start = turned(spot);

  const square = squarePreview(content, pos);
  // The full wording fades in over the shorter version as the square grows.
  const full = el('g', {}, ...squarePreview(content, pos, true).childNodes);
  square.append(full);
  const face = square.viewBox.baseVal;
  square.style.setProperty('--ratio', String(face.width / face.height));
  // Small career squares would look clumsy filling the screen.
  square.style.setProperty('--limit', `${Math.min(820, face.height * 5)}px`);
  dialog.setAttribute('aria-label', label);
  dialog.replaceChildren(square);
  dialog.showModal();

  const to = square.getBoundingClientRect();
  const dx = from.left + (start.x - x) * scale - (to.left + to.width / 2);
  const dy = from.top + (start.y - y) * scale - (to.top + to.height / 2);
  const options: Timing = { duration: reducedMotion() ? 0 : 420, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'both' };
  const animations = [
    square.animate({ transform: [
      `translate(${dx}px, ${dy}px) rotate(${shortest(angle + turn)}deg) scale(${face.width * scale / to.width})`,
      'translate(0px, 0px) rotate(0deg) scale(1)',
    ] }, options),
    full.animate({ opacity: [0, 1] }, options),
    dialog.animate({ backgroundColor: ['rgb(8 11 26 / 0)', 'rgb(8 11 26 / .75)'] }, options),
  ];
  // Corner squares are printed diagonally, so their faces turn within the box.
  for (const diagonal of square.querySelectorAll('.diagonal')) {
    animations.push(diagonal.animate({ transform: ['rotate(-45deg)', 'rotate(0deg)'] }, options));
  }

  let closing = false;
  const shrink = () => {
    if (closing) return;
    closing = true;
    for (const animation of animations) animation.reverse();
    // Closing early, such as when a move arrives, cancels the animation.
    animations[0].finished.then(() => dialog.close(), () => {});
  };
  dialog.onclick = shrink;
  dialog.oncancel = (e) => { e.preventDefault(); shrink(); };
  dialog.onkeydown = (e) => {
    if (e.repeat || !['Enter', ' '].includes(e.key)) return;
    e.preventDefault();
    shrink();
  };
  dialog.onclose = () => {
    for (const animation of animations) animation.cancel();
    dialog.replaceChildren();
  };
}
