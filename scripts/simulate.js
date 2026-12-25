// Plays many games with simple bots to check length and balance.
// Usage: npm run simulate -- [games] [workers]
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import content from '../src/content/careers.js';
import { apply, createGame, legalActions } from '../src/engine.js';

const GOALS = {
  balanced: { coin: 20, renown: 20, joy: 20 },
  coin: { coin: 40, renown: 10, joy: 10 },
  renown: { coin: 10, renown: 40, joy: 10 },
  joy: { coin: 10, renown: 10, joy: 40 },
};
const names = Object.keys(GOALS);

let r = 1;
const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;

/** Progress towards a player's own goal, plus a little for salary and cards. */
function value(p) {
  const part = (have, want) => Math.min(have, want) + 0.05 * Math.max(0, have - want);
  return part(p.cash / 1000, p.goal.coin) + part(p.renown, p.goal.renown) + part(p.joy, p.goal.joy) +
    p.salary / 1000 + 0.3 * p.cards.length + (p.pos.path ? 1.5 : 0) + (p.degree ? 2 : 0);
}

/** Tries each option with other dice than the real ones, so bots can't peek. */
function choose(s) {
  let best = null;
  let bestScore = -Infinity;
  const base = { ...s, log: [] };
  for (const action of legalActions(content, s)) {
    let score = 0;
    for (let i = 0; i < 4; i++) {
      const guess = { ...base, rng: Math.floor(rnd() * 2 ** 31) };
      score += value(apply(content, guess, action).players[s.active]);
    }
    if (score > bestScore) { bestScore = score; best = action; }
  }
  return best;
}

function play(g) {
  r = g * 7919 + 1; // each game is repeatable, whichever worker runs it
  const order = names.map((_, i) => names[(i + g) % names.length]);
  const visits = {};
  let s = createGame(content, { players: order.map((name) => ({ name, goal: GOALS[name] })), seed: g + 1 });
  while (s.winner === null && s.turnNo < 1200) {
    const action = choose(s);
    if (action.type === 'enter') {
      const path = content.ring[s.players[s.active].pos.ring].entrance;
      visits[path] = (visits[path] ?? 0) + 1;
    }
    s = apply(content, s, action);
  }
  return { winner: s.winner === null ? null : order[s.winner], turns: s.turnNo / names.length, visits };
}

async function main() {
  const games = Number(process.argv[2] ?? 200);
  const workers = Number(process.argv[3] ?? Math.max(1, Math.min(6, availableParallelism() - 2)));
  const batches = await Promise.all(Array.from({ length: workers }, (_, first) =>
    new Promise((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { first, step: workers, games } });
      w.once('message', resolve);
      w.once('error', reject);
    })));
  const results = batches.flat();
  const done = results.filter((x) => x.winner);
  const turns = done.map((x) => x.turns).sort((a, b) => a - b);
  const pct = (q) => Math.round(turns[Math.floor(q * (turns.length - 1))]);
  console.log(`${results.length} games, ${results.length - done.length} unfinished`);
  console.log(`Turns per player: median ${pct(0.5)}, middle 80% ${pct(0.1)}-${pct(0.9)}`);
  console.log('Wins by goal:', Object.fromEntries(names.map((n) => [n, done.filter((x) => x.winner === n).length])));
  console.log('Path entries per game:', Object.fromEntries(Object.keys(content.paths).map((k) =>
    [k, +(results.reduce((n, x) => n + (x.visits[k] ?? 0), 0) / results.length).toFixed(1)])));
}

if (isMainThread) {
  await main();
} else {
  const { first, step, games } = workerData;
  const out = [];
  for (let g = first; g < games; g += step) out.push(play(g));
  parentPort.postMessage(out);
}
