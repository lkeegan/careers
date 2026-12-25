import { GOAL_POINTS } from '../engine.js';

// The control being dragged always wins. Happiness absorbs the difference
// unless it is being dragged, in which case Fame takes the balance.
export function balanceFormula(values, changed) {
  const balance = changed === 2 ? 1 : 2;
  const other = 3 - changed - balance;
  const remaining = GOAL_POINTS - values[changed];
  const result = [...values];
  result[other] = Math.min(remaining, values[other]);
  result[balance] = remaining - result[other];
  return result;
}
