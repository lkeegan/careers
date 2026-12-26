// The popup that ends a game.

import { OFFLINE } from './actions.ts';
import { COLOURS } from './board.ts';
import { celebrate } from './celebrate.ts';
import { money } from './describe.ts';
import { closeDialogs, holdOpen } from './dialogs.ts';
import { $, button, h } from './dom.ts';
import { send } from './net.ts';
import { game, playing, room } from './session.ts';

// Only seated players can start again. If they have all gone, someone watching
// takes over an empty seat to do it, so that the table never gets stuck.
export function renderWinActions() {
  const { you, seats } = room();
  const watching = you === null;
  $('win-actions').replaceChildren(watching && seats.some((seat) => seat.online)
    ? h('p', { textContent: 'Waiting for a player to start a new game.' })
    : button('Start new game', () => {
      const sent = (!watching || send({ type: 'claim', seat: 0 })) && send({ type: 'again' });
      $('win-error').textContent = sent ? '' : OFFLINE;
    }, 'primary'));
}

export function showWinner() {
  const { players } = game();
  const winner = game().winner!;
  closeDialogs();
  const party = h('div', { className: 'party' });
  const cell = (value: number, target: number, shown: (n: number) => string = String) =>
    h('td', { className: value >= target ? 'met' : '', textContent: `${shown(value)}/${shown(target)}` });
  const table = h('table', {},
    h('thead', {}, h('tr', {}, ...['Player', 'Cash', 'Fame ★', 'Happiness ♥'].map((textContent) => h('th', { textContent })))),
    h('tbody', {}, ...[winner, ...players.map((_, i) => i).filter((i) => i !== winner)].map((i) => {
      const p = players[i];
      const goal = p.goal!; // no longer secret
      const name = h('th', { textContent: p.name });
      name.style.color = COLOURS[i];
      return h('tr', {}, name, cell(p.cash, goal.coin * 1000, money), cell(p.renown, goal.renown), cell(p.joy, goal.joy));
    })));
  const dialog = $('win');
  const title = h('h2', { id: 'win-title', textContent: winner === room().you ? 'You win!' : `${players[winner].name} wins!` });
  title.style.color = COLOURS[winner];
  // Otherwise a stray Enter would send everyone back to the lobby.
  title.tabIndex = -1;
  title.autofocus = true;
  dialog.replaceChildren(title, party, table, h('div', { id: 'win-actions', className: 'landing-actions' }),
    h('p', { id: 'win-error', className: 'error', role: 'alert' }));
  renderWinActions();
  dialog.showModal();
  const stop = celebrate(party, players, winner);
  holdOpen(dialog);
  // Only a new game ends the party. Browsers can still force a dialog to close.
  dialog.onclose = () => {
    stop();
    if (playing() && game().winner !== null) showWinner();
  };
}
