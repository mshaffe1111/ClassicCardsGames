// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { MASCOTS_CATALOG, getMascotDef } from '../../src/core/catalog';
import { mulberry32 } from '../../src/core/rng';
import type { Card, CpuPublicView, DifficultyTier, GameState, MascotId, Rank, Suit } from '../../src/core/types';
import type { ClubTableConfig } from '../../src/games/adapter';
import { createGameRng, physicalShuffleDeck } from '../../src/games/cardPhysicsRng';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  assertWarCardConservation52,
  chooseWarCpuCard,
  computeWarHint,
  createInitialWarState,
  getTotalWarCards,
  playWarDuelStep,
  shuffleHumanWarDeck,
  toWarCpuPublicView,
  type WarCpuPublicView,
  type WarState,
} from '../../src/games/classic-war';
import {
  applyCrazyEightsAction,
  assertCrazyEightsCardConservation52,
  chooseCrazyEightsCpuAction,
  createInitialCrazyEightsState,
  toCrazyEightsCpuPublicView,
  type CrazyEightsCpuPublicView,
  type CrazyEightsState,
} from '../../src/games/crazy-eights';
import {
  applyGinRummyAction,
  assertGinCardConservation52,
  chooseGinCpuAction,
  createInitialGinRummyState,
  solveOptimalDefenderShowdown,
  solveOptimalGinMelds,
  toGinCpuPublicView,
  type GinCpuPublicView,
  type GinRummyState,
} from '../../src/games/gin-rummy';
import {
  GoFishSession,
  applyGoFishAction,
  assertGoFishCardConservation52,
  assertScoreReconciliation,
  chooseCpuAction,
  createCpuMemory,
  createInitialGameState,
  createStandardDeck,
  evaluatePublicAskCandidates,
  getAskableRanks,
  getDistinctRanksInHand,
  getLegalActions,
  hasAnyLegalCapFourth,
  maybeGenerateCpuRackTell,
  toCpuPublicView,
  updateCpuMemory,
} from '../../src/games/go-fish';
import {
  JACK_OF_DIAMONDS_ID,
  QUEEN_OF_SPADES_ID,
  applyHeartsAction,
  assertHeartsCardConservation52,
  chooseCpuPassThree,
  chooseHeartsCpuCard,
  createInitialHeartsState,
  getLegalHeartsCards,
  toHeartsCpuPublicView,
  type HeartsCpuPublicView,
  type HeartsState,
} from '../../src/games/hearts';
import {
  OLD_MAID_CARD_ID,
  REMOVED_QUEEN_ID,
  applyOldMaidAction,
  assertOldMaidCardConservation51,
  chooseOldMaidCpuSlot,
  createInitialOldMaidState,
  getDonorIndex,
  toOldMaidCpuPublicView,
  type OldMaidCpuPublicView,
  type OldMaidState,
} from '../../src/games/old-maid';
import { MASCOT_AI_PERSONALITIES } from '../../src/games/personalities';
import {
  ParlorBanterEngine,
  countDistinctBanterCatalogSize,
  type BanterTrigger,
} from '../../src/ui/ParlorBanterEngine';

const ALL_SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const ALL_RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const ALL_TEN_MASCOTS: readonly MascotId[] = [
  'mochi',
  'barnaby',
  'vesper',
  'pip',
  'aldous',
  'bramwell',
  'rocco',
  'clover',
  'peacock',
  'chameleon',
];

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeTableCfg(overrides: Partial<ClubTableConfig> = {}): ClubTableConfig {
  return {
    gameId: 'go_fish',
    variantId: 'club',
    playerCount: 2,
    opponents: ['barnaby', 'vesper', 'pip'],
    difficulty: 'club',
    targetMode: 'quick',
    worldId: 'park_bench',
    deckId: 'hoyle_heritage',
    jumboIndex: true,
    autoPond: true,
    seed: 1001,
    ...overrides,
  };
}

/**
 * Strict full-deck invariant assertion: verifies exact card count (52 or 51), unique IDs,
 * exact 4 per rank (3 Queens in Old Maid), and exact 13 per suit (12 Clubs in Old Maid).
 */
function assertStrictDeckInvariants(
  cards: readonly Card[],
  label: string,
  oldMaid51 = false,
): void {
  const expectedTotal = oldMaid51 ? 51 : 52;
  if (cards.length !== expectedTotal) {
    throw new Error(`${label}: expected ${expectedTotal} cards, got ${cards.length}`);
  }
  const seen = new Set<string>();
  const rankCounts = new Map<Rank, number>();
  const suitCounts = new Map<Suit, number>();
  for (const c of cards) {
    if (oldMaid51 && c.id === REMOVED_QUEEN_ID) {
      throw new Error(`${label}: removed ${REMOVED_QUEEN_ID} leaked into Old Maid!`);
    }
    if (seen.has(c.id)) {
      throw new Error(`${label}: duplicate card ${c.id}`);
    }
    seen.add(c.id);
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
  }
  for (const r of ALL_RANKS) {
    const exp = oldMaid51 && r === 12 ? 3 : 4;
    if ((rankCounts.get(r) ?? 0) !== exp) {
      throw new Error(`${label}: rank ${r} count=${rankCounts.get(r) ?? 0} (expected ${exp})`);
    }
  }
  for (const s of ALL_SUITS) {
    const exp = oldMaid51 && s === 'clubs' ? 12 : 13;
    if ((suitCounts.get(s) ?? 0) !== exp) {
      throw new Error(`${label}: suit ${s} count=${suitCounts.get(s) ?? 0} (expected ${exp})`);
    }
  }
}

function collectGoFishCards(st: GameState): Card[] {
  return [...st.players.flatMap((p) => p.hand), ...st.pond, ...st.melds.flatMap((m) => m.cards)];
}

function collectWarCards(st: WarState): Card[] {
  return [
    ...st.players.flatMap((p) => [...p.drawDeck, ...p.reserve, ...p.spoils]),
    ...st.pot.map((e) => e.card),
  ];
}

function collectOldMaidCards(st: OldMaidState): Card[] {
  return [...st.players.flatMap((p) => p.hand), ...st.pairStacks.flatMap((ps) => ps.cards)];
}

function collectCrazyEightsCards(st: CrazyEightsState): Card[] {
  return [...st.players.flatMap((p) => p.hand), ...st.stock, ...st.discardPile];
}

function collectGinCards(st: GinRummyState): Card[] {
  return [...st.players.flatMap((p) => p.hand), ...st.stock, ...st.discardPile];
}

function collectHeartsCards(st: HeartsState): Card[] {
  return [
    ...st.players.flatMap((p) => [...p.hand, ...p.capturedCards]),
    ...st.currentTrick.map((t) => t.card),
  ];
}

// ============================================================================
// 1. CARD CONSERVATION STRESS SUITE (500+ HANDS ACROSS ALL 6 GAMES)
// ============================================================================
describe('1. Card Conservation Stress Suite (500+ Hands across All 6 Games, Modes, Seat Counts, Recycles & Undos)', () => {
  it('enforces exact 52-card (51-card Old Maid) rank/suit/ID conservation on EVERY step across 520+ hands', async () => {
    const yieldEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    let totalHands = 0;
    let totalStepsChecked = 0;
    let goFishUndos = 0;
    let goFishInteractiveHands = 0;
    let warUndos = 0;
    let warRecycles = 0;
    let oldMaidUndos = 0;
    let c8Undos = 0;
    let c8Recycles = 0;
    let ginUndos = 0;
    let heartsUndos = 0;

    // A. Go Fish: 100 hands (Club + Classic, 2P + 3P, interactiveHuman replies/melds + Undos via GoFishSession)
    for (let i = 0; i < 100; i += 1) {
      if (i > 0 && i % 20 === 0) await yieldEventLoop();
      const rulePreset = i % 2 === 0 ? 'classic' : 'club';
      const playerCount = (i % 3 === 0 ? 3 : 2) as 2 | 3;
      const interactiveHuman = i % 4 === 1;
      if (interactiveHuman) goFishInteractiveHands += 1;
      const opp1 = ALL_TEN_MASCOTS[i % 10];
      const opp2 = ALL_TEN_MASCOTS[(i + 3) % 10];
      const session = new GoFishSession(
        {
          rulePreset,
          playerCount,
          opponents: playerCount === 3 ? [opp1, opp2] : [opp1],
          difficulty: (['relaxed', 'club', 'master'] as const)[i % 3],
          targetMode: 'quick',
          autoPond: i % 4 !== 0,
          interactiveHuman,
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          jumboIndex: true,
          seed: 1000 + i * 19,
        },
        'Tester',
      );
      assertStrictDeckInvariants(collectGoFishCards(session.getState()), `gf:${i}:init`);
      assertGoFishCardConservation52(session.getState());
      let didUndo = false;
      let steps = 0;
      while (
        session.getState().phase !== 'hand_over' &&
        session.getState().phase !== 'match_over' &&
        steps < 400
      ) {
        steps += 1;
        const st = session.getState();
        if (!didUndo && i % 5 === 0 && session.isHumanTurn() && session.canUndo()) {
          expect(session.undo()).toBe(true);
          didUndo = true;
          goFishUndos += 1;
        } else if (session.isHumanTurn()) {
          if (st.phase === 'awaiting_human_reply') {
            session.replyToCpuAsk();
          } else if (st.phase === 'awaiting_pond_tap') {
            session.drawPond();
          } else {
            const neededMeldSize = rulePreset === 'club' ? 3 : 4;
            const counts = new Map<Rank, number>();
            for (const c of st.players[0].hand) {
              counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
            }
            const meldableRank = Array.from(counts.entries()).find(([, cnt]) => cnt >= neededMeldSize)?.[0];
            const cap = session.getCapableRanksForHuman();
            if (interactiveHuman && meldableRank !== undefined) {
              session.slamHumanMeld(meldableRank);
            } else if (cap.length > 0) {
              session.capFourth(cap[0]);
            } else {
              const targetId = session.getDefaultTargetId()!;
              const askable = st.players[0].hand.filter((c) => (counts.get(c.rank) ?? 0) < 4);
              const pickHand = askable.length > 0 ? askable : st.players[0].hand;
              const rank = pickHand[steps % pickHand.length].rank;
              session.ask(targetId, rank, false);
            }
          }
        } else {
          session.stepCpuTurn();
        }
        assertStrictDeckInvariants(collectGoFishCards(session.getState()), `gf:${i}:s${steps}`);
        totalStepsChecked += 1;
      }
      expect(['hand_over', 'match_over']).toContain(session.getState().phase);
      totalHands += 1;
    }

    // B. Classic War: 80 hands (Classic 52-card capture, Tactical 3-Card with shuffles & recycles, Blitz 26, with Undo)
    await yieldEventLoop();
    for (let i = 0; i < 80; i += 1) {
      if (i > 0 && i % 20 === 0) await yieldEventLoop();
      const mode = i < 20 ? 'classic' : i < 50 ? 'tactical' : 'blitz';
      const ctrl = new MultiGameController(
        makeTableCfg({
          gameId: 'classic_war',
          variantId: mode,
          opponents: [ALL_TEN_MASCOTS[i % 10]],
          difficulty: (['relaxed', 'club', 'master'] as const)[i % 3],
          seed: 2000 + i * 23,
        }),
        'Tester',
      );
      const getWar = () => (ctrl as unknown as { warState: WarState }).warState;
      assertStrictDeckInvariants(collectWarCards(getWar()), `war:${mode}:${i}:init`);
      let steps = 0;
      let didUndo = false;
      const maxSteps = mode === 'classic' ? 3000 : 250;
      while (!ctrl.isRoundOrMatchOver() && steps < maxSteps) {
        steps += 1;
        if (mode === 'tactical' && steps === 4) {
          ctrl.handleWarShuffleDeck();
          assertStrictDeckInvariants(collectWarCards(getWar()), `war:shuf:${i}`);
        }
        if (!didUndo && steps >= 6 && ctrl.canUndo()) {
          expect(ctrl.undo()).toBe(true);
          didUndo = true;
          warUndos += 1;
          assertStrictDeckInvariants(collectWarCards(getWar()), `war:undo:${i}`);
        }
        const prevSpoils = getWar().players.map((p) => p.spoils.length);
        ctrl.handlePrimaryCoinClick();
        const afterWar = getWar();
        if (
          mode === 'tactical' &&
          afterWar.players.some((p, ix) => prevSpoils[ix] > 0 && p.spoils.length < prevSpoils[ix])
        ) {
          warRecycles += 1;
        }
        assertWarCardConservation52(afterWar);
        assertStrictDeckInvariants(collectWarCards(afterWar), `war:${mode}:${i}:s${steps}`);
        totalStepsChecked += 1;
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      totalHands += 1;
    }

    // C. Old Maid: 90 hands (Classic + Tell-Hunter, 2P / 3P / 4P, manualHumanPairs & Undo)
    await yieldEventLoop();
    for (let i = 0; i < 90; i += 1) {
      if (i > 0 && i % 20 === 0) await yieldEventLoop();
      const mode = i % 2 === 0 ? 'classic' : 'tell_hunter';
      const pc = ([2, 3, 4] as const)[i % 3];
      const ctrl = new MultiGameController(
        makeTableCfg({
          gameId: 'old_maid',
          variantId: mode,
          playerCount: pc,
          opponents: [
            ALL_TEN_MASCOTS[i % 10],
            ALL_TEN_MASCOTS[(i + 2) % 10],
            ALL_TEN_MASCOTS[(i + 5) % 10],
          ],
          difficulty: (['relaxed', 'club', 'master'] as const)[i % 3],
          interactiveTableMode: i % 3 === 0,
          seed: 3000 + i * 29,
        }),
        'Tester',
      );
      const getOm = () => (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      assertStrictDeckInvariants(collectOldMaidCards(getOm()), `om:${mode}:${pc}:${i}:init`, true);
      let steps = 0;
      let didUndo = false;
      while (!ctrl.isRoundOrMatchOver() && steps < 300) {
        steps += 1;
        if (!didUndo && steps >= 4 && !ctrl.isCpuTurn() && ctrl.canUndo()) {
          expect(ctrl.undo()).toBe(true);
          didUndo = true;
          oldMaidUndos += 1;
          assertStrictDeckInvariants(collectOldMaidCards(getOm()), `om:undo:${i}`, true);
        }
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else {
          const vis = ctrl.getVisualState();
          if ((vis.holdableOldMaidPairCount ?? 0) > 0) {
            ctrl.handleLayOldMaidPairs();
          } else {
            const donor = vis.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0)!;
            ctrl.handleRivalBlindSlotClick(donor.playerId, steps % donor.handCount);
          }
        }
        assertOldMaidCardConservation51(getOm());
        assertStrictDeckInvariants(collectOldMaidCards(getOm()), `om:${mode}:${pc}:${i}:s${steps}`, true);
        totalStepsChecked += 1;
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      totalHands += 1;
    }

    // D. Crazy Eights: 90 hands (Classic Draw-Until-Playable + Countdown Club, 2P / 3P / 4P, stock recycles & Undo)
    await yieldEventLoop();
    for (let i = 0; i < 90; i += 1) {
      if (i > 0 && i % 20 === 0) await yieldEventLoop();
      const mode = i % 2 === 0 ? 'classic' : 'countdown_club';
      const pc = ([2, 3, 4] as const)[i % 3];
      const ctrl = new MultiGameController(
        makeTableCfg({
          gameId: 'crazy_eights',
          variantId: mode,
          playerCount: pc,
          opponents: [
            ALL_TEN_MASCOTS[i % 10],
            ALL_TEN_MASCOTS[(i + 4) % 10],
            ALL_TEN_MASCOTS[(i + 7) % 10],
          ],
          difficulty: (['relaxed', 'club', 'master'] as const)[i % 3],
          seed: 4000 + i * 31,
        }),
        'Tester',
      );
      const getC8 = () => (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      assertStrictDeckInvariants(collectCrazyEightsCards(getC8()), `c8:${mode}:${pc}:${i}:init`);
      let steps = 0;
      let didUndo = false;
      while (!ctrl.isRoundOrMatchOver() && steps < 900) {
        steps += 1;
        if (!didUndo && steps >= 4 && !ctrl.isCpuTurn() && ctrl.canUndo()) {
          expect(ctrl.undo()).toBe(true);
          didUndo = true;
          c8Undos += 1;
          assertStrictDeckInvariants(collectCrazyEightsCards(getC8()), `c8:undo:${i}`);
        }
        const prevStockLen = getC8().stock.length;
        const prevDiscardLen = getC8().discardPile.length;
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else {
          const vis = ctrl.getVisualState();
          if (vis.phase === 'choosing_wild_suit') {
            const suit = vis.humanHand.find((h) => h.card.rank !== 8)?.card.suit ?? 'spades';
            ctrl.handleWildSuitClick(suit);
          } else {
            const playable = vis.humanHand.find((h) => h.isPlayable);
            if (playable) {
              ctrl.directPlayOrAskHandCard(playable.card.id);
            } else if (ctrl.canHoldAndPassAfterDraw()) {
              ctrl.handleHoldAndPassAfterDraw();
            } else {
              ctrl.handlePondClick();
            }
          }
        }
        const afterC8 = getC8();
        if (afterC8.stock.length > prevStockLen && afterC8.discardPile.length < prevDiscardLen) {
          c8Recycles += 1;
        }
        assertCrazyEightsCardConservation52(afterC8);
        assertStrictDeckInvariants(collectCrazyEightsCards(afterC8), `c8:${mode}:${pc}:${i}:s${steps}`);
        totalStepsChecked += 1;
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      totalHands += 1;
    }

    // E. Gin Rummy: 80 hands (Standard + Oklahoma, Turn-1 Upcard Pass & Undo)
    await yieldEventLoop();
    for (let i = 0; i < 80; i += 1) {
      if (i > 0 && i % 20 === 0) await yieldEventLoop();
      const mode = i % 2 === 0 ? 'standard' : 'oklahoma';
      const ctrl = new MultiGameController(
        makeTableCfg({
          gameId: 'gin_rummy',
          variantId: mode,
          opponents: [ALL_TEN_MASCOTS[i % 10]],
          difficulty: (['relaxed', 'club', 'master'] as const)[i % 3],
          seed: 5000 + i * 37,
        }),
        'Tester',
      );
      const getGin = () => (ctrl as unknown as { ginState: GinRummyState }).ginState;
      assertStrictDeckInvariants(collectGinCards(getGin()), `gin:${mode}:${i}:init`);
      let steps = 0;
      let didUndo = false;
      while (!ctrl.isRoundOrMatchOver() && steps < 250) {
        steps += 1;
        if (!didUndo && steps >= 4 && !ctrl.isCpuTurn() && ctrl.canUndo()) {
          expect(ctrl.undo()).toBe(true);
          didUndo = true;
          ginUndos += 1;
          assertStrictDeckInvariants(collectGinCards(getGin()), `gin:undo:${i}`);
        }
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else {
          const vis = ctrl.getVisualState();
          if (vis.pond.isClickable) {
            ctrl.handlePondClick();
          } else if (vis.coin.enabled) {
            ctrl.handlePrimaryCoinClick();
          } else {
            const legal = vis.humanHand.find((h) => h.isPlayable)!;
            ctrl.directPlayOrAskHandCard(legal.card.id);
          }
        }
        assertGinCardConservation52(getGin());
        assertStrictDeckInvariants(collectGinCards(getGin()), `gin:${mode}:${i}:s${steps}`);
        totalStepsChecked += 1;
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      totalHands += 1;
    }

    // F. Hearts: 80 hands (Classic + Jack of Diamonds, 4P, Pass-3 + trick plays + mid-trick Undo)
    await yieldEventLoop();
    for (let i = 0; i < 80; i += 1) {
      if (i > 0 && i % 20 === 0) await yieldEventLoop();
      const mode = i % 2 === 0 ? 'classic' : 'jack_diamonds';
      const ctrl = new MultiGameController(
        makeTableCfg({
          gameId: 'hearts',
          variantId: mode,
          playerCount: 4,
          opponents: [
            ALL_TEN_MASCOTS[i % 10],
            ALL_TEN_MASCOTS[(i + 3) % 10],
            ALL_TEN_MASCOTS[(i + 6) % 10],
          ],
          difficulty: (['relaxed', 'club', 'master'] as const)[i % 3],
          seed: 6000 + i * 41,
        }),
        'Tester',
      );
      const getHrt = () => (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      assertStrictDeckInvariants(collectHeartsCards(getHrt()), `hrt:${mode}:${i}:init`);
      let steps = 0;
      let didUndo = false;
      while (!ctrl.isRoundOrMatchOver() && steps < 120) {
        steps += 1;
        if (!didUndo && steps >= 8 && !ctrl.isCpuTurn() && ctrl.canUndo()) {
          expect(ctrl.undo()).toBe(true);
          didUndo = true;
          heartsUndos += 1;
          assertStrictDeckInvariants(collectHeartsCards(getHrt()), `hrt:undo:${i}`);
        }
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else {
          const vis = ctrl.getVisualState();
          if (vis.phase === 'passing_cards') {
            for (const hc of vis.humanHand.slice(0, 3)) {
              ctrl.handleHandCardClick(hc.card.id);
            }
            ctrl.handlePassEnvelopeClick();
          } else {
            const legal = vis.humanHand.find((h) => h.isPlayable)!;
            ctrl.directPlayOrAskHandCard(legal.card.id);
          }
        }
        assertHeartsCardConservation52(getHrt());
        assertStrictDeckInvariants(collectHeartsCards(getHrt()), `hrt:${mode}:${i}:s${steps}`);
        totalStepsChecked += 1;
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      totalHands += 1;
    }

    expect(totalHands).toBe(520);
    expect(totalStepsChecked).toBeGreaterThan(25_000);
    // Explicitly prove interactive Go Fish, deck recycles, AND Undos across ALL 6 games actually fired!
    expect(goFishInteractiveHands).toBeGreaterThanOrEqual(20);
    expect(goFishUndos).toBeGreaterThan(0);
    expect(warUndos).toBeGreaterThan(0);
    expect(warRecycles).toBeGreaterThan(0);
    expect(oldMaidUndos).toBeGreaterThan(0);
    expect(c8Undos).toBeGreaterThan(0);
    expect(c8Recycles).toBeGreaterThan(0);
    expect(ginUndos).toBeGreaterThan(0);
    expect(heartsUndos).toBeGreaterThan(0);
  }, 90_000);
});

// ============================================================================
// 2. COMPILE-TIME & RUNTIME ZERO-PEEKING PERTURBATION INVARIANCE (ALL 6 GAMES)
// ============================================================================
type AssertNever<T extends never> = T;
type CompileTimeZeroPeekChecks = [
  AssertNever<Extract<keyof CpuPublicView['players'][number], 'hand'>>,
  AssertNever<Extract<keyof CpuPublicView, 'pond'>>,
  AssertNever<Extract<keyof NonNullable<CpuPublicView['activeTell']>, 'isBluff'>>,
  AssertNever<Extract<keyof WarCpuPublicView, 'opponentReserve' | 'drawDeck' | 'spoils' | 'players'>>,
  AssertNever<Extract<keyof OldMaidCpuPublicView, 'donorHand' | 'players'>>,
  AssertNever<Extract<keyof NonNullable<OldMaidCpuPublicView['donorTell']>, 'isBluff'>>,
  AssertNever<Extract<keyof CrazyEightsCpuPublicView['players'][number], 'hand'>>,
  AssertNever<Extract<keyof CrazyEightsCpuPublicView, 'stock'>>,
  AssertNever<Extract<keyof GinCpuPublicView, 'opponentHand' | 'stock' | 'players'>>,
  AssertNever<Extract<keyof HeartsCpuPublicView, 'players' | 'passedCardsBySeat'>>,
];
const _compileTimeZeroPeekOk: CompileTimeZeroPeekChecks = [] as unknown as CompileTimeZeroPeekChecks;

function _compileTimeRejectRawStates(
  gf: GameState,
  war: WarState,
  om: OldMaidState,
  c8: CrazyEightsState,
  gin: GinRummyState,
  hrt: HeartsState,
): void {
  // @ts-expect-error Raw GameState (with hidden hands/pond) must NEVER be accepted by chooseCpuAction
  chooseCpuAction(gf, createCpuMemory('cpu-1', 'master', 1), mulberry32(1));
  // @ts-expect-error Raw WarState must NEVER be accepted by chooseWarCpuCard
  chooseWarCpuCard(war, mulberry32(1));
  // @ts-expect-error Raw OldMaidState must NEVER be accepted by chooseOldMaidCpuSlot
  chooseOldMaidCpuSlot(om, mulberry32(1));
  // @ts-expect-error Raw CrazyEightsState must NEVER be accepted by chooseCrazyEightsCpuAction
  chooseCrazyEightsCpuAction(c8, mulberry32(1));
  // @ts-expect-error Raw GinRummyState must NEVER be accepted by chooseGinCpuAction
  chooseGinCpuAction(gin, mulberry32(1));
  // @ts-expect-error Raw HeartsState must NEVER be accepted by chooseHeartsCpuCard
  chooseHeartsCpuCard(hrt, mulberry32(1));
}
void _compileTimeZeroPeekOk;
void _compileTimeRejectRawStates;

describe('2. Compile-Time & Runtime Zero-Peeking Perturbation Invariance across All 6 Games', () => {
  const tiers: readonly DifficultyTier[] = ['relaxed', 'club', 'master'];

  it('enforces compile-time zero-peeking contracts and produces bit-for-bit identical CPU decisions when hidden hands, stock/pond order, bluff flags, and other seats Hearts passes are scrambled', () => {
    for (const difficulty of tiers) {
      // 1) Go Fish
      const gfA = createInitialGameState({
        rulePreset: 'club',
        playerCount: 3,
        opponents: ['vesper', 'bramwell'],
        difficulty,
        targetMode: 'standard',
        autoPond: true,
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: true,
        seed: 7101,
      });
      gfA.activePlayerIndex = 1;
      gfA.activeTell = {
        playerId: 'cpu-2',
        kind: 'tilt_peek',
        slotIndices: [0, 1],
        isBluff: false,
        hintCaption: 'shift',
        turnNumber: 1,
      };
      const gfB = structuredClone(gfA);
      const gfPool = [...gfB.players[0].hand, ...gfB.players[2].hand, ...gfB.pond].reverse();
      const h0Len = gfB.players[0].hand.length;
      const h2Len = gfB.players[2].hand.length;
      gfB.players[0].hand = gfPool.slice(0, h0Len);
      gfB.players[2].hand = gfPool.slice(h0Len, h0Len + h2Len);
      gfB.pond = gfPool.slice(h0Len + h2Len);
      gfB.activeTell!.isBluff = true;
      assertStrictDeckInvariants(collectGoFishCards(gfB), `zp-gf-${difficulty}`);

      const gfViewA = toCpuPublicView(gfA, 'cpu-1');
      const gfViewB = toCpuPublicView(gfB, 'cpu-1');
      expect(gfViewA.players.every((p) => !('hand' in p))).toBe(true);
      expect('isBluff' in (gfViewA.activeTell as Record<string, unknown>)).toBe(false);
      expect(gfViewA).toEqual(gfViewB);
      const gfMemA = updateCpuMemory(createCpuMemory('cpu-1', difficulty, 1), gfViewA, mulberry32(7));
      const gfMemB = updateCpuMemory(createCpuMemory('cpu-1', difficulty, 1), gfViewB, mulberry32(7));
      expect(chooseCpuAction(gfViewA, gfMemA, mulberry32(19))).toEqual(
        chooseCpuAction(gfViewB, gfMemB, mulberry32(19)),
      );

      // 2) Classic War (Tactical)
      const warA = createInitialWarState({
        mode: 'tactical',
        opponent: 'vesper',
        difficulty,
        seed: 7202,
      });
      const warB = structuredClone(warA);
      const warHidden = [
        ...warB.players[0].reserve,
        ...warB.players[0].drawDeck,
        ...warB.players[1].drawDeck,
      ].reverse();
      warB.players[0].reserve = warHidden.slice(0, 3);
      warB.players[0].drawDeck = warHidden.slice(3, 26);
      warB.players[1].drawDeck = warHidden.slice(26);
      assertStrictDeckInvariants(collectWarCards(warB), `zp-war-${difficulty}`);

      const warViewA = toWarCpuPublicView(warA);
      const warViewB = toWarCpuPublicView(warB);
      expect('opponentReserve' in (warViewA as unknown as Record<string, unknown>)).toBe(false);
      expect(warViewA).toEqual(warViewB);
      expect(chooseWarCpuCard(warViewA, mulberry32(23))).toEqual(
        chooseWarCpuCard(warViewB, mulberry32(23)),
      );

      // 3) Old Maid (Tell-Hunter)
      const omA = createInitialOldMaidState({
        mode: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'chameleon'],
        difficulty,
        targetMode: 'standard',
        seed: 7303,
      });
      omA.activePlayerIndex = 1;
      const omDonorIdx = getDonorIndex(omA.players, 1);
      omA.donorTell = {
        donorId: omA.players[omDonorIdx].id,
        kind: 'glint_pulse',
        slotIndex: 0,
        isBluff: false,
        caption: 'glint',
      };
      const omB = structuredClone(omA);
      const omOtherCards = omB.players
        .filter((_, ix) => ix !== 1)
        .flatMap((p) => p.hand)
        .reverse();
      let omCur = 0;
      omB.players.forEach((p, ix) => {
        if (ix !== 1) {
          p.hand = omOtherCards.slice(omCur, omCur + p.hand.length);
          omCur += p.hand.length;
        }
      });
      omB.donorTell!.isBluff = true;
      assertStrictDeckInvariants(collectOldMaidCards(omB), `zp-om-${difficulty}`, true);

      const omViewA = toOldMaidCpuPublicView(omA);
      const omViewB = toOldMaidCpuPublicView(omB);
      expect('donorHand' in (omViewA as unknown as Record<string, unknown>)).toBe(false);
      expect('isBluff' in ((omViewA.donorTell ?? {}) as Record<string, unknown>)).toBe(false);
      expect(omViewA).toEqual(omViewB);
      expect(chooseOldMaidCpuSlot(omViewA, mulberry32(29))).toEqual(
        chooseOldMaidCpuSlot(omViewB, mulberry32(29)),
      );

      // 4) Crazy Eights
      const c8A = createInitialCrazyEightsState({
        mode: 'countdown_club',
        playerCount: 3,
        opponents: ['rocco', 'vesper'],
        difficulty,
        targetMode: 'standard',
        seed: 7404,
      });
      c8A.activePlayerIndex = 1;
      const c8B = structuredClone(c8A);
      const c8Hidden = [...c8B.players[0].hand, ...c8B.players[2].hand, ...c8B.stock].reverse();
      const c8H0 = c8B.players[0].hand.length;
      const c8H2 = c8B.players[2].hand.length;
      c8B.players[0].hand = c8Hidden.slice(0, c8H0);
      c8B.players[2].hand = c8Hidden.slice(c8H0, c8H0 + c8H2);
      c8B.stock = c8Hidden.slice(c8H0 + c8H2);
      assertStrictDeckInvariants(collectCrazyEightsCards(c8B), `zp-c8-${difficulty}`);

      const c8ViewA = toCrazyEightsCpuPublicView(c8A, 'cpu-1');
      const c8ViewB = toCrazyEightsCpuPublicView(c8B, 'cpu-1');
      expect(c8ViewA.players.every((p) => !('hand' in p))).toBe(true);
      expect(c8ViewA).toEqual(c8ViewB);
      expect(chooseCrazyEightsCpuAction(c8ViewA, mulberry32(31))).toEqual(
        chooseCrazyEightsCpuAction(c8ViewB, mulberry32(31)),
      );

      // 5) Gin Rummy (BOTH 'drawing' and 'discarding' phases!)
      const ginA = createInitialGinRummyState({
        mode: 'standard',
        opponent: 'vesper',
        difficulty,
        targetMode: 'standard',
        seed: 7505,
      });
      ginA.activePlayerIndex = 1;
      ginA.firstUpcardPhase = undefined;
      const ginB = structuredClone(ginA);
      const ginHidden = [...ginB.players[0].hand, ...ginB.stock].reverse();
      ginB.players[0].hand = ginHidden.slice(0, 10);
      ginB.stock = ginHidden.slice(10);
      assertStrictDeckInvariants(collectGinCards(ginB), `zp-gin-${difficulty}`);

      const ginViewA = toGinCpuPublicView(ginA, 'cpu-1');
      const ginViewB = toGinCpuPublicView(ginB, 'cpu-1');
      expect('opponentHand' in (ginViewA as unknown as Record<string, unknown>)).toBe(false);
      expect('stock' in (ginViewA as unknown as Record<string, unknown>)).toBe(false);
      expect(ginViewA).toEqual(ginViewB);
      expect(chooseGinCpuAction(ginViewA, mulberry32(37))).toEqual(
        chooseGinCpuAction(ginViewB, mulberry32(37)),
      );

      // Also verify Gin 'discarding' phase perturbation invariance (11-card CPU hand)
      const ginDiscA = applyGinRummyAction(ginA, { type: 'DRAW_DISCARD', actorId: 'cpu-1' });
      const ginDiscB = applyGinRummyAction(ginB, { type: 'DRAW_DISCARD', actorId: 'cpu-1' });
      const ginDiscViewA = toGinCpuPublicView(ginDiscA, 'cpu-1');
      const ginDiscViewB = toGinCpuPublicView(ginDiscB, 'cpu-1');
      expect(ginDiscViewA).toEqual(ginDiscViewB);
      expect(chooseGinCpuAction(ginDiscViewA, mulberry32(39))).toEqual(
        chooseGinCpuAction(ginDiscViewB, mulberry32(39)),
      );

      // 6) Hearts — scramble all 3 rival hands AND scramble other seats' passedCardsBySeat!
      let hrtA = createInitialHeartsState({
        mode: 'jack_diamonds',
        opponents: ['vesper', 'aldous', 'bramwell'],
        difficulty,
        targetMode: 'standard',
        seed: 7606,
      });
      for (const c of hrtA.players[0].hand.slice(0, 3)) {
        hrtA = applyHeartsAction(hrtA, { type: 'TOGGLE_PASS_CARD', cardId: c.id });
      }
      hrtA = applyHeartsAction(hrtA, { type: 'CONFIRM_PASS' });
      // Advance to Trick 2 so seat 1 has multiple legal choices
      for (let t = 0; t < 4; t += 1) {
        const sIdx = hrtA.activePlayerIndex;
        const legal = getLegalHeartsCards(hrtA, sIdx);
        hrtA = applyHeartsAction(hrtA, {
          type: 'PLAY_CARD',
          actorId: hrtA.players[sIdx].id,
          cardId: legal[0].id,
        });
      }
      hrtA.activePlayerIndex = 1;
      const hrtB = structuredClone(hrtA);
      const hrtHidden = [
        ...hrtB.players[0].hand,
        ...hrtB.players[2].hand,
        ...hrtB.players[3].hand,
      ].reverse();
      const s0Len = hrtB.players[0].hand.length;
      const s2Len = hrtB.players[2].hand.length;
      hrtB.players[0].hand = hrtHidden.slice(0, s0Len);
      hrtB.players[2].hand = hrtHidden.slice(s0Len, s0Len + s2Len);
      hrtB.players[3].hand = hrtHidden.slice(s0Len + s2Len);
      // Scramble OTHER seats' passedCardsBySeat while keeping cpu-1's own pass record intact
      if (hrtB.passedCardsBySeat) {
        hrtB.passedCardsBySeat.human = {
          recipientId: 'cpu-1',
          cards: [card('clubs', 2), card('clubs', 3), card('clubs', 4)],
        };
        hrtB.passedCardsBySeat['cpu-2'] = {
          recipientId: 'cpu-3',
          cards: [card('diamonds', 2), card('diamonds', 3), card('diamonds', 4)],
        };
      }
      assertStrictDeckInvariants(collectHeartsCards(hrtB), `zp-hrt-${difficulty}`);

      const hrtViewA = toHeartsCpuPublicView(hrtA, 1);
      const hrtViewB = toHeartsCpuPublicView(hrtB, 1);
      expect('players' in (hrtViewA as unknown as Record<string, unknown>)).toBe(false);
      expect('passedCardsBySeat' in (hrtViewA as unknown as Record<string, unknown>)).toBe(false);
      expect(hrtViewA).toEqual(hrtViewB);
      expect(chooseHeartsCpuCard(hrtViewA, mulberry32(41))).toEqual(
        chooseHeartsCpuCard(hrtViewB, mulberry32(41)),
      );
    }
  });
});

// ============================================================================
// 3. VERBATIM TRADITIONAL RULES & BUG REGRESSION PROOFS FOR ALL 6 GAMES
// ============================================================================
describe('3A. Go Fish — Verbatim Traditional Rules, Anti-Frenzy, Refill Flights, Human Reply & Memory Polish', () => {
  it('enforces Classic 1-pt Books, 1-card empty-hand draw, 3P all-13-Books completion, zero mid-turn victim refill, and no 4-of-a-kind farming', () => {
    const deck = createStandardDeck();
    const byRank = new Map<Rank, Card[]>();
    for (const c of deck) {
      const arr = byRank.get(c.rank) ?? [];
      arr.push(c);
      byRank.set(c.rank, arr);
    }

    // 1. Classic 1-pt Book + 1-card empty-hand refill (NOT 3-card) + zero mid-turn victim refill
    const st = createInitialGameState({
      rulePreset: 'classic',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      targetMode: 'quick',
      autoPond: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 801,
    });
    st.melds = ([2, 3, 4, 5, 6, 7, 8, 9, 10] as Rank[]).map((r, ix) => ({
      id: `m-${r}`,
      ownerId: ix % 2 === 0 ? 'human' : 'cpu-1',
      rank: r,
      kind: 'book',
      cards: byRank.get(r)!,
      pointsAwarded: 1,
    }));
    // Human holds 3 Jacks; cpu-1 holds ONLY the 4th Jack; cpu-2 holds 3 Queens + 1 King; Pond holds 4 Aces + 3 Kings + 1 Queen
    const jacks = byRank.get(11)!;
    const queens = byRank.get(12)!;
    const kings = byRank.get(13)!;
    const aces = byRank.get(14)!;
    st.players[0].hand = [jacks[0], jacks[1], jacks[2]];
    st.players[1].hand = [jacks[3]];
    st.players[2].hand = [queens[0], queens[1], queens[2], kings[0]];
    st.pond = [queens[3], kings[1], kings[2], kings[3], ...aces];
    st.players.forEach((p) => {
      p.score = 0;
      p.meldsCount = 0;
      p.breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    });
    st.activePlayerIndex = 0;
    st.phase = 'awaiting_ask';
    assertStrictDeckInvariants(collectGoFishCards(st), 'gf-classic-setup');

    const afterHit = applyGoFishAction(st, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 11,
    });
    assertStrictDeckInvariants(collectGoFishCards(afterHit), 'gf-classic-afterHit');
    // Classic Book scores exactly 1 pt!
    expect(afterHit.players[0].breakdown.triosOrBooks).toBe(1);
    expect(afterHit.players[0].score).toBe(1);
    // Human emptied hand -> drew EXACTLY 1 card in Classic!
    expect(afterHit.players[0].hand).toHaveLength(1);
    // Zero mid-turn victim refill: cpu-1 stays at 0 cards until cpu-1's own turn!
    expect(afterHit.players[1].hand).toHaveLength(0);
    // Human still has a non-empty opponent (cpu-2) and keeps turn in Classic!
    expect(afterHit.activePlayerIndex).toBe(0);
    expect(afterHit.phase).toBe('awaiting_ask');

    // 2. 3P all-13-Books completion when pond is empty and 1 seat empties!
    const st3p = structuredClone(st);
    st3p.melds = ([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as Rank[]).map((r, ix) => ({
      id: `m3-${r}`,
      ownerId: ix % 2 === 0 ? 'human' : 'cpu-1',
      rank: r,
      kind: 'book',
      cards: byRank.get(r)!,
      pointsAwarded: 1,
    }));
    st3p.pond = [];
    st3p.players[0].hand = [kings[0], kings[1], aces[0]];
    st3p.players[1].hand = [kings[2], kings[3]];
    st3p.players[2].hand = [aces[1], aces[2], aces[3]];
    st3p.activePlayerIndex = 0;
    st3p.phase = 'awaiting_ask';
    assertStrictDeckInvariants(collectGoFishCards(st3p), 'gf-3p-endgame');

    // Human steals both Kings from cpu-1 -> cpu-1 now has 0 cards & pond is empty, BUT human & cpu-2 still hold the Aces!
    // Hand MUST NOT end at 12 Books — must continue so all 13 Books are completed!
    const afterBook12 = applyGoFishAction(st3p, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 13,
    });
    expect(afterBook12.melds).toHaveLength(12);
    expect(afterBook12.players[1].hand).toHaveLength(0);
    expect(afterBook12.phase).toBe('awaiting_ask');

    const afterBook13 = applyGoFishAction(afterBook12, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-2',
      rank: 14,
    });
    expect(afterBook13.melds).toHaveLength(13);
    expect(afterBook13.players.every((p) => p.hand.length === 0)).toBe(true);
    expect(['hand_over', 'match_over']).toContain(afterBook13.phase);

    // 3. No 4-of-a-kind farming: asking for a rank you already hold all 4 of throws!
    const farmState = createInitialGameState({
      rulePreset: 'classic',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'quick',
      autoPond: true,
      interactiveHuman: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 802,
    });
    farmState.activePlayerIndex = 0;
    farmState.phase = 'awaiting_ask';
    farmState.players[0].hand = [...aces, kings[0]];
    farmState.players[1].hand = [kings[1], queens[0]];
    expect(() =>
      applyGoFishAction(farmState, {
        type: 'ASK',
        actorId: 'human',
        targetId: 'cpu-1',
        rank: 14,
      }),
    ).toThrow(/already holds all 4/);
  });

  it('enforces Club anti-frenzy turn cap after empty-hand refill, session live recentHistory, refill CardFlightSpecs, awaiting_human_reply lifting + callHook, and 0-draw memory retention', () => {
    const deck = createStandardDeck();
    const byRank = new Map<Rank, Card[]>();
    for (const c of deck) {
      const arr = byRank.get(c.rank) ?? [];
      arr.push(c);
      byRank.set(c.rank, arr);
    }

    // 1. Club anti-frenzy cap + refill CardFlightSpecs + go_fish_refill DirectorGameplayBeat
    const ctrl = new MultiGameController(
      makeTableCfg({
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 2,
        opponents: ['barnaby'],
        autoPond: true,
        interactiveTableMode: false,
        seed: 803,
      }),
      'You',
    );
    const st = ctrl.getGoFishAnalyticsPair()!.state;
    const ranksToMeld: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10];
    st.melds = ranksToMeld.map((r) => ({
      id: `cm-${r}`,
      ownerId: 'cpu-1',
      rank: r,
      kind: 'trio',
      cards: byRank.get(r)!,
      cappedById: 'cpu-1',
      pointsAwarded: 40,
    }));
    const jacks = byRank.get(11)!;
    const queens = byRank.get(12)!;
    const kings = byRank.get(13)!;
    const aces = byRank.get(14)!;
    st.players[0].hand = [jacks[0], jacks[1]];
    st.players[1].hand = [jacks[2], queens[0], queens[1]];
    st.pond = [jacks[3], queens[2], queens[3], ...kings, ...aces];
    st.activePlayerIndex = 0;
    st.phase = 'awaiting_ask';
    assertStrictDeckInvariants(collectGoFishCards(st), 'gf-club-refill');

    const res = ctrl.directPlayOrAskHandCard(jacks[0].id, 'cpu-1');
    expect(res).not.toBeNull();
    // Anti-frenzy cap: emptying hand & refilling 3 cards in Club ends turn cleanly (passes to cpu-1)!
    expect(ctrl.getGoFishAnalyticsPair()!.state.activePlayerIndex).toBe(1);
    expect(ctrl.getGoFishAnalyticsPair()!.state.players[0].hand).toHaveLength(3);
    // Refill CardFlightSpecs emitted from 'pond' -> 'human' AND directorBeat 'go_fish_refill' emitted!
    const refillFlights = (res!.flights ?? []).filter(
      (f) => f.from === 'pond' && f.to === 'human',
    );
    expect(refillFlights).toHaveLength(3);
    expect(res!.directorBeats?.some((b) => b.kind === 'go_fish_refill')).toBe(true);

    // 2. awaiting_human_reply card lifting & callHook (+20 Hit / +20 Miss counter-bonus)
    const replyCtrl = new MultiGameController(
      makeTableCfg({
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 2,
        opponents: ['vesper'],
        interactiveTableMode: true,
        seed: 804,
      }),
      'You',
    );
    const rst = replyCtrl.getGoFishAnalyticsPair()!.state;
    rst.activePlayerIndex = 1;
    rst.phase = 'awaiting_ask';
    rst.players[0].hand = [card('spades', 13), card('hearts', 13), card('clubs', 5)];
    rst.players[1].hand = [card('diamonds', 13), card('clubs', 9)];
    rst.players[0].score = 0;
    rst.players[0].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    rst.players[1].score = 0;
    rst.players[1].breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };

    // Trigger pendingHumanReply with callHook: true on matching rank 13 -> matching Kings are lifted!
    const pausedHit = applyGoFishAction(rst, {
      type: 'ASK',
      actorId: 'cpu-1',
      targetId: 'human',
      rank: 13,
      callHook: true,
    });
    expect(pausedHit.phase).toBe('awaiting_human_reply');
    expect(pausedHit.pendingHumanReply?.callHook).toBe(true);
    (replyCtrl as unknown as { goFishSession: { state: GameState } }).goFishSession.state =
      pausedHit;
    const liftedVis = replyCtrl.getVisualState();
    const liftedKings = liftedVis.humanHand.filter((h) => h.card.rank === 13);
    expect(liftedKings).toHaveLength(2);
    expect(liftedKings.every((h) => h.isSelected && h.isPlayable)).toBe(true);
    expect(liftedVis.humanHand.find((h) => h.card.rank === 5)?.isSelected).toBe(false);

    const hitReplyRes = replyCtrl.handleGoFishHumanReply();
    expect(hitReplyRes).not.toBeNull();
    const afterReplyHit = replyCtrl.getGoFishAnalyticsPair()!.state;
    expect(afterReplyHit.players[1].breakdown.hookWagers).toBe(20);
    assertScoreReconciliation(afterReplyHit.players);

    // Also verify callHook: true MISS in awaiting_human_reply awards +20 counter-bonus to human!
    const missReplyState = applyGoFishAction(
      {
        ...rst,
        players: [
          { ...rst.players[0], hand: [card('clubs', 5)] },
          { ...rst.players[1], hand: [card('diamonds', 13), card('clubs', 9)] },
        ],
      },
      {
        type: 'ASK',
        actorId: 'cpu-1',
        targetId: 'human',
        rank: 13,
        callHook: true,
      },
    );
    expect(missReplyState.phase).toBe('awaiting_human_reply');
    const resolvedMiss = applyGoFishAction(missReplyState, {
      type: 'HUMAN_REPLY_ASK',
      actorId: 'human',
    });
    expect(resolvedMiss.players[0].breakdown.hookWagers).toBe(20);
    expect(resolvedMiss.players[1].hooksLost).toBe(1);

    // 3. session.ts live recentHistory proof (stepCpuTurn MUST pass minSeq=0 so grudge targeting & anti-nag work!)
    // Setup 3P Club GoFishSession where Jinx (rocco, grudgeFactor=0.96) at cpu-1 was just stolen from by cpu-2 (after memories synced!),
    // while human & cpu-2 have identical hand counts (4) and scores (0). With live recentHistory, Jinx MUST target cpu-2 in grudge payback!
    const grudgeSession = new GoFishSession(
      {
        rulePreset: 'club',
        playerCount: 3,
        opponents: ['rocco', 'barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        autoPond: true,
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: true,
        seed: 806,
      },
      'You',
    );
    const gSt = grudgeSession.getState();
    // Neutralize all hands/melds/scores cleanly while conserving 52 cards
    const gRanks: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10];
    gSt.melds = gRanks.map((r) => ({
      id: `gm-${r}`,
      ownerId: 'human',
      rank: r,
      kind: 'trio',
      cards: byRank.get(r)!,
      cappedById: 'human',
      pointsAwarded: 40,
    }));
    gSt.players.forEach((p) => {
      p.score = 0;
      p.breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    });
    // cpu-2 steals Kings from cpu-1 -> then cpu-2 misses on human -> cpu-1's turn with identical handCount=4 on both human & cpu-2!
    gSt.players[0].hand = [jacks[0], queens[0], aces[0], aces[1]];
    gSt.players[1].hand = [jacks[1], queens[1], kings[0], kings[1]]; // Jinx (cpu-1)
    gSt.players[2].hand = [jacks[2], queens[2], kings[2], aces[2]];  // Gus (cpu-2)
    gSt.pond = [jacks[3], queens[3], kings[3], aces[3]];
    gSt.activePlayerIndex = 1;
    gSt.phase = 'awaiting_ask';
    gSt.turnNumber = 4;
    // Inject a public steal event where cpu-2 robbed cpu-1, AND advance cpu-1's memory lastSeenSeq past it!
    gSt.history.push({
      seq: 50,
      handNumber: 1,
      turnNumber: 3,
      actorId: 'cpu-2',
      actorName: 'Gus',
      kind: 'ask_hit',
      targetId: 'cpu-1',
      rank: 13,
      cardsCount: 1,
      pointsDelta: 0,
      message: 'Gus took 1 King from Jinx!',
      replaySnapshot: {
        pondCount: 4,
        scores: { human: 0, 'cpu-1': 0, 'cpu-2': 0 },
        handSizes: { human: 4, 'cpu-1': 4, 'cpu-2': 4 },
        meldsTotal: 9,
      },
    });
    // Also inject a miss by cpu-1 asking human for Jacks so anti-nag penalizes Jacks against human
    gSt.history.push({
      seq: 51,
      handNumber: 1,
      turnNumber: 3,
      actorId: 'cpu-1',
      actorName: 'Jinx',
      kind: 'ask_miss',
      targetId: 'human',
      rank: 11,
      pointsDelta: 0,
      message: 'Jinx asked You for Jacks — Go Fish!',
      replaySnapshot: {
        pondCount: 4,
        scores: { human: 0, 'cpu-1': 0, 'cpu-2': 0 },
        handSizes: { human: 4, 'cpu-1': 4, 'cpu-2': 4 },
        meldsTotal: 9,
      },
    });
    // Sync memories FIRST so lastSeenSeq === 51 (if session.ts passed lastSeenSeq instead of 0, recentHistory would be [])!
    const internalMem = (grudgeSession as unknown as { cpuMemories: Record<string, ReturnType<typeof createCpuMemory>> }).cpuMemories;
    internalMem['cpu-1'] = updateCpuMemory(
      createCpuMemory('cpu-1', 'club', 1),
      toCpuPublicView(gSt, 'cpu-1', 0),
    );
    expect(internalMem['cpu-1'].lastSeenSeq).toBe(51);
    // Clear certainRanks/eliminatedRanks so ONLY live view.recentHistory (grudge + anti-nag) steers the decision!
    internalMem['cpu-1'].certainRanks = {};
    internalMem['cpu-1'].eliminatedRanks = {};
    internalMem['cpu-1'].drawsSinceElimination = {};
    const liveStep = grudgeSession.stepCpuTurn();
    expect(liveStep.action.type).toBe('ASK');
    if (liveStep.action.type === 'ASK') {
      // Live recentHistory drove Jinx's grudge straight back at cpu-2 (would fail if session.ts sent recentHistory=[])!
      expect(liveStep.action.targetId).toBe('cpu-2');
      // And anti-nag prevented Jinx from nagging for Jacks (11) again right after missing!
      expect(liveStep.action.rank).not.toBe(11);
    }

    // 4. Micro-polish #2 exact boundary checks: 0-draw elimination retained up to Math.max(windowTurns + 4, 10) turns!
    // (a) Club Gus (windowTurns = 3 -> Math.max(3 + 4, 10) = 10 turns: retained at turn 11, pruned at turn 12)
    const session = new GoFishSession(
      {
        rulePreset: 'club',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        autoPond: true,
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: true,
        seed: 805,
      },
      'You',
    );
    const sSt = session.getState();
    const mem0 = createCpuMemory('cpu-1', 'club', 1);
    const pubMiss = toCpuPublicView(sSt, 'cpu-1', 0);
    pubMiss.turnNumber = 1;
    pubMiss.recentHistory = [
      {
        seq: 99,
        handNumber: 1,
        turnNumber: 1,
        actorId: 'cpu-1',
        actorName: 'Gus',
        kind: 'ask_miss',
        targetId: 'human',
        rank: 7,
        pointsDelta: 0,
        message: 'Gus asked You for 7s — Go Fish!',
        replaySnapshot: { pondCount: 30, scores: { human: 0, 'cpu-1': 0 }, handSizes: { human: 5, 'cpu-1': 5 }, meldsTotal: 0 },
      },
    ];
    const memAfterMiss = updateCpuMemory(mem0, pubMiss);
    expect(memAfterMiss.eliminatedRanks.human?.[7]).toBe(1);
    expect(memAfterMiss.drawsSinceElimination?.human?.[7]).toBe(0);

    // Exact boundary for Gus (limit = 10): Turn 11 (10 turns later) STILL retained; Turn 12 (11 turns later) pruned!
    const memTurn11 = updateCpuMemory(memAfterMiss, { ...pubMiss, turnNumber: 11, recentHistory: [] });
    expect(memTurn11.eliminatedRanks.human?.[7]).toBe(1);
    const memTurn12 = updateCpuMemory(memTurn11, { ...pubMiss, turnNumber: 12, recentHistory: [] });
    expect(memTurn12.eliminatedRanks.human?.[7]).toBeUndefined();

    // (b) Master AI (windowTurns = 10 -> Math.max(10 + 4, 10) = 14 turns: retained at turn 15, pruned at turn 16!)
    const masterMemAfterMiss = updateCpuMemory(createCpuMemory('cpu-1', 'master', 1), pubMiss);
    const masterTurn15 = updateCpuMemory(masterMemAfterMiss, { ...pubMiss, turnNumber: 15, recentHistory: [] });
    expect(masterTurn15.eliminatedRanks.human?.[7]).toBe(1);
    const masterTurn16 = updateCpuMemory(masterTurn15, { ...pubMiss, turnNumber: 16, recentHistory: [] });
    expect(masterTurn16.eliminatedRanks.human?.[7]).toBeUndefined();

    // (c) Once target draws from Pond (drawsSince > 0), standard windowTurns (3) applies at turn 9 -> pruned!
    const pubDrew = {
      ...pubMiss,
      turnNumber: 9,
      recentHistory: [
        {
          seq: 100,
          handNumber: 1,
          turnNumber: 2,
          actorId: 'human',
          actorName: 'You',
          kind: 'fish_draw' as const,
          cardsCount: 1,
          pointsDelta: 0,
          message: 'You drew 1 card from the Pond',
          replaySnapshot: { pondCount: 29, scores: { human: 0, 'cpu-1': 0 }, handSizes: { human: 6, 'cpu-1': 5 }, meldsTotal: 0 },
        },
      ],
    };
    const memAfterDraw = updateCpuMemory(memAfterMiss, pubDrew);
    expect(memAfterDraw.eliminatedRanks.human?.[7]).toBeUndefined();
  });
});

describe('3B. Classic War — 52-Card Capture, FIFO Bottom Returns, Non-Peeking Hint, Shuffle Guards & Fair 0-0 Exhaustion', () => {
  it('enforces 52-card capture, alternating deal, FIFO bottom returns, non-peeking Classic Hint, Shuffle guards, Tactical hints, and fair 0-0 War exhaustion', () => {
    // 1. Classic 52-card capture + exact alternating deal + non-peeking Hint + Classic/mid-War Shuffle rejected
    const classic = createInitialWarState({
      mode: 'classic',
      opponent: 'barnaby',
      difficulty: 'club',
      seed: 901,
    });
    expect(classic.maxRounds).toBe(2500);
    expect(getTotalWarCards(classic.players[0])).toBe(26);
    expect(getTotalWarCards(classic.players[1])).toBe(26);

    // Exact alternating deal proof: reconstruct the exact shuffled 52-card deck for seed=901 & verify 1-by-1 alternating deal (NOT contiguous half-split!)
    const expectedShuffled = physicalShuffleDeck(createStandardDeck(), createGameRng(901, 0x776172));
    const expectedHuman26: string[] = [];
    const expectedCpu26: string[] = [];
    for (let idx = 51; idx >= 0; idx -= 2) {
      expectedHuman26.push(expectedShuffled[idx].id);
      expectedCpu26.push(expectedShuffled[idx - 1].id);
    }
    const actualHuman26 = [...classic.players[0].drawDeck, ...classic.players[0].reserve].map((c) => c.id);
    const actualCpu26 = [...classic.players[1].drawDeck, ...classic.players[1].reserve].map((c) => c.id);
    expect(actualHuman26).toEqual(expectedHuman26);
    expect(actualCpu26).toEqual(expectedCpu26);
    expect(actualHuman26).not.toEqual(expectedShuffled.slice(0, 26).map((c) => c.id));

    // Classic Hint MUST NOT reveal face-down top card!
    classic.players[0].reserve = [card('spades', 14)];
    const classicHint = computeWarHint(classic);
    expect(classicHint.reason).not.toContain('A♠');
    expect(classicHint.reason).not.toContain('Ace');

    // Classic shuffle rejected cleanly (unchanged deck!)
    const beforeDeck = classic.players[0].drawDeck.map((c) => c.id);
    expect(shuffleHumanWarDeck(classic).players[0].drawDeck.map((c) => c.id)).toEqual(beforeDeck);

    // Won/Capture pile (spoils) separation + shuffle/recycle when drawDeck empties (across ALL War modes!):
    const fifo = createInitialWarState({
      mode: 'classic',
      opponent: 'vesper',
      difficulty: 'club',
      seed: 902,
    });
    const deck = createStandardDeck();
    const ace = deck.find((c) => c.id === 'spades-14')!;
    const two = deck.find((c) => c.id === 'clubs-2')!;
    const rest = deck.filter((c) => c.id !== ace.id && c.id !== two.id);
    fifo.players[0].reserve = [ace];
    fifo.players[0].drawDeck = rest.slice(0, 25);
    fifo.players[0].spoils = [];
    fifo.players[1].reserve = [two];
    fifo.players[1].drawDeck = rest.slice(25);
    fifo.players[1].spoils = [];
    const prevTop = fifo.players[0].drawDeck[fifo.players[0].drawDeck.length - 1].id;
    const afterWin = playWarDuelStep(fifo);
    // Won pot (ace + two) goes into separate visible Won/Capture Pile (`spoils`), while prevTop pops into reserve[0]!
    expect(afterWin.players[0].reserve[0].id).toBe(prevTop);
    const wonPileIds = new Set(afterWin.players[0].spoils.map((c) => c.id));
    expect(wonPileIds.has(ace.id) && wonPileIds.has(two.id)).toBe(true);
    expect(afterWin.players[0].drawDeck.length).toBe(24);
    expect(afterWin.lastRoundWinnerId).toBe('human');
    expect(afterWin.lastRoundPotCards?.length).toBe(2);

    // Emptying drawDeck automatically shuffles & recycles Won/Capture pile back into drawDeck!
    const recycleSetup = structuredClone(afterWin);
    recycleSetup.players[0].spoils = [...recycleSetup.players[0].spoils, ...recycleSetup.players[0].drawDeck];
    recycleSetup.players[0].drawDeck = [];
    recycleSetup.players[0].reserve = [card('hearts', 14)];
    recycleSetup.players[1].reserve = [card('diamonds', 3)];
    const afterRecycle = playWarDuelStep(recycleSetup);
    expect(afterRecycle.recycledWonPilePlayerIds).toContain('human');
    expect(afterRecycle.players[0].drawDeck.length).toBeGreaterThan(0);
    expect(afterRecycle.players[0].reserve.length).toBe(1);

    // 2. Tactical Hint saves Ace & scouts low + mid-War Shuffle rejected
    const tac = createInitialWarState({
      mode: 'tactical',
      opponent: 'aldous',
      difficulty: 'master',
      seed: 903,
    });
    tac.players[0].reserve = [card('spades', 14), card('hearts', 11), card('clubs', 5)];
    expect(computeWarHint(tac).card.id).toBe('hearts-11'); // Saves Ace!
    tac.players[0].reserve = [card('spades', 12), card('hearts', 8), card('clubs', 4)];
    expect(computeWarHint(tac).card.id).toBe('clubs-4'); // Scouts low while saving Queen!

    tac.phase = 'in_war_tie';
    const tacBefore = tac.players[0].drawDeck.map((c) => c.id);
    expect(shuffleHumanWarDeck(tac).players[0].drawDeck.map((c) => c.id)).toEqual(tacBefore);

    // 3. Simultaneous 0-0 War exhaustion returns each player's own staked cards fairly (NO CPU win bias!)
    const exhaust = createInitialWarState({
      mode: 'classic',
      opponent: 'barnaby',
      difficulty: 'club',
      seed: 904,
    });
    const tenS = deck.find((c) => c.id === 'spades-10')!;
    const tenH = deck.find((c) => c.id === 'hearts-10')!;
    const other50 = deck.filter((c) => c.id !== tenS.id && c.id !== tenH.id);
    // Both sides already staked 25 cards each into a multi-War pot and clash with their VERY LAST card (10♠ vs 10♥)!
    exhaust.phase = 'in_war_tie';
    exhaust.warDepth = 3;
    exhaust.pot = [
      ...other50.slice(0, 25).map((c) => ({ ownerId: 'human', card: c, faceUp: false })),
      ...other50.slice(25, 50).map((c) => ({ ownerId: 'cpu-1', card: c, faceUp: false })),
    ];
    exhaust.players[0].reserve = [tenS];
    exhaust.players[0].drawDeck = [];
    exhaust.players[0].spoils = [];
    exhaust.players[1].reserve = [tenH];
    exhaust.players[1].drawDeck = [];
    exhaust.players[1].spoils = [];
    assertStrictDeckInvariants(collectWarCards(exhaust), 'war-0-0-setup');

    const afterExhaust = playWarDuelStep(exhaust);
    assertStrictDeckInvariants(collectWarCards(afterExhaust), 'war-0-0-after');
    expect(getTotalWarCards(afterExhaust.players[0])).toBe(26);
    expect(getTotalWarCards(afterExhaust.players[1])).toBe(26);
    expect(afterExhaust.phase).toBe('awaiting_play');
    expect(afterExhaust.headline).toContain('Staked Cards Returned');
  });
});

describe('3C. Old Maid — Classic Any-Queen Pairing, Clockwise Donor, 400-Hand Fairness, Manual Opening Pairs & Cached Pick Isolation', () => {
  it('enforces Classic any-suit Queen pairing, Right-neighbor donor, 0-pt Classic, 2P 400-hand fairness, loser-never-wins, manual opening 0-pt pairs, last-card safety, and cached CPU pick isolation', () => {
    // 1. Clockwise Right-neighbor donor across 3P & 4P
    const om4 = createInitialOldMaidState({
      mode: 'classic',
      playerCount: 4,
      opponents: ['vesper', 'barnaby', 'clover'],
      difficulty: 'club',
      targetMode: 'quick',
      seed: 1101,
    });
    expect(getDonorIndex(om4.players, 0)).toBe(3); // Seat 0 draws from Right neighbor Seat 3!
    expect(getDonorIndex(om4.players, 1)).toBe(0);
    expect(getDonorIndex(om4.players, 2)).toBe(1);
    expect(getDonorIndex(om4.players, 3)).toBe(2);

    // 2. Classic any-suit Queen pairing (Q♠ + Q♥ pairs cleanly, leaving Q♦ as Old Maid!) & 0-pt Classic
    let omQ = createInitialOldMaidState({
      mode: 'classic',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      targetMode: 'quick',
      seed: 1102,
    });
    omQ.activePlayerIndex = 0;
    omQ.players[0].hand = [card('spades', 12)];
    omQ.players[1].hand = [card('hearts', 12), card('diamonds', 12)];
    omQ.players[0].score = 0;
    omQ.players[1].score = 0;
    omQ = applyOldMaidAction(omQ, { type: 'PICK_SLOT', actorId: 'human', slotIndex: 0 }); // picks Q♥ -> pairs Q♠+Q♥!
    expect(omQ.phase).toBe('match_over');
    expect(omQ.oldMaidLoserId).toBe('cpu-1');
    expect(omQ.winnerId).toBe('human');
    expect(omQ.players[1].hand.map((c) => c.id)).toEqual(['diamonds-12']);
    expect(omQ.players[0].score).toBe(0);

    // 3. Old Maid loser NEVER wins even if holding higher Tell-Hunter pair points!
    let omLoser = createInitialOldMaidState({
      mode: 'tell_hunter',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      targetMode: 'quick',
      seed: 1103,
    });
    omLoser.activePlayerIndex = 1;
    omLoser.players[0].score = 80; // Human farmed pairs, BUT gets stuck with Q♠!
    omLoser.players[1].score = 10;
    omLoser.players[0].hand = [card('spades', 12), card('clubs', 5)];
    omLoser.players[1].hand = [card('hearts', 5)];
    omLoser = applyOldMaidAction(omLoser, { type: 'PICK_SLOT', actorId: 'cpu-1', slotIndex: 1 });
    expect(omLoser.phase).toBe('match_over');
    expect(omLoser.oldMaidLoserId).toBe('human');
    expect(omLoser.winnerId).toBe('cpu-1');

    // 4. manualHumanPairs: symmetric 0-pt opening pairs AND safe last-card pair auto-completion
    let manualSeed = 1;
    for (let s = 1; s <= 40; s += 1) {
      const probe = createInitialOldMaidState({
        mode: 'tell_hunter',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        manualHumanPairs: true,
        seed: s,
      });
      if (probe.initialDealtPairsPending) {
        manualSeed = s;
        break;
      }
    }
    let omMan = createInitialOldMaidState({
      mode: 'tell_hunter',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      manualHumanPairs: true,
      seed: manualSeed,
    });
    expect(omMan.initialDealtPairsPending).toBe(true);
    omMan = applyOldMaidAction(omMan, { type: 'PAIR_HUMAN_CARDS', actorId: 'human' });
    // Opening pairs MUST award 0 pts (symmetric with CPU opening pairs!)
    expect(omMan.players[0].score).toBe(0);
    expect(omMan.initialDealtPairsPending).toBe(false);

    // Last-card pair safety under manualHumanPairs: drawing donor's last card that pairs human's last non-Q card auto-completes cleanly!
    omMan.activePlayerIndex = 0;
    omMan.players[0].hand = [card('hearts', 6)];
    omMan.players[1].hand = [card('clubs', 6), card('spades', 12)];
    omMan = applyOldMaidAction(omMan, { type: 'PICK_SLOT', actorId: 'human', slotIndex: 0 });
    expect(omMan.players[0].hand).toHaveLength(0);
    expect(omMan.players[0].isSafe).toBe(true);
    expect(omMan.oldMaidLoserId).toBe('cpu-1');
    expect(['hand_over', 'match_over']).toContain(omMan.phase);

    // 5. Cached CPU pick unaffected by unrelated Mix Hand when human is NOT donor AND invalidated when human IS donor!
    const omCtrl = new MultiGameController(
      makeTableCfg({
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'barnaby'],
        interactiveTableMode: false,
        seed: 1105,
      }),
      'You',
    );
    const getRawOm = () => (omCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
    const getCache = () =>
      (omCtrl as unknown as { pendingOldMaidCpuPick: { donorId: string; chosenSlot: number } | null })
        .pendingOldMaidCpuPick;
    // (a) activePlayerIndex = 2 (cpu-2), whose Right neighbor donor is seat 1 (cpu-1), NOT human -> cache preserved!
    getRawOm().activePlayerIndex = 2;
    const preview1 = omCtrl.getOldMaidCpuPreviewTarget()!;
    expect(preview1.donorId).toBe('cpu-1');
    const cacheBeforeUnrelated = getCache();
    expect(cacheBeforeUnrelated?.donorId).toBe('cpu-1');
    omCtrl.handleOldMaidDefensiveMix(); // Human mixes their own fan while cpu-2 is drawing from cpu-1!
    expect(getCache()).toBe(cacheBeforeUnrelated);
    const preview2 = omCtrl.getOldMaidCpuPreviewTarget()!;
    expect(preview2.chosenSlot).toBe(preview1.chosenSlot);

    // (b) activePlayerIndex = 1 (cpu-1), whose Right neighbor donor IS seat 0 (human) -> Mix Hand MUST invalidate cache!
    getRawOm().activePlayerIndex = 1;
    const previewHumanDonor = omCtrl.getOldMaidCpuPreviewTarget()!;
    expect(previewHumanDonor.donorId).toBe('human');
    expect(getCache()?.donorId).toBe('human');
    omCtrl.handleOldMaidDefensiveMix();
    expect(getCache()).toBeNull(); // Cache cleanly cleared so cpu-1 re-evaluates after human shuffled their fan!
    const recomputed = omCtrl.getOldMaidCpuPreviewTarget()!;
    expect(recomputed.donorId).toBe('human');
    expect(recomputed.chosenSlot).toBeGreaterThanOrEqual(0);
    expect(recomputed.chosenSlot).toBeLessThan(getRawOm().players[0].hand.length);

    // 6. 2P Classic Old Maid fairness across 400 rotated hands: 40%..60% win balance AND all 3 Queens balanced!
    let humanWins = 0;
    const finalQueens: Record<string, number> = { 'spades-12': 0, 'hearts-12': 0, 'diamonds-12': 0 };
    const simRng = mulberry32(1106);
    for (let hand = 0; hand < 400; hand += 1) {
      let st = createInitialOldMaidState({
        mode: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 90_000 + hand * 13,
      });
      // Rotate starting player evenly across the 400 hands
      if (hand % 2 === 1 && st.phase === 'playing') {
        st.activePlayerIndex = 1;
      }
      let guard = 0;
      while (st.phase === 'playing' && guard < 120) {
        guard += 1;
        const actor = st.players[st.activePlayerIndex];
        const donor = st.players[getDonorIndex(st.players, st.activePlayerIndex)];
        const slot = simRng.nextInt(donor.hand.length);
        st = applyOldMaidAction(st, { type: 'PICK_SLOT', actorId: actor.id, slotIndex: slot });
      }
      expect(st.phase).toBe('match_over');
      if (st.winnerId === 'human') humanWins += 1;
      const loser = st.players.find((p) => p.id === st.oldMaidLoserId)!;
      expect(loser.hand).toHaveLength(1);
      finalQueens[loser.hand[0].id] = (finalQueens[loser.hand[0].id] ?? 0) + 1;
    }
    const winRate = humanWins / 400;
    expect(winRate).toBeGreaterThanOrEqual(0.40);
    expect(winRate).toBeLessThanOrEqual(0.60);
    // All 3 Queens (Q♠, Q♥, Q♦) appear symmetrically (~133 each) as the final Old Maid!
    for (const qId of ['spades-12', 'hearts-12', 'diamonds-12']) {
      expect(finalQueens[qId]).toBeGreaterThanOrEqual(95);
      expect(finalQueens[qId]).toBeLessThanOrEqual(175);
    }
  });
});

describe('3D. Crazy Eights — Classic Draw-Until-Playable, Starter-8 Burial, Blocked-Hand Scoring, Zero Wild-8 Suicide, Jack Reverse & Empty-Stock Visibility', () => {
  it('verifies Classic Draw-Until-Playable, starter-8 burial, blocked-hand net-difference scoring, zero Wild-8 suicide across all 10 mascots, 3P/4P Jack Reverse defense, and empty-stock visibility', () => {
    // 1. Classic Draw-Until-Playable: keeps turn until a playable card is pulled!
    let c8 = createInitialCrazyEightsState({
      mode: 'classic',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      seed: 1201,
    });
    c8.activePlayerIndex = 0;
    c8.activeSuit = 'spades';
    c8.discardPile = [card('spades', 4)];
    c8.players[0].hand = [card('hearts', 2), card('clubs', 9)];
    // Top of stock (popped from end): diamonds-3 (miss), clubs-6 (miss), spades-10 (MATCH!)
    c8.stock = [card('diamonds', 5), card('spades', 10), card('clubs', 6), card('diamonds', 3)];
    c8 = applyCrazyEightsAction(c8, { type: 'DRAW', actorId: 'human' });
    expect(c8.activePlayerIndex).toBe(0);
    expect(c8.hasDrawnThisTurn).toBe(false); // Must keep drawing!
    c8 = applyCrazyEightsAction(c8, { type: 'DRAW', actorId: 'human' });
    expect(c8.activePlayerIndex).toBe(0);
    expect(c8.hasDrawnThisTurn).toBe(false);
    c8 = applyCrazyEightsAction(c8, { type: 'DRAW', actorId: 'human' }); // pulls spades-10 -> PLAYABLE!
    expect(c8.activePlayerIndex).toBe(0);
    expect(c8.hasDrawnThisTurn).toBe(true);

    // 2. Starter-8 burial: across 120 deals, starter upcard is NEVER an 8 and 8s are NOT trapped at stock[0]!
    let stock0Eights = 0;
    for (let s = 1; s <= 120; s += 1) {
      const st = createInitialCrazyEightsState({
        mode: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 12_000 + s,
      });
      expect(st.discardPile[0].rank).not.toBe(8);
      if (st.stock[0].rank === 8) stock0Eights += 1;
    }
    expect(stock0Eights).toBeLessThan(20); // ~4/37 ≈ 10.8% uniform, never trapped at stock[0]

    // 3. Blocked-hand net-difference scoring & tied-lowest 0-pt Draw (no Seat-0 bias!)
    let blk = createInitialCrazyEightsState({
      mode: 'classic',
      playerCount: 3,
      opponents: ['barnaby', 'vesper'],
      difficulty: 'club',
      targetMode: 'standard',
      seed: 1202,
    });
    blk.activePlayerIndex = 0;
    blk.activeSuit = 'spades';
    blk.discardPile = [card('spades', 13)];
    blk.stock = [];
    blk.consecutivePasses = 0;
    blk.players[0].hand = [card('hearts', 10)]; // 10 pts
    blk.players[1].hand = [card('clubs', 3)];   // 3 pts -> SOLE LOWEST! Net = (10-3) + (12-3) = 16 pts!
    blk.players[2].hand = [card('diamonds', 7), card('hearts', 5)]; // 12 pts
    blk = applyCrazyEightsAction(blk, { type: 'DRAW', actorId: 'human' });
    blk = applyCrazyEightsAction(blk, { type: 'DRAW', actorId: 'cpu-1' });
    blk = applyCrazyEightsAction(blk, { type: 'DRAW', actorId: 'cpu-2' });
    expect(blk.phase).toBe('hand_over');
    expect(blk.players[1].score).toBe(16);
    expect(blk.players[0].score).toBe(0);

    // Tied lowest penalty (Seat 0 = 5 pts, Seat 1 = 5 pts) -> 0-pt Draw hand (zero Seat-0 bias!)
    let blkTie = createInitialCrazyEightsState({
      mode: 'classic',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      seed: 1203,
    });
    blkTie.activePlayerIndex = 0;
    blkTie.activeSuit = 'spades';
    blkTie.discardPile = [card('spades', 13)];
    blkTie.stock = [];
    blkTie.consecutivePasses = 0;
    blkTie.players[0].hand = [card('hearts', 5)];
    blkTie.players[1].hand = [card('clubs', 5)];
    blkTie = applyCrazyEightsAction(blkTie, { type: 'DRAW', actorId: 'human' });
    blkTie = applyCrazyEightsAction(blkTie, { type: 'DRAW', actorId: 'cpu-1' });
    expect(blkTie.phase).toBe('hand_over');
    expect(blkTie.players[0].score).toBe(0);
    expect(blkTie.players[1].score).toBe(0);
    expect(blkTie.headline).toContain('Draw (0 pts)');

    // 4. Zero Wild-8 same-suit suicide across ALL 10 mascots & ALL 3 difficulties!
    for (const mascotId of ALL_TEN_MASCOTS) {
      for (const difficulty of ['relaxed', 'club', 'master'] as const) {
        const view: CrazyEightsCpuPublicView = {
          mode: 'countdown_club',
          difficulty,
          myPlayerId: 'cpu-1',
          mascotId,
          // Holding ONLY hearts (3♥, 6♥, 9♥) + 8♣ when activeSuit is ALREADY hearts!
          // Playing 8♣ calling hearts would be pure same-suit Wild-8 suicide!
          myHand: [card('hearts', 3), card('hearts', 6), card('hearts', 9), card('clubs', 8)],
          topDiscard: card('hearts', 10),
          activeSuit: 'hearts',
          pendingDrawCount: 0,
          direction: 1,
          stockCount: 20,
          players: [
            { id: 'human', handCount: 1, score: 0 }, // Even when next player is at 1 card!
            { id: 'cpu-1', handCount: 4, score: 0 },
          ],
          publicDiscards: [card('hearts', 10)],
        };
        for (let s = 1; s <= 10; s += 1) {
          const act = chooseCrazyEightsCpuAction(view, mulberry32(s * 17));
          expect(act.type).toBe('PLAY_CARD');
          if (act.type === 'PLAY_CARD') {
            expect(
              !(act.cardId === 'clubs-8' && act.chosenSuit === 'hearts'),
              `${mascotId} (${difficulty}) committed Wild-8 same-suit suicide!`,
            ).toBe(true);
          }
        }
      }
    }

    // 5. 3P AND 4P Countdown Club Jack Reverse defense when next seat is low (1 card) and prev seat has 6 cards!
    const jackView3P: CrazyEightsCpuPublicView = {
      mode: 'countdown_club',
      difficulty: 'master',
      myPlayerId: 'cpu-1',
      mascotId: 'vesper',
      myHand: [card('spades', 11), card('spades', 13), card('spades', 7)],
      topDiscard: card('spades', 5),
      activeSuit: 'spades',
      pendingDrawCount: 0,
      direction: 1,
      stockCount: 18,
      players: [
        { id: 'human', handCount: 6, score: 0 },  // prev seat: 6 cards (safe!)
        { id: 'cpu-1', handCount: 3, score: 0 },  // me
        { id: 'cpu-2', handCount: 1, score: 0 },  // next seat: 1 card (DANGER!)
      ],
      publicDiscards: [card('spades', 5)],
    };
    expect(chooseCrazyEightsCpuAction(jackView3P, mulberry32(7))).toMatchObject({
      type: 'PLAY_CARD',
      cardId: 'spades-11',
    });

    const jackView4P: CrazyEightsCpuPublicView = {
      ...jackView3P,
      direction: -1, // Counter-clockwise: next seat is index 0 (human=1 card DANGER), prev seat is index 2 (cpu-2=6 cards safe)!
      players: [
        { id: 'human', handCount: 1, score: 0 },  // next seat in -1 dir: 1 card (DANGER!)
        { id: 'cpu-1', handCount: 3, score: 0 },  // me
        { id: 'cpu-2', handCount: 6, score: 0 },  // prev seat in -1 dir: 6 cards (safe!)
        { id: 'cpu-3', handCount: 5, score: 0 },
      ],
    };
    expect(chooseCrazyEightsCpuAction(jackView4P, mulberry32(7))).toMatchObject({
      type: 'PLAY_CARD',
      cardId: 'spades-11',
    });

    // 6. Empty-stock 3D visibility in MultiGameController:
    // stock=0 with discardPile.length > 1 (reshuffleable!) -> pond.visible === true; stock=0 & discardPile.length === 1 -> pond.visible === false!
    const c8Ctrl = new MultiGameController(
      makeTableCfg({ gameId: 'crazy_eights', variantId: 'classic', opponents: ['barnaby'], seed: 1204 }),
      'You',
    );
    const rawC8 = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    rawC8.stock = [];
    rawC8.discardPile = [card('clubs', 3), card('clubs', 9)];
    expect(c8Ctrl.getVisualState().pond.visible).toBe(true);
    rawC8.discardPile = [card('clubs', 9)];
    expect(c8Ctrl.getVisualState().pond.visible).toBe(false);
  });
});

describe('3E. Gin Rummy — Turn-1 Pass, Winner Deals, Joint 35-pt Undercut, Big Gin +31, Spatial Safety, Zero CPU Leak, Hank Non-Feed & Relaxed Non-DFS', () => {
  it('verifies every verbatim Gin Rummy rule & AI fairness proof', () => {
    // 1. Turn-1 Upcard Pass cycle: non_dealer_option -> dealer_option -> non_dealer_must_stock
    let g = createInitialGinRummyState({
      mode: 'standard',
      opponent: 'vesper',
      difficulty: 'club',
      targetMode: 'standard',
      seed: 1301,
    });
    expect(g.dealerIndex).toBe(1);
    expect(g.activePlayerIndex).toBe(0);
    expect(g.firstUpcardPhase).toBe('non_dealer_option');
    // DRAW_STOCK is blocked during non_dealer_option!
    expect(applyGinRummyAction(g, { type: 'DRAW_STOCK', actorId: 'human' }).phase).toBe('drawing');
    expect(applyGinRummyAction(g, { type: 'DRAW_STOCK', actorId: 'human' }).players[0].hand).toHaveLength(10);

    // Non-dealer passes -> dealer_option (CPU at seat 1)
    g = applyGinRummyAction(g, { type: 'PASS_UPCARD', actorId: 'human' });
    expect(g.firstUpcardPhase).toBe('dealer_option');
    expect(g.activePlayerIndex).toBe(1);
    // Dealer passes -> non_dealer_must_stock (Human at seat 0)
    g = applyGinRummyAction(g, { type: 'PASS_UPCARD', actorId: 'cpu-1' });
    expect(g.firstUpcardPhase).toBe('non_dealer_must_stock');
    expect(g.activePlayerIndex).toBe(0);
    // DRAW_DISCARD blocked during non_dealer_must_stock!
    expect(applyGinRummyAction(g, { type: 'DRAW_DISCARD', actorId: 'human' }).phase).toBe('drawing');
    // DRAW_STOCK succeeds cleanly!
    g = applyGinRummyAction(g, { type: 'DRAW_STOCK', actorId: 'human' });
    expect(g.phase).toBe('discarding');
    expect(g.firstUpcardPhase).toBeUndefined();
    expect(g.players[0].hand).toHaveLength(11);

    // 2. Winner-Deals & Same-Dealer-after-Wall-Draw
    const wallState = structuredClone(g);
    wallState.phase = 'drawing';
    wallState.activePlayerIndex = 0;
    wallState.dealerIndex = 1;
    wallState.stock = wallState.stock.slice(0, 2);
    const afterWall = applyGinRummyAction(wallState, { type: 'DRAW_STOCK', actorId: 'human' });
    expect(afterWall.showdown?.outcome).toBe('wall_draw');
    const handAfterWall = applyGinRummyAction(afterWall, { type: 'START_NEXT_HAND' });
    expect(handAfterWall.dealerIndex).toBe(1); // Same dealer after Wall Draw!

    const winState = structuredClone(afterWall);
    winState.showdown = { ...afterWall.showdown!, outcome: 'knock_win', winnerId: 'human' };
    const handAfterHumanWin = applyGinRummyAction(winState, { type: 'START_NEXT_HAND' });
    expect(handAfterHumanWin.dealerIndex).toBe(0); // Winner deals next hand!
    expect(handAfterHumanWin.activePlayerIndex).toBe(1); // Non-dealer acts first!

    // 3. Exact joint defender meld + layoff 35-pt Undercut!
    // Knocker melds: Run [9♠, 10♠, J♠] + Set [3♥, 3♦, 3♣] + Set [4♥, 4♦, 4♣], deadwood K♦ (10 pts).
    // Defender holds: [Q♠, Q♥, Q♦, Q♣] + [K♠] + [3♠] + [4♠] + [7♥, 7♦, 7♣] (10 cards).
    // - Standalone optimal meld traps Q♠ inside the 4-Queen set, leaving [K♠, 3♠, 4♠] (17 pts; even after laying off 3♠ & 4♠, K♠ = 10 pts remains!).
    // - Joint `solveOptimalDefenderShowdown` breaks Q♠ free -> keeps [Q♥, Q♦, Q♣] & lays off Q♠ -> K♠ plus 3♠, 4♠ -> 0 NET DEADWOOD -> EXACT 35-PT UNDERCUT!
    const knockerMelds = [
      { kind: 'run' as const, cards: [card('spades', 9), card('spades', 10), card('spades', 11)] },
      { kind: 'set' as const, cards: [card('hearts', 3), card('diamonds', 3), card('clubs', 3)] },
      { kind: 'set' as const, cards: [card('hearts', 4), card('diamonds', 4), card('clubs', 4)] },
    ];
    const defenderTrap10 = [
      card('spades', 12),
      card('hearts', 12),
      card('diamonds', 12),
      card('clubs', 12),
      card('spades', 13),
      card('spades', 3),
      card('spades', 4),
      card('hearts', 7),
      card('diamonds', 7),
      card('clubs', 7),
    ];
    // Confirm naive standalone optimal meld traps Q♠ in the 4-of-a-kind set (leaving K♠+3♠+4♠ = 17 pts)!
    expect(solveOptimalGinMelds(defenderTrap10).deadwoodPoints).toBe(17);
    // Joint solver breaks Q♠ free -> lays off Q♠, K♠, 3♠, 4♠ -> 0 deadwood!
    const joint = solveOptimalDefenderShowdown(knockerMelds, defenderTrap10);
    expect(joint.defenderNetDeadwoodPts).toBe(0);
    expect(joint.defenderLayoffs).toHaveLength(4);

    // Run full KNOCK_OR_GIN showdown and assert exact 35-pt Undercut!
    const ucState = createInitialGinRummyState({
      mode: 'standard',
      opponent: 'vesper',
      difficulty: 'master',
      targetMode: 'standard',
      seed: 1302,
    });
    const allDeck = createStandardDeck();
    const knocker11 = [
      card('spades', 9), card('spades', 10), card('spades', 11),
      card('hearts', 3), card('diamonds', 3), card('clubs', 3),
      card('hearts', 4), card('diamonds', 4), card('clubs', 4),
      card('diamonds', 13), // 10-pt deadwood kept on knock!
      card('clubs', 13),    // discarded on knock!
    ];
    const usedIds = new Set([...knocker11, ...defenderTrap10].map((c) => c.id));
    const leftover = allDeck.filter((c) => !usedIds.has(c.id));
    ucState.players[0].hand = knocker11;
    ucState.players[1].hand = defenderTrap10;
    ucState.discardPile = [leftover[0]];
    ucState.stock = leftover.slice(1);
    ucState.phase = 'discarding';
    ucState.activePlayerIndex = 0;
    ucState.firstUpcardPhase = undefined;
    assertStrictDeckInvariants(collectGinCards(ucState), 'gin-35pt-undercut');

    const ucRes = applyGinRummyAction(ucState, {
      type: 'KNOCK_OR_GIN',
      actorId: 'human',
      discardCardId: 'clubs-13',
    });
    expect(ucRes.showdown?.outcome).toBe('undercut');
    expect(ucRes.showdown?.defenderNetDeadwoodPts).toBe(0);
    expect(ucRes.showdown?.pointsAwarded).toBe(35);

    // 4. Big Gin (+31) non-crash even when discardCardId is passed!
    const bigGinState = structuredClone(ucState);
    const big11 = [
      card('spades', 14), card('spades', 2), card('spades', 3), card('spades', 4),
      card('hearts', 7), card('diamonds', 7), card('clubs', 7),
      card('hearts', 9), card('hearts', 10), card('hearts', 11), card('hearts', 12),
    ];
    const def10 = [
      card('clubs', 14), card('clubs', 2), card('clubs', 3),
      card('diamonds', 4), card('diamonds', 5), card('diamonds', 6),
      card('spades', 13), card('hearts', 13), card('diamonds', 13),
      card('clubs', 10), // 10 defender deadwood!
    ];
    const usedBig = new Set([...big11, ...def10].map((c) => c.id));
    const remBig = allDeck.filter((c) => !usedBig.has(c.id));
    bigGinState.players[0].hand = big11;
    bigGinState.players[1].hand = def10;
    bigGinState.discardPile = [remBig[0]];
    bigGinState.stock = remBig.slice(1);
    const bigRes = applyGinRummyAction(bigGinState, {
      type: 'KNOCK_OR_GIN',
      actorId: 'human',
      discardCardId: 'hearts-10', // bridge card passed! Must still declare Big Gin (+31) without crashing!
    });
    expect(bigRes.showdown?.outcome).toBe('big_gin');
    expect(bigRes.showdown?.pointsAwarded).toBe(31 + 10);
    assertGinCardConservation52(bigRes);

    const bigResNoDiscard = applyGinRummyAction(bigGinState, {
      type: 'KNOCK_OR_GIN',
      actorId: 'human',
    });
    expect(bigResNoDiscard.showdown?.outcome).toBe('big_gin');
    expect(bigResNoDiscard.showdown?.pointsAwarded).toBe(31 + 10);
    assertGinCardConservation52(bigResNoDiscard);

    // 5. Spatial knock NEVER worsens deadwood ([A♠,2♠,3♠] leaves 9 vs optimal [3♠,3♥,3♦] leaves 6 -> keeps optimal 6!)
    const spatialState = structuredClone(ucState);
    const worseSpatial11 = [
      card('spades', 14), card('spades', 2), card('spades', 3),
      card('clubs', 11), card('diamonds', 11), card('hearts', 11),
      card('hearts', 3), card('diamonds', 3),
      card('clubs', 2), card('diamonds', 14),
      card('clubs', 13),
    ];
    const usedSp = new Set([...worseSpatial11, ...def10].map((c) => c.id));
    const remSp = allDeck.filter((c) => !usedSp.has(c.id));
    spatialState.players[0].hand = worseSpatial11;
    spatialState.players[1].hand = def10;
    spatialState.discardPile = [remSp[0]];
    spatialState.stock = remSp.slice(1);
    const spRes = applyGinRummyAction(spatialState, {
      type: 'KNOCK_OR_GIN',
      actorId: 'human',
      discardCardId: 'clubs-13',
      orderedHandIds: worseSpatial11.map((c) => c.id),
    });
    expect(spRes.showdown?.knockerDeadwoodPts).toBe(6);

    // 6. Zero CPU deadwood banner leak on DRAW_STOCK and DRAW_DISCARD
    const leakState = structuredClone(bigGinState);
    leakState.players[1].hand = big11.slice(0, 10); // CPU ready for Gin!
    leakState.players[0].hand = def10;
    leakState.discardPile = [big11[10]];
    leakState.stock = remBig;
    leakState.phase = 'drawing';
    leakState.firstUpcardPhase = undefined;
    leakState.activePlayerIndex = 1;
    const afterCpuDisc = applyGinRummyAction(leakState, { type: 'DRAW_DISCARD', actorId: 'cpu-1' });
    expect(afterCpuDisc.headline).not.toMatch(/deadwood|knock|gin/i);
    expect(afterCpuDisc.detail).not.toMatch(/deadwood|knock|gin/i);
    const afterCpuStock = applyGinRummyAction(leakState, { type: 'DRAW_STOCK', actorId: 'cpu-1' });
    expect(afterCpuStock.headline).not.toMatch(/deadwood|knock|gin/i);
    expect(afterCpuStock.detail).not.toMatch(/deadwood|knock|gin/i);

    // 7. Hank (mochi) non-King-feeding when opponent publicly picked up a King!
    const hankView: GinCpuPublicView = {
      mode: 'standard',
      difficulty: 'club',
      myPlayerId: 'cpu-1',
      mascotId: 'mochi',
      myHand: [
        card('clubs', 2), card('clubs', 3), card('clubs', 4),
        card('diamonds', 5), card('diamonds', 6), card('diamonds', 7),
        card('spades', 13), card('hearts', 13), // Pair of Kings — opponent picked K♦!
        card('hearts', 12),                     // Safe Q♥ (10 pts) to discard instead of feeding King!
        card('spades', 4), card('hearts', 3),
      ],
      phase: 'discarding',
      knockLimit: 10,
      stockCount: 18,
      discardPileHistory: [card('clubs', 13), card('spades', 9)],
      opponentPublicPickups: [card('diamonds', 13)], // Opponent publicly picked K♦!
    };
    const hankAct = chooseGinCpuAction(hankView, mulberry32(13));
    expect(hankAct.type).toBe('DISCARD');
    if (hankAct.type === 'DISCARD') {
      expect(['spades-13', 'hearts-13']).not.toContain(hankAct.cardId);
    }

    // 8. Non-DFS Relaxed: draws Discard ONLY when upcard directly forms a meld with hand (ignores complex 11-card non-meld late-stock trim)
    const relaxedView: GinCpuPublicView = {
      mode: 'standard',
      difficulty: 'relaxed',
      myPlayerId: 'cpu-1',
      mascotId: 'clover',
      myHand: [
        card('spades', 9), card('hearts', 9), card('diamonds', 9),
        card('clubs', 7), card('clubs', 8), card('clubs', 9),
        card('diamonds', 2), card('hearts', 3), card('spades', 3), card('clubs', 13),
      ],
      phase: 'drawing',
      knockLimit: 10,
      topDiscard: card('spades', 14), // Non-meld Ace that cuts K♣ 10->1 (Master/Club takes it to knock, Relaxed skips non-meld!)
      stockCount: 6,
      discardPileHistory: [card('spades', 14)],
      opponentPublicPickups: [],
    };
    expect(chooseGinCpuAction(relaxedView, mulberry32(5)).type).toBe('DRAW_STOCK');
    expect(chooseGinCpuAction({ ...relaxedView, difficulty: 'master' }, mulberry32(5)).type).toBe(
      'DRAW_DISCARD',
    );
  });
});

describe('3F. Hearts — Q♠ Dump, J♦ Protection/Banking, Master Moon Defense, huntingOwnMoon Polish, myPassedCards, Old Moon -26, Pass-3 Anti-Peek, 4th-Seat Q♠ Attribution & 4P Club Fairness', () => {
  it('verifies every Hearts AI tactic, micro-polish #1, Old Moon -26 survival, Pass-3 Undo lock, 4th-seat Q♠ attribution, and 4P Club fairness', async () => {
    const baseView = (overrides: Partial<HeartsCpuPublicView>): HeartsCpuPublicView => ({
      mode: 'jack_diamonds',
      difficulty: 'master',
      myPlayerId: 'cpu-1',
      mySeatIndex: 1,
      mascotId: 'vesper',
      myHand: [],
      legalCards: [],
      trickNumber: 5,
      heartsBroken: true,
      currentTrick: [],
      publicPlayedCards: [],
      knownVoidSuits: { human: {}, 'cpu-1': {}, 'cpu-2': {}, 'cpu-3': {} },
      playerScores: [
        { id: 'human', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-1', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-2', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-3', handRawPoints: 0, totalScore: 10 },
      ],
      ...overrides,
    });

    // 1. [Q♠, A♠] under K♠ dumps Q♠!
    const dumpQView = baseView({
      myHand: [card('spades', 12), card('spades', 14), card('clubs', 4)],
      legalCards: [card('spades', 12), card('spades', 14)],
      currentTrick: [{ playerId: 'human', seatIndex: 0, card: card('spades', 13) }],
    });
    expect(chooseHeartsCpuCard(dumpQView, mulberry32(1)).id).toBe(QUEEN_OF_SPADES_ID);

    // 2. [5♦, 8♦, J♦] under A♦ saves J♦ (ducks 8♦, never dumps J♦!)
    const saveJView = baseView({
      myHand: [card('diamonds', 5), card('diamonds', 8), card('diamonds', 11)],
      legalCards: [card('diamonds', 5), card('diamonds', 8), card('diamonds', 11)],
      currentTrick: [{ playerId: 'human', seatIndex: 0, card: card('diamonds', 14) }],
    });
    expect(chooseHeartsCpuCard(saveJView, mulberry32(2)).id).toBe('diamonds-8');

    // 3. Last-to-act banks J♦ ([5♦, J♦] under 10♦ on a clean trick plays J♦!)
    const bankJView = baseView({
      mySeatIndex: 3,
      myPlayerId: 'cpu-3',
      myHand: [card('diamonds', 5), card('diamonds', 11)],
      legalCards: [card('diamonds', 5), card('diamonds', 11)],
      currentTrick: [
        { playerId: 'human', seatIndex: 0, card: card('diamonds', 10) },
        { playerId: 'cpu-1', seatIndex: 1, card: card('diamonds', 3) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('diamonds', 7) },
      ],
    });
    expect(chooseHeartsCpuCard(bankJView, mulberry32(3)).id).toBe(JACK_OF_DIAMONDS_ID);

    // 4. Master Moon defense: (a) current winner is Moon shooter -> refuses to slough penalty AND overtakes penalty trick!
    //                         (b) Moon shooter acts behind us -> refuses to slough Q♠/Hearts onto trick!
    const moonCurrentFollow = baseView({
      myHand: [card('hearts', 14), card('hearts', 4)],
      legalCards: [card('hearts', 14), card('hearts', 4)],
      currentTrick: [{ playerId: 'human', seatIndex: 0, card: card('hearts', 10) }],
      playerScores: [
        { id: 'human', handRawPoints: 18, totalScore: 10 }, // Active Moon Shooter!
        { id: 'cpu-1', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-2', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-3', handRawPoints: 0, totalScore: 10 },
      ],
    });
    expect(chooseHeartsCpuCard(moonCurrentFollow, mulberry32(4)).id).toBe('hearts-14'); // Overtakes to STOP Moon!

    const moonCurrentSlough = baseView({
      mySeatIndex: 1,
      myHand: [card('spades', 12), card('hearts', 14), card('clubs', 4)],
      legalCards: [card('spades', 12), card('hearts', 14), card('clubs', 4)],
      currentTrick: [{ playerId: 'human', seatIndex: 0, card: card('diamonds', 14) }],
      playerScores: [
        { id: 'human', handRawPoints: 13, totalScore: 10 }, // Active Moon shooter currently winning trick!
        { id: 'cpu-1', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-2', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-3', handRawPoints: 0, totalScore: 10 },
      ],
    });
    expect(chooseHeartsCpuCard(moonCurrentSlough, mulberry32(4)).id).toBe('clubs-4'); // Refuses to feed Q♠/A♥ to current winner!

    const moonBehindSlough = baseView({
      mySeatIndex: 1,
      myHand: [card('spades', 12), card('hearts', 13), card('clubs', 5)],
      legalCards: [card('spades', 12), card('hearts', 13), card('clubs', 5)],
      currentTrick: [{ playerId: 'human', seatIndex: 0, card: card('diamonds', 6) }],
      playerScores: [
        { id: 'human', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-1', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-2', handRawPoints: 15, totalScore: 10 }, // Moon shooter STILL behind us at Seat 2!
        { id: 'cpu-3', handRawPoints: 0, totalScore: 10 },
      ],
    });
    expect(chooseHeartsCpuCard(moonBehindSlough, mulberry32(5)).id).toBe('clubs-5'); // Never feeds Q♠/K♥ to shooter behind!

    // 5. Micro-polish #1 exact boundaries: huntingOwnMoon requires (myHandRawPts >= 16) OR (myHandRawPts >= 10 && highControlWinners >= 3)!
    // (a) 13 pts + 2 high control winners (< 3) -> MUST DUCK (refuses doomed Moon chase!)
    const weakHitWithQ = baseView({
      difficulty: 'master',
      trickNumber: 4,
      myHand: [card('clubs', 14), card('diamonds', 13), card('clubs', 3), card('diamonds', 4), card('spades', 5)],
      legalCards: [card('clubs', 14), card('diamonds', 13), card('clubs', 3), card('diamonds', 4), card('spades', 5)],
      currentTrick: [],
      playerScores: [
        { id: 'human', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-1', handRawPoints: 13, totalScore: 10 }, // Hit with Q♠ early, ONLY 2 high winners (A♣, K♦)!
        { id: 'cpu-2', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-3', handRawPoints: 0, totalScore: 10 },
      ],
    });
    expect(chooseHeartsCpuCard(weakHitWithQ, mulberry32(6)).rank).toBeLessThanOrEqual(5);

    // (b) 13 pts + EXACTLY 3 high control winners (>= 3, NOT triggering the >=4 branch!) -> DOES hunt Moon!
    const exact3ControlMoonHunt = baseView({
      ...weakHitWithQ,
      myHand: [card('clubs', 14), card('diamonds', 13), card('hearts', 14), card('clubs', 3), card('diamonds', 4)],
      legalCards: [card('clubs', 14), card('diamonds', 13), card('hearts', 14), card('clubs', 3), card('diamonds', 4)],
    });
    expect(chooseHeartsCpuCard(exact3ControlMoonHunt, mulberry32(6)).rank).toBe(14);

    // (c) 16 pts + 2 high control winners (myHandRawPts >= 16 override!) -> DOES hunt Moon!
    const raw16MoonHunt = baseView({
      ...weakHitWithQ,
      playerScores: [
        { id: 'human', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-1', handRawPoints: 16, totalScore: 10 }, // Q♠ + 3 Hearts already captured!
        { id: 'cpu-2', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-3', handRawPoints: 0, totalScore: 10 },
      ],
    });
    expect(chooseHeartsCpuCard(raw16MoonHunt, mulberry32(6)).rank).toBe(14);

    // 6. Master myPassedCards memory: remembers passing Q♠ to cpu-2 -> leads low Spade to flush Q♠!
    const passMemView = baseView({
      difficulty: 'master',
      trickNumber: 3,
      myHand: [card('spades', 9), card('clubs', 2)],
      legalCards: [card('spades', 9), card('clubs', 2)],
      currentTrick: [],
      myPassedCards: { recipientId: 'cpu-2', cards: [card('spades', 12)] },
    });
    expect(chooseHeartsCpuCard(passMemView, mulberry32(7)).id).toBe('spades-9');

    // 7. Old Moon (-26) survival when +26 to rivals would end match AND leave a rival strictly lower than shooter!
    let oldMoon = createInitialHeartsState({
      mode: 'classic',
      opponents: ['vesper', 'aldous', 'bramwell'],
      difficulty: 'club',
      targetMode: 'standard', // 100-pt threshold
      seed: 1401,
    });
    const all52 = createStandardDeck();
    const allHearts = all52.filter((c) => c.suit === 'hearts');
    const qSpade = all52.find((c) => c.id === QUEEN_OF_SPADES_ID)!;
    const final4 = [allHearts[12], allHearts[0], card('clubs', 3), card('diamonds', 3)];
    const cap24 = [qSpade, ...allHearts.slice(1, 12)];
    const usedMoon = new Set([...final4, ...cap24].map((c) => c.id));
    oldMoon.phase = 'playing';
    oldMoon.trickNumber = 13;
    oldMoon.heartsBroken = true;
    oldMoon.activePlayerIndex = 0;
    oldMoon.players[0].totalScore = 80; // Shooter at 80!
    oldMoon.players[1].totalScore = 90; // +26 => 116 (>= 100 ceiling!)
    oldMoon.players[2].totalScore = 40; // +26 => 66 (< 80 shooter!! New Moon would make Human LOSE!)
    oldMoon.players[3].totalScore = 50;
    oldMoon.players[0].hand = [final4[0]];
    oldMoon.players[1].hand = [final4[1]];
    oldMoon.players[2].hand = [final4[2]];
    oldMoon.players[3].hand = [final4[3]];
    oldMoon.players[0].capturedCards = cap24;
    oldMoon.players[1].capturedCards = all52.filter((c) => !usedMoon.has(c.id));
    oldMoon.players[2].capturedCards = [];
    oldMoon.players[3].capturedCards = [];
    for (let s = 0; s < 4; s += 1) {
      oldMoon = applyHeartsAction(oldMoon, {
        type: 'PLAY_CARD',
        actorId: oldMoon.players[s].id,
        cardId: oldMoon.players[s].hand[0].id,
      });
    }
    expect(oldMoon.players[0].handPoints).toBe(-26);
    expect(oldMoon.players[0].totalScore).toBe(54);
    expect(oldMoon.players[1].totalScore).toBe(90);
    expect(oldMoon.phase).toBe('hand_over'); // Survived!

    // 8. Pass-3 Undo anti-peek AND 4th-seat Q♠ speaker attribution in MultiGameController
    const hCtrl = new MultiGameController(
      makeTableCfg({
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['vesper', 'aldous', 'bramwell'],
        seed: 1402,
      }),
      'You',
    );
    const vPass = hCtrl.getVisualState();
    for (const hc of vPass.humanHand.slice(0, 3)) hCtrl.handleHandCardClick(hc.card.id);
    expect(hCtrl.handlePassEnvelopeClick()).not.toBeNull();
    expect(hCtrl.canUndo()).toBe(false);
    expect(hCtrl.undo()).toBe(false);

    // 4th-seat Q♠ speaker attribution (fresh controller so Pass-3 banter lock doesn't suppress trick banter):
    // Seat 1 (cpu-1, Cleo) dumped Q♠ earlier in the trick on Seat 0 (human A♠), and Seat 3 (cpu-3, Hector)
    // plays the 4th card completing the trick -> beat & banter MUST credit cpu-1, NOT cpu-3!
    const hQCtrl = new MultiGameController(
      makeTableCfg({
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['vesper', 'aldous', 'bramwell'],
        seed: 1403,
      }),
      'You',
    );
    const rawH = (hQCtrl as unknown as { heartsState: HeartsState }).heartsState;
    rawH.phase = 'playing';
    rawH.trickNumber = 5;
    rawH.heartsBroken = true;
    rawH.activePlayerIndex = 3;
    rawH.leadPlayerIndex = 0;
    rawH.currentTrick = [
      { playerId: 'human', seatIndex: 0, card: card('spades', 14) },
      { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 12) }, // Dumper = cpu-1!
      { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 3) },
    ];
    rawH.players[0].hand = [card('clubs', 5)];
    rawH.players[1].hand = [card('clubs', 6)];
    rawH.players[2].hand = [card('clubs', 7)];
    rawH.players[3].hand = [card('spades', 4)];
    hQCtrl.setBanterFrequency('lively');
    const step4 = hQCtrl.stepCpuTurn();
    const qBeat = step4.directorBeats?.find((b) => b.kind === 'hearts_queen_drop');
    expect(qBeat).toBeDefined();
    expect(qBeat!.actorId).toBe('cpu-1');
    expect(qBeat!.targetId).toBe('human');
    // Stage 4 Zero-Word-Salad: zero speechSlip; crisp ActionStatement surfaces the +13 Q♠ trick win!
    expect(hQCtrl.getVisualState().rivals[0].speechSlip).toBeUndefined();
    expect(hQCtrl.getVisualState().rivals[2].speechSlip).toBeUndefined();
    expect(hQCtrl.getVisualState().actionStatement?.headline).toBeTruthy();

    // 9. P1-6 — 4P Club Hearts Casual Fairness Calibration:
    // (a) Full 100-pt 4P matches (50 Classic + 50 Jack of Diamonds): Casual (Relaxed) Human wins >= 14% against 3x Club CPUs in BOTH modes!
    // (b) Seat-rotated 200-hand hierarchy proves Master < Club < Relaxed with Club - Master >= 1.2 pts/hand in BOTH modes!
    const runFull100PtMatches = async (mode: 'classic' | 'jack_diamonds', matchCount: number) => {
      let casualWins = 0;
      let totalHumanPts = 0;
      let totalClubAvgPts = 0;
      let totalHands = 0;
      let clubPenaltyOvertakeBlunders = 0;
      let clubLeadHighSpadeBlunders = 0;
      let clubSloughJackBlunders = 0;
      for (let m = 0; m < matchCount; m += 1) {
        if (m > 0 && m % 3 === 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
        let st = createInitialHeartsState({
          mode,
          opponents: ['barnaby', 'vesper', 'clover'],
          difficulty: 'club',
          targetMode: 'standard', // 100-pt match!
          seed: 61_000 + m * 29 + (mode === 'jack_diamonds' ? 7 : 0),
        });
        const matchRng = mulberry32(61_000 + m * 29 + 0x55aa);
        let hands = 0;
        while (st.phase !== 'match_over' && hands < 45) {
          if (st.phase === 'hand_over') {
            st = applyHeartsAction(st, { type: 'START_NEXT_HAND' });
            continue;
          }
          if (st.phase === 'passing') {
            const p0Ids = chooseCpuPassThree(st.players[0].hand, mode, 'relaxed', matchRng);
            for (const id of p0Ids) st = applyHeartsAction(st, { type: 'TOGGLE_PASS_CARD', cardId: id });
            st = applyHeartsAction(st, { type: 'CONFIRM_PASS' });
          }
          while (st.phase === 'playing') {
            const sIdx = st.activePlayerIndex;
            const view = toHeartsCpuPublicView(st, sIdx);
            const tier: DifficultyTier = sIdx === 0 ? 'relaxed' : 'club';
            const pick = chooseHeartsCpuCard({ ...view, difficulty: tier }, matchRng);
            if (tier === 'club') {
              const anyMoonThreat = view.playerScores.some((p) => p.handRawPoints >= 15);
              if (view.currentTrick.length === 0) {
                const qGone = view.publicPlayedCards.some((c) => c.id === 'spades-12');
                const hasSafe = view.legalCards.some((c) => !(c.suit === 'spades' && c.rank >= 12));
                if (!qGone && hasSafe && pick.suit === 'spades' && pick.rank >= 13) {
                  clubLeadHighSpadeBlunders += 1;
                }
              } else {
                const leadSuit = view.currentTrick[0].card.suit;
                const hi = view.currentTrick
                  .filter((t) => t.card.suit === leadSuit)
                  .reduce((acc, t) => Math.max(acc, t.card.rank), 0);
                const pen = view.currentTrick.reduce(
                  (acc, t) => acc + (t.card.id === 'spades-12' ? 13 : t.card.suit === 'hearts' ? 1 : 0),
                  0,
                );
                const hasJack =
                  mode === 'jack_diamonds' &&
                  view.currentTrick.some((t) => t.card.id === 'diamonds-11');
                if (
                  !anyMoonThreat &&
                  !hasJack &&
                  view.legalCards[0].suit === leadSuit &&
                  pen > 0 &&
                  view.legalCards.some((c) => c.rank < hi) &&
                  pick.rank > hi
                ) {
                  clubPenaltyOvertakeBlunders += 1;
                }
                if (
                  !anyMoonThreat &&
                  view.legalCards[0].suit !== leadSuit &&
                  mode === 'jack_diamonds' &&
                  view.legalCards.length > 1 &&
                  pick.id === 'diamonds-11'
                ) {
                  clubSloughJackBlunders += 1;
                }
              }
            }
            st = applyHeartsAction(st, {
              type: 'PLAY_CARD',
              actorId: st.players[sIdx].id,
              cardId: pick.id,
            });
          }
          hands += 1;
        }
        expect(st.phase).toBe('match_over');
        const minTotal = Math.min(...st.players.map((p) => p.totalScore));
        if (st.players[0].totalScore === minTotal) casualWins += 1;
        totalHumanPts += st.players[0].totalScore;
        totalClubAvgPts +=
          (st.players[1].totalScore + st.players[2].totalScore + st.players[3].totalScore) / 3;
        totalHands += hands;
      }
      return {
        winRate: casualWins / matchCount,
        humanAvg: totalHumanPts / totalHands,
        clubAvg: totalClubAvgPts / totalHands,
        clubPenaltyOvertakeBlunders,
        clubLeadHighSpadeBlunders,
        clubSloughJackBlunders,
      };
    };

    const classic50 = await runFull100PtMatches('classic', 50);
    expect(classic50.winRate).toBeGreaterThanOrEqual(0.14);
    expect(classic50.humanAvg).toBeLessThan(9.0);
    expect(classic50.clubPenaltyOvertakeBlunders).toBe(0);
    expect(classic50.clubLeadHighSpadeBlunders).toBe(0);

    const jack50 = await runFull100PtMatches('jack_diamonds', 50);
    expect(jack50.winRate).toBeGreaterThanOrEqual(0.14);
    expect(jack50.humanAvg).toBeLessThan(7.0);
    expect(jack50.clubPenaltyOvertakeBlunders).toBe(0);
    expect(jack50.clubLeadHighSpadeBlunders).toBe(0);
    expect(jack50.clubSloughJackBlunders).toBe(0);

    // Seat-rotated hierarchy check (Master < Club < Relaxed, Master beats Club by >= 1.2 pts/hand)
    const runRotatedHeartsHierarchy = async (mode: 'classic' | 'jack_diamonds', handsCount: number) => {
      const totals: Record<DifficultyTier, number> = { master: 0, club: 0, relaxed: 0 };
      const counts: Record<DifficultyTier, number> = { master: 0, club: 0, relaxed: 0 };
      const rotRng = mulberry32(mode === 'classic' ? 9911 : 9923);
      const lineup: readonly DifficultyTier[] = ['master', 'club', 'club', 'relaxed'];
      for (let h = 0; h < handsCount; h += 1) {
        if (h > 0 && h % 8 === 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
        const rot = h % 4;
        const tiers = [0, 1, 2, 3].map((i) => lineup[(i + rot) % 4]);
        let st = createInitialHeartsState({
          mode,
          opponents: ['barnaby', 'vesper', 'clover'],
          difficulty: 'club',
          targetMode: 'standard',
          seed: 71_000 + h * 17,
        });
        if (st.phase === 'passing') {
          const outgoing: Card[][] = [[], [], [], []];
          for (let s = 0; s < 4; s += 1) {
            const ids = chooseCpuPassThree(
              st.players[s].hand,
              mode,
              tiers[s],
              rotRng,
              st.players[s].mascotId,
            );
            for (const id of ids) {
              const ix = st.players[s].hand.findIndex((c) => c.id === id);
              outgoing[s].push(st.players[s].hand.splice(ix, 1)[0]);
            }
          }
          const passedBySeat: NonNullable<HeartsState['passedCardsBySeat']> = {};
          for (let s = 0; s < 4; s += 1) {
            const dest = (s + 1) % 4;
            passedBySeat[st.players[s].id] = {
              recipientId: st.players[dest].id,
              cards: outgoing[s].map((c) => ({ ...c })),
            };
            st.players[dest].hand.push(...outgoing[s]);
          }
          st.passedCardsBySeat = passedBySeat;
          st.phase = 'playing';
          st.activePlayerIndex = st.players.findIndex((p) => p.hand.some((c) => c.id === 'clubs-2'));
          st.leadPlayerIndex = st.activePlayerIndex;
        }
        while (st.phase === 'playing') {
          const sIdx = st.activePlayerIndex;
          const view = toHeartsCpuPublicView(st, sIdx);
          const pick = chooseHeartsCpuCard({ ...view, difficulty: tiers[sIdx] }, rotRng);
          st = applyHeartsAction(st, {
            type: 'PLAY_CARD',
            actorId: st.players[sIdx].id,
            cardId: pick.id,
          });
        }
        for (let s = 0; s < 4; s += 1) {
          totals[tiers[s]] += st.players[s].handPoints;
          counts[tiers[s]] += 1;
        }
      }
      return {
        master: totals.master / counts.master,
        club: totals.club / counts.club,
        relaxed: totals.relaxed / counts.relaxed,
      };
    };

    const rotClassic = await runRotatedHeartsHierarchy('classic', 280);
    expect(rotClassic.club - rotClassic.master).toBeGreaterThanOrEqual(1.2);
    expect(rotClassic.relaxed).toBeGreaterThan(rotClassic.club);

    const rotJack = await runRotatedHeartsHierarchy('jack_diamonds', 280);
    expect(rotJack.club - rotJack.master).toBeGreaterThanOrEqual(1.2);
    expect(rotJack.relaxed).toBeGreaterThan(rotJack.club);
  }, 150_000);
});

// ============================================================================
// 4. 10-ANIMAL CAST, BANTER, QUICK REACTIONS & DIRECTOR BEATS
// ============================================================================
describe('4. 10-Animal Cast Alignment, Banter Integrity, Quick Reactions & Director Beats', () => {
  it('aligns all 10 animals, delivers 10,000+ lines with 0 crashes on 500 high-bit seeds, 0 Victorian/grammar leaks, and emits Quick Reactions + Chimes + Director Beats', () => {
    const expectedNames: Record<MascotId, string> = {
      mochi: 'Hank',
      barnaby: 'Gus',
      vesper: 'Cleo',
      pip: 'Glimmer',
      aldous: 'Shelldon',
      bramwell: 'Hector',
      rocco: 'Rocco',
      clover: 'Sunny',
      peacock: 'Beau',
      chameleon: 'Camille',
    };

    expect(MASCOTS_CATALOG).toHaveLength(10);
    const pokerArchetypes = new Set<string>();
    for (const id of ALL_TEN_MASCOTS) {
      expect(getMascotDef(id).name).toBe(expectedNames[id]);
      const prof = MASCOT_AI_PERSONALITIES[id];
      expect(prof).toBeDefined();
      expect(prof.id).toBe(id);
      pokerArchetypes.add(prof.pokerArchetype);
    }
    expect(pokerArchetypes.size).toBe(10);

    // Banter catalog size >= 10,000
    expect(countDistinctBanterCatalogSize()).toBeGreaterThanOrEqual(10_000);

    // 510+ high-bit unsigned / negative / zero seeds across ALL 10 mascots & ALL 51 BanterTriggers: 0 crashes, 0 legacy Victorian strings, 0 "You's"
    const engine = new ParlorBanterEngine();
    const allTriggers: readonly BanterTrigger[] = [
      'opening_deal',
      'thinking_heavy',
      'self_insight',
      'human_slow_play',
      'gofish_ask_hit_human',
      'gofish_robbed_by_human',
      'gofish_miss_pond',
      'gofish_hook_called',
      'gofish_book_slammed',
      'gofish_human_miss_go_fish',
      'gofish_human_wish',
      'gofish_refill_announce',
      'gofish_human_meld',
      'gin_discard_taunt',
      'gin_snatch_upcard',
      'gin_knock_or_gin',
      'gin_undercut_shock',
      'gin_human_pickup',
      'gin_human_knock_or_gin',
      'gin_undercut',
      'hearts_pass_exchange',
      'hearts_queen_dumped_on_human',
      'hearts_ate_queen',
      'hearts_moon_threat',
      'hearts_broken',
      'hearts_jack_diamonds',
      'hearts_human_dumped_queen',
      'c8_wild_suit_shift',
      'c8_draw_two_attack',
      'c8_one_card_warning',
      'crazy_human_wild_eight',
      'crazy_human_draw_two',
      'crazy_human_one_card',
      'oldmaid_pluck_suspense',
      'oldmaid_pair_relief',
      'oldmaid_safe_escape',
      'oldmaid_human_paired',
      'war_tie_clash',
      'war_pot_swept',
      'war_clash',
      'war_upset',
      'grudge_payback',
      'winning_gloating',
      'losing_grumble',
      'hand_win_celebration',
      'hand_loss_groan',
      'human_react_nice_play',
      'human_react_no_way',
      'human_react_go_fish',
      'human_react_bluff_check',
      'human_react_good_game',
    ];
    expect(allTriggers).toHaveLength(51);
    const bannedLegacy = /\b(Baroness|Captain Barnaby|Barnaby|Vesper|Mochi|Pip|Aldous|Bramwell|Clover|monocle|waistcoat|bow tie|Victorian|You['’]s|You Wins)\b/;
    const highBitSeeds = [0, -1, -2147483648, 0x80000000, 0xdeadbeef, 0xffffffff];

    for (let i = 0; i < 510; i += 1) {
      const seed =
        i < highBitSeeds.length ? highBitSeeds[i] : ((0x80000000 + Math.imul(i, 2654435761)) >>> 0);
      const speaker = ALL_TEN_MASCOTS[i % 10];
      const partner = ALL_TEN_MASCOTS[(i + 3) % 10];
      const trigger = allTriggers[i % allTriggers.length];
      const ex = engine.generateExchange(
        {
          gameId: (['go_fish', 'hearts', 'gin_rummy', 'crazy_eights', 'old_maid', 'classic_war'] as const)[
            i % 6
          ],
          trigger,
          speakerId: 'cpu-1',
          speakerMascot: speaker,
          targetName: i % 2 === 0 ? 'You' : expectedNames[partner],
          targetPlayerId: i % 2 === 0 ? undefined : 'cpu-2',
          targetMascot: i % 2 === 0 ? undefined : partner,
          otherSeatedRivals: [
            { playerId: 'cpu-1', mascotId: speaker, name: expectedNames[speaker] },
            { playerId: 'cpu-2', mascotId: partner, name: expectedNames[partner] },
          ],
          rank: ((i % 13) + 2) as Rank,
          suit: ALL_SUITS[i % 4],
        },
        seed,
      );
      expect(ex.primary.headline.length).toBeGreaterThan(4);
      expect(ex.primary.headline).not.toMatch(bannedLegacy);
      expect(ex.primary.detail).not.toMatch(bannedLegacy);
      if (ex.reply) {
        expect(ex.reply.headline).not.toMatch(bannedLegacy);
        expect(ex.reply.detail).not.toMatch(bannedLegacy);
      }
    }

    // triggerHumanQuickReaction() across all 5 reactions -> speechSlip + exact Partner Chime audio + expected reaction posture!
    const ctrl = new MultiGameController(
      makeTableCfg({
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 3,
        opponents: ['peacock', 'chameleon'],
        seed: 1501,
      }),
      'You',
    );
    const expectedChimes = new Set([
      getMascotDef('peacock').audioEvent,
      getMascotDef('chameleon').audioEvent,
    ]);
    const reactionSpecs = [
      { id: 'nice_play' as const, posture: 'celebrate_nod' },
      { id: 'no_way' as const, posture: 'surprised_jolt' },
      { id: 'go_fish_taunt' as const, posture: 'confident_lean' },
      { id: 'bluff_check' as const, posture: 'confident_lean' },
      { id: 'good_game' as const, posture: 'celebrate_nod' },
    ];
    for (const rSpec of reactionSpecs) {
      const res = ctrl.triggerHumanQuickReaction(rSpec.id);
      expect(res).not.toBeNull();
      expect(res!.audioEvents).toContain('ui_click');
      // Stage 4 Zero-Voice Law: zero vocal mascot_* chimes emitted!
      expect(res!.audioEvents.some((ev) => expectedChimes.has(ev))).toBe(false);
      const vis = ctrl.getVisualState();
      const speaker = vis.rivals.find((r) => Boolean(r.speechSlip?.headline));
      expect(speaker).toBeDefined();
      expect(vis.rivals.some((r) => r.decisionPosture === rSpec.posture)).toBe(true);
    }

    // Opening Deal DirectorGameplayBeat emission!
    const dealBeatRes = ctrl.triggerOpeningDealBeat();
    expect(dealBeatRes.directorBeats?.length).toBeGreaterThan(0);
    expect(dealBeatRes.directorBeats![0].kind).toBe('hand_deal_shuffle');
  });
});

// ============================================================================
// 5. RED-TEAM POLISH WAVE — ENGINE & RULES REGRESSION SUITE (P0-1..P2-6)
// ============================================================================
describe('5. Red-Team Polish Wave — Engine & Rules Regression Suite (P0-1..P2-6)', () => {
  it('P0-1: terminates 52-card Crazy Eights 4-Eight contrived recycle loops in classic & countdown_club with zero false positives across 200 natural hands', () => {
    const deck = createStandardDeck();
    const eights = deck.filter((c) => c.rank === 8);
    const nonEights = deck.filter((c) => c.rank !== 8);
    const p0Non = nonEights.filter((c) => c.suit === 'clubs' || c.suit === 'diamonds');
    const p1Non = nonEights.filter((c) => c.suit === 'spades' || c.suit === 'hearts');

    for (const mode of ['classic', 'countdown_club'] as const) {
      let st = createInitialCrazyEightsState({
        mode,
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 9001,
      });
      st.players[0].hand = [eights[0], ...p0Non];
      st.players[1].hand = [eights[1], ...p1Non];
      st.discardPile = [eights[2]];
      st.activeSuit = 'hearts';
      st.stock = [eights[3]];
      st.activePlayerIndex = 0;
      assertStrictDeckInvariants(collectCrazyEightsCards(st), `p0-1:${mode}:init`);

      const rng = mulberry32(42);
      let steps = 0;
      while (st.phase === 'playing' && steps < 120) {
        steps += 1;
        const actor = st.players[st.activePlayerIndex];
        const act = chooseCrazyEightsCpuAction(toCrazyEightsCpuPublicView(st, actor.id), rng);
        st = applyCrazyEightsAction(st, act);
        assertCrazyEightsCardConservation52(st);
      }
      expect(['hand_over', 'match_over']).toContain(st.phase);
      expect(steps).toBeLessThan(60);
      assertStrictDeckInvariants(collectCrazyEightsCards(st), `p0-1:${mode}:end`);
    }

    // Wide-stock (15-card) pure draw->play recycle loop must ALSO terminate promptly via turnsSinceProgress + unassistedShedsSinceRecycle!
    const clubsNon8 = nonEights.filter((c) => c.suit === 'clubs');
    const diamondsNon8 = nonEights.filter((c) => c.suit === 'diamonds');
    const spadesNon8 = nonEights.filter((c) => c.suit === 'spades');
    const heartsNon8 = nonEights.filter((c) => c.suit === 'hearts');
    for (const mode of ['classic', 'countdown_club'] as const) {
      let st = createInitialCrazyEightsState({
        mode,
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 9002,
      });
      st.players[0].hand = [...spadesNon8, ...heartsNon8.slice(0, 5)];
      st.players[1].hand = [...diamondsNon8, ...heartsNon8.slice(5)];
      st.discardPile = [clubsNon8[0]];
      st.stock = [...clubsNon8.slice(1), ...eights];
      st.activeSuit = 'clubs';
      st.activePlayerIndex = 0;
      assertStrictDeckInvariants(collectCrazyEightsCards(st), `p0-1-wide:${mode}:init`);

      let steps = 0;
      while (st.phase === 'playing' && steps < 120) {
        steps += 1;
        const actor = st.players[st.activePlayerIndex];
        if (st.hasDrawnThisTurn) {
          const drawnCard = actor.hand[actor.hand.length - 1];
          st = applyCrazyEightsAction(st, {
            type: 'PLAY_CARD',
            actorId: actor.id,
            cardId: drawnCard.id,
            chosenSuit: 'clubs',
          });
        } else {
          st = applyCrazyEightsAction(st, { type: 'DRAW', actorId: actor.id });
        }
        assertCrazyEightsCardConservation52(st);
      }
      expect(['hand_over', 'match_over']).toContain(st.phase);
      expect(steps).toBeLessThan(80);
      assertStrictDeckInvariants(collectCrazyEightsCards(st), `p0-1-wide:${mode}:end`);
    }

    // Zero false positives across 200 natural hands (2P/3P/4P, both modes)
    let blockedNatural = 0;
    for (let h = 0; h < 200; h += 1) {
      const mode = h % 2 === 0 ? 'classic' : 'countdown_club';
      const playerCount = ([2, 3, 4] as const)[h % 3];
      let st = createInitialCrazyEightsState({
        mode,
        playerCount,
        opponents: (['vesper', 'barnaby', 'clover'] as const).slice(0, playerCount - 1),
        difficulty: 'club',
        targetMode: 'standard',
        seed: 31_000 + h * 17,
      });
      const rng = mulberry32(h + 11);
      let steps = 0;
      while (st.phase === 'playing' && steps < 1000) {
        steps += 1;
        const actor = st.players[st.activePlayerIndex];
        const act = chooseCrazyEightsCpuAction(toCrazyEightsCpuPublicView(st, actor.id), rng);
        st = applyCrazyEightsAction(st, act);
      }
      expect(['hand_over', 'match_over']).toContain(st.phase);
      if (st.headline.includes('Blocked')) blockedNatural += 1;
    }
    expect(blockedNatural).toBe(0);
  }, 30_000);

  it('P0-2 & P0-3: Go Fish Club refills all Pond cards before termination across HUMAN_REPLY_ASK, completes lone-holder Cap-4th without hanging, and rejects dead-rank ASKs', () => {
    const deck = createStandardDeck();
    const byRank = new Map<Rank, Card[]>();
    for (const c of deck) {
      const arr = byRank.get(c.rank) ?? [];
      arr.push(c);
      byRank.set(c.rank, arr);
    }

    // P0-2a + P0-2b: 12 uncapped/capped Trios already on table (ranks 2..13); rank 14 split (cpu-1 holds 2 Aces, human holds 1 Ace),
    // and Pond holds 2 remaining 4th cards (clubs-12, clubs-13). When cpu-1 asks human for Aces and human replies via HUMAN_REPLY_ASK,
    // cpu-1 melds the 13th Trio -> BOTH hands hit 0 while Pond STILL holds 2 cards!
    // Must executeRecursiveRefill FIRST (0 stranded Pond cards!), then let cpu-1 Cap BOTH 4th cards cleanly without hanging!
    const st = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      targetMode: 'standard',
      autoPond: true,
      interactiveHuman: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 9012,
    });
    st.melds = ([2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as Rank[]).map((r) => ({
      id: `m-${r}`,
      ownerId: r % 2 === 0 ? 'human' : 'cpu-1',
      rank: r,
      kind: 'trio' as const,
      cards: byRank.get(r)!,
      cappedById: r % 2 === 0 ? 'human' : 'cpu-1',
      pointsAwarded: 40,
    }));
    // Ranks 12 and 13 are uncapped Trios (3 cards on table); their 4th cards sit in the Pond along with 4th Ace!
    for (const r of [12, 13] as Rank[]) {
      st.melds.push({
        id: `m-${r}`,
        ownerId: 'human',
        rank: r,
        kind: 'trio',
        cards: byRank.get(r)!.slice(0, 3),
        pointsAwarded: 45,
      });
    }
    const aces = byRank.get(14)!;
    st.players[0].hand = [aces[2]];
    st.players[1].hand = [aces[0], aces[1]];
    st.pond = [byRank.get(12)![3], byRank.get(13)![3], aces[3]];
    st.activePlayerIndex = 1;
    st.phase = 'awaiting_human_reply';
    st.pendingHumanReply = {
      askerId: 'cpu-1',
      askerName: st.players[1].name,
      rank: 14,
      callHook: false,
    };
    assertGoFishCardConservation52(st);

    const afterReply = applyGoFishAction(st, { type: 'HUMAN_REPLY_ASK', actorId: 'human' });
    assertGoFishCardConservation52(afterReply);
    // Pond MUST be drained via recursive refill (0 stranded Pond cards!) and hand MUST stay alive while cpu-1 holds Cap-4th cards!
    expect(afterReply.pond).toHaveLength(0);
    expect(afterReply.phase).toBe('awaiting_ask');
    expect(afterReply.activePlayerIndex).toBe(1);
    expect(afterReply.players[1].hand).toHaveLength(3);
    expect(hasAnyLegalCapFourth(afterReply)).toBe(true);

    // Step CPU turns (even at relaxed difficulty!) — CPU must choose CAP_FOURTH for all 3 held 4th cards and terminate cleanly!
    const cpuMem = createCpuMemory('cpu-1', 'relaxed', 1);
    let cur = afterReply;
    const rng = mulberry32(55);
    let capSteps = 0;
    while (cur.phase === 'awaiting_ask' && capSteps < 10) {
      capSteps += 1;
      const act = chooseCpuAction(toCpuPublicView(cur, 'cpu-1'), cpuMem, rng);
      expect(act.type).toBe('CAP_FOURTH');
      cur = applyGoFishAction(cur, act, rng);
      assertGoFishCardConservation52(cur);
    }
    expect(capSteps).toBe(3);
    expect(cur.players[1].capsCount).toBe(3);
    expect(hasAnyLegalCapFourth(cur)).toBe(false);
    expect(['hand_over', 'match_over']).toContain(cur.phase);

    // P0-3: Engine dead-rank ASK rejection + getLegalActions / getAskableRanks hygiene
    const askGuardState = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      autoPond: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 9013,
    });
    askGuardState.melds = [
      {
        id: 'm-10',
        ownerId: 'cpu-1',
        rank: 10,
        kind: 'trio',
        cards: byRank.get(10)!.slice(0, 3),
        pointsAwarded: 45,
      },
    ];
    askGuardState.players[0].hand = [byRank.get(10)![3], byRank.get(7)![0], ...byRank.get(5)!];
    askGuardState.players[1].hand = [byRank.get(7)![1], byRank.get(8)![0]];
    askGuardState.activePlayerIndex = 0;
    askGuardState.phase = 'awaiting_ask';

    // Dead-rank ASK for already-melded 10 MUST throw!
    expect(() =>
      applyGoFishAction(askGuardState, {
        type: 'ASK',
        actorId: 'human',
        targetId: 'cpu-1',
        rank: 10,
      }),
    ).toThrow(/already melded|dead rank/i);

    // 4-in-hand ASK for 5 MUST also throw!
    expect(() =>
      applyGoFishAction(askGuardState, {
        type: 'ASK',
        actorId: 'human',
        targetId: 'cpu-1',
        rank: 5,
      }),
    ).toThrow(/already holds all 4/i);

    // getAskableRanks & getLegalActions NEVER emit rank 10 (already melded) or rank 5 (4 in hand), only rank 7!
    expect(getAskableRanks(askGuardState, 'human')).toEqual([7]);
    const legal = getLegalActions(askGuardState, 'human');
    expect(legal.some((a) => a.type === 'CAP_FOURTH' && a.rank === 10)).toBe(true);
    expect(legal.filter((a) => a.type === 'ASK').every((a) => a.rank === 7)).toBe(true);
  });

  it('P1-1, P1-2, P1-4, P1-5: Old Maid Mix Hand tell invariance & bounded history, zero decoy_shift bluff leaks in Old Maid & Go Fish, 3P Quick fairness, and donor-first safeOrder', () => {
    // P1-1: Human clicking SHUFFLE_OWN_FAN (Mix Hand) 20 times NEVER re-rolls CPU donorTell and NEVER appends duplicate shuffle_fan entries!
    let omMix = createInitialOldMaidState({
      mode: 'tell_hunter',
      playerCount: 3,
      opponents: ['vesper', 'barnaby'],
      difficulty: 'master',
      targetMode: 'quick',
      seed: 9101,
    });
    omMix.activePlayerIndex = 0;
    const pinnedTell = {
      donorId: 'cpu-2',
      kind: 'glint_pulse' as const,
      slotIndex: 1,
      isBluff: false,
      caption: "Gus's card #2 gave a subtle reckless twitch!",
    };
    omMix.donorTell = { ...pinnedTell };
    const histBefore = omMix.history.length;
    for (let i = 0; i < 20; i += 1) {
      omMix = applyOldMaidAction(omMix, { type: 'SHUFFLE_OWN_FAN', actorId: 'human' });
      expect(omMix.donorTell).toEqual(pinnedTell);
    }
    expect(omMix.history.length).toBe(histBefore + 1);
    expect(omMix.history[omMix.history.length - 1].kind).toBe('shuffle_fan');

    // SHUFFLE_OWN_FAN after hand_over / match_over must be a pure no-op (zero history mutation!)
    const omEnded = structuredClone(omMix);
    omEnded.phase = 'hand_over';
    const endedHistLen = omEnded.history.length;
    const afterEndedShuffle = applyOldMaidAction(omEnded, { type: 'SHUFFLE_OWN_FAN', actorId: 'human' });
    expect(afterEndedShuffle.history.length).toBe(endedHistLen);

    // P1-2: Zero 'decoy_shift' bluff leak in BOTH Old Maid (Vesper/Peacock) AND Go Fish (Vesper/Peacock)
    const vesperPrimary = getMascotDef('vesper').primaryTell;
    expect(vesperPrimary).not.toBe('decoy_shift');
    let sawOmBluff = false;
    let sawOmHonest = false;
    for (let s = 1; s <= 120; s += 1) {
      const omBluff = createInitialOldMaidState({
        mode: 'tell_hunter',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'master',
        targetMode: 'quick',
        seed: 9200 + s,
      });
      if (omBluff.donorTell && omBluff.donorTell.donorId === 'cpu-1') {
        expect(omBluff.donorTell.kind).toBe(vesperPrimary);
        expect(omBluff.donorTell.kind).not.toBe('decoy_shift');
        if (omBluff.donorTell.isBluff) sawOmBluff = true;
        else sawOmHonest = true;
      }
    }
    expect(sawOmBluff).toBe(true);
    expect(sawOmHonest).toBe(true);

    const gfBluffState = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'master',
      targetMode: 'standard',
      autoPond: true,
      worldId: 'velvet_club',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 9201,
    });
    gfBluffState.players[1].hand = [
      card('spades', 4),
      card('clubs', 6),
      card('spades', 9),
      card('hearts', 9),
      card('diamonds', 11),
      card('hearts', 13),
    ];
    let gfBluffCaption: string | undefined;
    let gfHonestCaption: string | undefined;
    let gfBluffCount = 0;
    for (let s = 1; s <= 120; s += 1) {
      const tell = maybeGenerateCpuRackTell(gfBluffState.players[1], gfBluffState.config, s, mulberry32(s));
      if (!tell) continue;
      expect(tell.kind).toBe(vesperPrimary);
      expect(tell.kind).not.toBe('decoy_shift');
      // Bluffs MUST also target adjacent slots [i, i+1] on a sorted rack (never wrapping [0, len-1]!)
      expect(tell.slotIndices).toHaveLength(2);
      expect(tell.slotIndices[1] - tell.slotIndices[0]).toBe(1);
      if (tell.isBluff) {
        gfBluffCount += 1;
        gfBluffCaption = tell.hintCaption;
      } else {
        gfHonestCaption = tell.hintCaption;
      }
    }
    expect(gfBluffCount).toBeGreaterThan(10);
    expect(gfBluffCaption).toBeDefined();
    expect(gfHonestCaption).toBeDefined();
    expect(gfBluffCaption).toBe(gfHonestCaption);

    // P1-4: 3P Old Maid Classic Quick 300-hand fairness across all 3 seats (~33.3% each, inside [25%, 42%]) + firstHandStarter rotation!
    const losses: Record<string, number> = { human: 0, 'cpu-1': 0, 'cpu-2': 0 };
    const starters = new Set<number>();
    const simRng = mulberry32(9301);
    for (let h = 0; h < 300; h += 1) {
      let st = createInitialOldMaidState({
        mode: 'classic',
        playerCount: 3,
        opponents: ['vesper', 'barnaby'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 42_000 + h * 19,
      });
      starters.add(st.firstHandStarter ?? st.activePlayerIndex);
      let guard = 0;
      while (st.phase === 'playing' && guard < 200) {
        guard += 1;
        const actor = st.players[st.activePlayerIndex];
        const donor = st.players[getDonorIndex(st.players, st.activePlayerIndex)];
        st = applyOldMaidAction(st, {
          type: 'PICK_SLOT',
          actorId: actor.id,
          slotIndex: simRng.nextInt(donor.hand.length),
        });
      }
      expect(st.phase).toBe('match_over');
      losses[st.oldMaidLoserId!] += 1;
    }
    expect(starters.size).toBe(3); // All 3 seats start Hand 1 across seeds!
    for (const id of ['human', 'cpu-1', 'cpu-2'] as const) {
      const rate = losses[id] / 300;
      expect(rate).toBeGreaterThanOrEqual(0.25);
      expect(rate).toBeLessThanOrEqual(0.42);
    }

    // P1-5: Simultaneous empty donor-first safeOrder (Seat 0 draws Seat 2's final card and pairs out -> Seat 2 gets safeOrder 1 & +15, Seat 0 gets safeOrder 2 & +10!)
    let sim = createInitialOldMaidState({
      mode: 'tell_hunter',
      playerCount: 3,
      opponents: ['vesper', 'clover'],
      difficulty: 'club',
      targetMode: 'standard',
      seed: 9401,
    });
    sim.activePlayerIndex = 0;
    sim.safeFinishCount = 0;
    sim.players.forEach((p) => {
      p.score = 0;
      p.isSafe = false;
      p.safeOrder = undefined;
    });
    sim.players[0].hand = [card('hearts', 9)];
    sim.players[1].hand = [card('spades', 12)];
    sim.players[2].hand = [card('spades', 9)]; // Right-neighbor donor for Seat 0!

    sim = applyOldMaidAction(sim, { type: 'PICK_SLOT', actorId: 'human', slotIndex: 0 });
    expect(sim.players[2].safeOrder).toBe(1); // Donor emptied FIRST!
    expect(sim.players[0].safeOrder).toBe(2); // Actor paired out SECOND!
    expect(sim.players[2].score).toBe(15);    // 1st safe (+15)
    expect(sim.players[0].score).toBe(15);    // +5 pair + 10 (2nd safe) = 15
  }, 30_000);

  it('P1-7: Go Fish Session locks Undo on Call-the-Hook Ask, Daily Challenge, Master info-reveals, and hand_over/match_over', () => {
    const baseCfg = {
      rulePreset: 'club' as const,
      playerCount: 2 as const,
      opponents: ['vesper' as const],
      difficulty: 'club' as const,
      targetMode: 'standard' as const,
      autoPond: false,
      worldId: 'park_bench' as const,
      deckId: 'hoyle_heritage' as const,
      jumboIndex: true,
      seed: 9501,
    };

    // 1. Call-the-Hook Ask locks Undo even at casual Club difficulty
    const hookSess = new GoFishSession(baseCfg, 'HookTester');
    const st0 = hookSess.getState();
    const askRank = getAskableRanks(st0, 'human')[0];
    hookSess.ask('cpu-1', askRank, true);
    expect(hookSess.canUndo()).toBe(false);
    expect(hookSess.undo()).toBe(false);

    // 2. Daily Challenge locks Undo after info-revealing ASK and DRAW_POND
    const dailySess = new GoFishSession({ ...baseCfg, isDailyChallenge: true }, 'DailyTester');
    const dailyRank = getAskableRanks(dailySess.getState(), 'human')[0];
    dailySess.ask('cpu-1', dailyRank, false);
    expect(dailySess.canUndo()).toBe(false);
    expect(dailySess.undo()).toBe(false);
    if (dailySess.getState().phase === 'awaiting_pond_tap') {
      dailySess.drawPond();
      expect(dailySess.canUndo()).toBe(false);
    }

    // 3. Master difficulty locks Undo after info-revealing ASK
    const masterSess = new GoFishSession({ ...baseCfg, difficulty: 'master' }, 'MasterTester');
    const masterRank = getAskableRanks(masterSess.getState(), 'human')[0];
    masterSess.ask('cpu-1', masterRank, false);
    expect(masterSess.canUndo()).toBe(false);
    expect(masterSess.undo()).toBe(false);

    // 4. Casual non-Hook Ask STILL permits Undo, and switching live difficulty -> master immediately clears Undo!
    const casualSess = new GoFishSession(baseCfg, 'CasualTester');
    const casualRank = getAskableRanks(casualSess.getState(), 'human')[0];
    casualSess.ask('cpu-1', casualRank, false);
    expect(casualSess.canUndo()).toBe(true);
    expect(casualSess.undo()).toBe(true);

    const switchSess = new GoFishSession(baseCfg, 'SwitchTester');
    const switchRank = getAskableRanks(switchSess.getState(), 'human')[0];
    switchSess.ask('cpu-1', switchRank, false);
    expect(switchSess.canUndo()).toBe(true);
    switchSess.updateLivePreferences({ difficulty: 'master' });
    expect(switchSess.canUndo()).toBe(false);
    expect(switchSess.undo()).toBe(false);

    // 5. Daily Challenge / Master Cap-4th that empties hand and reveals a Pond refill locks Undo (zero Pond X-ray!)
    const refillDeck = createStandardDeck();
    const byRankRefill = new Map<Rank, Card[]>();
    for (const c of refillDeck) {
      const list = byRankRefill.get(c.rank) ?? [];
      list.push(c);
      byRankRefill.set(c.rank, list);
    }
    const refillSess = new GoFishSession(
      { ...baseCfg, difficulty: 'master', isDailyChallenge: true },
      'CapRefillTester',
    );
    const rs = refillSess.getState();
    rs.melds = [
      {
        id: 'm-10',
        ownerId: 'cpu-1',
        rank: 10,
        kind: 'trio',
        cards: byRankRefill.get(10)!.slice(0, 3),
        pointsAwarded: 45,
      },
    ];
    rs.players[0].hand = [byRankRefill.get(10)![3]];
    rs.players[1].hand = [byRankRefill.get(7)![0], byRankRefill.get(8)![0]];
    rs.pond = [byRankRefill.get(2)![0], byRankRefill.get(3)![0], byRankRefill.get(4)![0], byRankRefill.get(5)![0]];
    rs.activePlayerIndex = 0;
    rs.phase = 'awaiting_ask';
    const capRes = refillSess.capFourth(10);
    expect(capRes.newEvents.some((ev) => ev.kind === 'refill')).toBe(true);
    expect(refillSess.canUndo()).toBe(false);
    expect(refillSess.undo()).toBe(false);
  });

  it('P2-6: Tactical War Master decisively outperforms Club (>52%) and crushes Relaxed (>80%) across 300 symmetric games', () => {
    const runSymmetricWar = (
      tierA: DifficultyTier,
      tierB: DifficultyTier,
      games: number,
    ): number => {
      let winsA = 0;
      const mascots: readonly MascotId[] = ['vesper', 'barnaby', 'aldous', 'clover', 'bramwell', 'mochi'];
      for (let g = 0; g < games; g += 1) {
        const swap = g % 2 === 1;
        const t0 = swap ? tierB : tierA;
        const t1 = swap ? tierA : tierB;
        const m0 = mascots[g % mascots.length];
        const m1 = mascots[(g + 3) % mascots.length];
        let st = createInitialWarState({
          mode: 'tactical',
          opponent: m1,
          difficulty: t1,
          seed: 51_000 + Math.floor(g / 2) * 31,
        });
        const rng0 = mulberry32(81_000 + g * 7);
        let steps = 0;
        while (st.phase !== 'match_over' && steps < 400) {
          steps += 1;
          const view0: WarCpuPublicView = {
            mode: st.config.mode,
            difficulty: t0,
            mascotId: m0,
            roundNumber: st.roundNumber,
            maxRounds: st.maxRounds,
            phase: st.phase,
            warDepth: st.warDepth,
            potCount: st.pot.length,
            myReserve: st.players[0].reserve.map((c) => ({ ...c })),
            myTotalCards: getTotalWarCards(st.players[0]),
            opponentTotalCards: getTotalWarCards(st.players[1]),
            seenPublicRanks: [...st.seenPublicRanks],
          };
          const pick0 = chooseWarCpuCard(view0, rng0);
          st = playWarDuelStep(st, pick0?.id);
        }
        const c0 = getTotalWarCards(st.players[0]);
        const c1 = getTotalWarCards(st.players[1]);
        if ((c0 > c1 && !swap) || (c1 > c0 && swap)) winsA += 1;
      }
      return winsA / games;
    };

    const masterVsClub = runSymmetricWar('master', 'club', 300);
    const masterVsRelaxed = runSymmetricWar('master', 'relaxed', 300);
    const clubVsRelaxed = runSymmetricWar('club', 'relaxed', 300);

    expect(masterVsClub).toBeGreaterThan(0.52);
    expect(masterVsRelaxed).toBeGreaterThan(0.80);
    expect(clubVsRelaxed).toBeGreaterThan(0.70);
  }, 30_000);
});

// ============================================================================
// 6. PRE-CRITIC HARDCORE CARD-EXPERT FIX WAVE (Bugs 1A, 2A, 2B, 3A, 3B, 3C, 5A, 5C)
// ============================================================================
describe('6. Pre-Critic Hardcore Card-Expert Fix Wave (Bugs 1A, 2A, 2B, 3A, 3B, 3C, 5A, 5C)', () => {
  it('Bug 5C & Bug 5A: Go Fish auto-melds Human dealt Trio/Book on CPU-lead Hand 2+ (seed 218), preserves Hand 1 interactive slam & 4th card, and auto-slams on empty-Pond miss', () => {
    // --- Bug 5C: Exact repro (Club 2P, seed 218, interactiveHuman: true, Hand 2 where CPU leads first!) ---
    const gf218 = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      targetMode: 'standard',
      autoPond: true,
      interactiveHuman: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 218,
    });
    expect(gf218.handNumber).toBe(1);
    expect(gf218.activePlayerIndex).toBe(0);
    gf218.phase = 'hand_over';
    const hand2 = applyGoFishAction(gf218, { type: 'START_NEXT_HAND' });
    expect(hand2.handNumber).toBe(2);
    expect(hand2.activePlayerIndex).toBe(1); // CPU leads first on Hand 2!
    assertGoFishCardConservation52(hand2);
    assertScoreReconciliation(hand2.players);
    // Human MUST NOT start Hand 2 with an unmelded Trio (3+ of any rank) that CPU can steal on Turn 1!
    const h2Counts = new Map<Rank, number>();
    for (const c of hand2.players[0].hand) {
      h2Counts.set(c.rank, (h2Counts.get(c.rank) ?? 0) + 1);
    }
    expect(Array.from(h2Counts.values()).every((cnt) => cnt < 3)).toBe(true);
    // And verify across 40 seeds that on Hand 2 (CPU leads) Human NEVER holds an unmelded Trio,
    // while on Hand 1 (Human leads) interactive-slam UX IS preserved when Human is dealt a Trio!
    let sawHand1InteractiveTrio = false;
    let sawHand2HumanAutoMeld = false;
    let sawHand2HumanDeal4Preserved = false;
    for (let s = 1; s <= 120; s += 1) {
      const h1 = createInitialGameState({
        rulePreset: 'club',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        autoPond: true,
        interactiveHuman: true,
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: true,
        seed: s,
      });
      const c1 = new Map<Rank, number>();
      for (const cardItem of h1.players[0].hand) {
        c1.set(cardItem.rank, (c1.get(cardItem.rank) ?? 0) + 1);
      }
      if (Array.from(c1.values()).some((cnt) => cnt >= 3)) {
        sawHand1InteractiveTrio = true;
      }
      h1.phase = 'hand_over';
      const h2 = applyGoFishAction(h1, { type: 'START_NEXT_HAND' });
      const c2 = new Map<Rank, number>();
      for (const cardItem of h2.players[0].hand) {
        c2.set(cardItem.rank, (c2.get(cardItem.rank) ?? 0) + 1);
      }
      expect(Array.from(c2.values()).every((cnt) => cnt < 3)).toBe(true);
      const humanMelds = h2.melds.filter((m) => m.ownerId === 'human');
      if (humanMelds.length > 0) {
        sawHand2HumanAutoMeld = true;
        for (const m of humanMelds) {
          expect(m.cards).toHaveLength(3);
          expect(m.cappedById).toBeUndefined();
          if (h2.players[0].hand.some((x) => x.rank === m.rank)) {
            sawHand2HumanDeal4Preserved = true;
          }
        }
      }
    }
    expect(sawHand1InteractiveTrio).toBe(true);
    expect(sawHand2HumanAutoMeld).toBe(true);
    // Scan higher seeds if needed to prove deal-4 on Hand 2 preserves the 4th card symmetrically with CPU
    if (!sawHand2HumanDeal4Preserved) {
      for (let s = 121; s <= 2500 && !sawHand2HumanDeal4Preserved; s += 1) {
        const h1 = createInitialGameState({
          rulePreset: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          difficulty: 'club',
          targetMode: 'standard',
          autoPond: true,
          interactiveHuman: true,
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          jumboIndex: true,
          seed: s,
        });
        h1.phase = 'hand_over';
        const h2 = applyGoFishAction(h1, { type: 'START_NEXT_HAND' });
        for (const m of h2.melds.filter((x) => x.ownerId === 'human')) {
          if (h2.players[0].hand.some((x) => x.rank === m.rank)) {
            expect(m.cards).toHaveLength(3);
            expect(m.cappedById).toBeUndefined();
            sawHand2HumanDeal4Preserved = true;
            break;
          }
        }
      }
    }
    expect(sawHand2HumanDeal4Preserved).toBe(true);

    // --- Bug 5A: Empty-Pond miss with interactiveHuman: true auto-slams held Trio (Club) & Book (Classic) before advancing turn ---
    const deck = createStandardDeck();
    const byRank = new Map<Rank, Card[]>();
    for (const c of deck) {
      const list = byRank.get(c.rank) ?? [];
      list.push(c);
      byRank.set(c.rank, list);
    }

    // (a) Club mode 3P empty Pond: Human holds unslammed Trio of 7s + 13x2; asks cpu-1 (0 Kings) -> MISS with pond.length === 0!
    // Must auto-slam Human's Trio of 7s BEFORE advancing turn so cpu-1/cpu-2 can NEVER steal Human's 7s!
    const club3pEmpty = createInitialGameState({
      rulePreset: 'club',
      playerCount: 3,
      opponents: ['vesper', 'barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      autoPond: true,
      interactiveHuman: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 5502,
    });
    club3pEmpty.melds = ([2, 3, 4, 5, 6, 8, 9, 10, 11, 12] as Rank[]).map((r) => ({
      id: `m-5a3-${r}`,
      ownerId: r % 2 === 0 ? 'human' : 'cpu-1',
      rank: r,
      kind: 'trio',
      cards: byRank.get(r)!,
      cappedById: r % 2 === 0 ? 'human' : 'cpu-1',
      pointsAwarded: 40,
    }));
    club3pEmpty.players.forEach((p) => {
      p.score = 0;
      p.breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    });
    club3pEmpty.pond = [];
    club3pEmpty.players[0].hand = [...byRank.get(7)!.slice(0, 3), byRank.get(13)![0], byRank.get(13)![1]];
    club3pEmpty.players[1].hand = [byRank.get(14)![0], byRank.get(14)![1]];
    club3pEmpty.players[2].hand = [byRank.get(7)![3], byRank.get(13)![2], byRank.get(13)![3], byRank.get(14)![2], byRank.get(14)![3]];
    club3pEmpty.activePlayerIndex = 0;
    club3pEmpty.phase = 'awaiting_ask';
    assertStrictDeckInvariants(collectGoFishCards(club3pEmpty), 'bug5a-club-init');

    const afterClubMiss = applyGoFishAction(club3pEmpty, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 13,
    });
    assertStrictDeckInvariants(collectGoFishCards(afterClubMiss), 'bug5a-club-after');
    assertScoreReconciliation(afterClubMiss.players);
    expect(afterClubMiss.activePlayerIndex).toBe(1);
    expect(afterClubMiss.melds.some((m) => m.rank === 7 && m.ownerId === 'human')).toBe(true);
    expect(afterClubMiss.players[0].hand.filter((c) => c.rank === 7)).toHaveLength(0);

    // (b) Classic mode 3P empty Pond: Human holds unslammed 4-card Book of 7s + 13x2, misses on cpu-1 -> auto-slams Book of 7s before turn advances!
    const classic3pEmpty = createInitialGameState({
      rulePreset: 'classic',
      playerCount: 3,
      opponents: ['vesper', 'barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      autoPond: true,
      interactiveHuman: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 5503,
    });
    classic3pEmpty.melds = ([2, 3, 4, 5, 6, 8, 9, 10, 11, 12] as Rank[]).map((r) => ({
      id: `m-5ac-${r}`,
      ownerId: r % 2 === 0 ? 'human' : 'cpu-1',
      rank: r,
      kind: 'book',
      cards: byRank.get(r)!,
      pointsAwarded: 1,
    }));
    classic3pEmpty.players.forEach((p) => {
      p.score = 0;
      p.breakdown = { triosOrBooks: 0, cap4th: 0, cleanOut: 0, hookWagers: 0, total: 0 };
    });
    classic3pEmpty.pond = [];
    classic3pEmpty.players[0].hand = [...byRank.get(7)!, byRank.get(13)![0], byRank.get(13)![1]];
    classic3pEmpty.players[1].hand = [byRank.get(14)![0], byRank.get(14)![1]];
    classic3pEmpty.players[2].hand = [byRank.get(13)![2], byRank.get(13)![3], byRank.get(14)![2], byRank.get(14)![3]];
    classic3pEmpty.activePlayerIndex = 0;
    classic3pEmpty.phase = 'awaiting_ask';
    assertStrictDeckInvariants(collectGoFishCards(classic3pEmpty), 'bug5a-classic-init');

    const afterClassicMiss = applyGoFishAction(classic3pEmpty, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 13,
    });
    assertStrictDeckInvariants(collectGoFishCards(afterClassicMiss), 'bug5a-classic-after');
    assertScoreReconciliation(afterClassicMiss.players);
    expect(afterClassicMiss.activePlayerIndex).toBe(1);
    expect(afterClassicMiss.melds.some((m) => m.rank === 7 && m.ownerId === 'human' && m.kind === 'book')).toBe(true);
    expect(afterClassicMiss.players[0].hand.filter((c) => c.rank === 7)).toHaveLength(0);

    // (c) Bug 5A Clean-Out + Termination edge case: Human holds ONLY an unslammed Trio of 7s (3 cards) in 3P Club
    // with empty Pond, asks cpu-1 (who has 0 7s while cpu-2 holds 7♠) -> misses -> auto-slams Trio of 7s,
    // earns +15 Clean Out bonus, empties hand cleanly (cpu-2 still holds 7♠ Cap-4th so hand continues with zero deadlock!).
    const club3pCleanOut = structuredClone(club3pEmpty);
    club3pCleanOut.players[0].hand = [...byRank.get(7)!.slice(0, 3)]; // ONLY 3 cards!
    club3pCleanOut.players[1].hand = [byRank.get(14)![0], byRank.get(14)![1], byRank.get(13)![0]];
    club3pCleanOut.players[2].hand = [byRank.get(7)![3], byRank.get(13)![1], byRank.get(13)![2], byRank.get(13)![3], byRank.get(14)![2], byRank.get(14)![3]];
    assertStrictDeckInvariants(collectGoFishCards(club3pCleanOut), 'bug5a-cleanout-init');
    const afterCleanOutMiss = applyGoFishAction(club3pCleanOut, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 7,
    });
    assertStrictDeckInvariants(collectGoFishCards(afterCleanOutMiss), 'bug5a-cleanout-after');
    assertScoreReconciliation(afterCleanOutMiss.players);
    expect(afterCleanOutMiss.players[0].hand).toHaveLength(0);
    expect(afterCleanOutMiss.players[0].breakdown.cleanOut).toBe(15);
    expect(afterCleanOutMiss.melds.some((m) => m.rank === 7 && m.ownerId === 'human')).toBe(true);
    expect(afterCleanOutMiss.activePlayerIndex).toBe(1);

    // (d) Continue from that empty-hand Clean-Out state so cpu-1/cpu-2 play cleanly with zero deadlock
    const afterCpu1FollowUp = applyGoFishAction(afterCleanOutMiss, {
      type: 'ASK',
      actorId: 'cpu-1',
      targetId: 'cpu-2',
      rank: 13,
    });
    assertStrictDeckInvariants(collectGoFishCards(afterCpu1FollowUp), 'bug5a-cleanout-followup');
    assertScoreReconciliation(afterCpu1FollowUp.players);

    // (e) Empty-Pond DRAW_POND fallback Clean-Out + immediate termination:
    // Human holds all 4 7s with empty Pond and cpu-2 empty -> DRAW_POND auto-slams Trio + Cap 4th,
    // awards +15 Clean Out bonus, and terminates cleanly into hand_over / match_over!
    const emptyPondTapCleanOut = structuredClone(club3pEmpty);
    emptyPondTapCleanOut.players[0].hand = [...byRank.get(7)!];
    emptyPondTapCleanOut.players[1].hand = [...byRank.get(13)!, ...byRank.get(14)!];
    emptyPondTapCleanOut.players[2].hand = [];
    emptyPondTapCleanOut.phase = 'awaiting_pond_tap';
    assertStrictDeckInvariants(collectGoFishCards(emptyPondTapCleanOut), 'bug5a-empty-draw-init');
    const afterEmptyDrawTerm = applyGoFishAction(emptyPondTapCleanOut, {
      type: 'DRAW_POND',
      actorId: 'human',
    });
    assertStrictDeckInvariants(collectGoFishCards(afterEmptyDrawTerm), 'bug5a-empty-draw-after');
    assertScoreReconciliation(afterEmptyDrawTerm.players);
    expect(afterEmptyDrawTerm.players[0].hand).toHaveLength(0);
    expect(afterEmptyDrawTerm.players[0].breakdown.cleanOut).toBe(15);
    expect(afterEmptyDrawTerm.melds.some((m) => m.rank === 7 && m.ownerId === 'human' && m.cappedById === 'human')).toBe(true);
    expect(['hand_over', 'match_over']).toContain(afterEmptyDrawTerm.phase);
  });

  it('Bug 1A: Hearts 4th-to-act safely burns A♠/K♠ on clean Spade tricks (forced over AND [A♠, 4♠] sole guard) while still ducking when 3rd-to-act, dirty trick, or holding Q♠', () => {
    const makeHeartsView = (overrides: Partial<HeartsCpuPublicView>): HeartsCpuPublicView => ({
      mode: 'classic',
      difficulty: 'master',
      myPlayerId: 'cpu-3',
      mySeatIndex: 3,
      mascotId: 'vesper',
      myHand: [],
      legalCards: [],
      trickNumber: 4,
      heartsBroken: false,
      currentTrick: [
        { playerId: 'human', seatIndex: 0, card: card('spades', 5) },
        { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 7) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 9) },
      ],
      publicPlayedCards: [], // Q♠ NOT gone!
      knownVoidSuits: { human: {}, 'cpu-1': {}, 'cpu-2': {}, 'cpu-3': {} },
      playerScores: [
        { id: 'human', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-1', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-2', handRawPoints: 0, totalScore: 10 },
        { id: 'cpu-3', handRawPoints: 0, totalScore: 10 },
      ],
      ...overrides,
    });

    for (const difficulty of ['master', 'club'] as const) {
      for (let s = 1; s <= 20; s += 1) {
        // 1. Forced over as 4th-to-act on clean Spade trick [5♠, 7♠, 9♠]: MUST burn A♠ / K♠ instead of stranding behind 10♠!
        const forcedAce = makeHeartsView({
          difficulty,
          myHand: [card('spades', 10), card('spades', 14), card('clubs', 6)],
          legalCards: [card('spades', 10), card('spades', 14)],
        });
        expect(chooseHeartsCpuCard(forcedAce, mulberry32(s * 11)).id).toBe('spades-14');

        const forcedKing = makeHeartsView({
          difficulty,
          myHand: [card('spades', 10), card('spades', 13), card('clubs', 6)],
          legalCards: [card('spades', 10), card('spades', 13)],
        });
        expect(chooseHeartsCpuCard(forcedKing, mulberry32(s * 13)).id).toBe('spades-13');

        // 2. Holding [A♠, 4♠] (sole low Spade guard) as 4th-to-act on clean [5♠, 7♠, 9♠]: MUST burn A♠ cleanly & keep 4♠!
        const guardAce = makeHeartsView({
          difficulty,
          myHand: [card('spades', 4), card('spades', 14), card('clubs', 6)],
          legalCards: [card('spades', 4), card('spades', 14)],
        });
        expect(chooseHeartsCpuCard(guardAce, mulberry32(s * 17)).id).toBe('spades-14');

        // 3. Holding [A♠, 4♠] over K♠ as 4th-to-act on clean [5♠, K♠, 9♠]: MUST burn A♠ cleanly & keep 4♠!
        const overKing = makeHeartsView({
          difficulty,
          myHand: [card('spades', 4), card('spades', 14), card('clubs', 6)],
          legalCards: [card('spades', 4), card('spades', 14)],
          currentTrick: [
            { playerId: 'human', seatIndex: 0, card: card('spades', 5) },
            { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 13) },
            { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 9) },
          ],
        });
        expect(chooseHeartsCpuCard(overKing, mulberry32(s * 19)).id).toBe('spades-14');

        // Negative guard A: 3rd-to-act (Seat 4 still behind!) -> MUST NOT burn A♠!
        const thirdToAct = makeHeartsView({
          difficulty,
          mySeatIndex: 2,
          myPlayerId: 'cpu-2',
          myHand: [card('spades', 4), card('spades', 14), card('clubs', 6)],
          legalCards: [card('spades', 4), card('spades', 14)],
          currentTrick: [
            { playerId: 'human', seatIndex: 0, card: card('spades', 5) },
            { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 7) },
          ],
        });
        expect(chooseHeartsCpuCard(thirdToAct, mulberry32(s * 23)).id).toBe('spades-4');

        // Negative guard B: Dirty Spade trick (Q♠ or Heart sloughed in trick!) -> MUST duck 4♠!
        const dirtyQ = makeHeartsView({
          difficulty,
          myHand: [card('spades', 4), card('spades', 14), card('clubs', 6)],
          legalCards: [card('spades', 4), card('spades', 14)],
          currentTrick: [
            { playerId: 'human', seatIndex: 0, card: card('spades', 5) },
            { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 7) },
            { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 12) }, // Q♠ in trick!
          ],
        });
        expect(chooseHeartsCpuCard(dirtyQ, mulberry32(s * 29)).id).toBe('spades-4');

        const dirtyHeart = makeHeartsView({
          difficulty,
          myHand: [card('spades', 4), card('spades', 14), card('clubs', 6)],
          legalCards: [card('spades', 4), card('spades', 14)],
          currentTrick: [
            { playerId: 'human', seatIndex: 0, card: card('spades', 5) },
            { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 7) },
            { playerId: 'cpu-2', seatIndex: 2, card: card('hearts', 9) }, // Heart sloughed!
          ],
        });
        expect(chooseHeartsCpuCard(dirtyHeart, mulberry32(s * 31)).id).toBe('spades-4');

        // Negative guard C: Holding Q♠ ourselves ([A♠, Q♠, 4♠]) -> duck 4♠ instead of needlessly taking lead!
        const holdsOwnQ = makeHeartsView({
          difficulty,
          myHand: [card('spades', 4), card('spades', 12), card('spades', 14)],
          legalCards: [card('spades', 4), card('spades', 12), card('spades', 14)],
        });
        expect(chooseHeartsCpuCard(holdsOwnQ, mulberry32(s * 37)).id).toBe('spades-4');

        // 4. Forced over as 4th-to-act on a 1-Heart penalty Spade trick [5♠, 7♠, 9♥] while Q♠ is still out (and NOT in trick):
        // Both 10♠ and A♠ win the exact same 1-pt trick and nobody acts behind seat 4 -> MUST burn A♠ instead of stranding it!
        const forcedPenaltySpade = makeHeartsView({
          difficulty,
          myHand: [card('spades', 10), card('spades', 14), card('clubs', 6)],
          legalCards: [card('spades', 10), card('spades', 14)],
          currentTrick: [
            { playerId: 'human', seatIndex: 0, card: card('spades', 5) },
            { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 7) },
            { playerId: 'cpu-2', seatIndex: 2, card: card('hearts', 9) },
          ],
        });
        expect(chooseHeartsCpuCard(forcedPenaltySpade, mulberry32(s * 41)).id).toBe('spades-14');
      }
    }

    // 5. Master 4th-to-act capturing J♦ (-10) on clean Spade trick [5♠, J♦, 9♠] holding [A♠, 10♠] MUST burn A♠ (not strand A♠ behind 10♠)!
    const jackSpadeCapture = makeHeartsView({
      mode: 'jack_diamonds',
      difficulty: 'master',
      myHand: [card('spades', 10), card('spades', 14), card('clubs', 6)],
      legalCards: [card('spades', 10), card('spades', 14)],
      currentTrick: [
        { playerId: 'human', seatIndex: 0, card: card('spades', 5) },
        { playerId: 'cpu-1', seatIndex: 1, card: card('diamonds', 11) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 9) },
      ],
    });
    expect(chooseHeartsCpuCard(jackSpadeCapture, mulberry32(43)).id).toBe('spades-14');
  });

  it('Bug 2A & Bug 2B: Gin Rummy Relaxed never misses Knock/Gin to noise, preserves 30-pt King set when legalDeadwood is empty, and engine KNOCK_OR_GIN throws on forbidden justPickedDiscardId', () => {
    // --- Bug 2A (Part 1): Relaxed never misses obvious Knock due to ±2.25 noise across 100 seeds! ---
    // Melds: [3♠,3♥,3♦] + [6♣,7♣,8♣] + [9♦,10♦]? Wait: 8 cards melded + 3 deadwood = 11 cards!
    // Melds: [3♠,3♥,3♦,3♣] (4 cards) + [6♣,7♣,8♣,9♣] (4 cards) + deadwood [K♥ (10), 8♦ (8), 2♠ (2)] = 11 cards!
    // Discarding K♥ leaves 8+2=10 (<= 10 -> LEGAL KNOCK!); discarding 8♦ leaves 10+2=12 (> 10 -> MISSES KNOCK!).
    const knockNoiseView: GinCpuPublicView = {
      mode: 'standard',
      difficulty: 'relaxed',
      myPlayerId: 'cpu-1',
      mascotId: 'clover',
      myHand: [
        card('spades', 3), card('hearts', 3), card('diamonds', 3), card('clubs', 3),
        card('clubs', 6), card('clubs', 7), card('clubs', 8), card('clubs', 9),
        card('hearts', 13), card('diamonds', 8), card('spades', 2),
      ],
      phase: 'discarding',
      knockLimit: 10,
      stockCount: 20,
      discardPileHistory: [card('diamonds', 5)],
      opponentPublicPickups: [],
    };
    for (let s = 1; s <= 100; s += 1) {
      const act = chooseGinCpuAction(knockNoiseView, mulberry32(s * 7919));
      expect(act).toEqual({
        type: 'KNOCK_OR_GIN',
        actorId: 'cpu-1',
        discardCardId: 'hearts-13',
      });
    }

    // --- Bug 2A (Part 2): Empty legalDeadwood (justPickedDiscardId is the ONLY deadwood card!) ---
    // Melds: 3-card 30-pt King set [K♠, K♥, K♦] + 3-card [9♠, 9♥, 9♦] + 4-card run [2♠, 3♠, 4♠, 5♠] + justPickedDiscardId Q♣ (10 pts).
    // With knockLimit = 5 (Oklahoma), NO knock exists -> MUST trim an expendable end of the 4-card run (2♠ or 5♠ -> 10 DW),
    // NEVER shattering the 3-card 30-pt King set (which would leave 30 DW)!
    const emptyLegalDwNoKnock: GinCpuPublicView = {
      mode: 'oklahoma',
      difficulty: 'relaxed',
      myPlayerId: 'cpu-1',
      mascotId: 'clover',
      myHand: [
        card('spades', 13), card('hearts', 13), card('diamonds', 13),
        card('spades', 9), card('hearts', 9), card('diamonds', 9),
        card('spades', 2), card('spades', 3), card('spades', 4), card('spades', 5),
        card('clubs', 12), // justPickedDiscardId!
      ],
      justPickedDiscardId: 'clubs-12',
      phase: 'discarding',
      knockLimit: 5,
      stockCount: 18,
      discardPileHistory: [card('diamonds', 2)],
      opponentPublicPickups: [],
    };
    for (let s = 1; s <= 40; s += 1) {
      const act = chooseGinCpuAction(emptyLegalDwNoKnock, mulberry32(s * 101));
      expect(act.type).toBe('DISCARD');
      if (act.type === 'DISCARD') {
        expect(['spades-2', 'spades-5']).toContain(act.cardId);
      }
    }

    // Same empty legalDeadwood when knockLimit = 10 -> MUST knock by trimming 2♠ or 5♠ (10 DW <= 10)!
    const emptyLegalDwCanKnock: GinCpuPublicView = {
      ...emptyLegalDwNoKnock,
      mode: 'standard',
      knockLimit: 10,
    };
    const knockTrimAct = chooseGinCpuAction(emptyLegalDwCanKnock, mulberry32(7));
    expect(knockTrimAct.type).toBe('KNOCK_OR_GIN');
    if (knockTrimAct.type === 'KNOCK_OR_GIN') {
      expect(['spades-2', 'spades-5']).toContain(knockTrimAct.discardCardId);
    }

    // --- Bug 2B: Pure Engine KNOCK_OR_GIN throws explicit Error when discardCardId === justPickedDiscardId ---
    const ginSt = createInitialGinRummyState({
      mode: 'standard',
      opponent: 'vesper',
      difficulty: 'club',
      targetMode: 'standard',
      seed: 2201,
    });
    const allDeck = createStandardDeck();
    const hand11 = [
      card('spades', 9), card('spades', 10), card('spades', 11),
      card('hearts', 3), card('diamonds', 3), card('clubs', 3),
      card('hearts', 4), card('diamonds', 4), card('clubs', 4),
      card('diamonds', 13), // legal knock discard!
      card('clubs', 13),    // justPickedDiscardId (FORBIDDEN immediate re-discard!)
    ];
    const opp10 = [
      card('clubs', 14), card('clubs', 2), card('clubs', 5),
      card('diamonds', 5), card('diamonds', 6), card('diamonds', 7),
      card('spades', 2), card('spades', 5), card('hearts', 6), card('hearts', 8),
    ];
    const used = new Set([...hand11, ...opp10].map((c) => c.id));
    const rem = allDeck.filter((c) => !used.has(c.id));
    ginSt.players[0].hand = hand11;
    ginSt.players[1].hand = opp10;
    ginSt.discardPile = [rem[0]];
    ginSt.stock = rem.slice(1);
    ginSt.phase = 'discarding';
    ginSt.activePlayerIndex = 0;
    ginSt.firstUpcardPhase = undefined;
    ginSt.justPickedDiscardId = 'clubs-13';
    assertStrictDeckInvariants(collectGinCards(ginSt), 'bug2b-init');

    // Explicit forbidden discardCardId MUST throw (NOT silently substitute diamonds-13!)
    expect(() =>
      applyGinRummyAction(ginSt, {
        type: 'KNOCK_OR_GIN',
        actorId: 'human',
        discardCardId: 'clubs-13',
      }),
    ).toThrow(/justPickedDiscardId|re-discard|discard pile|Illegal KNOCK_OR_GIN/i);

    // Also throws even when NO other card can knock (eval11.canKnock === false)!
    const onlyForbiddenKnocks = structuredClone(ginSt);
    onlyForbiddenKnocks.knockLimit = 5;
    onlyForbiddenKnocks.players[0].hand = [
      card('spades', 9), card('spades', 10), card('spades', 11),
      card('hearts', 3), card('diamonds', 3), card('clubs', 3),
      card('hearts', 4), card('diamonds', 4), card('clubs', 4),
      card('diamonds', 2), // 2 pts
      card('clubs', 13),   // 10 pts, justPickedDiscardId -> discarding diamonds-2 leaves 10 (> 5) so canKnock=false!
    ];
    expect(() =>
      applyGinRummyAction(onlyForbiddenKnocks, {
        type: 'KNOCK_OR_GIN',
        actorId: 'human',
        discardCardId: 'clubs-13',
      }),
    ).toThrow(/re-discard|discard pile|Illegal KNOCK_OR_GIN/i);

    // Legal explicit discardCardId ('diamonds-13') AND omitted discardCardId both still work cleanly!
    const legalRes = applyGinRummyAction(ginSt, {
      type: 'KNOCK_OR_GIN',
      actorId: 'human',
      discardCardId: 'diamonds-13',
    });
    expect(legalRes.phase).toBe('hand_over');
    expect(legalRes.discardPile[legalRes.discardPile.length - 1].id).toBe('diamonds-13');
    assertGinCardConservation52(legalRes);
  });

  it('Bug 3A, 3B & 3C: Tactical War Club protects Aces/Kings on routine skirmishes across all mascots, while Master & computeWarHint always slam highest card on final round or 1-card killshot', () => {
    // --- Bug 3A: Club AI NEVER throws Aces/Kings (rank >= 13) on routine potCount === 0 skirmishes when holding < 13 ---
    const routineBase: WarCpuPublicView = {
      mode: 'tactical',
      difficulty: 'club',
      roundNumber: 5,
      maxRounds: 120,
      phase: 'awaiting_play',
      warDepth: 0,
      potCount: 0,
      myReserve: [card('clubs', 4), card('hearts', 11), card('spades', 14)],
      myTotalCards: 26,
      opponentTotalCards: 26,
      seenPublicRanks: [],
    };
    for (const mascotId of ALL_TEN_MASCOTS) {
      for (let s = 1; s <= 40; s += 1) {
        // Holding Ace + lower cards -> NEVER plays Ace!
        const pickA = chooseWarCpuCard({ ...routineBase, mascotId }, mulberry32(s * 17));
        expect(pickA.rank, `${mascotId} threw away Ace on routine skirmish!`).toBeLessThan(13);

        // Holding King + lower cards -> NEVER plays King!
        const pickK = chooseWarCpuCard(
          {
            ...routineBase,
            mascotId,
            myReserve: [card('clubs', 4), card('hearts', 9), card('spades', 13)],
          },
          mulberry32(s * 19),
        );
        expect(pickK.rank, `${mascotId} threw away King on routine skirmish!`).toBeLessThan(13);

        // Holding BOTH King & Ace + one low card -> protects BOTH champions by playing 4♣!
        const pickKA = chooseWarCpuCard(
          {
            ...routineBase,
            mascotId,
            myReserve: [card('clubs', 4), card('hearts', 13), card('spades', 14)],
          },
          mulberry32(s * 23),
        );
        expect(pickKA.id, `${mascotId} threw away K/A while holding 4♣!`).toBe('clubs-4');
      }
    }

    // Distinct mascot flavor preserved on non-Ace/King cards ([3♣, 8♦, Q♠]): flashy/impatient lead Q♠ more often than Aldous!
    let flashyQueens = 0;
    let aldousQueens = 0;
    const nonChampView: WarCpuPublicView = {
      ...routineBase,
      myReserve: [card('clubs', 3), card('diamonds', 8), card('spades', 12)],
    };
    for (let s = 1; s <= 120; s += 1) {
      if (chooseWarCpuCard({ ...nonChampView, mascotId: 'pip' }, mulberry32(s * 31)).rank === 12) {
        flashyQueens += 1;
      }
      if (chooseWarCpuCard({ ...nonChampView, mascotId: 'aldous' }, mulberry32(s * 31)).rank === 12) {
        aldousQueens += 1;
      }
    }
    expect(flashyQueens).toBeGreaterThan(aldousQueens + 15);

    // --- Bug 3B: Master Tactical War AI slams highest card (A♠) on final round OR 1-card killshot (NEVER scouts 2♣!) ---
    const finalRoundMasterView: WarCpuPublicView = {
      mode: 'tactical',
      difficulty: 'master',
      mascotId: 'vesper',
      roundNumber: 120,
      maxRounds: 120,
      phase: 'awaiting_play',
      warDepth: 0,
      potCount: 0,
      myReserve: [card('clubs', 2), card('diamonds', 6), card('spades', 14)],
      myTotalCards: 26,
      opponentTotalCards: 26,
      seenPublicRanks: [],
    };
    expect(chooseWarCpuCard(finalRoundMasterView, mulberry32(1)).id).toBe('spades-14');
    // Sudden-death round 121 (> maxRounds) -> also A♠!
    expect(chooseWarCpuCard({ ...finalRoundMasterView, roundNumber: 121 }, mulberry32(2)).id).toBe('spades-14');
    // 1-card killshot early in match (round 15, opponentTotalCards === 1) -> A♠!
    expect(
      chooseWarCpuCard(
        { ...finalRoundMasterView, roundNumber: 15, opponentTotalCards: 1 },
        mulberry32(3),
      ).id,
    ).toBe('spades-14');

    // --- Bug 3C: computeWarHint recommends highest card (A♠) on final round OR 1-card killshot (NEVER scouts 2♣!) ---
    const warHintState = createInitialWarState({
      mode: 'tactical',
      opponent: 'vesper',
      difficulty: 'master',
      seed: 3301,
    });
    warHintState.phase = 'awaiting_play';
    warHintState.pot = [];
    warHintState.players[0].reserve = [card('clubs', 2), card('diamonds', 6), card('spades', 14)];

    // Final round (roundNumber === maxRounds) -> recommends A♠!
    const finalRoundState = structuredClone(warHintState);
    finalRoundState.roundNumber = finalRoundState.maxRounds;
    expect(toWarCpuPublicView(finalRoundState).maxRounds).toBe(finalRoundState.maxRounds);
    const finalHint = computeWarHint(finalRoundState);
    expect(finalHint.card.id).toBe('spades-14');
    expect(finalHint.reason).toContain('A♠');

    // 1-card killshot (CPU has only 1 total card left!) -> recommends A♠!
    const killshotState = structuredClone(warHintState);
    killshotState.roundNumber = 12;
    killshotState.players[1].reserve = [card('hearts', 5)];
    killshotState.players[1].drawDeck = [];
    killshotState.players[1].spoils = [];
    const killHint = computeWarHint(killshotState);
    expect(killHint.card.id).toBe('spades-14');
    expect(killHint.reason).toContain('A♠');

    // --- Simultaneous-duel opponentTotalCards accuracy in playWarDuelStep ---
    // When Human has 2 total cards left on a routine round (potCount === 0), Club CPU MUST see opponentTotalCards === 2
    // (NOT 1 due to premature splice!) and protect its Ace (play < 13); when Human truly has 1 card left, CPU slams A♠!
    const allWar52 = createStandardDeck();
    const twoCardHuman = [card('clubs', 5), card('diamonds', 9)];
    const threeCardCpu = [card('clubs', 4), card('hearts', 11), card('spades', 14)];
    const usedWar = new Set([...twoCardHuman, ...threeCardCpu].map((c) => c.id));
    const remWar = allWar52.filter((c) => !usedWar.has(c.id));

    const twoCardState = createInitialWarState({
      mode: 'tactical',
      opponent: 'barnaby',
      difficulty: 'club',
      seed: 3305,
    });
    twoCardState.roundNumber = 15;
    twoCardState.phase = 'awaiting_play';
    twoCardState.pot = [];
    twoCardState.players[0].reserve = [...twoCardHuman];
    twoCardState.players[0].drawDeck = [];
    twoCardState.players[0].spoils = [];
    twoCardState.players[1].reserve = [...threeCardCpu];
    twoCardState.players[1].drawDeck = [...remWar];
    twoCardState.players[1].spoils = [];
    assertWarCardConservation52(twoCardState);

    const afterTwoCardStep = playWarDuelStep(twoCardState, 'clubs-5');
    assertWarCardConservation52(afterTwoCardStep);
    expect(afterTwoCardStep.lastDuel?.cpuCard.rank).toBeLessThan(13); // Did NOT falsely fire A♠ on a 2-card opponent!

    // Now with Human truly on 1 final card left -> Master & Club BOTH slam A♠ for the killshot!
    for (const diff of ['master', 'club'] as const) {
      const oneCardState = structuredClone(twoCardState);
      oneCardState.config.difficulty = diff;
      oneCardState.players[0].reserve = [card('clubs', 5)];
      oneCardState.players[1].drawDeck = [...remWar, card('diamonds', 9)];
      assertWarCardConservation52(oneCardState);
      const afterOneCardStep = playWarDuelStep(oneCardState, 'clubs-5');
      assertWarCardConservation52(afterOneCardStep);
      expect(afterOneCardStep.lastDuel?.cpuCard.id).toBe('spades-14');
      expect(afterOneCardStep.phase).toBe('match_over');
    }
  });
});

// ============================================================================
// 10. CYCLE 2 REBUILD — CRAZY EIGHTS WILD FLAG, GO FISH NEGATIVE MEMORY & GRAMMAR
// ============================================================================
describe('10. Cycle 2 Rebuild — Crazy Eights isWildSuitDeclared, Go Fish Negative Memory Realism & Second-Person Grammar Sweep', () => {
  it('sets Crazy Eights isWildSuitDeclared strictly on Wild 8 plays/suit calls and resets immediately on any normal non-8 play (including rank match K♣ -> K♦)', () => {
    const base = createInitialCrazyEightsState(
      {
        mode: 'countdown_club',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 7101,
      },
      'You',
    );
    expect(base.isWildSuitDeclared).toBe(false);

    // Prepare controlled deterministic hands so we can test Wild 8 (direct & 2-step Compass), DRAW, rank-match K♣ -> K♦, and START_NEXT_HAND
    const st = structuredClone(base);
    st.activePlayerIndex = 0;
    st.phase = 'playing';
    st.discardPile = [card('clubs', 13)]; // K♣ on felt
    st.activeSuit = 'clubs';
    st.isWildSuitDeclared = false;
    st.players[0].hand = [card('spades', 8), card('diamonds', 13), card('hearts', 4)];
    st.players[1].hand = [card('clubs', 13), card('hearts', 13), card('spades', 7)];
    // Swap duplicate K♣ in cpu hand to Q♣ so hand is clean
    st.players[1].hand[0] = card('clubs', 12);

    // 1. Human plays Wild 8♠ without chosenSuit -> enters choosing_wild_suit; suit is NOT declared yet!
    const choosing = applyCrazyEightsAction(st, {
      type: 'PLAY_CARD',
      actorId: 'human',
      cardId: 'spades-8',
    });
    expect(choosing.phase).toBe('choosing_wild_suit');
    expect(choosing.isWildSuitDeclared).toBe(false);

    // 2. Human calls Hearts via CHOOSE_WILD_SUIT -> activeSuit === 'hearts', isWildSuitDeclared === true
    const afterWild = applyCrazyEightsAction(choosing, {
      type: 'CHOOSE_WILD_SUIT',
      actorId: 'human',
      suit: 'hearts',
    });
    expect(afterWild.phase).toBe('playing');
    expect(afterWild.activeSuit).toBe('hearts');
    expect(afterWild.isWildSuitDeclared).toBe(true);

    // 2b. Playing a second Wild 8 on top of a declared Wild 8 clears isWildSuitDeclared while choosing the new suit!
    const chainedWildState = structuredClone(afterWild);
    chainedWildState.activePlayerIndex = 0;
    chainedWildState.players[0].hand = [card('diamonds', 8), card('clubs', 5)];
    const chainedChoosing = applyCrazyEightsAction(chainedWildState, {
      type: 'PLAY_CARD',
      actorId: 'human',
      cardId: 'diamonds-8',
    });
    expect(chainedChoosing.phase).toBe('choosing_wild_suit');
    expect(chainedChoosing.isWildSuitDeclared).toBe(false);

    // 3. CPU plays normal non-8 match (K♥ matching wild-called Hearts!) -> isWildSuitDeclared resets IMMEDIATELY to false!
    const afterNormalSuitMatch = applyCrazyEightsAction(afterWild, {
      type: 'PLAY_CARD',
      actorId: 'cpu-1',
      cardId: 'hearts-13',
    });
    expect(afterNormalSuitMatch.activeSuit).toBe('hearts');
    expect(afterNormalSuitMatch.isWildSuitDeclared).toBe(false);

    // 4. Human plays normal rank match (K♦ on K♥, changing suit WITHOUT a Wild 8!) -> isWildSuitDeclared MUST stay false!
    const afterRankMatch = applyCrazyEightsAction(afterNormalSuitMatch, {
      type: 'PLAY_CARD',
      actorId: 'human',
      cardId: 'diamonds-13',
    });
    expect(afterRankMatch.activeSuit).toBe('diamonds');
    expect(afterRankMatch.isWildSuitDeclared).toBe(false);

    // 5. Direct CPU PLAY_CARD with Wild 8 + chosenSuit sets isWildSuitDeclared === true, then next normal non-8 rank match resets it to false!
    const directWildState = structuredClone(st);
    directWildState.activePlayerIndex = 1;
    directWildState.players[1].hand = [card('hearts', 8), card('spades', 5)];
    directWildState.players[0].hand = [card('clubs', 13), card('diamonds', 13), card('clubs', 6)];
    const afterCpuWild = applyCrazyEightsAction(directWildState, {
      type: 'PLAY_CARD',
      actorId: 'cpu-1',
      cardId: 'hearts-8',
      chosenSuit: 'clubs',
    });
    expect(afterCpuWild.activeSuit).toBe('clubs');
    expect(afterCpuWild.isWildSuitDeclared).toBe(true);

    // Human plays normal K♣ (matching clubs) -> resets false
    const afterHumanClubs = applyCrazyEightsAction(afterCpuWild, {
      type: 'PLAY_CARD',
      actorId: 'human',
      cardId: 'clubs-13',
    });
    expect(afterHumanClubs.isWildSuitDeclared).toBe(false);

    // Now test START_NEXT_HAND resets isWildSuitDeclared to false even if previous hand ended on a Wild 8!
    const handOverWild = structuredClone(afterCpuWild);
    handOverWild.phase = 'hand_over';
    handOverWild.isWildSuitDeclared = true;
    const nextHand = applyCrazyEightsAction(handOverWild, { type: 'START_NEXT_HAND' });
    expect(nextHand.isWildSuitDeclared).toBe(false);
  });

  it('prevents Go Fish Club & Master AI (especially Cleo vesper) from re-asking freshly denied OR freshly emptied (target, rank) with drawsSince === 0 across own asks AND third-party asks', () => {
    for (const difficulty of ['club', 'master'] as const) {
      // Scenario A: Own ask_miss (Cleo asked Human for Kings -> Go Fish!) + drawsSince === 0
      // Scenario B: Own ask_hit (Cleo asked Human for Kings -> Human handed over all Kings!) + drawsSince === 0
      for (const askKind of ['ask_miss', 'ask_hit'] as const) {
        const st = createInitialGameState(
          {
            rulePreset: 'club',
            playerCount: 2,
            opponents: ['vesper'],
            difficulty,
            targetMode: 'standard',
            autoPond: true,
            worldId: 'park_bench',
            deckId: 'hoyle_heritage',
            jumboIndex: true,
            seed: 7201,
          },
          'You',
        );
        st.turnNumber = 4;
        st.players[0].score = 120; // Human is score leader (triggers vesper leader bonus!)
        st.players[0].hand = [card('clubs', 3), card('diamonds', 4), card('hearts', 5), card('spades', 6)];
        // Cleo holds a pair of Kings (high Trio hitGain + royal bias!) AND one low untested 3♠
        st.players[1].hand = [card('spades', 13), card('hearts', 13), card('spades', 3)];
        st.history = [
          {
            seq: 10,
            handNumber: 1,
            turnNumber: 3,
            actorId: 'cpu-1',
            actorName: 'Cleo',
            kind: askKind,
            targetId: 'human',
            rank: 13,
            cardsCount: askKind === 'ask_hit' ? 1 : 0,
            pointsDelta: 0,
            message:
              askKind === 'ask_hit'
                ? 'Cleo asked You for Kings and caught 1!'
                : 'Cleo asked You for Kings — Go Fish!',
            replaySnapshot: {
              pondCount: 24,
              scores: { human: 120, 'cpu-1': 0 },
              handSizes: { human: 4, 'cpu-1': 3 },
              meldsTotal: 0,
            },
          },
        ];

        const view = toCpuPublicView(st, 'cpu-1', 0);
        const mem = updateCpuMemory(createCpuMemory('cpu-1', difficulty, 1), view);
        expect(mem.eliminatedRanks.human?.[13]).toBe(3);
        expect(mem.drawsSinceElimination?.human?.[13]).toBe(0);

        const cands = evaluatePublicAskCandidates(view, mem);
        const kingCand = cands.find((x) => x.targetId === 'human' && x.rank === 13)!;
        const threeCand = cands.find((x) => x.targetId === 'human' && x.rank === 3)!;
        expect(threeCand.expectedPoints).toBeGreaterThan(kingCand.expectedPoints);

        // Across 60 distinct RNG seeds (testing Club variance & Vesper early probe!), Cleo NEVER re-asks Kings!
        for (let seed = 1; seed <= 60; seed += 1) {
          const act = chooseCpuAction(view, mem, mulberry32(seed * 37));
          expect(act.type).toBe('ASK');
          if (act.type === 'ASK') {
            expect(act.rank).toBe(3);
            expect(act.rank).not.toBe(13);
          }
        }
      }

      // Scenario C: Third-party ask_miss AND third-party ask_hit in 3P!
      // Gus (cpu-1) emptied/denied Human's Kings -> Cleo (cpu-2, vesper) NEVER asks Human for Kings while drawsSince === 0!
      for (const thirdPartyKind of ['ask_miss', 'ask_hit'] as const) {
        const st3 = createInitialGameState(
          {
            rulePreset: 'club',
            playerCount: 3,
            opponents: ['barnaby', 'vesper'],
            difficulty,
            targetMode: 'standard',
            autoPond: true,
            worldId: 'park_bench',
            deckId: 'hoyle_heritage',
            jumboIndex: true,
            seed: 7205,
          },
          'You',
        );
        st3.turnNumber = 4;
        st3.players[0].score = 150; // Human leads (triggers vesper leader bonus!)
        st3.players[1].score = 20;
        st3.players[0].hand = [card('clubs', 4), card('diamonds', 5), card('hearts', 6)];
        st3.players[1].hand = [card('clubs', 7), card('diamonds', 8), card('hearts', 9)];
        // Cleo holds pair of Kings + untested 2♠
        st3.players[2].hand = [card('spades', 13), card('hearts', 13), card('spades', 2)];
        st3.history = [
          {
            seq: 12,
            handNumber: 1,
            turnNumber: 3,
            actorId: 'cpu-1',
            actorName: 'Gus',
            kind: thirdPartyKind,
            targetId: 'human',
            rank: 13,
            cardsCount: thirdPartyKind === 'ask_hit' ? 1 : 0,
            pointsDelta: 0,
            message:
              thirdPartyKind === 'ask_hit'
                ? 'Gus asked You for Kings and caught 1!'
                : 'Gus asked You for Kings — Go Fish!',
            replaySnapshot: {
              pondCount: 22,
              scores: { human: 150, 'cpu-1': 20, 'cpu-2': 0 },
              handSizes: { human: 3, 'cpu-1': 3, 'cpu-2': 3 },
              meldsTotal: 0,
            },
          },
        ];

        const cleoView = toCpuPublicView(st3, 'cpu-2', 0);
        const cleoMem = updateCpuMemory(createCpuMemory('cpu-2', difficulty, 1), cleoView);
        expect(cleoMem.eliminatedRanks.human?.[13]).toBe(3);
        expect(cleoMem.drawsSinceElimination?.human?.[13]).toBe(0);

        for (let seed = 1; seed <= 60; seed += 1) {
          const act = chooseCpuAction(cleoView, cleoMem, mulberry32(seed * 53));
          expect(act.type).toBe('ASK');
          if (act.type === 'ASK') {
            expect(act.targetId === 'human' && act.rank === 13).toBe(false);
          }
        }
      }

      // Scenario D: Club variance / Vesper deceptive probe NEVER jumps onto a drawsSince===0 eliminated candidates[1]
      // even when Pond > 12 and turnNumber <= 5!
      const probeSt = createInitialGameState(
        {
          rulePreset: 'club',
          playerCount: 2,
          opponents: ['vesper'],
          difficulty,
          targetMode: 'standard',
          autoPond: true,
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          jumboIndex: true,
          seed: 7209,
        },
        'You',
      );
      probeSt.turnNumber = 2;
      probeSt.players[0].hand = [card('clubs', 5), card('diamonds', 6), card('hearts', 7), card('spades', 8)];
      probeSt.players[1].hand = [card('spades', 2), card('clubs', 14)]; // Untested 2 vs eliminated Ace
      probeSt.history = [
        {
          seq: 5,
          handNumber: 1,
          turnNumber: 1,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'ask_miss',
          targetId: 'human',
          rank: 14,
          pointsDelta: 0,
          message: 'Cleo asked You for Aces — Go Fish!',
          replaySnapshot: {
            pondCount: 26,
            scores: { human: 0, 'cpu-1': 0 },
            handSizes: { human: 4, 'cpu-1': 2 },
            meldsTotal: 0,
          },
        },
      ];
      const probeView = toCpuPublicView(probeSt, 'cpu-1', 0);
      const probeMem = updateCpuMemory(createCpuMemory('cpu-1', difficulty, 1), probeView);
      for (let seed = 1; seed <= 100; seed += 1) {
        const act = chooseCpuAction(probeView, probeMem, mulberry32(seed * 97));
        expect(act.type).toBe('ASK');
        if (act.type === 'ASK') {
          expect(act.rank).toBe(2);
        }
      }

      // Scenario E: Anti-nag regression — once Human draws >= 3 cards OR publicly reveals the rank after Cleo's own ask,
      // pruned memory (drawsSinceElimination === undefined) MUST NOT coalesce to 0 and apply a bogus -45 penalty!
      const staleNagSt = structuredClone(probeSt);
      staleNagSt.turnNumber = 18; // Beyond Club/Master memory cutoff so eliminatedRanks prunes cleanly
      staleNagSt.players[0].hand = [card('spades', 14), card('hearts', 14), card('diamonds', 5), card('clubs', 6)];
      staleNagSt.players[1].hand = [card('clubs', 14), card('diamonds', 14), card('spades', 2)]; // Pair of Aces vs single 2
      staleNagSt.history = [
        {
          seq: 5,
          handNumber: 1,
          turnNumber: 1,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'ask_miss',
          targetId: 'human',
          rank: 14,
          pointsDelta: 0,
          message: 'Cleo asked You for Aces — Go Fish!',
          replaySnapshot: {
            pondCount: 26,
            scores: { human: 0, 'cpu-1': 0 },
            handSizes: { human: 4, 'cpu-1': 3 },
            meldsTotal: 0,
          },
        },
        {
          seq: 6,
          handNumber: 1,
          turnNumber: 2,
          actorId: 'human',
          actorName: 'You',
          kind: 'refill',
          cardsCount: 3,
          pointsDelta: 0,
          message: 'You refilled 3 cards from the Pond',
          replaySnapshot: {
            pondCount: 23,
            scores: { human: 0, 'cpu-1': 0 },
            handSizes: { human: 4, 'cpu-1': 3 },
            meldsTotal: 0,
          },
        },
      ];
      const staleView = toCpuPublicView(staleNagSt, 'cpu-1', 0);
      const staleMem = updateCpuMemory(createCpuMemory('cpu-1', difficulty, 1), staleView);
      expect(staleMem.drawsSinceElimination?.human?.[14]).toBeUndefined();
      const staleCands = evaluatePublicAskCandidates(staleView, staleMem);
      const staleAceCand = staleCands.find((x) => x.targetId === 'human' && x.rank === 14)!;
      expect(staleAceCand.expectedPoints).toBeGreaterThan(0);
    }
  });

  it('produces zero "You takes" / "You draws" / "You reaches" grammar bugs across Hearts, Go Fish, and Crazy Eights when Human is named "You"', () => {
    // 1. Hearts — Old Moon Survival AND Standard Moon Shot when Human ("You") holds J♦!
    const allHearts = createStandardDeck().filter((c) => c.suit === 'hearts');
    const qSpades = card('spades', 12);
    const jDiamonds = card('diamonds', 11);

    // (a) Old Moon Survival: Cleo (cpu-1) shoots the Moon (26 raw pts), Human ("You") holds J♦ (-10).
    //     Set scores so New Moon (+26 to rivals) hits ceiling (50) and leaves Human strictly lower than Cleo -> triggers Old Moon (-26 to Cleo)!
    const oldMoonBase = createInitialHeartsState(
      {
        mode: 'jack_diamonds',
        opponents: ['vesper', 'barnaby', 'pip'],
        difficulty: 'club',
        targetMode: 'quick', // threshold = 50
        seed: 7301,
      },
      'You',
    );
    oldMoonBase.phase = 'playing';
    oldMoonBase.trickNumber = 13;
    oldMoonBase.heartsBroken = true;
    oldMoonBase.currentTrick = [
      { playerId: 'cpu-1', seatIndex: 1, card: card('hearts', 14) },
      { playerId: 'cpu-2', seatIndex: 2, card: card('clubs', 2) },
      { playerId: 'cpu-3', seatIndex: 3, card: card('clubs', 3) },
    ];
    oldMoonBase.activePlayerIndex = 0;
    oldMoonBase.players[0].hand = [card('clubs', 4)];
    oldMoonBase.players[1].hand = [];
    oldMoonBase.players[2].hand = [];
    oldMoonBase.players[3].hand = [];
    // Cleo already has all 12 other Hearts + Q♠ captured; A♥ in current trick completes her 26-pt Moon!
    oldMoonBase.players[1].capturedCards = [...allHearts.filter((c) => c.rank !== 14), qSpades];
    oldMoonBase.players[0].capturedCards = [jDiamonds];
    oldMoonBase.players[2].capturedCards = [];
    oldMoonBase.players[3].capturedCards = [];
    // Scores: Cleo=45, You=20 (New Moon would put You at 20+26-10=36 < 45 & cpu-2 at 30+26=56 >= 50 -> triggers Old Moon Survival!)
    oldMoonBase.players[0].totalScore = 20;
    oldMoonBase.players[1].totalScore = 45;
    oldMoonBase.players[2].totalScore = 30;
    oldMoonBase.players[3].totalScore = 30;

    const afterOldMoon = applyHeartsAction(oldMoonBase, {
      type: 'PLAY_CARD',
      actorId: 'human',
      cardId: 'clubs-4',
    });
    const oldMoonEvent = afterOldMoon.history.find((h) => h.kind === 'shoot_moon');
    expect(oldMoonEvent).toBeDefined();
    expect(oldMoonEvent!.message).toContain('; You take -10 (J♦)');
    expect(oldMoonEvent!.message).not.toMatch(/\bYou takes\b/i);

    // (b) Standard Moon Shot (non-Old-Moon): Cleo=0, You=0, rivals=0 -> Cleo shoots Moon while You hold J♦ (+16)!
    const stdMoonBase = structuredClone(oldMoonBase);
    stdMoonBase.players.forEach((p) => {
      p.totalScore = 0;
    });
    const afterStdMoon = applyHeartsAction(stdMoonBase, {
      type: 'PLAY_CARD',
      actorId: 'human',
      cardId: 'clubs-4',
    });
    const stdMoonEvent = afterStdMoon.history.find((h) => h.kind === 'shoot_moon');
    expect(stdMoonEvent).toBeDefined();
    expect(stdMoonEvent!.message).toContain('You take +16 with J♦ -10 bonus');
    expect(stdMoonEvent!.message).not.toMatch(/\bYou takes\b/i);

    // 2. Go Fish — HUMAN_REPLY_ASK miss detail conjugates asker.name cleanly (both "You" and CPU names!)
    const gfBase = createInitialGameState(
      {
        rulePreset: 'club',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        autoPond: true,
        interactiveHuman: true,
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: true,
        seed: 7305,
      },
      'You',
    );
    // Test with asker named "You" (hook miss AND regular miss) to verify conjugateSubject eliminates "You draws" / "You reaches"
    const gfHookMissYou = structuredClone(gfBase);
    gfHookMissYou.phase = 'awaiting_human_reply';
    gfHookMissYou.players[0].hand = [card('clubs', 5)];
    gfHookMissYou.players[1].name = 'You';
    gfHookMissYou.players[1].hand = [card('spades', 9)];
    gfHookMissYou.pendingHumanReply = {
      askerId: 'cpu-1',
      askerName: 'You',
      rank: 9,
      callHook: true,
    };
    const afterGfHookYou = applyGoFishAction(gfHookMissYou, { type: 'HUMAN_REPLY_ASK' });
    expect(afterGfHookYou.bannerDetail).toContain('Go Fish!');
    expect(afterGfHookYou.bannerDetail).not.toMatch(/\bYou draws\b|\breaches into\b/i);

    const gfPlainMissYou = structuredClone(gfHookMissYou);
    gfPlainMissYou.pendingHumanReply = {
      askerId: 'cpu-1',
      askerName: 'You',
      rank: 9,
      callHook: false,
    };
    const afterGfPlainYou = applyGoFishAction(gfPlainMissYou, { type: 'HUMAN_REPLY_ASK' });
    expect(afterGfPlainYou.bannerDetail).toBe('Go Fish!');
    expect(afterGfPlainYou.bannerDetail).not.toMatch(/\bYou reaches\b/i);

    // Verify normal third-person rival ("Cleo") still conjugates to "Cleo draws" / "Cleo reaches"
    const gfHookMissCleo = structuredClone(gfHookMissYou);
    gfHookMissCleo.players[1].name = 'Cleo';
    gfHookMissCleo.pendingHumanReply = {
      askerId: 'cpu-1',
      askerName: 'Cleo',
      rank: 9,
      callHook: true,
    };
    const afterGfHookCleo = applyGoFishAction(gfHookMissCleo, { type: 'HUMAN_REPLY_ASK' });
    expect(afterGfHookCleo.bannerDetail).toContain('Go Fish!');
    expect(afterGfHookCleo.bannerDetail).not.toMatch(/\bdraws from the Pond\b|\breaches into\b/i);

    // 3. Crazy Eights Classic — no-match draw detail conjugates actor.name cleanly (zero "You draws")
    const c8Classic = createInitialCrazyEightsState(
      {
        mode: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 7309,
      },
      'You',
    );
    c8Classic.activePlayerIndex = 1;
    c8Classic.phase = 'playing';
    c8Classic.discardPile = [card('spades', 13)];
    c8Classic.activeSuit = 'spades';
    c8Classic.players[1].name = 'You';
    c8Classic.players[1].hand = [card('hearts', 4)];
    c8Classic.stock = [card('diamonds', 3), card('clubs', 5)]; // pop() yields clubs-5 (non-match!)
    const afterC8DrawYou = applyCrazyEightsAction(c8Classic, { type: 'DRAW', actorId: 'cpu-1' });
    // Zero-Leak Law: CPU face-down draws NEVER announce whether the drawn card matched or missed!
    expect(afterC8DrawYou.headline).toBe('');
    expect(afterC8DrawYou.detail).toBe('');

    const c8ClassicCleo = structuredClone(c8Classic);
    c8ClassicCleo.players[1].name = 'Cleo';
    const afterC8DrawCleo = applyCrazyEightsAction(c8ClassicCleo, { type: 'DRAW', actorId: 'cpu-1' });
    expect(afterC8DrawCleo.headline).toBe('');
    expect(afterC8DrawCleo.detail).toBe('');

    // 4. Hearts CONFIRM_PASS with lowercase "you" conjugates both "hold" and "lead" cleanly!
    const heartsPassLower = createInitialHeartsState(
      {
        mode: 'classic',
        opponents: ['vesper', 'barnaby', 'pip'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 7311,
      },
      'you',
    );
    heartsPassLower.phase = 'passing';
    heartsPassLower.passDirection = 'left';
    // Give Human ("you") 2♣ and keep it unpassed so Human leads Trick 1
    const twoClubs = card('clubs', 2);
    for (const p of heartsPassLower.players) {
      const ix = p.hand.findIndex((c) => c.id === 'clubs-2');
      if (ix >= 0) p.hand.splice(ix, 1);
    }
    heartsPassLower.players[0].hand.push(twoClubs);
    const threeToPass = heartsPassLower.players[0].hand.filter((c) => c.id !== 'clubs-2').slice(0, 3);
    heartsPassLower.selectedPassCardIds = threeToPass.map((c) => c.id);
    const afterLowerPass = applyHeartsAction(heartsPassLower, { type: 'CONFIRM_PASS' });
    const passEv = afterLowerPass.history.find((h) => h.kind === 'pass_cards');
    expect(passEv?.message).toContain('you hold 2♣ and lead Trick 1!');
    expect(passEv?.message).not.toMatch(/\byou leads\b/i);
  });
});
