// The latest news from the server, shared by every part of the page.

import type { RoomView } from '../server/room.ts';
import type { GameView } from '../types.ts';

let latest: RoomView | undefined;
let shown: GameView | undefined;

/** The room as the server last described it. */
export function room(): RoomView {
  if (!latest) throw new Error('The server has not replied yet');
  return latest;
}

/** The game on screen. While a move plays, this is still the position before it. */
export function game(): GameView {
  if (!shown) throw new Error('No game is on screen');
  return shown;
}

export const hasRoom = () => latest !== undefined;
export const playing = () => shown !== undefined;
/** The seat this browser holds, if any. */
export const seatIn = ({ seats, you }: RoomView) => (you === null ? undefined : seats[you]);

/** Take in the latest room. Returns the one it replaces, if there was one. */
export function setRoom(next: RoomView) {
  const before = latest;
  latest = next;
  return before;
}
export const setGame = (next?: GameView) => { shown = next; };
