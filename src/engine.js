// Rules engine. Pure: apply(content, state, action) returns a new state.
// All randomness comes from state.rng, so a seed and action list replay exactly.
// Board, paths and cards live in `content` (see src/content/).

const GOAL_POINTS = 60;
const START_CASH = 1000;
const START_SALARY = 1000;

// State is plain JSON, and this is faster than structuredClone.
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- randomness ----------

function random(s) {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const die = (s) => 1 + Math.floor(random(s) * 6);
function shuffle(s, cards) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random(s) * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

// ---------- setup ----------

export function isGoal(goal, points = GOAL_POINTS) {
  const parts = [goal?.coin, goal?.renown, goal?.joy];
  return parts.every((n) => Number.isInteger(n) && n >= 0) && parts.reduce((a, b) => a + b) === points;
}

export function createGame(content, { players, seed = 1, partnership = false }) {
  if (players.length < 2 || players.length > 6) throw new Error('2 to 6 players');
  if (partnership && ![4, 6].includes(players.length)) throw new Error('Choose two or three pairs');
  const points = partnership ? 120 : GOAL_POINTS;
  if (!players.every((p, i) => (partnership && i % 2) || isGoal(p.goal, points))) {
    throw new Error(`Goal must be whole numbers adding up to ${points}`);
  }
  const s = {
    partnership, rng: seed | 0, turnNo: 1, active: 0, queue: [], pending: null, again: false,
    offers: [], nextOffer: 1, winner: null, log: [], decks: {}, players: [],
  };
  for (const deck of ['invite', 'knowhow']) {
    const cards = content.decks[deck].flatMap(({ count, ...card }) =>
      Array.from({ length: count }, () => ({ ...card, deck })));
    cards.forEach((card, i) => { card.id = `${deck}-${i}`; });
    s.decks[deck] = shuffle(s, cards);
  }
  s.players = players.map(({ name }, i) => ({
    name, goal: { ...players[partnership ? i - i % 2 : i].goal }, ...fresh(content),
    cash: partnership ? START_CASH * 2 : START_CASH,
  }));

  let contenders = s.players.map((_, i) => i);
  while (contenders.length > 1) {
    const rolls = contenders.map(() => die(s) + die(s));
    contenders = contenders.filter((_, i) => rolls[i] === Math.max(...rolls));
  }
  s.active = contenders[0];
  return s;
}

const fresh = (c) => ({
  cash: START_CASH, salary: START_SALARY, renown: 0, joy: 0, cards: [], experience: {},
  degree: null, pos: { ring: cornerAt(c, 'payday') }, arrival: null, doubleJoy: false, skip: 0,
});

// Adjacent seats form pairs. Bind their common purse and hand while processing
// an action, then return ordinary JSON snapshots for storage and the browser.
function shareAssets(players) {
  for (let i = 0; i < players.length; i += 2) {
    const first = players[i];
    for (const key of ['cash', 'cards']) {
      Object.defineProperty(players[i + 1], key, {
        enumerable: true, configurable: true,
        get: () => first[key], set: (value) => { first[key] = value; },
      });
    }
  }
}

// ---------- lookups ----------

const cornerAt = (c, corner) => c.ring.findIndex((x) => x.corner === corner);
const entranceAt = (c, path) => c.ring.findIndex((x) => x.entrance === path);
const inPath = (p) => p.pos.path !== undefined;
const samePos = (a, b) => a.ring === b.ring && a.path === b.path && a.step === b.step;
const ringSpace = (c, p) => (inPath(p) ? null : c.ring[p.pos.ring]);
const isHealer = (c, p) => p.degree !== null && p.degree === c.academy.healer;
const isRetired = (p) => Object.values(p.experience).some((n) => n >= 3);

/** How a player may enter a path right now, or null if they can't. */
function entryRoute(c, p, path, card = p.arrival) {
  const def = c.paths[path];
  if (path === c.academy.path && p.degree) return null;
  if (card?.free) return { fee: 0 };
  if (p.degree && (def.degrees === 'any' || def.degrees?.includes(p.degree))) return { fee: 0 };
  if (p.experience[path]) return { fee: 0 };
  return p.cash >= def.fee ? { fee: def.fee } : null;
}

// The bank uses whole pounds and rounds fractional losses in the player’s favour.
/** Fee to leave a penalty corner on any roll, or null if it can't be paid. */
function releaseFee(c, p) {
  const corner = ringSpace(c, p)?.corner;
  if (corner === 'infirmary') {
    const fee = isHealer(c, p) ? 0 : Math.floor(p.salary / 2);
    return p.cash >= fee ? fee : null;
  }
  const half = Math.floor(p.cash / 2);
  return half > 0 ? half : null;
}

/** Clockwise distance to a ring space. Path positions count from the entrance. */
function distanceTo(c, p, target) {
  const from = inPath(p) ? entranceAt(c, p.pos.path) : p.pos.ring;
  const d = (target - from + c.ring.length) % c.ring.length;
  return d === 0 && inPath(p) ? c.ring.length : d;
}

function inviteActions(c, p, cards) {
  const actions = [];
  for (const card of cards) {
    if (card.kind === 'holiday') {
      if (distanceTo(c, p, cornerAt(c, 'holiday'))) actions.push({ type: 'invite', card: card.id });
      continue;
    }
    const paths = card.kind === 'any' ? Object.keys(c.paths) : [card.path];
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
export function legalActions(c, s) {
  if (s.winner !== null) return [];
  const p = s.players[s.active];
  if (s.pending) return pendingActions(c, s, p);

  const corner = ringSpace(c, p)?.corner;
  if (corner === 'infirmary' || corner === 'lost') {
    const actions = [{ type: 'roll' }];
    if (releaseFee(c, p) !== null) {
      actions.push({ type: 'payAndRoll' });
      if (isRetired(p)) actions.push({ type: 'holiday' });
    }
    return actions;
  }

  const steps = s.usedExperience ? [] : [...new Set(p.cards
    .filter((k) => k.deck === 'knowhow' && k.drawn !== s.turnNo).map((k) => k.steps))].sort();
  const entrance = ringSpace(c, p)?.entrance;
  const enter = entrance && entryRoute(c, p, entrance)
    ? [{ type: 'enter' }, ...steps.map((n) => ({ type: 'enter', steps: n }))] : [];
  if (p.arrival) return enter.length ? enter : [{ type: 'bankrupt' }]; // came by invitation: must go in

  const actions = [...enter, { type: 'roll' }, ...steps.map((n) => ({ type: 'knowhow', steps: n }))];
  actions.push(...inviteActions(c, p, p.cards.filter((k) => k.deck === 'invite')));
  if (isRetired(p) && corner !== 'holiday') actions.push({ type: 'holiday' });
  return actions;
}

function pendingActions(c, s, p) {
  const q = s.pending;
  switch (q.type) {
    case 'bump':
      return [{ type: 'bump', target: q.targets[0] }, { type: 'spare', target: q.targets[0] }];
    case 'invite':
      return [...inviteActions(c, p, p.cards.filter((k) => q.cards.includes(k.id))), { type: 'pass' }];
    case 'degree':
      return q.options.map((degree) => ({ type: 'degree', degree }));
    case 'stay':
      return [{ type: 'stay' }, { type: 'leave' }];
    case 'pay':
      return [...(p.cash >= q.amount ? [{ type: 'pay' }] : []), { type: 'bankrupt' }];
    case 'shop':
      return [...q.tiers.flatMap((t, tier) => (p.cash >= t.cost ? [{ type: 'buy', tier }] : [])),
        { type: 'pass' }];
    case 'gamble': {
      const max = Math.min(q.limit ?? Infinity, Math.floor(p.cash / q.cost));
      return [...Array.from({ length: max }, (_, i) => ({ type: 'gamble', count: i + 1 })),
        { type: 'pass' }];
    }
    case 'splurge': { // spend as much as you like, up to a share of salary
      const max = Math.floor(Math.min(p.cash, p.salary * q.share) / q.per);
      return [...Array.from({ length: max }, (_, i) => ({ type: 'spend', count: i + 1 })),
        { type: 'pass' }];
    }
    case 'payOr':
      return [...(p.cash >= q.amount ? [{ type: 'pay' }] : []), { type: 'refuse' }];
    default: throw new Error(`Unknown choice ${q.type}`);
  }
}

// ---------- applying actions ----------

const key = (o) => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

export function apply(c, state, action) {
  if (state.winner !== null) throw new Error('The game is over');
  const s = clone(state);
  if (s.partnership) shareAssets(s.players);
  if (['offer', 'accept', 'decline'].includes(action.type)) {
    deal(c, s, action);
  } else if (action.type === 'bankrupt' && action.player !== undefined) {
    if (!s.players[action.player]) throw new Error('No such player');
    bankrupt(c, s, action.player);
  } else {
    if (!legalActions(c, s).some((a) => key(a) === key(action))) {
      throw new Error(`Illegal action ${JSON.stringify(action)}`);
    }
    if (s.pending) resolvePending(c, s, action);
    else takeTurn(c, s, action);
  }
  checkWin(s, state.active);
  return s.partnership ? clone(s) : s;
}

function takeTurn(c, s, action) {
  const p = s.players[s.active];
  const corner = ringSpace(c, p)?.corner;
  switch (action.type) {
    case 'bankrupt': bankrupt(c, s, s.active); return;
    case 'roll': case 'payAndRoll': {
      if (action.type === 'payAndRoll') payRelease(c, s, p);
      if (inPath(p)) { move(c, s, rollDice(s, 1)[0]); break; }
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
      const path = ringSpace(c, p).entrance;
      p.cash -= entryRoute(c, p, path).fee;
      p.doubleJoy = !!p.arrival?.doubleJoy;
      p.arrival = null;
      p.pos = { path, step: -1 };
      if (action.steps) spendKnowhow(s, p, action.steps);
      move(c, s, action.steps ?? rollDice(s, 1)[0]);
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

function resolvePending(c, s, action) {
  const p = s.players[s.active];
  const q = s.pending;
  s.pending = null;
  switch (action.type) {
    case 'bump': case 'spare':
      if (action.type === 'bump') sendTo(c, s, action.target, 'lost');
      dropBumpTarget(s, q, action.target);
      break;
    case 'invite': useInvite(c, s, action); break;
    case 'degree': p.degree = action.degree; note(s, 'degree', { degree: action.degree }); break;
    case 'stay': gain(s, p, 'joy', 2); break;
    case 'leave': move(c, s, q.total); break;
    case 'pay': p.cash -= q.amount; note(s, 'pay', { amount: q.amount }); break;
    case 'buy': {
      const tier = q.tiers[action.tier];
      p.cash -= tier.cost;
      gain(s, p, q.gives, tier.amount);
      break;
    }
    case 'gamble':
      p.cash -= q.cost * action.count;
      if (q.sharedRoll) gain(s, p, q.gives, action.count * q.perPip * rollDice(s, 1)[0]);
      else for (let i = 0; i < action.count; i++) gain(s, p, q.gives, q.perPip * rollDice(s, 1)[0]);
      break;
    case 'bankrupt': bankrupt(c, s, s.active); return;
    case 'spend':
      p.cash -= q.per * action.count;
      gain(s, p, q.gives, q.amount * action.count);
      break;
    case 'refuse': sendTo(c, s, s.active, q.corner); break;
    case 'pass': if (q.declined) gain(s, p, q.gives, -q.declined); break;
  }
  run(c, s);
}

function dropBumpTarget(s, q, target) {
  const targets = q.targets.filter((t) => t !== target);
  if (targets.length) s.queue.unshift({ type: 'bump', targets });
}

/** Work through queued steps until one needs a decision, then finish the turn. */
function run(c, s) {
  while (s.queue.length) {
    const q = s.queue.shift();
    if (q.type === 'effect') { effect(c, s, q.effect); continue; }
    if (q.type === 'invite' &&
        !inviteActions(c, s.players[s.active],
          s.players[s.active].cards.filter((k) => q.cards.includes(k.id))).length) continue;
    s.pending = q;
    return;
  }
  if (s.again) { s.again = false; return; }
  endTurn(s);
}

function endTurn(s) {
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

function rollDice(s, n) {
  const dice = Array.from({ length: n }, () => die(s));
  note(s, 'roll', { dice });
  return dice;
}

function move(c, s, steps) {
  const p = s.players[s.active];
  p.arrival = null;
  if (inPath(p)) {
    const { path } = p.pos;
    const def = c.paths[path];
    const step = p.pos.step + steps;
    if (step < def.spaces.length) {
      p.pos = { path, step };
    } else {
      p.pos = { ring: def.exit };
      p.doubleJoy = false;
      complete(c, s, p, path);
      advance(c, s, p, step - def.spaces.length);
    }
  } else {
    advance(c, s, p, steps);
  }
  land(c, s);
}

function advance(c, s, p, steps) {
  const payday = cornerAt(c, 'payday');
  for (let i = 1; i <= steps; i++) {
    p.pos.ring = (p.pos.ring + 1) % c.ring.length;
    if (p.pos.ring === payday) gain(s, p, 'cash', p.salary * (i === steps ? 2 : 1));
  }
}

/** Move clockwise to a ring space, leaving any path unfinished. */
function travel(c, s, target) {
  const p = s.players[s.active];
  const steps = distanceTo(c, p, target);
  if (inPath(p)) p.pos = { ring: entranceAt(c, p.pos.path) };
  p.arrival = null;
  p.doubleJoy = false;
  advance(c, s, p, steps);
  land(c, s);
}

function land(c, s) {
  const p = s.players[s.active];
  const space = ringSpace(c, p);
  const landed = space ?? c.paths[p.pos.path].spaces[p.pos.step];
  note(s, 'land', { name: landed.name });
  const targets = s.players.flatMap((o, i) => (i !== s.active && samePos(o.pos, p.pos) ? [i] : []));
  if (targets.length) s.queue.unshift({ type: 'bump', targets });
  let effects = landed.effects ?? [];
  if (space?.corner === 'holiday') effects = [{ op: 'gain', what: 'joy', amount: 4 }];
  if (space?.entrance === c.academy.path && p.degree) effects = [{ op: 'again' }];
  s.queue.push(...effects.map((e) => ({ type: 'effect', effect: e })));
}

function sendTo(c, s, index, corner) {
  const p = s.players[index];
  p.pos = { ring: cornerAt(c, corner) };
  p.arrival = null;
  p.doubleJoy = false;
  note(s, 'sent', { player: index, corner });
}

function complete(c, s, p, path) {
  note(s, 'complete', { path });
  if (path === c.academy.path) {
    p.salary += c.academy.raise;
    const taken = s.players.map((o) => o.degree);
    const options = c.academy.degrees.filter((d) => !taken.includes(d));
    if (options.length) s.queue.push({ type: 'degree', options });
    else p.degree = c.academy.general;
    return;
  }
  p.experience[path] = (p.experience[path] ?? 0) + 1;
  draw(c, s, p, 'knowhow', Math.min(3, p.experience[path]));
}

// ---------- cards ----------

function draw(c, s, p, deck, count) {
  const pile = s.decks[deck];
  const cards = [];
  for (let looks = pile.length; looks > 0 && cards.length < count; looks--) {
    const card = pile.shift();
    // Once everyone has a degree, academy invitations go back under the deck.
    if (card.path === c.academy.path && s.players.every((o) => o.degree)) pile.push(card);
    else cards.push({ ...card, drawn: s.turnNo });
  }
  p.cards.push(...cards);
  return cards.map((k) => k.id);
}

function discard(s, p, id) {
  const [card] = p.cards.splice(p.cards.findIndex((k) => k.id === id), 1);
  delete card.drawn;
  s.decks[card.deck].push(card);
  return card;
}

function spendKnowhow(s, p, steps) {
  s.usedExperience = true;
  discard(s, p, p.cards.find((k) =>
    k.deck === 'knowhow' && k.steps === steps && k.drawn !== s.turnNo).id);
}

function useInvite(c, s, { card: id, path }) {
  const p = s.players[s.active];
  const card = discard(s, p, id);
  if (card.kind === 'holiday') { travel(c, s, cornerAt(c, 'holiday')); return; }
  travel(c, s, entranceAt(c, path));
  p.arrival = { path, free: !!card.free, doubleJoy: !!card.doubleJoy };
}

// ---------- money, points and effects ----------

function gain(s, p, what, amount) {
  const real = what === 'joy' && p.doubleJoy && amount > 0 ? amount * 2 : amount;
  const before = p[what];
  p[what] = Math.max(0, before + real);
  note(s, 'gain', { player: s.players.indexOf(p), what, amount: p[what] - before });
}

function payRelease(c, s, p) {
  const fee = releaseFee(c, p);
  p.cash -= fee;
  if (ringSpace(c, p).corner !== 'infirmary') return;
  const healer = s.players.find((o) => o !== p && isHealer(c, o));
  if (healer) gain(s, healer, 'cash', fee);
}

function effect(c, s, e) {
  const p = s.players[s.active];
  switch (e.op) {
    case 'gain': gain(s, p, e.what, e.amount); break;
    case 'gainPerPip': gain(s, p, e.what, e.amount * rollDice(s, 1)[0]); break;
    case 'lose': { // lose a fraction; nothing happens if there is nothing to lose
      const raw = p[e.what] * e.fraction;
      gain(s, p, e.what, -Math.floor(raw));
      break;
    }
    case 'losePerPip': if (p.cash) gain(s, p, 'cash', -Math.floor(p.cash * e.fraction * rollDice(s, 1)[0])); break;
    case 'bill': { // share of salary; brackets are [salary up to, fraction]
      const fraction = e.brackets ? e.brackets.find(([max]) => max === null || p.salary <= max)[1] : e.fraction;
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
    case 'shop': case 'gamble': case 'splurge': case 'payOr': s.queue.unshift({ ...e, type: e.op }); break;
    default: throw new Error(`Unknown effect ${e.op}`);
  }
}

function bankrupt(c, s, index) {
  const p = s.players[index];
  for (const { id } of [...p.cards]) discard(s, p, id);
  Object.assign(p, fresh(c));
  s.offers = s.offers.filter((o) => o.from !== index && o.to !== index);
  note(s, 'bankrupt', { player: index });
  if (index === s.active) endTurn(s);
  else if (s.pending?.type === 'bump' && s.pending.targets.includes(index)) {
    const q = s.pending;
    s.pending = null;
    dropBumpTarget(s, q, index);
    run(c, s);
  }
}

// ---------- deals ----------

// Offer: { type:'offer', from, to, give:{cash,cards}, get:{cash,cards}, note, spare }
// `spare: true` means that accepting also settles a pending bump between the two.
function deal(c, s, a) {
  if (a.type === 'offer') {
    if (!Number.isInteger(a.to) || !Number.isInteger(a.from) || a.from === a.to || !s.players[a.from] || !s.players[a.to]) throw new Error('Bad offer');
    if (a.from !== s.active && a.to !== s.active) throw new Error('One side must be the active player');
    const side = (x = {}) => ({ cash: x.cash ?? 0, cards: [...new Set(x.cards ?? [])] });
    const offer = { id: s.nextOffer++, from: a.from, to: a.to, give: side(a.give), get: side(a.get),
      note: a.note ?? '', spare: !!a.spare };
    checkDeal(s, offer);
    s.offers.push(offer);
    return;
  }
  const offer = s.offers.find((o) => o.id === a.id);
  if (!offer) throw new Error('No such offer');
  if (a.type === 'decline') {
    if (a.player !== offer.to && a.player !== offer.from) throw new Error('Not your offer');
    s.offers = s.offers.filter((o) => o !== offer);
    return;
  }
  if (a.player !== offer.to) throw new Error('Not your offer');
  checkDeal(s, offer);
  const from = s.players[offer.from];
  const to = s.players[offer.to];
  hand(from, to, offer.give);
  hand(to, from, offer.get);
  s.offers = s.offers.filter((o) => o !== offer);
  note(s, 'deal', { from: offer.from, to: offer.to, give: offer.give, get: offer.get, terms: offer.note });
  if (offer.spare) {
    const q = s.pending;
    s.pending = null;
    dropBumpTarget(s, q, offer.from === s.active ? offer.to : offer.from);
    run(c, s);
  }
}

function checkDeal(s, o) {
  for (const [who, side] of [[o.from, o.give], [o.to, o.get]]) {
    const p = s.players[who];
    if (!Number.isInteger(side.cash) || side.cash < 0 || p.cash < side.cash) throw new Error('Not enough cash');
    if (!side.cards.every((id) => p.cards.some((k) => k.id === id))) throw new Error('Card not held');
  }
  if (o.spare) {
    const other = o.from === s.active ? o.to : o.from;
    if (s.pending?.type !== 'bump' || !s.pending.targets.includes(other)) throw new Error('No bump to settle');
  }
}

function hand(from, to, { cash, cards }) {
  from.cash -= cash;
  to.cash += cash;
  for (const id of cards) to.cards.push(...from.cards.splice(from.cards.findIndex((k) => k.id === id), 1));
}

// ---------- winning, logging, views ----------

const hasWon = ({ goal, cash, renown, joy }) =>
  goal && cash >= goal.coin * 1000 && renown >= goal.renown && joy >= goal.joy;

/** Checked after every action (rival goals are null in a player's view). The player whose turn it is wins ties. */
function checkWin(s, active) {
  for (let i = 0; i < s.players.length; i++) {
    const index = (active + i) % s.players.length;
    const p = s.players[index];
    const partner = s.partnership && s.players[index ^ 1];
    if (hasWon(partner ? { ...p, joy: p.joy + partner.joy, renown: p.renown + partner.renown } : p)) { s.winner = index; return; }
  }
}

function note(s, event, data) {
  s.log.push({ turn: s.turnNo, player: s.active, event, ...data });
  if (s.log.length > 60) s.log.shift();
}

/** What one player may see: no rival goals, deck order or random state. */
export function viewFor(state, player) {
  const { rng, decks, ...s } = clone(state);
  s.deckSizes = { invite: decks.invite.length, knowhow: decks.knowhow.length };
  if (s.winner === null) s.players.forEach((p, i) => {
    if (i !== player && !(s.partnership && (i ^ 1) === player)) p.goal = null;
  });
  return s;
}
