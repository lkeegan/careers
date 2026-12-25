import test from 'node:test';
import assert from 'node:assert/strict';
import content from '../src/content/careers.js';
import { apply, createGame, legalActions } from '../src/engine.js';
import { describeAction, describeCard, describeLog, describeSpace, landingResults } from '../src/ui/describe.js';

const clean = (t) => assert.ok(t && !/undefined|NaN|null|\[object/.test(t), t);

test('every space and card has a description', () => {
  for (const x of [...content.ring, ...Object.values(content.paths).flatMap((p) => p.spaces)]) clean(describeSpace(content, x));
  for (const [deck, cards] of Object.entries(content.decks)) for (const k of cards) clean(describeCard(content, { ...k, deck }));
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
