import { $, button, h } from './dom.ts';

/** Ask something in the general dialog. */
export function openDialog(title: string, ...body: Node[]) {
  $('dialog').replaceChildren(h('h2', { textContent: title }), ...body);
  if (!$('dialog').open) $('dialog').showModal();
}
export const closeDialogs = () => { for (const id of ['dialog', 'landing', 'zoom', 'win'] as const) $(id).close(); };
/** Stop Escape and the back gesture closing a dialog that needs an answer. */
export function holdOpen(dialog: HTMLDialogElement, held = true) {
  dialog.onkeydown = dialog.oncancel = (e: Event) => {
    if (held && (e.type === 'cancel' || (e as KeyboardEvent).key === 'Escape')) e.preventDefault();
  };
}
export const closeButton = (text = 'Cancel') => button(text, () => $('dialog').close());
