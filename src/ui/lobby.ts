// The page before a game: taking a seat, choosing a formula and starting.

import { GOAL_POINTS } from '../engine.ts';
import { COLOURS } from './board.ts';
import { money } from './describe.ts';
import { $, button, h } from './dom.ts';
import { balanceFormula, randomFormula } from './formula.ts';
import { send } from './net.ts';
import { room, seatIn } from './session.ts';
import type { RoomView } from '../server/room.ts';
import type { Goal } from '../types.ts';

type Seat = RoomView['seats'][number];

function goalFields(start: Goal | null) {
  const names = ['coin', 'renown', 'joy'] as const;
  const inputs = names.map((name) => h('input', {
    type: 'range', min: '0', max: String(GOAL_POINTS), step: '1', value: String(start?.[name] ?? GOAL_POINTS / 3), name,
  }));
  const scores = names.map(() => h('span', { className: 'score' }));
  const labels = ['Money £1,000s', 'Fame ★', 'Happiness ♥'].map((title, i) =>
    h('label', { className: names[i] }, h('span', { textContent: title }), scores[i], inputs[i]));
  const values = () => inputs.map((x) => x.valueAsNumber);
  function set(values: number[]) {
    inputs.forEach((input, i) => {
      input.value = String(values[i]);
      scores[i].textContent = input.value;
      input.setAttribute('aria-valuetext', i === 0 ? money(input.valueAsNumber * 1000) : input.value);
    });
  }
  inputs.forEach((input, i) => { input.oninput = () => set(balanceFormula(values(), i)); });
  set(values());
  return { labels, set, read: () => Object.fromEntries(inputs.map((x) => [x.name, x.valueAsNumber])) as unknown as Goal };
}

// The server does not send formulas back in the lobby, so this device remembers
// its own, just as it remembers its seat.
const storedFormula = (): Goal | null => JSON.parse(localStorage.getItem('careers-formula') ?? 'null');
let changing = false; // start the sliders from the saved formula, but not in a new game

function savedFormula() {
  const goal = storedFormula();
  if (!goal) return h('span', { textContent: 'Formula saved.' });
  return h('div', { className: 'formula' },
    h('span', { className: 'coin', textContent: money(goal.coin * 1000), title: 'Money' }),
    h('span', { className: 'renown', textContent: `★ ${goal.renown}`, title: 'Fame' }),
    h('span', { className: 'joy', textContent: `♥ ${goal.joy}`, title: 'Happiness' }));
}

function buildSeatForm(mine: Seat | undefined) {
  const form = $('seat-form');
  form.replaceChildren();
  form.onsubmit = null;
  if (!mine) return;
  if (mine.ready) {
    form.append(savedFormula(), button('Change formula', () => { changing = send({ type: 'unlock' }); }, 'quiet'));
    return;
  }
  const fields = goalFields(changing ? storedFormula() : null);
  changing = false;
  form.append(h('h2', { textContent: 'Secret formula' }),
    ...fields.labels, h('div', { className: 'row' },
      h('button', { type: 'submit', textContent: 'Save formula' }),
      button('Random', () => fields.set(randomFormula()))));
  form.onsubmit = (e) => {
    e.preventDefault();
    const goal = fields.read();
    if (send({ type: 'formula', goal })) localStorage.setItem('careers-formula', JSON.stringify(goal));
  };
}

/** Show who is at the table. `before` is the room as it was, if there was one. */
export function showLobby(before?: RoomView) {
  const { you, seats } = room();
  const mine = seatIn(room());
  // Keep in-progress edits when another player connects or changes readiness.
  if (before?.phase !== 'lobby' || before.you !== you || seatIn(before)?.ready !== mine?.ready) buildSeatForm(mine);
  if (mine) $('name').value = '';
  $('identity').textContent = mine ? `Playing as ${mine.name}` : 'Who are you?';
  $('controls').hidden = !mine;
  $('join-form').hidden = !!mine;
  $('join').disabled = false;
  $('seats').replaceChildren(...seats.map((seat, i) => {
    const status = !seat.online ? 'Offline' : seat.ready ? 'Ready' : 'Choosing formula';
    const item = h('li', { className: seat.online ? 'present' : '' },
      h('span', { textContent: seat.name + (seat === mine ? ' · you' : '') }), h('small', { textContent: status }),
      mine && !seat.online && button('Remove', () => send({ type: 'release', seat: i }), 'quiet'));
    item.style.setProperty('--player', COLOURS[i]);
    return item;
  }));
  const enough = seats.length >= 2;
  const offline = seats.some((s) => !s.online);
  const ready = enough && !offline && seats.every((s) => s.ready);
  $('lobby-start').disabled = !mine || !ready;
  $('lobby-note').textContent = !mine ? 'Money · Fame · Happiness'
    : offline ? 'Wait for offline players to reconnect or remove them.'
    : !enough ? 'Waiting for another player.'
    : ready ? 'Everyone is ready. Any player can start.' : 'Waiting for everyone to save their formula.';
}

$('join-form').onsubmit = (e) => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name) {
    $('lobby-error').textContent = 'Enter your name.';
    return;
  }
  if (send({ type: 'join', name })) $('join').disabled = true;
};

$('lobby-start').onclick = () => send({ type: 'start' });
$('lobby-leave').onclick = () => send({ type: 'leave' });
