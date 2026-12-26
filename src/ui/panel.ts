// The side panel: whose turn it is, what they can do and how everyone stands.

import content from '../content/careers.ts';
import { spaceAt } from '../engine.ts';
import { act, moveButtons } from './actions.ts';
import { COLOURS } from './board.ts';
import { offerCard } from './deals.ts';
import { DEGREES, describeCard, describeSpace, money } from './describe.ts';
import { $, button, h, write } from './dom.ts';
import { send } from './net.ts';
import { showDice } from './playback.ts';
import { game, room } from './session.ts';
import { zoomCard } from './zoom.ts';
import type { Card, PathId, Pending, Player, RingSpace } from '../types.ts';

export function showSpace(space: RingSpace) {
  const career = Object.values(content.paths).find((path) => path.spaces.some((x) => x === space));
  $('space-name').textContent = (career ? `${career.name} · ` : '') + space.name;
  write($('space-text'), describeSpace(content, space) + (career ? ` Exit onto ${content.ring[career.exit].name}.` : ''));
}

const PROMPTS: Partial<Record<Pending['type'], string>> = {
  bump: 'You landed on someone. Send them away, or make a deal?', invite: 'Use your new Opportunity now?',
  degree: 'You graduate! Choose a degree.', stay: 'Stay in Bermuda?', shop: 'Buy something?', gamble: 'Try your luck?',
  splurge: 'How much will you spend?', payOr: 'Pay up, or take the consequences?',
};

/** What the player has to do, or who they are waiting for. */
export function prompt() {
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
  return pending.type === 'pay' ? `You owe ${money(pending.amount)}.` : PROMPTS[pending.type] ?? '';
}

export function renderPanel() {
  const state = game();
  const { you } = room();
  const p = state.players[state.active];
  const over = state.winner !== null;
  const mine = you === state.active;
  showSpace(spaceAt(content, p.pos));
  const last = state.log.findLast((l) => l.event === 'land');
  $('last-move').textContent = last ? `${state.players[last.player].name} landed on ${last.name}` : '';
  const roll = state.log.findLast((l) => l.event === 'roll');
  showDice($('dice'), roll?.dice ?? []);
  $('dice').title = roll ? `${state.players[roll.player].name} rolled ${roll.dice.join(' + ')}` : '';

  $('turn').textContent = over ? 'Game over' : mine ? 'Your turn' : `${p.name}'s turn`;
  $('turn').style.color = over ? '' : COLOURS[state.active];
  write($('prompt'), prompt());
  $('actions').replaceChildren(...(mine ? moveButtons(act) : []));
  $('offers').replaceChildren(...state.offers.map(offerCard));
  for (const id of ['deal', 'quit', 'new']) $(id).hidden = over || you === null;

  // Your own card has a fixed place. The others follow in turn order after you.
  const cards = state.players.map(playerCard);
  const first = you ?? 0;
  const inOrder = [...cards.slice(first), ...cards.slice(0, first)];
  $('me').replaceChildren(...(you === null ? [] : inOrder.splice(0, 1)));
  $('players').replaceChildren(...inOrder);
}

function playerCard(p: Player, i: number) {
  const you = room().you === i;
  const goal = you ? p.goal : null;
  const stat = (label: string, value: string | number, kind: string, target?: string | number | null) => h('div', { className: `stat ${kind}` },
    h('b', { textContent: target == null ? value : `${value}/${target}` }),
    h('span', { textContent: label }));
  const done = (Object.entries(p.experience) as [PathId, number][]).map(([k, n]) => `${content.paths[k].name}${n > 1 ? ` ×${n}` : ''}`);
  const facts = [
    spaceAt(content, p.pos).name,
    p.degree && `${DEGREES[p.degree]} degree`, ...done, p.skip > 0 && 'misses next turn',
  ].filter(Boolean);
  const card = h('section', { className: `player${i === game().active ? ' active' : ''}` },
    h('h3', { textContent: `${p.name}${you ? ' (you)' : ''}` }),
    h('div', { className: goal ? 'stats with-targets' : 'stats' },
      stat('Cash', money(p.cash), 'cash', goal && money(goal.coin * 1000)),
      stat('Fame ★', p.renown, 'renown', goal?.renown),
      stat('Happiness ♥', p.joy, 'joy', goal?.joy),
      stat('Salary', money(p.salary), 'salary')),
    h('p', { className: 'facts', textContent: facts.join(' · ') }),
    p.cards.length > 0 && h('ul', { className: 'cards' }, ...p.cards.map(cardItem)),
    seatNote(i));
  card.style.setProperty('--player', COLOURS[i]);
  return card;
}

/** Opportunity cards can be opened to read everything printed on them. */
function cardItem(card: Card) {
  const text = describeCard(content, card);
  if (card.deck !== 'invite') return h('li', { className: card.deck, textContent: text });
  const open = button(text, () => zoomCard($('zoom'), card, open), 'invite');
  return h('li', {}, open);
}

function seatNote(i: number) {
  const { seats, you } = room();
  const seat = seats[i];
  if (seat.online) return false;
  return h('div', { className: 'seat-note' }, 'Offline',
    you === null && button(`Rejoin as ${seat.name}`, () => send({ type: 'claim', seat: i }), 'primary'));
}
