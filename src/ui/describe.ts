// Plain-language text for spaces, cards, actions and log entries.

import { entryRoute } from '../engine.ts';
import type {
  CardFace, Choice, Content, Corner, Degree, Effect, GameView, LogEntry, Move, PathId, Player, RingSpace, Stat,
} from '../types.ts';

export const money = (n: number) => `£${n.toLocaleString('en-GB')}`;
const NAMES: Record<Stat, string> = { cash: 'cash', salary: 'salary', renown: 'fame ★', joy: 'happiness ♥' };
const CORNERS: Record<Corner, string> = { payday: 'Payday', infirmary: 'Hospital', lost: 'Park Bench', holiday: 'Bermuda Vacation' };
const FRACTIONS: Record<number, string> = { 0.5: 'half', 0.25: 'a quarter' };
const fraction = (f: number) => (FRACTIONS[f] ?? `${Math.round(f * 100)}%`);
const amountOf = (what: Stat, n: number) => (what === 'cash' || what === 'salary' ? money(n) : n);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const DEGREES: Record<Degree, string> = {
  law: 'Law', medicine: 'Medicine', science: 'Science', engineering: 'Engineering', pass: 'Pass',
};

function describeEffect(e: Effect): string {
  switch (e.op) {
    case 'gain': return e.what === 'salary' ? `Salary up ${money(e.amount)}` : `Gain ${amountOf(e.what, e.amount)} ${NAMES[e.what]}`;
    case 'gainPerPip': return `Roll a die: gain ${amountOf(e.what, e.amount)} ${NAMES[e.what]} per pip`;
    case 'lose': return `Lose ${fraction(e.fraction)} of your ${NAMES[e.what]}`;
    case 'losePerPip': return `Roll a die: lose ${fraction(e.fraction)} of your cash per pip`;
    case 'bill': return e.brackets
      ? `Pay a share of your salary: ${e.brackets.map(([max, f]) => `${fraction(f)}${max ? ` up to ${money(max)}` : ' above that'}`).join(', ')}`
      : `Pay ${fraction(e.fraction)} of your salary`;
    case 'draw': return `Draw ${plural(e.count, e.deck === 'invite' ? 'Opportunity card' : 'Experience card')}`;
    case 'again': return 'Go again';
    case 'missTurn': return 'Miss a turn';
    case 'send': return `Go to ${CORNERS[e.corner]}`;
    case 'shop': return `You may buy ${NAMES[e.gives]}: ${e.tiers.map((t) => `${t.amount} for ${money(t.cost)}`).join(', ')}`;
    case 'gamble': return e.sharedRoll
      ? `Buy up to ${e.limit} paintings at ${money(e.cost)} each. Roll once and score that many ★ per painting`
      : `Buy blocks at ${money(e.cost)} each. Roll separately for each block and collect ${money(e.perPip)} per pip`;
    case 'splurge': return `Spend up to ${e.share === 1 ? "a year's salary" : `${fraction(e.share)} of your salary`}: gain ${amountOf(e.gives, e.amount)} ${NAMES[e.gives]} per ${money(e.per)}. Spend nothing and lose ${e.declined} ${NAMES[e.gives]}`;
    case 'payOr': return `Pay ${money(e.amount)} or go to ${CORNERS[e.corner]}`;
  }
}

export function describeSpace(c: Content, space: RingSpace) {
  if (space.corner) {
    return { payday: 'Collect your salary as you pass, or double if you stop here.',
      infirmary: 'Roll 5 or less to leave, or pay half your salary and leave on any roll.',
      lost: 'Roll 7, 11 or a double to leave, or pay half your cash and leave on any roll.',
      holiday: 'Gain 4 happiness ♥. On a roll of 7 or less you may stay for 2 more.' }[space.corner];
  }
  if (space.entrance) {
    const path = c.paths[space.entrance];
    if (space.entrance === c.academy.path) return 'Pay £500 tuition. Graduate for a degree and a £2,000 salary increase. Graduates roll again here.';
    const degree = path.degrees === 'any' ? 'any degree' : path.degrees && `a ${path.degrees.map((d) => DEGREES[d]).join(' or ')} degree`;
    const ways = [money(path.fee), degree, 'having finished it before'].filter(Boolean);
    return `Way in to ${path.name}. You need ${ways.join(', or ')}.`;
  }
  return space.effects.map(describeEffect).join('. ') + '.';
}

export function describeCard(c: Content, card: CardFace) {
  if (card.deck === 'knowhow') return `Experience · Move ${card.steps}`;
  if (card.kind === 'holiday') return 'Opportunity · Bermuda Vacation';
  if (card.kind === 'any') return 'Golden Opportunity · Any career';
  return `Opportunity · ${c.paths[card.path].name}${card.free ? ', free entry' : ''}${card.doubleJoy ? ' · Portsmouth Pride, double happiness' : ''}`;
}

/** The action is one of the legal ones, so its type says which choice it answers. */
export function describeAction(c: Content, s: GameView, a: Move): string {
  const p = s.players[s.active];
  const q = s.pending;
  const name = (i: number) => s.players[i].name;
  switch (a.type) {
    case 'roll': return p.pos.path ? 'Roll one die' : 'Roll two dice';
    case 'payAndRoll': return 'Pay to leave, then roll';
    case 'enter': {
      const path = c.paths[c.ring[p.pos.ring!].entrance!].name;
      return a.steps ? `Enter ${path}, using Move ${a.steps}` : `Enter ${path}`;
    }
    case 'knowhow': return `Use Move ${a.steps}`;
    case 'invite': {
      const card = p.cards.find((k) => k.id === a.card)!;
      return card.kind === 'any' ? `Golden Opportunity · ${c.paths[a.path!].name}` : `Use card: ${describeCard(c, card)}`;
    }
    case 'holiday': return 'Retire to Bermuda';
    case 'bump': return `Send ${name(a.target)} to Park Bench`;
    case 'spare': return `Let ${name(a.target)} stay`;
    case 'degree': return `Degree in ${DEGREES[a.degree]}${a.degree === c.academy.healer ? ' (Hospital fees come to you)' : ''}`;
    case 'stay': return 'Stay and gain 2 happiness ♥';
    case 'leave': return `Move on ${(q as Choice<'stay'>).total}`;
    case 'pay': return `Pay ${money((q as Choice<'pay' | 'payOr'>).amount)}`;
    case 'bankrupt': return 'Go bankrupt and start again';
    case 'buy': {
      const { gives, tiers } = q as Choice<'shop'>;
      const { amount, cost } = tiers[a.tier];
      return `Buy ${amountOf(gives, amount)} ${NAMES[gives]} for ${money(cost)}`;
    }
    case 'gamble': return `Play ${plural(a.count, 'time')} for ${money((q as Choice<'gamble'>).cost * a.count)}`;
    case 'spend': {
      const { per, gives, amount } = q as Choice<'splurge'>;
      return `Spend ${money(per * a.count)} for ${amountOf(gives, amount * a.count)} ${NAMES[gives]}`;
    }
    case 'refuse': return `Go to ${CORNERS[(q as Choice<'payOr'>).corner]}`;
    case 'pass': return q?.type === 'invite' ? 'Keep for later'
      : q?.type === 'splurge' ? `Spend nothing, lose ${q.declined} ${NAMES[q.gives]}` : 'No thanks';
  }
}

export function describeLog(c: Content, s: GameView, l: LogEntry) {
  const who = s.players[l.player]?.name;
  switch (l.event) {
    case 'land': return `${who} landed on ${l.name}`;
    case 'roll': return `${who} rolled ${l.dice.join(' + ')}`;
    case 'gain': {
      if (!l.amount) return null;
      const n = amountOf(l.what, Math.abs(l.amount));
      return `${who} ${l.amount > 0 ? 'gained' : 'lost'} ${n} ${NAMES[l.what]}`;
    }
    case 'pay': return `${who} paid ${money(l.amount)}`;
    case 'sent': return `${who} went to ${CORNERS[l.corner]}`;
    case 'complete': return `${who} finished ${c.paths[l.path].name}`;
    case 'degree': return `${who} took a degree in ${DEGREES[l.degree]}`;
    case 'bankrupt': return `${who} went bankrupt and started again`;
    case 'deal': return `${s.players[l.from].name} and ${s.players[l.to].name} made a deal${l.terms ? `: “${l.terms}”` : ''}`;
  }
}

// Entry and movement are one server action. Start from the confirmed balance
// so the landing only reports subsequent gains and losses, even after a redirect.
export function landingResults(c: Content, previous: Player, player: Player, pos = player.pos) {
  if (pos.path && !previous.pos.path && c.ring[previous.pos.ring].entrance === pos.path) {
    const { fee } = entryRoute(c, previous, pos.path)!;
    previous = { ...previous, cash: previous.cash - fee };
  }
  const results: string[] = [];
  for (const key of ['cash', 'salary', 'renown', 'joy'] as const) {
    const delta = player[key] - previous[key];
    if (!delta) continue;
    results.push(`${delta > 0 ? '+' : '−'}${amountOf(key, Math.abs(delta))} ${NAMES[key]}`);
  }
  for (const card of player.cards) {
    if (!previous.cards.some((old) => old.id === card.id)) results.push(describeCard(c, card));
  }
  if (player.degree && player.degree !== previous.degree) results.push(`${DEGREES[player.degree]} degree`);
  for (const [id, count] of Object.entries(player.experience) as [PathId, number][]) {
    if (count > (previous.experience[id] ?? 0)) results.push(`Completed ${c.paths[id].name} ×${count}`);
  }
  if (player.skip > previous.skip) results.push('Miss your next turn');
  return results;
}
