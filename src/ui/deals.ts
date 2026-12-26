// Deals between players, and the ways out of a game.

import content from '../content/careers.ts';
import { apply, offTurn } from '../engine.ts';
import { act } from './actions.ts';
import { describeCard, money } from './describe.ts';
import { closeButton, openDialog } from './dialogs.ts';
import { $, button, h } from './dom.ts';
import { send } from './net.ts';
import { game, room } from './session.ts';
import type { Offer, OfferAction, Side } from '../types.ts';

function sideText(index: number, side: Side) {
  const { cards: hand } = game().players[index];
  const cards = side.cards.flatMap((id) => hand.filter((k) => k.id === id)).map((k) => describeCard(content, k));
  return [side.cash && money(side.cash), ...cards].filter(Boolean).join(', ') || 'nothing';
}

export function offerCard(o: Offer) {
  const state = game();
  const { you } = room();
  const [from, to] = [state.players[o.from].name, state.players[o.to].name];
  const stays = state.players[offTurn(state, o.from, o.to)].name;
  const lines = [`${from} gives ${sideText(o.from, o.give)}.`, `${to} gives ${sideText(o.to, o.get)}.`,
    ...(o.spare ? [`${stays} stays put.`] : []), ...(o.note ? [`Promise: “${o.note}”`] : [])];
  return h('div', { className: 'offer' }, h('b', { textContent: `${from} offers ${to} a deal` }),
    ...lines.map((t) => h('p', { textContent: t })),
    you === o.to && button('Accept', () => act({ type: 'accept', id: o.id }), 'primary'),
    (you === o.to || you === o.from) && button(you === o.to ? 'Decline' : 'Withdraw', () => act({ type: 'decline', id: o.id })));
}

export function openDeal() {
  const me = room().you!;
  const state = game();
  const others = state.players.map((p, i) => ({ p, i })).filter(({ i }) => i !== me && (me === state.active || i === state.active));
  const who = h('select', {}, ...others.map(({ p, i }) => h('option', { value: String(i), textContent: p.name })));
  const body = h('div');
  const side = (index: number) => {
    const p = game().players[index];
    const cash = h('input', { type: 'number', min: '0', max: String(p.cash), step: '1', value: '0', inputMode: 'numeric' });
    const cards = p.cards.map((k) => ({ k, box: h('input', { type: 'checkbox' }) }));
    const node = h('fieldset', {}, h('legend', { textContent: `${p.name} gives` }), h('label', {}, 'Cash (£)', cash),
      ...cards.map(({ k, box }) => h('label', { className: 'check' }, box, describeCard(content, k))));
    return { node, read: () => ({ cash: Number(cash.value), cards: cards.filter((x) => x.box.checked).map((x) => x.k.id) }) };
  };
  const fill = () => {
    const state = game();
    const other = Number(who.value);
    const mine = side(me);
    const theirs = side(other);
    const terms = h('input', { maxLength: 80, placeholder: 'e.g. pays back 2,000 next Payday' });
    const waiting = offTurn(state, me, other);
    const canSpare = state.pending?.type === 'bump' && state.pending.targets.includes(waiting);
    const spare = h('input', { type: 'checkbox', checked: canSpare });
    const error = h('p', { className: 'error' });
    body.replaceChildren(mine.node, theirs.node, h('label', {}, 'Promises (not enforced)', terms),
      ...(canSpare ? [h('label', { className: 'check' }, spare, `${state.players[waiting].name} stays put`)] : []), error,
      button('Send offer', () => {
        const offer: OfferAction = { type: 'offer', from: me, to: other, give: mine.read(), get: theirs.read(),
          note: terms.value.trim(), spare: canSpare && spare.checked };
        try {
          apply(content, game(), offer);
          act(offer);
          $('dialog').close();
        } catch (e) { error.textContent = (e as Error).message; }
      }, 'primary'), closeButton());
  };
  who.onchange = fill;
  openDialog('Make a deal', h('label', {}, 'With', who), body);
  fill();
}

export function askBankruptcy() {
  const me = room().you!;
  openDialog('Declare bankruptcy?',
    h('p', { textContent: `${game().players[me].name} loses everything except their secret goal and starts again at Payday.` }),
    button('Go bankrupt', () => { $('dialog').close(); act({ type: 'bankrupt', player: me }); }, 'primary'), closeButton());
}

$('new').onclick = () => {
  const { moves } = room();
  openDialog('End the game for everyone?',
    h('p', { textContent: 'This discards the current game and returns everyone to player selection.' }),
    button('End game', () => { $('dialog').close(); send({ type: 'reset', moves }); }), closeButton('Keep playing'));
};

$('deal').onclick = openDeal;
$('quit').onclick = askBankruptcy;
