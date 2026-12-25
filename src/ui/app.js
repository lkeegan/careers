import content from '../content/careers.js';
import { apply, legalActions } from '../engine.js';
import { COLOURS, drawBoard, placeTokens } from './board.js';
import { DEGREES, describeAction, describeCard, describeLog, describeSpace, money } from './describe.js';
import { connect } from './net.js';

const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
};
const button = (text, onclick, className = '') => h('button', { type: 'button', textContent: text, onclick, className });

let state = null;
let board = null;
let room = null;
let connected = false;

const show = (id) => { for (const page of ['lobby', 'game']) $(page).hidden = page !== id; };

function openDialog(title, ...body) {
  $('dialog').replaceChildren(h('h2', { textContent: title }), ...body);
  if (!$('dialog').open) $('dialog').showModal();
}
const closeButton = (text = 'Cancel') => button(text, () => $('dialog').close());

/** The three targets must total 60 individually or 120 per pair. */
function goalFields(onValid, points = 60) {
  const inputs = ['coin', 'renown', 'joy'].map((name) =>
    h('input', { type: 'number', min: 0, max: points, step: 1, value: points / 3, name, inputMode: 'numeric', required: true }));
  const total = h('p', { className: 'total' });
  const check = () => {
    const values = inputs.map((x) => (x.value === '' ? NaN : Number(x.value)));
    const sum = values.reduce((a, b) => a + b);
    onValid(sum === points && values.every((n) => Number.isInteger(n) && n >= 0));
    total.textContent = Number.isNaN(sum) ? 'Fill in all three.' : `${sum} of ${points} points`;
  };
  inputs.forEach((x) => { x.oninput = check; });
  return { check, total, labels: ['Money (£1,000)', 'Fame ★', 'Happiness ♥'].map((label, j) => h('label', {}, label, inputs[j])),
    read: () => { const [coin, renown, joy] = inputs.map((x) => Number(x.value)); return { coin, renown, joy }; } };
}

// ---------- shared table ----------

function receive(next) {
  const before = room;
  room = next;
  $('lobby-error').textContent = '';
  if (room.phase === 'lobby') {
    state = board = null;
    if (room.you !== null) $('name').value = '';
    $('dialog').close();
    show('lobby');
    // Keep in-progress edits when another player connects or changes readiness.
    if (before?.phase !== 'lobby' || before.you !== room.you || before.partnership !== room.partnership ||
        before.seats[before.you]?.ready !== room.seats[room.you]?.ready) buildSeatForm();
    renderLobby();
    return;
  }
  state = room.game;
  if (before?.moves !== room.moves) $('message').textContent = '';
  if (board) render(); else startBoard();
}

function buildSeatForm() {
  const form = $('seat-form');
  form.replaceChildren();
  form.onsubmit = null;
  if (room.you === null) return;
  if (room.partnership && room.you % 2) {
    form.append('Your partner enters your shared 120-point formula.');
    return;
  }
  const points = room.partnership ? 120 : 60;
  const ok = h('button', { type: 'submit', textContent: 'Lock in formula' });
  const fields = goalFields((valid) => { ok.disabled = !valid; }, points);
  const edit = () => {
    fields.check();
    form.replaceChildren(h('h2', { textContent: room.partnership ? 'Shared formula' : 'Secret formula' }),
      h('p', { textContent: `Split ${points} points. Each £1,000 in cash counts as one money point.` }),
      ...fields.labels, fields.total, ok);
    form.onsubmit = (e) => { e.preventDefault(); link.send({ type: 'formula', goal: fields.read() }); };
  };
  if (room.seats[room.you].ready) form.append('Formula locked in. ', button('Change formula', () => link.send({ type: 'unlock' }), 'quiet'));
  else edit();
}

function renderLobby() {
  const mine = room.seats[room.you];
  $('identity').textContent = mine ? `Playing as ${mine.name}` : 'Who are you?';
  $('controls').hidden = !mine;
  $('join-form').hidden = !!mine;
  $('join').disabled = !connected;
  $('seats').replaceChildren(...room.seats.map((seat, i) => {
    const status = !seat.online ? 'Offline' : seat.ready ? 'Ready' : 'Choosing formula';
    const label = [seat.name, seat === mine && 'you', room.partnership && `Pair ${1 + (i >> 1)}`].filter(Boolean).join(' · ');
    const item = h('li', { className: seat.online ? 'present' : '' },
      h('span', { textContent: label }), h('small', { textContent: status }),
      mine && !seat.online && button('Remove', () => link.send({ type: 'release', seat: i }), 'quiet'));
    item.style.setProperty('--player', COLOURS[i]);
    return item;
  }));
  $('pairs').checked = room.partnership;
  $('pairs').disabled = room.seats.some((s, i) => s.ready && !(room.partnership && i % 2));
  const enough = room.partnership ? [4, 6].includes(room.seats.length) : room.seats.length >= 2;
  const offline = room.seats.some((s) => !s.online);
  const ready = enough && !offline && room.seats.every((s) => s.ready);
  $('lobby-start').disabled = !connected || !mine || !ready;
  $('lobby-note').textContent = !mine ? 'Enter your name to join the table.'
    : offline ? 'Wait for offline players to reconnect or remove them.'
    : !enough ? room.partnership ? 'Join in pairs. Four or six players are needed.' : 'Waiting for another player.'
    : ready ? 'Everyone is ready. Any player can start.' : 'Waiting for everyone to lock in their formula.';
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

$('pairs').onchange = () => link.send({ type: 'mode', partnership: $('pairs').checked });
$('lobby-start').onclick = () => link.send({ type: 'start' });
$('lobby-leave').onclick = () => link.send({ type: 'leave' });

// ---------- game ----------

/** The seat this screen may act for right now, or null. */
const actor = () => room.you;

function startBoard() {
  show('game');
  board = drawBoard(content, showSpace);
  $('board').replaceChildren(board.svg);
  render();
}

function act(action) {
  if (link.send({ type: 'act', action, moves: room.moves })) {
    for (const b of document.querySelectorAll('#actions button, #offers button')) b.disabled = true;
  } else $('message').textContent = 'Not connected. Try again in a moment.';
}

const spaceOf = (p) => (p.pos.path ? content.paths[p.pos.path].spaces[p.pos.step] : content.ring[p.pos.ring]);

function showSpace(space) {
  const career = Object.values(content.paths).find((path) => path.spaces.includes(space));
  $('space-name').textContent = career
    ? `${career.name} · ${career.spaces.indexOf(space) + 1}/${career.spaces.length} · ${space.name}`
    : space.name;
  $('space-text').textContent = describeSpace(content, space) + (career
    ? ` Exit onto ${content.ring[career.exit].name}.` : '');
}

const PROMPTS = {
  bump: 'You landed on someone. Send them away, or make a deal?', invite: 'Use your new Opportunity now?',
  degree: 'You graduate! Choose a degree.', stay: 'Stay in Bermuda?', shop: 'Buy something?', gamble: 'Try your luck?',
  splurge: 'How much will you spend?', payOr: 'Pay up, or take the consequences?',
};

function prompt(p) {
  if (state.winner !== null) return state.players.map((x) => `${x.name}: ${x.goal.coin} money, ${x.goal.renown} fame, ${x.goal.joy} happiness`).join(' · ');
  if (room.you === null) return 'You are watching.';
  if (actor() !== state.active) {
    return state.pending?.type === 'bump' && state.pending.targets.includes(room.you)
      ? `${p.name} landed on you! Offer them a deal to stay where you are.` : `Waiting for ${p.name}.`;
  }
  return state.pending?.type === 'pay' ? `You owe ${money(state.pending.amount)}.` : PROMPTS[state.pending?.type] ?? '';
}

function render() {
  const p = state.players[state.active];
  const over = state.winner !== null;
  const mine = actor() === state.active;
  placeTokens(board, state.players, state.active);
  const sizes = state.deckSizes ?? { invite: state.decks.invite.length, knowhow: state.decks.knowhow.length };
  $("exp").textContent = "Experience · " + sizes.knowhow;
  $("opp").textContent = "Opportunity · " + sizes.invite;
  showSpace(spaceOf(p));
  const last = state.log.findLast((l) => l.event === 'land');
  $('last-move').textContent = last ? describeLog(content, state, last) : '';
  const roll = state.log.findLast((l) => l.event === 'roll');
  $('dice').replaceChildren(...(roll?.dice ?? []).map((n) => h('span', { className: 'die', textContent: n })));
  $('dice').title = roll ? describeLog(content, state, roll) : '';

  const who = over ? state.winner : state.active;
  $('turn').textContent = who === room.you ? (over ? 'You win!' : 'Your turn') : `${state.players[who].name}${over ? ' wins!' : "'s turn"}`;
  if (over && state.partnership) $('turn').textContent = `${state.players[who].name} & ${state.players[who ^ 1].name} win!`;
  $('turn').style.color = COLOURS[who];
  $('prompt').textContent = prompt(p);
  const actions = mine ? legalActions(content, state) : [];
  $('actions').replaceChildren(...actions.map((a, i) =>
    button(describeAction(content, state, a), () => act(a), i === 0 && a.type !== 'bankrupt' ? 'primary' : '')),
  ...(over && room.you !== null ? [button('Play again with this group', () => link.send({ type: 'again' }), 'primary')] : []));
  $('offers').replaceChildren(...state.offers.map(offerCard));
  $('new').hidden = room.you === null || over;
  $('deal').hidden = $('quit').hidden = over || actor() === null;

  $('players').replaceChildren(...state.players.map(playerCard));
  $('log').replaceChildren(...state.log.map((l) => describeLog(content, state, l)).filter(Boolean)
    .slice(-14).reverse().map((t) => h('li', { textContent: t })));
}

function playerCard(p, i) {
  const stat = (label, value, kind) => h('div', { className: `stat ${kind}` }, h('b', { textContent: value }), h('span', { textContent: label }));
  const done = Object.entries(p.experience).map(([k, n]) => `${content.paths[k].name}${n > 1 ? ` ×${n}` : ''}`);
  const partner = state.partnership && state.players[i ^ 1];
  const facts = [
    spaceOf(p).name,
    partner && `With ${partner.name} · shared cash and cards · ${p.renown + partner.renown} ★ · ${p.joy + partner.joy} ♥`,
    p.degree && `${DEGREES[p.degree]} degree`, ...done, p.skip > 0 && 'misses next turn',
  ].filter(Boolean);
  const seat = room?.seats[i];
  const card = h('section', { className: `player${i === state.active ? ' active' : ''}` },
    h('h3', { textContent: `${p.name}${room?.you === i ? ' (you)' : ''}` }),
    h('div', { className: 'stats' }, stat('Cash', money(p.cash), 'cash'), stat('Fame ★', p.renown, 'renown'),
      stat('Happiness ♥', p.joy, 'joy'), stat('Salary', money(p.salary), 'salary')),
    facts.length > 0 && h('p', { className: 'facts', textContent: facts.join(' · ') }),
    p.cards.length > 0 && h('ul', { className: 'cards' }, ...p.cards.map((k) => h('li', { className: k.deck, textContent: describeCard(content, k) }))),
    p.goal && peek(p.goal), seat && seatNote(seat, i));
  card.style.setProperty('--player', COLOURS[i]);
  return card;
}

function peek(goal) {
  const text = h('span');
  const see = () => { text.textContent = `${goal.coin} money · ${goal.renown} fame · ${goal.joy} happiness`; };
  const hide = () => { text.textContent = ''; };
  return h('div', { className: 'peek' }, Object.assign(button('Hold to see formula', null, 'quiet'), {
    onpointerdown: see, onpointerup: hide, onpointerleave: hide, onkeydown: (e) => { if (e.key === ' ') see(); }, onkeyup: hide, onblur: hide,
    oncontextmenu: (e) => e.preventDefault() }), text);
}

function seatNote(seat, i) {
  if (seat.online) return false;
  return h('div', { className: 'seat-note' }, 'Offline',
    room.you === null && button(`Rejoin as ${seat.name}`, () => link.send({ type: 'claim', seat: i }), 'primary'));
}

// ---------- deals and bankruptcy ----------

function sideText(index, side) {
  const cards = side.cards.map((id) => state.players[index].cards.find((k) => k.id === id)).filter(Boolean).map((k) => describeCard(content, k));
  return [side.cash ? `${money(side.cash)}` : null, ...cards].filter(Boolean).join(', ') || 'nothing';
}

function offerCard(o) {
  const [from, to] = [state.players[o.from].name, state.players[o.to].name];
  const stays = state.players[o.from === state.active ? o.to : o.from].name;
  const lines = [`${from} gives ${sideText(o.from, o.give)}.`, `${to} gives ${sideText(o.to, o.get)}.`,
    o.spare && `${stays} stays put.`, o.note && `Promise: “${o.note}”`].filter(Boolean);
  return h('div', { className: 'offer' }, h('b', { textContent: `${from} offers ${to} a deal` }),
    ...lines.map((t) => h('p', { textContent: t })),
    room.you === o.to && button('Accept', () => act({ type: 'accept', id: o.id }), 'primary'),
    (room.you === o.to || room.you === o.from) && button(room.you === o.to ? 'Decline' : 'Withdraw', () => act({ type: 'decline', id: o.id })));
}

$('deal').onclick = () => {
  const me = actor();
  const others = state.players.map((p, i) => ({ p, i })).filter(({ i }) => i !== me && (me === state.active || i === state.active));
  const who = h('select', {}, ...others.map(({ p, i }) => h('option', { value: i, textContent: p.name })));
  const body = h('div');
  const side = (index) => {
    const p = state.players[index];
    const cash = h('input', { type: 'number', min: 0, max: p.cash, step: 1, value: 0, inputMode: 'numeric' });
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
    const waiting = me === state.active ? other : me; // whichever of the two isn't on turn
    const canSpare = state.pending?.type === 'bump' && state.pending.targets.includes(waiting);
    const spare = h('input', { type: 'checkbox', checked: canSpare });
    const error = h('p', { className: 'error' });
    body.replaceChildren(mine.node, theirs.node, h('label', {}, 'Promises (not enforced)', terms),
      ...(canSpare ? [h('label', { className: 'check' }, spare, `${state.players[waiting].name} stays put`)] : []), error,
      button('Send offer', () => {
        const offer = { type: 'offer', from: me, to: other, give: mine.read(), get: theirs.read(),
          note: terms.value.trim(), spare: canSpare && spare.checked };
        try {
          apply(content, state, offer);
          act(offer);
          $('dialog').close();
        } catch (e) { error.textContent = e.message; }
      }, 'primary'), closeButton());
  };
  who.onchange = fill;
  openDialog('Make a deal', h('label', {}, 'With', who), body);
  fill();
};

$('quit').onclick = () => {
  const me = actor();
  openDialog('Declare bankruptcy?',
    h('p', { textContent: `${state.players[me].name} loses everything except their secret goal and starts again at Payday.${state.partnership ? " This also resets the pair’s shared cash and cards." : ""}` }),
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
    $(room?.phase === 'game' ? 'message' : 'lobby-error').textContent = message;
    if (room?.phase === 'game') render();
    else if (room) renderLobby();
  },
  onStatus(ok) {
    connected = ok;
    $('connection').textContent = $('status').textContent = ok ? '' : 'Connection lost. Reconnecting…';
    if (!ok) $('join').disabled = $('lobby-start').disabled = true;
  },
});
