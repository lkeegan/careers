// Shows everyone what landing on a square did, or asks the player there for any choice in a popup.

import content from '../content/careers.ts';
import { spaceAt } from '../engine.ts';
import { act, moveButtons, stopWaiting } from './actions.ts';
import { boardSpot, squareFace } from './board.ts';
import { askBankruptcy, offerCard, openDeal } from './deals.ts';
import { describeSpace, landingResults } from './describe.ts';
import { holdOpen } from './dialogs.ts';
import { $, button, h } from './dom.ts';
import { prompt } from './panel.ts';
import { showResult } from './result.ts';
import { game, room } from './session.ts';
import type { Board } from './board.ts';
import type { RoomView } from '../server/room.ts';

// The mover is often no longer the active player when the server replies.
// Everyone sees what the square did, over the mover's pawn. A choice opens a popup in the
// mover's browser instead, which has to be answered before the popup goes away.
export function showLanding(before?: RoomView, board?: Board | null) {
  const { you: me } = room();
  const now = game();
  if (now.winner !== null) return;
  const old = before?.game;
  const pending = now.active === me ? now.pending : null;
  const landed = old && now.landing && now.landing.id !== old.landing?.id ? now.landing : null;
  const previousChoice = old?.pending?.type;
  const resolved = !!previousChoice && !now.pending;
  const choosing = pending && pending.type !== 'stay';
  if (!landed && !resolved && !choosing) return;

  const mover = landed ? landed.player : resolved ? old!.active : now.active;
  const player = now.players[mover];
  const pos = landed ? landed.pos : resolved ? old!.players[mover].pos : player.pos;
  const space = spaceAt(content, pos);
  const results = old ? landingResults(content, old.players[mover], player, pos) : [];
  if (player.pos.ring !== pos.ring && !player.pos.path) results.push(`Moved to ${spaceAt(content, player.pos).name}`);
  if (!pending) {
    if (previousChoice === 'gamble' && !results.length && now.playback?.length) results.push('Broke even');
    // Ways in to a career do nothing until the next turn. While someone else is choosing,
    // there may be nothing to tell yet.
    if (!board || space.entrance || !(results.length || (landed && !now.pending))) return;
    showResult(boardSpot(board.lay, player.pos), mover === me ? space.name : `${player.name}: ${space.name}`,
      results.length ? results : [describeSpace(content, space)]);
    return;
  }
  if ($('dialog').open) return;
  if (player.arrival) results.push('You must enter on your next turn.');
  const dialog = $('landing');

  const choices = h('div', { className: 'landing-actions' }, ...moveButtons((move) => {
    dialog.close();
    if (move.type === 'bankrupt') askBankruptcy();
    else act(move);
  }));
  // These can be settled with another player's help.
  if (pending.type === 'bump' || pending.type === 'pay') {
    choices.append(button('Make a deal', () => { dialog.close(); openDeal(); }));
  }
  holdOpen(dialog);

  const heading = pos.path ? content.paths[pos.path].name : 'You landed on';
  dialog.replaceChildren(
    h('p', { className: 'landing-caption', textContent: heading }),
    h('h2', { id: 'landing-title', textContent: space.name }),
    squareFace(content, pos),
    h('p', { textContent: describeSpace(content, space) }),
    ...results.map((textContent) => h('div', { className: 'landing-result', textContent })),
    h('p', { className: 'landing-prompt', textContent: prompt() }),
    choices,
    h('p', { id: 'landing-error', className: 'error', role: 'alert' }),
    // Below the choices, so that an offer arriving does not move them.
    h('div', { id: 'landing-offers' }, ...now.offers.map(offerCard)));
  $('zoom').close();
  dialog.showModal();
  dialog.scrollTop = 0;
}

/** Let a choice be made again after an offer changes or the server refuses something. */
export function refreshLanding(message = '') {
  const { active, offers, pending } = game();
  stopWaiting();
  if (room().you !== active || !pending) return;
  if (!$('landing').open) showLanding();
  if (!$('landing').open) return;
  $('landing-error').textContent = message;
  $('landing-offers').replaceChildren(...offers.map(offerCard));
  for (const b of document.querySelectorAll<HTMLButtonElement>('#landing button')) b.disabled = false;
}
