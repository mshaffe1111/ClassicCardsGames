import { GAME_CLUB_STAKES_PROFILES } from './clubBankLedger';
import type { GameId, Suit } from './types';

export const QUICK_START_STORAGE_KEY = 'the_classics_quickstart_seen_v1' as const;

export interface ParsedMiniCardGlyph {
  raw: string;
  rankLabel: string;
  suit: Suit;
  suitSymbol: '♠' | '♥' | '♦' | '♣';
  isRed: boolean;
}

export interface QuickStartVisualStep {
  stepNumber: '1' | '2' | '3';
  verbHeading: string;
  /** Mini-card tokens (e.g. `['7♠', '7♥']`) rendered as crisp ivory card glyphs, never raw `[9♣]` ASCII brackets. */
  exampleCards: readonly string[];
  detail: string;
}

export interface BeginnerQuickStartCard {
  gameId: GameId;
  title: string;
  kicker: '15-SECOND QUICK START';
  /** <= 20 words: unmistakable plain-English win condition. */
  howYouWin: string;
  steps: readonly [QuickStartVisualStep, QuickStartVisualStep, QuickStartVisualStep];
  turnOneTip: string;
  clubStakesLine: string;
  ctaLabel: string;
}

export type SeenQuickStartMap = Partial<Record<GameId, boolean>>;

export const BEGINNER_QUICK_START_BY_GAME: Readonly<Record<GameId, BeginnerQuickStartCard>> = {
  go_fish: {
    gameId: 'go_fish',
    title: 'Go Fish',
    kicker: '15-SECOND QUICK START',
    howYouWin: 'Collect the most 4-of-a-kind Books (all 4 cards of one rank).',
    steps: [
      {
        stepNumber: '1',
        verbHeading: 'PICK A RIVAL & RANK',
        exampleCards: ['7♣'],
        detail: 'Tap a rival monitor, then tap a card rank you already hold to ask for matches.',
      },
      {
        stepNumber: '2',
        verbHeading: 'TAKE MATCHES OR FISH',
        exampleCards: ['7♠', '7♥'],
        detail: 'If they hold that rank, take them all and ask again! Otherwise draw 1 from the Pond.',
      },
      {
        stepNumber: '3',
        verbHeading: 'COMPLETE 4-CARD BOOKS',
        exampleCards: ['7♠', '7♥', '7♦', '7♣'],
        detail: 'Every 4-of-a-kind lays down automatically as 1 Book until all 13 Books are won.',
      },
    ],
    turnOneTip: 'Watch what rivals ask for — asking for Kings proves they are holding a King!',
    clubStakesLine: GAME_CLUB_STAKES_PROFILES.go_fish.careerHook,
    ctaLabel: 'Deal Go Fish ▸',
  },
  classic_war: {
    gameId: 'classic_war',
    title: 'Classic War',
    kicker: '15-SECOND QUICK START',
    howYouWin: 'Win every card in the 52-card deck (or lead after 26 rounds in Blitz 26).',
    steps: [
      {
        stepNumber: '1',
        verbHeading: 'FLIP HEAD-TO-HEAD',
        exampleCards: ['K♥', '6♥'],
        detail: 'Tap your deck to flip simultaneously — higher rank wins both cards (Ace is highest).',
      },
      {
        stepNumber: '2',
        verbHeading: 'TIE MEANS WAR!',
        exampleCards: ['Q♠', 'Q♦'],
        detail: 'Matching ranks trigger War: both seats stake 3 face-down burn cards.',
      },
      {
        stepNumber: '3',
        verbHeading: 'FLIP YOUR CHAMPION',
        exampleCards: ['A♠'],
        detail: 'Flip 1 decisive face-up Champion card — higher rank sweeps the entire War pile!',
      },
    ],
    turnOneTip: 'Try Tactical 3-Card mode in Table Setup to pick which card enters each clash!',
    clubStakesLine: GAME_CLUB_STAKES_PROFILES.classic_war.careerHook,
    ctaLabel: 'Start Duel ▸',
  },
  crazy_eights: {
    gameId: 'crazy_eights',
    title: 'Crazy Eights',
    kicker: '15-SECOND QUICK START',
    howYouWin: 'Empty your hand first to score points from cards trapped in rivals’ hands.',
    steps: [
      {
        stepNumber: '1',
        verbHeading: 'MATCH SUIT OR RANK',
        exampleCards: ['9♥', '2♥'],
        detail: 'Tap any bright card matching the center discard’s Suit (♥) or Rank (9).',
      },
      {
        stepNumber: '2',
        verbHeading: 'EIGHTS ARE WILD!',
        exampleCards: ['8♦'],
        detail: 'Play any 8 anytime to escape a tough suit and call a brand-new active suit.',
      },
      {
        stepNumber: '3',
        verbHeading: 'NO MATCH? DRAW',
        exampleCards: ['J♣'],
        detail: 'Tap Stock when you have no legal card. First player to target points wins the Purse!',
      },
    ],
    turnOneTip: 'Don’t hoard Wild 8s too long — getting caught holding an 8 gives the winner 50 pts!',
    clubStakesLine: GAME_CLUB_STAKES_PROFILES.crazy_eights.careerHook,
    ctaLabel: 'Deal Crazy Eights ▸',
  },
  old_maid: {
    gameId: 'old_maid',
    title: 'Old Maid',
    kicker: '15-SECOND QUICK START',
    howYouWin: 'Pair off every card in your hand to escape SAFE — don’t get left with the lone Queen!',
    steps: [
      {
        stepNumber: '1',
        verbHeading: 'LAY MATCHING PAIRS',
        exampleCards: ['6♠', '6♥'],
        detail: 'Tap Lay Pairs whenever two cards share a rank to clear them onto the felt.',
      },
      {
        stepNumber: '2',
        verbHeading: 'PLUCK BLIND FROM NEIGHBOR',
        exampleCards: ['Q♠'],
        detail: 'On your turn, tap 1 face-down card from the spotlighted rival’s fan.',
      },
      {
        stepNumber: '3',
        verbHeading: 'ESCAPE SAFE!',
        exampleCards: ['9♣', '9♦'],
        detail: 'Reach 0 cards and you are SAFE! Only the final player holding the lone Old Maid loses.',
      },
    ],
    turnOneTip: 'Tap Mix before a rival draws from you so they cannot track where the Queen moved!',
    clubStakesLine: GAME_CLUB_STAKES_PROFILES.old_maid.careerHook,
    ctaLabel: 'Deal Old Maid ▸',
  },
  gin_rummy: {
    gameId: 'gin_rummy',
    title: 'Gin Rummy',
    kicker: '15-SECOND QUICK START',
    howYouWin: 'Group 10 cards into Sets & Runs until leftover Deadwood points drop to 10 or less.',
    steps: [
      {
        stepNumber: '1',
        verbHeading: 'DRAW 1 CARD',
        exampleCards: ['4♦'],
        detail: 'Take the face-up Discard card if it helps a meld, or draw blind from Stock.',
      },
      {
        stepNumber: '2',
        verbHeading: 'BUILD SETS & RUNS',
        exampleCards: ['9♥', '10♥', 'J♥'],
        detail: 'Form 3+ of one rank or 3+ same-suit in sequence, then tap 1 unwanted card to discard.',
      },
      {
        stepNumber: '3',
        verbHeading: 'KNOCK (≤10) OR CRY GIN (0)!',
        exampleCards: ['K♠', 'K♦', 'K♣'],
        detail: 'Leftover cards count against you (J/Q/K = 10, A = 1). Hit ≤ 10 Deadwood to Knock or 0 for +25 Gin!',
      },
    ],
    turnOneTip: 'Shed unmatched 10s and Face cards early so a sudden rival Knock doesn’t trap you!',
    clubStakesLine: GAME_CLUB_STAKES_PROFILES.gin_rummy.careerHook,
    ctaLabel: 'Deal Gin Rummy ▸',
  },
  hearts: {
    gameId: 'hearts',
    title: 'Hearts',
    kicker: '15-SECOND QUICK START',
    howYouWin: 'LOWEST score wins! Dodge Hearts (+1 pt each) and the Queen of Spades (+13 pts).',
    steps: [
      {
        stepNumber: '1',
        verbHeading: 'PASS 3 DANGER CARDS',
        exampleCards: ['Q♠', 'A♥', 'K♥'],
        detail: 'Before Trick 1, pass 3 risky high cards to a neighbor. Two of Clubs leads Trick 1.',
      },
      {
        stepNumber: '2',
        verbHeading: 'FOLLOW THE LED SUIT',
        exampleCards: ['2♣', '10♣'],
        detail: 'Match the first card’s suit whenever able — highest card of that led suit wins the trick.',
      },
      {
        stepNumber: '3',
        verbHeading: 'DUMP PENALTIES OFF-SUIT',
        exampleCards: ['Q♠'],
        detail: 'Out of the led suit? Drop Queen of Spades (+13) or Hearts (+1) onto a rival’s trick!',
      },
    ],
    turnOneTip: 'Capture ALL 13 Hearts + Queen of Spades (26 pts) to Shoot the Moon and hit every rival for +26!',
    clubStakesLine: GAME_CLUB_STAKES_PROFILES.hearts.careerHook,
    ctaLabel: 'Deal Hearts ▸',
  },
  poker_holdem: {
    gameId: 'poker_holdem',
    title: 'Texas Hold’em',
    kicker: '15-SECOND QUICK START',
    howYouWin: 'Make the strongest 5-card poker hand (from your 2 cards + 5 board cards) or force Folds.',
    steps: [
      {
        stepNumber: '1',
        verbHeading: 'CHECK YOUR 2 HOLE CARDS',
        exampleCards: ['A♥', 'K♥'],
        detail: 'Your live best hand rank updates automatically on the bottom-left plaque.',
      },
      {
        stepNumber: '2',
        verbHeading: 'BET ACROSS 4 STREETS',
        exampleCards: ['Q♥', 'J♥', '10♥'],
        detail: 'Check, Call, Raise, or Fold pre-flop, then across the 3-card Flop, Turn, and River.',
      },
      {
        stepNumber: '3',
        verbHeading: 'WIN THE POT',
        exampleCards: ['A♠', 'A♦'],
        detail: 'Best 5-card hand at Showdown — or last player left after rivals Fold — takes the pot!',
      },
    ],
    turnOneTip: 'Tap Hint anytime for plain-English pot odds and optimal Check/Call/Raise advice.',
    clubStakesLine: GAME_CLUB_STAKES_PROFILES.poker_holdem.careerHook,
    ctaLabel: 'Deal Hold’em ▸',
  },
  blackjack: {
    gameId: 'blackjack',
    title: 'Blackjack',
    kicker: '15-SECOND QUICK START',
    howYouWin: 'Beat the House Dealer’s total as close to 21 as possible without going over (Busting).',
    steps: [
      {
        stepNumber: '1',
        verbHeading: 'COUNT TOWARD 21',
        exampleCards: ['A♠', 'K♦'],
        detail: '2–10 = face value, J/Q/K = 10, Ace = 11 or 1. Ace + 10-card deals Natural 21 (pays 3:2!).',
      },
      {
        stepNumber: '2',
        verbHeading: 'HIT, STAND, OR DOUBLE',
        exampleCards: ['8♠', '8♥'],
        detail: 'Hit for another card, Stand to hold, Double Down for 1 final card, or Split equal pairs.',
      },
      {
        stepNumber: '3',
        verbHeading: 'BEAT THE DEALER',
        exampleCards: ['10♥', '7♣'],
        detail: 'You play only vs. the Dealer (never against tablemates) — Dealer hits ≤ 16 and stands on 17+.',
      },
    ],
    turnOneTip: 'Tap Hint anytime for instant Vegas Basic Strategy guidance against the Dealer’s upcard.',
    clubStakesLine: GAME_CLUB_STAKES_PROFILES.blackjack.careerHook,
    ctaLabel: 'Deal Blackjack ▸',
  },
} as const;

export function getBeginnerQuickStartCard(gameId: GameId): BeginnerQuickStartCard {
  return BEGINNER_QUICK_START_BY_GAME[gameId] ?? BEGINNER_QUICK_START_BY_GAME.go_fish;
}

/** Parses `'10♥'` or `'Q♠'` into structured rank/suit tokens so UI renders ivory mini-card glyphs with zero regex duplication. */
export function parseMiniCardToken(token: string): ParsedMiniCardGlyph {
  const clean = token.trim();
  const suitChar = clean.slice(-1);
  const rankLabel = clean.slice(0, -1) || 'A';
  switch (suitChar) {
    case '♥':
      return { raw: clean, rankLabel, suit: 'hearts', suitSymbol: '♥', isRed: true };
    case '♦':
      return { raw: clean, rankLabel, suit: 'diamonds', suitSymbol: '♦', isRed: true };
    case '♣':
      return { raw: clean, rankLabel, suit: 'clubs', suitSymbol: '♣', isRed: false };
    case '♠':
    default:
      return { raw: clean, rankLabel, suit: 'spades', suitSymbol: '♠', isRed: false };
  }
}

export function shouldAutoShowBeginnerQuickStart(
  seenByGame: SeenQuickStartMap | undefined | null,
  gameId: GameId,
  options?: { isDailyChallenge?: boolean; quickStartEnabled?: boolean },
): boolean {
  if (options?.quickStartEnabled === false) return false;
  if (options?.isDailyChallenge) return false;
  return !Boolean(seenByGame?.[gameId]);
}

export function markBeginnerQuickStartSeen(
  seenByGame: SeenQuickStartMap | undefined | null,
  gameId: GameId,
): SeenQuickStartMap {
  return {
    ...(seenByGame ?? {}),
    [gameId]: true,
  };
}

/** Zero-collision `localStorage` reader so `main.ts` / `ParlorFolios.ts` can persist first-launch Quick-Start state immediately. */
export function loadSeenBeginnerQuickStartsFromStorage(): SeenQuickStartMap {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(QUICK_START_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          const out: SeenQuickStartMap = {};
          for (const gid of Object.keys(BEGINNER_QUICK_START_BY_GAME) as GameId[]) {
            if (parsed[gid] === true) out[gid] = true;
          }
          return out;
        }
      }
    }
  } catch {
    // Ignore storage read errors in restricted sandboxes / jsdom
  }
  return {};
}

export function hasSeenBeginnerQuickStartInStorage(gameId: GameId): boolean {
  return Boolean(loadSeenBeginnerQuickStartsFromStorage()[gameId]);
}

export function recordBeginnerQuickStartSeenInStorage(gameId: GameId): SeenQuickStartMap {
  const updated = markBeginnerQuickStartSeen(loadSeenBeginnerQuickStartsFromStorage(), gameId);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(QUICK_START_STORAGE_KEY, JSON.stringify(updated));
    }
  } catch {
    // Ignore storage write errors in restricted sandboxes / jsdom
  }
  return updated;
}
