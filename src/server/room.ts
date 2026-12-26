// Room rules, kept free of Cloudflare code so they can be tested in node.
// A seat belongs to whoever holds its secret token. Tokens and rival goals are
// never sent out: clients only ever see roomView().
import content from '../content/careers.ts';
import { RuleError, apply, createGame, isGoal, viewFor } from '../engine.ts';
import type { Action, Answer, GameState, GameView, Goal, OfferAction } from '../types.ts';

const MAX_SEATS = 6;
const MAX_OFFERS = 12;

/** An error whose message is safe and useful to show to the player. */
export class RoomError extends Error {}
function fail(message: string): never { throw new RoomError(message); }

interface Seat { name: string; token: string; goal: Goal | null }
export interface RoomState { phase: 'lobby' | 'game'; seats: Seat[]; game: GameState | null; moves: number }

/** What one browser is told about the room. `you` is its seat, if it has one. */
export type RoomView = {
  type: 'room';
  moves: number;
  you: number | null;
  seats: { name: string; ready: boolean; online: boolean }[];
} & ({ phase: 'lobby'; game: null } | { phase: 'game'; game: GameView });
export type ServerMessage = RoomView | { type: 'error'; message: string };

export type ClientMessage =
  | { type: 'hello'; token: string }
  | { type: 'join'; name: string }
  | { type: 'formula'; goal: Goal }
  | { type: 'unlock' | 'leave' | 'start' | 'again' }
  | { type: 'act'; action: Action | Answer; moves: number }
  | { type: 'release' | 'claim'; seat: number }
  | { type: 'reset'; moves: number };
/** A message as it arrives, when nothing in it can be trusted yet. */
export type Untrusted = Record<string, unknown>;

export const newRoom = (): RoomState => ({ phase: 'lobby', seats: [], game: null, moves: 0 });

const seatOf = (room: RoomState, token: string) => room.seats.findIndex((s) => s.token === token);
const toLobby = (room: RoomState, seats: Seat[]) => Object.assign(room, { phase: 'lobby', game: null, seats });
const randomInt = () => crypto.getRandomValues(new Int32Array(1))[0];

/** Returns the updated room. `online` is the set of connected tokens. */
export function handle(room: RoomState, token: string, msg: Untrusted, online: Set<string>) {
  const next = structuredClone(room);
  const seat = seatOf(next, token);
  const seated = () => (seat < 0 ? fail('You need a seat for that.') : seat);
  const seatAt = (i: unknown) => (Number.isInteger(i) ? next.seats[i as number] as Seat | undefined : undefined);
  const inPhase = (phase: RoomState['phase']) => next.phase === phase || fail('The game has moved on.');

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
    case 'unlock':
      inPhase('lobby');
      next.seats[seated()].goal = null;
      break;
    case 'formula': {
      inPhase('lobby');
      const player = next.seats[seated()];
      if (!isGoal(msg.goal)) fail('Your goal must add up to 60.');
      const { coin, renown, joy } = msg.goal;
      player.goal = { coin, renown, joy };
      break;
    }
    case 'leave':
      inPhase('lobby');
      next.seats.splice(seated(), 1);
      break;
    case 'start':
      inPhase('lobby');
      seated();
      if (next.seats.some((s) => !online.has(s.token))) fail('Remove offline players before starting.');
      if (next.seats.length < 2) fail('You need at least two players.');
      if (!next.seats.every((s) => isGoal(s.goal))) fail('Everyone needs to choose a goal first.');
      next.game = createGame(content, { players: next.seats.map(({ name, goal }) => ({ name, goal: goal! })), seed: randomInt() });
      next.phase = 'game';
      next.moves += 1;
      break;
    case 'act':
      inPhase('game');
      play(next, seated(), msg);
      break;
    case 'release': { // free the seat of someone who can't get back in
      seated();
      const other = seatAt(msg.seat);
      if (!other) fail('That seat is already free.');
      if (online.has(other.token)) fail(`${other.name} is still connected.`);
      inPhase('lobby');
      next.seats.splice(next.seats.indexOf(other), 1);
      break;
    }
    case 'claim': {
      inPhase('game');
      if (seat >= 0) fail('You already have a seat.');
      const free = seatAt(msg.seat);
      if (!free || online.has(free.token)) fail('That seat is taken.');
      free.token = token;
      break;
    }
    case 'reset':
      inPhase('game');
      seated();
      if (msg.moves !== next.moves) fail('The game has moved on.');
      toLobby(next, []);
      break;
    case 'again':
      inPhase('game');
      seated();
      if (next.game!.winner === null) fail('This game is still going.');
      toLobby(next, next.seats.filter((s) => online.has(s.token)).map((s) => ({ ...s, goal: null })));
      break;
    default: fail('Unknown request.');
  }
  return next;
}

function play(room: RoomState, seat: number, msg: Untrusted) {
  const game = room.game!;
  // The engine refuses anything that does not fit these types.
  const a = (msg.action ?? {}) as Partial<OfferAction> & Untrusted;
  let action: Action;
  if (a.type === 'offer') {
    if (game.offers.length >= MAX_OFFERS) fail('Too many open offers. Settle some first.');
    action = { type: 'offer', from: seat, to: a.to!, give: a.give ?? {}, get: a.get ?? {},
      note: String(a.note ?? '').slice(0, 80), spare: !!a.spare };
  } else if (a.type === 'accept' || a.type === 'decline') {
    action = { type: a.type, id: a.id as number, player: seat };
  } else if (a.type === 'bankrupt' && a.player !== undefined) {
    action = { type: 'bankrupt', player: seat };
  } else {
    if (seat !== game.active) fail("It isn't your turn.");
    if (msg.moves !== room.moves) fail('The game had already moved on. Try again.');
    action = a as Action;
  }
  try {
    // Fresh randomness each time, so past dice say nothing about future ones.
    room.game = apply(content, { ...game, rng: randomInt() }, action);
  } catch (e) {
    fail(e instanceof RuleError ? e.message : "That isn't possible right now.");
  }
  if (action.type !== 'offer' && action.type !== 'decline') room.moves += 1;
}

export function roomView(room: RoomState, token: string, online: Set<string>): RoomView {
  const you = seatOf(room, token);
  return {
    type: 'room', moves: room.moves, you: you < 0 ? null : you,
    seats: room.seats.map((s) => ({ name: s.name, ready: isGoal(s.goal), online: online.has(s.token) })),
    ...(room.game ? { phase: 'game', game: viewFor(room.game, you) } : { phase: 'lobby', game: null }),
  };
}
