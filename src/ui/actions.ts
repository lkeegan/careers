// Sending a player's moves to the server.

import content from '../content/careers.ts';
import { entryRoute, legalActions, spaceAt } from '../engine.ts';
import { describeAction, money } from './describe.ts';
import { closeButton, openDialog } from './dialogs.ts';
import { $, button, h } from './dom.ts';
import { send } from './net.ts';
import { game, room } from './session.ts';
import type { Action, Answer, Move } from '../types.ts';

export const OFFLINE = 'Not connected. Try again in a moment.';

/** Do something in the game, after asking about any entry fee. */
export function act(action: Action | Answer) {
  const { moves } = room();
  if (action.type === 'enter') {
    const player = game().players[game().active];
    const path = spaceAt(content, player.pos).entrance!;
    const { fee } = entryRoute(content, player, path)!;
    if (fee) {
      const next = action.steps ? `use Move ${action.steps}` : 'roll one die';
      openDialog(`Enter ${content.paths[path].name}?`,
        h('p', { textContent: `Pay the ${money(fee)} entry fee, then ${next}.` }),
        h('p', { className: 'landing-result', textContent: `Cash after entry: ${money(player.cash - fee)}` }),
        button(`Pay ${money(fee)}`, () => {
          $('dialog').close();
          sendAction(action, moves);
        }, 'primary'), closeButton());
      return;
    }
  }
  sendAction(action, moves);
}

let awaiting: number | null = null; // the move count when we last sent an action
export const waiting = () => awaiting === room().moves;
export const stopWaiting = () => { awaiting = null; };

function sendAction(action: Action | Answer, moves: number) {
  if (send({ type: 'act', action, moves })) {
    awaiting = room().moves;
    for (const b of document.querySelectorAll<HTMLButtonElement>('#actions button, #offers button, #landing button')) b.disabled = true;
  } else $('message').textContent = OFFLINE;
}

/** Buttons that use a card match that card. Buttons that roll the dice are green. */
function colour(action: Move, first: boolean) {
  if (action.type === 'invite') return 'invite';
  if (action.type === 'knowhow' || (action.type === 'enter' && action.steps)) return 'knowhow';
  if (['roll', 'payAndRoll', 'enter'].includes(action.type)) return 'roll';
  return first && action.type !== 'bankrupt' ? 'primary' : '';
}

/** A button for each move the active player may make. */
export const moveButtons = (press: (move: Move) => void) => legalActions(content, game()).map((move, i) =>
  button(describeAction(content, game(), move), () => press(move), colour(move, i === 0)));
