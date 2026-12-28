// Optionally turns the board to follow play, so that the squares by the moving pawn read the right way up.

import { faceSpot } from './board.ts';
import { placeResult } from './result.ts';
import type { Board } from './board.ts';
import type { Position } from '../types.ts';

// Each window makes its own choice, and keeps it when reloaded. Windows of one browser share
// localStorage, so that only decides how a new window starts.
const key = 'careers-follow';
let on = (sessionStorage.getItem(key) ?? localStorage.getItem(key)) === 'on';
sessionStorage.setItem(key, on ? 'on' : 'off');

export const following = () => on;
export function setFollowing(choice: boolean) {
  on = choice;
  for (const storage of [sessionStorage, localStorage]) storage.setItem(key, on ? 'on' : 'off');
}

/** Bring a pawn's side of the board to the bottom, if wanted. Returns whether the board had to turn. */
export function follow(board: Board, pos: Position) {
  if (!on || !faceSpot(board, pos)) return false;
  placeResult(true);
  return true;
}
