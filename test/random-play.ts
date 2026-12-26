// Shared by the random-play-*.test.ts files, which node runs in parallel.
import test from 'node:test';
import assert from 'node:assert/strict';
import content from '../src/content/careers.ts';
import { apply, createGame, legalActions } from '../src/engine.ts';

const goal = { coin: 20, renown: 20, joy: 20 };
const total = Object.values(content.decks).flat().reduce((n, k) => n + k.count, 0);

export function randomPlay(first: number, last: number) {
  test(`random play never gets stuck or loses a card (seeds ${first}-${last})`, () => {
    for (let seed = first; seed <= last; seed++) {
      const players = Array.from({ length: 2 + (seed % 5) }, (_, i) => ({ name: `${i}`, goal }));
      let s = createGame(content, { players, seed });
      let r = seed;
      for (let n = 0; n < 1500 && s.winner === null; n++) {
        const options = legalActions(content, s);
        assert.ok(options.length);
        r = (r * 48271) % 2147483647;
        s = apply(content, s, options[r % options.length]);
        const ids = [...Object.values(s.decks).flat(), ...s.players.flatMap((p) => p.cards)].map((k) => k.id);
        assert.equal(new Set(ids).size, total);
        assert.equal(ids.length, total);
        for (const p of s.players) for (const f of ['cash', 'salary', 'renown', 'joy'] as const) {
          assert.ok(Number.isInteger(p[f]) && p[f] >= 0, `${f} ${p[f]}`);
        }
      }
    }
  });
}
