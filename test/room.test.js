import test from 'node:test';
import assert from 'node:assert/strict';
import content from '../src/content/careers.js';
import { apply, legalActions } from '../src/engine.js';
import { RoomError, handle, newRoom, roomView } from '../src/server/room.js';

const goal = { coin: 10, renown: 20, joy: 30 };
const all = new Set(['ta', 'tb', 'tc']);
const refuse = (fn, why) => assert.throws(fn, (e) => e instanceof RoomError && why.test(e.message));
const join = (r, token, name) => handle(handle(r, token, { type: 'join', name }, all),
  token, { type: 'formula', goal }, all);
const lobby = () => join(join(newRoom(), 'ta', 'Anne'), 'tb', 'Bob');
const started = () => handle(lobby(), 'ta', { type: 'start' }, all);
const tokenOf = (r, i) => r.seats[i].token;
const act = (r, seat, action, moves = r.moves) => handle(r, tokenOf(r, seat), { type: 'act', action, moves }, all);

test('the shared lobby shows presence before a formula is submitted', () => {
  const r = handle(newRoom(), 'ta', { type: 'join', name: 'Anne' }, all);
  assert.deepEqual(roomView(r, 'tb', all).seats, [{ name: 'Anne', online: true, ready: false }]);
  refuse(() => join(r, 'tb', '  aNNe  '), /already/);
  for (const name of ['', '  ', null, 42, 'x'.repeat(21)]) refuse(() => join(r, 'tb', name), /name/);
  let full = r;
  for (let i = 1; i < 6; i++) full = join(full, 'user' + i, 'Player ' + i);
  refuse(() => join(full, 'extra', 'Extra'), /full/);
  for (const bad of [undefined, null, { coin: 60 }, { coin: '20', renown: 20, joy: 20 }, { coin: 61, renown: -1, joy: 0 }]) {
    refuse(() => handle(r, 'ta', { type: 'formula', goal: bad }, all), /60/);
  }
});

test('any seated player can start once everyone is connected and ready', () => {
  assert.equal(handle(lobby(), 'tb', { type: 'start' }, all).phase, 'game');
  refuse(() => handle(lobby(), 'tc', { type: 'start' }, all), /seat/);
  refuse(() => handle(lobby(), 'ta', { type: 'start' }, new Set(['ta'])), /offline/);
  const editing = handle(lobby(), 'ta', { type: 'unlock' }, all);
  refuse(() => handle(editing, 'tb', { type: 'start' }, all), /goal/);
  refuse(() => handle(join(newRoom(), 'ta', 'Anne'), 'ta', { type: 'start' }, all), /two/);
  refuse(() => handle(started(), 'tb', { type: 'start' }, all), /moved on/);
});

test('views never leak tokens, rival goals, dice or deck order', () => {
  const r = started();
  for (const [token, seat] of [['ta', 0], ['tb', 1], ['nobody', null]]) {
    const v = roomView(r, token, all);
    assert.equal(v.you, seat);
    v.game.players.forEach((p, i) => assert.deepEqual(p.goal, i === seat ? goal : null));
    assert.ok(!('rng' in v.game) && !('decks' in v.game));
    assert.ok(!/"t[ab]"|token/.test(JSON.stringify(v)));
  }
  assert.ok(!JSON.stringify(roomView(lobby(), 'tb', all)).includes('"coin"'));
});

test('you can only move on your own turn, once per move', () => {
  const r = started();
  const { active } = r.game;
  refuse(() => act(r, 1 - active, { type: 'roll' }), /turn/);
  refuse(() => handle(r, 'nobody', { type: 'act', action: { type: 'roll' }, moves: r.moves }, all), /seat/);
  refuse(() => act(r, active, { type: 'roll' }, r.moves - 1), /moved on/);
  refuse(() => act(r, active, { type: 'degree', degree: 'healing' }), /possible/);
  assert.equal(act(r, active, { type: 'roll' }).moves, r.moves + 1);
});

test('nobody can offer, accept or go bankrupt in another seat\'s name', () => {
  const r = started();
  const { active } = r.game;
  const other = 1 - active;
  const offered = act(r, other, { type: 'offer', from: active, to: active, give: { cash: 100 }, note: 'x'.repeat(500) });
  assert.equal(offered.game.offers[0].from, other);
  assert.equal(offered.game.offers[0].note.length, 80);
  refuse(() => act(offered, other, { type: 'accept', id: 1, player: active }), /possible/);
  assert.equal(act(offered, active, { type: 'accept', id: 1 }).game.players[active].cash, 1100);
  const rich = structuredClone(r);
  rich.game.players.forEach((p) => { p.cash = 9000; });
  const broke = act(rich, other, { type: 'bankrupt', player: active });
  assert.deepEqual([broke.game.players[other].cash, broke.game.players[active].cash], [1000, 9000]);
});

test('odd input is refused, not crashed on', () => {
  const r = started();
  const { active } = r.game;
  for (const action of [undefined, null, 5, 'roll', {}, { type: 'offer' }, { type: 'offer', to: 1 - active, give: null, get: 7 },
    { type: 'offer', to: 1 - active, give: { cash: '5', cards: [{}] } }, { type: 'offer', to: '__proto__' }, { type: 'accept', id: {} }]) {
    try { act(r, active, action); } catch (e) { assert.ok(e instanceof RoomError, `${JSON.stringify(action)}: ${e}`); }
  }
  for (const seat of [undefined, -1, 99, 'x', '__proto__']) refuse(() => handle(r, 'ta', { type: 'release', seat }, all), /free/);
  refuse(() => handle(r, 'ta', { type: 'nope' }, all), /Unknown/);
});

test('a lost seat can be freed and taken over, but only while offline', () => {
  const r = started();
  refuse(() => handle(r, 'ta', { type: 'release', seat: 1 }, all), /still connected/);
  refuse(() => handle(r, 'tc', { type: 'release', seat: 1 }, new Set()), /need a seat/);
  refuse(() => handle(r, 'tc', { type: 'claim', seat: 1 }, all), /taken/);
  const taken = handle(r, 'tc', { type: 'claim', seat: 1 }, new Set(['ta', 'tc']));
  assert.equal(roomView(taken, 'tc', all).you, 1);
  assert.equal(roomView(taken, 'tb', all).you, null);
});

test('a finished game can be replayed with new goals', () => {
  let r = started();
  refuse(() => handle(r, 'ta', { type: 'again' }, all), /still going/);
  for (let n = 0, k = 3; r.game.winner === null && n < 5000; n++) {
    const { active } = r.game;
    const options = legalActions(content, roomView(r, tokenOf(r, active), all).game); // what a client can work out
    k = (k * 48271) % 2147483647;
    r = act(r, active, options[k % options.length]);
  }
  assert.notEqual(r.game.winner, null);
  assert.ok(roomView(r, 'nobody', all).game.players.every((p) => p.goal));
  r = handle(r, 'tb', { type: 'again' }, all);
  assert.deepEqual([r.phase, r.seats.length], ['lobby', 2]);
  refuse(() => handle(r, 'ta', { type: 'start' }, all), /goal/);
});

test('a client can check an offer against its own view before sending it', () => {
  const r = started();
  const { active } = r.game;
  const view = roomView(r, tokenOf(r, active), all).game;
  const offer = (cash) => ({ type: 'offer', from: active, to: 1 - active, give: { cash } });
  assert.equal(apply(content, view, offer(300)).offers.length, 1);
  assert.throws(() => apply(content, view, offer(5000)), /Not enough cash/);
});

test('online partnerships require complete pairs and only reveal formulas within each pair', () => {
  let room = newRoom();
  const formula = { coin: 40, renown: 20, joy: 60 };
  const online = new Set(['A', 'B', 'C', 'D']);
  for (const [i, token] of [...online].entries()) {
    room = handle(room, token, { type: 'join', name: token }, online);
    if (!i) room = handle(room, token, { type: 'mode', partnership: true }, online);
    if (!(i % 2)) room = handle(room, token, { type: 'formula', goal: formula }, online);
    if (token === 'C') refuse(() => handle(room, 'A', { type: 'start' }, online), /pairs/);
  }
  const started = handle(room, 'D', { type: 'start' }, online);
  const goals = (token) => roomView(started, token, all).game.players.map((p) => p.goal);
  assert.deepEqual(goals('B'), [formula, formula, null, null]);
  assert.deepEqual(goals('D'), [null, null, formula, formula]);
  assert.deepEqual(goals('spectator'), [null, null, null, null]);
});

test('ending the table requires a seated player and a current game', () => {
  const r = started();
  const reset = { type: 'reset', moves: r.moves };
  refuse(() => handle(r, 'tc', reset, all), /seat/);
  refuse(() => handle(r, 'tb', { ...reset, moves: 0 }, all), /moved on/);
  const next = handle(r, 'tb', reset, all);
  assert.equal(next.phase, 'lobby');
  assert.equal(next.game, null);
  assert.deepEqual(next.seats, []);
});
