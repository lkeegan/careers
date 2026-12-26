import test from 'node:test';
import assert from 'node:assert/strict';
import content from '../src/content/careers.ts';
import { apply, createGame, legalActions } from '../src/engine.ts';
import type { CardFace } from '../src/types.ts';
import { describeAction, describeCard, describeLog, describeSpace, landingResults } from '../src/ui/describe.ts';

const clean = (t: string) => assert.ok(t && !/undefined|NaN|null|\[object/.test(t), t);

test('every space and card has a description', () => {
  for (const x of [...content.ring, ...Object.values(content.paths).flatMap((p) => p.spaces)]) clean(describeSpace(content, x));
  for (const [deck, cards] of Object.entries(content.decks)) for (const k of cards) clean(describeCard(content, { ...k, deck } as CardFace));
});

test('every action and log line met in play has a description', () => {
  let s = createGame(content, { players: ['A', 'B', 'C'].map((name) => ({ name, goal: { coin: 60, renown: 0, joy: 0 } })), seed: 5 });
  let r = 5;
  for (let i = 0; i < 1500 && s.winner === null; i++) {
    const options = legalActions(content, s);
    options.forEach((a) => clean(describeAction(content, s, a)));
    r = (r * 48271) % 2147483647;
    s = apply(content, s, options[r % options.length]);
    for (const l of s.log.slice(-3)) { const t = describeLog(content, s, l); if (t !== null) clean(t); }
  }
});

test('landing results show actual changes and only newly drawn cards', () => {
  const s = createGame(content, { players: ['A', 'B'].map((name) => ({ name, goal: { coin: 20, renown: 20, joy: 20 } })) });
  const [held, drawn] = s.decks.invite;
  const before = { ...s.players[0], cards: [held] };
  const after = { ...before, renown: before.renown + 2, cards: [held, drawn] };
  assert.deepEqual(landingResults(content, before, after), ['+2 fame ★', describeCard(content, drawn)]);
});

test('Big Business landings exclude the entry fee and preserve the full reward', () => {
  const goal = { coin: 20, renown: 20, joy: 20 };
  for (const free of [false, true]) {
    for (const useCard of [true, false]) {
      // Seed 5 rolls a five, landing on the £2,000 production plan reward.
      const s = createGame(content, { seed: 5, players: ['A', 'B'].map(name => ({ name, goal })) });
      const player = s.players[s.active];
      player.pos = { ring: content.ring.findIndex(x => x.entrance === 'business') };
      if (free) player.degree = 'law';
      const deck = s.decks.knowhow;
      if (useCard) player.cards.push(deck.splice(deck.findIndex(k => k.steps === 4), 1)[0]);
      const next = apply(content, s, useCard ? { type: 'enter', steps: 4 } : { type: 'enter' });
      const after = next.players[s.active];
      assert.equal(after.cash, player.cash - (free ? 0 : 500) + (useCard ? 0 : 2000));
      assert.deepEqual(landingResults(content, player, after, next.landing!.pos),
        useCard ? ['Miss your next turn'] : ['+£2,000 cash']);
    }
  }
});
