import test from 'node:test';
import assert from 'node:assert/strict';
import content from '../src/content/careers.ts';
import { apply, createGame, legalActions, viewFor } from '../src/engine.ts';
import type { Action, Card, Content, Degree, Effect, GameState, Goal, Move, PathId, Player } from '../src/types.ts';

const goal = { coin: 20, renown: 20, joy: 20 };
const ring = (name: string) => content.ring.findIndex((x) => x.corner === name || x.entrance === name);
const bermuda = 24;

type Edit = (s: GameState, p: Player) => void;
type Match = (card: Card) => boolean | undefined;

/** A 3-player game with player 0 active; `edit` adjusts the state. */
function game(edit: Edit = () => {}, seed = 1) {
  const s = createGame(content, { players: ['A', 'B', 'C'].map((name) => ({ name, goal })), seed });
  s.active = 0;
  edit(s, s.players[0]);
  return s;
}
const types = (s: GameState) => legalActions(content, s).map((a) => a.type);
const act = (s: GameState, action: Action) => apply(content, s, action);
const take = (s: GameState, p: Player, match: Match) => {
  for (const deck of Object.values(s.decks)) {
    const i = deck.findIndex(match);
    if (i >= 0) { const [k] = deck.splice(i, 1); p.cards.push({ ...k, drawn: 0 }); return k.id; }
  }
  throw new Error('no such card');
};
/** Try seeds until the first dice rolled satisfy `want`. */
function rolled(edit: Edit, want: (dice: number[]) => boolean, action: Move = { type: 'roll' }) {
  for (let seed = 1; seed < 2000; seed++) {
    const s = act(game(edit, seed), action);
    const dice = s.playback!.flatMap((f) => (f.dice ? [f.dice] : []))[0];
    if (want(dice)) return { s, dice };
  }
  throw new Error('no seed found');
}
const sum = (d: number[]) => d.reduce((a, b) => a + b);

test('content is well formed', () => {
  assert.equal(new Set(content.ring.flatMap((x) => x.corner ?? [])).size, 4);
  for (const [id, path] of Object.entries(content.paths)) {
    assert.ok(ring(id) >= 0, id);
    assert.ok(content.ring[path.exit] && !content.ring[path.exit].corner, id);
  }
  for (const k of content.decks.invite) if (k.path) assert.ok(content.paths[k.path]);
});

test('goals must add up to 60', () => {
  const make = (g: Goal) => createGame(content, { players: [{ name: 'A', goal: g }, { name: 'B', goal }] });
  assert.throws(() => make({ coin: 20, renown: 20, joy: 19 }));
  assert.throws(() => make({ coin: 70, renown: -10, joy: 0 }));
  make({ coin: 60, renown: 0, joy: 0 });
});

test('apply is pure and repeatable', () => {
  const s = game();
  const before = structuredClone(s);
  assert.deepEqual(act(s, { type: 'roll' }), act(s, { type: 'roll' }));
  assert.deepEqual(s, before);
});

test('payday pays salary when passed and double when landed on', () => {
  const at = (steps: number) => act(game((s, p) => {
    p.pos = { ring: content.ring.length - 1 };
    p.salary = 3000;
    take(s, p, (k) => k.steps === steps);
  }), { type: 'knowhow', steps }).players[0].cash;
  assert.equal(at(1), 1000 + 6000);
  assert.ok(at(2) >= 1000 + 3000);
});

test('entry needs the fee, a matching degree or experience', () => {
  const options = (edit: (p: Player) => void) => types(game((_, p) => { p.pos = { ring: ring('uranium') }; edit(p); }));
  assert.ok(!options((p) => { p.cash = 1100; }).includes('enter'));
  assert.ok(options((p) => { p.cash = 4000; }).includes('enter'));
  assert.ok(options((p) => { p.cash = 0; p.degree = 'engineering'; }).includes('enter'));
  assert.ok(!options((p) => { p.cash = 0; p.degree = 'law'; }).includes('enter'));
  assert.ok(options((p) => { p.cash = 0; p.experience = { uranium: 1 }; }).includes('enter'));
});

test('entry charges the fee and uses one die or one card', () => {
  const edit: Edit = (s, p) => { p.pos = { ring: ring('business') }; p.cash = 5000; take(s, p, (k) => k.steps === 3); };
  const { dice } = rolled(edit, () => true, { type: 'enter' });
  assert.equal(dice.length, 1);
  const p = act(game(edit), { type: 'enter', steps: 3 }).players[0];
  assert.deepEqual(p.pos, { path: 'business', step: 2 });
  assert.equal(p.cash, 4500);
  assert.equal(p.salary, 2000);
});

test('invitations move you clockwise, force entry and go back under the deck', () => {
  let id = '';
  const s = game((g, p) => {
    p.pos = { ring: 30 }; p.cash = 5000;
    id = take(g, p, (k) => k.path === 'farming');
  });
  const next = act(s, { type: 'invite', card: id, path: 'farming' });
  assert.equal(next.players[0].cash, 6000);
  assert.equal(next.players[0].pos.ring, ring('farming'));
  assert.equal(next.decks.invite.at(-1)!.id, id);
  next.active = 0;
  assert.deepEqual([...new Set(types(next))], ['enter']);
});

test('a free-entry card waives the fee, and a double-joy card doubles joy', () => {
  const go = (match: Match, path: PathId, steps: number) => {
    let id = '';
    let s = game((g, p) => {
      p.pos = { ring: 1 }; p.cash = path === 'moon' ? 0 : 200;
      id = take(g, p, match); take(g, p, (k) => k.steps === steps);
    });
    s = act(s, { type: 'invite', card: id, path });
    s.active = 0;
    return act(s, { type: 'enter', steps }).players[0];
  };
  assert.equal(go((k) => k.path === 'moon' && k.free, 'moon', 1).joy, 2);
  assert.equal(go((k) => k.doubleJoy, 'sea', 2).joy, 4);
});

test('completing a path gives experience and 1, 2, then 3 cards, not usable that turn', () => {
  for (const [before, cards] of [[0, 1], [1, 2], [2, 3], [3, 3]]) {
    const s = act(game((g, p) => {
      p.pos = { path: 'business', step: content.paths.business.spaces.length - 1 };
      if (before) p.experience = { business: before };
      take(g, p, (k) => k.steps === 1);
    }), { type: 'knowhow', steps: 1 });
    const p = s.players[0];
    const fresh = p.cards.filter((k) => k.deck === 'knowhow');
    assert.equal(p.experience.business, before + 1);
    assert.equal(fresh.length, cards);
    assert.ok(fresh.every((k) => k.drawn === 1));
    assert.equal(p.pos.ring, content.paths.business.exit);
  }
});

test('cards drawn this turn cannot be played on a second go in the same turn', () => {
  const s = game((g, p) => { p.pos = { ring: bermuda }; take(g, p, (k) => k.steps === 1); p.cards[0].drawn = 1; });
  assert.ok(!types(s).includes('knowhow'));
});

test('the Moon exits past payday, so no salary', () => {
  const s = act(game((g, p) => {
    p.pos = { path: 'moon', step: 12 }; p.salary = 9000; take(g, p, (k) => k.steps === 1);
  }), { type: 'knowhow', steps: 1 });
  assert.equal(s.players[0].cash, 1000);
});

test('University: raise, one of each degree, then the general degree, and only once', () => {
  const finish = (taken: Degree) => act(game((g, p) => {
    p.pos = { path: 'university', step: 6 };
    g.players[1].degree = taken;
    take(g, p, (k) => k.steps === 1);
  }), { type: 'knowhow', steps: 1 });
  let s = finish('medicine');
  assert.deepEqual(legalActions(content, s).map((a) => a.type === 'degree' && a.degree), ['law', 'science', 'engineering']);
  s = act(s, { type: 'degree', degree: 'law' });
  assert.equal(s.players[0].salary, 3000);
  assert.equal(s.players[0].cards.filter((k) => k.deck === 'knowhow').length, 0);

  const small: Content = { ...content, academy: { ...content.academy, degrees: ['medicine'] } };
  const g = game((x, p) => { p.pos = { path: 'university', step: 6 }; x.players[1].degree = 'medicine'; take(x, p, (k) => k.steps === 1); });
  assert.equal(apply(small, g, { type: 'knowhow', steps: 1 }).players[0].degree, 'pass');

  assert.ok(!types(game((_, p) => { p.pos = { ring: ring('university') }; p.degree = 'law'; })).includes('enter'));
});

test('Hospital: 5 or less to leave, or pay half salary to the healer', () => {
  const edit: Edit = (g, p) => { p.pos = { ring: ring('infirmary') }; p.salary = 2000; g.players[1].degree = 'medicine'; };
  assert.equal(rolled(edit, (d) => sum(d) > 5).s.players[0].pos.ring, ring('infirmary'));
  assert.notDeepEqual(rolled(edit, (d) => sum(d) <= 5).s.players[0].pos, { ring: ring('infirmary') });
  const { s } = rolled(edit, (d) => sum(d) === 6, { type: 'payAndRoll' });
  assert.equal(s.players[1].cash, 2000);
  assert.equal(s.players[0].cash, 0);
});

test('Park Bench: 7, 11 or doubles to leave, and cards cannot be used', () => {
  const edit: Edit = (g, p) => { p.pos = { ring: ring('lost') }; take(g, p, (k) => k.steps === 1); take(g, p, (k) => k.kind === 'any'); };
  assert.deepEqual(types(game(edit)), ['roll', 'payAndRoll']);
  assert.equal(rolled(edit, (d) => sum(d) === 8 && d[0] !== d[1]).s.players[0].pos.ring, ring('lost'));
  assert.notEqual(rolled(edit, (d) => d[0] === d[1]).s.players[0].pos.ring, ring('lost'));
  assert.notEqual(rolled(edit, (d) => sum(d) === 7).s.players[0].pos.ring, ring('lost'));
});

test('Bermuda: 4 happiness on arrival, may stay for 2 more on 7 or less', () => {
  const edit: Edit = (_, p) => { p.pos = { ring: ring('holiday') }; };
  const { s } = rolled(edit, (d) => sum(d) <= 7);
  assert.deepEqual(types(s), ['stay', 'leave']);
  assert.equal(act(s, { type: 'stay' }).players[0].joy, 2);
  assert.notDeepEqual(rolled(edit, (d) => sum(d) > 7).s.players[0].pos, { ring: ring('holiday') });
  const arrive = game((g, p) => { p.pos = { ring: ring('holiday') - 1 }; take(g, p, (k) => k.steps === 1); });
  assert.equal(act(arrive, { type: 'knowhow', steps: 1 }).players[0].joy, 4);
});

test('retired players may go on holiday, but must pay to leave a penalty corner', () => {
  assert.ok(!types(game((_, p) => { p.pos = { ring: bermuda }; p.experience = { farming: 2 }; })).includes('holiday'));
  const s = game((_, p) => { p.pos = { ring: ring('lost') }; p.experience = { farming: 3 }; });
  const p = act(s, { type: 'holiday' }).players[0];
  assert.equal(p.cash, 500);
  assert.equal(p.joy, 4);
});

const bumping = () => act(game((g, p) => {
  p.pos = { ring: bermuda - 1 };
  g.players[1].pos = { ring: bermuda };
  g.players[1].salary = 5000;
  take(g, p, (k) => k.steps === 1);
}), { type: 'knowhow', steps: 1 });

test('bumping sends a player to Park Bench without salary', () => {
  const s = act(bumping(), { type: 'bump', target: 1 });
  assert.equal(s.players[1].pos.ring, ring('lost'));
  assert.deepEqual(s.playback![0], { player: 1, pos: { ring: ring('lost') }, by: 'catapult' });
  assert.equal(s.players[1].cash, 1000);
  assert.equal(s.players[0].joy, 4);
});

test('a bump can be settled with a deal', () => {
  let s = act(bumping(), { type: 'offer', from: 1, to: 0, give: { cash: 700 }, spare: true });
  assert.throws(() => act(s, { type: 'accept', id: 1, player: 1 }));
  s = act(s, { type: 'accept', id: 1, player: 0 });
  assert.equal(s.players[0].cash, 1700);
  assert.equal(s.players[1].pos.ring, bermuda);
  assert.equal(s.active, 1);
});

test('deals must involve the active player and things actually held', () => {
  const s = game((g) => { take(g, g.players[1], (k) => k.steps === 4); });
  const card = s.players[1].cards[0].id;
  assert.throws(() => act(s, { type: 'offer', from: 1, to: 2, give: { cash: 1 } }));
  assert.throws(() => act(s, { type: 'offer', from: 0, to: 1, give: { cash: 5000 } }));
  assert.throws(() => act(s, { type: 'offer', from: 0, to: 1, give: { cash: -5 } }));
  assert.throws(() => act(s, { type: 'offer', from: 0, to: 1, get: { cards: ['nope'] } }));
  const done = act(act(s, { type: 'offer', from: 0, to: 1, give: { cash: 300 }, get: { cards: [card] } }),
    { type: 'accept', id: 1, player: 1 });
  assert.equal(done.players[0].cards[0].id, card);
  assert.equal(done.players[1].cash, 1300);
});

test('a bill you cannot pay means bankruptcy, unless you raise the cash', () => {
  const s = act(game((g, p) => {
    p.pos = { ring: 1 }; p.salary = 10000; p.renown = 9; p.cash = 500; take(g, p, (k) => k.steps === 1);
  }), { type: 'knowhow', steps: 1 });
  assert.deepEqual(types(s), ['bankrupt']);
  const broke = act(s, { type: 'bankrupt' });
  assert.deepEqual([broke.players[0].cash, broke.players[0].salary, broke.players[0].renown], [1000, 1000, 0]);
  assert.deepEqual(broke.players[0].goal, goal);
  assert.equal(broke.active, 1);
  s.players[1].cash = 9000;
  const lent = act(act(s, { type: 'offer', from: 1, to: 0, give: { cash: 8500 }, note: 'loan' }), { type: 'accept', id: 1, player: 0 });
  assert.equal(act(lent, { type: 'pay' }).players[0].cash, 0);
});

test('a missed turn is skipped once', () => {
  const s = game((g, p) => { p.pos = { ring: bermuda - 1 }; g.players[1].skip = 1; take(g, p, (k) => k.steps === 1); });
  const next = act(s, { type: 'knowhow', steps: 1 });
  assert.equal(next.active, 2);
  assert.equal(next.players[1].skip, 0);
});

test('winning needs all three targets, counting cash but not salary', () => {
  const near = (edit: (p: Player) => void) => act(game((g, p) => {
    Object.assign(p, { pos: { ring: bermuda - 1 }, cash: 20000, renown: 20, joy: 16 });
    edit(p); take(g, p, (k) => k.steps === 1);
  }), { type: 'knowhow', steps: 1 });
  const s = near(() => {});
  assert.equal(s.winner, 0);
  assert.throws(() => act(s, { type: 'roll' }));
  assert.equal(near((p) => { p.cash = 19900; p.salary = 50000; }).winner, null);
});

test('views hide rival goals, deck order and the random state', () => {
  const v = viewFor(game(), 1);
  assert.deepEqual(v.players.map((p) => p.goal), [null, goal, null]);
  assert.ok(!('rng' in v));
  assert.ok(!('decks' in v));
});

test('University Opportunities are redrawn once everyone has a degree', () => {
  const land = (degrees: (Degree | null)[]) => {
    const s = act(game((g, p) => {
      p.pos = { ring: ring('payday') };
      degrees.forEach((d, i) => { g.players[i].degree = d; });
      g.decks.invite.sort((a, b) => Number(b.path === 'university') - Number(a.path === 'university'));
      take(g, p, (k) => k.steps === 1);
    }), { type: 'knowhow', steps: 1 });
    return s.players[0].cards.find((k) => k.deck === 'invite')!.path;
  };
  assert.equal(land(['law', 'medicine', null]), 'university');
  assert.notEqual(land(['law', 'medicine', 'pass']), 'university');
});

const landOn = (op: Effect, edit: (p: Player) => void): [Content, GameState] => {
  const only: Content = { ...content, ring: content.ring.map((x, i) => (i === bermuda ? { name: 'x', effects: [op] } : x)) };
  const s = game((g, p) => { p.pos = { ring: bermuda - 1 }; edit(p); take(g, p, (k) => k.steps === 1); });
  return [only, apply(only, s, { type: 'knowhow', steps: 1 })];
};

test('splurge: spend up to salary or cash, or lose a point for not spending', () => {
  const op: Effect = { op: 'splurge', share: 1, per: 1000, gives: 'renown', amount: 1, declined: 1 };
  const counts = (cash: number, salary: number) => legalActions(...landOn(op, (p) => Object.assign(p, { cash, salary }))).filter((a) => a.type === 'spend').length;
  assert.equal(counts(9000, 3000), 3);
  assert.equal(counts(2500, 8000), 2);
  assert.equal(counts(900, 8000), 0);
  const [c, s] = landOn(op, (p) => Object.assign(p, { cash: 9000, salary: 3000, renown: 2 }));
  const spent = apply(c, s, { type: 'spend', count: 3 }).players[0];
  assert.deepEqual([spent.cash, spent.renown], [6000, 5]);
  assert.throws(() => apply(c, s, { type: 'spend', count: 4 }));
  assert.equal(apply(c, s, { type: 'pass' }).players[0].renown, 1);
  const [c0, s0] = landOn(op, () => {});
  assert.equal(apply(c0, s0, { type: 'pass' }).players[0].renown, 0);
});

test('pay or be sent to a corner: refusing is allowed, and never means bankruptcy', () => {
  const op: Effect = { op: 'payOr', amount: 1500, corner: 'lost' };
  const [c, s] = landOn(op, (p) => { p.cash = 2000; });
  assert.equal(apply(c, s, { type: 'pay' }).players[0].cash, 500);
  const sent = apply(c, s, { type: 'refuse' }).players[0];
  assert.deepEqual([sent.cash, sent.pos.ring], [2000, ring('lost')]);
  assert.deepEqual(legalActions(...landOn(op, (p) => { p.cash = 1400; })), [{ type: 'refuse' }]);
});

test('the board and packs match the documented counts, entrances and exits', () => {
  assert.equal(content.ring.length, 32);
  assert.deepEqual(Object.entries(content.paths).map(([id, path]) => [ring(id), path.spaces.length, path.exit]), [
    [4, 9, 5], [7, 7, 10], [11, 11, 12], [14, 9, 17],
    [19, 11, 20], [22, 9, 25], [27, 11, 28], [30, 13, 1],
  ]);
  const { decks } = game();
  assert.equal(decks.invite.length, 27);
  assert.equal(decks.knowhow.length, 28);
  assert.deepEqual([1, 2, 3, 4].map((n) => decks.knowhow.filter((k) => k.steps === n).length), [7, 7, 7, 7]);
});

test('an extra throw inside Uranium cannot use a second Experience card', () => {
  const s = game((g, p) => {
    p.pos = { ring: 27 };
    p.degree = 'engineering';
    for (const n of [1, 2]) take(g, p, (k) => k.steps === n);
  });
  const next = act(s, { type: 'enter', steps: 2 });
  assert.equal(next.active, 0);
  assert.deepEqual(types(next), ['roll']);
});

test('Opportunity eligibility includes salary collected en route', () => {
  const s = game((g, p) => {
    p.pos = { ring: 31 };
    p.cash = 0;
    take(g, p, (k) => k.path === 'farming');
  });
  const next = act(s, legalActions(content, s).find((a) => a.type === 'invite')!);
  assert.equal(next.players[0].cash, 1000);
  assert.equal(next.players[0].arrival!.path, 'farming');
});

test('Art Gallery shares one die across paintings and Stock Market rolls for each block', () => {
  for (const square of [13, 26]) {
    const s = game((g, p) => {
      p.pos = { ring: square - 1 };
      p.cash = 15000;
      take(g, p, (k) => k.steps === 1);
    });
    const landed = act(s, { type: 'knowhow', steps: 1 });
    const count = square === 13 ? 2 : 5;
    const next = act(landed, { type: 'gamble', count });
    const dice = next.playback!.flatMap((f) => f.dice ?? []);
    assert.equal(dice.length, square === 13 ? 1 : 5);
    if (square === 13) assert.equal(next.players[0].renown, 2 * dice[0]);
    else assert.equal(next.players[0].cash, 1000 * sum(dice));
  }
});

test('playback follows the dice across Payday one square at a time', () => {
  const { s, dice } = rolled((_, p) => { p.pos = { ring: 30 }; }, (d) => sum(d) === 5);
  assert.deepEqual(s.playback, [{ dice }, ...[31, 0, 1, 2, 3].map((ring) => ({ player: 0, pos: { ring } }))]);
});

test('playback marks landing on Payday, but not passing it or going bankrupt there', () => {
  const from30 = (total: number) => rolled((_, p) => { p.pos = { ring: 30 }; }, (d) => sum(d) === total).s;
  const paid = from30(2);
  assert.deepEqual(paid.playback!.slice(1), [{ player: 0, pos: { ring: 31 } }, { player: 0, pos: { ring: 0 }, double: true }]);
  assert.equal(paid.players[0].cash, 3000);
  const broke = act(game((_, p) => { p.pos = { ring: 5 }; }), { type: 'bankrupt', player: 0 });
  for (const s of [from30(5), broke]) assert.ok(s.playback!.every((frame) => !('double' in frame)));
});

test('playback records career entry before a bonus roll and skips Payday on Moon exit', () => {
  const farm = game((g, p) => {
    p.pos = { ring: 4 };
    take(g, p, (k) => k.steps === 4);
  });
  const { playback } = act(farm, { type: 'enter', steps: 4 });
  assert.ok(playback);
  assert.deepEqual(playback.slice(0, 4), [0, 1, 2, 3].map((step) => ({ player: 0, pos: { path: 'farming', step } })));
  assert.equal(playback[4].dice?.length, 1);
  const moon = game((g, p) => {
    p.pos = { path: 'moon', step: 11 };
    take(g, p, (k) => k.steps === 3);
  });
  const exit = act(moon, { type: 'knowhow', steps: 3 });
  assert.deepEqual(exit.playback?.map((f) => !f.dice && f.pos), [{ path: 'moon', step: 12 }, { ring: 1 }, { ring: 2 }]);
});

test('the landing preview keeps the original square after a trip to hospital', () => {
  const s = game((s, p) => {
    p.pos = { ring: ring('sea') };
    take(s, p, (k) => k.steps === 1);
  });
  const next = act(s, { type: 'enter', steps: 1 });
  assert.deepEqual(next.players[0].pos, { ring: ring('infirmary') });
  assert.deepEqual(next.playback, [{ player: 0, pos: { path: 'sea', step: 0 } }, { player: 0, pos: { ring: ring('infirmary') }, by: 'ambulance' }]);
  assert.deepEqual(viewFor(next, 0).landing, { id: 1, player: 0, pos: { path: 'sea', step: 0 } });
});
