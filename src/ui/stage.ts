import { COLOURS, boardSpot, el, placeTokens } from './board.ts';
import { figure } from './figure.ts';
import { animator } from './motion.ts';
import type { Board } from './board.ts';
import type { Frame, Player } from '../types.ts';

export type Step = Extract<Frame, { player: number }>;

/**
 * Lift a pawn above the others for a performance that ends on another square.
 * `stop` puts it back among them, in its new place.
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
  return { f, pawn, stage, start, end, from, to: boardSpot(board.lay, pos), animate, stop };
}
