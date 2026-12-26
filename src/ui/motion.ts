export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const rotations = (angles: number[]) => angles.map((angle) => `rotate(${angle}deg)`);

export type Timing = KeyframeAnimationOptions & { duration: number };
export type Animate<T> = (node: Element, frames: PropertyIndexedKeyframes, options: Timing) => T;

/** Grow a pawn's legs, lifting its body to make room. Returns what animate gives for the body. */
export function standUp<T>(animate: Animate<T>, body: Element, legs: Element, options: Timing) {
  animate(legs, { transform: ['scaleY(0)', 'scaleY(1)'] }, options);
  return animate(body, { transform: ['translateY(0)', 'translateY(-44px)'] }, options);
}
