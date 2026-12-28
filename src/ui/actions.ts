// Sending a player's moves to the server.

import content from '../content/careers.ts';
import { legalActions } from '../engine.ts';
import { describeAction } from './describe.ts';
import { $, button, h, write } from './dom.ts';
import { send } from './net.ts';
import { game, room } from './session.ts';
import type { Action, Answer, Move } from '../types.ts';

export const OFFLINE = 'Not connected. Try again in a moment.';

/** Do something in the game. */
export function act(action: Action | Answer) {
  if (send({ type: 'act', action, moves: room().moves })) {
    for (const b of document.querySelectorAll<HTMLButtonElement>('#actions button, #offers button')) b.disabled = true;
  } else $('message').textContent = OFFLINE;
}

/** Buttons that use a card match that card. Buttons that roll the dice are green. */
function colour(action: Move, first: boolean) {
  if (action.type === 'invite') return 'invite';
  if (action.type === 'knowhow' || (action.type === 'enter' && action.steps)) return 'knowhow';
  if (['roll', 'payAndRoll', 'enter'].includes(action.type)) return 'roll';
  return first && action.type !== 'bankrupt' ? 'primary' : '';
}

type Amount = Extract<Move, { count: number }>;
// Kept while the same choice is open, as an offer arriving draws the buttons again.
let picked = { moves: -1, at: 0 };

/** Pick one of several amounts, which differ only in how many. */
function amountPicker(moves: Amount[], press: (move: Move) => void) {
  if (picked.moves !== room().moves) picked = { moves: room().moves, at: 0 };
  const count = h('output');
  const confirm = button('', () => press(moves[picked.at]), 'primary');
  const step = (text: string, label: string, to: () => number) =>
    Object.assign(button(text, () => pick(to())), { ariaLabel: label });
  const fewer = step('−', 'Fewer', () => picked.at - 1);
  const more = step('+', 'More', () => picked.at + 1);
  const most = step('Max', 'As many as possible', () => moves.length - 1);
  const pick = (to: number) => {
    picked.at = Math.max(0, Math.min(moves.length - 1, to));
    count.textContent = String(moves[picked.at].count);
    write(confirm, describeAction(content, game(), moves[picked.at]));
    // Really disabling a button would lose the keyboard focus.
    fewer.ariaDisabled = String(picked.at === 0);
    more.ariaDisabled = most.ariaDisabled = String(picked.at === moves.length - 1);
  };
  pick(picked.at);
  return [h('div', { className: 'amount' }, fewer, count, more, moves.length > 3 && most), confirm];
}

/** Buttons for every move the active player may make. */
export function moveButtons(press: (move: Move) => void) {
  const moves = legalActions(content, game());
  const amounts = moves.filter((move): move is Amount => 'count' in move);
  const pickAmount = amounts.length > 1;
  return [
    ...(pickAmount ? amountPicker(amounts, press) : []),
    ...moves.filter((move) => !pickAmount || !('count' in move)).map((move, i) =>
      button(describeAction(content, game(), move), () => press(move), colour(move, i === 0 && !pickAmount))),
  ];
}
