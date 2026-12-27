import { el, group, ink, limb } from './board.ts';

/** Height of a pawn's feet, below its middle. */
export const FEET = 41;

/** An arm hanging from the shoulder. Turning either part by a positive angle lifts it away from the body. */
function arm(side: number, colour: string) {
  const shoulder = el('g', { transform: `translate(${side * 14} -3) scale(${-side} 1)` });
  const grow = el('g', { class: 'arm' });
  const upper = el('g', { class: 'upper' });
  const elbow = group(0, 17);
  const fore = el('g', { class: 'fore' });
  fore.append(limb(15, 7), el('circle', { cy: 19, r: 6.5, fill: `color-mix(in srgb, ${colour} 80%, white)`, stroke: ink, 'stroke-width': 3 }));
  elbow.append(fore);
  upper.append(limb(17, 7), elbow);
  grow.append(upper);
  shoulder.append(grow);
  return shoulder;
}

export type Figure = ReturnType<typeof figure>;
/** Give a pawn arms, and let it leave the ground without its shadow. `restore` undoes both. */
export function figure(token: SVGGElement, colour: string) {
  const body = token.querySelector('.body')!;
  const base = body.previousSibling!;
  const arms = [arm(-1, colour), arm(1, colour)];
  body.append(...arms);
  const flip = el('g', {}, base, body);
  const hop = el('g', {}, flip);
  token.append(hop);
  return { body, hop, flip, shadow: token.querySelector('ellipse')!, legs: token.querySelector('.legs')!,
    all: (part: string) => [...token.querySelectorAll('.' + part)],
    restore() {
      for (const node of arms) node.remove();
      token.append(base, body);
      hop.remove();
    } };
}

/** Jump, lean and squash, pivoting on the feet. */
export type Pose = [y: number, lean: number, wide: number, tall: number];
export const pose = ([y, lean, wide, tall]: Pose) =>
  `translate(0px, ${y + FEET}px) rotate(${lean}deg) scale(${wide}, ${tall}) translate(0px, ${-FEET}px)`;
