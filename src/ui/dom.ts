// Short ways to find, fill and make elements.

import { withSymbols } from './symbols.ts';

/** Elements that need more than a plain HTMLElement. */
interface Elements {
  dialog: HTMLDialogElement; landing: HTMLDialogElement; zoom: HTMLDialogElement; win: HTMLDialogElement;
  follow: HTMLInputElement; 'join-form': HTMLFormElement; name: HTMLInputElement; join: HTMLButtonElement;
  'seat-form': HTMLFormElement; 'lobby-start': HTMLButtonElement;
}
/** Find an element from index.html. */
export const $ = <K extends string>(id: K) =>
  document.getElementById(id) as K extends keyof Elements ? Elements[K] : HTMLElement;
/** Set an element's text, colouring its hearts and stars. */
export const write = (node: Element, text: string | number) => node.replaceChildren(...withSymbols(text, (symbol, kind) =>
  Object.assign(document.createElement('i'), { className: kind, textContent: symbol })));
type Props<E> = Partial<Omit<E, 'textContent'>> & { textContent?: string | number | null };
type Kid = Node | string | false | null | undefined;
export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K, { textContent, ...props }: Props<HTMLElementTagNameMap[K]> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] => {
  const n = Object.assign(document.createElement(tag), props);
  if (textContent != null) write(n, textContent);
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
};
export const button = (text: string, onclick: () => void, className = '') =>
  h('button', { type: 'button', textContent: text, onclick, className });
