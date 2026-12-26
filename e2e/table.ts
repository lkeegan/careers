// A table that several browsers can share. The real room rules run inside the
// test, so a game can start from any position and nothing needs a server.
import { test as base, expect } from '@playwright/test';
import type { Browser, Page, WebSocketRoute } from '@playwright/test';
import content from '../src/content/careers.ts';
import { createGame } from '../src/engine.ts';
import { RoomError, handle, newRoom, roomView } from '../src/server/room.ts';
import type { ServerMessage } from '../src/server/room.ts';
import type { GameState, Player } from '../src/types.ts';

const SITE = 'http://careers.test/';

class Table {
  room = newRoom();
  problems: string[] = [];
  private sockets = new Map<string, WebSocketRoute>();
  private browser: Browser;

  constructor(browser: Browser) { this.browser = browser; }

  /** Put players in the middle of a game, with the first of them to move. */
  deal(names: string[], arrange: (players: Player[], game: GameState) => void) {
    const goal = { coin: 20, renown: 20, joy: 20 };
    const game = createGame(content, { players: names.map((name) => ({ name, goal })) });
    game.active = 0;
    arrange(game.players, game);
    this.room = { phase: 'game', seats: names.map((name) => ({ name, token: name, goal })), game, moves: 1 };
  }

  /** Open the page in a new browser. A player who has a seat gets it back. */
  async open(name: string): Promise<Page> {
    const context = await this.browser.newContext();
    await context.addInitScript((token) => localStorage.setItem('careers-seat', token), name);
    await context.route(`${SITE}**`, (route) => {
      const { pathname } = new URL(route.request().url());
      return route.fulfill({ path: `dist${pathname === '/' ? '/index.html' : pathname}` });
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => this.problems.push(`${name}: ${error}`));
    await page.routeWebSocket('**/api/socket', (socket) => {
      socket.onMessage((data) => this.receive(name, socket, String(data)));
    });
    await page.goto(SITE);
    await expect(page.locator('#connection')).toBeEmpty();
    return page;
  }

  /** Cut a browser off. It should notice and come back by itself. */
  async drop(name: string) {
    const socket = this.sockets.get(name);
    this.sockets.delete(name);
    await socket?.close();
    this.broadcast();
  }

  private receive(name: string, socket: WebSocketRoute, data: string) {
    if (data === 'ping') { socket.send('pong'); return; }
    const message = JSON.parse(data);
    if (message.type === 'hello') this.sockets.set(name, socket);
    else {
      try {
        this.room = handle(this.room, name, message, new Set(this.sockets.keys()));
      } catch (error) {
        if (!(error instanceof RoomError)) throw error;
        send(socket, { type: 'error', message: error.message });
        return;
      }
    }
    this.broadcast();
  }

  private broadcast() {
    const online = new Set(this.sockets.keys());
    for (const [name, socket] of this.sockets) send(socket, roomView(this.room, name, online));
  }
}

const send = (socket: WebSocketRoute, message: ServerMessage) => socket.send(JSON.stringify(message));

/** Hand a player a Move card that can be used straight away. */
export function giveMove(game: GameState, player: Player, steps: number) {
  const deck = game.decks.knowhow;
  const [card] = deck.splice(deck.findIndex((k) => k.steps === steps), 1);
  player.cards.push({ ...card, drawn: 0 });
}

export const test = base.extend<{ table: Table }>({
  table: async ({ browser }, use) => {
    const table = new Table(browser);
    await use(table);
    expect(table.problems).toEqual([]);
  },
});
export { expect };
