import { describe, it, expect } from 'vitest';
import { bettingLabel, isStackOverPotLimit, maxBetOrRaiseTo } from './potLimit';
import type { GameState, Player } from '../types/game';

const player = (over: Partial<Player> = {}): Player => ({
  playerId: 'p1', name: 'A', stack: 1000, currentBet: 0, hasFolded: false, isAllIn: false,
  isDealer: false, isAwaitingRebuy: false, isEliminated: false, ...over,
});

const game = (over: Partial<GameState> = {}): GameState => ({
  players: [], pot: 30, currentBet: 20, activePlayerTurnId: 'p1', phase: 'PreFlop', dealerIndex: 0,
  smallBlind: 10, bigBlind: 20, minRaise: 20, isHandActive: true, pots: [], bettingStructure: 'PotLimit', ...over,
});

describe('potLimit', () => {
  it('computes preflop max raise-to as call + pot', () => {
    expect(maxBetOrRaiseTo(game(), player())).toBe(70);
  });

  it('counts the facing bet and the hero blind', () => {
    // SB (10 in) facing a raise to 70, pot 100: call 60 -> pot 160 -> raise to 230
    expect(maxBetOrRaiseTo(game({ pot: 100, currentBet: 70 }), player({ currentBet: 10 }))).toBe(230);
  });

  it('caps a bet at the pot when no bet exists', () => {
    expect(maxBetOrRaiseTo(game({ currentBet: 0, pot: 40 }), player())).toBe(40);
  });

  it('is stack-bound for No Limit', () => {
    expect(maxBetOrRaiseTo(game({ bettingStructure: 'NoLimit' }), player())).toBe(1000);
    expect(maxBetOrRaiseTo(game({ bettingStructure: undefined }), player())).toBe(1000);
  });

  it('never goes below the minimum legal bet', () => {
    expect(maxBetOrRaiseTo(game({ currentBet: 0, pot: 5 }), player())).toBe(20);
  });

  it('flags a stack that exceeds the cap only in Pot Limit', () => {
    expect(isStackOverPotLimit(game(), player())).toBe(true);
    expect(isStackOverPotLimit(game(), player({ stack: 60 }))).toBe(false);
    expect(isStackOverPotLimit(game(), player({ stack: 15 }))).toBe(false); // short call
    expect(isStackOverPotLimit(game({ bettingStructure: 'NoLimit' }), player())).toBe(false);
  });

  it('labels structures', () => {
    expect(bettingLabel('PotLimit')).toBe('Pot Limit');
    expect(bettingLabel(undefined)).toBe('No Limit');
  });
});
