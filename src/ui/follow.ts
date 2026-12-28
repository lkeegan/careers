// Optionally turns the board to follow play, so that the squares by the moving pawn read the right way up.

import { faceSpot } from './board.ts';
import { placeResult } from './result.ts';
import type { Board } from './board.ts';
import type { Position } from '../types.ts';

const key = 'careers-follow'; // chosen for each device

export const following = () => localStorage.getItem(key) === 'on';
export const setFollowing = (on: boolean) => localStorage.setItem(key, on ? 'on' : 'off');

/** Bring a pawn's side of the board to the bottom, if wanted. Returns whether the board had to turn. */
export function follow(board: Board, pos: Position) {
  if (!following() || !faceSpot(board, pos)) return false;
  placeResult(true);
  return true;
}
