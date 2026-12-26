import { GOAL_POINTS } from '../engine.ts';

// The control being dragged always wins. Happiness absorbs the difference
// unless it is being dragged, in which case Fame takes the balance.
export function balanceFormula(values: number[], changed: number) {
  const balance = changed === 2 ? 1 : 2;
  const other = 3 - changed - balance;
  const remaining = GOAL_POINTS - values[changed];
  const result = [...values];
  result[other] = Math.min(remaining, values[other]);
  result[balance] = remaining - result[other];
  return result;
}

/** Any split of the points, each as likely as the others. */
export function randomFormula() {
  const any = () => Math.floor(Math.random() * (GOAL_POINTS + 1));
  for (;;) {
    const [coin, renown] = [any(), any()];
    if (coin + renown <= GOAL_POINTS) return [coin, renown, GOAL_POINTS - coin - renown];
  }
}
