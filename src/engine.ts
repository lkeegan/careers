// Rules engine. Pure: apply(content, state, action) returns a new state.
// All randomness comes from state.rng, so a seed and action list replay exactly.
// Board, paths and cards live in `content` (see src/content/).

import type {
  Action, Card, Choice, Content, Corner, DealAction, DeckId, Effect, GameState, GameView, Goal, LogEvent, Move,
  Offer, OfferAction, PathId, Pending, Player, Position, RingSpace, Side, Stat,
} from './types.ts';

export const GOAL_POINTS = 60;

/** An action refused for a reason worth showing to the player. */
export class RuleError extends Error {}

const START_CASH = 1000;
const START_SALARY = 1000;

// State is plain JSON, and this is faster than structuredClone.
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));

// ---------- randomness ----------

function random(s: GameState) {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const die = (s: GameState) => 1 + Math.floor(random(s) * 6);
function shuffle(s: GameState, cards: Card[]) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random(s) * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

// ---------- setup ----------

export function isGoal(goal: unknown): goal is Goal {
  const { coin, renown, joy } = (goal ?? {}) as Goal;
  const parts = [coin, renown, joy];
  return parts.every((n) => Number.isInteger(n) && n >= 0) && parts.reduce((a, b) => a + b) === GOAL_POINTS;
}

interface Setup { players: { name: string; goal: Goal }[]; seed?: number }

export function createGame(content: Content, { players, seed = 1 }: Setup): GameState {
  if (players.length < 2 || players.length > 6) throw new Error('2 to 6 players');
  if (!players.every((p) => isGoal(p.goal))) {
    throw new Error(`Goal must be whole numbers adding up to ${GOAL_POINTS}`);
  }
  const s: GameState = {
    rng: seed | 0, turnNo: 1, active: 0, queue: [], pending: null, again: false,
    offers: [], nextOffer: 1, winner: null, log: [], decks: { invite: [], knowhow: [] }, players: [],
  };
  for (const deck of ['invite', 'knowhow'] as const) {
    const cards = content.decks[deck].flatMap(({ count, ...card }) => Array.from({ length: count }, () => card));
    s.decks[deck] = shuffle(s, cards.map((card, i) => ({ ...card, deck, id: `${deck}-${i}` }) as Card));
  }
  s.players = players.map(({ name, goal }) => ({ name, goal: { ...goal }, ...fresh(content) }));

  let contenders = s.players.map((_, i) => i);
  while (contenders.length > 1) {
    const rolls = contenders.map(() => die(s) + die(s));
    contenders = contenders.filter((_, i) => rolls[i] === Math.max(...rolls));
  }
  s.active = contenders[0];
  return s;
}

const fresh = (c: Content): Omit<Player, 'name' | 'goal'> => ({
  cash: START_CASH, salary: START_SALARY, renown: 0, joy: 0, cards: [], experience: {},
  degree: null, pos: { ring: cornerAt(c, 'payday') }, arrival: null, doubleJoy: false, skip: 0,
});

// ---------- lookups ----------

const cornerAt = (c: Content, corner: Corner) => c.ring.findIndex((x) => x.corner === corner);
const entranceAt = (c: Content, path: PathId) => c.ring.findIndex((x) => x.entrance === path);
const held = (p: Player, ids: string[]) => p.cards.filter((k) => ids.includes(k.id));
/** Whichever of two players is not on turn. */
export const offTurn = (s: GameView, a: number, b: number) => (a === s.active ? b : a);
const samePos = (a: Position, b: Position) => a.ring === b.ring && a.path === b.path && a.step === b.step;
/** The square at a position. */
export const spaceAt = (c: Content, pos: Position): RingSpace =>
  (pos.path ? c.paths[pos.path].spaces[pos.step] : c.ring[pos.ring]);
const ringSpace = (c: Content, p: Player) => (p.pos.path ? null : c.ring[p.pos.ring]);
const isHealer = (c: Content, p: Player) => p.degree !== null && p.degree === c.academy.healer;
const isRetired = (p: Player) => Object.values(p.experience).some((n) => n >= 3);

/** How a player may enter a path right now, or null if they can't. */
export function entryRoute(c: Content, p: Player, path: PathId, card: { free?: boolean } | null = p.arrival) {
  const def = c.paths[path];
  if (path === c.academy.path && p.degree) return null;
  if (card?.free) return { fee: 0 };
  if (p.degree && (def.degrees === 'any' || def.degrees?.includes(p.degree))) return { fee: 0 };
  if (p.experience[path]) return { fee: 0 };
  return p.cash >= def.fee ? { fee: def.fee } : null;
}

// The bank uses whole pounds and rounds fractional losses in the player’s favour.
/** Fee to leave a penalty corner on any roll, or null if it can't be paid. */
function releaseFee(c: Content, p: Player) {
  const corner = ringSpace(c, p)?.corner;
  if (corner === 'infirmary') {
    const fee = isHealer(c, p) ? 0 : Math.floor(p.salary / 2);
    return p.cash >= fee ? fee : null;
  }
  const half = Math.floor(p.cash / 2);
  return half > 0 ? half : null;
}

/** Clockwise distance to a ring space. Path positions count from the entrance. */
function distanceTo(c: Content, p: Player, target: number) {
  const from = p.pos.path ? entranceAt(c, p.pos.path) : p.pos.ring;
  const d = (target - from + c.ring.length) % c.ring.length;
  return d === 0 && p.pos.path ? c.ring.length : d;
}

function inviteActions(c: Content, p: Player, cards: Card[]) {
  const actions: Move[] = [];
  for (const card of cards) {
    if (card.kind === 'holiday') {
      if (distanceTo(c, p, cornerAt(c, 'holiday'))) actions.push({ type: 'invite', card: card.id });
      continue;
    }
    const paths = card.path ? [card.path] : Object.keys(c.paths) as PathId[];
    for (const path of paths) {
      const target = entranceAt(c, path);
      const distance = distanceTo(c, p, target);
      const passesPayday = target < distance;
      const arriving = passesPayday ? { ...p, cash: p.cash + p.salary } : p;
      if (distance && entryRoute(c, arriving, path, card)) {
        actions.push({ type: 'invite', card: card.id, path });
      }
    }
  }
  return actions;
}

// ---------- legal actions ----------

/** Every move open to the active player. Deals and voluntary bankruptcy are separate. */
export function legalActions(c: Content, s: GameView): Move[] {
  if (s.winner !== null) return [];
  const p = s.players[s.active];
  if (s.pending) return pendingActions(c, s.pending, p);

  const corner = ringSpace(c, p)?.corner;
  if (corner === 'infirmary' || corner === 'lost') {
    const actions: Move[] = [{ type: 'roll' }];
    if (releaseFee(c, p) !== null) {
      actions.push({ type: 'payAndRoll' });
      if (isRetired(p)) actions.push({ type: 'holiday' });
    }
    return actions;
  }

  const steps = s.usedExperience ? [] : [...new Set(p.cards
    .flatMap((k) => (k.deck === 'knowhow' && k.drawn !== s.turnNo ? [k.steps] : [])))].sort();
  const entrance = ringSpace(c, p)?.entrance;
  const enter: Move[] = entrance && entryRoute(c, p, entrance)
    ? [{ type: 'enter' }, ...steps.map((n) => ({ type: 'enter' as const, steps: n }))] : [];
  if (p.arrival) return enter.length ? enter : [{ type: 'bankrupt' }]; // came by invitation: must go in

  const actions: Move[] = [...enter, { type: 'roll' }, ...steps.map((n) => ({ type: 'knowhow' as const, steps: n }))];
  actions.push(...inviteActions(c, p, p.cards.filter((k) => k.deck === 'invite')));
  if (isRetired(p) && corner !== 'holiday') actions.push({ type: 'holiday' });
  return actions;
}

/** Do something up to `max` times, or not at all. */
const upTo = (max: number, type: 'gamble' | 'spend'): Move[] =>
  [...Array.from({ length: max }, (_, i) => ({ type, count: i + 1 })), { type: 'pass' }];

function pendingActions(c: Content, q: Pending, p: Player): Move[] {
  switch (q.type) {
    case 'bump':
      return [{ type: 'bump', target: q.targets[0] }, { type: 'spare', target: q.targets[0] }];
    case 'invite':
      return [...inviteActions(c, p, held(p, q.cards)), { type: 'pass' }];
    case 'degree':
      return q.options.map((degree) => ({ type: 'degree' as const, degree }));
    case 'stay':
      return [{ type: 'stay' }, { type: 'leave' }];
    case 'pay':
      return [...(p.cash >= q.amount ? [{ type: 'pay' as const }] : []), { type: 'bankrupt' }];
    case 'shop':
      return [...q.tiers.flatMap((t, tier) => (p.cash >= t.cost ? [{ type: 'buy' as const, tier }] : [])),
        { type: 'pass' }];
    case 'gamble':
      return upTo(Math.min(q.limit ?? Infinity, Math.floor(p.cash / q.cost)), 'gamble');
    case 'splurge': // spend as much as you like, up to a share of salary
      return upTo(Math.floor(Math.min(p.cash, p.salary * q.share) / q.per), 'spend');
    case 'payOr':
      return [...(p.cash >= q.amount ? [{ type: 'pay' as const }] : []), { type: 'refuse' }];
  }
}

// ---------- applying actions ----------

const key = (o: Action) => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

/** An offer can also be tried on a player's own view, to check it before sending it. */
export function apply(c: Content, state: GameState, action: Action): GameState;
export function apply(c: Content, state: GameView, action: OfferAction): GameView;
export function apply(c: Content, state: GameView, action: Action) {
  if (state.winner !== null) throw new Error('The game is over');
  const s = clone(state) as GameState;
  // Only the latest action is animated. Never infer a route from its endpoint:
  // a landing can trigger another roll or send a pawn directly to a corner.
  s.playback = [];
  if (action.type === 'offer' || action.type === 'accept' || action.type === 'decline') {
    deal(c, s, action);
  } else if (action.type === 'bankrupt' && action.player !== undefined) {
    if (!s.players[action.player]) throw new Error('No such player');
    bankrupt(c, s, action.player);
  } else {
    if (!legalActions(c, s).some((a) => key(a) === key(action))) {
      throw new Error(`Illegal action ${JSON.stringify(action)}`);
    }
    if (s.pending) resolvePending(c, s, s.pending, action as Move);
    else takeTurn(c, s, action as Move);
  }
  checkWin(s, state.active);
  return s;
}

function takeTurn(c: Content, s: GameState, action: Move) {
  const p = s.players[s.active];
  const corner = ringSpace(c, p)?.corner;
  switch (action.type) {
    case 'bankrupt': bankrupt(c, s, s.active); return;
    case 'roll': case 'payAndRoll': {
      if (action.type === 'payAndRoll') payRelease(c, s, p);
      if (p.pos.path) { move(c, s, rollOne(s)); break; }
      const [a, b] = rollDice(s, 2);
      const total = a + b;
      const stuck = action.type === 'roll' && (
        (corner === 'infirmary' && !(total <= 5 || isHealer(c, p))) ||
        (corner === 'lost' && !(total === 7 || total === 11 || a === b)));
      if (stuck) break;
      if (corner === 'holiday' && total <= 7) s.queue.push({ type: 'stay', total });
      else move(c, s, total);
      break;
    }
    case 'knowhow':
      spendKnowhow(s, p, action.steps);
      move(c, s, action.steps);
      break;
    case 'enter': {
      const path = ringSpace(c, p)!.entrance!;
      p.cash -= entryRoute(c, p, path)!.fee;
      p.doubleJoy = !!p.arrival?.doubleJoy;
      p.arrival = null;
      p.pos = { path, step: -1 };
      if (action.steps) spendKnowhow(s, p, action.steps);
      move(c, s, action.steps ?? rollOne(s));
      break;
    }
    case 'invite': useInvite(c, s, action); break;
    case 'holiday':
      if (corner === 'infirmary' || corner === 'lost') payRelease(c, s, p);
      travel(c, s, cornerAt(c, 'holiday'));
      break;
  }
  run(c, s);
}

// The action is known to be legal, so its type says which choice is being answered.
function resolvePending(c: Content, s: GameState, q: Pending, action: Move) {
  const p = s.players[s.active];
  s.pending = null;
  switch (action.type) {
    case 'bump': case 'spare':
      if (action.type === 'bump') sendTo(c, s, action.target, 'lost');
      dropBumpTarget(s, q as Choice<'bump'>, action.target);
      break;
    case 'invite': useInvite(c, s, action); break;
    case 'degree': p.degree = action.degree; note(s, { event: 'degree', degree: action.degree }); break;
    case 'stay': gain(s, p, 'joy', 2); break;
    case 'leave': move(c, s, (q as Choice<'stay'>).total); break;
    case 'pay': {
      const { amount } = q as Choice<'pay' | 'payOr'>;
      p.cash -= amount;
      note(s, { event: 'pay', amount });
      break;
    }
    case 'buy': {
      const { tiers, gives } = q as Choice<'shop'>;
      const tier = tiers[action.tier];
      p.cash -= tier.cost;
      gain(s, p, gives, tier.amount);
      break;
    }
    case 'gamble': {
      const { cost, gives, perPip, sharedRoll } = q as Choice<'gamble'>;
      p.cash -= cost * action.count;
      if (sharedRoll) gain(s, p, gives, action.count * perPip * rollOne(s));
      else for (let i = 0; i < action.count; i++) gain(s, p, gives, perPip * rollOne(s));
      break;
    }
    case 'bankrupt': bankrupt(c, s, s.active); return;
    case 'spend': {
      const { per, gives, amount } = q as Choice<'splurge'>;
      p.cash -= per * action.count;
      gain(s, p, gives, amount * action.count);
      break;
    }
    case 'refuse': sendTo(c, s, s.active, (q as Choice<'payOr'>).corner); break;
    case 'pass': if (q.type === 'splurge') gain(s, p, q.gives, -q.declined); break;
  }
  run(c, s);
}

function dropBumpTarget(s: GameState, q: Choice<'bump'>, target: number) {
  const targets = q.targets.filter((t) => t !== target);
  if (targets.length) s.queue.unshift({ type: 'bump', targets });
}

/** Settle one player's part of a pending bump, then carry on with the turn. */
function settleBump(c: Content, s: GameState, q: Choice<'bump'>, target: number) {
  s.pending = null;
  dropBumpTarget(s, q, target);
  run(c, s);
}

/** Work through queued steps until one needs a decision, then finish the turn. */
function run(c: Content, s: GameState) {
  const p = s.players[s.active];
  while (s.queue.length) {
    const q = s.queue.shift()!;
    if (q.type === 'effect') { effect(c, s, q.effect); continue; }
    if (q.type === 'invite' && !inviteActions(c, p, held(p, q.cards)).length) continue;
    s.pending = q;
    return;
  }
  if (s.again) { s.again = false; return; }
  endTurn(s);
}

function endTurn(s: GameState) {
  Object.assign(s, { queue: [], pending: null, again: false, usedExperience: false, offers: [] });
  s.turnNo += 1;
  for (;;) {
    s.active = (s.active + 1) % s.players.length;
    const p = s.players[s.active];
    if (!p.skip) return;
    p.skip -= 1;
  }
}

// ---------- movement ----------

function rollDice(s: GameState, n: number) {
  const dice = Array.from({ length: n }, () => die(s));
  s.playback!.push({ dice });
  note(s, { event: 'roll', dice });
  return dice;
}

const rollOne = (s: GameState) => rollDice(s, 1)[0];

function move(c: Content, s: GameState, steps: number) {
  const p = s.players[s.active];
  p.arrival = null;
  const { pos } = p;
  if (pos.path) {
    const { path } = pos;
    const def = c.paths[path];
    while (steps > 0 && pos.step + 1 < def.spaces.length) {
      pos.step++;
      recordStep(s);
      steps--;
    }
    if (steps > 0) {
      p.pos = { ring: def.exit };
      recordStep(s);
      steps--;
      p.doubleJoy = false;
      complete(c, s, p, path);
    }
  }
  advance(c, s, p, steps);
  land(c, s);
}

function recordStep(s: GameState, player = s.active) {
  s.playback!.push({ player, pos: { ...s.players[player].pos } });
}

function advance(c: Content, s: GameState, p: Player, steps: number) {
  const { pos } = p;
  if (pos.path) return; // still on the path, with no steps left
  const payday = cornerAt(c, 'payday');
  for (let i = 1; i <= steps; i++) {
    pos.ring = (pos.ring + 1) % c.ring.length;
    recordStep(s);
    if (pos.ring === payday) gain(s, p, 'cash', p.salary * (i === steps ? 2 : 1));
  }
}

/** Move clockwise to a ring space, leaving any path unfinished. */
function travel(c: Content, s: GameState, target: number) {
  const p = s.players[s.active];
  const steps = distanceTo(c, p, target);
  if (p.pos.path) p.pos = { ring: entranceAt(c, p.pos.path) };
  p.arrival = null;
  p.doubleJoy = false;
  advance(c, s, p, steps);
  land(c, s);
}

function land(c: Content, s: GameState) {
  const p = s.players[s.active];
  const landed = spaceAt(c, p.pos);
  // Keep the actual landing even if the square immediately sends the pawn away.
  s.landing = { id: (s.landing?.id ?? 0) + 1, player: s.active, pos: { ...p.pos } };
  note(s, { event: 'land', name: landed.name });
  const targets = s.players.flatMap((o, i) => (i !== s.active && samePos(o.pos, p.pos) ? [i] : []));
  if (targets.length) s.queue.unshift({ type: 'bump', targets });
  let effects: Effect[] = landed.effects ?? [];
  if (landed.entrance === c.academy.path && p.degree) effects = [{ op: 'again' }];
  s.queue.push(...effects.map((effect) => ({ type: 'effect' as const, effect })));
}

function sendTo(c: Content, s: GameState, index: number, corner: Corner) {
  const p = s.players[index];
  p.pos = { ring: cornerAt(c, corner) };
  recordStep(s, index);
  p.arrival = null;
  p.doubleJoy = false;
  note(s, { event: 'sent', player: index, corner });
}

function complete(c: Content, s: GameState, p: Player, path: PathId) {
  note(s, { event: 'complete', path });
  if (path === c.academy.path) {
    p.salary += c.academy.raise;
    const taken = s.players.map((o) => o.degree);
    const options = c.academy.degrees.filter((d) => !taken.includes(d));
    if (options.length) s.queue.push({ type: 'degree', options });
    else p.degree = c.academy.general;
    return;
  }
  const times = (p.experience[path] ?? 0) + 1;
  p.experience[path] = times;
  draw(c, s, p, 'knowhow', Math.min(3, times));
}

// ---------- cards ----------

function draw(c: Content, s: GameState, p: Player, deck: DeckId, count: number) {
  const pile = s.decks[deck];
  const cards: Card[] = [];
  for (let looks = pile.length; looks > 0 && cards.length < count; looks--) {
    const card = pile.shift()!;
    // Once everyone has a degree, academy invitations go back under the deck.
    if (card.path === c.academy.path && s.players.every((o) => o.degree)) pile.push(card);
    else cards.push({ ...card, drawn: s.turnNo });
  }
  p.cards.push(...cards);
  return cards.map((k) => k.id);
}

function discard(s: GameState, p: Player, id: string) {
  const [card] = p.cards.splice(p.cards.findIndex((k) => k.id === id), 1);
  delete card.drawn;
  s.decks[card.deck].push(card);
  return card;
}

function spendKnowhow(s: GameState, p: Player, steps: number) {
  s.usedExperience = true;
  discard(s, p, p.cards.find((k) =>
    k.deck === 'knowhow' && k.steps === steps && k.drawn !== s.turnNo)!.id);
}

function useInvite(c: Content, s: GameState, { card: id, path }: Extract<Move, { type: 'invite' }>) {
  const p = s.players[s.active];
  const card = discard(s, p, id);
  if (!path) { travel(c, s, cornerAt(c, 'holiday')); return; }
  travel(c, s, entranceAt(c, path));
  p.arrival = { path, free: !!card.free, doubleJoy: !!card.doubleJoy };
}

// ---------- money, points and effects ----------

function gain(s: GameState, p: Player, what: Stat, amount: number) {
  const real = what === 'joy' && p.doubleJoy && amount > 0 ? amount * 2 : amount;
  const before = p[what];
  p[what] = Math.max(0, before + real);
  note(s, { event: 'gain', player: s.players.indexOf(p), what, amount: p[what] - before });
}

function payRelease(c: Content, s: GameState, p: Player) {
  const fee = releaseFee(c, p)!;
  p.cash -= fee;
  if (ringSpace(c, p)?.corner !== 'infirmary') return;
  const healer = s.players.find((o) => o !== p && isHealer(c, o));
  if (healer) gain(s, healer, 'cash', fee);
}

function effect(c: Content, s: GameState, e: Effect) {
  const p = s.players[s.active];
  switch (e.op) {
    case 'gain': gain(s, p, e.what, e.amount); break;
    case 'gainPerPip': gain(s, p, e.what, e.amount * rollOne(s)); break;
    case 'lose': gain(s, p, e.what, -Math.floor(p[e.what] * e.fraction)); break;
    case 'losePerPip': if (p.cash) gain(s, p, 'cash', -Math.floor(p.cash * e.fraction * rollOne(s))); break;
    case 'bill': {
      const fraction = e.brackets ? e.brackets.find(([max]) => max === null || p.salary <= max)![1] : e.fraction;
      const amount = Math.floor(p.salary * fraction);
      if (amount > 0) s.queue.unshift({ type: 'pay', amount });
      break;
    }
    case 'draw': {
      const cards = draw(c, s, p, e.deck, e.count);
      if (e.deck === 'invite' && cards.length) s.queue.push({ type: 'invite', cards });
      break;
    }
    case 'again': s.again = true; break;
    case 'missTurn': p.skip += 1; break;
    case 'send': sendTo(c, s, s.active, e.corner); break;
    case 'shop': case 'gamble': case 'splurge': case 'payOr': s.queue.unshift({ ...e, type: e.op } as Pending); break;
  }
}

function bankrupt(c: Content, s: GameState, index: number) {
  const p = s.players[index];
  for (const { id } of [...p.cards]) discard(s, p, id);
  Object.assign(p, fresh(c));
  recordStep(s, index);
  s.offers = s.offers.filter((o) => o.from !== index && o.to !== index);
  note(s, { event: 'bankrupt', player: index });
  if (index === s.active) endTurn(s);
  else if (s.pending?.type === 'bump' && s.pending.targets.includes(index)) settleBump(c, s, s.pending, index);
}

// ---------- deals ----------

function deal(c: Content, s: GameState, a: DealAction) {
  if (a.type === 'offer') {
    if (!Number.isInteger(a.to) || !Number.isInteger(a.from) || a.from === a.to || !s.players[a.from] || !s.players[a.to]) throw new Error('Bad offer');
    if (a.from !== s.active && a.to !== s.active) throw new RuleError('One side must be the active player.');
    const side = (x: Partial<Side> = {}): Side => ({ cash: x.cash ?? 0, cards: [...new Set(x.cards ?? [])] });
    const offer: Offer = { id: s.nextOffer++, from: a.from, to: a.to, give: side(a.give), get: side(a.get),
      note: a.note ?? '', spare: !!a.spare };
    checkDeal(s, offer);
    s.offers.push(offer);
    return;
  }
  const offer = s.offers.find((o) => o.id === a.id);
  if (!offer) throw new RuleError('No such offer.');
  const declining = a.type === 'decline';
  if (a.player !== offer.to && !(declining && a.player === offer.from)) throw new Error('Not your offer');
  s.offers = s.offers.filter((o) => o !== offer);
  if (declining) return;
  checkDeal(s, offer);
  const from = s.players[offer.from];
  const to = s.players[offer.to];
  hand(from, to, offer.give);
  hand(to, from, offer.get);
  note(s, { event: 'deal', from: offer.from, to: offer.to, give: offer.give, get: offer.get, terms: offer.note });
  if (offer.spare) settleBump(c, s, s.pending as Choice<'bump'>, offTurn(s, offer.from, offer.to));
}

function checkDeal(s: GameState, o: Offer) {
  for (const [who, side] of [[o.from, o.give], [o.to, o.get]] as const) {
    const p = s.players[who];
    if (!Number.isInteger(side.cash) || side.cash < 0 || p.cash < side.cash) throw new RuleError('Not enough cash.');
    if (!side.cards.every((id) => p.cards.some((k) => k.id === id))) throw new RuleError('Card not held.');
  }
  if (o.spare && !(s.pending?.type === 'bump' && s.pending.targets.includes(offTurn(s, o.from, o.to)))) {
    throw new RuleError('No bump to settle.');
  }
}

function hand(from: Player, to: Player, { cash, cards }: Side) {
  from.cash -= cash;
  to.cash += cash;
  for (const id of cards) to.cards.push(...from.cards.splice(from.cards.findIndex((k) => k.id === id), 1));
}

// ---------- winning, logging, views ----------

const hasWon = ({ goal, cash, renown, joy }: Player) =>
  goal && cash >= goal.coin * 1000 && renown >= goal.renown && joy >= goal.joy;

/** Checked after every action (rival goals are null in a player's view). The player whose turn it is wins ties. */
function checkWin(s: GameState, active: number) {
  for (let i = 0; i < s.players.length; i++) {
    const index = (active + i) % s.players.length;
    const p = s.players[index];
    if (hasWon(p)) { s.winner = index; return; }
  }
}

function note(s: GameState, event: LogEvent) {
  s.log.push({ turn: s.turnNo, player: s.active, ...event });
  if (s.log.length > 60) s.log.shift();
}

/** What one player may see: no rival goals, deck order or random state. */
export function viewFor(state: GameState, player: number): GameView {
  const { rng, decks, ...s } = clone(state);
  if (s.winner === null) s.players.forEach((p, i) => {
    if (i !== player) p.goal = null;
  });
  return s;
}
