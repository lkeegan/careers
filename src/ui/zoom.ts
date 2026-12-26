// Enlarging a square or a card. It grows out of its place on the screen, and any
// click or key puts it back.

import { cardFace, squareFace, turn, turned } from './board.ts';
import { reducedMotion } from './motion.ts';
import type { Board, Place } from './board.ts';
import type { Timing } from './motion.ts';
import type { CardFace, Content } from '../types.ts';

/** Take the shorter way round. */
const shortest = (angle: number) => ((angle + 180) % 360 + 360) % 360 - 180;

/** Where something is on the screen before it grows: its centre, width and angle. */
interface Start { x: number; y: number; width: number; angle: number }
type Extra = [part: Element, frames: PropertyIndexedKeyframes];

function enlarge(dialog: HTMLDialogElement, face: SVGSVGElement, start: Start, limit: number, label: string, extras: Extra[]) {
  const { width, height } = face.viewBox.baseVal;
  face.style.setProperty('--ratio', String(width / height));
  face.style.setProperty('--limit', `${limit}px`);
  dialog.setAttribute('aria-label', label);
  dialog.replaceChildren(face);
  dialog.showModal();

  const to = face.getBoundingClientRect();
  const dx = start.x - (to.left + to.width / 2);
  const dy = start.y - (to.top + to.height / 2);
  const options: Timing = { duration: reducedMotion() ? 0 : 420, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'both' };
  const animations = [
    face.animate({ transform: [
      `translate(${dx}px, ${dy}px) rotate(${start.angle}deg) scale(${start.width / to.width})`,
      'translate(0px, 0px) rotate(0deg) scale(1)',
    ] }, options),
    dialog.animate({ backgroundColor: ['rgb(8 11 26 / 0)', 'rgb(8 11 26 / .75)'] }, options),
    ...extras.map(([part, frames]) => part.animate(frames, options)),
  ];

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

/** Lift a square off the board, turning it upright. */
export function zoomSquare(dialog: HTMLDialogElement, content: Content, board: Board, { pos, spot, angle }: Place, label: string) {
  if (dialog.open) return;
  const from = board.svg.parentElement!.getBoundingClientRect();
  const { x, y, width } = board.svg.viewBox.baseVal;
  const scale = from.width / width;
  const at = turned(spot);

  const corner = pos.path ? undefined : content.ring[pos.ring].corner;
  const square = squareFace(content, pos, !corner);
  // Corners are printed diagonally. Their faces turn within the box while an
  // upright layout fades in over them.
  const upright = squareFace(content, pos).firstElementChild!;
  if (corner) square.append(upright);
  const face = square.viewBox.baseVal;
  enlarge(dialog, square, {
    x: from.left + (at.x - x) * scale, y: from.top + (at.y - y) * scale, width: face.width * scale, angle: shortest(angle + turn),
    // Small career squares would look clumsy filling the screen.
  }, Math.min(820, face.height * 5), label, corner ? [
    [upright, { opacity: [0, 1] }],
    ...[...square.querySelectorAll('.diagonal')].map((part): Extra => [part, { transform: ['rotate(-45deg)', 'rotate(0deg)'] }]),
  ] : []);
}

/** Lift a card out of a player's hand. */
export function zoomCard(dialog: HTMLDialogElement, card: CardFace, from: HTMLElement) {
  if (dialog.open) return;
  const { left, top, width, height } = from.getBoundingClientRect();
  const { face, label } = cardFace(card);
  enlarge(dialog, face, { x: left + width / 2, y: top + height / 2, width, angle: 0 }, 460, label,
    [[face, { opacity: [0, 1, 1], offset: [0, .3, 1] }]]);
}
