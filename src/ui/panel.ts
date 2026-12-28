// The side panel: whose turn it is, what they can do and how everyone stands.

import content from '../content/careers.ts';
import { spaceAt } from '../engine.ts';
import { act, moveButtons } from './actions.ts';
import { COLOURS } from './board.ts';
import { askBankruptcy, offerCard } from './deals.ts';
import { DEGREES, describeCard, describeSpace, money } from './describe.ts';
import { $, button, h, write } from './dom.ts';
import { send } from './net.ts';
import { game, room } from './session.ts';
import { zoomCard } from './zoom.ts';
import type { Card, PathId, Pending, Player } from '../types.ts';

const PROMPTS: Partial<Record<Pending['type'], string>> = {
  bump: 'You landed on someone. Send them away, or make a deal?', invite: 'Use your new Opportunity now?',
  degree: 'You graduate! Choose a degree.', stay: 'Stay in Bermuda?', shop: 'Buy something?', gamble: 'Try your luck?',
  splurge: 'How much will you spend?', payOr: 'Pay up, or take the consequences?',
};

/** What the player has to do, or who they are waiting for. */
function prompt() {
  const { active, pending, players, winner } = game();
  const { you } = room();
  const { name } = players[active];
  if (winner !== null) return '';
  if (you === null) return 'You are watching.';
  if (you !== active) {
    return pending?.type === 'bump' && pending.targets.includes(you)
      ? `${name} landed on you! Offer them a deal to stay where you are.` : `Waiting for ${name}.`;
  }
  if (!pending) return '';
  if (pending.type === 'pay') {
    return `You owe ${money(pending.amount)}.${players[active].cash < pending.amount ? ' Could a deal raise the money?' : ''}`;
  }
  return PROMPTS[pending.type] ?? '';
}

/** The square that a choice is about. */
function situation(p: Player) {
  const space = spaceAt(content, p.pos);
  return [h('h3', { textContent: space.name }), h('p', { textContent: describeSpace(content, space) }),
    ...(p.arrival ? [h('p', { textContent: 'You must enter on your next turn.' })] : [])];
}

export function renderPanel() {
  const state = game();
  const { you } = room();
  const p = state.players[state.active];
  const over = state.winner !== null;
  const mine = you === state.active;

  $('turn').textContent = over ? 'Game over' : mine ? 'Your turn' : `${p.name}'s turn`;
  $('turn').style.color = over ? '' : COLOURS[state.active];
  $('situation').replaceChildren(...(mine && state.pending ? situation(p) : []));
  write($('prompt'), prompt());
  $('actions').replaceChildren(...(mine ? moveButtons((move) => (move.type === 'bankrupt' ? askBankruptcy() : act(move))) : []));
  $('offers').replaceChildren(...state.offers.map(offerCard));
  for (const id of ['deal', 'quit', 'new']) $(id).hidden = over || you === null;

  // Players tend to press the cards they hold instead of the actions. Leave only the actions to press.
  const choosing = $('actions').childElementCount > 0;
  for (const id of ['me', 'players']) $(id).classList.toggle('resting', choosing);

  // Your own card has a fixed place. The others follow in turn order after you.
  const cards = state.players.map((player, i) => playerCard(player, i, choosing));
  const first = you ?? 0;
  const inOrder = [...cards.slice(first), ...cards.slice(0, first)];
  $('me').replaceChildren(...(you === null ? [] : inOrder.splice(0, 1)));
  $('players').replaceChildren(...inOrder);
}

function playerCard(p: Player, i: number, choosing: boolean) {
  const you = room().you === i;
  const goal = you ? p.goal : null;
  const stat = (label: string, value: string | number, kind: string, target?: string | number | null) => h('div', { className: `stat ${kind}` },
    h('b', { textContent: target == null ? value : `${value}/${target}` }),
    h('span', { textContent: label }));
  const done = (Object.entries(p.experience) as [PathId, number][]).map(([k, n]) => `${content.paths[k].name}${n > 1 ? ` ×${n}` : ''}`);
  const facts = [p.degree && `${DEGREES[p.degree]} degree`, ...done, p.skip > 0 && 'misses next turn'].filter(Boolean);
  const card = h('section', { className: `player${i === game().active ? ' active' : ''}` },
    h('h3', { textContent: `${p.name}${you ? ' (you)' : ''}` }),
    h('div', { className: goal ? 'stats with-targets' : 'stats' },
      stat('Cash', money(p.cash), 'cash', goal && money(goal.coin * 1000)),
      stat('Fame ★', p.renown, 'renown', goal?.renown),
      stat('Happiness ♥', p.joy, 'joy', goal?.joy),
      stat('Salary', money(p.salary), 'salary')),
    facts.length > 0 && h('p', { className: 'facts', textContent: facts.join(' · ') }),
    p.cards.length > 0 && h('ul', { className: 'cards' }, ...p.cards.map((held) => cardItem(held, choosing))),
    seatNote(i));
  card.style.setProperty('--player', COLOURS[i]);
  return card;
}

/** Cards can be opened to read everything printed on them, except while choosing an action. */
function cardItem(card: Card, choosing: boolean) {
  const open = button(describeCard(content, card), () => zoomCard($('zoom'), card, open), card.deck);
  open.disabled = choosing;
  return h('li', {}, open);
}

function seatNote(i: number) {
  const { seats, you } = room();
  const seat = seats[i];
  if (seat.online) return false;
  return h('div', { className: 'seat-note' }, 'Offline',
    you === null && button(`Rejoin as ${seat.name}`, () => send({ type: 'claim', seat: i }), 'primary'));
}
