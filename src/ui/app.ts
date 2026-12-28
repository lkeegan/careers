// Starts the page and passes each message from the server to the part that shows it.

import content from '../content/careers.ts';
import { waiting } from './actions.ts';
import { drawBoard, placeTokens, turnBoard } from './board.ts';
import { describeSpace } from './describe.ts';
import { closeDialogs } from './dialogs.ts';
import { $ } from './dom.ts';
import { follow, following, setFollowing } from './follow.ts';
import { refreshLanding, showLanding } from './landing.ts';
import { showLobby } from './lobby.ts';
import { connect } from './net.ts';
import { renderPanel } from './panel.ts';
import { playMove } from './playback.ts';
import { hideResult, placeResult } from './result.ts';
import { game, hasRoom, playing, room, setGame, setRoom } from './session.ts';
import { renderWinActions, showWinner } from './winner.ts';
import { zoomSquare } from './zoom.ts';
import type { Board } from './board.ts';
import type { RoomView } from '../server/room.ts';
import type { GameView } from '../types.ts';

let board: Board | null = null;
let animation: AbortController | null = null;

const show = (id: 'lobby' | 'game') => { for (const page of ['lobby', 'game']) $(page).hidden = page !== id; };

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

function clearGame() {
  stopAnimation();
  hideResult();
  setGame();
  board = null;
  closeDialogs();
}

function startBoard() {
  const drawn = drawBoard(content, (space, place) =>
    zoomSquare($('zoom'), content, drawn, place, `${space.name}. ${describeSpace(content, space)}`));
  $('board').replaceChildren(drawn.svg, drawn.tokens);
  return drawn;
}

function render() {
  board ??= startBoard();
  placeTokens(board, game().players, game().active);
  renderPanel();
}

const offerIds = (view?: RoomView) => String(view?.game?.offers.map((o) => o.id));

async function receive(next: RoomView) {
  const before = setRoom(next);
  $('lobby-error').textContent = '';
  if (next.phase === 'lobby') {
    clearGame();
    show('lobby');
    showLobby(before);
    return;
  }
  // The lobby in between is missed by a browser that was asleep.
  const old = before?.game;
  if (old && (next.game.turnNo < old.turnNo || (old.winner !== null && next.game.winner === null))) clearGame();
  // Presence updates can arrive during a roll. Keep the latest snapshot without
  // restarting the animation, and skip stale moves on reconnect.
  if (animation && before?.moves === next.moves) return;
  stopAnimation();
  const changed = before?.moves !== next.moves;
  if (changed) {
    $('message').textContent = '';
    if (before?.game?.pending) $('landing').close();
  }
  if (board && before?.game && next.moves === before.moves + 1 && next.game.playback?.length &&
      !document.hidden && !await animate(board, before.game, next.game)) return;
  const latest = room().game;
  if (!latest) return;
  setGame(latest);
  show('game');
  render();
  // Stay with whoever moved until the next player does.
  if (changed) follow(board!, latest.players[before?.game?.active ?? latest.active].pos);
  if (latest.winner !== null) {
    if (before?.game?.winner == null) showWinner();
    else if ($('win').open) renderWinActions();
  } else if (changed) showLanding(before, board);
  // Offers come and go without counting as moves.
  else if (offerIds(before) !== offerIds(next)) refreshLanding();
}

/** Play the move that led to `next`. Returns false if something newer replaced it. */
async function animate(on: Board, before: GameView, next: GameView) {
  const controller = new AbortController();
  animation = controller;
  lockChoices(true);
  try {
    await playMove(on, before, next.playback!, controller.signal);
  } catch (error) {
    console.error(error);
  }
  if (controller.signal.aborted) return false;
  stopAnimation();
  return true;
}

// Cancelling a deal or bankruptcy returns to the choice it was opened from.
$('dialog').onclose = () => {
  if (playing() && !animation && !waiting() && !$('landing').open) showLanding();
};

$('turn-board').onclick = () => {
  if (board) turnBoard(board);
  placeResult(true);
};

const followBox = $('follow');
followBox.checked = following();
followBox.onchange = () => {
  setFollowing(followBox.checked);
  if (board && !animation) follow(board, game().players[game().active].pos);
};

connect({
  onRoom: receive,
  onError(message) {
    $($('win').open ? 'win-error' : playing() ? 'message' : 'lobby-error').textContent = message;
    if (playing() && !animation) {
      render();
      refreshLanding(message);
    } else if (!playing() && hasRoom()) showLobby(room());
  },
  onStatus(ok) {
    $('connection').textContent = $('status').textContent = ok ? '' : 'Connection lost. Reconnecting…';
    if (!ok) $('join').disabled = $('lobby-start').disabled = true;
  },
});

// Lets the game be installed and always load its latest version. It plays fine without.
navigator.serviceWorker?.register('sw.js').catch(console.warn);
