import { Page, expect } from '@playwright/test';

export interface CreateRoomOptions {
  startingStack?: number;
  smallBlind?: number;
  bigBlind?: number;
  /** Defaults to No Limit. */
  bettingStructure?: 'NoLimit' | 'PotLimit';
}

// Deployed environments keep production rate limits (create-room: 10/min per IP), unlike docker compose.
const ROOM_CREATE_INTERVAL_MS = Number(
  process.env.E2E_ROOM_CREATE_INTERVAL_MS ?? (process.env.E2E_BASE_URL ? 6_500 : 0),
);
let lastRoomCreateAt = 0;

/** Spaces out room creations so remote runs stay under the create-room rate limit. */
export async function paceRoomCreation(): Promise<void> {
  const waitMs = lastRoomCreateAt + ROOM_CREATE_INTERVAL_MS - Date.now();
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  lastRoomCreateAt = Date.now();
}

/**
 * Navigate to the create-room page, fill the form (no player names), submit,
 * and return the room code. After this call the page is at /room/CODE/lobby.
 */
export async function createRoom(page: Page, opts: CreateRoomOptions = {}): Promise<string> {
  const {
    startingStack = 1000,
    smallBlind = 10,
    bigBlind = 20,
    bettingStructure = 'NoLimit',
  } = opts;

  await paceRoomCreation();
  await page.goto('/');

  // Use a preset button if the values match one — avoids opening the collapsible custom section.
  const PRESETS: Array<{ name: string; stack: number; sb: number; bb: number }> = [
    { name: 'Casual',     stack: 1000, sb: 5,  bb: 10 },
    { name: 'Standard',   stack: 1000, sb: 10, bb: 20 },
    { name: 'Deep Stack', stack: 5000, sb: 25, bb: 50 },
  ];
  const preset = PRESETS.find(p => p.stack === startingStack && p.sb === smallBlind && p.bb === bigBlind);
  if (preset) {
    await page.getByRole('button', { name: preset.name }).click();
  } else {
    // Open the collapsible Custom Setup section before interacting with inputs
    await page.getByRole('button', { name: 'Custom Setup' }).click();
    await page.getByLabel('Starting Stack', { exact: true }).fill(String(startingStack));
    await page.getByLabel('Small Blind', { exact: true }).fill(String(smallBlind));
    await page.getByLabel('Big Blind', { exact: true }).fill(String(bigBlind));
  }

  if (bettingStructure === 'PotLimit') {
    const custom = page.getByRole('button', { name: 'Custom Setup' });
    if ((await custom.getAttribute('aria-expanded')) !== 'true') await custom.click();
    await page.getByTestId('betting-structure-potlimit').click();
  }

  await page.getByRole('button', { name: 'Create Game' }).click();

  // Navigates to lobby page
  await page.waitForURL('**/lobby', { timeout: 5_000 });

  // Extract room code from URL /room/CODE/lobby
  const url = page.url();
  const match = url.match(/\/room\/([A-Z0-9]{6})\/lobby/);
  return match?.[1] ?? '';
}

/**
 * Join a room by name. Page navigates to /room/CODE/lobby after joining.
 * If the game is already started, navigates to /join with the room code pre-filled.
 */
export async function joinRoomByName(page: Page, roomCode: string, playerName: string): Promise<void> {
  await page.goto(`/join?room=${roomCode}`);

  // Wait for name input to appear (game not yet started)
  await expect(page.getByLabel('Your Name')).toBeVisible({ timeout: 5_000 });
  await page.getByLabel('Your Name').fill(playerName);
  await page.getByRole('button', { name: 'Join Game' }).click();

  // Should navigate to lobby
  await page.waitForURL(`**/room/${roomCode}/lobby`);
}

/**
 * Start the game from the lobby (creator only).
 * After this call the page navigates to /room/CODE.
 */
export async function startGame(page: Page, roomCode: string): Promise<void> {
  await page.getByRole('button', { name: 'Start Game' }).click();
  await page.waitForURL(`**/room/${roomCode}`, { timeout: 5_000 });
}

/**
 * Full flow: create room, join as creator with a given name, then join a second player,
 * then start the game. Returns the room code.
 */
export async function createAndStartGame(
  creatorPage: Page,
  joinerPage: Page,
  creatorName = 'Alice',
  joinerName = 'Bob',
  opts: CreateRoomOptions = {}
): Promise<string> {
  const roomCode = await createRoom(creatorPage, opts);
  await joinRoomAsCreator(creatorPage, roomCode, creatorName);
  await joinRoomByName(joinerPage, roomCode, joinerName);
  // Wait for creator's lobby to show 2 players
  await expect(creatorPage.getByText('2 of 9 players')).toBeVisible({ timeout: 5_000 });
  await startGame(creatorPage, roomCode);
  return roomCode;
}

/**
 * Join as the creator from the lobby page (creator is already on the lobby page
 * after createRoom). Fills in the join form on the lobby.
 */
export async function joinRoomAsCreator(page: Page, roomCode: string, playerName: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`/room/${roomCode}/lobby`));
  await page.getByLabel('Your Name').fill(playerName);
  await page.getByRole('button', { name: 'Join Game' }).click();
  // Form disappears immediately once playerId is set (alreadyJoined = !!playerId)
  await expect(page.getByRole('button', { name: 'Join Game' })).not.toBeVisible({ timeout: 5_000 });
}

/**
 * Wait until the game state has loaded (the page shows game content, not "Connecting...").
 */
export async function waitForGameReady(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="game-page"]')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText('Connecting to game...')).not.toBeVisible({ timeout: 5_000 });
}

/**
 * Get the pot value currently displayed on the page.
 */
export async function getPot(page: Page): Promise<number> {
  const potEl = page.locator('[data-testid="pot-amount"]').first();
  const text = await potEl.textContent();
  return parseInt((text ?? '0').replace(/[$,]/g, ''), 10);
}

/**
 * Get the phase text from PhaseStepper.
 */
export async function getPhase(page: Page): Promise<string> {
  const phaseEl = page.locator('[data-testid="phase-indicator"]').first();
  return (await phaseEl.textContent()) ?? '';
}

