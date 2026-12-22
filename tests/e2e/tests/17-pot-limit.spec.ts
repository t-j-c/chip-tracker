import { test, expect, Browser } from '@playwright/test';
import { createRoom, joinRoomAsCreator, joinRoomByName, startGame, waitForGameReady } from '../helpers/game';

async function setupGame(browser: Browser, bettingStructure: 'NoLimit' | 'PotLimit') {
  const ctx1 = await browser.newContext();
  const ctx2 = await browser.newContext();
  const page1 = await ctx1.newPage();
  const page2 = await ctx2.newPage();

  const roomCode = await createRoom(page1, { bettingStructure });
  await expect(page1.getByTestId('lobby-betting-structure')).toHaveText(
    bettingStructure === 'PotLimit' ? 'Pot Limit' : 'No Limit',
  );
  await joinRoomAsCreator(page1, roomCode, 'Alice');
  await joinRoomByName(page2, roomCode, 'Bob');
  await expect(page1.getByText('2 of 9 players')).toBeVisible({ timeout: 5_000 });
  await startGame(page1, roomCode);
  await waitForGameReady(page1);
  await waitForGameReady(page2);

  const p1Active = await page1.getByText('Your Turn - Choose Action').isVisible();
  return { activePage: p1Active ? page1 : page2, ctx1, ctx2 };
}

test.describe('Pot Limit', () => {
  test('TC90 - pot limit game: header tag, raise capped at pot-sized, All-In hidden', async ({ browser }) => {
    const { activePage, ctx1, ctx2 } = await setupGame(browser, 'PotLimit');

    await expect(activePage.getByTestId('betting-structure-tag')).toHaveText('Pot Limit');
    // Heads-up pre-flop: dealer/SB (10 in) facing BB 20, pot 30 -> call 10 -> pot 40 -> raise to 20 + 40 = 60.
    await expect(activePage.getByRole('button', { name: /all.in/i })).toHaveCount(0);

    await activePage.getByRole('button', { name: 'Raise' }).click();
    await activePage.getByTestId('preset-pot').click();
    await expect(activePage.getByTestId('raise-amount-input')).toHaveText('$60');
    await expect(activePage.getByTestId('preset-all-in')).toHaveCount(0);

    await ctx1.close();
    await ctx2.close();
  });

  test('TC91 - no limit game: All-In stays available and raise max is the whole stack', async ({ browser }) => {
    const { activePage, ctx1, ctx2 } = await setupGame(browser, 'NoLimit');

    await expect(activePage.getByTestId('betting-structure-tag')).toHaveText('No Limit');
    await expect(activePage.getByRole('button', { name: /all.in/i })).toBeVisible();

    await activePage.getByRole('button', { name: 'Raise' }).click();
    await activePage.getByTestId('preset-all-in').click();
    await expect(activePage.getByTestId('raise-amount-input')).toHaveText('$1,000');

    await ctx1.close();
    await ctx2.close();
  });
});
