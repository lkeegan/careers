export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const rotations = (angles: number[]) => angles.map((angle) => `rotate(${angle}deg)`);

export type Timing = KeyframeAnimationOptions & { duration: number };
export type Animate<T> = (node: Element, frames: PropertyIndexedKeyframes, options: Timing) => T;

/** Grow a pawn's legs, lifting its body to make room. Returns what animate gives for the body. */
export function standUp<T>(animate: Animate<T>, body: Element, legs: Element, options: Timing) {
  animate(legs, { transform: ['scaleY(0)', 'scaleY(1)'] }, options);
  return animate(body, { transform: ['translateY(0)', 'translateY(-44px)'] }, options);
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
