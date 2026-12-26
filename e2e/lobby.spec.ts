import { expect, test } from './table.ts';

test('the front page fits the screen', async ({ table }) => {
  const page = await table.open('Ann');
  await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
  const { width, height, view } = await page.evaluate(() => {
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
    return { width: scrollWidth, height: scrollHeight, view: { width: clientWidth, height: clientHeight } };
  });
  expect(width).toBeLessThanOrEqual(view.width);
  expect(height).toBeLessThanOrEqual(view.height);
});

test('two players join, choose formulas and start', async ({ table }) => {
  const ann = await table.open('Ann');
  const bob = await table.open('Bob');
  for (const [page, name] of [[ann, 'Ann'], [bob, 'Bob']] as const) {
    await page.getByLabel('Your name').fill(name);
    await page.getByRole('button', { name: 'Join table' }).click();
    await expect(page.locator('#identity')).toHaveText(`Playing as ${name}`);
  }
  await expect(ann.getByRole('button', { name: 'Start game' })).toBeDisabled();
  for (const page of [ann, bob]) await page.getByRole('button', { name: 'Save formula' }).click();
  await ann.getByRole('button', { name: 'Start game' }).click();
  for (const page of [ann, bob]) await expect(page.locator('#board svg')).toBeVisible();
  await expect(ann.locator('#me')).toContainText('Ann (you)');
  await expect(ann.locator('#players')).toContainText('Bob');
});

test('a saved formula is shown and can be changed', async ({ table }) => {
  const page = await table.open('Ann');
  await page.getByLabel('Your name').fill('Ann');
  await page.getByRole('button', { name: 'Join table' }).click();
  const [coin, renown, joy] = ['coin', 'renown', 'joy'].map((name) => page.locator(`input[name=${name}]`));
  await coin.fill('30');
  await expect(renown).toHaveValue('20');
  await expect(joy).toHaveValue('10');
  await page.getByRole('button', { name: 'Save formula' }).click();
  await expect(page.locator('.formula span')).toHaveText(['£30,000', /20/, /10/]);
  await page.getByRole('button', { name: 'Change formula' }).click();
  await expect(coin).toHaveValue('30');
});

test('a refusal from the server is shown', async ({ table }) => {
  for (const name of ['Ann', 'Impostor']) {
    const page = await table.open(name);
    await page.getByLabel('Your name').fill('Ann');
    await page.getByRole('button', { name: 'Join table' }).click();
    if (name === 'Impostor') await expect(page.locator('#lobby-error')).toHaveText('That name is already in use.');
    else await expect(page.locator('#identity')).toHaveText('Playing as Ann');
  }
});
