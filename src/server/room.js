// Room rules, kept free of Cloudflare code so they can be tested in node.
// A seat belongs to whoever holds its secret token. Tokens and rival goals are
// never sent out: clients only ever see roomView().
import content from '../content/careers.js';
import { apply, createGame, isGoal, viewFor } from '../engine.js';

const MAX_SEATS = 6;
const MAX_OFFERS = 12;

/** An error whose message is safe and useful to show to the player. */
export class RoomError extends Error {}
const fail = (message) => { throw new RoomError(message); };

export const newRoom = () => ({ phase: 'lobby', partnership: false, seats: [], game: null, moves: 0 });

const seatOf = (room, token) => room.seats.findIndex((s) => s.token === token);
const randomInt = () => crypto.getRandomValues(new Int32Array(1))[0];

/** Returns the updated room. `online` is the set of connected tokens. */
export function handle(room, token, msg, online) {
  const next = structuredClone(room);
  const seat = seatOf(next, token);
  const seated = () => (seat < 0 ? fail('You need a seat for that.') : seat);
  const inPhase = (phase) => next.phase === phase || fail('The game has moved on.');

  switch (msg.type) {
    case 'join': {
      inPhase('lobby');
      if (seat >= 0) fail('Leave your current seat first.');
      const name = typeof msg.name === 'string' ? msg.name.trim().normalize('NFC') : '';
      if (!name || name.length > 20) fail('Enter a name of 1–20 characters.');
      const existing = next.seats.findIndex((s) => s.name.toLowerCase() === name.toLowerCase());
      if (existing >= 0) {
        if (online.has(next.seats[existing].token)) fail('That name is already in use.');
        next.seats[existing] = { name, token, goal: null };
      } else {
        if (next.seats.length >= MAX_SEATS) fail('The table is full.');
        next.seats.push({ name, token, goal: null });
      }
      break;
    }
    case 'mode':
      inPhase('lobby');
      seated();
      if (next.seats.some((s) => s.goal)) fail('A formula is already locked in.');
      next.partnership = msg.partnership === true;
      break;
    case 'unlock':
      inPhase('lobby');
      next.seats[seated()].goal = null;
      break;
    case 'formula': {
      inPhase('lobby');
      const player = next.seats[seated()];
      if (next.partnership && seat % 2) fail('Your partner enters the formula.');
      const points = next.partnership ? 120 : 60;
      if (!isGoal(msg.goal, points)) fail(`Your goal must add up to ${points}.`);
      const { coin, renown, joy } = msg.goal;
      player.goal = { coin, renown, joy };
      break;
    }
    case 'leave':
      inPhase('lobby');
      removeSeat(next, seated());
      break;
    case 'start':
      inPhase('lobby');
      seated();
      if (next.seats.some((s) => !online.has(s.token))) fail('Remove offline players before starting.');
      if (next.seats.length < 2) fail('You need at least two players.');
      if (next.partnership && ![4, 6].includes(next.seats.length)) fail('You need two or three pairs.');
      if (!next.seats.every((s, i) => ready(next, s, i))) fail('Everyone needs to choose a goal first.');
      next.game = createGame(content, { partnership: next.partnership, players: next.seats.map(({ name, goal }) => ({ name, goal })), seed: randomInt() });
      next.phase = 'game';
      next.moves += 1;
      break;
    case 'act':
      inPhase('game');
      play(next, seated(), msg);
      break;
    case 'release': { // free the seat of someone who can't get back in
      seated();
      const other = next.seats[msg.seat];
      if (!other?.token) fail('That seat is already free.');
      if (online.has(other.token)) fail(`${other.name} is still connected.`);
      inPhase('lobby');
      removeSeat(next, msg.seat);
      break;
    }
    case 'claim':
      inPhase('game');
      if (seat >= 0) fail('You already have a seat.');
      if (!Number.isInteger(msg.seat) || !next.seats[msg.seat] || online.has(next.seats[msg.seat].token)) fail('That seat is taken.');
      next.seats[msg.seat].token = token;
      break;
    case 'reset':
      inPhase('game');
      seated();
      if (msg.moves !== next.moves) fail('The game has moved on.');
      next.seats = [];
      next.game = null;
      next.partnership = false;
      next.phase = 'lobby';
      break;
    case 'again':
      inPhase('game');
      seated();
      if (next.game.winner === null) fail('This game is still going.');
      next.seats = next.seats.filter((s) => online.has(s.token)).map((s) => ({ ...s, goal: null }));
      next.game = null;
      next.phase = 'lobby';
      break;
    default: fail('Unknown request.');
  }
  return next;
}

const ready = (room, seat, i) => !!seat.goal || !!(room.partnership && i % 2);

function removeSeat(room, index) {
  room.seats.splice(index, 1);
  if (!room.seats.length) room.partnership = false;
  // Re-pairing must never disclose a formula to a different partner.
  if (room.partnership) for (const seat of room.seats.slice(index - index % 2)) seat.goal = null;
}

function play(room, seat, msg) {
  const a = msg.action ?? {};
  let action;
  if (a.type === 'offer') {
    if (room.game.offers.length >= MAX_OFFERS) fail('Too many open offers. Settle some first.');
    action = { type: 'offer', from: seat, to: a.to, give: a.give ?? {}, get: a.get ?? {},
      note: String(a.note ?? '').slice(0, 80), spare: !!a.spare };
  } else if (a.type === 'accept' || a.type === 'decline') {
    action = { type: a.type, id: a.id, player: seat };
  } else if (a.type === 'bankrupt' && a.player !== undefined) {
    action = { type: 'bankrupt', player: seat };
  } else {
    if (seat !== room.game.active) fail("It isn't your turn.");
    if (msg.moves !== room.moves) fail('The game had already moved on. Try again.');
    action = a;
  }
  try {
    // Fresh randomness each time, so past dice say nothing about future ones.
    room.game = apply(content, { ...room.game, rng: randomInt() }, action);
  } catch (e) {
    fail(/^(Not enough cash|Card not held|No such offer|One side must|No bump to settle)/.test(e.message)
      ? `${e.message}.` : "That isn't possible right now.");
  }
  if (action.type !== 'offer' && action.type !== 'decline') room.moves += 1;
}

export function roomView(room, token, online) {
  const you = seatOf(room, token);
  return {
    type: 'room', partnership: room.partnership, phase: room.phase, moves: room.moves, you: you < 0 ? null : you,
    seats: room.seats.map((s, i) => ({ name: s.name, ready: ready(room, s, i), online: online.has(s.token) })),
    game: room.game && viewFor(room.game, you),
  };
}
