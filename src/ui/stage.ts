import { COLOURS, boardSpot, el, placeTokens } from './board.ts';
import { figure } from './figure.ts';
import { animator, standUp } from './motion.ts';
import type { Board } from './board.ts';
import type { Timing } from './motion.ts';
import type { Frame, Player } from '../types.ts';

export type Step = Extract<Frame, { player: number }>;

/**
 * Lift a pawn above the others for a performance that ends on the step's square.
 * `stop` puts it back among them, in that place.
 */
export function takeStage(board: Board, positions: Player[], active: number, { player, pos }: Step, signal: AbortSignal) {
  const pawn = board.tokens.children[player] as SVGGElement;
  const start = pawn.style.transform;
  const from = boardSpot(board.lay, positions[player].pos);
  positions[player].pos = pos;
  placeTokens(board, positions, active);
  const end = pawn.style.transform;
  pawn.style.transform = start;

  const gap = el('g');
  const stage = el('g');
  pawn.replaceWith(gap);
  stage.append(pawn);
  board.tokens.append(stage);
  const f = figure(pawn, COLOURS[player]);
  const { animate, stop } = animator(signal, () => {
    if (!stage.isConnected) return;
    f.restore();
    f.legs.setAttribute('visibility', 'hidden');
    pawn.style.transform = end;
    gap.replaceWith(pawn);
    stage.remove();
  });
  /** Sprout arms and legs, or pull them back in. */
  const grow = async (out: boolean) => {
    const timing: Timing = { duration: 230, easing: out ? 'cubic-bezier(.3, 1.5, .6, 1)' : 'ease-in-out', fill: 'both', direction: out ? 'normal' : 'reverse' };
    for (const arm of f.all('arm')) animate(arm, { transform: ['scale(0)', 'scale(1)'] }, timing);
    await standUp(animate, f.body, f.legs, timing).finished;
  };
  return { f, pawn, stage, start, end, from, to: boardSpot(board.lay, pos), grow, animate, stop };
}
