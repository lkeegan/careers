export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const rotations = (angles) => angles.map((angle) => `rotate(${angle}deg)`);

/** Grow a pawn's legs, lifting its body to make room. Returns what animate gives for the body. */
export function standUp(animate, body, legs, options) {
  animate(legs, { transform: ['scaleY(0)', 'scaleY(1)'] }, options);
  return animate(body, { transform: ['translateY(0)', 'translateY(-44px)'] }, options);
}
