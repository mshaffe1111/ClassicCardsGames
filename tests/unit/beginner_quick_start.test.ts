import { describe, expect, it } from 'vitest';
import {
  BEGINNER_QUICK_START_BY_GAME,
  getBeginnerQuickStartCard,
  markBeginnerQuickStartSeen,
  parseMiniCardToken,
  shouldAutoShowBeginnerQuickStart,
} from '../../src/core/beginnerQuickStart';
import { GAME_CLUB_STAKES_PROFILES } from '../../src/core/clubBankLedger';
import type { GameId } from '../../src/core/types';

const ALL_EIGHT_GAMES: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
];

describe('8-Game 15-Second Beginner Quick-Start Contract', () => {
  it('1. provides scannable 3-step <=15-second cards for all 8 games with zero [9♣] bracket pills, parsed card glyphs, and 1:1 Club Purse alignment', () => {
    for (const gameId of ALL_EIGHT_GAMES) {
      const card = getBeginnerQuickStartCard(gameId);
      expect(card.gameId).toBe(gameId);
      expect(card.kicker).toBe('15-SECOND QUICK START');
      expect(card.steps).toHaveLength(3);
      expect(card.howYouWin.split(/\s+/).length).toBeLessThanOrEqual(20);
      expect(card.clubStakesLine).toBe(GAME_CLUB_STAKES_PROFILES[gameId].careerHook);
      expect(card.ctaLabel.length).toBeGreaterThan(4);

      card.steps.forEach((step, idx) => {
        expect(step.stepNumber).toBe(String(idx + 1));
        expect(step.verbHeading.length).toBeGreaterThan(3);
        expect(step.exampleCards.length).toBeGreaterThanOrEqual(1);
        for (const tok of step.exampleCards) {
          const glyph = parseMiniCardToken(tok);
          expect(['♠', '♥', '♦', '♣']).toContain(glyph.suitSymbol);
          expect(glyph.rankLabel.length).toBeGreaterThanOrEqual(1);
        }
        // Hard ban on raw `[9♣]` HTML text pills (AGENTS.md §4.2)
        expect(step.detail).not.toMatch(/\[[0-9AJQK]+[♠♥♦♣]\]/);
        expect(step.detail.split(/\s+/).length).toBeLessThanOrEqual(22);
      });
    }
    expect(Object.keys(BEGINNER_QUICK_START_BY_GAME)).toHaveLength(8);
    expect(parseMiniCardToken('10♥')).toEqual({
      raw: '10♥',
      rankLabel: '10',
      suit: 'hearts',
      suitSymbol: '♥',
      isRed: true,
    });
  });

  it('2. auto-shows once on first launch of each game, skips Daily Challenges, and persists dismissal per game', () => {
    let seen = {};
    expect(shouldAutoShowBeginnerQuickStart(seen, 'go_fish')).toBe(true);
    expect(shouldAutoShowBeginnerQuickStart(seen, 'go_fish', { isDailyChallenge: true })).toBe(false);
    expect(shouldAutoShowBeginnerQuickStart(seen, 'go_fish', { quickStartEnabled: false })).toBe(false);

    seen = markBeginnerQuickStartSeen(seen, 'go_fish');
    expect(shouldAutoShowBeginnerQuickStart(seen, 'go_fish')).toBe(false);
    expect(shouldAutoShowBeginnerQuickStart(seen, 'hearts')).toBe(true);
  });
});
