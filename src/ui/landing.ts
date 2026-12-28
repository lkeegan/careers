// Shows everyone what landing on a square did.

import content from '../content/careers.ts';
import { spaceAt } from '../engine.ts';
import { boardSpot } from './board.ts';
import { describeSpace, landingResults } from './describe.ts';
import { showResult } from './result.ts';
import { game, room } from './session.ts';
import type { Board } from './board.ts';
import type { GameView } from '../types.ts';

/** Say what a move did, over the mover's pawn. Any choice it leads to is made in the panel. */
export function showLanding(old: GameView, board: Board) {
  const now = game();
  const landed = now.landing && now.landing.id !== old.landing?.id ? now.landing : null;
  if (!landed && !(old.pending && !now.pending)) return;

  // Often no longer the active player by the time the server replies.
  const mover = landed ? landed.player : old.active;
  const player = now.players[mover];
  const pos = landed ? landed.pos : old.players[mover].pos;
  const space = spaceAt(content, pos);
  const results = landingResults(content, old.players[mover], player, pos);
  if (player.pos.ring !== pos.ring && !player.pos.path) results.push(`Moved to ${spaceAt(content, player.pos).name}`);
  if (old.pending?.type === 'gamble' && !results.length && now.playback?.length) results.push('Broke even');
  // Ways in to a career do nothing until the next turn. Before a choice there may be nothing to tell yet.
  if (space.entrance || !(results.length || (landed && !now.pending))) return;
  showResult(boardSpot(board.lay, player.pos), mover === room().you ? space.name : `${player.name}: ${space.name}`,
    results.length ? results : [describeSpace(content, space)]);
}
