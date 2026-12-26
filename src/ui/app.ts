import content from '../content/careers.ts';
import { apply, entryRoute, GOAL_POINTS, legalActions, offTurn } from '../engine.ts';
import { COLOURS, drawBoard, placeTokens, squarePreview, turnBoard } from './board.ts';
import { DEGREES, describeAction, describeCard, describeLog, describeSpace, landingResults, money } from './describe.ts';
import { celebrate } from './celebrate.ts';
import { balanceFormula } from './formula.ts';
import { reducedMotion } from './motion.ts';
import { playMove, showDice } from './playback.ts';
import { connect } from './net.ts';
import { withSymbols } from './symbols.ts';
import { zoomSquare } from './zoom.ts';
import type { Board } from './board.ts';
import type { RoomView } from '../server/room.ts';
import type { Action, Answer, GameView, Goal, Move, Offer, OfferAction, PathId, Pending, Player, Position, RingSpace, Side } from '../types.ts';

const OFFLINE = 'Not connected. Try again in a moment.';
interface Elements {
  dialog: HTMLDialogElement; landing: HTMLDialogElement; zoom: HTMLDialogElement; win: HTMLDialogElement;
  'join-form': HTMLFormElement; name: HTMLInputElement; join: HTMLButtonElement;
  'seat-form': HTMLFormElement; 'lobby-start': HTMLButtonElement;
}
/** Find an element from index.html. */
const $ = <K extends string>(id: K) =>
  document.getElementById(id) as K extends keyof Elements ? Elements[K] : HTMLElement;
/** Set an element's text, colouring its hearts and stars. */
const write = (node: Element, text: string | number) => node.replaceChildren(...withSymbols(text, (symbol, kind) =>
  Object.assign(document.createElement('i'), { className: kind, textContent: symbol })));
type Props<E> = Partial<Omit<E, 'textContent'>> & { textContent?: string | number | null };
type Kid = Node | string | false | null | undefined;
const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K, { textContent, ...props }: Props<HTMLElementTagNameMap[K]> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] => {
  const n = Object.assign(document.createElement(tag), props);
  if (textContent != null) write(n, textContent);
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
};
const button = (text: string, onclick: () => void, className = '') => h('button', { type: 'button', textContent: text, onclick, className });

// The room is unset until the server first replies. The other two are only used in a game.
let room: RoomView;
let state: GameView;
let board: Board;
let playing = false;
let connected = false;

const show = (id: 'lobby' | 'game') => { for (const page of ['lobby', 'game']) $(page).hidden = page !== id; };

function openDialog(title: string, ...body: Node[]) {
  $('dialog').replaceChildren(h('h2', { textContent: title }), ...body);
  if (!$('dialog').open) $('dialog').showModal();
}
const closeDialogs = () => { for (const id of ['dialog', 'landing', 'zoom', 'win'] as const) $(id).close(); };
/** Stop Escape and the back gesture closing a dialog that needs an answer. */
function holdOpen(dialog: HTMLDialogElement, held = true) {
  dialog.onkeydown = dialog.oncancel = (e: Event) => {
    if (held && (e.type === 'cancel' || (e as KeyboardEvent).key === 'Escape')) e.preventDefault();
  };
}
const closeButton = (text = 'Cancel') => button(text, () => $('dialog').close());

function goalFields(start: Goal | null) {
  const names = ['coin', 'renown', 'joy'] as const;
  const inputs = names.map((name) => h('input', {
    type: 'range', min: '0', max: String(GOAL_POINTS), step: '1', value: String(start?.[name] ?? GOAL_POINTS / 3), name,
  }));
  const scores = names.map(() => h('span', { className: 'score' }));
  const labels = ['Money £1,000s', 'Fame ★', 'Happiness ♥'].map((title, i) =>
    h('label', { className: names[i] }, h('span', { textContent: title }), scores[i], inputs[i]));
  function update(changed: number) {
    const values = balanceFormula(inputs.map((x) => x.valueAsNumber), changed);
    inputs.forEach((input, i) => {
      input.value = String(values[i]);
      scores[i].textContent = input.value;
      input.setAttribute('aria-valuetext', i === 0 ? money(input.valueAsNumber * 1000) : input.value);
    });
  }
  inputs.forEach((input, i) => { input.oninput = () => update(i); });
  update(0);
  return { labels, read: () => Object.fromEntries(inputs.map((x) => [x.name, x.valueAsNumber])) as unknown as Goal };
}

// ---------- shared table ----------

let animation: AbortController | null = null;

// The board can still be turned while a move is playing.
const lockChoices = (locked: boolean) => {
  for (const id of ['actions', 'offers', 'deal', 'quit', 'new']) $(id).inert = locked;
};

function stopAnimation() {
  animation?.abort();
  animation = null;
  $('rolling').replaceChildren();
  lockChoices(false);
}

async function receive(next: RoomView) {
  const before: RoomView | undefined = room;
  room = next;
  $('lobby-error').textContent = '';
  if (room.phase === 'lobby') {
    stopAnimation();
    playing = false;
    if (room.you !== null) $('name').value = '';
    closeDialogs();
    show('lobby');
    // Keep in-progress edits when another player connects or changes readiness.
    if (before?.phase !== 'lobby' || before.you !== room.you ||
        seatIn(before)?.ready !== seatIn(room)?.ready) buildSeatForm();
    renderLobby();
    return;
  }
  // Presence updates can arrive during a roll. Keep the latest snapshot without
  // restarting the animation, and skip stale moves on reconnect.
  if (animation && before?.moves === next.moves) return;
  stopAnimation();
  const changed = before?.moves !== next.moves;
  if (changed) {
    $('message').textContent = '';
    if (before?.game?.pending) $('landing').close();
  }
  if (playing && before?.game && next.moves === before.moves + 1 && next.game?.playback?.length &&
      !document.hidden && !reducedMotion()) {
    const controller = new AbortController();
    animation = controller;
    lockChoices(true);
    try {
      await playMove(board, before.game, next.game.playback, controller.signal);
    } catch (error) {
      console.error(error);
    }
    if (controller.signal.aborted) return;
    stopAnimation();
  }
  state = room.game;
  if (playing) render(); else startBoard();
  if (state.winner !== null) {
    if (before?.game?.winner == null) showWinner();
    else if ($('win').open) renderWinActions();
  } else if (changed) showLanding(before, room);
  // Offers come and go without counting as moves.
  else if (offerIds(before) !== offerIds(room)) refreshLanding();
}

const offerIds = (view?: RoomView) => String(view?.game?.offers.map((o) => o.id));

// The server does not send formulas back in the lobby, so this device remembers
// its own, just as it remembers its seat.
const storedFormula = (): Goal | null => JSON.parse(localStorage.getItem('careers-formula') ?? 'null');
let changing = false; // start the sliders from the saved formula, but not in a new game

const seatIn = ({ seats, you }: RoomView) => (you === null ? undefined : seats[you]);

function savedFormula() {
  const goal = storedFormula();
  if (!goal) return h('span', { textContent: 'Formula saved.' });
  return h('div', { className: 'formula' },
    h('span', { className: 'coin', textContent: money(goal.coin * 1000), title: 'Money' }),
    h('span', { className: 'renown', textContent: `★ ${goal.renown}`, title: 'Fame' }),
    h('span', { className: 'joy', textContent: `♥ ${goal.joy}`, title: 'Happiness' }));
}

function buildSeatForm() {
  const form = $('seat-form');
  form.replaceChildren();
  form.onsubmit = null;
  if (room.you === null) return;
  if (room.seats[room.you].ready) {
    form.append(savedFormula(), button('Change formula', () => { changing = link.send({ type: 'unlock' }); }, 'quiet'));
    return;
  }
  const fields = goalFields(changing ? storedFormula() : null);
  changing = false;
  form.append(h('h2', { textContent: 'Secret formula' }),
    ...fields.labels, h('button', { type: 'submit', textContent: 'Save formula' }));
  form.onsubmit = (e) => {
    e.preventDefault();
    const goal = fields.read();
    if (link.send({ type: 'formula', goal })) localStorage.setItem('careers-formula', JSON.stringify(goal));
  };
}

function renderLobby() {
  const mine = seatIn(room);
  $('identity').textContent = mine ? `Playing as ${mine.name}` : 'Who are you?';
  $('controls').hidden = !mine;
  $('join-form').hidden = !!mine;
  $('join').disabled = !connected;
  $('seats').replaceChildren(...room.seats.map((seat, i) => {
    const status = !seat.online ? 'Offline' : seat.ready ? 'Ready' : 'Choosing formula';
    const item = h('li', { className: seat.online ? 'present' : '' },
      h('span', { textContent: seat.name + (seat === mine ? ' · you' : '') }), h('small', { textContent: status }),
      mine && !seat.online && button('Remove', () => link.send({ type: 'release', seat: i }), 'quiet'));
    item.style.setProperty('--player', COLOURS[i]);
    return item;
  }));
  const enough = room.seats.length >= 2;
  const offline = room.seats.some((s) => !s.online);
  const ready = enough && !offline && room.seats.every((s) => s.ready);
  $('lobby-start').disabled = !connected || !mine || !ready;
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
  if (link.send({ type: 'join', name })) $('join').disabled = true;
};

$('lobby-start').onclick = () => link.send({ type: 'start' });
$('lobby-leave').onclick = () => link.send({ type: 'leave' });

// ---------- game ----------

function startBoard() {
  show('game');
  playing = true;
  board = drawBoard(content, showSpace, (space, place) =>
    zoomSquare($('zoom'), content, board, place, `${space.name}. ${describeSpace(content, space)}`));
  $('board').replaceChildren(board.svg);
  board.svg.addEventListener('mouseleave', () => {
    if (playing && !$('zoom').open) showSpace(spaceOf(state.players[state.active]));
  });
  render();
}

function act(action: Action | Answer) {
  if (action.type === 'enter') {
    const player = state.players[state.active];
    const path = spaceOf(player).entrance!;
    const { fee } = entryRoute(content, player, path)!;
    if (fee) {
      const moves = room.moves;
      const next = action.steps ? `use Move ${action.steps}` : 'roll one die';
      openDialog(`Enter ${content.paths[path].name}?`,
        h('p', { textContent: `Pay the ${money(fee)} entry fee, then ${next}.` }),
        h('p', { className: 'landing-result', textContent: `Cash after entry: ${money(player.cash - fee)}` }),
        button(`Pay ${money(fee)}`, () => {
          $('dialog').close();
          sendAction(action, moves);
        }, 'primary'), closeButton());
      return;
    }
  }
  sendAction(action, room.moves);
}

let awaiting: number | null = null; // the move count when we last sent an action

function sendAction(action: Action | Answer, moves: number) {
  if (link.send({ type: 'act', action, moves })) {
    awaiting = room.moves;
    for (const b of document.querySelectorAll<HTMLButtonElement>('#actions button, #offers button, #landing button')) b.disabled = true;
  } else $('message').textContent = OFFLINE;
}

/** Buttons that use a card match that card. Buttons that roll the dice are green. */
function actionColour(action: Move, first: boolean) {
  if (action.type === 'invite') return 'invite';
  if (action.type === 'knowhow' || (action.type === 'enter' && action.steps)) return 'knowhow';
  if (['roll', 'payAndRoll', 'enter'].includes(action.type)) return 'roll';
  return first && action.type !== 'bankrupt' ? 'primary' : '';
}

const spaceOf = (p: { pos: Position }): RingSpace => (p.pos.path ? content.paths[p.pos.path].spaces[p.pos.step] : content.ring[p.pos.ring]);

function showSpace(space: RingSpace) {
  const career = Object.values(content.paths).find((path) => path.spaces.some((x) => x === space));
  $('space-name').textContent = (career ? `${career.name} · ` : '') + space.name;
  write($('space-text'), describeSpace(content, space) + (career ? ` Exit onto ${content.ring[career.exit].name}.` : ''));
}

const PROMPTS: Partial<Record<Pending['type'], string>> = {
  bump: 'You landed on someone. Send them away, or make a deal?', invite: 'Use your new Opportunity now?',
  degree: 'You graduate! Choose a degree.', stay: 'Stay in Bermuda?', shop: 'Buy something?', gamble: 'Try your luck?',
  splurge: 'How much will you spend?', payOr: 'Pay up, or take the consequences?',
};

function prompt(p: Player) {
  const { pending } = state;
  if (state.winner !== null) return '';
  if (room.you === null) return 'You are watching.';
  if (room.you !== state.active) {
    return pending?.type === 'bump' && pending.targets.includes(room.you)
      ? `${p.name} landed on you! Offer them a deal to stay where you are.` : `Waiting for ${p.name}.`;
  }
  if (!pending) return '';
  return pending.type === 'pay' ? `You owe ${money(pending.amount)}.` : PROMPTS[pending.type] ?? '';
}

// The mover is often no longer the active player when the server replies.
// Only that player's browser opens the square. OK is a local acknowledgement, but
// a choice has to be made before the popup goes away.
function showLanding(before: RoomView | null | undefined, next: RoomView) {
  const { game, you: me } = next;
  if (!game || me === null || game.winner !== null || $('dialog').open) return;
  const old = before?.game;
  const pending = game.active === me ? game.pending : null;
  const landed = old && game.landing?.player === me && game.landing.id !== old.landing?.id ? game.landing : null;
  const previousChoice = old?.active === me ? old.pending?.type : undefined;
  const resolved = old && previousChoice && !game.pending && ['bump', 'degree', 'gamble'].includes(previousChoice);
  if (!landed && !resolved && (!pending || pending.type === 'stay')) return;

  const player = game.players[me];
  const pos = landed ? landed.pos : resolved ? old.players[me].pos : player.pos;
  const space = spaceOf({ pos });
  const dialog = $('landing');
  const results = old ? landingResults(content, old.players[me], player, pos) : [];
  if (player.pos.ring !== pos.ring && !player.pos.path) results.push(`Moved to ${spaceOf(player).name}`);
  if (player.arrival) results.push('You must enter on your next turn.');
  if (resolved && !landed && !results.length && previousChoice === 'gamble') return;

  const actions = pending ? legalActions(content, game) : [];
  const choices = h('div', { className: 'landing-actions' });
  for (const action of actions) {
    const btn = button(describeAction(content, game, action), () => {
      dialog.close();
      if (action.type === 'bankrupt') $('quit').click();
      else act(action);
    }, actionColour(action, choices.childElementCount === 0));
    choices.append(btn);
  }
  if (!pending) choices.append(button('OK', () => dialog.close(), 'primary'));
  // These can be settled with another player's help.
  if (pending?.type === 'bump' || pending?.type === 'pay') {
    choices.append(button('Make a deal', () => { dialog.close(); $('deal').click(); }));
  }
  holdOpen(dialog, !!pending);

  const heading = pos.path ? content.paths[pos.path].name : 'You landed on';
  dialog.replaceChildren(
    h('p', { className: 'landing-caption', textContent: heading }),
    h('h2', { id: 'landing-title', textContent: space.name }),
    squarePreview(content, pos),
    h('p', { textContent: describeSpace(content, space) }),
    ...results.map((textContent) => h('div', { className: 'landing-result', textContent })),
    ...(pending ? [h('p', { className: 'landing-prompt', textContent: prompt(player) })] : []),
    choices,
    h('p', { id: 'landing-error', className: 'error', role: 'alert' }),
    // Below the choices, so that an offer arriving does not move them.
    h('div', { id: 'landing-offers' }, ...(pending ? game.offers.map(offerCard) : [])));
  $('zoom').close();
  dialog.showModal();
  dialog.scrollTop = 0;
}

/** Let a choice be made again after an offer changes or the server refuses something. */
function refreshLanding(message = '') {
  awaiting = null;
  if (room.you !== state.active || !state.pending) return;
  if (!$('landing').open) showLanding(null, room);
  if (!$('landing').open) return;
  $('landing-error').textContent = message;
  $('landing-offers').replaceChildren(...state.offers.map(offerCard));
  for (const b of document.querySelectorAll<HTMLButtonElement>('#landing button')) b.disabled = false;
}

// Cancelling a deal or bankruptcy returns to the choice it was opened from.
$('dialog').onclose = () => {
  if (room?.phase === 'game' && !animation && awaiting !== room.moves && !$('landing').open) showLanding(null, room);
};

// Only seated players can start again. If they have all gone, someone watching
// takes over an empty seat to do it, so that the table never gets stuck.
function renderWinActions() {
  const watching = room.you === null;
  $('win-actions').replaceChildren(watching && room.seats.some((seat) => seat.online)
    ? h('p', { textContent: 'Waiting for a player to start a new game.' })
    : button('Start new game', () => {
      const sent = (!watching || link.send({ type: 'claim', seat: 0 })) && link.send({ type: 'again' });
      $('win-error').textContent = sent ? '' : OFFLINE;
    }, 'primary'));
}

function showWinner() {
  const { players } = state;
  const winner = state.winner!;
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
  const title = h('h2', { id: 'win-title', textContent: winner === room.you ? 'You win!' : `${players[winner].name} wins!` });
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
    if (room.phase === 'game') showWinner();
  };
}

function render() {
  const p = state.players[state.active];
  const over = state.winner !== null;
  const mine = room.you === state.active;
  placeTokens(board, state.players, state.active);
  showSpace(spaceOf(p));
  const last = state.log.findLast((l) => l.event === 'land');
  write($('last-move'), (last && describeLog(content, state, last)) ?? '');
  const roll = state.log.findLast((l) => l.event === 'roll');
  showDice($('dice'), roll?.dice ?? []);
  $('dice').title = (roll && describeLog(content, state, roll)) ?? '';

  $('turn').textContent = over ? 'Game over' : state.active === room.you ? 'Your turn' : `${p.name}'s turn`;
  $('turn').style.color = over ? '' : COLOURS[state.active];
  write($('prompt'), prompt(p));
  const actions = mine ? legalActions(content, state) : [];
  $('actions').replaceChildren(...actions.map((a, i) =>
    button(describeAction(content, state, a), () => act(a), actionColour(a, i === 0))));
  $('offers').replaceChildren(...state.offers.map(offerCard));
  for (const id of ['deal', 'quit', 'new']) $(id).hidden = over || room.you === null;

  // Your own card has a fixed place. The others follow in turn order after you.
  const cards = state.players.map(playerCard);
  const you = room.you ?? 0;
  const inOrder = [...cards.slice(you), ...cards.slice(0, you)];
  $('me').replaceChildren(...(room.you === null ? [] : inOrder.splice(0, 1)));
  $('players').replaceChildren(...inOrder);
  $('log').replaceChildren(...state.log.map((l) => describeLog(content, state, l)).filter((t) => t !== null)
    .slice(-14).reverse().map((t) => h('li', { textContent: t })));
}

function playerCard(p: Player, i: number) {
  const you = room.you === i;
  const goal = you ? p.goal : null;
  const stat = (label: string, value: string | number, kind: string, target?: string | number | null) => h('div', { className: `stat ${kind}` },
    h('b', { textContent: target == null ? value : `${value}/${target}` }),
    h('span', { textContent: label }));
  const done = (Object.entries(p.experience) as [PathId, number][]).map(([k, n]) => `${content.paths[k].name}${n > 1 ? ` ×${n}` : ''}`);
  const facts = [
    spaceOf(p).name,
    p.degree && `${DEGREES[p.degree]} degree`, ...done, p.skip > 0 && 'misses next turn',
  ].filter(Boolean);
  const card = h('section', { className: `player${i === state.active ? ' active' : ''}` },
    h('h3', { textContent: `${p.name}${you ? ' (you)' : ''}` }),
    h('div', { className: goal ? 'stats with-targets' : 'stats' },
      stat('Cash', money(p.cash), 'cash', goal && money(goal.coin * 1000)),
      stat('Fame ★', p.renown, 'renown', goal?.renown),
      stat('Happiness ♥', p.joy, 'joy', goal?.joy),
      stat('Salary', money(p.salary), 'salary')),
    h('p', { className: 'facts', textContent: facts.join(' · ') }),
    p.cards.length > 0 && h('ul', { className: 'cards' }, ...p.cards.map((k) => h('li', { className: k.deck, textContent: describeCard(content, k) }))),
    seatNote(room.seats[i], i));
  card.style.setProperty('--player', COLOURS[i]);
  return card;
}

function seatNote(seat: RoomView['seats'][number], i: number) {
  if (seat.online) return false;
  return h('div', { className: 'seat-note' }, 'Offline',
    room.you === null && button(`Rejoin as ${seat.name}`, () => link.send({ type: 'claim', seat: i }), 'primary'));
}

// ---------- deals and bankruptcy ----------

function sideText(index: number, side: Side) {
  const { cards: hand } = state.players[index];
  const cards = side.cards.flatMap((id) => hand.filter((k) => k.id === id)).map((k) => describeCard(content, k));
  return [side.cash && money(side.cash), ...cards].filter(Boolean).join(', ') || 'nothing';
}

function offerCard(o: Offer) {
  const [from, to] = [state.players[o.from].name, state.players[o.to].name];
  const stays = state.players[offTurn(state, o.from, o.to)].name;
  const lines = [`${from} gives ${sideText(o.from, o.give)}.`, `${to} gives ${sideText(o.to, o.get)}.`,
    ...(o.spare ? [`${stays} stays put.`] : []), ...(o.note ? [`Promise: “${o.note}”`] : [])];
  return h('div', { className: 'offer' }, h('b', { textContent: `${from} offers ${to} a deal` }),
    ...lines.map((t) => h('p', { textContent: t })),
    room.you === o.to && button('Accept', () => act({ type: 'accept', id: o.id }), 'primary'),
    (room.you === o.to || room.you === o.from) && button(room.you === o.to ? 'Decline' : 'Withdraw', () => act({ type: 'decline', id: o.id })));
}

$('deal').onclick = () => {
  const me = room.you!;
  const others = state.players.map((p, i) => ({ p, i })).filter(({ i }) => i !== me && (me === state.active || i === state.active));
  const who = h('select', {}, ...others.map(({ p, i }) => h('option', { value: String(i), textContent: p.name })));
  const body = h('div');
  const side = (index: number) => {
    const p = state.players[index];
    const cash = h('input', { type: 'number', min: '0', max: String(p.cash), step: '1', value: '0', inputMode: 'numeric' });
    const cards = p.cards.map((k) => ({ k, box: h('input', { type: 'checkbox' }) }));
    const node = h('fieldset', {}, h('legend', { textContent: `${p.name} gives` }), h('label', {}, 'Cash (£)', cash),
      ...cards.map(({ k, box }) => h('label', { className: 'check' }, box, describeCard(content, k))));
    return { node, read: () => ({ cash: Number(cash.value), cards: cards.filter((x) => x.box.checked).map((x) => x.k.id) }) };
  };
  const fill = () => {
    const other = Number(who.value);
    const mine = side(me);
    const theirs = side(other);
    const terms = h('input', { maxLength: 80, placeholder: 'e.g. pays back 2,000 next Payday' });
    const waiting = offTurn(state, me, other);
    const canSpare = state.pending?.type === 'bump' && state.pending.targets.includes(waiting);
    const spare = h('input', { type: 'checkbox', checked: canSpare });
    const error = h('p', { className: 'error' });
    body.replaceChildren(mine.node, theirs.node, h('label', {}, 'Promises (not enforced)', terms),
      ...(canSpare ? [h('label', { className: 'check' }, spare, `${state.players[waiting].name} stays put`)] : []), error,
      button('Send offer', () => {
        const offer: OfferAction = { type: 'offer', from: me, to: other, give: mine.read(), get: theirs.read(),
          note: terms.value.trim(), spare: canSpare && spare.checked };
        try {
          apply(content, state, offer);
          act(offer);
          $('dialog').close();
        } catch (e) { error.textContent = (e as Error).message; }
      }, 'primary'), closeButton());
  };
  who.onchange = fill;
  openDialog('Make a deal', h('label', {}, 'With', who), body);
  fill();
};

$('turn-board').onclick = () => turnBoard(board);

$('quit').onclick = () => {
  const me = room.you!;
  openDialog('Declare bankruptcy?',
    h('p', { textContent: `${state.players[me].name} loses everything except their secret goal and starts again at Payday.` }),
    button('Go bankrupt', () => { $('dialog').close(); act({ type: 'bankrupt', player: me }); }, 'primary'), closeButton());
};

$('new').onclick = () => {
  const moves = room.moves;
  openDialog('End the game for everyone?',
    h('p', { textContent: 'This discards the current game and returns everyone to player selection.' }),
    button('End game', () => { $('dialog').close(); link.send({ type: 'reset', moves }); }), closeButton('Keep playing'));
};

const link = connect({
  onRoom: receive,
  onError(message) {
    $($('win').open ? 'win-error' : room?.phase === 'game' ? 'message' : 'lobby-error').textContent = message;
    if (room?.phase === 'lobby') renderLobby();
    else if (playing && !animation) {
      render();
      refreshLanding(message);
    }
  },
  onStatus(ok) {
    connected = ok;
    $('connection').textContent = $('status').textContent = ok ? '' : 'Connection lost. Reconnecting…';
    if (!ok) $('join').disabled = $('lobby-start').disabled = true;
  },
});

// Lets the game be installed and always load its latest version. It plays fine without.
navigator.serviceWorker?.register('sw.js').catch(console.warn);
