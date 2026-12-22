import type { BettingStructure, GameState, Player } from '../types/game';

export const BETTING_LABELS: Record<BettingStructure, string> = {
  NoLimit: 'No Limit',
  PotLimit: 'Pot Limit',
};

export function bettingLabel(structure: BettingStructure | undefined | null): string {
  return BETTING_LABELS[structure ?? 'NoLimit'] ?? BETTING_LABELS.NoLimit;
}

/**
 * Highest total street bet ("bet" / "raise to") the player may make. Mirrors the server's
 * GameEngine.GetMaxBetOrRaiseTo: stack-bound in No Limit; in Pot Limit the current bet plus the
 * pot after calling, never below the minimum legal bet/raise.
 */
export function maxBetOrRaiseTo(game: GameState, player: Player): number {
  const stackCap = player.stack + player.currentBet;
  if (game.bettingStructure !== 'PotLimit') return stackCap;

  const callAmount = Math.max(0, game.currentBet - player.currentBet);
  const potMax = game.currentBet + game.pot + callAmount;
  const minLegal = game.currentBet === 0 ? game.bigBlind : game.currentBet + game.minRaise;
  return Math.min(stackCap, Math.max(potMax, minLegal));
}

/** True when the player's whole stack is more than the pot-limit cap allows them to bet. */
export function isStackOverPotLimit(game: GameState, player: Player): boolean {
  if (game.bettingStructure !== 'PotLimit') return false;
  const total = player.stack + player.currentBet;
  return total > game.currentBet && total > maxBetOrRaiseTo(game, player);
}
