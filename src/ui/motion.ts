export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const rotations = (angles: number[]) => angles.map((angle) => `rotate(${angle}deg)`);

export type Timing = KeyframeAnimationOptions & { duration: number };
export type Animate<T> = (node: Element, frames: PropertyIndexedKeyframes, options: Timing) => T;

/** Grow a pawn's legs, lifting its body to make room. Returns what animate gives for the body. */
export function standUp<T>(animate: Animate<T>, body: Element, legs: Element, options: Timing) {
  animate(legs, { transform: ['scaleY(0)', 'scaleY(1)'] }, options);
  return animate(body, { transform: ['translateY(0)', 'translateY(-44px)'] }, options);
}

const STEP = 760; // milliseconds for a square at a gentle pace
const LONGEST = 5600; // for any run, however long

/**
 * Time each square of a run. The pawn speeds up until halfway and then slows down again,
 * more so on longer runs. Short ones take about as long as they would at a gentle pace.
 */
export function pace(squares: number) {
  const total = LONGEST * Math.tanh(squares * STEP / LONGEST);
  const swing = 1 - .65 * total / (squares * STEP);
  // Both are fractions of the whole run, `t` of its time and the results of its distance and average speed.
  const covered = (t: number) => t - swing * Math.sin(2 * Math.PI * t) / (2 * Math.PI);
  const speed = (t: number) => 1 - swing * Math.cos(2 * Math.PI * t);
  const reach = (distance: number) => {
    let low = 0, high = 1;
    for (let i = 0; i < 30; i++) {
      const middle = (low + high) / 2;
      if (covered(middle) < distance) low = middle; else high = middle;
    }
    return high;
  };
  return Array.from({ length: squares }, (_, i) => {
    const from = reach(i / squares), to = reach((i + 1) / squares);
    // A curve that starts and ends the square at the right speeds.
    const slope = (t: number) => speed(t) * (to - from) * squares / 3;
    return { duration: (to - from) * total, easing: `cubic-bezier(${1 / 3}, ${slope(from)}, ${2 / 3}, ${1 - slope(to)})` };
  });
}

/** Animate until `stop` is called or the signal aborts. Either way, everything is tidied up at once. */
export function animator(signal: AbortSignal, tidy: () => void) {
  const animations: Animation[] = [];
  const animate: Animate<Animation> = (node, frames, options) => {
    const animation = node.animate(frames, options);
    animations.push(animation);
    return animation;
  };
  const stop = () => {
    signal.removeEventListener('abort', stop);
    for (const animation of animations) animation.cancel();
    tidy();
  };
  signal.addEventListener('abort', stop);
  return { animate, stop };
}
