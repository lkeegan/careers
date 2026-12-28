import content from '../src/content/careers.ts';
import { apply } from '../src/engine.ts';
import { handle } from '../src/server/room.ts';
import { appears, expect, giveMove, test } from './table.ts';

test('a move plays out, shows its result and passes the turn', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => { ann.pos = { ring: 9 }; giveMove(game, ann, 1); });
  const ann = await table.open('Ann', { animated: true });
  const bob = await table.open('Bob', { animated: true });
  await expect(ann.locator('#turn')).toHaveText('Your turn');
  await expect(bob.locator('#actions button')).toHaveCount(0);
  await ann.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  const result = ann.locator('#result');
  await expect(result).toContainText('Pay Food Bills');
  await expect(result).toContainText('−£250 cash');
  await expect(ann.getByRole('dialog')).toHaveCount(0);
  await expect(ann.locator('#turn')).toHaveText("Bob's turn");
  await expect(bob.locator('#turn')).toHaveText('Your turn');
  await expect(result).toBeEmpty(); // goes away by itself
});

test('everyone sees a result where the mover is', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann, bob], game) => {
    ann.pos = { ring: 9 }; bob.pos = { path: 'moon', step: 10 };
    giveMove(game, ann, 1); giveMove(game, bob, 1);
  });
  const [ann, bob, cat] = [await table.open('Ann'), await table.open('Bob'), await table.open('Cat')]; // Cat is watching
  const move = (page: typeof ann) => page.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await move(ann);
  // All at once, as it soon goes away.
  await Promise.all([
    expect(ann.locator('#result')).toContainText(/^Pay Food Bills/),
    ...[bob, cat].map((page) => expect(page.locator('#result')).toContainText('Ann: Pay Food Bills−£250 cash')),
  ]);
  await move(bob);
  const result = ann.locator('#result');
  await expect(result).toContainText('Bob: Successful landing+6 fame');
  // It appears over Bob's pawn, rather than sliding there from Ann's.
  expect(await result.evaluate((node) => node.getAnimations().filter((a) => a instanceof CSSTransition).length)).toBe(0);
  const message = (await result.boundingBox())!;
  const pawn = (await ann.locator('#board .token').nth(1).boundingBox())!;
  const middle = pawn.x + pawn.width / 2;
  expect(middle).toBeGreaterThan(message.x);
  expect(middle).toBeLessThan(message.x + message.width);
});

test('entering a career shows its price', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => { ann.pos = { ring: 4 }; ann.cash = 5000; giveMove(game, ann, 1); });
  const page = await table.open('Ann');
  await page.locator('#actions').getByRole('button', { name: 'Enter Farming for £1,000, using Move 1' }).click();
  await expect(page.locator('#result')).toContainText('+2 happiness');
  await expect(page.locator('#me')).toContainText('£4,000');
});

test('landing on someone can be settled with a deal', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann, bob], game) => {
    ann.pos = { ring: 9 };
    bob.pos = { ring: 10 };
    giveMove(game, ann, 1);
  });
  const ann = await table.open('Ann');
  const bob = await table.open('Bob');
  await ann.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  const panel = ann.locator('#choices');
  await expect(ann.locator('#actions button')).toHaveText(['Send Bob to Park Bench', 'Let Bob stay']);
  await expect(ann.locator('#situation')).toContainText('Pay Food Bills');
  await expect(ann.getByRole('dialog')).toHaveCount(0);

  // The choice is still there if a deal is abandoned.
  await panel.getByRole('button', { name: 'Make a deal' }).click();
  await ann.locator('#dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(ann.locator('#actions button')).toHaveCount(2);

  await bob.getByRole('button', { name: 'Make a deal' }).click();
  const deal = bob.locator('#dialog');
  await deal.getByRole('group', { name: 'Bob gives' }).getByLabel('Cash').fill('5000');
  await deal.getByRole('button', { name: 'Send offer' }).click();
  await expect(deal).toContainText('Not enough cash.');
  await deal.getByRole('group', { name: 'Bob gives' }).getByLabel('Cash').fill('300');
  await deal.getByRole('button', { name: 'Send offer' }).click();

  await expect(panel).toContainText('Bob gives £300.');
  await panel.getByRole('button', { name: 'Accept' }).click();
  await expect(ann.locator('#situation')).toBeEmpty();
  await expect(ann.locator('#result')).toContainText('−£');
  // Then a quarter of the £1,300 goes on groceries.
  await expect(ann.locator('#me')).toContainText('£975');
  expect(table.room.game!.players[1].pos).toEqual({ ring: 10 });
});

test('landing on the way in to a career has nothing to tell', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann, bob], game) => {
    ann.pos = { ring: 3 };
    bob.pos = { ring: 13 };
    giveMove(game, ann, 1);
    giveMove(game, bob, 1);
  });
  const ann = await table.open('Ann');
  const bob = await table.open('Bob');
  await ann.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await expect(ann.locator('#turn')).toHaveText("Bob's turn");
  await expect(ann.locator('#result')).toBeEmpty();

  // Bob lands on Ann, so there is something to decide, but nothing to read afterwards.
  await expect(bob.locator('#turn')).toHaveText('Your turn');
  table.room.game!.players[0].pos = { ring: 14 };
  await bob.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await bob.locator('#actions').getByRole('button', { name: 'Let Ann stay' }).click();
  await expect(bob.locator('#turn')).toHaveText("Ann's turn");
  await expect(bob.locator('#result')).toBeEmpty();
  await expect(ann.locator('#actions').getByRole('button', { name: 'Enter Going to Sea for £100' }).first()).toBeVisible();
});

test('a bumped player is catapulted to Park Bench', async ({ table }) => {
  table.deal(['Ann', 'Bob', 'Cat'], ([ann, bob], game) => {
    ann.pos = bob.pos = { ring: 24 };
    game.pending = { type: 'bump', targets: [1] };
  });
  const ann = await table.open('Ann', { animated: true });
  const tokens = ann.locator('#board .token');
  await ann.locator('#actions').getByRole('button', { name: 'Send Bob to Park Bench' }).click();
  await appears(ann, '.token .arm');
  await appears(ann, '.dust');
  await expect(ann.locator('.dust')).not.toBeAttached();
  // Bob is an ordinary pawn again, in the usual place.
  await expect(tokens.locator('.arm')).toHaveCount(0);
  expect(await tokens.evaluateAll((all) => all.map((token) => token.ariaLabel ?? token.getAttribute('aria-label')))).toEqual(['Ann', 'Bob', 'Cat']);
  await expect(tokens.nth(1)).toHaveAttribute('style', /translate\(150px, 150px\)/);
});

test('an ambulance takes a player to Hospital', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => { ann.pos = { path: 'uranium', step: 5 }; giveMove(game, ann, 1); });
  const page = await table.open('Ann', { animated: true });
  const tokens = page.locator('#board .token');
  await page.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await appears(page, '.ambulance');
  await expect(page.locator('.ambulance')).not.toBeAttached();
  await expect(tokens).toHaveCount(2);
  await expect(tokens.first()).toHaveAttribute('style', /translate\(150px, 1850px\)/);
  await expect(page.locator('#result')).toContainText('Moved to Hospital');
});

test('money rains on a player who lands on Payday', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann, bob], game) => { ann.pos = { ring: 30 }; bob.pos = { ring: 12 }; giveMove(game, ann, 2); });
  const page = await table.open('Ann', { animated: true });
  await page.locator('#actions').getByRole('button', { name: 'Use Move 2' }).click();
  await appears(page, '.money');
  await expect(page.locator('.money')).toHaveCount(0);
  await expect(page.locator('#board .token')).toHaveCount(2);
  await expect(page.locator('.arm')).toHaveCount(0);
  await expect(page.locator('#result')).toContainText('+£2,000 cash');
});

test('a player who arrives in Bermuda has a cocktail', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => { ann.pos = { ring: 22 }; giveMove(game, ann, 2); });
  const page = await table.open('Ann', { animated: true });
  await page.locator('#actions').getByRole('button', { name: 'Use Move 2' }).click();
  await appears(page, '.token:has(.cocktail):has(.sunglasses)');
  await expect(page.locator('#result')).toContainText('+4 happiness');
  await expect(page.locator('.cocktail, .sunglasses, .sunshine, .arm')).toHaveCount(0);
  await expect(page.locator('#board .token')).toHaveCount(2);
});

test('a rocket leaves when a player stops on a successful take-off', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => { ann.pos = { path: 'moon', step: 0 }; giveMove(game, ann, 1); });
  const page = await table.open('Ann', { animated: true });
  await page.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await appears(page, '.rocket');
  await expect(page.locator('#result')).toContainText('+6 fame');
  await expect(page.locator('.rocket, .dust, .arm')).toHaveCount(0);
  await expect(page.locator('#board .token')).toHaveCount(2);
});

test('a choice is brought into view', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => { ann.pos = { ring: content.ring.findIndex((space) => space.name === 'Yacht Harbour') - 1 }; ann.cash = 20_000; giveMove(game, ann, 1); });
  const page = await table.open('Ann');
  await page.setViewportSize({ width: 390, height: 640 });
  await page.evaluate(() => document.querySelector<HTMLElement>('#actions button:nth-child(2)')!.click()); // without scrolling to it
  await expect(page.locator('#situation')).toContainText('Yacht Harbour');
  await expect(page.getByRole('button', { name: 'No thanks' })).toBeInViewport({ ratio: 1 });
});

test('an amount is picked with a counter', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => { ann.pos = { ring: content.ring.findIndex((space) => space.name === 'Stock Market') - 1 }; ann.cash = 15_500; giveMove(game, ann, 1); });
  const page = await table.open('Ann');
  await page.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  const choices = page.locator('#actions');
  await expect(choices.getByRole('button')).toHaveText(['−', '+', 'Max', 'Buy 1 block for £3,000', 'No thanks']);
  await choices.getByRole('button', { name: 'Fewer' }).click({ force: true });
  await expect(choices.getByRole('status')).toHaveText('1');
  await choices.getByRole('button', { name: 'More' }).click();
  await expect(choices.getByRole('button', { name: 'Buy 2 blocks for £6,000' })).toBeVisible();
  await choices.getByRole('button', { name: 'As many as possible' }).click();
  await expect(choices.getByRole('status')).toHaveText('5');
  await choices.getByRole('button', { name: 'Fewer' }).click();
  // An offer arriving does not undo the picking.
  table.room = handle(table.room, 'Bob', { type: 'act', moves: table.room.moves,
    action: { type: 'offer', to: 0, give: { cash: 1, cards: [] }, get: {}, note: '', spare: false } }, new Set(['Ann', 'Bob']));
  table.broadcast();
  await expect(page.locator('#offers')).toContainText('Bob offers Ann a deal');
  await expect(choices.getByRole('status')).toHaveText('4');

  // Have the room roll dice that win back exactly what was spent.
  let rng = 0;
  while (apply(content, { ...table.room.game!, rng }, { type: 'gamble', count: 4 }).players[0].cash !== 15_500) rng++;
  const { getRandomValues } = crypto;
  crypto.getRandomValues = (array) => Object.assign(array!, { 0: rng });
  await choices.getByRole('button', { name: 'Buy 4 blocks for £12,000' }).click();
  await expect(page.locator('#result')).toContainText('Broke even');
  crypto.getRandomValues = getRandomValues;
  await expect(page.locator('#turn')).toHaveText("Bob's turn");
});

test('turning down or withdrawing an offer leaves the choice open', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann, bob], game) => {
    ann.pos = bob.pos = { ring: 10 };
    game.pending = { type: 'bump', targets: [1] };
  });
  const ann = await table.open('Ann');
  const bob = await table.open('Bob');
  const panel = ann.locator('#choices');
  const buttons = ann.locator('#actions button, #offers button');
  const choices = ['Send Bob to Park Bench', 'Let Bob stay'];
  const bobOffers = async () => {
    await bob.getByRole('button', { name: 'Make a deal' }).click();
    await bob.locator('#dialog').getByRole('button', { name: 'Send offer' }).click();
    await expect(buttons).toHaveText([...choices, 'Accept', 'Decline']);
  };
  await bobOffers();
  await panel.getByRole('button', { name: 'Decline' }).click();
  await expect(buttons).toHaveText(choices);

  await panel.getByRole('button', { name: 'Make a deal' }).click();
  await ann.locator('#dialog').getByRole('button', { name: 'Send offer' }).click();
  await panel.getByRole('button', { name: 'Withdraw' }).click();
  await expect(buttons).toHaveText(choices);

  // Bob can no longer afford the offer.
  await bobOffers();
  table.room.game!.offers[0].give.cash = 5000;
  await panel.getByRole('button', { name: 'Accept' }).click();
  await expect(panel).toContainText('Not enough cash.');
  await panel.getByRole('button', { name: 'Let Bob stay' }).click();
  await expect(ann.locator('#turn')).toHaveText("Bob's turn");
});

test('a bill that cannot be paid leads to bankruptcy, after confirming', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => { ann.pos = { ring: 1 }; ann.cash = 0; giveMove(game, ann, 1); });
  const page = await table.open('Ann');
  await page.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  const actions = page.locator('#actions');
  await expect(page.locator('#prompt')).toHaveText('You owe £100. Could a deal raise the money?');
  await expect(actions.getByRole('button')).toHaveText(['Go bankrupt and start again']);
  await actions.getByRole('button', { name: 'Go bankrupt' }).click();
  await page.locator('#dialog').getByRole('button', { name: 'Cancel' }).click();
  await actions.getByRole('button', { name: 'Go bankrupt' }).click();
  await page.locator('#dialog').getByRole('button', { name: 'Go bankrupt' }).click();
  await expect(page.locator('#turn')).toHaveText("Bob's turn");
  await expect(page.locator('#me')).toContainText('£1,000/');
  expect(table.room.game!.players[0].pos).toEqual({ ring: 0 });
});

test('a dropped connection recovers, and an offline seat can be taken over', async ({ table }) => {
  table.deal(['Ann', 'Bob'], () => {});
  const ann = await table.open('Ann');
  await table.drop('Ann');
  await expect(ann.locator('#status')).toContainText('Connection lost');
  await expect(ann.locator('#status')).toBeEmpty();
  await expect(ann.locator('#turn')).toHaveText('Your turn');

  const phone = await table.open('new phone');
  await expect(phone.locator('#prompt')).toHaveText('You are watching.');
  await phone.getByRole('button', { name: 'Rejoin as Bob' }).click();
  await expect(phone.locator('#me')).toContainText('Bob (you)');
});

test('the board turns and its pawns stay upright', async ({ table }) => {
  table.deal(['Ann', 'Bob'], () => {});
  const page = await table.open('Ann', { animated: true });
  const board = page.locator('#board > svg:first-child');
  const pawn = page.locator('.token').first();
  const angle = () => board.evaluate((node) => {
    const { a, b } = new DOMMatrix(getComputedStyle(node).transform);
    return Math.round(Math.atan2(b, a) * 180 / Math.PI);
  });
  const lean = () => pawn.evaluate((node) => {
    const { a, b } = (node as SVGGElement).getScreenCTM()!;
    return Math.abs(Math.round(Math.atan2(b, a) * 180 / Math.PI));
  });
  expect(await angle()).toBe(0);
  await page.getByRole('button', { name: 'Rotate board' }).click();
  await expect.poll(angle).toBe(90);
  expect(await lean()).toBe(0);
});

test('the board can turn to follow play', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann, bob], game) => {
    ann.pos = { ring: 9 }; bob.pos = { path: 'moon', step: 10 };
    giveMove(game, ann, 1); giveMove(game, bob, 1);
  });
  const [ann, bob] = [await table.open('Ann', { animated: true }), await table.open('Bob', { animated: true })];
  const lean = (page: typeof ann, square: string) => page.locator('#board').getByRole('button', { name: square, exact: true }).locator('text').first()
    .evaluate((node) => {
      const { a, b } = (node as SVGGraphicsElement).getScreenCTM()!;
      return Math.abs(Math.round(Math.atan2(b, a) * 180 / Math.PI));
    });
  expect(await lean(ann, 'Pay Food Bills')).toBe(90);
  const option = ann.getByRole('checkbox', { name: 'Turn the board to follow play' });
  await option.check();
  await expect.poll(() => lean(ann, 'Pay Food Bills')).toBe(0);
  // Another window of Bob's browser turns it on, which is no business of this one.
  await bob.evaluate(() => localStorage.setItem('careers-follow', 'on'));
  await ann.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await bob.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await expect(ann.locator('#result')).toContainText('Bob: Successful landing');
  await expect.poll(() => lean(ann, 'Successful landing')).toBe(0);
  // Bob's window is his own, and Ann's remembers what she chose.
  await expect(bob.locator('#result')).toContainText('Successful landing');
  expect(await lean(bob, 'Pay Food Bills')).toBe(90);
  await bob.reload();
  await expect(bob.getByRole('checkbox', { name: 'Turn the board to follow play' })).not.toBeChecked();
  await ann.reload();
  await expect(option).toBeChecked();
  await expect.poll(() => lean(ann, 'Pay Food Bills')).toBe(0);
});

test('a square opens in the middle of the screen and closes again', async ({ table }) => {
  table.deal(['Ann', 'Bob'], () => {});
  const page = await table.open('Ann', { animated: true });
  const zoom = page.locator('#zoom');
  await page.getByRole('button', { name: 'Park Bench' }).click();
  await expect(zoom).toBeVisible();
  // The upright layout covers the diagonal one from the board.
  await expect(zoom.getByText('Unemployed').last()).toBeVisible();
  await expect.poll(async () => {
    const box = await zoom.locator('svg').boundingBox();
    const { width, height } = page.viewportSize()!;
    return box && Math.round(Math.hypot(box.x + box.width / 2 - width / 2, box.y + box.height / 2 - height / 2));
  }).toBeLessThan(3);
  await page.mouse.click(5, 5);
  await expect(zoom).toBeHidden();
});

test('player cards list degrees and careers, but not the current square', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann, bob]) => {
    Object.assign(ann, { degree: 'science', experience: { sea: 2, business: 1 } });
    bob.skip = 1;
  });
  const page = await table.open('Ann');
  await expect(page.locator('#me .facts')).toHaveText(['Science degree · Going to Sea ×2 · Big Business']);
  await expect(page.locator('#players .facts')).toHaveText(['misses next turn']);
});

test('only the actions can be pressed while choosing one', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann, bob], game) => { ann.pos = { ring: 9 }; giveMove(game, ann, 1); giveMove(game, ann, 3); giveMove(game, bob, 2); });
  const page = await table.open('Ann');
  const cards = page.locator('.cards button');
  await expect(cards).toHaveCount(3);
  for (const card of await cards.all()) await expect(card).toBeDisabled();
  await expect(page.locator('.player').first()).toHaveCSS('opacity', '0.5');
  await page.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await expect(page.locator('#turn')).toHaveText("Bob's turn");
  await expect(cards).toHaveCount(2);
  for (const card of await cards.all()) await expect(card).toBeEnabled();
  await expect(page.locator('.player').first()).toHaveCSS('opacity', '1');
});

test('cards open to show their full wording', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => {
    game.active = 1; // cards cannot be opened while choosing an action
    const deck = game.decks.invite;
    ann.cards.push(...deck.splice(deck.findIndex((k) => k.doubleJoy), 1));
    giveMove(game, ann, 3);
  });
  const page = await table.open('Ann');
  const zoom = page.locator('#zoom');
  await page.locator('#me').getByRole('button', { name: 'Portsmouth Pride' }).click();
  await expect(page.getByRole('dialog', { name: 'SPECIAL OPPORTUNITY to go to Sea on the 4-masted schooner' })).toBeVisible();
  await expect(zoom.getByText('May save or sell.')).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(zoom).toBeHidden();
  await page.locator('#me').getByRole('button', { name: 'Experience · Move 3' }).click();
  await expect(page.getByRole('dialog', { name: 'EXPERIENCE CARD May move… 3 squares in place of throwing the dice' })).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(zoom).toBeHidden();
});

test('winning opens a party that only a new game ends', async ({ table }) => {
  table.deal(['Ann', 'Bob'], ([ann], game) => {
    Object.assign(ann, { pos: { ring: 9 }, cash: 30000, renown: 20, joy: 20 });
    giveMove(game, ann, 1);
  });
  const ann = await table.open('Ann', { animated: true });
  const bob = await table.open('Bob', { animated: true });
  const cat = await table.open('Cat', { animated: true });
  await ann.locator('#actions').getByRole('button', { name: 'Use Move 1' }).click();
  await expect(ann.getByRole('dialog', { name: 'You win!' })).toBeVisible();
  await expect(bob.getByRole('dialog', { name: 'Ann wins!' })).toBeVisible();
  await expect(cat.locator('#win')).toContainText('Waiting for a player to start a new game.');
  await ann.keyboard.press('Escape');
  await ann.keyboard.press('Escape');
  await expect(ann.locator('#win')).toBeVisible();
  await bob.getByRole('button', { name: 'Start new game' }).click();
  for (const page of [ann, bob]) await expect(page.getByRole('button', { name: 'Save formula' })).toBeVisible();
  await expect(cat.locator('#identity')).toHaveText('Who are you?');
});

test('a browser that missed the start of a new game catches up', async ({ table }) => {
  table.deal(['Ann', 'Bob', 'Cat'], ([ann], game) => {
    Object.assign(ann, { cash: 30000, renown: 20, joy: 20 });
    game.winner = 0;
    game.turnNo = 40;
  });
  const page = await table.open('Ann');
  await expect(page.locator('#win')).toBeVisible();
  // Ann's phone is asleep while the others start again without her.
  table.deal(['Bob', 'Cat'], () => {});
  table.room.moves = 9;
  await table.drop('Ann');
  await expect(page.locator('#turn')).toHaveText("Bob's turn");
  await expect(page.locator('#win')).toBeHidden();
  await expect(page.locator('.token')).toHaveCount(2);
});
