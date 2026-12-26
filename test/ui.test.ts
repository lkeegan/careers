import test from 'node:test';
import assert from 'node:assert/strict';
import content from '../src/content/careers.ts';
import * as printed from '../src/content/printed.ts';
import { isGoal } from '../src/engine.ts';
import type { PathId } from '../src/types.ts';
import type { CardFace } from '../src/types.ts';
import { layout } from '../src/ui/board.ts';
import { balanceFormula, randomFormula } from '../src/ui/formula.ts';

test('sliders preserve the chosen target and use Happiness for the remainder', () => {
  assert.deepEqual(balanceFormula([27, 20, 20], 0), [27, 20, 13]);
  assert.deepEqual(balanceFormula([20, 9, 20], 1), [20, 9, 31]);
  assert.deepEqual(balanceFormula([20, 50, 20], 1), [10, 50, 0]);
  let scores = [20, 20, 20];
  for (const i of [0, 1, 2]) {
    for (let n = 0; n <= 60; n++) {
      scores[i] = n;
      scores = balanceFormula(scores, i);
      assert.equal(scores[i], n);
      assert.equal(scores.reduce((a, b) => a + b), 60);
      assert.ok(scores.every((value) => value >= 0));
    }
  }
});

test('random formulas are valid and reach every part of the range', () => {
  const seen = [0, 1, 2].map(() => new Set<number>());
  for (let n = 0; n < 20000; n++) {
    const [coin, renown, joy] = randomFormula();
    assert.ok(isGoal({ coin, renown, joy }));
    [coin, renown, joy].forEach((value, i) => seen[i].add(value));
  }
  for (const values of seen) assert.ok(values.size > 55);
});

test('printed paths use neighbouring cells, meet their entrances and exits, and never touch each other', () => {
  const { lanes, ring } = layout(content);
  const others: { x: number; y: number }[] = [];
  for (const [id, { steps, start, exit }] of Object.entries(lanes)) {
    assert.equal(steps.length, content.paths[id as PathId].spaces.length);
    for (const [i, p] of steps.entries()) {
      assert.ok(others.every((q) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) > 100), id);
      assert.ok(steps.every((q, j) => i === j || p.x !== q.x || p.y !== q.y), id);
      if (i) assert.equal(Math.abs(p.x - steps[i - 1].x) + Math.abs(p.y - steps[i - 1].y), 100);
    }
    for (const [p, q] of [[steps[0], ring[start]], [steps.at(-1)!, ring[exit]]]) {
      const [along, across] = [Math.abs(p.x - q.x), Math.abs(p.y - q.y)].sort((a, b) => a - b);
      assert.ok(along <= 50 && across === 200, id);
    }
    others.push(...steps);
  }
});

test('every square that needs longer wording has it', () => {
  content.ring.forEach((space, i) => assert.equal(!!printed.ring[i], space.name !== 'Opportunity Knocks', space.name));
  for (const [id, path] of Object.entries(content.paths)) {
    assert.equal(printed.paths[id as keyof typeof printed.paths].length, path.spaces.length, id);
  }
});

test('every card has its full wording, and only bonus cards are special', () => {
  const cards = Object.entries(content.decks).flatMap(([deck, kinds]) => kinds.map((kind) => ({ ...kind, deck }) as CardFace));
  const texts = cards.map((card) => {
    const [heading, ...text] = printed.card(card);
    assert.equal(heading === 'SPECIAL OPPORTUNITY', !!(card.free || card.doubleJoy));
    assert.ok(!text.join(' ').includes('undefined'));
    return text.join(' ');
  });
  assert.equal(new Set(texts).size, texts.length);
});
