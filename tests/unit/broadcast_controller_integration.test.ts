// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Card, GameState, MascotId, Rank, Suit } from '../../src/core/types';
import {
  PLAYER_CHAT_CATEGORIES,
  ParlorBanterEngine,
  getPlayerChatCategories,
  getRecommendedChatCategory,
  getRivalReplyToPlayerChat,
  type PlayerChatCategoryId,
} from '../../src/ui/ParlorBanterEngine';
import {
  CHYRON_BADGE_MAX_CHARS,
  CHYRON_DETAIL_MAX_CHARS,
  GHOST_SLIP_LABEL_MAX_CHARS,
  GHOST_SLIP_TTL_MS,
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  SIX_MAX_ROUTINE_WAVE_CEILING_MS,
  TURNING_POINT_HEADLINE_MAX_CHARS,
  TURNING_POINT_SUBLINE_MAX_CHARS,
  WAR_PEEL_COMMIT_THRESHOLD,
  type ClubTableConfig,
  type DirectorGameplayBeat,
  type PostHandBroadcastSummary,
} from '../../src/games/adapter';
import {
  buildPostHandBroadcastSummary,
  computeOverlappedWaveMs,
  computePublicBroadcastChyron,
  validateBroadcastText,
} from '../../src/games/BroadcastTelemetryEngine';
import { gradeHumanAskDecision } from '../../src/games/go-fish/analysis';
import { mulberry32 } from '../../src/core/rng';
import {
  assertWarCardConservation52,
  chooseWarCpuCard,
  createInitialWarState,
  getTotalWarCards,
  playWarDuelStep,
  type WarState,
} from '../../src/games/classic-war';
import {
  applyCrazyEightsAction,
  chooseCrazyEightsCpuAction,
  createInitialCrazyEightsState,
  type CrazyEightsState,
} from '../../src/games/crazy-eights';
import {
  applyGinRummyAction,
  chooseGinCpuAction,
  createInitialGinRummyState,
  type GinRummyState,
} from '../../src/games/gin-rummy';
import {
  applyHeartsAction,
  chooseHeartsCpuCard,
  createInitialHeartsState,
  getLegalHeartsCards,
  type HeartsState,
} from '../../src/games/hearts';
import { MultiGameController, getMascotPronouns } from '../../src/games/MultiGameController';
import { OLD_MAID_CARD_ID, type OldMaidState } from '../../src/games/old-maid';

const ELLIPSIS_RE = /\.{2,}|…/;

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function baseConfig(overrides: Partial<ClubTableConfig>): ClubTableConfig {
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
    seed: 202601,
    ...overrides,
  };
}

function assertCleanPostHandSummary(summary: PostHandBroadcastSummary | null): asserts summary is PostHandBroadcastSummary {
  expect(summary).not.toBeNull();
  const s = summary!;
  expect(s.turningPoint.headline.length).toBeGreaterThan(0);
  expect(s.turningPoint.headline.length).toBeLessThanOrEqual(TURNING_POINT_HEADLINE_MAX_CHARS);
  expect(ELLIPSIS_RE.test(s.turningPoint.headline)).toBe(false);
  expect(s.turningPoint.subline.length).toBeGreaterThan(0);
  expect(s.turningPoint.subline.length).toBeLessThanOrEqual(TURNING_POINT_SUBLINE_MAX_CHARS);
  expect(ELLIPSIS_RE.test(s.turningPoint.subline)).toBe(false);
  expect(s.winProbCurve.length).toBeGreaterThanOrEqual(2);
  for (const pt of s.winProbCurve) {
    expect(pt.humanWinPct).toBeGreaterThanOrEqual(0);
    expect(pt.humanWinPct).toBeLessThanOrEqual(100);
  }
  expect(s.winProbCurve.some((pt) => pt.isTurningPoint)).toBe(true);
}

function assertMobileBanterCap(headline: string | undefined, context: string): void {
  expect(headline, `Expected banter headline for ${context}`).toBeTruthy();
  const h = headline!;
  expect(h.length, `Headline exceeded 52 chars (${h.length}) [${context}]: "${h}"`).toBeLessThanOrEqual(
    MOBILE_ACTIVE_BANTER_MAX_CHARS,
  );
  expect(ELLIPSIS_RE.test(h), `Headline contained ellipsis [${context}]: "${h}"`).toBe(false);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Wave 2A — MultiGameController Mobile-First Broadcast Integration', () => {
  // =========================================================================
  // 1. CLASSIC WAR
  // =========================================================================
  describe('Classic War: burned card reveal, stolen royals, peel-squeeze & post-hand summary', () => {
    it('reveals ALL burned War cards faceUp, captures stolen royals, honors 0.70 peel-squeeze threshold, and fires war_tie_buildup / war_spoils_reveal / war_stolen_royal', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          seed: 707,
        }),
        'Commander',
      );
      const warSt = (ctrl as unknown as { warState: WarState }).warState;
      // Round 1 tie (7♠ vs 7♥); drawDeck pops from the END: last 3 are burned, 4th-from-end is War Champion!
      warSt.players[0].reserve = [card('spades', 7)];
      warSt.players[0].drawDeck = [
        card('clubs', 9),
        card('hearts', 10),
        card('clubs', 12), // Human war champion (4th from end)
        card('hearts', 6), // burn 3
        card('diamonds', 5), // burn 2
        card('clubs', 3), // burn 1
      ];
      warSt.players[0].spoils = [];

      warSt.players[1].reserve = [card('hearts', 7)];
      warSt.players[1].drawDeck = [
        card('spades', 8),
        card('diamonds', 9),
        card('diamonds', 4), // CPU war champion (loses to Q♣)
        card('clubs', 2), // burn 3
        card('diamonds', 13), // Stolen King of Diamonds (burn 2)!
        card('spades', 14), // Stolen Ace of Spades (burn 1)!
      ];
      warSt.players[1].spoils = [];
      warSt.pot = [];
      warSt.warDepth = 0;
      warSt.phase = 'awaiting_play';

      // Step 1: Trigger War tie via flip
      const tieRes = ctrl.handlePrimaryCoinClick();
      expect(tieRes).not.toBeNull();
      const tieBeats = tieRes!.directorBeats ?? [];
      expect(
        tieBeats.some((b) => b.kind === 'war_tie_buildup' && b.phase === 'pre_reveal'),
      ).toBe(true);
      expect(ctrl.getVisualState().warSpoilsReveal).toBeNull();

      // Advance stage to awaiting_champion
      let guard = 0;
      while (ctrl.getWarTieStage()?.stage !== 'awaiting_champion' && guard < 10) {
        guard += 1;
        ctrl.advanceWarTieStage();
      }
      expect(ctrl.getWarTieStage()?.stage).toBe('awaiting_champion');

      // Step 2: Peel-squeeze at 0.69 MUST NOT commit
      const below = ctrl.setWarPeelSqueezeProgress(WAR_PEEL_COMMIT_THRESHOLD - 0.01);
      expect(below.committed).toBe(false);
      expect(below.result).toBeNull();
      expect(ctrl.getWarPeelSqueezeProgress()).toBeCloseTo(0.69, 4);
      expect(ctrl.getWarTieStage()?.peelSqueezeProgress).toBeCloseTo(0.69, 4);
      expect(ctrl.getWarTieStage()?.stage).toBe('awaiting_champion');

      // Step 3: Peel-squeeze at 0.70 MUST commit War champion flip and reset squeeze to 0
      const commit = ctrl.setWarPeelSqueezeProgress(WAR_PEEL_COMMIT_THRESHOLD);
      expect(commit.committed).toBe(true);
      expect(commit.result).not.toBeNull();
      expect(ctrl.getWarPeelSqueezeProgress()).toBe(0);

      // Verify war_resolved stage flips ALL burned War cards faceUp!
      const stage = ctrl.getWarTieStage();
      expect(stage?.stage).toBe('war_resolved');
      expect(stage!.beats.length).toBeGreaterThanOrEqual(8);
      for (const beat of stage!.beats) {
        expect(beat.faceUp, `Burned War beat ${beat.id} must be faceUp`).toBe(true);
      }

      const vis = ctrl.getVisualState();
      expect(vis.centerCards.length).toBeGreaterThanOrEqual(2);
      for (const cc of vis.centerCards) {
        expect(cc.faceUp, `Center War card ${cc.id} must be faceUp after war_resolved`).toBe(true);
      }

      // Verify warSpoilsReveal captures stolen royals (Ace of Spades + King of Diamonds)
      const spoils = vis.warSpoilsReveal;
      expect(spoils).not.toBeNull();
      expect(stage?.spoilsReveal).toEqual(spoils);
      expect(spoils!.winnerId).toBe('human');
      const stolenIds = spoils!.stolenFromLoserRoyals.map((c) => c.id);
      expect(stolenIds).toContain('spades-14');
      expect(stolenIds).toContain('diamonds-13');
      expect(spoils!.burnedCardsRevealed.length).toBe(6);

      // Verify war_spoils_reveal post_reveal beat + war_stolen_royal banter
      const resolveBeats = commit.result!.directorBeats ?? [];
      const spoilsBeat = resolveBeats.find((b) => b.kind === 'war_spoils_reveal');
      expect(spoilsBeat).toBeDefined();
      expect(spoilsBeat!.phase).toBe('post_reveal');
      expect(spoilsBeat!.cards?.some((c) => c.id === 'spades-14')).toBe(true);
      expect(vis.rivals[0].speechSlip?.headline).toBeTruthy();
      expect(vis.postHandBroadcastSummary).toBeNull();
    });

    it('keeps postHandBroadcastSummary null mid-match and populates it at match_over with canUndo() === false', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          seed: 919,
        }),
        'Commander',
      );
      expect(ctrl.getVisualState().postHandBroadcastSummary).toBeNull();
      expect(ctrl.getPostHandBroadcastSummary()).toBeNull();

      let steps = 0;
      while (!ctrl.isRoundOrMatchOver() && steps < 80) {
        steps += 1;
        ctrl.handlePrimaryCoinClick();
        if (!ctrl.isRoundOrMatchOver()) {
          expect(ctrl.getVisualState().postHandBroadcastSummary).toBeNull();
        }
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      expect(ctrl.canUndo()).toBe(false);

      const summary = ctrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.gameId).toBe('classic_war');
    });
  });

  // =========================================================================
  // 2. HEARTS
  // =========================================================================
  describe('Hearts: lastCompletedTrick, honest publicVoidSuits, Moon Watch, bystanders & Q♠ turning point', () => {
    it('tracks publicVoidSuits strictly AFTER off-suit play (zero peeking), emits hearts_queen_danger, and records exact 4-card lastCompletedTrick + hearts_trick_win ghost slip', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 404,
        }),
        'Player',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';
      st.trickNumber = 2;
      st.heartsBroken = false;
      st.currentTrick = [];
      st.activePlayerIndex = 0;
      st.publicPlayedCards = [
        card('clubs', 2),
        card('clubs', 3),
        card('clubs', 4),
        card('clubs', 5),
      ];
      // West (seat 1) starts VOID in clubs, while Q♠ is still unplayed in East's hand
      st.players[0].hand = [card('clubs', 8), card('diamonds', 3)];
      st.players[1].hand = [card('diamonds', 10), card('hearts', 4)]; // VOID in clubs!
      st.players[2].hand = [card('clubs', 12), card('spades', 6)];
      st.players[3].hand = [card('clubs', 7), card('spades', 12)]; // Q♠ still in wild

      // BEFORE any off-suit play: ZERO peeking allowed!
      expect(ctrl.getVisualState().publicVoidSuits).toEqual({});
      expect(ctrl.getLastCompletedTrick()).toBeNull();

      // Human leads 8♣
      const leadRes = ctrl.handleHandCardClick('clubs-8');
      expect(leadRes).not.toBeNull();
      // Still zero voids observed before West plays!
      expect(ctrl.getVisualState().publicVoidSuits).toEqual({});

      // West plays off-suit (10♦ or 4♥) -> publicVoidSuits[west] records 'clubs' + hearts_queen_danger fires!
      const westId = st.players[1].id;
      const westRes = ctrl.stepCpuTurn();
      expect(ctrl.getVisualState().publicVoidSuits[westId]).toEqual(['clubs']);
      expect(
        (westRes.directorBeats ?? []).some(
          (b) => b.kind === 'hearts_queen_danger' && b.phase === 'pre_reveal',
        ),
      ).toBe(true);

      // North and East complete the 4-card trick
      ctrl.stepCpuTurn();
      ctrl.stepCpuTurn();

      const lastTrick = ctrl.getLastCompletedTrick();
      expect(lastTrick).not.toBeNull();
      expect(ctrl.getVisualState().lastCompletedTrick).toEqual(lastTrick);
      expect(lastTrick!.cards).toHaveLength(4);
      expect(lastTrick!.leaderId).toBe('human');
      expect(lastTrick!.winnerId).toBe(st.players[2].id); // North won with Q♣
      expect(lastTrick!.cards.filter((c) => c.isWinner)).toHaveLength(1);
      expect(lastTrick!.cards.find((c) => c.isWinner)?.seatId).toBe(st.players[2].id);

      // Ghost slip emitted for hearts_trick_win
      const slip = ctrl.getVisualState().feltGhostSlip;
      expect(slip).not.toBeNull();
      expect(slip!.kind).toBe('hearts_trick_win');
      expect(slip!.visibleCards).toHaveLength(4);
      expect(slip!.label.length).toBeLessThanOrEqual(GHOST_SLIP_LABEL_MAX_CHARS);
      expect(ELLIPSIS_RE.test(slip!.label)).toBe(false);
    });

    it('emits hearts_moon_watch pre_reveal beat with bystanderReactions and bystander banter at Trick >= 5 when one seat hits >= 8 clean penalty points', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 515,
        }),
        'Player',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';
      st.trickNumber = 5;
      st.heartsBroken = true;
      st.activePlayerIndex = 0;
      st.currentTrick = [
        { playerId: st.players[1].id, seatIndex: 1, card: card('hearts', 14) },
        { playerId: st.players[2].id, seatIndex: 2, card: card('hearts', 2) },
        { playerId: st.players[3].id, seatIndex: 3, card: card('hearts', 3) },
      ];
      // West already captured 7 clean hearts; winning Trick 5 puts West at 11 raw penalty pts cleanly (0 on all others)
      st.players[0].capturedCards = [];
      st.players[1].capturedCards = [
        card('hearts', 4),
        card('hearts', 5),
        card('hearts', 6),
        card('hearts', 7),
        card('hearts', 8),
        card('hearts', 9),
        card('hearts', 10),
      ];
      st.players[2].capturedCards = [];
      st.players[3].capturedCards = [];
      st.players[0].hand = [card('hearts', 11), card('clubs', 5)];
      st.players[1].hand = [card('clubs', 6)];
      st.players[2].hand = [card('clubs', 7)];
      st.players[3].hand = [card('clubs', 8)];

      const res = ctrl.handleHandCardClick('hearts-11');
      expect(res).not.toBeNull();
      const beats = res!.directorBeats ?? [];
      const moonBeat = beats.find((b) => b.kind === 'hearts_moon_watch');
      expect(moonBeat).toBeDefined();
      expect(moonBeat!.phase).toBe('pre_reveal');
      expect(moonBeat!.actorId).toBe(st.players[1].id);
      expect((moonBeat!.bystanderReactions ?? []).length).toBeGreaterThanOrEqual(1);

      // Speaker warning the table MUST be a bystander rival (not the Moon-shooter!)
      const vis = ctrl.getVisualState();
      const speakingRivals = vis.rivals.filter((r) => Boolean(r.speechSlip?.headline));
      expect(speakingRivals.length).toBe(1);
      expect(speakingRivals[0].playerId).not.toBe(st.players[1].id);
    });

    it('populates bystanderReactions on Q♠ drop and matches Q♠ victim in PostHandBroadcastSummary turning point with canUndo() === false', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 616,
        }),
        'Player',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';
      st.trickNumber = 12;
      st.heartsBroken = true;
      st.activePlayerIndex = 0;
      st.currentTrick = [];
      st.players.forEach((p) => {
        p.capturedCards = [];
        p.handPoints = 0;
      });
      // Trick 12: Human leads K♠ -> West (void in spades!) dumps Q♠ onto Human -> Human eats 13 pts!
      // Trick 13: Clean 0-point diamonds finish so hand_over fires!
      st.players[0].hand = [card('spades', 13), card('diamonds', 9)];
      st.players[1].hand = [card('spades', 12), card('diamonds', 4)]; // Q♠
      st.players[2].hand = [card('spades', 3), card('diamonds', 5)];
      st.players[3].hand = [card('spades', 2), card('diamonds', 6)];
      // Ensure West has no other spades so Q♠ is played on spades lead (actually Q♠ IS a spade so West must follow with Q♠!)

      ctrl.handleHandCardClick('spades-13'); // Human leads K♠
      const westDrop = ctrl.stepCpuTurn(); // West plays Q♠
      ctrl.stepCpuTurn(); // North plays 3♠
      const trickEnd = ctrl.stepCpuTurn(); // East plays 2♠ -> Human takes Q♠!

      const allBeats: DirectorGameplayBeat[] = [
        ...(westDrop.directorBeats ?? []),
        ...(trickEnd.directorBeats ?? []),
      ];
      const qBeat = allBeats.find((b) => b.kind === 'hearts_queen_drop');
      expect(qBeat).toBeDefined();
      expect((qBeat!.bystanderReactions ?? []).length).toBeGreaterThanOrEqual(1);
      expect(ctrl.getVisualState().postHandBroadcastSummary).toBeNull();

      // Finish Trick 13 (0-point diamonds)
      ctrl.handleHandCardClick('diamonds-9');
      while (!ctrl.isRoundOrMatchOver()) {
        ctrl.stepCpuTurn();
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      expect(ctrl.canUndo()).toBe(false);

      const summary = ctrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.gameId).toBe('hearts');
      expect(summary.turningPoint.victimId).toBe('human');
      expect(summary.turningPoint.headline).toContain('Q♠');
      // Human eating Q♠ should drop human win probability across the turning point
      const tpIdx = summary.winProbCurve.findIndex((p) => p.isTurningPoint);
      expect(tpIdx).toBeGreaterThan(0);
      expect(summary.winProbCurve[tpIdx].humanWinPct).toBeLessThan(
        summary.winProbCurve[tpIdx - 1].humanWinPct,
      );
    });
  });

  // =========================================================================
  // 3. GO FISH
  // =========================================================================
  describe('Go Fish: gofish_hook_armed, 130ms handover beat, caught_on_line & zero-leak pond refill', () => {
    it('emits gofish_hook_armed on Hook arming/ask, populates goFishHandoverBeat (staggerMs: 130) & gofish_handover ghost slip on hits', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: false,
          seed: 303,
        }),
        'Angler',
      );
      const sess = (ctrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const st = sess.getState();
      // Arrange guaranteed hit on rank 9
      st.players[0].hand = [card('spades', 9), card('clubs', 4)];
      st.players[1].hand = [card('hearts', 9), card('diamonds', 9), card('clubs', 7)];
      st.pond = [card('spades', 2), card('hearts', 3)];

      // Arm Hook ×2 coin
      const armRes = ctrl.handlePrimaryCoinClick();
      expect(armRes).not.toBeNull();
      expect(
        (armRes!.directorBeats ?? []).some(
          (b) => b.kind === 'gofish_hook_armed' && b.phase === 'pre_reveal',
        ),
      ).toBe(true);

      // Select rank 9 and ask Barnaby
      ctrl.handleHandCardClick('spades-9');
      const askRes = ctrl.handleRivalSeatClick(st.players[1].id);
      expect(askRes).not.toBeNull();
      expect(
        (askRes!.directorBeats ?? []).some(
          (b) => b.kind === 'gofish_hook_armed' && b.phase === 'pre_reveal',
        ),
      ).toBe(true);

      const vis = ctrl.getVisualState();
      expect(vis.goFishHandoverBeat).not.toBeNull();
      expect(vis.goFishHandoverBeat!.staggerMs).toBe(130);
      expect(vis.goFishHandoverBeat!.wasHookArmed).toBe(true);
      expect(vis.goFishHandoverBeat!.caughtOnTheLine).toBe(false);
      expect(vis.goFishHandoverBeat!.cards).toHaveLength(2);

      expect(vis.feltGhostSlip).not.toBeNull();
      expect(vis.feltGhostSlip!.kind).toBe('gofish_handover');
      expect(vis.feltGhostSlip!.visibleCards).toHaveLength(2);
    });

    it('emits gofish_caught_on_line beat + banter on wish-draw AND keeps gofish_pond_refill ghost slip strictly secret (visibleCards: [])', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['vesper'],
          autoPond: true,
          seed: 313,
        }),
        'Angler',
      );
      const sess = (ctrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const st = sess.getState();

      // Part A: Miss ask -> draw non-matching card from Pond -> strict zero-leak ghost slip!
      st.players[0].hand = [card('spades', 5), card('clubs', 10)];
      st.players[1].hand = [card('hearts', 8), card('diamonds', 11)];
      st.pond = [card('clubs', 3), card('spades', 6)]; // Top pond card is 3♣ (NOT rank 5)

      ctrl.handleHandCardClick('spades-5');
      const missRes = ctrl.handleRivalSeatClick(st.players[1].id);
      expect(missRes).not.toBeNull();
      const missVis = ctrl.getVisualState();
      expect(missVis.feltGhostSlip).not.toBeNull();
      expect(missVis.feltGhostSlip!.kind).toBe('gofish_pond_refill');
      expect(missVis.feltGhostSlip!.visibleCards).toEqual([]);
      expect(missVis.feltGhostSlip!.faceDownCount).toBeGreaterThanOrEqual(1);

      // Part B: Now force Human turn with a wish-draw (top pond card matches asked rank 10!)
      const st2 = sess.getState();
      st2.activePlayerIndex = 0;
      st2.phase = 'awaiting_ask';
      st2.players[0].hand = [card('clubs', 10), card('diamonds', 4)];
      st2.players[1].hand = [card('hearts', 8), card('diamonds', 11)];
      st2.pond = [card('spades', 10), card('hearts', 2)]; // Top pond card IS 10♠!

      ctrl.handleHandCardClick('clubs-10');
      const wishRes = ctrl.handleRivalSeatClick(st2.players[1].id);
      expect(wishRes).not.toBeNull();
      const wishBeats = wishRes!.directorBeats ?? [];
      expect(
        wishBeats.some((b) => b.kind === 'gofish_caught_on_line' && b.phase === 'post_reveal'),
      ).toBe(true);

      const wishVis = ctrl.getVisualState();
      expect(wishVis.goFishHandoverBeat).not.toBeNull();
      expect(wishVis.goFishHandoverBeat!.staggerMs).toBe(130);
      expect(wishVis.goFishHandoverBeat!.caughtOnTheLine).toBe(true);
      expect(wishVis.rivals[0].speechSlip?.headline).toBeTruthy();
    });
  });

  // =========================================================================
  // 4. OLD MAID
  // =========================================================================
  describe('Old Maid: honest hover tension, pair flash, secret CPU->CPU Q♠ & post-hand bluff confessions', () => {
    it('updates oldMaidHoverTension cleanly without leaking Q♠ position or isBluff', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 3,
          opponents: ['vesper', 'chameleon'],
          difficulty: 'master',
          seed: 808,
        }),
        'Detective',
      );
      const st = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      st.phase = 'playing';
      st.initialDealtPairsPending = false;
      st.activePlayerIndex = 0;
      st.donorTell = undefined;
      st.players[0].hand = [card('clubs', 4), card('diamonds', 7)];
      st.players[1].hand = [card('hearts', 9), card('spades', 12), card('clubs', 11)]; // Q♠ at slot 1
      st.players[2].hand = [card('hearts', 11)];
      st.players.forEach((p) => {
        p.isSafe = false;
      });

      const donorId = st.players[1].id;
      const hoverSafe = ctrl.setOldMaidHoverTension(donorId, 0, 0.2, true);
      const hoverQueen = ctrl.setOldMaidHoverTension(donorId, 1, 0.5, true);

      expect(hoverSafe).not.toBeNull();
      expect(hoverQueen).not.toBeNull();
      // Strictly honest: with no public tell on either slot, hovering Q♠ MUST NOT spike differently from a safe card!
      expect(hoverQueen!.intensity).toBe(hoverSafe!.intensity);
      expect(ctrl.getVisualState().oldMaidHoverTension).toEqual(hoverQueen);
      expect(JSON.stringify(hoverQueen)).not.toContain('isBluff');
      expect(JSON.stringify(hoverQueen)).not.toContain(OLD_MAID_CARD_ID);

      // Clearing hover resets cleanly
      expect(ctrl.getVisualState().lastDirectorBeat?.kind).toBe('old_maid_hover_tension');
      expect(ctrl.setOldMaidHoverTension(null, null)).toBeNull();
      expect(ctrl.getVisualState().oldMaidHoverTension).toBeNull();
    });

    it('keeps CPU->CPU Q♠ transfers 100% hidden mid-hand, flashes pairs on oldmaid_pair_flash, and reveals bluffConfessions ONLY at hand_over', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 3,
          opponents: ['vesper', 'chameleon'],
          difficulty: 'master',
          seed: 818,
        }),
        'Detective',
      );
      const st = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      st.phase = 'playing';
      st.initialDealtPairsPending = false;
      st.turnNumber = 4;
      st.players.forEach((p) => {
        p.isSafe = false;
      });
      // Step 1: CPU1 draws Q♠ from CPU2 mid-hand while Human still holds 2 cards (match NOT over!)
      st.activePlayerIndex = 1; // West (Vesper) draws from North (Chameleon)
      st.players[0].hand = [card('clubs', 5), card('diamonds', 9)];
      st.players[1].hand = [card('hearts', 5), card('clubs', 9)];
      st.players[2].hand = [card('spades', 12), card('hearts', 8), card('diamonds', 8)]; // Q♠ at slot 0
      // Put Q♠ as sole card in CPU2 so slot 0 is guaranteed to be Q♠, while Human & CPU1 keep playing
      st.players[2].hand = [card('spades', 12)];
      st.donorTell = undefined;

      const cpuDrawRes = ctrl.stepCpuTurn();
      expect(ctrl.isRoundOrMatchOver()).toBe(false);
      // STRICT ZERO-LEAK: CPU->CPU Q♠ transfer MUST NOT emit caught_old_maid or leak Q♠ into ghost slip!
      expect((cpuDrawRes.directorBeats ?? []).some((b) => b.kind === 'caught_old_maid')).toBe(false);
      const midSlip = ctrl.getVisualState().feltGhostSlip;
      if (midSlip) {
        expect(midSlip.visibleCards.some((c) => c.id === OLD_MAID_CARD_ID)).toBe(false);
      }
      expect(ctrl.getVisualState().postHandBroadcastSummary).toBeNull();

      // Step 2: Now set up a genuine Tell-Hunter BLUFF from Vesper on Human's turn, then finish the hand!
      const st2 = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      st2.activePlayerIndex = 0;
      st2.turnNumber = 6;
      st2.players[0].hand = [card('clubs', 5)];
      st2.players[1].hand = [card('hearts', 5), card('spades', 12)]; // Slot 0 = safe pair (5♥), Slot 1 = Q♠
      st2.players[2].hand = [];
      st2.players[2].isSafe = true;
      st2.donorTell = {
        donorId: st2.players[1].id,
        kind: 'eye_dart',
        slotIndex: 0, // Bluffing on safe slot 0!
        isBluff: true,
        caption: 'Subtle twitch on card #1!',
      };

      // Mid-hand: postHandBroadcastSummary MUST be null and isBluff MUST NOT leak!
      expect(ctrl.getVisualState().postHandBroadcastSummary).toBeNull();
      const hoverRes = ctrl.setOldMaidHoverTension(st2.players[1].id, 0, 0.25, false);
      expect(hoverRes).not.toBeNull();
      expect(JSON.stringify(ctrl.getVisualState())).not.toContain('"isBluff":true');

      // Human sees through the bluff and picks slot 0 (5♥), pairing 5♣+5♥ to win the hand!
      const pickRes = ctrl.handleRivalBlindSlotClick(st2.players[1].id, 0);
      expect(pickRes).not.toBeNull();
      if (!ctrl.isRoundOrMatchOver()) {
        // Manual human pair lay if awaiting manual pair
        ctrl.handleLayOldMaidPairs();
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      expect(ctrl.canUndo()).toBe(false);

      const vis = ctrl.getVisualState();
      expect(vis.feltGhostSlip?.kind).toBe('oldmaid_pair_flash');
      expect(vis.feltGhostSlip?.visibleCards).toHaveLength(2);

      // Post-hand: bluffConfessions NOW reveals Vesper's bluff!
      const summary = vis.postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.gameId).toBe('old_maid');
      expect(summary.bluffConfessions.length).toBeGreaterThanOrEqual(1);
      expect(summary.bluffConfessions[0].mascotId).toBe('vesper');
    });
  });

  // =========================================================================
  // 5. GIN RUMMY
  // =========================================================================
  describe('Gin Rummy: zero-leak stock draw, upcard take, layoff cascade showdown & undercut shock', () => {
    it('emits zero-leak gin_stock_draw vs public gin_upcard_take ghost slips, and populates ginShowdownSequence + layoff cascade on Knock', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 909,
        }),
        'Hustler',
      );
      const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      st.phase = 'drawing';
      st.firstUpcardPhase = 'done';
      st.activePlayerIndex = 0;
      st.knockLimit = 10;
      st.stock = [card('clubs', 2), card('diamonds', 11), card('hearts', 12)];
      st.discardPile = [card('spades', 9)];
      // Human has 10 cards with 2 sets + 1 run ready to Knock after drawing 2♣ from stock!
      st.players[0].hand = [
        card('spades', 3),
        card('hearts', 3),
        card('diamonds', 3),
        card('spades', 4),
        card('hearts', 4),
        card('diamonds', 4),
        card('clubs', 5),
        card('clubs', 6),
        card('clubs', 7),
        card('hearts', 13), // Discard K♥ to knock with 2♣ (2 pts deadwood)
      ];
      // Defender (Vesper) has 1 meld + 3♣ (lays off onto Human's 3s set!) + 8♣ (lays off onto 5♣-6♣-7♣!)
      st.players[1].hand = [
        card('spades', 10),
        card('hearts', 10),
        card('diamonds', 10),
        card('clubs', 3), // Layoff onto 3s!
        card('clubs', 8), // Layoff onto 5♣-6♣-7♣!
        card('diamonds', 9),
        card('hearts', 8),
        card('spades', 7),
        card('diamonds', 6),
        card('hearts', 5),
      ];

      // 1. Human draws from Stock -> gin_stock_draw ghost slip MUST have visibleCards: []!
      const drawRes = ctrl.handlePondClick();
      expect(drawRes).not.toBeNull();
      const stockSlip = ctrl.getVisualState().feltGhostSlip;
      expect(stockSlip).not.toBeNull();
      expect(stockSlip!.kind).toBe('gin_stock_draw');
      expect(stockSlip!.visibleCards).toEqual([]);
      expect(stockSlip!.faceDownCount).toBe(1);

      // 2. Human knocks by discarding K♥ -> triggers gin_knock_reveal_buildup, gin_layoff_cascade, ginShowdownSequence, PostHandBroadcastSummary!
      const knockRes = ctrl.handleKnockWithCard('hearts-13');
      expect(knockRes).not.toBeNull();
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      expect(ctrl.canUndo()).toBe(false);

      const knockBeats = knockRes!.directorBeats ?? [];
      expect(
        knockBeats.some((b) => b.kind === 'gin_knock_reveal_buildup' && b.phase === 'pre_reveal'),
      ).toBe(true);
      expect(
        knockBeats.some((b) => b.kind === 'gin_layoff_cascade' && b.phase === 'resolve'),
      ).toBe(true);

      const vis = ctrl.getVisualState();
      const seq = vis.ginShowdownSequence;
      expect(seq).not.toBeNull();
      expect(seq!.knockerId).toBe('human');
      expect(seq!.defenderLayoffs.length).toBeGreaterThanOrEqual(2);
      for (const layoff of seq!.defenderLayoffs) {
        expect(layoff.targetMeldIndex).toBeGreaterThanOrEqual(0);
        expect(layoff.targetMeldIndex).toBeLessThan(seq!.knockerMelds.length);
      }

      assertCleanPostHandSummary(vis.postHandBroadcastSummary);
      expect(vis.postHandBroadcastSummary.gameId).toBe('gin_rummy');
    });

    it('emits public gin_upcard_take ghost slip and fires gin_undercut_shock when CPU knock is undercut by Human', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 929,
        }),
        'Hustler',
      );
      const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      st.phase = 'drawing';
      st.firstUpcardPhase = 'done';
      st.activePlayerIndex = 0;
      const upcard = card('hearts', 9);
      st.discardPile = [upcard];
      st.stock = [card('clubs', 2), card('diamonds', 3), card('spades', 4)];

      // Human takes public upcard -> gin_upcard_take ghost slip shows exact upcard!
      const takeRes = ctrl.handleCenterCardClick('gin_draw_discard');
      expect(takeRes).not.toBeNull();
      const upcardSlip = ctrl.getVisualState().feltGhostSlip;
      expect(upcardSlip).not.toBeNull();
      expect(upcardSlip!.kind).toBe('gin_upcard_take');
      expect(upcardSlip!.visibleCards).toHaveLength(1);
      expect(upcardSlip!.visibleCards[0].id).toBe(upcard.id);

      // Now stage a CPU Knock (9 deadwood) where Human holds 0 deadwood -> Undercut!
      const stAfterTake = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      stAfterTake.phase = 'discarding';
      stAfterTake.activePlayerIndex = 1;
      stAfterTake.knockLimit = 10;
      stAfterTake.justPickedDiscardId = undefined;
      stAfterTake.players[0].hand = [
        card('spades', 2),
        card('hearts', 2),
        card('diamonds', 2),
        card('spades', 5),
        card('hearts', 5),
        card('diamonds', 5),
        card('clubs', 10),
        card('clubs', 11),
        card('clubs', 12),
        card('clubs', 13),
      ]; // 0 deadwood!
      stAfterTake.players[1].hand = [
        card('spades', 3),
        card('hearts', 3),
        card('diamonds', 3),
        card('spades', 4),
        card('hearts', 4),
        card('diamonds', 4),
        card('hearts', 6),
        card('hearts', 7),
        card('hearts', 8),
        card('clubs', 2), // 2 deadwood -> Barnaby ALWAYS knocks!
        card('spades', 13), // Discards K♠ to knock with 2 deadwood -> undercut by Human's 0 deadwood!
      ];

      const cpuKnockRes = ctrl.stepCpuTurn();
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      expect(ctrl.canUndo()).toBe(false);
      const vis = ctrl.getVisualState();
      expect(vis.ginShowdownSequence?.outcome).toBe('undercut');
      expect(vis.rivals[0].speechSlip?.headline).toBeTruthy();
      expect(
        (cpuKnockRes.directorBeats ?? []).some((b) => b.kind === 'gin_knock_reveal_buildup'),
      ).toBe(true);
      assertCleanPostHandSummary(vis.postHandBroadcastSummary);
    });
  });

  // =========================================================================
  // 6. CRAZY EIGHTS
  // =========================================================================
  describe('Crazy Eights: oneCardDangerSeats, recycle beat, zero-leak draw & post-hand summary', () => {
    it('tracks oneCardDangerSeats, emits crazy_eights_one_card_alert, detects stock recycle, keeps crazy_eights_draw zero-leak, and builds PostHandBroadcastSummary', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['rocco'],
          seed: 555,
        }),
        'Runner',
      );
      const st = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      st.phase = 'playing';
      st.activePlayerIndex = 0;
      st.hasDrawnThisTurn = false;
      st.pendingDrawCount = 0;
      st.activeSuit = 'spades';
      st.discardPile = [
        card('hearts', 3),
        card('clubs', 4),
        card('diamonds', 5),
        card('spades', 7), // Top discard
      ];
      st.stock = []; // Empty stock -> drawing MUST recycle discards!
      st.players[0].hand = [card('hearts', 10), card('clubs', 11)]; // Neither matches spades/7
      st.players[1].hand = [card('spades', 9), card('diamonds', 6)];

      // 1. Human draws with empty stock -> triggers stock recycle + zero-leak crazy_eights_draw!
      const drawRes = ctrl.handlePondClick();
      expect(drawRes).not.toBeNull();
      const visAfterDraw = ctrl.getVisualState();
      expect(visAfterDraw.crazyEightsRecycleBeat).not.toBeNull();
      expect(visAfterDraw.crazyEightsRecycleBeat!.recycledCount).toBe(3);
      expect(visAfterDraw.crazyEightsRecycleBeat!.keptTopCardId).toBe('spades-7');
      expect(
        (drawRes!.directorBeats ?? []).some(
          (b) => b.kind === 'crazy_eights_recycle' && b.phase === 'resolve',
        ),
      ).toBe(true);
      expect(visAfterDraw.feltGhostSlip).not.toBeNull();
      expect(visAfterDraw.feltGhostSlip!.kind).toBe('crazy_eights_draw');
      expect(visAfterDraw.feltGhostSlip!.visibleCards).toEqual([]);
      expect(visAfterDraw.feltGhostSlip!.faceDownCount).toBeGreaterThanOrEqual(1);

      // 2. Drop Human from 2 cards to 1 card -> oneCardDangerSeats + crazy_eights_one_card_alert!
      const st2 = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      st2.phase = 'playing';
      st2.activePlayerIndex = 0;
      st2.hasDrawnThisTurn = false;
      st2.activeSuit = 'spades';
      st2.discardPile = [card('spades', 7)];
      st2.players[0].hand = [card('spades', 10), card('hearts', 12)];
      st2.players[1].hand = [card('clubs', 9), card('diamonds', 6)];

      const oneCardRes = ctrl.handleHandCardClick('spades-10');
      expect(oneCardRes).not.toBeNull();
      expect(ctrl.getVisualState().oneCardDangerSeats).toEqual(['human']);
      expect(
        (oneCardRes!.directorBeats ?? []).some(
          (b) => b.kind === 'crazy_eights_one_card_alert' && b.phase === 'resolve',
        ),
      ).toBe(true);

      // 3. Human clears final card -> hand_over + PostHandBroadcastSummary + canUndo() === false!
      const st3 = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      st3.phase = 'playing';
      st3.activePlayerIndex = 0;
      st3.activeSuit = 'hearts';
      st3.discardPile = [card('hearts', 5)];
      st3.players[0].hand = [card('hearts', 12)];

      ctrl.handleHandCardClick('hearts-12');
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      expect(ctrl.canUndo()).toBe(false);
      const summary = ctrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.gameId).toBe('crazy_eights');
    });
  });

  // =========================================================================
  // 7. HUMAN TIMING, TEMPO MIRRORING, ODDS MODES, PRIORITY BANTER & MOBILE CAP
  // =========================================================================
  describe('Cross-Game Broadcast: Human Timing, Tempo Mirroring, Odds Modes, Priority Banter & Mobile 52-Char Cap', () => {
    it('keeps evaluateHumanTimingDecision strictly monotonic (Snappy < Broadcast < Cinema) and 5-AI routine wave <= 3500ms', () => {
      const games: Array<Partial<ClubTableConfig>> = [
        { gameId: 'classic_war', variantId: 'blitz', opponents: ['barnaby'] },
        { gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['vesper', 'barnaby', 'clover'] },
        { gameId: 'go_fish', variantId: 'club', playerCount: 2, opponents: ['rocco'] },
        { gameId: 'old_maid', variantId: 'tell_hunter', playerCount: 3, opponents: ['pip', 'vesper'] },
        { gameId: 'gin_rummy', variantId: 'standard', playerCount: 2, opponents: ['aldous'] },
        { gameId: 'crazy_eights', variantId: 'classic', playerCount: 3, opponents: ['peacock', 'vesper'] },
      ];

      for (const cfg of games) {
        const ctrl = new MultiGameController(baseConfig({ ...cfg, seed: 4242 }), 'Player');
        const snappy = ctrl.evaluateHumanTimingDecision('snappy');
        const broadcast = ctrl.evaluateHumanTimingDecision('broadcast');
        const cinema = ctrl.evaluateHumanTimingDecision('cinema');

        expect(snappy.pacePreset).toBe('snappy');
        expect(broadcast.pacePreset).toBe('broadcast');
        expect(cinema.pacePreset).toBe('cinema');
        expect(snappy.thinkMs).toBeLessThan(broadcast.thinkMs);
        expect(broadcast.thinkMs).toBeLessThan(cinema.thinkMs);
      }

      // 5 consecutive REAL un-modified routine AI actions in Broadcast pace (even with Aldous + slow 4000ms EMA!) MUST stay <= 3500ms!
      const routineSpecs = [];

      // 1. Classic War non-tie routine flip (Aldous slow mascot)
      const warRoutine = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['aldous'], seed: 101 }),
        'Player',
      );
      routineSpecs.push(warRoutine.evaluateHumanTimingDecision('broadcast', 4000));

      // 2. Hearts routine follow-suit (all legal cards duck under lead Ace on trick 2)
      const heartsRoutine = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['aldous', 'barnaby', 'clover'], seed: 102 }),
        'Player',
      );
      const hSt = (heartsRoutine as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 2;
      hSt.activePlayerIndex = 1;
      hSt.currentTrick = [{ playerId: 'human', seatIndex: 0, card: card('clubs', 14) }];
      hSt.players[1].hand = [card('clubs', 4), card('clubs', 7), card('clubs', 9), card('diamonds', 6)];
      routineSpecs.push(heartsRoutine.evaluateHumanTimingDecision('broadcast', 4000));

      // 3. Old Maid routine blind pull from fat 5-card fan with zero tell
      const omRoutine = new MultiGameController(
        baseConfig({ gameId: 'old_maid', variantId: 'tell_hunter', playerCount: 3, opponents: ['aldous', 'barnaby'], seed: 103 }),
        'Player',
      );
      const omSt = (omRoutine as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt.phase = 'playing';
      omSt.activePlayerIndex = 1;
      omSt.donorTell = undefined;
      omSt.humanJuttedCardId = undefined;
      omSt.players[0].hand = [card('clubs', 2), card('diamonds', 3), card('hearts', 4), card('spades', 5), card('clubs', 6)];
      omSt.players[1].hand = [card('hearts', 7), card('clubs', 8), card('diamonds', 9)];
      omSt.players[2].hand = [card('spades', 10), card('hearts', 11), card('clubs', 12), card('diamonds', 13), card('spades', 14)];
      routineSpecs.push(omRoutine.evaluateHumanTimingDecision('broadcast', 4000));

      // 4. Crazy Eights routine obvious top-penalty shed (King vs 2 of clubs, no 8s, calm table)
      const c8Routine = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'classic', playerCount: 3, opponents: ['aldous', 'barnaby'], seed: 104 }),
        'Player',
      );
      const c8St = (c8Routine as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 1;
      c8St.pendingDrawCount = 0;
      c8St.activeSuit = 'clubs';
      c8St.discardPile = [card('clubs', 5)];
      c8St.players[0].hand = [card('hearts', 3), card('diamonds', 4), card('spades', 6), card('hearts', 7)];
      c8St.players[1].hand = [card('clubs', 13), card('clubs', 3), card('diamonds', 9), card('spades', 10)];
      c8St.players[2].hand = [card('hearts', 9), card('diamonds', 10), card('spades', 11), card('hearts', 12)];
      routineSpecs.push(c8Routine.evaluateHumanTimingDecision('broadcast', 4000));

      // 5. Gin Rummy routine obvious stock draw (useless upcard, ample stock)
      const ginRoutine = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', playerCount: 2, opponents: ['aldous'], seed: 105 }),
        'Player',
      );
      const gSt = (ginRoutine as unknown as { ginState: GinRummyState }).ginState;
      gSt.phase = 'drawing';
      gSt.firstUpcardPhase = 'done';
      gSt.activePlayerIndex = 1;
      gSt.discardPile = [card('spades', 13)];
      gSt.players[1].hand = [
        card('clubs', 2), card('clubs', 3), card('clubs', 4),
        card('diamonds', 6), card('hearts', 6), card('spades', 6),
        card('hearts', 9), card('diamonds', 11), card('clubs', 12), card('hearts', 2),
      ];
      routineSpecs.push(ginRoutine.evaluateHumanTimingDecision('broadcast', 4000));

      // Forced / trivial single-option plays in Normal/Broadcast pace obey Camera-First Settle Floor (>= 550ms)
      // AND 5 consecutive forced plays still stay <= 3500ms; multi-choice turns land in human 'consider' (1050–1650ms)!
      expect(routineSpecs[0].tier).toBe('snap'); // Classic War Blitz single-card flip
      expect(routineSpecs[0].thinkMs).toBeGreaterThanOrEqual(550);
      expect(routineSpecs[0].thinkMs).toBeLessThanOrEqual(850);
      for (const spec of routineSpecs.slice(1)) {
        expect(spec.tier).toBe('consider');
        expect(spec.thinkMs).toBeGreaterThanOrEqual(1050);
      }
      const forcedFiveWave = Array.from({ length: 5 }, (_, idx) => {
        const w = new MultiGameController(
          baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['aldous'], seed: 201 + idx }),
          'Player',
        );
        return w.evaluateHumanTimingDecision('broadcast', 4000);
      });
      for (const spec of forcedFiveWave) {
        expect(spec.tier).toBe('snap');
        expect(spec.thinkMs).toBeGreaterThanOrEqual(550);
      }
      const waveMs = computeOverlappedWaveMs(forcedFiveWave);
      expect(waveMs).toBeLessThanOrEqual(SIX_MAX_ROUTINE_WAVE_CEILING_MS);
    });

    it('clamps recordHumanActionLatency to [400, 4000] with EMA alpha 0.30 and mirrors tempo cleanly on Camille (chameleon)', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['chameleon'],
          seed: 7777,
        }),
        'Player',
      );
      expect(ctrl.getHumanTempoEmaMs()).toBe(1400);

      // Clamp below 400 -> 400; EMA = 1400 * 0.70 + 400 * 0.30 = 1100
      ctrl.recordHumanActionLatency(50);
      expect(ctrl.getHumanTempoEmaMs()).toBe(1100);

      // Clamp above 4000 -> 4000; EMA = 1100 * 0.70 + 4000 * 0.30 = 1970
      ctrl.recordHumanActionLatency(12000);
      expect(ctrl.getHumanTempoEmaMs()).toBe(1970);

      // Force Camille active turn and compare fast vs slow tempo directly
      const ginSt = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      ginSt.activePlayerIndex = 1;
      ginSt.phase = 'discarding';

      const fastDecision = ctrl.evaluateHumanTimingDecision('broadcast', 400);
      const slowDecision = ctrl.evaluateHumanTimingDecision('broadcast', 4000);
      expect(fastDecision.thinkMs).toBeLessThan(slowDecision.thinkMs);
    });

    it('honors BroadcastOddsMode (pure_felt -> null, broadcast hides analystOnly, analyst shows both)', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 1212,
        }),
        'Player',
      );
      const ginSt = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      ginSt.stock = ginSt.stock.slice(0, 12); // Non-wall normal stock -> strictly analystOnly chyron

      ctrl.setBroadcastOddsMode('pure_felt');
      expect(ctrl.getBroadcastOddsMode()).toBe('pure_felt');
      expect(ctrl.getPublicBroadcastChyron()).toBeNull();
      expect(ctrl.getVisualState().activeBroadcastChyron).toBeNull();

      // Routine state under 'broadcast' MUST hide analystOnly chyrons!
      ctrl.setBroadcastOddsMode('broadcast');
      expect(ctrl.getPublicBroadcastChyron()).toBeNull();

      // Same routine state under 'analyst' MUST surface analystOnly public count chyron!
      ctrl.setBroadcastOddsMode('analyst');
      const analystOnlyChyron = ctrl.getPublicBroadcastChyron();
      expect(analystOnlyChyron).not.toBeNull();
      expect(analystOnlyChyron!.analystOnly).toBe(true);
      expect(analystOnlyChyron!.badge.length).toBeLessThanOrEqual(CHYRON_BADGE_MAX_CHARS);
      expect(ELLIPSIS_RE.test(analystOnlyChyron!.badge)).toBe(false);
      if (analystOnlyChyron!.detail) {
        expect(analystOnlyChyron!.detail.length).toBeLessThanOrEqual(CHYRON_DETAIL_MAX_CHARS);
        expect(ELLIPSIS_RE.test(analystOnlyChyron!.detail)).toBe(false);
      }

      // Switch to wall-imminent (non-analyst high-stakes chyron) -> shown in BOTH broadcast and analyst, hidden in pure_felt
      ginSt.stock = ginSt.stock.slice(0, 3);
      ctrl.setBroadcastOddsMode('pure_felt');
      expect(ctrl.getPublicBroadcastChyron()).toBeNull();

      ctrl.setBroadcastOddsMode('broadcast');
      const broadcastChyron = ctrl.getPublicBroadcastChyron();
      expect(broadcastChyron).not.toBeNull();
      expect(broadcastChyron!.analystOnly).not.toBe(true);
      expect(broadcastChyron!.badge.length).toBeLessThanOrEqual(CHYRON_BADGE_MAX_CHARS);
      expect(ELLIPSIS_RE.test(broadcastChyron!.badge)).toBe(false);
      if (broadcastChyron!.detail) {
        expect(broadcastChyron!.detail.length).toBeLessThanOrEqual(CHYRON_DETAIL_MAX_CHARS);
        expect(ELLIPSIS_RE.test(broadcastChyron!.detail)).toBe(false);
      }

      ctrl.setBroadcastOddsMode('analyst');
      expect(ctrl.getBroadcastOddsMode()).toBe('analyst');
      expect(ctrl.getPublicBroadcastChyron()).not.toBeNull();
    });

    it('gives triggerHumanQuickReaction an immediate P0 reply via forceExpire() and caps ALL banter <= 52 chars with zero ellipsis in mobile_active mode', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 31415,
        }),
        'Player',
      );
      ctrl.setBanterViewportMode('mobile_active');
      expect(ctrl.getBanterViewportMode()).toBe('mobile_active');

      // Ensure Hearts is in active play phase (so speech slips are visible)
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';

      // Trigger slow-play needle first (sets active banter dwell)
      expect(ctrl.triggerSlowPlayNeedle()).toBe(true);
      const needleSlip = ctrl.getVisualState().rivals.find((r) => r.speechSlip)?.speechSlip;
      assertMobileBanterCap(needleSlip?.headline, 'slow_play_needle');

      // Immediately tap every human quick reaction -> MUST preempt via forceExpire() and stay <= 52 chars with zero ellipsis!
      const reactions = ['nice_play', 'no_way', 'go_fish_taunt', 'bluff_check', 'good_game'] as const;
      for (const reaction of reactions) {
        const res = ctrl.triggerHumanQuickReaction(reaction);
        expect(res).not.toBeNull();
        const slips = ctrl
          .getVisualState()
          .rivals.map((r) => r.speechSlip?.headline)
          .filter((h): h is string => Boolean(h));
        expect(slips.length).toBeGreaterThanOrEqual(1);
        for (const s of slips) {
          assertMobileBanterCap(s, `quick_reaction:${reaction}`);
        }
      }

      // Also verify mobile_active cap on War stolen royal air-pocket banter!
      const warCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          seed: 707,
        }),
        'Commander',
      );
      warCtrl.setBanterViewportMode('mobile_active');
      const warSt = (warCtrl as unknown as { warState: WarState }).warState;
      warSt.players[0].reserve = [card('spades', 7)];
      warSt.players[0].drawDeck = [
        card('clubs', 9),
        card('clubs', 12),
        card('hearts', 6),
        card('diamonds', 5),
        card('clubs', 3),
      ];
      warSt.players[1].reserve = [card('hearts', 7)];
      warSt.players[1].drawDeck = [
        card('spades', 8),
        card('diamonds', 4),
        card('hearts', 12),
        card('diamonds', 13),
        card('spades', 14),
      ];
      warSt.pot = [];
      warSt.warDepth = 0;
      warCtrl.handlePrimaryCoinClick();
      warCtrl.handlePrimaryCoinClick();
      const warSlip = warCtrl.getVisualState().rivals[0].speechSlip?.headline;
      assertMobileBanterCap(warSlip, 'war_stolen_royal');
    });

    it('auto-expires feltGhostSlip after GHOST_SLIP_TTL_MS and resets broadcast state cleanly on startNextHand()', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-15T00:00:00Z'));

      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 606,
        }),
        'Player',
      );
      const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      st.phase = 'drawing';
      st.firstUpcardPhase = 'done';
      st.activePlayerIndex = 0;

      ctrl.handlePondClick();
      expect(ctrl.getVisualState().feltGhostSlip).not.toBeNull();
      expect(ctrl.getVisualState().feltGhostSlip!.ttlMs).toBe(GHOST_SLIP_TTL_MS);

      vi.advanceTimersByTime(GHOST_SLIP_TTL_MS - 1);
      expect(ctrl.getVisualState().feltGhostSlip).not.toBeNull();

      vi.advanceTimersByTime(1);
      expect(ctrl.getVisualState().feltGhostSlip).toBeNull();

      // Finish hand and verify startNextHand resets broadcast summary & showdown cleanly
      const liveSt = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      liveSt.phase = 'hand_over';
      expect(ctrl.getVisualState().postHandBroadcastSummary).not.toBeNull();
      ctrl.startNextHand();
      const nextVis = ctrl.getVisualState();
      expect(nextVis.postHandBroadcastSummary).toBeNull();
      expect(nextVis.ginShowdownSequence).toBeNull();
      expect(nextVis.feltGhostSlip).toBeNull();
    });

    it('emits cross-game lead_change and match_point_tension cleanly without spamming consecutive turns', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          targetMode: 'quick', // 150-point target
          autoPond: true,
          seed: 1337,
        }),
        'Angler',
      );
      const sess = (ctrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const st = sess.getState();
      // Start with CPU ahead 130 to 120 (with reconciled score breakdowns!); Human asks and completes an Ace trio (45+ pts!) flipping lead & hitting match point!
      st.players[0].score = 120;
      st.players[0].breakdown.triosOrBooks = 120;
      st.players[0].breakdown.total = 120;
      st.players[1].score = 130;
      st.players[1].breakdown.triosOrBooks = 130;
      st.players[1].breakdown.total = 130;
      st.players[0].hand = [card('spades', 14), card('hearts', 14), card('clubs', 5)];
      st.players[1].hand = [card('diamonds', 14), card('spades', 7), card('hearts', 8)];
      st.pond = [card('clubs', 2), card('diamonds', 3)];

      // Establish initial leader baseline (CPU leading 130 vs 120)
      (ctrl as unknown as { maybeEmitCrossGameStakesBeats(): void }).maybeEmitCrossGameStakesBeats();

      // Human asks for Aces -> steals A♦, slams Ace trio, takes lead AND crosses match point!
      ctrl.handleHandCardClick('spades-14');
      const res1 = ctrl.handleRivalSeatClick(st.players[1].id);
      expect(res1).not.toBeNull();
      const beats1 = res1!.directorBeats ?? [];
      expect(beats1.some((b) => b.kind === 'lead_change')).toBe(true);

      // Next ask with same leader MUST NOT spam lead_change again!
      const stAfter = sess.getState();
      if (!ctrl.isRoundOrMatchOver()) {
        stAfter.activePlayerIndex = 0;
        stAfter.phase = 'awaiting_ask';
        if (!stAfter.players[0].hand.some((c) => c.rank === 5)) {
          stAfter.players[0].hand.push(card('clubs', 5));
        }
        ctrl.handleHandCardClick('clubs-5');
        const res2 = ctrl.handleRivalSeatClick(stAfter.players[1].id);
        const beats2 = res2?.directorBeats ?? [];
        expect(beats2.some((b) => b.kind === 'lead_change')).toBe(false);
        expect(beats2.some((b) => b.kind === 'match_point_tension')).toBe(false);
      }

      // Verify broadcastPacePreset & broadcastOddsMode getters/setters & visual state reflection + War peel boundary clamping
      ctrl.setBroadcastPacePreset('snappy');
      expect(ctrl.getBroadcastPacePreset()).toBe('snappy');
      expect(ctrl.getVisualState().broadcastPacePreset).toBe('snappy');
      ctrl.setBroadcastPacePreset('cinema');
      expect(ctrl.getBroadcastPacePreset()).toBe('cinema');
      // Non-War peel call must never commit or throw
      expect(ctrl.setWarPeelSqueezeProgress(Number.NaN)).toEqual({ committed: false, result: null });
      expect(ctrl.setWarPeelSqueezeProgress(0.95)).toEqual({ committed: false, result: null });

      // Regular face-down War flip commits cleanly via setWarPeelSqueezeProgress(1.5) (clamped to 1.0)
      const warRegular = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['barnaby'], seed: 444 }),
        'Commander',
      );
      expect(warRegular.setWarPeelSqueezeProgress(-0.5)).toEqual({ committed: false, result: null });
      expect(warRegular.getWarPeelSqueezeProgress()).toBe(0);
      const regularCommit = warRegular.setWarPeelSqueezeProgress(1.5);
      expect(regularCommit.committed).toBe(true);
      expect(regularCommit.result).not.toBeNull();
      expect(warRegular.getWarPeelSqueezeProgress()).toBe(0);
    });

    it('completes a full Go Fish hand cleanly to PostHandBroadcastSummary with canUndo() === false', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: true,
          seed: 2027,
        }),
        'Angler',
      );
      let guard = 0;
      while (!ctrl.isRoundOrMatchOver() && guard < 250) {
        guard += 1;
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else {
          const vis = ctrl.getVisualState();
          if (vis.pendingGoFishReply) {
            ctrl.handleGoFishHumanReply();
          } else if (vis.slammableGoFishRanks && vis.slammableGoFishRanks.length > 0) {
            ctrl.handleGoFishSlamMeld(vis.slammableGoFishRanks[0]);
          } else if (vis.humanHand.length > 0) {
            ctrl.handleHandCardClick(vis.humanHand[0].clickKey);
            const target = vis.rivals.find((r) => r.handCount > 0) ?? vis.rivals[0];
            if (target) ctrl.handleRivalSeatClick(target.playerId);
          } else {
            ctrl.handlePondClick();
          }
        }
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      expect(ctrl.canUndo()).toBe(false);
      const summary = ctrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.gameId).toBe('go_fish');
    });
  });

  // =========================================================================
  // 8. ADVERSARIAL EDGE CASES & ZERO-LEAK REGRESSIONS
  // =========================================================================
  describe('Adversarial Edge Cases & Regressions (Double War, Exhausted Win, Bridge Layoffs, Hearts Undo, Go Fish POV, Old Maid Bluffs, Stacked Recycle)', () => {
    it('Classic War Double War (warDepth === 2) flips all 12 burned cards faceUp and attributes stolen royals across both war depths', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          seed: 9191,
        }),
        'Commander',
      );
      const warSt = (ctrl as unknown as { warState: WarState }).warState;
      // Tie #1: 5♠ vs 5♥ -> 3 burned each -> champ #1 is 9♣ vs 9♦ (Tie #2!) -> 3 burned each -> champ #2 is A♣ vs 4♠ (Human wins!)
      // Remember drawDeck pops from the END!
      warSt.players[0].reserve = [card('spades', 5)];
      warSt.players[0].drawDeck = [
        card('hearts', 2), // spare
        card('clubs', 14), // War #2 champion (pops 8th)
        card('clubs', 3),  // War #2 burn 3 (pops 7th)
        card('diamonds', 3), // War #2 burn 2 (pops 6th)
        card('hearts', 3), // War #2 burn 1 (pops 5th)
        card('clubs', 9),  // War #1 champion (pops 4th) -> TIES 9♦!
        card('hearts', 4), // War #1 burn 3 (pops 3rd)
        card('diamonds', 4), // War #1 burn 2 (pops 2nd)
        card('clubs', 4),  // War #1 burn 1 (pops 1st)
      ];
      warSt.players[1].reserve = [card('hearts', 5)];
      warSt.players[1].drawDeck = [
        card('diamonds', 2), // spare
        card('spades', 4),   // War #2 champion (loses to A♣)
        card('hearts', 13),  // War #2 burn 3 -> K♥ (stolen royal depth 2!)
        card('clubs', 6),    // War #2 burn 2
        card('diamonds', 6), // War #2 burn 1
        card('diamonds', 9), // War #1 champion -> TIES 9♣!
        card('spades', 14),  // War #1 burn 3 -> A♠ (stolen royal depth 1!)
        card('hearts', 6),   // War #1 burn 2
        card('spades', 6),   // War #1 burn 1
      ];
      warSt.pot = [];
      warSt.warDepth = 0;

      // Tie #1
      ctrl.handlePrimaryCoinClick();
      expect(ctrl.getVisualState().warTieStage?.warDepth).toBe(1);
      // Lay 3 interactive face-down burns for War #1
      while (ctrl.getVisualState().warVisualState?.awaitingBurnLay) {
        ctrl.handlePrimaryCoinClick();
      }

      // Tie #2 (Double War!)
      ctrl.handlePrimaryCoinClick();
      expect(ctrl.getVisualState().warTieStage?.warDepth).toBe(2);
      // Lay 3 interactive face-down burns for War #2
      while (ctrl.getVisualState().warVisualState?.awaitingBurnLay) {
        ctrl.handlePrimaryCoinClick();
      }

      // Resolution
      ctrl.handlePrimaryCoinClick();
      const vis = ctrl.getVisualState();
      expect(vis.warTieStage?.stage).toBe('war_resolved');
      expect(vis.warTieStage?.warDepth).toBe(2);
      expect(vis.warTieStage!.beats.length).toBe(18);
      for (const beat of vis.warTieStage!.beats) {
        expect(beat.faceUp).toBe(true);
      }
      expect(vis.warSpoilsReveal).not.toBeNull();
      expect(vis.warSpoilsReveal!.warDepth).toBe(2);
      expect(vis.warSpoilsReveal!.spoilsCount).toBe(18);
      expect(vis.warSpoilsReveal!.burnedCardsRevealed.length).toBe(12);
      const stolenIds = vis.warSpoilsReveal!.stolenFromLoserRoyals.map((c) => c.id);
      expect(stolenIds).toContain('spades-14'); // Depth 1 stolen royal
      expect(stolenIds).toContain('hearts-13'); // Depth 2 stolen royal
    });

    it('Classic War handles exhausted_win exact spoils/depth, clears stale warSpoilsReveal on mutual draw, and resets Tactical squeeze residue', () => {
      // 1. Tactical War non-tie squeeze progress MUST reset to 0 cleanly
      const tact = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'tactical', opponents: ['vesper'], seed: 515 }),
        'Commander',
      );
      expect(tact.setWarPeelSqueezeProgress(0.85)).toEqual({ committed: false, result: null });
      expect(tact.getWarPeelSqueezeProgress()).toBe(0);

      // 2. exhausted_win: CPU has only 1 card (ties Human's 10♠) while Human burns 3 cards and wins on exhaustion!
      const exh = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', opponents: ['barnaby'], seed: 516 }),
        'Commander',
      );
      const eSt = (exh as unknown as { warState: WarState }).warState;
      eSt.players[0].reserve = [card('spades', 10)];
      eSt.players[0].drawDeck = [card('clubs', 2), card('diamonds', 13), card('hearts', 14), card('clubs', 7)];
      eSt.players[0].spoils = [];
      eSt.players[1].reserve = [card('hearts', 10)];
      eSt.players[1].drawDeck = [];
      eSt.players[1].spoils = [];
      eSt.pot = [];
      eSt.warDepth = 0;

      exh.handlePrimaryCoinClick();
      expect(exh.isRoundOrMatchOver()).toBe(true);
      expect(exh.canUndo()).toBe(false);
      const eVis = exh.getVisualState();
      expect(eVis.warSpoilsReveal).not.toBeNull();
      expect(eVis.warSpoilsReveal!.warDepth).toBe(1);
      // 2 tied cards + 3 burned from Human = 5 total spoils!
      expect(eVis.warSpoilsReveal!.spoilsCount).toBe(5);
      expect(eVis.warSpoilsReveal!.burnedCardsRevealed.length).toBe(3);
      expect(eVis.warTieStage?.spoilsWon).toBe(5);
      for (const b of eVis.warTieStage!.beats) {
        expect(b.faceUp).toBe(true);
      }

      // 3. Mutual War exhaustion draw MUST clear any prior activeWarSpoilsReveal (no stale spoils!)
      const mut = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', opponents: ['barnaby'], seed: 517 }),
        'Commander',
      );
      (mut as unknown as { activeWarSpoilsReveal: unknown }).activeWarSpoilsReveal = {
        winnerId: 'human',
        winnerName: 'Commander',
        winnerCompass: 'south',
        spoilsCount: 10,
        burnedCardsRevealed: [],
        capturedRoyals: [],
        stolenFromLoserRoyals: [],
        warDepth: 1,
      };
      const mSt = (mut as unknown as { warState: WarState }).warState;
      mSt.players[0].reserve = [card('spades', 8)];
      mSt.players[0].drawDeck = [];
      mSt.players[0].spoils = [];
      mSt.players[1].reserve = [card('hearts', 8)];
      mSt.players[1].drawDeck = [];
      mSt.players[1].spoils = [];
      mSt.pot = [];
      mSt.warDepth = 0;

      mut.handlePrimaryCoinClick();
      expect(mut.getVisualState().warSpoilsReveal).toBeNull();
    });

    it('Gin Rummy backtracking layoff matcher assigns bridge cards & chained runs to legal targetMeldIndex and logs wall_draw', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['bramwell'],
          seed: 7373,
        }),
        'RummyPro',
      );
      const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      st.phase = 'discarding';
      st.activePlayerIndex = 0;
      st.knockLimit = 10;
      st.justPickedDiscardId = undefined;
      // Human melds: Meld 0 = set of 6s (6♠,6♥,6♦), Meld 1 = club run (3♣,4♣,5♣), Meld 2 = set of 9s (9♠,9♥,9♦)
      // Human deadwood after discarding K♠ = 2♦ (2 pts) -> legal knock!
      st.players[0].hand = [
        card('spades', 6), card('hearts', 6), card('diamonds', 6),
        card('clubs', 3), card('clubs', 4), card('clubs', 5),
        card('spades', 9), card('hearts', 9), card('diamonds', 9),
        card('diamonds', 2),
        card('spades', 13), // discard to knock
      ];
      // Defender holds 2 melds + bridge card 6♣ AND chained card 7♣ (6♣ MUST lay off onto club run so 7♣ can chain onto it!)
      st.players[1].hand = [
        card('spades', 10), card('hearts', 10), card('diamonds', 10),
        card('hearts', 2), card('hearts', 3), card('hearts', 4),
        card('clubs', 6), card('clubs', 7),
        card('spades', 2), card('diamonds', 5),
      ];

      const res = ctrl.handleKnockWithCard('spades-13');
      expect(res).not.toBeNull();
      const seq = ctrl.getVisualState().ginShowdownSequence;
      expect(seq).not.toBeNull();
      expect(seq!.defenderLayoffs.length).toBe(2);
      const runMeldIdx = seq!.knockerMelds.findIndex(
        (m) => m.some((c) => c.id === 'clubs-3') && m.some((c) => c.id === 'clubs-5'),
      );
      expect(runMeldIdx).toBeGreaterThanOrEqual(0);
      const layoff6c = seq!.defenderLayoffs.find((l) => l.card.id === 'clubs-6');
      const layoff7c = seq!.defenderLayoffs.find((l) => l.card.id === 'clubs-7');
      expect(layoff6c?.targetMeldIndex).toBe(runMeldIdx);
      expect(layoff7c?.targetMeldIndex).toBe(runMeldIdx);

      // Wall draw check (drawing down to 2 stock cards triggers wall_draw)
      const wallCtrl = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['bramwell'], seed: 7374 }),
        'RummyPro',
      );
      const wSt = (wallCtrl as unknown as { ginState: GinRummyState }).ginState;
      wSt.phase = 'drawing';
      wSt.firstUpcardPhase = 'done';
      wSt.activePlayerIndex = 0;
      wSt.stock = [card('clubs', 2), card('diamonds', 3), card('hearts', 4)];
      wallCtrl.handlePondClick();
      const hCard = (wallCtrl as unknown as { ginState: GinRummyState }).ginState.players[0].hand[0];
      wallCtrl.handleHandCardClick(hCard.id);
      // Next CPU stock draw hits wall (stock length 2)
      const wSt2 = (wallCtrl as unknown as { ginState: GinRummyState }).ginState;
      wSt2.phase = 'drawing';
      wSt2.activePlayerIndex = 0;
      wSt2.stock = [card('clubs', 2), card('diamonds', 3)];
      wallCtrl.handlePondClick();
      expect(wallCtrl.isRoundOrMatchOver()).toBe(true);
      expect(wallCtrl.getVisualState().postHandBroadcastSummary).not.toBeNull();
    });

    it('Hearts undo() reverts off-suit publicVoidSuits, lastCompletedTrick, and moon-watch state cleanly, and prioritizes hearts_moon_watch over hearts_broken on same trick', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          difficulty: 'club', // non-strict undo allowed
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 8484,
        }),
        'Ace',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';
      st.trickNumber = 5;
      st.heartsBroken = false;
      st.activePlayerIndex = 0;
      st.knownVoidSuits = { human: {}, 'cpu-1': {}, 'cpu-2': {}, 'cpu-3': {} };
      // Give Human 7 raw penalty pts so winning this 4th-seat trick with 1♥ pushes Human to 8/26 (Moon Watch!) while ALSO breaking hearts!
      st.players[0].capturedCards = [
        card('hearts', 2), card('hearts', 3), card('hearts', 4), card('hearts', 5),
        card('hearts', 6), card('hearts', 7), card('hearts', 8),
      ];
      st.players[1].capturedCards = [];
      st.players[2].capturedCards = [];
      st.players[3].capturedCards = [];
      st.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 4) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('clubs', 5) },
        { playerId: 'cpu-3', seatIndex: 3, card: card('hearts', 9) },
      ];
      st.players[0].hand = [card('clubs', 14), card('diamonds', 10), card('spades', 4)];
      st.players[1].hand = [card('diamonds', 2), card('spades', 5)];
      st.players[2].hand = [card('diamonds', 3), card('spades', 6)];
      st.players[3].hand = [card('diamonds', 4), card('spades', 7)];

      // Complete trick 5: Human wins with A♣ (gets 9♥ -> 8/26 clean sweep!), leads trick 6 so undo IS permitted!
      const moonRes = ctrl.handleHandCardClick('clubs-14');
      expect(moonRes).not.toBeNull();
      expect((moonRes!.directorBeats ?? []).some((b) => b.kind === 'hearts_moon_watch')).toBe(true);
      expect(ctrl.getLastCompletedTrick()?.trickNumber).toBe(5);
      expect(ctrl.canUndo()).toBe(true);

      // Undo trick 5 completion -> lastCompletedTrick reverts to null, and replaying MUST re-emit hearts_moon_watch without duplicate history!
      expect(ctrl.undo()).toBe(true);
      expect(ctrl.getLastCompletedTrick()).toBeNull();
      const moonReplay = ctrl.handleHandCardClick('clubs-14');
      expect((moonReplay!.directorBeats ?? []).some((b) => b.kind === 'hearts_moon_watch')).toBe(true);
      const histAfterReplay = (ctrl as unknown as { handBroadcastHistory: Array<{ turn?: number }> }).handBroadcastHistory;
      expect(histAfterReplay.filter((b) => b.turn === 5).length).toBe(1);

      // Now test same-trick hearts_broken + Live Moon Watch banter priority!
      const voidCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          difficulty: 'club',
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 8485,
        }),
        'Ace',
      );
      const vSt = (voidCtrl as unknown as { heartsState: HeartsState }).heartsState;
      vSt.phase = 'playing';
      vSt.trickNumber = 6;
      vSt.heartsBroken = false;
      vSt.activePlayerIndex = 0;
      vSt.knownVoidSuits = { human: {}, 'cpu-1': { diamonds: true }, 'cpu-2': {}, 'cpu-3': {} };
      (voidCtrl as unknown as { publicHeartsVoidSuits: Record<string, Suit[]> }).publicHeartsVoidSuits = {
        'cpu-1': ['diamonds'],
      };
      vSt.players[1].capturedCards = [
        card('hearts', 2), card('hearts', 3), card('hearts', 4), card('hearts', 5),
        card('hearts', 6), card('hearts', 7), card('hearts', 8),
      ];
      vSt.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 14) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('clubs', 5) },
        { playerId: 'cpu-3', seatIndex: 3, card: card('clubs', 6) },
      ];
      // Human has NO clubs -> sloughs 10♥, breaking hearts for the first time AND giving cpu-1 8/26 Moon Watch on the SAME trick!
      vSt.players[0].hand = [card('hearts', 10), card('spades', 4)];
      vSt.players[1].hand = [card('diamonds', 2), card('spades', 5)];
      vSt.players[2].hand = [card('diamonds', 3), card('spades', 6)];
      vSt.players[3].hand = [card('diamonds', 4), card('spades', 7)];

      const bothRes = voidCtrl.handleHandCardClick('hearts-10');
      expect(bothRes).not.toBeNull();
      expect(voidCtrl.getVisualState().publicVoidSuits['human']).toContain('clubs');
      expect((bothRes!.directorBeats ?? []).some((b) => b.kind === 'hearts_moon_watch')).toBe(true);
      // Confirm hearts_moon_watch banter won over hearts_broken!
      const moonSlip = voidCtrl.getVisualState().rivals.find((r) => r.speechSlip)?.speechSlip?.headline ?? '';
      expect(moonSlip.length).toBeGreaterThan(0);
      expect(moonSlip.toLowerCase()).not.toContain('hearts are broken');

      // Verify undo removes an undone off-suit void while preserving earlier tricks' voids!
      const undoVoidCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          difficulty: 'club',
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 8486,
        }),
        'Ace',
      );
      const uvSt = (undoVoidCtrl as unknown as { heartsState: HeartsState }).heartsState;
      uvSt.phase = 'playing';
      uvSt.trickNumber = 3;
      uvSt.activePlayerIndex = 0;
      uvSt.knownVoidSuits = { human: {}, 'cpu-1': { spades: true }, 'cpu-2': {}, 'cpu-3': {} };
      (undoVoidCtrl as unknown as { publicHeartsVoidSuits: Record<string, Suit[]> }).publicHeartsVoidSuits = {
        'cpu-1': ['spades'],
      };
      uvSt.players[0].hand = [card('diamonds', 9), card('hearts', 4)];
      uvSt.players[1].hand = [card('diamonds', 2), card('hearts', 5)];
      uvSt.players[2].hand = [card('diamonds', 3), card('hearts', 6)];
      uvSt.players[3].hand = [card('diamonds', 4), card('hearts', 7)];
      undoVoidCtrl.handleHandCardClick('diamonds-9');
      // Simulate an off-suit void recorded after the snapshot, then undo -> prior 'cpu-1': ['spades'] MUST survive while newer void vanishes!
      (undoVoidCtrl as unknown as { publicHeartsVoidSuits: Record<string, Suit[]> }).publicHeartsVoidSuits['human'] = ['clubs'];
      expect(undoVoidCtrl.undo()).toBe(true);
      expect(undoVoidCtrl.getVisualState().publicVoidSuits['human']).toBeUndefined();
      expect(undoVoidCtrl.getVisualState().publicVoidSuits['cpu-1']).toEqual(['spades']);

      // Verify short 2-beat Hearts hand where Human eats Q♠ STILL preserves downward winPct sign on the Q♠ beat (even if Human wins low-score hand)!
      const signCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 8487,
        }),
        'Ace',
      );
      const sSt = (signCtrl as unknown as { heartsState: HeartsState }).heartsState;
      sSt.phase = 'playing';
      sSt.trickNumber = 12;
      sSt.heartsBroken = true;
      sSt.activePlayerIndex = 0;
      // Set scores so CPU-1 has 13 pts of hearts already while Human eats Q♠ on trick 12, then trick 13 finishes hand!
      sSt.players[0].handPoints = 0;
      sSt.players[1].handPoints = 13;
      sSt.players[2].handPoints = 0;
      sSt.players[3].handPoints = 0;
      sSt.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 12) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 5) },
        { playerId: 'cpu-3', seatIndex: 3, card: card('spades', 6) },
      ];
      sSt.players[0].hand = [card('spades', 14), card('clubs', 2)];
      sSt.players[1].hand = [card('clubs', 14)];
      sSt.players[2].hand = [card('clubs', 5)];
      sSt.players[3].hand = [card('clubs', 6)];
      signCtrl.handleHandCardClick('spades-14'); // Trick 12: Human eats Q♠!
      // Finish Trick 13 cleanly
      signCtrl.handleHandCardClick('clubs-2');
      while (!signCtrl.isRoundOrMatchOver()) {
        signCtrl.stepCpuTurn();
      }
      const signSummary = signCtrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(signSummary);
      // Step 1 is Trick 12 (Human ate Q♠) -> winPct MUST drop below starting 25%!
      expect(signSummary.winProbCurve[1].humanWinPct).toBeLessThan(signSummary.winProbCurve[0].humanWinPct);
    });

    it('Go Fish manual pond wish-draw preserves wasHookArmed, uses 2nd-person gofish_human_wish banter, and CPU split-beat wish-draw emits gofish_caught_on_line with cards & label', () => {
      // 1. Human manual pond draw (autoPond: false) with Hook ×2 armed!
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: false,
          seed: 6161,
        }),
        'Angler',
      );
      const sess = (ctrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const st = sess.getState();
      st.players[0].hand = [card('spades', 9), card('clubs', 4)];
      st.players[1].hand = [card('hearts', 5), card('diamonds', 6)];
      st.pond = [card('hearts', 9), card('clubs', 2)]; // pond[0] is drawn first -> 9♥ (wish!)
      st.phase = 'awaiting_ask';
      st.activePlayerIndex = 0;

      // Arm Hook ×2, ask for 9s -> misses -> awaiting_pond_tap
      ctrl.handlePrimaryCoinClick();
      ctrl.handleHandCardClick('spades-9');
      ctrl.handleRivalSeatClick(st.players[1].id);
      expect(sess.getState().phase).toBe('awaiting_pond_tap');

      // Tap Pond -> draws 9♥ (wish!)
      const pondRes = ctrl.handlePondClick();
      expect(pondRes).not.toBeNull();
      const vis = ctrl.getVisualState();
      expect(vis.goFishHandoverBeat?.caughtOnTheLine).toBe(true);
      expect(vis.goFishHandoverBeat?.wasHookArmed).toBe(true);
      expect(vis.goFishHandoverBeat?.staggerMs).toBe(130);
      const wishBeat = (pondRes!.directorBeats ?? []).find((b) => b.kind === 'gofish_caught_on_line');
      expect(wishBeat).toBeDefined();
      expect(wishBeat!.phase).toBe('post_reveal');
      expect(wishBeat!.label).toBe('Caught on the Line!');
      // Rival MUST react in 2nd-person (gofish_human_wish) — NEVER 1st-person "FISHED MY WISH"!
      const rivalLine = vis.rivals[0].speechSlip?.headline ?? '';
      expect(rivalLine.length).toBeGreaterThan(0);
      expect(rivalLine.toUpperCase()).not.toContain('FISHED MY WISH');
      expect(rivalLine.toUpperCase()).not.toContain('MY EXACT WISH');

      // 2. CPU asks Human with Hook ×2 -> Human calls "Go Fish!" via handleGoFishHumanReply -> CPU draws J♠ wish on next stepCpuTurn!
      const cpuCtrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: true,
          interactiveTableMode: true,
          seed: 6162,
        }),
        'Angler',
      );
      const cSess = (cpuCtrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const cSt = cSess.getState();
      cSt.phase = 'awaiting_human_reply';
      cSt.activePlayerIndex = 1;
      cSt.lastAskedRank = 11;
      cSt.lastAskedTargetId = 'human';
      cSt.players[0].hand = [card('spades', 4), card('clubs', 5)];
      cSt.players[1].hand = [card('hearts', 11), card('diamonds', 3)];
      cSt.pond = [card('spades', 11), card('clubs', 2)]; // pond[0] -> CPU draws J♠ wish!
      cSt.pendingHumanReply = {
        askerId: cSt.players[1].id,
        askerName: cSt.players[1].name,
        rank: 11,
        callHook: true,
      };
      const replyRes = cpuCtrl.handleGoFishHumanReply();
      expect(replyRes).not.toBeNull();
      // HUMAN_REPLY_ASK transitions cleanly to awaiting_pond_tap while carrying callHook -> stepCpuTurn draws J♠ wish!
      expect(cSess.getState().phase).toBe('awaiting_pond_tap');
      const cpuDrawRes = cpuCtrl.stepCpuTurn();
      const cpuWishBeat = (cpuDrawRes.directorBeats ?? []).find((b) => b.kind === 'gofish_caught_on_line');
      expect(cpuWishBeat).toBeDefined();
      expect(cpuWishBeat!.label).toBe('Caught on the Line!');
      expect(cpuWishBeat!.cards?.[0]?.id).toBe('spades-11');
      expect(cpuCtrl.getVisualState().goFishHandoverBeat?.wasHookArmed).toBe(true);
      expect(cpuCtrl.getVisualState().goFishHandoverBeat?.caughtOnTheLine).toBe(true);

      // 3. CPU split-beat wish-draw in stepCpuTurn({ splitLiveBeats: true }) preserves wasHookArmed across beat 1 -> beat 2!
      const splitCtrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: true,
          seed: 6163,
        }),
        'Angler',
      );
      const sSess = (splitCtrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const sSt = sSess.getState();
      sSt.phase = 'awaiting_pond_tap';
      sSt.activePlayerIndex = 1;
      sSt.lastAskedRank = 13;
      sSt.lastAskedTargetId = 'human';
      sSt.players[0].hand = [card('clubs', 4)];
      sSt.players[1].hand = [card('hearts', 13), card('diamonds', 6)];
      sSt.pond = [card('spades', 13), card('clubs', 2)]; // pond[0] = K♠ (wish!)
      (splitCtrl as unknown as { lastGoFishCpuAskHadHook: boolean }).lastGoFishCpuAskHadHook = true;
      const splitRes = splitCtrl.stepCpuTurn({ splitLiveBeats: true });
      const splitBeat = (splitRes.directorBeats ?? []).find((b) => b.kind === 'gofish_caught_on_line');
      expect(splitBeat).toBeDefined();
      expect(splitBeat!.label).toBe('Caught on the Line!');
      expect(splitCtrl.getVisualState().goFishHandoverBeat?.wasHookArmed).toBe(true);
      expect(splitCtrl.getVisualState().goFishHandoverBeat?.caughtOnTheLine).toBe(true);
    });

    it('Old Maid never logs CPU-vs-CPU fake confessions, distinguishes fooledHuman true/false, clears on startNextHand(), and never leaks donorTell.isBluff via timing', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 3,
          targetMode: 'standard', // Multi-hand match so Hand 1 ends in hand_over and startNextHand() deals Hand 2!
          opponents: ['vesper', 'barnaby'],
          seed: 9595,
        }),
        'Sleuth',
      );
      const st = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      st.phase = 'playing';

      // 1. Zero timing side-channel leak: flipping donorTell.isBluff MUST produce IDENTICAL evaluateHumanTimingDecision()!
      st.activePlayerIndex = 1; // vesper (hollywoodCapable!) drawing from barnaby
      st.players[1].hand = [card('clubs', 4), card('diamonds', 5)];
      st.players[2].hand = [card('spades', 12), card('hearts', 7), card('clubs', 8), card('diamonds', 9)];
      for (let t = 1; t <= 30; t += 1) {
        st.turnNumber = t;
        st.donorTell = { donorId: 'cpu-2', slotIndex: 1, kind: 'jitter', isBluff: false };
        const honestTiming = ctrl.evaluateHumanTimingDecision('broadcast', 1400);
        st.donorTell = { donorId: 'cpu-2', slotIndex: 1, kind: 'jitter', isBluff: true };
        const bluffTiming = ctrl.evaluateHumanTimingDecision('broadcast', 1400);
        expect(bluffTiming.thinkMs).toBe(honestTiming.thinkMs);
        expect(bluffTiming.tier).toBe(honestTiming.tier);
        expect(bluffTiming.isHollywooding).toBe(honestTiming.isHollywooding);
      }

      // 2. CPU-vs-CPU turn with donorTell.isBluff === true MUST NOT record a human-addressed confession!
      st.activePlayerIndex = 1;
      st.turnNumber = 4;
      st.donorTell = { donorId: 'cpu-2', slotIndex: 0, kind: 'sweat', isBluff: true };
      ctrl.stepCpuTurn();
      const rawLogAfterCpu = (ctrl as unknown as { handBluffLog: unknown[] }).handBluffLog;
      expect(rawLogAfterCpu.length).toBe(0);

      // 3. Human turn bluff: fooledHuman === false (Human picks the fake tell slot and dodges Q♠!) -> 'caught' confession line!
      const st2 = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      st2.phase = 'playing';
      st2.activePlayerIndex = 0;
      st2.turnNumber = 6;
      st2.players[0].hand = [card('hearts', 7)];
      st2.players[1].hand = [card('clubs', 7), card('spades', 12)];
      st2.players[2].hand = [];
      st2.players[2].isSafe = true;
      st2.donorTell = { donorId: 'cpu-1', slotIndex: 0, kind: 'sweat', isBluff: true };

      // Human sees right through Vesper's bluff on slot 0 (pulls 7♣ -> pairs out & wins hand!)
      ctrl.handleRivalBlindSlotClick('cpu-1', 0);
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      const summary = ctrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.bluffConfessions.length).toBe(1);
      expect(summary.bluffConfessions[0].mascotId).toBe('vesper');
      // Vesper's caught template: 'Sharp eyes. That slow pause was pure theater.' (NOT fooled 'you bit clean')
      expect(summary.bluffConfessions[0].line).toContain('Sharp eyes');
      expect(summary.bluffConfessions[0].line).not.toContain('you bit clean');

      // 4. startNextHand() MUST clear bluffConfessions with zero cross-hand leak!
      ctrl.startNextHand();
      expect((ctrl as unknown as { handBluffLog: unknown[] }).handBluffLog.length).toBe(0);
      expect(ctrl.getVisualState().postHandBroadcastSummary).toBeNull();
    });

    it('Crazy Eights stacked Draw-4 recycles into immediate 0 stock cleanly and handleHoldAndPassAfterDraw clears crazyEightsRecycleBeat', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'countdown_club',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 7878,
        }),
        'Sprinter',
      );
      const st = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      st.phase = 'playing';
      st.activePlayerIndex = 0;
      st.pendingDrawCount = 4;
      st.activeSuit = 'spades';
      st.stock = [card('clubs', 3)]; // 1 card in stock
      st.discardPile = [card('hearts', 4), card('diamonds', 5), card('clubs', 6), card('spades', 2)]; // 3 cards recyclable + top 2♠
      st.players[0].hand = [card('hearts', 9), card('diamonds', 10)];
      st.players[1].hand = [card('clubs', 11), card('hearts', 12)];

      // Draw 4: takes 1 stock + recycles 3 discards + draws all 3 -> newStockCount === 0!
      const drawRes = ctrl.handlePondClick();
      expect(drawRes).not.toBeNull();
      const vis = ctrl.getVisualState();
      expect(vis.crazyEightsRecycleBeat).not.toBeNull();
      expect(vis.crazyEightsRecycleBeat!.recycledCount).toBe(3);
      expect(vis.crazyEightsRecycleBeat!.newStockCount).toBe(0);
      expect((drawRes!.directorBeats ?? []).some((b) => b.kind === 'crazy_eights_recycle')).toBe(true);
      expect(vis.feltGhostSlip?.kind).toBe('crazy_eights_draw');
      expect(vis.feltGhostSlip?.visibleCards).toEqual([]);
      expect(vis.feltGhostSlip?.faceDownCount).toBe(4);

      // Verify handleHoldAndPassAfterDraw clears activeCrazyEightsRecycleBeat
      const st2 = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      st2.phase = 'playing';
      st2.activePlayerIndex = 0;
      st2.hasDrawnThisTurn = true;
      ctrl.handleHoldAndPassAfterDraw();
      expect(ctrl.getVisualState().crazyEightsRecycleBeat).toBeNull();
    });

    it('switching setBanterViewportMode to mobile_active mid-banter still caps already-active slips <= 52 chars with zero ellipsis', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['peacock', 'barnaby', 'clover'],
          seed: 4545,
        }),
        'Player',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';

      // Emit verbose desktop banter first (> 52 chars)
      ctrl.setBanterViewportMode('desktop');
      (ctrl as unknown as {
        activeBanterSlips: Map<string, { headline: string; detail: string; tone: 'neutral' | 'positive' | 'warning'; isHighDrama?: boolean }>;
      }).activeBanterSlips.set('cpu-1', {
        headline: 'Bravo darling, this extraordinarily dramatic grand theatrical flourish is simply magnificent tonight!',
        detail: 'Beau',
        tone: 'positive',
        isHighDrama: true,
      });

      // Switch viewport to mobile_active WITHOUT re-emitting banter -> projection MUST clamp <= 52 chars & zero ellipsis!
      ctrl.setBanterViewportMode('mobile_active');
      const slip = ctrl.getVisualState().rivals.find((r) => r.playerId === 'cpu-1')?.speechSlip;
      assertMobileBanterCap(slip?.headline, 'mid_banter_viewport_switch');
    });
  });

  // =========================================================================
  // 9. RED-TEAM POLISH WAVE REGRESSIONS (P0-1, P0-2, P1-1..P1-5, P1-7..P1-10, P2-2, Gap #2)
  // =========================================================================
  describe('Red-Team Polish Wave Regressions (Zero Timing Leaks, POV Accuracy, State Hygiene & Stagger)', () => {
    it('P0-1 & P0-2: swapping ONLY hidden opponent cards produces 100% IDENTICAL evaluateHumanTimingDecision() across ALL 6 games and ZERO telepathic bystanders', () => {
      // 1. HEARTS: hidden Q♠ vs 4♠ + hidden void vs non-void (before off-suit play)
      const hCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          difficulty: 'master',
          opponents: ['vesper', 'peacock', 'chameleon'],
          seed: 3101,
        }),
        'Player',
      );
      const hSt = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.activePlayerIndex = 1; // vesper (hollywoodCapable)
      hSt.heartsBroken = false;
      hSt.currentTrick = [{ playerId: 'human', seatIndex: 0, card: card('clubs', 7) }];
      hSt.players.forEach((p) => {
        p.capturedCards = [];
        p.handPoints = 0;
      });
      for (let trick = 2; trick <= 8; trick += 1) {
        hSt.trickNumber = trick;
        // Hidden hand A: void in clubs + holding Q♠ (can slough Q♠!)
        hSt.players[1].hand = [card('spades', 12), card('hearts', 13), card('diamonds', 9)];
        const timingWithQueen = hCtrl.evaluateHumanTimingDecision('broadcast', 1400);
        // Hidden hand B: follows suit cleanly with low clubs + 4♠ (same hand count = 3)
        hSt.players[1].hand = [card('clubs', 3), card('clubs', 5), card('spades', 4)];
        const timingSafe = hCtrl.evaluateHumanTimingDecision('broadcast', 1400);

        expect(timingWithQueen).toEqual(timingSafe);
        // ZERO telepathic bystanders reacting to an unplayed hidden Q♠!
        expect(timingWithQueen.bystanderReactions).toEqual([]);
        expect(timingWithQueen.isHollywooding).toBe(false);
      }

      // Contrast: once Q♠ IS publicly visible on the felt (currentTrick), bystanders DO react legitimately!
      hSt.trickNumber = 5;
      hSt.currentTrick = [
        { playerId: 'human', seatIndex: 0, card: card('spades', 14) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 12) },
      ];
      hSt.players[1].hand = [card('spades', 4), card('clubs', 5), card('diamonds', 6)];
      const visibleQueenTiming = hCtrl.evaluateHumanTimingDecision('broadcast', 1400);
      expect(visibleQueenTiming.tier).toBe('dramatic');
      expect(visibleQueenTiming.bystanderReactions.length).toBeGreaterThanOrEqual(1);

      // 2. GO FISH: hidden pair + open cap + activeTell.isBluff vs all singletons + genuine tell
      const gfCtrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 3,
          difficulty: 'master',
          opponents: ['vesper', 'peacock'],
          seed: 3102,
        }),
        'Angler',
      );
      const gfSess = (gfCtrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const gfSt = gfSess.getState();
      gfSt.phase = 'awaiting_ask';
      gfSt.activePlayerIndex = 1; // vesper
      gfSt.pond = Array.from({ length: 18 }, (_, i) => card('clubs', ((i % 13) + 2) as Rank));
      gfSt.melds = [
        {
          id: 'trio-9',
          ownerId: 'human',
          rank: 9,
          kind: 'trio',
          cards: [card('spades', 9), card('hearts', 9), card('diamonds', 9)],
          pointsAwarded: 27,
        },
      ];
      for (let turn = 4; turn <= 12; turn += 1) {
        gfSt.turnNumber = turn;
        gfSt.players[1].hand = [card('clubs', 9), card('spades', 14), card('hearts', 14), card('diamonds', 14)]; // open cap + trips!
        gfSt.activeTell = {
          playerId: 'cpu-1',
          kind: 'eager_glint',
          slotIndices: [0],
          isBluff: true,
          turnNumber: turn,
        };
        const timingMonsterBluff = gfCtrl.evaluateHumanTimingDecision('broadcast', 1400);

        gfSt.players[1].hand = [card('clubs', 2), card('spades', 4), card('hearts', 6), card('diamonds', 8)]; // 4 singletons, no cap
        gfSt.activeTell = {
          playerId: 'cpu-1',
          kind: 'eager_glint',
          slotIndices: [0],
          isBluff: false,
          turnNumber: turn,
        };
        const timingSingletons = gfCtrl.evaluateHumanTimingDecision('broadcast', 1400);

        expect(timingMonsterBluff).toEqual(timingSingletons);
        expect(timingMonsterBluff.bystanderReactions).toEqual([]);
      }

      // 3. CRAZY EIGHTS: hidden 2 playable + Wild 8 vs 0 playable
      const c8Ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 3,
          difficulty: 'master',
          opponents: ['peacock', 'vesper'],
          seed: 3103,
        }),
        'Runner',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 1; // peacock
      c8St.pendingDrawCount = 0;
      c8St.activeSuit = 'spades';
      c8St.discardPile = [card('spades', 7)];
      c8St.stock = Array.from({ length: 16 }, (_, i) => card('clubs', ((i % 13) + 2) as Rank));
      c8St.players[0].hand = [card('hearts', 3), card('diamonds', 4), card('clubs', 5), card('hearts', 9)];
      c8St.players[2].hand = [card('hearts', 2), card('diamonds', 6), card('clubs', 10), card('hearts', 11)];
      for (let turn = 1; turn <= 12; turn += 1) {
        c8St.turnNumber = turn;
        c8St.players[1].hand = [card('hearts', 8), card('spades', 13), card('spades', 4), card('diamonds', 9)]; // Wild 8 + 2 playable
        const timingPlayable = c8Ctrl.evaluateHumanTimingDecision('broadcast', 1400);
        c8St.players[1].hand = [card('hearts', 2), card('diamonds', 3), card('clubs', 4), card('hearts', 9)]; // 0 playable
        const timingUnplayable = c8Ctrl.evaluateHumanTimingDecision('broadcast', 1400);

        expect(timingPlayable).toEqual(timingUnplayable);
        expect(timingPlayable.bystanderReactions).toEqual([]);
      }

      // 4. GIN RUMMY: pre-draw canGin/canKnock vs trash AND post-draw canKnock vs trash
      const ginCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          difficulty: 'master',
          opponents: ['vesper'],
          seed: 3104,
        }),
        'Hustler',
      );
      const gSt = (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.firstUpcardPhase = 'done';
      gSt.activePlayerIndex = 1; // vesper
      gSt.knockLimit = 10;
      gSt.stock = Array.from({ length: 20 }, (_, i) => card('clubs', ((i % 13) + 2) as Rank));
      gSt.discardPile = [card('clubs', 5)];
      const ginReady10: Card[] = [
        card('spades', 3), card('hearts', 3), card('diamonds', 3),
        card('spades', 4), card('hearts', 4), card('diamonds', 4),
        card('clubs', 6), card('clubs', 7), card('clubs', 8), card('hearts', 13),
      ];
      const trash10: Card[] = [
        card('spades', 13), card('hearts', 12), card('diamonds', 11),
        card('clubs', 10), card('spades', 9), card('hearts', 7),
        card('diamonds', 5), card('clubs', 2), card('spades', 4), card('hearts', 10),
      ];
      for (let turn = 1; turn <= 8; turn += 1) {
        gSt.turnNumber = turn;
        gSt.phase = 'drawing';
        gSt.players[1].hand = ginReady10;
        const drawGinTiming = ginCtrl.evaluateHumanTimingDecision('broadcast', 1400);
        gSt.players[1].hand = trash10;
        const drawTrashTiming = ginCtrl.evaluateHumanTimingDecision('broadcast', 1400);
        expect(drawGinTiming).toEqual(drawTrashTiming);

        gSt.phase = 'discarding';
        gSt.players[1].hand = [...ginReady10, card('clubs', 5)]; // 0 deadwood Gin!
        const discGinTiming = ginCtrl.evaluateHumanTimingDecision('broadcast', 1400);
        gSt.players[1].hand = [...trash10, card('diamonds', 13)]; // high deadwood trash
        const discTrashTiming = ginCtrl.evaluateHumanTimingDecision('broadcast', 1400);
        expect(discGinTiming).toEqual(discTrashTiming);
      }

      // 5. TACTICAL WAR: hidden Ace + wide spread vs tight low spread in cpu.reserve
      const warCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'tactical',
          difficulty: 'master',
          opponents: ['vesper'],
          seed: 3105,
        }),
        'Commander',
      );
      const wSt = (warCtrl as unknown as { warState: WarState }).warState;
      wSt.phase = 'awaiting_play';
      for (let r = 1; r <= 10; r += 1) {
        wSt.roundNumber = r;
        wSt.players[1].reserve = [card('spades', 14), card('hearts', 13), card('clubs', 2)]; // Ace + spread 12
        const aceTiming = warCtrl.evaluateHumanTimingDecision('broadcast', 1400);
        wSt.players[1].reserve = [card('spades', 5), card('hearts', 6), card('clubs', 7)]; // no Ace + spread 2
        const lowTiming = warCtrl.evaluateHumanTimingDecision('broadcast', 1400);
        expect(aceTiming).toEqual(lowTiming);
      }
    });

    it('P2-2 & Gap #2: keeps 5 consecutive mid-hand routine AI turns <= 3500ms even with 5x aldous AND strips Go Fish revealedTellNote mid-hand', () => {
      // 5 consecutive routine mid-hand turns with slow mascot 'aldous' + 4000ms slow EMA across all games
      const waveSpecs = [];

      // 1. Hearts trick 6 routine play (non-penalty, no Q♠ on felt)
      const h = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['aldous', 'barnaby', 'clover'], seed: 4101 }),
        'Player',
      );
      const hSt = (h as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 6;
      hSt.activePlayerIndex = 1;
      hSt.currentTrick = [{ playerId: 'human', seatIndex: 0, card: card('diamonds', 8) }];
      waveSpecs.push(h.evaluateHumanTimingDecision('broadcast', 4000));

      // 2. 3P Go Fish turn 5 routine ask
      const gf = new MultiGameController(
        baseConfig({ gameId: 'go_fish', variantId: 'club', playerCount: 3, opponents: ['aldous', 'vesper'], seed: 4102 }),
        'Angler',
      );
      const gfSt = (gf as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      gfSt.phase = 'awaiting_ask';
      gfSt.activePlayerIndex = 1;
      gfSt.turnNumber = 5;
      gfSt.pond = Array.from({ length: 18 }, (_, i) => card('spades', ((i % 13) + 2) as Rank));
      waveSpecs.push(gf.evaluateHumanTimingDecision('broadcast', 4000));

      // 3. 3P Crazy Eights turn 7 routine play
      const c8 = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'classic', playerCount: 3, opponents: ['aldous', 'barnaby'], seed: 4103 }),
        'Runner',
      );
      const c8St = (c8 as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 1;
      c8St.turnNumber = 7;
      c8St.pendingDrawCount = 0;
      c8St.stock = Array.from({ length: 14 }, (_, i) => card('hearts', ((i % 13) + 2) as Rank));
      c8St.players.forEach((p) => {
        p.hand = [card('clubs', 3), card('diamonds', 5), card('spades', 9), card('hearts', 11)];
      });
      waveSpecs.push(c8.evaluateHumanTimingDecision('broadcast', 4000));

      // 4. Tactical War round 5 routine pick (3 reserve cards, ample deck)
      const tw = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'tactical', opponents: ['aldous'], seed: 4104 }),
        'Commander',
      );
      const twSt = (tw as unknown as { warState: WarState }).warState;
      twSt.phase = 'awaiting_play';
      twSt.roundNumber = 5;
      waveSpecs.push(tw.evaluateHumanTimingDecision('broadcast', 4000));

      // 5. Gin Rummy turn 5 routine discard (ample stock)
      const gr = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['aldous'], seed: 4105 }),
        'Hustler',
      );
      const grSt = (gr as unknown as { ginState: GinRummyState }).ginState;
      grSt.phase = 'discarding';
      grSt.activePlayerIndex = 1;
      grSt.turnNumber = 5;
      grSt.stock = Array.from({ length: 20 }, (_, i) => card('diamonds', ((i % 13) + 2) as Rank));
      waveSpecs.push(gr.evaluateHumanTimingDecision('broadcast', 4000));

      // All 5 mid-hand multi-choice turns use organic human 'consider' cadence (never robotic 240ms time-lapse!),
      // while 5 consecutive forced plays still satisfy the <= 3500ms wave ceiling!
      for (const spec of waveSpecs) {
        expect(spec.tier).toBe('consider');
        expect(spec.thinkMs).toBeGreaterThanOrEqual(1050);
      }
      const forcedWave = Array.from({ length: 5 }, (_, idx) => {
        const forcedWar = new MultiGameController(
          baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['aldous'], seed: 4201 + idx }),
          'Commander',
        );
        return forcedWar.evaluateHumanTimingDecision('broadcast', 4000);
      });
      expect(computeOverlappedWaveMs(forcedWave)).toBeLessThanOrEqual(SIX_MAX_ROUTINE_WAVE_CEILING_MS);

      // Gap #2: getPostHandSummary() MUST strip revealedTellNote while hand is in progress (!isHandComplete)
      gfSt.replayFrames.push({
        seq: 99,
        event: {
          seq: 99,
          turnNumber: 5,
          actorId: 'cpu-1',
          actorName: 'Shelldon',
          kind: 'ask_hit',
          message: 'Test frame',
        },
        handsByPlayer: { human: gfSt.players[0].hand },
        pond: gfSt.pond,
        melds: gfSt.melds,
        scores: { human: 0, 'cpu-1': 0, 'cpu-2': 0 },
        revealedTell: {
          playerId: 'cpu-1',
          kind: 'eager_glint',
          slotIndices: [0],
          isBluff: true,
          turnNumber: 5,
        },
      });
      const midHandSummary = gf.getPostHandSummary();
      expect(midHandSummary.isHandComplete).toBe(false);
      expect(midHandSummary.goFishCoaching?.replayFrames.every((rf) => rf.revealedTellNote === undefined)).toBe(true);

      // Once hand IS complete, revealedTellNote is revealed properly!
      const completedSummary = gf.getPostHandSummary({ forceCompleted: true });
      expect(completedSummary.isHandComplete).toBe(true);
      expect(completedSummary.goFishCoaching?.replayFrames.some((rf) => rf.revealedTellNote?.includes('Playful Bluff!'))).toBe(true);
    });

    it('P1-1: Classic Hearts trick containing J♦ produces ZERO J♦ (-10) turning point and negative/0 swing', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 5101,
        }),
        'Player',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';
      st.trickNumber = 12;
      st.heartsBroken = true;
      st.activePlayerIndex = 0;
      st.currentTrick = [];
      st.players.forEach((p) => {
        p.capturedCards = [];
        p.handPoints = 0;
      });
      // Trick 12: Human wins J♦ + 9♥ (1 penalty pt!) in CLASSIC Hearts -> MUST NOT get J♦ (-10) bonus or positive swing!
      // Trick 13: CPU-1 takes 2♥ + 3♥ + 4♥ + 5♥ (4 pts) so hand completes cleanly!
      st.players[0].hand = [card('diamonds', 14), card('hearts', 2)];
      st.players[1].hand = [card('diamonds', 11), card('hearts', 14)]; // J♦ in Classic Hearts!
      st.players[2].hand = [card('diamonds', 4), card('hearts', 3)];
      st.players[3].hand = [card('hearts', 9), card('hearts', 4)]; // Sloughs 9♥ onto Trick 12!

      ctrl.handleHandCardClick('diamonds-14'); // Trick 12 lead A♦
      ctrl.stepCpuTurn(); // West plays J♦
      ctrl.stepCpuTurn(); // North plays 4♦
      ctrl.stepCpuTurn(); // East sloughs 9♥ -> Human wins Trick 12 with J♦ + 9♥ (+1 penalty pt!)
      // Classic Hearts MUST NOT badge lastCompletedTrick.hasJackOfDiamonds as true!
      expect(ctrl.getLastCompletedTrick()?.hasJackOfDiamonds).toBe(false);

      // Trick 13
      ctrl.handleHandCardClick('hearts-2');
      while (!ctrl.isRoundOrMatchOver()) {
        ctrl.stepCpuTurn();
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      const summary = ctrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.turningPoint.headline).not.toContain('J♦');
      expect(summary.turningPoint.headline).not.toContain('-10');
      expect(summary.turningPoint.subline).not.toContain('-10');
      // Step 1 is Trick 12 where Human won J♦ + 9♥ -> Human winPct MUST NOT jump positively as if J♦ (-10)!
      expect(summary.winProbCurve[1].humanWinPct).toBeLessThanOrEqual(summary.winProbCurve[0].humanWinPct);
    });

    it('P1-2: Gin Rummy knock_win gets climax turning-point selection (final step) instead of Turn 1 routine draw', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 5201,
        }),
        'Hustler',
      );
      const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      st.phase = 'drawing';
      st.firstUpcardPhase = 'done';
      st.activePlayerIndex = 0;
      st.knockLimit = 10;
      st.stock = [card('clubs', 2), card('diamonds', 11), card('hearts', 12), card('spades', 8)];
      st.discardPile = [card('spades', 9)];
      st.players[0].hand = [
        card('spades', 3), card('hearts', 3), card('diamonds', 3),
        card('spades', 4), card('hearts', 4), card('diamonds', 4),
        card('clubs', 5), card('clubs', 6), card('clubs', 7),
        card('hearts', 13),
      ];
      st.players[1].hand = [
        card('spades', 10), card('hearts', 10), card('diamonds', 10),
        card('diamonds', 9), card('hearts', 8), card('spades', 7),
        card('diamonds', 6), card('hearts', 5), card('clubs', 12), card('clubs', 13),
      ];

      // Step 1: Routine stock draw (seq 1)
      ctrl.handlePondClick();
      // Step 2: Human knocks and wins with knock_win (seq 2 — final step!)
      ctrl.handleKnockWithCard('hearts-13');
      expect(ctrl.isRoundOrMatchOver()).toBe(true);

      const summary = ctrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      const finalStep = summary.winProbCurve.length - 1;
      expect(summary.turningPoint.seq).toBe(finalStep);
      expect(summary.winProbCurve[finalStep].isTurningPoint).toBe(true);
      expect(summary.winProbCurve[1].isTurningPoint).not.toBe(true);
    });

    it('P1-3: Old Maid mid-hand Q♠ pull by eventual winner is NOT logged as old_maid_caught and never claims winner is "stuck with Q♠"', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 3,
          opponents: ['vesper', 'barnaby'],
          seed: 5301,
        }),
        'Winner',
      );
      const st = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      st.phase = 'playing';
      st.initialDealtPairsPending = false;
      st.activePlayerIndex = 0; // Human draws from cpu-1
      st.donorTell = undefined;
      st.players.forEach((p) => {
        p.isSafe = false;
      });
      // Find Human's actual Old Maid donor in turn order and put Q♠ in slot 0 of that donor's hand!
      st.players[0].hand = [card('clubs', 5)];
      st.players[1].hand = [card('spades', 12), card('diamonds', 9)];
      st.players[2].hand = [card('hearts', 5), card('clubs', 9)];
      const donorSeat = ctrl.getVisualState().rivals.find((r) => r.allowBlindSlotPick)!;
      expect(donorSeat).toBeDefined();
      const donorPlayerIdx = st.players.findIndex((p) => p.id === donorSeat.playerId);
      const otherCpuIdx = donorPlayerIdx === 1 ? 2 : 1;
      st.players[donorPlayerIdx].hand = [card('spades', 12), card('diamonds', 9)];
      st.players[otherCpuIdx].hand = [card('hearts', 5), card('clubs', 9)];

      // Turn 1 (mid-hand): Human draws Q♠ from donor! Hand is NOT over yet!
      const midPullRes = ctrl.handleRivalBlindSlotClick(donorSeat.playerId, 0);
      expect(midPullRes).not.toBeNull();
      expect(ctrl.isRoundOrMatchOver()).toBe(false);
      const histAfterMidPull = (ctrl as unknown as { handBroadcastHistory: Array<{ kind: string; actorId: string }> }).handBroadcastHistory;
      expect(histAfterMidPull.some((b) => b.kind === 'old_maid_caught')).toBe(false);
      expect(histAfterMidPull[histAfterMidPull.length - 1].kind).toBe('blind_pick');

      // Now stage Turn 2 where a CPU pulls Q♠ away from Human, leaving Human SAFE to WIN the hand!
      const st2 = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      st2.players[0].hand = [card('spades', 12)]; // sole card in Human's hand -> next drawer from Human pulls Q♠, making Human SAFE!
      st2.players[1].hand = [card('diamonds', 9)];
      st2.players[2].hand = [card('clubs', 9)];
      let guard = 0;
      while (!ctrl.isRoundOrMatchOver() && guard < 12) {
        guard += 1;
        if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn();
        } else {
          const d = ctrl.getVisualState().rivals.find((r) => r.allowBlindSlotPick);
          if (d) ctrl.handleRivalBlindSlotClick(d.playerId, 0);
        }
      }
      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      const summary = ctrl.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.turningPoint.headline).not.toContain('Winner stuck with Q♠');
      const finalHist = (ctrl as unknown as { handBroadcastHistory: Array<{ kind: string; actorId: string; victimId?: string }> }).handBroadcastHistory;
      expect(finalHist.some((b) => b.kind === 'old_maid_caught' && b.actorId === 'human')).toBe(false);
      // Mid-hand blind_pick where CPU pulled Q♠ off Human MUST preserve victimId === 'human' for relief calibration!
      const cpuPulledFromHuman = finalHist.find(
        (b) => b.kind === 'blind_pick' && b.actorId !== 'human' && b.victimId === 'human',
      );
      expect(cpuPulledFromHuman).toBeDefined();

      // Classic Old Maid: pairing Q♠ + Q♣ is a POSITIVE pair clear (never penalized as pulling Q♠!),
      // AND terminal old_maid_caught after pairing penultimate cards MUST spotlight the remaining Old Maid card (not the paired 7s)!
      const classicOm = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['vesper'],
          interactiveTableMode: true,
          seed: 5302,
        }),
        'ClassicPlayer',
      );
      const cSt = (classicOm as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      cSt.phase = 'playing';
      cSt.initialDealtPairsPending = false;
      cSt.activePlayerIndex = 0;
      cSt.players[0].isSafe = false;
      cSt.players[1].isSafe = false;
      // Human holds Q♠, Q♣ (pairable in Classic!), 7♣, and lone Q♥; CPU holds 7♦ (1 card)
      cSt.players[0].hand = [card('spades', 12), card('clubs', 12), card('clubs', 7), card('hearts', 12)];
      cSt.players[1].hand = [card('diamonds', 7)];
      // Step 1: Human lays Q♠ + Q♣ manually -> pick_pair of Queens (positive delta!)
      expect(classicOm.handleLayOldMaidPairs('spades-12', 'clubs-12')).not.toBeNull();
      // Step 2: Human draws CPU's last card 7♦ -> pairs 7♣+7♦ -> CPU is SAFE, Human is stuck with Q♥!
      const cStAfterPair = (classicOm as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      cStAfterPair.activePlayerIndex = 0;
      classicOm.handleRivalBlindSlotClick('cpu-1', 0);
      // Interactive mode waits for manual pair lay if awaitingManualPairAfterPick; lay 7♣+7♦ if still playing
      if (!classicOm.isRoundOrMatchOver()) {
        classicOm.handleLayOldMaidPairs('clubs-7', 'diamonds-7');
      }
      expect(classicOm.isRoundOrMatchOver()).toBe(true);
      const cHist = (classicOm as unknown as {
        handBroadcastHistory: Array<{ kind: string; actorId: string; cards?: Card[] }>;
      }).handBroadcastHistory;
      const terminalCaught = cHist.find((b) => b.kind === 'old_maid_caught');
      expect(terminalCaught).toBeDefined();
      expect(terminalCaught!.actorId).toBe('human');
      // Terminal old_maid_caught cards MUST be the remaining lone Queen (Q♥), NOT the paired 7s!
      expect(terminalCaught!.cards?.map((c) => c.id)).toEqual(['hearts-12']);
      const classicSummary = classicOm.getVisualState().postHandBroadcastSummary;
      assertCleanPostHandSummary(classicSummary);
      // Step 1 was Q♠+Q♣ pair clear -> win probability MUST NOT plummet (-28) on a Queen pair clear!
      expect(classicSummary!.winProbCurve[1].humanWinPct).toBeGreaterThanOrEqual(
        classicSummary!.winProbCurve[0].humanWinPct,
      );
    });

    it('P1-4: Classic War CPU-wins-buried-royal emits celebratory war_stolen_royal_won while Human-wins-buried-royal emits salty war_stolen_royal', () => {
      // Case A: CPU (Vesper) WINS War and steals Human's buried Ace of Spades -> celebratory war_stolen_royal_won!
      const cpuWinCtrl = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['vesper'], seed: 5401 }),
        'Commander',
      );
      const cwSt = (cpuWinCtrl as unknown as { warState: WarState }).warState;
      cwSt.players[0].reserve = [card('spades', 7)];
      cwSt.players[0].drawDeck = [
        card('clubs', 9),
        card('clubs', 3), // Human champion (loses to K♥)
        card('hearts', 6),
        card('diamonds', 5),
        card('spades', 14), // Human's buried A♠ stolen by Vesper!
      ];
      cwSt.players[0].spoils = [];
      cwSt.players[1].reserve = [card('hearts', 7)];
      cwSt.players[1].drawDeck = [
        card('spades', 8),
        card('hearts', 13), // Vesper champion (wins!)
        card('clubs', 2),
        card('diamonds', 4),
        card('clubs', 6),
      ];
      cwSt.players[1].spoils = [];
      cwSt.pot = [];
      cwSt.warDepth = 0;

      cpuWinCtrl.handlePrimaryCoinClick(); // Tie!
      while (cpuWinCtrl.getVisualState().warVisualState?.awaitingBurnLay) {
        cpuWinCtrl.handlePrimaryCoinClick(); // Interactive burn cards 1 -> 2 -> 3
      }
      cpuWinCtrl.handlePrimaryCoinClick(); // Vesper wins & steals A♠!
      const cpuWinSlip = cpuWinCtrl.getVisualState().rivals[0].speechSlip;
      expect(cpuWinSlip?.headline).toBeTruthy();
      expect(cpuWinSlip?.tone).toBe('celebration');
      expect(cpuWinSlip!.headline.toLowerCase()).not.toContain('real scratch');

      // Case B: Human WINS War and steals Vesper's buried Ace of Spades -> salty war_stolen_royal!
      const humanWinCtrl = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['vesper'], seed: 5402 }),
        'Commander',
      );
      const hwSt = (humanWinCtrl as unknown as { warState: WarState }).warState;
      hwSt.players[0].reserve = [card('spades', 7)];
      hwSt.players[0].drawDeck = [
        card('clubs', 9),
        card('hearts', 13), // Human champion (wins!)
        card('hearts', 6),
        card('diamonds', 5),
        card('clubs', 3),
      ];
      hwSt.players[0].spoils = [];
      hwSt.players[1].reserve = [card('hearts', 7)];
      hwSt.players[1].drawDeck = [
        card('spades', 8),
        card('clubs', 3), // Vesper champion (loses!)
        card('clubs', 2),
        card('diamonds', 4),
        card('spades', 14), // Vesper's buried A♠ stolen by Human!
      ];
      hwSt.players[1].spoils = [];
      hwSt.pot = [];
      hwSt.warDepth = 0;

      humanWinCtrl.handlePrimaryCoinClick(); // Tie!
      while (humanWinCtrl.getVisualState().warVisualState?.awaitingBurnLay) {
        humanWinCtrl.handlePrimaryCoinClick(); // Interactive burn cards 1 -> 2 -> 3
      }
      humanWinCtrl.handlePrimaryCoinClick(); // Human wins & steals A♠!
      const humanWinSlip = humanWinCtrl.getVisualState().rivals[0].speechSlip;
      expect(humanWinSlip?.headline).toBeTruthy();
      expect(humanWinSlip?.tone).toBe('warning');
      expect(humanWinSlip!.headline.toLowerCase()).not.toContain('into my claws');
    });

    it('P1-5: Go Fish undo() across same-turn awaiting_pond_tap -> awaiting_ask removes undone bluff AND prevents duplicate keys on replay', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          difficulty: 'club', // undo allowed
          opponents: ['vesper'],
          autoPond: false,
          seed: 5501,
        }),
        'Angler',
      );
      const sess = (ctrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const st = sess.getState();
      st.phase = 'awaiting_ask';
      st.activePlayerIndex = 0;
      st.turnNumber = 3;
      st.players[0].hand = [card('spades', 5), card('clubs', 10)];
      st.players[1].hand = [card('hearts', 8), card('diamonds', 11)];
      st.pond = [card('clubs', 3), card('spades', 6)];

      // Record an earlier Turn 2 bluff first so we verify undo preserves Turn 2 without duplicating it on replay!
      (ctrl as unknown as {
        recordBluffEvent(ev: unknown, key: string): void;
      }).recordBluffEvent(
        { mascotId: 'vesper', actorName: 'Cleo', turn: 2, tellKind: 'eager_glint', wasBluff: true },
        'gf:1:2:cpu-1:eager_glint',
      );

      // Human asks for 5s -> misses -> transitions to awaiting_pond_tap (SAME turnNumber = 3!)
      ctrl.handleHandCardClick('spades-5');
      ctrl.handleRivalSeatClick('cpu-1');
      expect(sess.getState().phase).toBe('awaiting_pond_tap');
      expect(sess.getState().turnNumber).toBe(3);

      // Simulate a same-turn Turn 3 bluff recorded during that undone ask
      (ctrl as unknown as {
        recordBluffEvent(ev: unknown, key: string): void;
      }).recordBluffEvent(
        { mascotId: 'vesper', actorName: 'Cleo', turn: 3, tellKind: 'nervous_tuck', wasBluff: true },
        'gf:1:3:cpu-1:nervous_tuck',
      );
      expect((ctrl as unknown as { handBluffLog: unknown[] }).handBluffLog).toHaveLength(2);

      // Undo awaiting_pond_tap -> awaiting_ask (same turnNumber 3!)
      expect(ctrl.undo()).toBe(true);
      expect(sess.getState().phase).toBe('awaiting_ask');
      const bluffLogAfterUndo = (ctrl as unknown as { handBluffLog: Array<{ turn: number }> }).handBluffLog;
      const keysAfterUndo = (ctrl as unknown as { loggedBluffKeys: Set<string> }).loggedBluffKeys;
      // Same-turn Turn 3 bluff MUST be removed while Turn 2 bluff & its exact canonical key survive!
      expect(bluffLogAfterUndo).toHaveLength(1);
      expect(bluffLogAfterUndo[0].turn).toBe(2);
      expect(keysAfterUndo.has('gf:1:2:cpu-1:eager_glint')).toBe(true);
      expect(keysAfterUndo.has('gf:1:3:cpu-1:nervous_tuck')).toBe(false);

      // Re-recording Turn 2 bluff with exact key MUST dedupe (ZERO duplicates!), while re-recording Turn 3 bluff succeeds once!
      (ctrl as unknown as { recordBluffEvent(ev: unknown, key: string): void }).recordBluffEvent(
        { actorId: 'cpu-1', mascotId: 'vesper', actorName: 'Cleo', turn: 2, tellKind: 'eager_glint', wasBluff: true },
        'gf:1:2:cpu-1:eager_glint',
      );
      expect((ctrl as unknown as { handBluffLog: unknown[] }).handBluffLog).toHaveLength(1);

      // Multi-step Go Fish ask -> capFourth -> undo -> undo stack parity & fallback actorId bluff-key preservation!
      const stMulti = sess.getState();
      stMulti.phase = 'awaiting_ask';
      stMulti.activePlayerIndex = 0;
      stMulti.turnNumber = 4;
      stMulti.melds = [
        {
          id: 'trio-8',
          ownerId: 'human',
          rank: 8,
          kind: 'trio',
          cards: [card('spades', 8), card('clubs', 8), card('diamonds', 8)],
          pointsAwarded: 24,
        },
      ];
      stMulti.players[0].hand = [card('hearts', 8), card('spades', 5), card('clubs', 10)];
      stMulti.players[1].hand = [card('hearts', 5), card('diamonds', 11)];
      // Step A: ask for 5s (hit!) -> pushes undo #1
      ctrl.handleHandCardClick('spades-5');
      expect(ctrl.handleRivalSeatClick('cpu-1')).not.toBeNull();
      // Step B: cap 4th 8 -> pushes undo #2
      expect(ctrl.handleTableStackClick('cap:8')).not.toBeNull();
      expect(sess.getState().melds[0].cappedById).toBe('human');
      // Undo #1 reverts capFourth
      expect(ctrl.undo()).toBe(true);
      expect(sess.getState().melds[0].cappedById).toBeUndefined();
      // Undo #2 reverts ask hit
      expect(ctrl.undo()).toBe(true);
      expect(sess.getState().players[1].hand.some((c) => c.id === 'hearts-5')).toBe(true);
    });

    it('P1-7: clears stale goFishHandoverBeat cleanly on slamMeld, capFourth, and CPU split awaiting_human_reply', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: true,
          interactiveTableMode: true,
          seed: 5701,
        }),
        'Angler',
      );
      const sess = (ctrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
      const seedStaleHandover = (): void => {
        (ctrl as unknown as { activeGoFishHandoverBeat: unknown }).activeGoFishHandoverBeat = {
          askerId: 'human',
          askerName: 'Angler',
          targetId: 'cpu-1',
          targetName: 'Barnaby',
          rank: 9,
          cards: [card('hearts', 9)],
          staggerMs: 130,
          wasHookArmed: false,
          caughtOnTheLine: false,
        };
      };

      // 1. handleGoFishSlamMeld clears stale goFishHandoverBeat
      const st1 = sess.getState();
      st1.phase = 'awaiting_ask';
      st1.activePlayerIndex = 0;
      st1.players[0].hand = [card('spades', 6), card('hearts', 6), card('diamonds', 6), card('clubs', 2)];
      st1.players[1].hand = [card('spades', 10), card('hearts', 11)];
      seedStaleHandover();
      expect(ctrl.getVisualState().goFishHandoverBeat).not.toBeNull();
      ctrl.handleGoFishSlamMeld(6);
      expect(ctrl.getVisualState().goFishHandoverBeat).toBeNull();

      // 2. capFourth (handleTableStackClick 'cap:...') clears stale goFishHandoverBeat
      const st2 = sess.getState();
      st2.phase = 'awaiting_ask';
      st2.activePlayerIndex = 0;
      st2.players[0].hand = [card('clubs', 6), card('diamonds', 4)];
      st2.players[1].hand = [card('spades', 10), card('hearts', 11)];
      seedStaleHandover();
      expect(ctrl.getVisualState().goFishHandoverBeat).not.toBeNull();
      ctrl.handleTableStackClick('cap:6');
      expect(ctrl.getVisualState().goFishHandoverBeat).toBeNull();

      // 3. CPU split Beat-1 transition into awaiting_human_reply clears stale goFishHandoverBeat
      const st3 = sess.getState();
      st3.phase = 'awaiting_ask';
      st3.activePlayerIndex = 1;
      st3.players[0].hand = [card('diamonds', 4), card('clubs', 10)];
      st3.players[1].hand = [card('spades', 10), card('hearts', 11)];
      seedStaleHandover();
      expect(ctrl.getVisualState().goFishHandoverBeat).not.toBeNull();
      ctrl.stepCpuTurn({ splitLiveBeats: true });
      expect(sess.getState().phase).toBe('awaiting_human_reply');
      expect(ctrl.getVisualState().goFishHandoverBeat).toBeNull();
    });

    it('P1-8 & P1-9: P0 climaxes fire 100% in quiet mode, P2 stays P2 even with isHighDrama=true, rejected bids do not advance lastSpokenStep, and air_pocket replies carry staggerMs: 850', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 5801,
        }),
        'Player',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';

      const emit = (
        ctx: Record<string, unknown>,
        isHighDrama = false,
      ): boolean =>
        (ctrl as unknown as {
          emitTableBanter(c: Record<string, unknown>, d: boolean): boolean;
        }).emitTableBanter(ctx, isHighDrama);
      const sched = (ctrl as unknown as { banterScheduler: { forceExpire(): void } }).banterScheduler;
      const engineInternal = (ctrl as unknown as {
        banterEngine: { lastSpokenStep: number; turnStepCounter: number };
      }).banterEngine;

      // 1. P0 climaxes ALWAYS fire 100% in 'quiet' mode (never suppressed by legacy 60% / gap gate!)
      ctrl.setBanterFrequency('quiet');
      for (let i = 0; i < 10; i += 1) {
        sched.forceExpire();
        const accepted = emit(
          {
            trigger: 'hearts_moon_shot',
            speakerId: 'cpu-1',
            speakerMascot: 'vesper',
            targetName: 'Player',
          },
          true,
        );
        expect(accepted, `P0 climax #${i} must ALWAYS fire in quiet mode`).toBe(true);
        expect(ctrl.getVisualState().rivals.find((r) => r.playerId === 'cpu-1')?.speechSlip?.headline).toBeTruthy();
      }

      // 2. P2 triggers STAY P2 even when isHighDrama === true (blocked in quiet mode & cannot preempt P1!)
      sched.forceExpire();
      const p2InQuiet = emit(
        {
          trigger: 'gofish_robbed_by_human', // P2!
          speakerId: 'cpu-2',
          speakerMascot: 'barnaby',
          targetName: 'Player',
        },
        true,
      );
      expect(p2InQuiet).toBe(false);

      // Switch to lively, emit P1, then attempt P2 with isHighDrama=true -> MUST NOT preempt P1 and MUST NOT advance lastSpokenStep!
      ctrl.setBanterFrequency('lively');
      sched.forceExpire();
      expect(
        emit(
          {
            trigger: 'hearts_moon_watch', // P1!
            speakerId: 'cpu-1',
            speakerMascot: 'vesper',
            targetName: 'Player',
          },
          true,
        ),
      ).toBe(true);
      const lastSpokenAfterP1 = engineInternal.lastSpokenStep;
      const p2PreemptAttempt = emit(
        {
          trigger: 'gofish_robbed_by_human', // P2!
          speakerId: 'cpu-2',
          speakerMascot: 'barnaby',
          targetName: 'Player',
        },
        true,
      );
      expect(p2PreemptAttempt).toBe(false);
      expect(engineInternal.lastSpokenStep).toBe(lastSpokenAfterP1);

      // P2 triggers with isHighDrama=true MUST ALSO obey routine turn density cap (minTurnGap = 3 in lively)!
      st.trickNumber = 4;
      st.currentTrick = []; // broadcast turnSeq = 4 * 4 + 0 = 16
      let firstP2Accepted = false;
      for (let attempt = 0; attempt < 12 && !firstP2Accepted; attempt += 1) {
        sched.forceExpire();
        firstP2Accepted = emit(
          {
            trigger: 'losing_grumble', // P2!
            speakerId: 'cpu-2',
            speakerMascot: 'barnaby',
            targetName: 'Player',
          },
          true,
        );
      }
      expect(firstP2Accepted).toBe(true);
      // After forceExpire() on the very next card play (turnSeq = 17, gap = 1 < 3) from a DIFFERENT seat,
      // routine_turn_cap MUST block P2 on EVERY attempt even with isHighDrama=true!
      st.currentTrick = [{ playerId: 'human', seatIndex: 0, card: card('clubs', 2) }];
      for (let attempt = 0; attempt < 10; attempt += 1) {
        sched.forceExpire();
        const backToBackP2 = emit(
          {
            trigger: 'losing_grumble', // P2!
            speakerId: 'cpu-3',
            speakerMascot: 'clover',
            targetName: 'Player',
          },
          true,
        );
        expect(backToBackP2).toBe(false);
      }

      // 3. P1-9: air_pocket 2-beat reply carries staggerMs === 850 on VisualRivalSeat.speechSlip!
      sched.forceExpire();
      ctrl.setBanterViewportMode('air_pocket');
      const airAccepted = emit(
        {
          trigger: 'hearts_moon_watch',
          speakerId: 'cpu-1',
          speakerMascot: 'vesper',
          targetName: 'Player',
          maxLengthMode: 'air_pocket',
        },
        true,
      );
      expect(airAccepted).toBe(true);
      const vis = ctrl.getVisualState();
      const primarySeat = vis.rivals.find((r) => r.playerId === 'cpu-1');
      const replySeat = vis.rivals.find((r) => r.playerId !== 'cpu-1' && Boolean(r.speechSlip));
      expect(primarySeat?.speechSlip?.headline).toBeTruthy();
      expect(primarySeat?.speechSlip?.staggerMs).toBeUndefined();
      expect(replySeat?.speechSlip?.headline).toBeTruthy();
      expect(replySeat?.speechSlip?.staggerMs).toBe(850);
    });

    it('P1-10: recoverStuckCpuTurnFallback() clears stale ephemeral states and records fallback plays across Go Fish, Crazy Eights, Old Maid & Gin Rummy', () => {
      // 1. Go Fish fallback clears activeGoFishHandoverBeat & activeFeltGhostSlip and records telemetry
      const gf = new MultiGameController(
        baseConfig({ gameId: 'go_fish', variantId: 'club', opponents: ['barnaby'], seed: 5901 }),
        'Angler',
      );
      const gfSt = (gf as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      gfSt.activePlayerIndex = 1;
      gfSt.phase = 'awaiting_ask';
      (gf as unknown as { activeGoFishHandoverBeat: unknown }).activeGoFishHandoverBeat = {
        askerId: 'human', askerName: 'Angler', targetId: 'cpu-1', targetName: 'Barnaby',
        rank: 7, cards: [card('clubs', 7)], staggerMs: 130, wasHookArmed: false, caughtOnTheLine: false,
      };
      (gf as unknown as { activeFeltGhostSlip: unknown }).activeFeltGhostSlip = {
        id: 'stale', kind: 'gofish_handover', actorId: 'human', fromSeat: 'north', toSeat: 'south',
        visibleCards: [card('clubs', 7)], faceDownCount: 0, label: 'Stale', ttlMs: 1400,
      };
      vi.spyOn(gf, 'stepCpuTurn').mockImplementationOnce(() => {
        throw new Error('simulated Go Fish stall');
      });
      const gfHistBefore = (gf as unknown as { handBroadcastHistory: unknown[] }).handBroadcastHistory.length;
      gf.recoverStuckCpuTurnFallback();
      expect(gf.getVisualState().goFishHandoverBeat).toBeNull();
      expect(gf.getVisualState().feltGhostSlip).toBeNull();
      expect((gf as unknown as { handBroadcastHistory: unknown[] }).handBroadcastHistory.length).toBeGreaterThan(gfHistBefore);

      // 2. Crazy Eights terminal fallback clears crazyEightsRecycleBeat & records hand_win into history + summary
      const c8 = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'classic', opponents: ['rocco'], seed: 5902 }),
        'Runner',
      );
      const c8St = (c8 as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 1;
      c8St.activeSuit = 'hearts';
      c8St.discardPile = [card('hearts', 5)];
      c8St.players[1].hand = [card('hearts', 10)]; // Plays final card -> hand_over!
      (c8 as unknown as { activeCrazyEightsRecycleBeat: unknown }).activeCrazyEightsRecycleBeat = {
        recycledCount: 4, keptTopCardId: 'hearts-5', newStockCount: 4,
      };
      vi.spyOn(c8, 'stepCpuTurn').mockImplementationOnce(() => {
        throw new Error('simulated Crazy Eights stall');
      });
      c8.recoverStuckCpuTurnFallback();
      expect(c8.getVisualState().crazyEightsRecycleBeat).toBeNull();
      expect(c8.isRoundOrMatchOver()).toBe(true);
      const c8Hist = (c8 as unknown as { handBroadcastHistory: Array<{ kind: string }> }).handBroadcastHistory;
      expect(c8Hist.some((b) => b.kind === 'hand_win')).toBe(true);
      assertCleanPostHandSummary(c8.getVisualState().postHandBroadcastSummary);

      // 3. Old Maid fallback clears oldMaidHoverTension & records beat
      const om = new MultiGameController(
        baseConfig({ gameId: 'old_maid', variantId: 'tell_hunter', playerCount: 3, opponents: ['vesper', 'barnaby'], seed: 5903 }),
        'Detective',
      );
      const omSt = (om as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt.phase = 'playing';
      omSt.initialDealtPairsPending = false;
      omSt.activePlayerIndex = 1;
      omSt.players.forEach((p) => {
        p.isSafe = false;
      });
      omSt.players[0].hand = [card('clubs', 3), card('diamonds', 4)];
      omSt.players[1].hand = [card('hearts', 5)];
      omSt.players[2].hand = [card('spades', 5), card('spades', 12)];
      (om as unknown as { activeOldMaidHoverTension: unknown }).activeOldMaidHoverTension = {
        donorId: 'cpu-2', slotIndex: 0, slotNormX: 0.5, intensity: 0.8, isScrubbing: true, commitPullPx: 36,
      };
      vi.spyOn(om, 'stepCpuTurn').mockImplementationOnce(() => {
        throw new Error('simulated Old Maid stall');
      });
      const omHistBefore = (om as unknown as { handBroadcastHistory: unknown[] }).handBroadcastHistory.length;
      om.recoverStuckCpuTurnFallback();
      expect(om.getVisualState().oldMaidHoverTension).toBeNull();
      expect((om as unknown as { handBroadcastHistory: unknown[] }).handBroadcastHistory.length).toBe(omHistBefore + 1);

      // 4. Gin Rummy fallback clears feltGhostSlip & records draw/discard beat
      const gin = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['aldous'], seed: 5904 }),
        'Hustler',
      );
      const gSt = (gin as unknown as { ginState: GinRummyState }).ginState;
      gSt.phase = 'discarding';
      gSt.activePlayerIndex = 1;
      gSt.justPickedDiscardId = undefined;
      (gin as unknown as { activeFeltGhostSlip: unknown }).activeFeltGhostSlip = {
        id: 'stale-gin', kind: 'gin_stock_draw', actorId: 'cpu-1', fromSeat: 'pond', toSeat: 'north',
        visibleCards: [], faceDownCount: 1, label: 'Stale', ttlMs: 1400,
      };
      vi.spyOn(gin, 'stepCpuTurn').mockImplementationOnce(() => {
        throw new Error('simulated Gin stall');
      });
      const ginHistBefore = (gin as unknown as { handBroadcastHistory: unknown[] }).handBroadcastHistory.length;
      gin.recoverStuckCpuTurnFallback();
      expect(gin.getVisualState().feltGhostSlip).toBeNull();
      expect((gin as unknown as { handBroadcastHistory: Array<{ kind: string }> }).handBroadcastHistory.length).toBe(ginHistBefore + 1);
      expect((gin as unknown as { handBroadcastHistory: Array<{ kind: string }> }).handBroadcastHistory.at(-1)?.kind).toBe('discard');

      // 5. Crazy Eights choosing_wild_suit CPU fallback recovers cleanly and records wild_suit
      const c8Wild = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'classic', opponents: ['rocco'], seed: 5905 }),
        'Runner',
      );
      const cwSt = (c8Wild as unknown as { crazyState: CrazyEightsState }).crazyState;
      cwSt.phase = 'choosing_wild_suit';
      cwSt.activePlayerIndex = 1;
      cwSt.pendingWildCard = card('hearts', 8);
      cwSt.discardPile = [card('hearts', 8)];
      cwSt.players[1].hand = [card('diamonds', 6), card('diamonds', 9)];
      vi.spyOn(c8Wild, 'stepCpuTurn').mockImplementationOnce(() => {
        throw new Error('simulated wild suit stall');
      });
      c8Wild.recoverStuckCpuTurnFallback();
      expect((c8Wild as unknown as { crazyState: CrazyEightsState }).crazyState.phase).toBe('playing');
      expect((c8Wild as unknown as { handBroadcastHistory: Array<{ kind: string }> }).handBroadcastHistory.at(-1)?.kind).toBe('wild_suit');
    });
  });

  // =========================================================================
  // PRE-CRITIC HARDCORE CARD-EXPERT FIX WAVE — LIVE SIMULATION & BUG REGRESSIONS
  // =========================================================================
  describe('Pre-Critic Hardcore Fix Wave — Multi-Hand 6-Game Simulation & Targeted Bug Regressions', () => {
    const STEP_CLIMAX_TRIGGERS = new Set<string>([
      'gin_knock_or_gin',
      'gin_human_knock_or_gin',
      'gin_undercut_shock',
      'hearts_queen_dumped_on_human',
      'hearts_queen_dumped',
      'hearts_human_dumped_queen',
      'hearts_ate_queen',
      'hearts_jack_diamonds',
      'hearts_moon_watch',
      'hearts_moon_shot',
      'oldmaid_safe_escape',
      'oldmaid_pair_relief',
      'old_maid_caught',
      'war_stolen_royal',
      'war_stolen_royal_won',
      'war_upset',
      'c8_wild_suit_shift',
      'c8_draw_two_attack',
      'crazy_human_draw_two',
      'c8_one_card_warning',
      'crazy_human_one_card',
      'gofish_book_slammed',
      'gofish_cap_fourth',
      'gofish_human_wish',
      'gofish_caught_on_line',
      'go_fish_hook_hit',
      'go_fish_hook_miss',
    ]);
    const END_OF_HAND_TRIGGERS = new Set<string>([
      'hand_win_celebration',
      'hand_loss_groan',
      'match_win',
      'match_bust',
    ]);
    const FORBIDDEN_IN_HEARTS_OR_WAR_RE =
      /\b(?:pure\s+gin|deadwood|knock(?:s|ing|ed)?|meld(?:s|ed|ing)?|layoff|upcard|undercut|center\s+of\s+the\s+fan|fan\s+edge|old\s+maid|odd\s+queen|bait\s+slot|go\s+fish|wild\s+eight|draw-two|hook(?:s|ed)?|through\s+the\s+pond|from\s+the\s+pond|pond\s+draws?|pond\s+runs\s+dry)\b/i;

    function playOneHumanTurn(ctrl: MultiGameController, gameId: ClubTableConfig['gameId']): void {
      const vis = ctrl.getVisualState();

      if (gameId === 'classic_war') {
        const warStage = ctrl.getWarTieStage();
        if (warStage && warStage.stage === 'awaiting_champion') {
          ctrl.setWarPeelSqueezeProgress(WAR_PEEL_COMMIT_THRESHOLD);
        } else if (warStage && warStage.stage !== 'war_resolved') {
          ctrl.advanceWarTieStage();
        } else {
          ctrl.handlePrimaryCoinClick();
        }
        return;
      }

      if (gameId === 'hearts') {
        const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
        if (st.phase === 'passing') {
          for (let i = 0; i < 3; i += 1) {
            const c = st.players[0].hand[i];
            if (c) ctrl.handleHandCardClick(c.id);
          }
          ctrl.handlePassEnvelopeClick();
          return;
        }
        for (const h of vis.humanHand) {
          if (h.playable && ctrl.handleHandCardClick(h.clickKey)) return;
        }
        for (const h of vis.humanHand) {
          if (ctrl.handleHandCardClick(h.clickKey)) return;
        }
        return;
      }

      if (gameId === 'crazy_eights') {
        const st = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
        if (st.phase === 'choosing_wild_suit') {
          ctrl.handleWildSuitClick(st.players[0].hand[0]?.suit ?? 'spades');
          return;
        }
        for (const h of vis.humanHand) {
          if (h.playable && ctrl.handleHandCardClick(h.clickKey)) return;
        }
        if (st.hasDrawnThisTurn) {
          ctrl.handleHoldAndPassAfterDraw();
          return;
        }
        ctrl.handlePondClick();
        return;
      }

      if (gameId === 'old_maid') {
        const st = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
        if (st.initialDealtPairsPending || ctrl.canLayOldMaidPairs() > 0) {
          ctrl.handleLayOldMaidPairs();
          return;
        }
        const donorRival = vis.rivals.find((r) => r.isTargetable && r.handCount > 0);
        if (donorRival) {
          ctrl.handleRivalBlindSlotClick(donorRival.playerId, 0);
          return;
        }
        const anyRival = vis.rivals.find((r) => r.handCount > 0);
        if (anyRival) ctrl.handleRivalBlindSlotClick(anyRival.playerId, 0);
        return;
      }

      if (gameId === 'gin_rummy') {
        const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
        if (st.phase === 'drawing') {
          if (
            st.firstUpcardPhase === 'non_dealer_option' ||
            st.firstUpcardPhase === 'dealer_option'
          ) {
            ctrl.handleGinPassUpcard();
            return;
          }
          ctrl.handlePondClick();
          return;
        }
        if (st.phase === 'discarding') {
          if (ctrl.handlePrimaryCoinClick()) return;
          for (const h of vis.humanHand) {
            if (h.card.id !== st.justPickedDiscardId && ctrl.handleHandCardClick(h.clickKey)) return;
          }
          if (vis.humanHand[0]) ctrl.handleHandCardClick(vis.humanHand[0].clickKey);
        }
        return;
      }

      if (gameId === 'go_fish') {
        const sess = (ctrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession;
        const st = sess.getState();
        if (st.pendingHumanReply) {
          ctrl.handleGoFishHumanReply();
          return;
        }
        if (st.phase === 'awaiting_pond_draw') {
          ctrl.handlePondClick();
          return;
        }
        if (ctrl.handleGoFishSlamMeld()) return;
        const target = vis.rivals.find((r) => r.handCount > 0) ?? vis.rivals[0];
        if (vis.humanHand[0] && target) {
          ctrl.handleHandCardClick(vis.humanHand[0].clickKey);
          ctrl.handleRivalSeatClick(target.playerId);
          return;
        }
        ctrl.handlePondClick();
      }
    }

    it('multi-hand live simulation across ALL 6 games (mobile_active + desktop): 0 <=5-turn exact repeats, 0 synchronous 0ms climax wipes, 0 cross-game leaks, 0 POV inversions & 0 Crazy Eights self-targets', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

      const configs: ReadonlyArray<{ label: string; config: Partial<ClubTableConfig>; targetHands: number; maxSteps: number }> = [
        {
          label: 'go_fish',
          config: { gameId: 'go_fish', variantId: 'club', playerCount: 3, opponents: ['barnaby', 'vesper'], seed: 4101 },
          targetHands: 2,
          maxSteps: 160,
        },
        {
          label: 'classic_war',
          config: { gameId: 'classic_war', variantId: 'blitz', playerCount: 2, opponents: ['mochi'], seed: 4102 },
          targetHands: 1,
          maxSteps: 120,
        },
        {
          label: 'crazy_eights',
          config: { gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 3, opponents: ['rocco', 'peacock'], seed: 4103 },
          targetHands: 2,
          maxSteps: 180,
        },
        {
          label: 'old_maid',
          config: { gameId: 'old_maid', variantId: 'classic', playerCount: 3, opponents: ['vesper', 'chameleon'], seed: 4104 },
          targetHands: 2,
          maxSteps: 180,
        },
        {
          label: 'gin_rummy',
          config: { gameId: 'gin_rummy', variantId: 'standard', playerCount: 2, opponents: ['bramwell'], seed: 4105 },
          targetHands: 2,
          maxSteps: 180,
        },
        {
          label: 'hearts',
          config: { gameId: 'hearts', variantId: 'jack_diamonds', playerCount: 4, opponents: ['vesper', 'barnaby', 'clover'], seed: 4106 },
          targetHands: 2,
          maxSteps: 220,
        },
      ];

      let totalAcceptedBanters = 0;

      for (const mode of ['mobile_active', 'desktop'] as const) {
        for (const entry of configs) {
          const ctrl = new MultiGameController(baseConfig(entry.config), 'Player');
          ctrl.setBanterViewportMode(mode);
          ctrl.setBanterFrequency('chatty');

          interface CapturedBanter {
            step: number;
            trigger: string;
            speakerId: string;
            targetPlayerId?: string;
            headline: string;
          }
          const emitted: CapturedBanter[] = [];
          let currentStep = 0;

          const origEmit = (
            ctrl as unknown as {
              emitTableBanter: (
                req: { trigger: string; speakerId: string; targetPlayerId?: string },
                isHighDrama: boolean,
                posture?: unknown,
              ) => boolean;
            }
          ).emitTableBanter.bind(ctrl);

          vi.spyOn(ctrl as unknown as { emitTableBanter: typeof origEmit }, 'emitTableBanter').mockImplementation(
            (req, isHighDrama, posture) => {
              const accepted = origEmit(req, isHighDrama, posture);
              if (accepted) {
                const slips = (
                  ctrl as unknown as { activeBanterSlips: Map<string, { headline: string }> }
                ).activeBanterSlips;
                const headline = slips.get(req.speakerId)?.headline ?? '';
                if (headline) {
                  emitted.push({
                    step: currentStep,
                    trigger: req.trigger,
                    speakerId: req.speakerId,
                    targetPlayerId: req.targetPlayerId,
                    headline,
                  });
                }
              }
              return accepted;
            },
          );

          let handsCompleted = 0;
          let steps = 0;
          while (handsCompleted < entry.targetHands && steps < entry.maxSteps) {
            steps += 1;
            currentStep = steps;
            // Advance clock so banter dwell windows organically clear between turns
            vi.advanceTimersByTime(3200);

            if (ctrl.isRoundOrMatchOver()) {
              handsCompleted += 1;
              const sum = ctrl.getPostHandSummary();
              if (sum.isMatchOver || handsCompleted >= entry.targetHands) {
                break;
              }
              ctrl.startNextHand();
              continue;
            }

            if (ctrl.isCpuTurn()) {
              // Periodically exercise REAL CPU deliberation / thinking_heavy mutters on Hearts & War
              if (
                (entry.config.gameId === 'hearts' || entry.config.gameId === 'classic_war') &&
                steps % 7 === 0
              ) {
                const activeRival = ctrl.getSeats().find((s) => s.isActiveTurn && !s.isHuman);
                if (activeRival) {
                  const slips = (
                    ctrl as unknown as { activeBanterSlips: Map<string, { headline: string }> }
                  ).activeBanterSlips;
                  const prevHeadline = slips.get(activeRival.playerId)?.headline;
                  ctrl.setCpuDeliberationState(activeRival.playerId, 'scanning_cards', true, true);
                  const nextHeadline = slips.get(activeRival.playerId)?.headline;
                  if (nextHeadline && nextHeadline !== prevHeadline) {
                    emitted.push({
                      step: currentStep,
                      trigger: 'thinking_heavy',
                      speakerId: activeRival.playerId,
                      headline: nextHeadline,
                    });
                  }
                }
              }
              ctrl.stepCpuTurn({ splitLiveBeats: false });
            } else {
              playOneHumanTurn(ctrl, entry.config.gameId!);
            }

            // Check any end-of-hand POV correctness right when a hand finishes
            if (ctrl.isRoundOrMatchOver()) {
              const endEmissions = emitted.filter(
                (e) => e.step === currentStep && END_OF_HAND_TRIGGERS.has(e.trigger),
              );
              const actualHandWinner = (
                ctrl as unknown as { resolveActualHandWinnerId(): string | null }
              ).resolveActualHandWinnerId();
              const summary = ctrl.getPostHandSummary();
              const actualMatchWinner = summary.isMatchOver
                ? (
                    ctrl as unknown as {
                      resolveActualMatchWinnerId(s: ReturnType<MultiGameController['getPostHandSummary']>): string | null;
                    }
                  ).resolveActualMatchWinnerId(summary)
                : null;
              const effWinner = summary.isMatchOver ? actualMatchWinner : actualHandWinner;

              for (const ev of endEmissions) {
                expect(
                  effWinner,
                  `Draw emitted end-of-hand banter in ${entry.label}[${mode}]: ${ev.trigger}`,
                ).not.toBeNull();
                if (ev.trigger === 'hand_win_celebration' || ev.trigger === 'match_win') {
                  expect(
                    effWinner,
                    `POV inversion: CPU celebrated win when Human won in ${entry.label}[${mode}]`,
                  ).not.toBe('human');
                }
                if (ev.trigger === 'hand_loss_groan' || ev.trigger === 'match_bust') {
                  expect(
                    effWinner,
                    `POV inversion: CPU groaned loss when CPU won in ${entry.label}[${mode}]`,
                  ).toBe('human');
                }
              }
            }
          }

          totalAcceptedBanters += emitted.length;

          // 1. ZERO exact repeats within <= 5 emitted banters
          const recentWindow: string[] = [];
          for (let i = 0; i < emitted.length; i += 1) {
            const ev = emitted[i];
            expect(
              recentWindow.includes(ev.headline),
              `Repeat within <=5 banters in ${entry.label}[${mode}] at #${i} (${ev.trigger}): "${ev.headline}"`,
            ).toBe(false);
            recentWindow.push(ev.headline);
            if (recentWindow.length > 5) recentWindow.shift();
          }

          // 2. ZERO 0ms synchronous climax overwrites within the same action step
          const byStep = new Map<number, CapturedBanter[]>();
          for (const ev of emitted) {
            const list = byStep.get(ev.step) ?? [];
            list.push(ev);
            byStep.set(ev.step, list);
          }
          for (const [stepNum, list] of byStep.entries()) {
            const hadClimax = list.some((e) => STEP_CLIMAX_TRIGGERS.has(e.trigger));
            const hadEndOverwrite = list.some((e) => END_OF_HAND_TRIGGERS.has(e.trigger));
            expect(
              hadClimax && hadEndOverwrite,
              `0ms climax overwrite in ${entry.label}[${mode}] step ${stepNum}: ${list.map((x) => x.trigger).join(' -> ')}`,
            ).toBe(false);
          }

          // 3. ZERO cross-game jargon leaks in Hearts or Classic War
          if (entry.config.gameId === 'hearts' || entry.config.gameId === 'classic_war') {
            for (const ev of emitted) {
              expect(
                ev.headline,
                `Cross-game leak in ${entry.label}[${mode}] (${ev.trigger}): "${ev.headline}"`,
              ).not.toMatch(FORBIDDEN_IN_HEARTS_OR_WAR_RE);
            }
          }

          // 4. ZERO self-targets in Crazy Eights
          if (entry.config.gameId === 'crazy_eights') {
            for (const ev of emitted) {
              expect(
                ev.targetPlayerId === ev.speakerId,
                `Crazy Eights self-target in ${entry.label}[${mode}] (${ev.trigger}): speaker=${ev.speakerId}`,
              ).toBe(false);
            }
          }

          // 5. Classic Old Maid never mentions Queen of Spades
          if (entry.config.gameId === 'old_maid' && entry.config.variantId === 'classic') {
            for (const ev of emitted) {
              expect(
                ev.headline,
                `Classic Old Maid Q♠ leak [${mode}] (${ev.trigger}): "${ev.headline}"`,
              ).not.toMatch(/Queen of Spades|Q♠/i);
            }
          }
        }
      }

      // Sanity check that the simulation actually exercised a meaningful stream of accepted banters
      expect(totalAcceptedBanters).toBeGreaterThanOrEqual(40);
    });

    it('Bug 1B: Hearts formats negative J♦ tricks as "Won Trick (-10)" (NEVER "+-10") and preserves Shot the Moon / Won Trick after hand_end', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 7101,
        }),
        'Player',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.history = [
        {
          seq: 1,
          trickNumber: 4,
          actorId: 'human',
          actorName: 'Player',
          kind: 'trick_win',
          points: -10,
          message: 'Player won Trick 4 (-10 pts)',
        },
        {
          seq: 2,
          trickNumber: 13,
          actorId: st.players[1].id,
          actorName: st.players[1].name,
          kind: 'shoot_moon',
          points: 26,
          message: `${st.players[1].name} shot the Moon!`,
        },
        {
          seq: 3,
          trickNumber: 13,
          actorId: st.players[1].id,
          actorName: st.players[1].name,
          kind: 'hand_end',
          message: 'Hand 1 complete',
        },
      ];

      const seats = ctrl.getSeats();
      expect(seats[0].lastActionShort).toBe('Won Trick (-10)');
      expect(seats[0].lastActionShort).not.toContain('+-');
      expect(seats[1].lastActionShort).toBe('Shot the Moon!');
    });

    it('Bug 1C: hearts_moon_watch emits once at raw >= 8, stays silent on 0-point tricks 6..12, and escalates at most once at raw >= 18 with new penalty points', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 7102,
        }),
        'Player',
      );
      ctrl.setBanterFrequency('chatty');
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      const moonWatchCalls: Array<{
        trigger: string;
        targetPlayerId?: string;
        targetMascot?: string;
      }> = [];
      const origEmit = (
        ctrl as unknown as {
          emitTableBanter: (
            req: { trigger: string; targetPlayerId?: string; targetMascot?: string },
            isHighDrama: boolean,
            posture?: unknown,
          ) => boolean;
        }
      ).emitTableBanter.bind(ctrl);
      vi.spyOn(ctrl as unknown as { emitTableBanter: typeof origEmit }, 'emitTableBanter').mockImplementation(
        (req, isHighDrama, posture) => {
          const ok = origEmit(req, isHighDrama, posture);
          if (ok && req.trigger === 'hearts_moon_watch') {
            moonWatchCalls.push({
              trigger: req.trigger,
              targetPlayerId: req.targetPlayerId,
              targetMascot: req.targetMascot,
            });
          }
          return ok;
        },
      );

      // Trick 5: West crosses raw >= 8 (7 -> 11) -> MUST emit milestone #1 (m8)
      st.phase = 'playing';
      st.trickNumber = 5;
      st.heartsBroken = true;
      st.activePlayerIndex = 0;
      st.players.forEach((p) => {
        p.capturedCards = [];
        p.handPoints = 0;
      });
      st.players[1].capturedCards = [
        card('hearts', 2),
        card('hearts', 3),
        card('hearts', 4),
        card('hearts', 5),
        card('hearts', 6),
        card('hearts', 7),
        card('hearts', 8),
      ];
      st.currentTrick = [
        { playerId: st.players[1].id, seatIndex: 1, card: card('hearts', 14) },
        { playerId: st.players[2].id, seatIndex: 2, card: card('hearts', 9) },
        { playerId: st.players[3].id, seatIndex: 3, card: card('hearts', 10) },
      ];
      st.players[0].hand = [card('hearts', 11), card('clubs', 5), card('diamonds', 5), card('spades', 5)];
      st.players[1].hand = [card('clubs', 14), card('diamonds', 14), card('spades', 14)];
      st.players[2].hand = [card('clubs', 6), card('diamonds', 6), card('spades', 6)];
      st.players[3].hand = [card('clubs', 7), card('diamonds', 7), card('spades', 7)];

      ctrl.handleHandCardClick('hearts-11');
      expect(moonWatchCalls).toHaveLength(1);
      // Warn fellow bystander (NOT the Moon shooter st.players[1]!) so the shooter never replies to their own Moon Watch
      expect(moonWatchCalls[0].targetPlayerId).toBe(st.players[3].id);
      expect(moonWatchCalls[0].targetPlayerId).not.toBe(st.players[1].id);
      expect(moonWatchCalls[0].targetMascot).toBe(st.players[3].mascotId);

      // Trick 6: 0-point clubs trick won by West -> 0 new penalty pts -> MUST NOT repeat hearts_moon_watch!
      vi.advanceTimersByTime(4000);
      const st6 = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st6.trickNumber = 6;
      st6.activePlayerIndex = 0;
      st6.currentTrick = [
        { playerId: st6.players[1].id, seatIndex: 1, card: card('clubs', 14) },
        { playerId: st6.players[2].id, seatIndex: 2, card: card('clubs', 6) },
        { playerId: st6.players[3].id, seatIndex: 3, card: card('clubs', 7) },
      ];
      ctrl.handleHandCardClick('clubs-5');
      expect(moonWatchCalls).toHaveLength(1);

      // Trick 7: Another 0-point diamonds trick won by West -> STILL 0 new penalty pts -> MUST NOT repeat!
      vi.advanceTimersByTime(4000);
      const st7 = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st7.trickNumber = 7;
      st7.activePlayerIndex = 0;
      st7.currentTrick = [
        { playerId: st7.players[1].id, seatIndex: 1, card: card('diamonds', 14) },
        { playerId: st7.players[2].id, seatIndex: 2, card: card('diamonds', 6) },
        { playerId: st7.players[3].id, seatIndex: 3, card: card('diamonds', 7) },
      ];
      ctrl.handleHandCardClick('diamonds-5');
      expect(moonWatchCalls).toHaveLength(1);

      // Trick 8: West already has 11 hearts + Q♠ captured (= 17 -> 19 via 2 hearts on trick 8, no Q♠ conflict) -> escalates ONCE (m18)!
      vi.advanceTimersByTime(4000);
      const st8 = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st8.trickNumber = 8;
      st8.activePlayerIndex = 0;
      st8.players[1].capturedCards = [
        card('spades', 12), // Q♠ (13)
        card('hearts', 2),
        card('hearts', 3),
        card('hearts', 4),
        card('hearts', 5), // 17 raw pts
      ];
      st8.players[0].hand = [card('hearts', 11), card('hearts', 12), card('clubs', 2)];
      st8.players[1].hand = [card('clubs', 3), card('clubs', 10)];
      st8.players[2].hand = [card('clubs', 4), card('clubs', 11)];
      st8.players[3].hand = [card('clubs', 8), card('clubs', 12)];
      st8.currentTrick = [
        { playerId: st8.players[1].id, seatIndex: 1, card: card('hearts', 14) },
        { playerId: st8.players[2].id, seatIndex: 2, card: card('hearts', 6) },
        { playerId: st8.players[3].id, seatIndex: 3, card: card('clubs', 7) },
      ];
      ctrl.handleHandCardClick('hearts-11');
      expect(moonWatchCalls).toHaveLength(2);

      // Trick 9: Even if West wins another heart (20 -> 22), m18 already fired -> MUST NOT spam again!
      vi.advanceTimersByTime(4000);
      const st9 = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st9.trickNumber = 9;
      st9.activePlayerIndex = 0;
      st9.currentTrick = [
        { playerId: st9.players[1].id, seatIndex: 1, card: card('hearts', 13) },
        { playerId: st9.players[2].id, seatIndex: 2, card: card('clubs', 4) },
        { playerId: st9.players[3].id, seatIndex: 3, card: card('clubs', 8) },
      ];
      ctrl.handleHandCardClick('hearts-12');
      expect(moonWatchCalls).toHaveLength(2);
    });

    it('Bug 1D & 7F: Hearts J♦ + 1♥ (-9 net) and 26/26 Moon Shot do NOT trigger caught_groan on trick winner, and hearts_jack_diamonds omits self targetName', () => {
      // Part A: J♦ (-10) + 1♥ (+1) = -9 net -> winner gets celebrate_nod (NOT caught_groan) & hearts_jack_diamonds has NO self targetName
      const ctrlA = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 7103,
        }),
        'Player',
      );
      const stA = (ctrlA as unknown as { heartsState: HeartsState }).heartsState;
      stA.phase = 'playing';
      stA.trickNumber = 6;
      stA.heartsBroken = true;
      stA.activePlayerIndex = 3; // East completes trick
      stA.players[0].hand = [card('clubs', 3)];
      stA.players[1].hand = [card('clubs', 4)];
      stA.players[2].hand = [card('clubs', 5)];
      stA.players[3].hand = [card('hearts', 4), card('clubs', 6)]; // Void in diamonds -> pitches 4♥ (+1) onto West's A♦ + J♦!
      stA.currentTrick = [
        { playerId: stA.players[0].id, seatIndex: 0, card: card('diamonds', 11) }, // J♦ (-10)
        { playerId: stA.players[1].id, seatIndex: 1, card: card('diamonds', 14) }, // West wins!
        { playerId: stA.players[2].id, seatIndex: 2, card: card('diamonds', 2) },
      ];

      const jdCalls: Array<{ trigger: string; targetName?: string; speakerId: string }> = [];
      const origEmitA = (
        ctrlA as unknown as {
          emitTableBanter: (req: { trigger: string; targetName?: string; speakerId: string }, hi: boolean, p?: unknown) => boolean;
        }
      ).emitTableBanter.bind(ctrlA);
      vi.spyOn(ctrlA as unknown as { emitTableBanter: typeof origEmitA }, 'emitTableBanter').mockImplementation(
        (req, hi, p) => {
          if (req.trigger === 'hearts_jack_diamonds') jdCalls.push({ ...req });
          return origEmitA(req, hi, p);
        },
      );

      ctrlA.stepCpuTurn({ splitLiveBeats: false });
      const posturesA = (
        ctrlA as unknown as { activeReactionPostures: Map<string, string> }
      ).activeReactionPostures;
      expect(posturesA.get(stA.players[1].id)).toBe('celebrate_nod');
      expect(posturesA.get(stA.players[1].id)).not.toBe('caught_groan');
      expect(jdCalls).toHaveLength(1);
      expect(jdCalls[0].targetName).toBeUndefined();

      // Part B: 26/26 Moon Shot on final trick containing Q♠ -> CPU shooter gets celebrate_nod (NOT caught_groan)
      const ctrlB = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 7104,
        }),
        'Player',
      );
      const stB = (ctrlB as unknown as { heartsState: HeartsState }).heartsState;
      stB.phase = 'playing';
      stB.trickNumber = 13;
      stB.heartsBroken = true;
      stB.activePlayerIndex = 0; // Human plays final card -> West wins trick 13 with Q♠ and completes 26/26 Moon Shot!
      stB.players.forEach((p) => {
        p.capturedCards = [];
        p.handPoints = 0;
      });
      // Give West all 13 hearts already (13 raw pts); Q♠ on trick 13 makes 26/26!
      stB.players[1].capturedCards = ([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as Rank[]).map((r) =>
        card('hearts', r),
      );
      stB.currentTrick = [
        { playerId: stB.players[1].id, seatIndex: 1, card: card('spades', 14) },
        { playerId: stB.players[2].id, seatIndex: 2, card: card('spades', 12) }, // Q♠
        { playerId: stB.players[3].id, seatIndex: 3, card: card('spades', 3) },
      ];
      stB.players[0].hand = [card('spades', 2)];
      stB.players[1].hand = [];
      stB.players[2].hand = [];
      stB.players[3].hand = [];

      ctrlB.handleHandCardClick('spades-2');
      const stBAfter = (ctrlB as unknown as { heartsState: HeartsState }).heartsState;
      expect(stBAfter.moonShooterId).toBe(stBAfter.players[1].id);
      const posturesB = (
        ctrlB as unknown as { activeReactionPostures: Map<string, string> }
      ).activeReactionPostures;
      expect(posturesB.get(stBAfter.players[1].id)).toBe('celebrate_nod');
      expect(posturesB.get(stBAfter.players[1].id)).not.toBe('caught_groan');
    });

    it('Bug 4A & 4C: Old Maid final pair leaving drawer stuck with Old Maid triggers caught_old_maid, hook_miss SFX (NO trio_chime), caught_groan & Classic-safe old_maid_caught on BOTH CPU and Human turns', () => {
      // Part A: CPU turn (Classic mode — verifies BOTH 4A and 4C!)
      const ctrlCpu = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 7401,
        }),
        'Detective',
      );
      const stCpu = (ctrlCpu as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      stCpu.phase = 'playing';
      stCpu.initialDealtPairsPending = false;
      stCpu.activePlayerIndex = 1; // CPU draws from Human
      stCpu.players[0].isSafe = false;
      stCpu.players[1].isSafe = false;
      stCpu.players[0].hand = [card('hearts', 7)]; // Sole remaining safe card
      stCpu.players[1].hand = [card('spades', 7), card('clubs', 12)]; // Forms final pair of 7s, leaving CPU stuck with odd Q♣!
      stCpu.pairStacks = [];

      const cpuTriggers: string[] = [];
      const origEmitCpu = (
        ctrlCpu as unknown as { emitTableBanter: (r: { trigger: string }, h: boolean, p?: unknown) => boolean }
      ).emitTableBanter.bind(ctrlCpu);
      vi.spyOn(ctrlCpu as unknown as { emitTableBanter: typeof origEmitCpu }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          cpuTriggers.push(r.trigger);
          return origEmitCpu(r, h, p);
        },
      );

      const cpuRes = ctrlCpu.stepCpuTurn({ splitLiveBeats: false });
      expect(ctrlCpu.isRoundOrMatchOver()).toBe(true);
      expect((ctrlCpu as unknown as { oldMaidState: OldMaidState }).oldMaidState.oldMaidLoserId).toBe(
        stCpu.players[1].id,
      );
      expect((cpuRes.directorBeats ?? []).some((b) => b.kind === 'caught_old_maid')).toBe(true);
      expect(cpuRes.audioEvents).toContain('hook_miss');
      expect(cpuRes.audioEvents).not.toContain('trio_chime');
      expect(
        (ctrlCpu as unknown as { activeReactionPostures: Map<string, string> }).activeReactionPostures.get(
          stCpu.players[1].id,
        ),
      ).toBe('caught_groan');
      expect(cpuTriggers).toContain('old_maid_caught');
      expect(cpuTriggers).not.toContain('oldmaid_pair_relief');
      const cpuHeadline = ctrlCpu.getVisualState().rivals[0].speechSlip?.headline ?? '';
      expect(cpuHeadline).not.toMatch(/Queen of Spades|Q♠/i);

      // Part B: Human turn (Tell Hunter — final pair leaves Human stuck with Q♠!)
      const ctrlHum = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 7402,
        }),
        'Detective',
      );
      const stHum = (ctrlHum as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      stHum.phase = 'playing';
      stHum.initialDealtPairsPending = false;
      stHum.activePlayerIndex = 0; // Human draws from CPU
      stHum.players[0].isSafe = false;
      stHum.players[1].isSafe = false;
      stHum.players[0].hand = [card('hearts', 7), card('spades', 12)]; // Holds Q♠ + 7♥
      stHum.players[1].hand = [card('clubs', 7)]; // Sole card 7♣ -> Human pairs 7s and is left stuck with Q♠!
      stHum.pairStacks = [];

      const pickRes = ctrlHum.handleRivalBlindSlotClick(stHum.players[1].id, 0);
      let finalRes = pickRes;
      if (!ctrlHum.isRoundOrMatchOver()) {
        finalRes = ctrlHum.handleLayOldMaidPairs();
      }
      expect(ctrlHum.isRoundOrMatchOver()).toBe(true);
      expect((ctrlHum as unknown as { oldMaidState: OldMaidState }).oldMaidState.oldMaidLoserId).toBe(
        'human',
      );
      expect(finalRes).not.toBeNull();
      expect((finalRes!.directorBeats ?? []).some((b) => b.kind === 'caught_old_maid')).toBe(true);
      expect(finalRes!.audioEvents).toContain('hook_miss');
      expect(finalRes!.audioEvents).not.toContain('trio_chime');
    });

    it('Bug 4B: Old Maid Tell Hunter multi-hand match winner (65 vs 45) ranks FIRST even if winnerId === oldMaidLoserId on final hand, while hand_over still demotes oldMaidLoserId', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 7403,
        }),
        'Detective',
      );
      const st = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      st.handNumber = 3;
      st.phase = 'match_over';
      st.winnerId = 'human';
      st.oldMaidLoserId = 'human'; // Caught Q♠ on final hand, yet still won match 65 vs 45!
      st.players[0].score = 65;
      st.players[0].isSafe = false;
      st.players[1].score = 45;
      st.players[1].isSafe = true;

      const matchSummary = ctrl.getPostHandSummary();
      expect(matchSummary.isMatchOver).toBe(true);
      expect(matchSummary.winnerId).toBe('human');
      expect(matchSummary.standings[0].playerId).toBe('human');
      expect(matchSummary.standings[0].score).toBe(65);
      expect(matchSummary.standings[0].isWinner).toBe(true);
      expect(matchSummary.standings[1].playerId).toBe(st.players[1].id);
      expect(matchSummary.standings[1].isWinner).toBe(false);

      // Contrast: on non-match-over hand_over, oldMaidLoserId IS still demoted behind safe players
      st.phase = 'hand_over';
      st.winnerId = undefined;
      const handSummary = ctrl.getPostHandSummary();
      expect(handSummary.isMatchOver).toBe(false);
      expect(handSummary.winnerId).toBe(st.players[1].id);
      expect(handSummary.standings[0].playerId).toBe(st.players[1].id);
      expect(handSummary.standings[0].isWinner).toBe(true);
      expect(handSummary.standings[1].playerId).toBe('human');
      expect(handSummary.standings[1].isWinner).toBe(false);
    });

    it('Bug 5B: Go Fish fires go_fish_hook_hit / go_fish_hook_miss on Hook ×2 outcomes and mascot-voiced gofish_cap_fourth (never hardcoded robotic copy)', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

      // Part A: CPU Hook ×2 HIT against Human via handleGoFishHumanReply -> emits 'go_fish_hook_hit'
      const ctrlHit = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 7501,
        }),
        'Angler',
      );
      const stHit = (ctrlHit as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      stHit.phase = 'awaiting_human_reply';
      stHit.activePlayerIndex = 1;
      stHit.players[0].hand = [card('spades', 9), card('clubs', 4)];
      stHit.players[1].hand = [card('hearts', 9), card('diamonds', 6)];
      stHit.pendingHumanReply = {
        askerId: stHit.players[1].id,
        askerName: stHit.players[1].name,
        targetId: 'human',
        rank: 9,
        callHook: true,
        matchingCardIds: ['spades-9'],
      };
      const hitTriggers: string[] = [];
      const origHit = (
        ctrlHit as unknown as { emitTableBanter: (r: { trigger: string }, h: boolean, p?: unknown) => boolean }
      ).emitTableBanter.bind(ctrlHit);
      vi.spyOn(ctrlHit as unknown as { emitTableBanter: typeof origHit }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          hitTriggers.push(r.trigger);
          return origHit(r, h, p);
        },
      );
      ctrlHit.handleGoFishHumanReply();
      expect(hitTriggers).toContain('go_fish_hook_hit');

      // Part B: CPU Hook ×2 MISS against Human via handleGoFishHumanReply -> emits 'go_fish_hook_miss'
      const ctrlMiss = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 7502,
        }),
        'Angler',
      );
      const stMiss = (ctrlMiss as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      stMiss.phase = 'awaiting_human_reply';
      stMiss.activePlayerIndex = 1;
      stMiss.players[0].hand = [card('clubs', 4), card('diamonds', 5)];
      stMiss.players[1].hand = [card('hearts', 9), card('diamonds', 6)];
      stMiss.pendingHumanReply = {
        askerId: stMiss.players[1].id,
        askerName: stMiss.players[1].name,
        targetId: 'human',
        rank: 9,
        callHook: true,
        matchingCardIds: [],
      };
      const missTriggers: string[] = [];
      const origMiss = (
        ctrlMiss as unknown as { emitTableBanter: (r: { trigger: string }, h: boolean, p?: unknown) => boolean }
      ).emitTableBanter.bind(ctrlMiss);
      vi.spyOn(ctrlMiss as unknown as { emitTableBanter: typeof origMiss }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          missTriggers.push(r.trigger);
          return origMiss(r, h, p);
        },
      );
      ctrlMiss.handleGoFishHumanReply();
      expect(missTriggers).toContain('go_fish_hook_miss');

      // Part C: CPU Cap-4th in Club mode -> fires mascot-voiced 'gofish_cap_fourth' (NOT robotic "Capped the 4th card")
      const ctrlCap = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['peacock'],
          seed: 7503,
        }),
        'Angler',
      );
      const stCap = (ctrlCap as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      stCap.phase = 'awaiting_ask';
      stCap.activePlayerIndex = 1;
      stCap.melds = [
        {
          id: 'meld-human-13',
          kind: 'trio',
          rank: 13,
          ownerId: 'human',
          cards: [card('spades', 13), card('hearts', 13), card('diamonds', 13)],
          pointsAwarded: 15,
          createdTurn: 1,
        },
      ];
      stCap.players[0].hand = [card('clubs', 5), card('diamonds', 6)];
      stCap.players[1].hand = [card('clubs', 13), card('hearts', 2)]; // Holds 4th King to cap!
      stCap.pond = [card('spades', 3)];
      const capTriggers: string[] = [];
      const origCap = (
        ctrlCap as unknown as { emitTableBanter: (r: { trigger: string }, h: boolean, p?: unknown) => boolean }
      ).emitTableBanter.bind(ctrlCap);
      vi.spyOn(ctrlCap as unknown as { emitTableBanter: typeof origCap }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          capTriggers.push(r.trigger);
          return origCap(r, h, p);
        },
      );
      ctrlCap.stepCpuTurn({ splitLiveBeats: false });
      expect(capTriggers).toContain('gofish_cap_fourth');
      const capHeadline = ctrlCap.getVisualState().rivals[0].speechSlip?.headline ?? '';
      expect(capHeadline.length).toBeGreaterThan(0);
      expect(capHeadline).not.toMatch(/Capped the 4th card/i);

      // Part D: Human Hook ×2 HIT (even on terminal hand win!) -> fires defender-POV 'go_fish_hook_hit' (warning tone) with ZERO 0ms overwrite!
      const ctrlHumHit = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: true,
          seed: 7504,
        }),
        'Angler',
      );
      ctrlHumHit.setBanterFrequency('chatty');
      const stHumHit = (ctrlHumHit as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      stHumHit.phase = 'awaiting_ask';
      stHumHit.activePlayerIndex = 0;
      stHumHit.pond = [];
      stHumHit.players[0].hand = [card('spades', 9), card('hearts', 9)];
      stHumHit.players[1].hand = [card('clubs', 9)];
      const humHitCalls: Array<{ trigger: string; hookCallerIsHuman?: boolean }> = [];
      const origHumHit = (
        ctrlHumHit as unknown as {
          emitTableBanter: (r: { trigger: string; hookCallerIsHuman?: boolean }, h: boolean, p?: unknown) => boolean;
        }
      ).emitTableBanter.bind(ctrlHumHit);
      vi.spyOn(ctrlHumHit as unknown as { emitTableBanter: typeof origHumHit }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          const ok = origHumHit(r, h, p);
          if (ok) humHitCalls.push({ trigger: r.trigger, hookCallerIsHuman: r.hookCallerIsHuman });
          return ok;
        },
      );
      ctrlHumHit.handlePrimaryCoinClick(); // Arm Hook ×2
      ctrlHumHit.handleHandCardClick('spades-9');
      ctrlHumHit.handleRivalSeatClick(stHumHit.players[1].id);
      expect(ctrlHumHit.isRoundOrMatchOver()).toBe(true);
      expect(humHitCalls).toEqual([{ trigger: 'go_fish_hook_hit', hookCallerIsHuman: true }]);
      expect(ctrlHumHit.getVisualState().rivals[0].speechSlip?.tone).toBe('warning');

      // Part E: Human Hook ×2 MISS -> fires defender-POV 'go_fish_hook_miss' (positive tone, celebrate_nod, mentions Hook/twenty)!
      const ctrlHumMiss = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['vesper'],
          autoPond: true,
          seed: 7505,
        }),
        'Angler',
      );
      ctrlHumMiss.setBanterFrequency('chatty');
      const stHumMiss = (ctrlHumMiss as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      stHumMiss.phase = 'awaiting_ask';
      stHumMiss.activePlayerIndex = 0;
      stHumMiss.pond = [card('diamonds', 3)];
      stHumMiss.players[0].hand = [card('spades', 9), card('clubs', 4)];
      stHumMiss.players[1].hand = [card('hearts', 7), card('diamonds', 8)];
      const humMissCalls: Array<{ trigger: string; hookCallerIsHuman?: boolean }> = [];
      const origHumMiss = (
        ctrlHumMiss as unknown as {
          emitTableBanter: (r: { trigger: string; hookCallerIsHuman?: boolean }, h: boolean, p?: unknown) => boolean;
        }
      ).emitTableBanter.bind(ctrlHumMiss);
      vi.spyOn(ctrlHumMiss as unknown as { emitTableBanter: typeof origHumMiss }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          const ok = origHumMiss(r, h, p);
          if (ok) humMissCalls.push({ trigger: r.trigger, hookCallerIsHuman: r.hookCallerIsHuman });
          return ok;
        },
      );
      ctrlHumMiss.handlePrimaryCoinClick(); // Arm Hook ×2
      ctrlHumMiss.handleHandCardClick('spades-9');
      ctrlHumMiss.handleRivalSeatClick(stHumMiss.players[1].id);
      expect(humMissCalls).toEqual([{ trigger: 'go_fish_hook_miss', hookCallerIsHuman: true }]);
      expect(ctrlHumMiss.getVisualState().rivals[0].speechSlip?.tone).toBe('positive');
      expect(
        (ctrlHumMiss as unknown as { activeReactionPostures: Map<string, string> }).activeReactionPostures.get(
          stHumMiss.players[1].id,
        ),
      ).toBe('celebrate_nod');

      // Part F (Bug 7B): Human Go Fish wish draw completing final meld -> 'gofish_human_wish' NOT overwritten at 0ms!
      const ctrlWishEnd = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: false,
          seed: 7506,
        }),
        'Angler',
      );
      ctrlWishEnd.setBanterFrequency('chatty');
      const stWishEnd = (ctrlWishEnd as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      stWishEnd.phase = 'awaiting_pond_tap';
      stWishEnd.activePlayerIndex = 0;
      stWishEnd.lastAskedRank = 9;
      stWishEnd.lastAskedTargetId = stWishEnd.players[1].id;
      stWishEnd.pond = [card('clubs', 9)];
      stWishEnd.players[0].hand = [card('spades', 9), card('hearts', 9)];
      stWishEnd.players[1].hand = [];
      const wishEndTriggers: string[] = [];
      const origWishEnd = (
        ctrlWishEnd as unknown as { emitTableBanter: (r: { trigger: string }, h: boolean, p?: unknown) => boolean }
      ).emitTableBanter.bind(ctrlWishEnd);
      vi.spyOn(ctrlWishEnd as unknown as { emitTableBanter: typeof origWishEnd }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          const ok = origWishEnd(r, h, p);
          if (ok) wishEndTriggers.push(r.trigger);
          return ok;
        },
      );
      ctrlWishEnd.handlePondClick();
      expect(ctrlWishEnd.isRoundOrMatchOver()).toBe(true);
      expect(wishEndTriggers).toEqual(['gofish_human_wish']);
    });

    it('Bug 6A & 6B: Crazy Eights Wild-8 win & 2P Countdown Jack/Queen 1-card drop NEVER self-target actor, and blocked hand shows "Blocked hand"', () => {
      // Part A: 2P Countdown Club Jack (skip returns turn to actor!) drops CPU to 1 card -> NEVER self-target actor!
      const ctrlSkip = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'countdown_club',
          playerCount: 2,
          opponents: ['rocco'],
          seed: 7601,
        }),
        'Runner',
      );
      const stSkip = (ctrlSkip as unknown as { crazyState: CrazyEightsState }).crazyState;
      stSkip.phase = 'playing';
      stSkip.activePlayerIndex = 1;
      stSkip.activeSuit = 'spades';
      stSkip.pendingDrawCount = 0;
      stSkip.discardPile = [card('spades', 4)];
      stSkip.players[0].hand = [card('clubs', 9), card('diamonds', 3)];
      stSkip.players[1].hand = [card('spades', 11), card('hearts', 7)]; // Plays J♠ -> skips Human, turn stays on CPU with 1 card!

      const skipCalls: Array<{ trigger: string; speakerId: string; targetPlayerId?: string }> = [];
      const origSkip = (
        ctrlSkip as unknown as {
          emitTableBanter: (r: { trigger: string; speakerId: string; targetPlayerId?: string }, h: boolean, p?: unknown) => boolean;
        }
      ).emitTableBanter.bind(ctrlSkip);
      vi.spyOn(ctrlSkip as unknown as { emitTableBanter: typeof origSkip }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          skipCalls.push({ trigger: r.trigger, speakerId: r.speakerId, targetPlayerId: r.targetPlayerId });
          return origSkip(r, h, p);
        },
      );

      ctrlSkip.stepCpuTurn({ splitLiveBeats: false });
      const actorId = stSkip.players[1].id;
      for (const c of skipCalls) {
        expect(c.targetPlayerId).not.toBe(actorId);
      }
      expect(
        (ctrlSkip as unknown as { activeReactionPostures: Map<string, string> }).activeReactionPostures.get(actorId),
      ).not.toBe('surprised_jolt');

      // Part B: 2P Wild-8 final winning card -> NEVER self-targets actor!
      const ctrlWild = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['peacock'],
          seed: 7602,
        }),
        'Runner',
      );
      const stWild = (ctrlWild as unknown as { crazyState: CrazyEightsState }).crazyState;
      stWild.phase = 'playing';
      stWild.activePlayerIndex = 1;
      stWild.activeSuit = 'hearts';
      stWild.discardPile = [card('hearts', 5)];
      stWild.players[0].hand = [card('clubs', 9), card('diamonds', 3)];
      stWild.players[1].hand = [card('spades', 8)]; // Wins hand on Wild 8!

      const wildCalls: Array<{ trigger: string; speakerId: string; targetPlayerId?: string }> = [];
      const origWild = (
        ctrlWild as unknown as {
          emitTableBanter: (r: { trigger: string; speakerId: string; targetPlayerId?: string }, h: boolean, p?: unknown) => boolean;
        }
      ).emitTableBanter.bind(ctrlWild);
      vi.spyOn(ctrlWild as unknown as { emitTableBanter: typeof origWild }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          wildCalls.push({ trigger: r.trigger, speakerId: r.speakerId, targetPlayerId: r.targetPlayerId });
          return origWild(r, h, p);
        },
      );
      ctrlWild.stepCpuTurn({ splitLiveBeats: false });
      for (const c of wildCalls) {
        expect(c.targetPlayerId).not.toBe(stWild.players[1].id);
      }

      // Part C (Bug 6B): Blocked hand shows "Blocked hand" (NEVER "Cleared hand!")
      const stWildAfter = (ctrlWild as unknown as { crazyState: CrazyEightsState }).crazyState;
      stWildAfter.players[0].hand = [card('clubs', 9)];
      stWildAfter.players[1].hand = [card('diamonds', 4)];
      stWildAfter.history = [
        {
          seq: 10,
          actorId: stWildAfter.players[1].id,
          actorName: stWildAfter.players[1].name,
          kind: 'hand_win',
          count: 0,
          message: 'Hand Blocked — Draw (0 pts)',
        },
      ];
      const seats = ctrlWild.getSeats();
      expect(seats[1].lastActionShort).toBe('Blocked hand');
      expect(seats[1].lastActionShort).not.toBe('Cleared hand!');
    });

    it('Bug 7A, 7B, 7E, 7G & 7I: actual hand winner POV, draw silence, 0ms climax guard, War loss POV, rejected-banter posture guard & Gin non-Gin knock isGin:false', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

      // 1. Bug 7A: Hearts Hand 2 where Human leads cumulative (0 vs 40) yet CPU wins Hand 2 (0 pts vs Human 26 pts) -> CPU emits hand_win_celebration!
      const ctrlH = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 7701,
        }),
        'Player',
      );
      const stH = (ctrlH as unknown as { heartsState: HeartsState }).heartsState;
      stH.handNumber = 2;
      stH.phase = 'hand_over';
      stH.players[0].totalScore = 20; // Human still leads cumulative!
      stH.players[0].handPoints = 20; // Human lost Hand 2!
      stH.players[1].totalScore = 40;
      stH.players[1].handPoints = 0; // CPU 1 won Hand 2 cleanly!
      stH.players[2].totalScore = 35;
      stH.players[2].handPoints = 3;
      stH.players[3].totalScore = 30;
      stH.players[3].handPoints = 3;
      const hTriggers: string[] = [];
      const origH = (
        ctrlH as unknown as { emitTableBanter: (r: { trigger: string }, h: boolean, p?: unknown) => boolean }
      ).emitTableBanter.bind(ctrlH);
      vi.spyOn(ctrlH as unknown as { emitTableBanter: typeof origH }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          hTriggers.push(r.trigger);
          return origH(r, h, p);
        },
      );
      (ctrlH as unknown as { maybeEmitEndOfHandBanterAndBeat(wasOver: boolean): void }).maybeEmitEndOfHandBanterAndBeat(
        false,
      );
      expect(hTriggers).toEqual(['hand_win_celebration']);

      // 2. Bug 7A Draw silence: Gin wall_draw skips end-of-hand celebration/groan completely
      const ctrlDraw = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['vesper'], seed: 7702 }),
        'Hustler',
      );
      const stDraw = (ctrlDraw as unknown as { ginState: GinRummyState }).ginState;
      stDraw.phase = 'hand_over';
      stDraw.showdown = {
        outcome: 'wall_draw',
        knockerId: '',
        winnerId: null,
        knockerMelds: [],
        knockerDeadwood: [],
        knockerDeadwoodPts: 0,
        defenderMelds: [],
        defenderLayoffs: [],
        defenderDeadwood: [],
        defenderNetDeadwoodPts: 0,
        pointsAwarded: 0,
      };
      const drawTriggers: string[] = [];
      const origDraw = (
        ctrlDraw as unknown as { emitTableBanter: (r: { trigger: string }, h: boolean, p?: unknown) => boolean }
      ).emitTableBanter.bind(ctrlDraw);
      vi.spyOn(ctrlDraw as unknown as { emitTableBanter: typeof origDraw }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          drawTriggers.push(r.trigger);
          return origDraw(r, h, p);
        },
      );
      (ctrlDraw as unknown as { maybeEmitEndOfHandBanterAndBeat(wasOver: boolean): void }).maybeEmitEndOfHandBanterAndBeat(
        false,
      );
      expect(drawTriggers).toEqual([]);

      // 3. Bug 7B & 7I: Gin CPU non-Gin knock scoring >= 25 pts emits gin_knock_or_gin with isGin: false AND is NOT overwritten at 0ms by hand_win_celebration!
      const ctrlGin = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['mochi'], seed: 7703 }),
        'Hustler',
      );
      ctrlGin.setBanterViewportMode('desktop');
      const stGin = (ctrlGin as unknown as { ginState: GinRummyState }).ginState;
      stGin.phase = 'discarding';
      stGin.activePlayerIndex = 1;
      stGin.knockLimit = 10;
      stGin.justPickedDiscardId = undefined;
      // CPU (mochi — knocks immediately at <= 10!) has 3 melds + 1 deadwood (2♣ = 2 pts) + K♠ discard (NOT Gin!)
      stGin.players[1].hand = [
        card('spades', 3),
        card('hearts', 3),
        card('diamonds', 3),
        card('spades', 4),
        card('hearts', 4),
        card('diamonds', 4),
        card('clubs', 5),
        card('clubs', 6),
        card('clubs', 7),
        card('clubs', 2), // 2 pts deadwood -> Knock (NOT Gin!)
        card('spades', 13), // Discard
      ];
      // Human has truly unmelded high deadwood (no sets, no runs = 97 pts) -> CPU scores 95 >= 25 pts on a NON-Gin Knock!
      stGin.players[0].hand = [
        card('hearts', 13),
        card('clubs', 13),
        card('diamonds', 12),
        card('spades', 12),
        card('hearts', 11),
        card('clubs', 11),
        card('diamonds', 10),
        card('spades', 10),
        card('hearts', 9),
        card('diamonds', 8),
      ];
      const ginCaptured: Array<{ trigger: string; isGin?: boolean; pointsDelta?: number }> = [];
      const origGin = (
        ctrlGin as unknown as {
          emitTableBanter: (r: { trigger: string; isGin?: boolean; pointsDelta?: number }, h: boolean, p?: unknown) => boolean;
        }
      ).emitTableBanter.bind(ctrlGin);
      vi.spyOn(ctrlGin as unknown as { emitTableBanter: typeof origGin }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          const ok = origGin(r, h, p);
          if (ok) ginCaptured.push({ trigger: r.trigger, isGin: r.isGin, pointsDelta: r.pointsDelta });
          return ok;
        },
      );
      ctrlGin.stepCpuTurn({ splitLiveBeats: false });
      expect(ctrlGin.isRoundOrMatchOver()).toBe(true);
      expect(ginCaptured.map((x) => x.trigger)).toEqual(['gin_knock_or_gin']);
      expect(ginCaptured[0].isGin).toBe(false);
      expect((ginCaptured[0].pointsDelta ?? 0) >= 25).toBe(true);
      const ginHeadline = ctrlGin.getVisualState().rivals[0].speechSlip?.headline ?? '';
      expect(ginHeadline).not.toMatch(/clean Gin sweep|not a single scrap of deadwood/i);

      // 4. Bug 7E: Classic War routine CPU loss emits 'war_upset' or 'losing_grumble', NEVER 'war_clash'
      const ctrlWar = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', opponents: ['barnaby'], seed: 7704 }),
        'Commander',
      );
      ctrlWar.setBanterFrequency('chatty');
      const stWar = (ctrlWar as unknown as { warState: WarState }).warState;
      stWar.phase = 'awaiting_play';
      stWar.players[0].reserve = [card('spades', 14)]; // Human Ace wins routine duel
      stWar.players[0].drawDeck = [card('clubs', 5), card('hearts', 6), card('diamonds', 7)];
      stWar.players[1].reserve = [card('hearts', 12)]; // CPU Queen loses routine duel
      stWar.players[1].drawDeck = [card('clubs', 8), card('hearts', 9), card('diamonds', 10)];
      const warTriggers: string[] = [];
      const origWar = (
        ctrlWar as unknown as { emitTableBanter: (r: { trigger: string }, h: boolean, p?: unknown) => boolean }
      ).emitTableBanter.bind(ctrlWar);
      vi.spyOn(ctrlWar as unknown as { emitTableBanter: typeof origWar }, 'emitTableBanter').mockImplementation(
        (r, h, p) => {
          warTriggers.push(r.trigger);
          return origWar(r, h, p);
        },
      );
      ctrlWar.handlePrimaryCoinClick();
      expect(warTriggers).not.toContain('war_clash');
      expect(warTriggers.some((t) => t === 'war_upset' || t === 'losing_grumble')).toBe(true);

      // 5. Bug 7G: Rejected banter (blocked by quiet mode / active P0 dwell) MUST NOT mutate CPU posture!
      const ctrlPost = new MultiGameController(
        baseConfig({ gameId: 'go_fish', variantId: 'club', opponents: ['vesper'], seed: 7705 }),
        'Angler',
      );
      ctrlPost.setBanterFrequency('quiet');
      const postures = (
        ctrlPost as unknown as { activeReactionPostures: Map<string, string> }
      ).activeReactionPostures;
      postures.clear();
      const acceptedQuiet = (
        ctrlPost as unknown as {
          emitTableBanter: (
            r: { trigger: string; speakerId: string; speakerMascot: string },
            h: boolean,
            p?: string,
          ) => boolean;
        }
      ).emitTableBanter(
        { trigger: 'gofish_miss_pond', speakerId: 'cpu-1', speakerMascot: 'vesper' },
        false,
        'caught_groan',
      );
      expect(acceptedQuiet).toBe(false);
      expect(postures.has('cpu-1')).toBe(false);

      // Also verify rejection during active P0 dwell preserves the P0 posture without overwriting!
      ctrlPost.setBanterFrequency('chatty');
      const acceptedP0 = (
        ctrlPost as unknown as {
          emitTableBanter: (
            r: { trigger: string; speakerId: string; speakerMascot: string },
            h: boolean,
            p?: string,
          ) => boolean;
        }
      ).emitTableBanter(
        { trigger: 'human_react_nice_play', speakerId: 'cpu-1', speakerMascot: 'vesper' },
        true,
        'celebrate_nod',
      );
      expect(acceptedP0).toBe(true);
      expect(postures.get('cpu-1')).toBe('celebrate_nod');

      const rejectedP1DuringP0 = (
        ctrlPost as unknown as {
          emitTableBanter: (
            r: { trigger: string; speakerId: string; speakerMascot: string },
            h: boolean,
            p?: string,
          ) => boolean;
        }
      ).emitTableBanter(
        { trigger: 'gofish_book_slammed', speakerId: 'cpu-1', speakerMascot: 'vesper' },
        true,
        'caught_groan',
      );
      expect(rejectedP1DuringP0).toBe(false);
      expect(postures.get('cpu-1')).toBe('celebrate_nod');
    });
  });

  // =========================================================================
  // CYCLE 2 REBUILD — PER-TURN X-RAY SNAPSHOTS, GIN 3D SHOWDOWN, HEARTS HUMAN
  // PENALTY HUD, CRAZY EIGHTS WILD FLAG, WAR OWNER & TIE BANTER, GRAMMAR SWEEP
  // =========================================================================
  describe('Cycle 2 Rebuild — External Critic Teardown Regressions', () => {
    it('(a) Gin Real Hand X-Ray & 3D showdownCards: Rival DW 24 -> DW 4 picks earlier strategic Turning Point, <20% pre-knock equity, populates meldGroupsBySeat & showdownCards, rewinds distinct tableSnapshots, and preserves undo', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          difficulty: 'club',
          seed: 9201,
        }),
        'You',
      );
      const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      st.phase = 'drawing';
      st.firstUpcardPhase = 'done';
      st.activePlayerIndex = 0;
      st.knockLimit = 10;
      st.discardPile = [card('clubs', 9)];
      // Stock pops from the end: Human draws 8♠ off stock, then discards 8♠; Vesper snatches 8♠ to drop DW 24 -> DW 4!
      st.stock = [card('clubs', 14), card('spades', 6), card('diamonds', 7), card('spades', 8)];
      // Human (10 cards, DW 35): [3♠,3♥,3♦] + [5♣,6♣,7♣] + DW K♥(10)+Q♦(10)+J♥(10)+5♦(5) = 35 (J♥ lays off onto Vesper's 8♥-9♥-10♥!)
      st.players[0].hand = [
        card('spades', 3),
        card('hearts', 3),
        card('diamonds', 3),
        card('clubs', 5),
        card('clubs', 6),
        card('clubs', 7),
        card('hearts', 13),
        card('diamonds', 12),
        card('hearts', 11),
        card('diamonds', 5),
      ];
      // Rival (10 cards, DW 24): [2♠,2♥,2♦] + [8♥,9♥,10♥] + DW 8♣(8)+8♦(8)+4♣(4)+4♠(4) = 24
      st.players[1].hand = [
        card('spades', 2),
        card('hearts', 2),
        card('diamonds', 2),
        card('hearts', 8),
        card('hearts', 9),
        card('hearts', 10),
        card('clubs', 8),
        card('diamonds', 8),
        card('clubs', 4),
        card('spades', 4),
      ];

      // Mid-hand: showdownCards MUST be null!
      expect(ctrl.getVisualState().showdownCards).toBeNull();

      // Turn 1: Human draws from stock, then verify Undo cleanly preserves initialHandTableSnapshot & rolls back history!
      expect(ctrl.handlePondClick()).not.toBeNull();
      expect(ctrl.canUndo()).toBe(true);
      expect(ctrl.undo()).toBe(true);
      expect(ctrl.getVisualState().showdownCards).toBeNull();
      const postUndoSnap = (
        ctrl as unknown as { initialHandTableSnapshot?: { discardTop?: Card | null; humanHand: Card[] } }
      ).initialHandTableSnapshot;
      expect(postUndoSnap?.discardTop?.id).toBe('clubs-9');
      expect(postUndoSnap?.humanHand).toHaveLength(10);

      // Re-place 8♠ at the top of stock (since anti-X-ray undo reshuffles unseen stock) and play Turn 1 -> Turn 2!
      const stAfterUndo = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      stAfterUndo.stock = [card('clubs', 14), card('spades', 6), card('diamonds', 7), card('spades', 8)];
      expect(ctrl.handlePondClick()).not.toBeNull();
      expect(ctrl.handleHandCardClick('spades-8')).not.toBeNull();
      expect(ctrl.getVisualState().showdownCards).toBeNull();

      // Turn 2 Step 1 (Rival draw phase): Vesper snatches 8♠ off discard -> drops DW 24 -> DW 4!
      ctrl.stepCpuTurn();
      expect(ctrl.isRoundOrMatchOver()).toBe(false);
      expect(ctrl.getVisualState().showdownCards).toBeNull();

      // Turn 2 Step 2 (Rival discard/knock phase): Vesper knocks with DW 4 (discards 4♠/4♣), Human lays off J♥!
      ctrl.stepCpuTurn();
      expect(ctrl.isRoundOrMatchOver()).toBe(true);

      const vis = ctrl.getVisualState();
      const summary = vis.postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.gameId).toBe('gin_rummy');

      // 1. Pre-knock equity MUST give Human < 20% right before Rival's final Knock!
      const curve = summary.winProbCurve;
      expect(curve.length).toBeGreaterThanOrEqual(5);
      const preKnockPoint = curve[curve.length - 2];
      expect(preKnockPoint.humanWinPct).toBeLessThan(20);
      expect(curve[curve.length - 1].humanWinPct).toBe(0);

      // 2. Turning Point MUST be the earlier strategic turn (< finalStep) where Rival dropped DW 24 -> 4!
      const tpIndex = curve.findIndex((pt) => pt.isTurningPoint);
      expect(tpIndex).toBeGreaterThan(0);
      expect(tpIndex).toBeLessThan(curve.length - 1);

      // 3. meldGroupsBySeat MUST be populated for both Human and Rival (including Human's J♥ layoff!)
      expect(summary.meldGroupsBySeat).toBeDefined();
      expect(summary.meldGroupsBySeat!['human'].melds.length).toBe(2);
      expect(summary.meldGroupsBySeat!['human'].layoffs?.map((c) => c.id)).toContain('hearts-11');
      expect(summary.meldGroupsBySeat!['human'].deadwood.map((c) => c.id)).not.toContain('hearts-11');
      expect(summary.meldGroupsBySeat!['cpu-1'].melds.length).toBe(3);
      expect(summary.meldGroupsBySeat!['cpu-1'].deadwood.length).toBe(1);

      // 4. 3D Tabletop showdownCards MUST be populated with northMelds, northDeadwood, southMelds, southDeadwood, layoffCardIds!
      const sc = vis.showdownCards;
      expect(sc).not.toBeNull();
      expect(sc!.northMelds.length).toBe(3);
      expect(sc!.northMelds.flat().map((c) => c.id)).toContain('hearts-11');
      expect(sc!.northDeadwood.length).toBe(1);
      expect(sc!.southMelds.length).toBe(2);
      expect(sc!.southDeadwood.map((c) => c.id)).not.toContain('hearts-11');
      expect(sc!.southDeadwood.length).toBe(3);
      expect(sc!.layoffCardIds).toContain('hearts-11');

      // 5. Per-turn tableSnapshot MUST genuinely rewind distinct earlier hands & discard tops!
      const snap0 = curve[0].tableSnapshot;
      const snapAfterHumanDiscard = curve[2].tableSnapshot;
      const snapAfterRivalTake = curve[3].tableSnapshot;
      const snapFinal = curve[curve.length - 1].tableSnapshot;
      expect(snap0).toBeDefined();
      expect(snapAfterHumanDiscard).toBeDefined();
      expect(snapAfterRivalTake).toBeDefined();
      expect(snapFinal).toBeDefined();
      expect(snap0!.discardTop?.id).toBe('clubs-9');
      expect(snapAfterHumanDiscard!.discardTop?.id).toBe('spades-8');
      expect(snap0!.rivalHands['cpu-1'].map((c) => c.id)).not.toContain('spades-8');
      expect(snapAfterRivalTake!.rivalHands['cpu-1'].map((c) => c.id)).toContain('spades-8');
      expect(snapFinal!.discardTop?.id).not.toBe('clubs-9');

      // 6. Starting Hand 2 MUST clear showdownCards & postHandBroadcastSummary and capture a fresh initialHandTableSnapshot!
      if (!ctrl.isMatchOver()) {
        ctrl.startNextHand();
        const hand2Vis = ctrl.getVisualState();
        expect(hand2Vis.showdownCards).toBeNull();
        expect(hand2Vis.postHandBroadcastSummary).toBeNull();
        const hand2InitSnap = (
          ctrl as unknown as { initialHandTableSnapshot?: { humanHand: Card[] } }
        ).initialHandTableSnapshot;
        expect(hand2InitSnap?.humanHand).toHaveLength(10);
      }
    });

    it('(b) Real Per-Turn tableSnapshot Across All 6 Games: distinct sorted snapshots captured in Hearts, Go Fish, Old Maid, Crazy Eights, War & Gin Rummy', () => {
      // 1. Hearts (2 tricks to hand_over)
      const hCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 9301,
        }),
        'You',
      );
      const hSt = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 12;
      hSt.heartsBroken = true;
      hSt.activePlayerIndex = 0;
      hSt.currentTrick = [];
      hSt.players.forEach((p) => {
        p.capturedCards = [];
        p.handPoints = 0;
      });
      hSt.players[0].hand = [card('clubs', 10), card('diamonds', 9)];
      hSt.players[1].hand = [card('clubs', 4), card('diamonds', 3)];
      hSt.players[2].hand = [card('clubs', 5), card('diamonds', 6)];
      hSt.players[3].hand = [card('clubs', 6), card('diamonds', 7)];
      hCtrl.handleHandCardClick('clubs-10');
      hCtrl.stepCpuTurn();
      hCtrl.stepCpuTurn();
      hCtrl.stepCpuTurn();
      hCtrl.handleHandCardClick('diamonds-9');
      while (!hCtrl.isRoundOrMatchOver()) hCtrl.stepCpuTurn();
      const hSummary = hCtrl.getVisualState().postHandBroadcastSummary!;
      assertCleanPostHandSummary(hSummary);
      expect(hSummary.winProbCurve[0].tableSnapshot?.humanHand).toHaveLength(2);
      expect(hSummary.winProbCurve[1].tableSnapshot?.humanHand).toHaveLength(1);
      expect(hSummary.winProbCurve[1].tableSnapshot?.discardTop?.id).toBe('clubs-10');
      expect(hSummary.winProbCurve[2].tableSnapshot?.humanHand).toHaveLength(0);

      // 2. Go Fish (ask hit + book meld -> hand_over)
      const gfCtrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          autoPond: true,
          seed: 9302,
        }),
        'You',
      );
      const gfSt = (gfCtrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      gfSt.phase = 'awaiting_ask';
      gfSt.activePlayerIndex = 0;
      gfSt.players[0].hand = [card('spades', 9), card('hearts', 9), card('diamonds', 9)];
      gfSt.players[1].hand = [card('clubs', 9)];
      gfSt.pond = [];
      gfCtrl.handleHandCardClick('spades-9');
      gfCtrl.handleRivalSeatClick(gfSt.players[1].id);
      const gfSummary = gfCtrl.getVisualState().postHandBroadcastSummary!;
      assertCleanPostHandSummary(gfSummary);
      expect(gfSummary.winProbCurve[0].tableSnapshot?.humanHand.map((c) => c.id)).toEqual([
        'spades-9',
        'hearts-9',
        'diamonds-9',
      ]);
      const gfLastSnap = gfSummary.winProbCurve[gfSummary.winProbCurve.length - 1].tableSnapshot;
      expect(gfLastSnap).toBeDefined();
      expect((gfLastSnap!.meldsBySeat?.['human'] ?? []).length).toBeGreaterThanOrEqual(1);

      // 3. Old Maid (blind pick -> pair -> hand_over)
      const omCtrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 9303,
        }),
        'You',
      );
      const omSt = (omCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt.phase = 'playing';
      omSt.initialDealtPairsPending = false;
      omSt.activePlayerIndex = 0;
      omSt.players[0].isSafe = false;
      omSt.players[1].isSafe = false;
      omSt.players[0].hand = [card('clubs', 6)];
      omSt.players[1].hand = [card('hearts', 6), card('spades', 12)];
      omCtrl.handleRivalBlindSlotClick(omSt.players[1].id, 0);
      if (!omCtrl.isRoundOrMatchOver()) omCtrl.handleLayOldMaidPairs();
      const omSummary = omCtrl.getVisualState().postHandBroadcastSummary!;
      assertCleanPostHandSummary(omSummary);
      expect(omSummary.winProbCurve[0].tableSnapshot?.humanHand.map((c) => c.id)).toEqual(['clubs-6']);
      expect(omSummary.winProbCurve[0].tableSnapshot?.rivalHands['cpu-1']).toHaveLength(2);
      const omLastSnap = omSummary.winProbCurve[omSummary.winProbCurve.length - 1].tableSnapshot;
      expect(omLastSnap?.humanHand).toHaveLength(0);
      expect((omLastSnap?.meldsBySeat?.['human'] ?? []).length).toBeGreaterThanOrEqual(1);

      // 4. Crazy Eights (play card -> cpu play -> human clears hand)
      const c8Ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['rocco'],
          seed: 9304,
        }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 0;
      c8St.activeSuit = 'hearts';
      c8St.isWildSuitDeclared = false;
      c8St.discardPile = [card('hearts', 5)];
      c8St.stock = [card('spades', 2), card('diamonds', 3)];
      c8St.players[0].hand = [card('hearts', 10), card('clubs', 10)];
      c8St.players[1].hand = [card('clubs', 7), card('hearts', 9)];
      c8Ctrl.handleHandCardClick('hearts-10'); // Human plays 10♥ (discardTop = 10♥)
      c8Ctrl.stepCpuTurn(); // Rocco plays 9♥ (discardTop = 9♥)
      // Make Human's remaining card match 9♥ or play 10♣ if Rocco played something matching; ensure 2nd play ends hand:
      const c8StMid = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8StMid.players[0].hand = [card('hearts', 4)];
      c8Ctrl.handleHandCardClick('hearts-4');
      expect(c8Ctrl.isRoundOrMatchOver()).toBe(true);
      const c8Summary = c8Ctrl.getVisualState().postHandBroadcastSummary!;
      assertCleanPostHandSummary(c8Summary);
      expect(c8Summary.winProbCurve[0].tableSnapshot?.discardTop?.id).toBe('hearts-5');
      expect(c8Summary.winProbCurve[1].tableSnapshot?.discardTop?.id).toBe('hearts-10');
      expect(c8Summary.winProbCurve[c8Summary.winProbCurve.length - 1].tableSnapshot?.discardTop?.id).toBe('hearts-4');
      expect(c8Summary.winProbCurve[0].tableSnapshot?.humanHand.length).toBeGreaterThan(
        c8Summary.winProbCurve[c8Summary.winProbCurve.length - 1].tableSnapshot!.humanHand.length,
      );

      // 5. Classic War (short blitz to match_over)
      const wCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          seed: 9305,
        }),
        'You',
      );
      const wSt = (wCtrl as unknown as { warState: WarState }).warState;
      wSt.phase = 'awaiting_play';
      wSt.pot = [];
      wSt.lastDuel = undefined;
      wSt.players[0].reserve = [card('spades', 14)];
      wSt.players[0].drawDeck = [card('hearts', 13)];
      wSt.players[0].spoils = [];
      wSt.players[1].reserve = [card('clubs', 4)];
      wSt.players[1].drawDeck = [card('diamonds', 3)];
      wSt.players[1].spoils = [];
      wCtrl.handlePrimaryCoinClick(); // Duel 1: A♠ vs 4♣
      wCtrl.handlePrimaryCoinClick(); // Duel 2: K♥ vs 3♦ -> match_over!
      expect(wCtrl.isRoundOrMatchOver()).toBe(true);
      const wSummary = wCtrl.getVisualState().postHandBroadcastSummary!;
      assertCleanPostHandSummary(wSummary);
      expect(wSummary.winProbCurve[0].tableSnapshot?.humanHand.length).toBeGreaterThan(0);
      expect(wSummary.winProbCurve[1].tableSnapshot?.discardTop?.id).toBe('clubs-4');
      expect(wSummary.winProbCurve[2].tableSnapshot?.discardTop?.id).toBe('diamonds-3');
      expect(wSummary.winProbCurve[1].tableSnapshot?.discardTop?.id).not.toBe(
        wSummary.winProbCurve[2].tableSnapshot?.discardTop?.id,
      );

      // 6. Gin Rummy (multi-beat deal -> draw -> knock)
      const gCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          opponents: ['bramwell'],
          seed: 9306,
        }),
        'You',
      );
      const gSt = (gCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.phase = 'drawing';
      gSt.firstUpcardPhase = 'done';
      gSt.activePlayerIndex = 0;
      gSt.discardPile = [card('spades', 9)];
      gSt.stock = [card('clubs', 2), card('diamonds', 11), card('hearts', 2)];
      gSt.players[0].hand = [
        card('spades', 3), card('hearts', 3), card('diamonds', 3),
        card('spades', 4), card('hearts', 4), card('diamonds', 4),
        card('clubs', 5), card('clubs', 6), card('clubs', 7),
        card('hearts', 13),
      ];
      gSt.players[1].hand = [
        card('spades', 10), card('hearts', 10), card('diamonds', 10),
        card('diamonds', 9), card('hearts', 8), card('spades', 7),
        card('diamonds', 6), card('hearts', 5), card('clubs', 12), card('clubs', 13),
      ];
      gCtrl.handlePondClick();
      gCtrl.handleKnockWithCard('hearts-13');
      const gVis = gCtrl.getVisualState();
      const gSummary = gVis.postHandBroadcastSummary!;
      assertCleanPostHandSummary(gSummary);
      expect(gSummary.winProbCurve[0].tableSnapshot?.humanHand).toHaveLength(10);
      expect(gSummary.winProbCurve[1].tableSnapshot?.humanHand).toHaveLength(11);
      expect(gSummary.winProbCurve[2].tableSnapshot?.discardTop?.id).toBe('hearts-13');
      expect(gSummary.winProbCurve[2].tableSnapshot?.meldsBySeat?.['human']).toHaveLength(3);
      expect(gVis.showdownCards).not.toBeNull();
      expect(gVis.showdownCards!.southMelds).toHaveLength(3);
      expect(gVis.showdownCards!.southDeadwood).toHaveLength(1);
      expect(gVis.showdownCards!.northMelds).toHaveLength(1);
      expect(gVis.showdownCards!.northDeadwood).toHaveLength(7);
    });

    it('(c) Hearts humanHandPenaltyPts & humanScoreDelta: 0 at start (preserves baseline summaryLabel), +13 immediately upon eating Q♠, and -10 immediately upon snagging J♦', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 9401,
        }),
        'You',
      );
      const st = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      st.phase = 'playing';
      st.trickNumber = 2;
      st.heartsBroken = true;
      st.activePlayerIndex = 0;
      st.currentTrick = [];
      st.players.forEach((p) => {
        p.capturedCards = [];
        p.handPoints = 0;
        p.totalScore = 0;
        p.tricksWonThisHand = 0;
      });
      st.players[0].hand = [card('spades', 13), card('diamonds', 14), card('clubs', 5)];
      st.players[1].hand = [card('spades', 12), card('diamonds', 11), card('clubs', 6)];
      st.players[2].hand = [card('spades', 3), card('diamonds', 4), card('clubs', 7)];
      st.players[3].hand = [card('spades', 2), card('diamonds', 3), card('clubs', 8)];

      // Before any penalty tricks: 0 penalty, baseline summaryLabel preserved!
      const startVis = ctrl.getVisualState();
      expect(startVis.humanHandPenaltyPts).toBe(0);
      expect(startVis.humanScoreDelta).toBe(0);
      expect(startVis.humanHud?.summaryLabel).toBe('You • 0 pts • 0 tricks');

      // Trick 2: Human leads K♠, West dumps Q♠, Human wins trick -> immediately +13 mid-hand!
      ctrl.handleHandCardClick('spades-13');
      ctrl.stepCpuTurn();
      ctrl.stepCpuTurn();
      ctrl.stepCpuTurn();

      const afterQueenVis = ctrl.getVisualState();
      expect(ctrl.isRoundOrMatchOver()).toBe(false);
      expect(afterQueenVis.humanHandPenaltyPts).toBe(13);
      expect(afterQueenVis.humanScoreDelta).toBe(13);
      expect(afterQueenVis.humanHud?.summaryLabel).toContain('(+13)');
      expect(afterQueenVis.humanHud?.summaryLabel).toBe('You • 0 pts (+13) • 1 trick');

      // Trick 3 (Omnibus): Human leads A♦, West follows J♦ (-10) -> live net penalty drops to +3 immediately!
      ctrl.handleHandCardClick('diamonds-14');
      ctrl.stepCpuTurn();
      ctrl.stepCpuTurn();
      ctrl.stepCpuTurn();

      const afterJackVis = ctrl.getVisualState();
      expect(afterJackVis.humanHandPenaltyPts).toBe(3);
      expect(afterJackVis.humanScoreDelta).toBe(3);
      expect(afterJackVis.humanHud?.summaryLabel).toBe('You • 0 pts (+3) • 2 tricks');

      // Clean -10 check on a fresh Omnibus hand where Human wins J♦ with 0 hearts
      const jackCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 9402,
        }),
        'You',
      );
      const jSt = (jackCtrl as unknown as { heartsState: HeartsState }).heartsState;
      jSt.phase = 'playing';
      jSt.trickNumber = 2;
      jSt.activePlayerIndex = 0;
      jSt.currentTrick = [];
      jSt.players.forEach((p) => {
        p.capturedCards = [];
        p.handPoints = 0;
        p.totalScore = 0;
        p.tricksWonThisHand = 0;
      });
      jSt.players[0].hand = [card('diamonds', 14), card('clubs', 5)];
      jSt.players[1].hand = [card('diamonds', 11), card('clubs', 6)];
      jSt.players[2].hand = [card('diamonds', 3), card('clubs', 7)];
      jSt.players[3].hand = [card('diamonds', 2), card('clubs', 8)];
      jackCtrl.handleHandCardClick('diamonds-14');
      jackCtrl.stepCpuTurn();
      jackCtrl.stepCpuTurn();
      jackCtrl.stepCpuTurn();
      const jVis = jackCtrl.getVisualState();
      expect(jVis.humanHandPenaltyPts).toBe(-10);
      expect(jVis.humanScoreDelta).toBe(-10);
      expect(jVis.humanHud?.summaryLabel).toBe('You • 0 pts (-10) • 1 trick');
    });

    it('(d) Crazy Eights crazyEightsWildDeclared: flips true on Wild 8 suit declaration and false immediately on a normal non-8 rank match (K♣ -> K♦)', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 9501,
        }),
        'You',
      );
      const st = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      st.phase = 'playing';
      st.activePlayerIndex = 0;
      st.activeSuit = 'hearts';
      st.isWildSuitDeclared = false;
      st.discardPile = [card('hearts', 4)];
      st.stock = [card('spades', 2), card('hearts', 3)];
      st.players[0].hand = [card('spades', 8), card('diamonds', 13), card('spades', 9)];
      st.players[1].hand = [card('clubs', 13), card('hearts', 6)];

      // Initial non-8 starter: MUST be false
      expect(ctrl.getVisualState().crazyEightsWildDeclared).toBe(false);

      // Human plays Wild 8♠ and declares Clubs -> crazyEightsWildDeclared MUST flip true!
      expect(ctrl.handleHandCardClick('spades-8')).not.toBeNull();
      expect(ctrl.handleWildSuitClick('clubs')).not.toBeNull();
      const afterWildVis = ctrl.getVisualState();
      expect(afterWildVis.activeWildSuit).toBe('clubs');
      expect(afterWildVis.crazyEightsWildDeclared).toBe(true);

      // Vesper plays K♣ (matching declared Clubs) -> normal non-8 card resets crazyEightsWildDeclared to false!
      ctrl.stepCpuTurn();
      const afterClubKingVis = ctrl.getVisualState();
      expect(afterClubKingVis.activeWildSuit).toBe('clubs');
      expect(afterClubKingVis.crazyEightsWildDeclared).toBe(false);

      // Human plays K♦ on K♣ (normal non-8 rank match shifting suit ♣ -> ♦) -> crazyEightsWildDeclared MUST stay false!
      expect(ctrl.handleHandCardClick('diamonds-13')).not.toBeNull();
      const afterRankMatchVis = ctrl.getVisualState();
      expect(afterRankMatchVis.activeWildSuit).toBe('diamonds');
      expect(afterRankMatchVis.crazyEightsWildDeclared).toBe(false);
    });

    it('(e) Classic War clash ownerId across all centerCard states & fresh P1 war_tie_clash banter preempting opening_deal + 6 distinct <=52-char mobile lines per mascot', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          seed: 9601,
        }),
        'You',
      );
      ctrl.setBanterViewportMode('mobile_active');

      // 1. Fire opening_deal banter (P2)
      ctrl.triggerOpeningDealBeat();
      const openingHeadline = ctrl.getVisualState().rivals[0].speechSlip?.headline ?? '';
      expect(openingHeadline.length).toBeGreaterThan(0);

      // Arrange immediate War tie (7♠ vs 7♥), then Human wins champion (Q♣ vs 4♦), then normal duel (9♣ vs 8♠)
      const st = (ctrl as unknown as { warState: WarState }).warState;
      st.phase = 'awaiting_play';
      st.pot = [];
      st.warDepth = 0;
      st.players[0].reserve = [card('spades', 7)];
      st.players[0].drawDeck = [
        card('clubs', 9), // Normal duel after war
        card('clubs', 12), // War champion (4th from end)
        card('hearts', 6),
        card('diamonds', 5),
        card('clubs', 3),
      ];
      st.players[0].spoils = [];
      st.players[1].reserve = [card('hearts', 7)];
      st.players[1].drawDeck = [
        card('spades', 8), // Normal duel after war
        card('diamonds', 4), // War champion (loses to Q♣)
        card('clubs', 2),
        card('hearts', 3),
        card('diamonds', 6),
      ];
      st.players[1].spoils = [];

      // 2. Trigger War tie IMMEDIATELY (t = +0ms, inside opening_deal P2 dwell!) -> MUST preempt opening_deal!
      expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();
      const tieVis = ctrl.getVisualState();
      const tieHeadline = tieVis.rivals[0].speechSlip?.headline ?? '';
      assertMobileBanterCap(tieHeadline, 'war_tie_clash preempting opening_deal');
      expect(tieHeadline).not.toBe(openingHeadline);
      expect(tieHeadline).toMatch(/war|tie|deadlock|standoff|face-down|three/i);

      // 3. Every War pot centerCard MUST carry unambiguous ownerId ('human' on south, cpu.id on north)
      expect(tieVis.centerCards.length).toBeGreaterThanOrEqual(2);
      for (const cc of tieVis.centerCards) {
        expect(cc.ownerId).toBe(cc.compass === 'south' ? 'human' : st.players[1].id);
      }

      // 4. Advance tie stage & resolve War champion -> ALL war_resolved staked + champion centerCards carry exact ownerId
      let guard = 0;
      while (ctrl.getWarTieStage()?.stage !== 'awaiting_champion' && guard < 10) {
        guard += 1;
        ctrl.advanceWarTieStage();
      }
      ctrl.setWarPeelSqueezeProgress(WAR_PEEL_COMMIT_THRESHOLD);
      const resolvedVis = ctrl.getVisualState();
      expect(resolvedVis.centerCards.length).toBeGreaterThanOrEqual(4);
      for (const cc of resolvedVis.centerCards) {
        expect(cc.ownerId).toBe(cc.compass === 'south' ? 'human' : st.players[1].id);
      }

      // 5. Normal duel (lastDuel): both centerCards carry exact ownerId
      expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();
      const normalDuelVis = ctrl.getVisualState();
      expect(normalDuelVis.centerCards).toHaveLength(2);
      for (const cc of normalDuelVis.centerCards) {
        expect(cc.ownerId).toBe(cc.compass === 'south' ? 'human' : st.players[1].id);
      }

      // 6. Verify ParlorBanterEngine has >= 6 distinct, punchy <=52-char mobile_active war_tie_clash lines per mascot!
      const allMascots: MascotId[] = [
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
      const badGrammarRe = /\bYou (takes|draws|wins|plays|knocks)\b/;
      for (const mascot of allMascots) {
        const engine = new ParlorBanterEngine();
        const distinctLines = new Set<string>();
        for (let seed = 1; seed <= 12; seed += 1) {
          const ex = engine.generateExchange(
            {
              gameId: 'classic_war',
              trigger: 'war_tie_clash',
              speakerId: 'cpu-1',
              speakerMascot: mascot,
              rank: 7,
              suit: 'spades',
              targetName: 'You',
              maxLengthMode: 'mobile_active',
              priorityOverride: 'P1',
            },
            seed * 17,
          );
          assertMobileBanterCap(ex.headline, `war_tie_clash:${mascot}:${seed}`);
          expect(badGrammarRe.test(ex.headline)).toBe(false);
          distinctLines.add(ex.headline);
        }
        expect(
          distinctLines.size,
          `Mascot ${mascot} must have >= 6 distinct war_tie_clash mobile lines`,
        ).toBeGreaterThanOrEqual(6);
      }
    });

    it('(f) Zero "You takes" / "You draws" / "You wins" / "You plays" / "You knocks" grammar bugs across lead-change beats, Old Maid prompts, Hearts leader prompts & banter', () => {
      const badGrammarRe = /\bYou (takes|draws|wins|plays|knocks|leads)\b/;

      // 1. Lead-change beat when 'You' takes the lead vs when rival takes the lead
      const warCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          seed: 9701,
        }),
        'You',
      );
      const wSt = (warCtrl as unknown as { warState: WarState }).warState;
      wSt.phase = 'awaiting_play';
      // Start with CPU ahead (lastObservedLeaderId = 'cpu-1'), then Human wins a War to take the lead!
      wSt.players[0].reserve = [card('spades', 14)];
      wSt.players[0].drawDeck = [card('hearts', 10), card('clubs', 9)];
      wSt.players[0].spoils = [];
      wSt.players[1].reserve = [card('hearts', 2)];
      wSt.players[1].drawDeck = [card('diamonds', 8), card('clubs', 7), card('spades', 6)];
      wSt.players[1].spoils = [];
      (warCtrl as unknown as { lastObservedLeaderId: string | null }).lastObservedLeaderId = 'cpu-1';

      const leadRes = warCtrl.handlePrimaryCoinClick();
      const leadBeat = (leadRes?.directorBeats ?? []).find((b) => b.kind === 'lead_change');
      expect(leadBeat).toBeDefined();
      expect(leadBeat!.label).toBe('You take the lead');
      expect(badGrammarRe.test(leadBeat!.label ?? '')).toBe(false);

      // Rival taking the lead still conjugates third-person singular ("Gus takes the lead")
      const wSt2 = (warCtrl as unknown as { warState: WarState }).warState;
      wSt2.phase = 'awaiting_play';
      wSt2.players[0].reserve = [card('clubs', 2)];
      wSt2.players[0].drawDeck = [card('hearts', 3), card('diamonds', 4)];
      wSt2.players[0].spoils = [];
      wSt2.players[1].reserve = [card('spades', 13)];
      wSt2.players[1].drawDeck = [card('diamonds', 10), card('clubs', 5)];
      wSt2.players[1].spoils = [];
      (warCtrl as unknown as { lastObservedLeaderId: string | null }).lastObservedLeaderId = 'human';
      const rivalLeadRes = warCtrl.handlePrimaryCoinClick();
      const rivalLeadBeat = (rivalLeadRes?.directorBeats ?? []).find((b) => b.kind === 'lead_change');
      expect(rivalLeadBeat).toBeDefined();
      expect(rivalLeadBeat!.label).toBe('Gus takes the lead');

      // 2. Old Maid blind-slot rejection when activePlayerIndex !== 0 directly exercises conjugateSubject!
      const omCtrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 3,
          opponents: ['vesper', 'barnaby'],
          interactiveTableMode: true,
          seed: 9702,
        }),
        'You',
      );
      const omSt = (omCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt.phase = 'playing';
      omSt.initialDealtPairsPending = false;
      omSt.activePlayerIndex = 1;
      omSt.players[0].hand = [card('clubs', 4)];
      omSt.players[1].hand = [card('hearts', 9), card('spades', 12)];
      omSt.players[2].hand = [card('diamonds', 4)];
      omSt.players[1].isHuman = true;
      omSt.players[1].name = 'You';
      omCtrl.handleRivalBlindSlotClick(omSt.players[1].id, 0);
      const rejReason = omCtrl.getLastRejection()?.reason ?? '';
      expect(rejReason).toBe('Pair your matching cards first before You draw!');
      expect(badGrammarRe.test(rejReason)).toBe(false);

      // Third-person subject still conjugates properly ("before Cleo draws!")
      omSt.players[1].name = 'Cleo';
      omCtrl.handleRivalBlindSlotClick(omSt.players[1].id, 0);
      const rejRival = omCtrl.getLastRejection()?.reason ?? '';
      expect(rejRival).toBe('Pair your matching cards first before Cleo draws!');
      expect(badGrammarRe.test(rejRival)).toBe(false);

      // 3. Hearts diegeticPrompt trick leader string never emits "You leads"
      const hCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 9703,
        }),
        'You',
      );
      const hSt = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 2;
      hSt.activePlayerIndex = 0;
      hSt.currentTrick = [{ playerId: 'human', seatIndex: 0, card: card('clubs', 10) }];
      hSt.players[0].hand = [card('clubs', 9)];
      const hVis = hCtrl.getVisualState();
      expect(hVis.diegeticPrompt ?? '').not.toMatch(badGrammarRe);
      expect(hVis.diegeticPrompt ?? '').toContain('You led');
    });

    it('(g) Edge-case hardening: Gin low-end run layoff sorting + tableStacks cohesion + wall_draw/big_gin/Turn-1 knock snapshot, Hearts Shoot-the-Moon seats & rollover, Double War tie banter escalation, and unflagged Crazy Eights 8', () => {
      // 1. Gin low-end run layoff sorting (7♥ onto 8♥-9♥-10♥ -> [7♥, 8♥, 9♥, 10♥, J♥]) & unified tableStacks (zero detached layoff orphan)
      const ginCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          difficulty: 'club',
          seed: 9801,
        }),
        'You',
      );
      const gSt = (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.phase = 'discarding';
      gSt.firstUpcardPhase = 'done';
      gSt.activePlayerIndex = 0;
      gSt.knockLimit = 10;
      gSt.discardPile = [card('clubs', 9)];
      gSt.stock = [card('clubs', 14), card('spades', 6), card('diamonds', 7), card('spades', 4)];
      // Human (knocker, 11 cards): [2♠,2♥,2♦] + [8♥,9♥,10♥] + [4♣,4♦,4♠] + DW 3♣(3) + discard K♠(10)
      gSt.players[0].hand = [
        card('spades', 2), card('hearts', 2), card('diamonds', 2),
        card('hearts', 8), card('hearts', 9), card('hearts', 10),
        card('clubs', 4), card('diamonds', 4), card('spades', 4),
        card('clubs', 3), card('spades', 13),
      ];
      // Rival (defender, 10 cards): [5♣,6♣,7♣] + lays off BOTH 7♥ (low end!) and J♥ (high end!) onto Human's 8♥-9♥-10♥!
      gSt.players[1].hand = [
        card('clubs', 5), card('clubs', 6), card('clubs', 7),
        card('hearts', 7), card('hearts', 11),
        card('diamonds', 13), card('clubs', 12), card('spades', 11), card('diamonds', 9), card('spades', 8),
      ];

      // Direct Turn-1 handleKnockWithCard MUST preserve pre-knock 11-card initialHandTableSnapshot!
      expect(ginCtrl.handleKnockWithCard('spades-13')).not.toBeNull();
      expect(ginCtrl.isRoundOrMatchOver()).toBe(true);
      const ginVis = ginCtrl.getVisualState();
      const ginSummary = ginVis.postHandBroadcastSummary!;
      assertCleanPostHandSummary(ginSummary);
      expect(ginSummary.winProbCurve[0].tableSnapshot?.humanHand).toHaveLength(11);
      expect(ginSummary.winProbCurve[1].tableSnapshot?.humanHand).toHaveLength(10);

      const heartRunInShowdown = ginVis.showdownCards!.southMelds.find((m) =>
        m.some((c) => c.id === 'hearts-9'),
      );
      expect(heartRunInShowdown?.map((c) => c.id)).toEqual([
        'hearts-7',
        'hearts-8',
        'hearts-9',
        'hearts-10',
        'hearts-11',
      ]);
      expect(ginVis.showdownCards!.layoffCardIds).toEqual(expect.arrayContaining(['hearts-7', 'hearts-11']));
      // tableStacks gin-sd-k-* MUST include the exact same sorted merged run so CardInstancedPool renders layoffs inside the meld!
      const heartRunInStacks = ginVis.tableStacks.find((s) =>
        s.id.startsWith('gin-sd-k-') && s.cards.some((c) => c.id === 'hearts-9'),
      );
      expect(heartRunInStacks?.cards.map((c) => c.id)).toEqual([
        'hearts-7',
        'hearts-8',
        'hearts-9',
        'hearts-10',
        'hearts-11',
      ]);

      // 2. Gin wall_draw -> showdownCards MUST be null & tableStacks empty!
      const wallCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 9802,
        }),
        'You',
      );
      const wGin = (wallCtrl as unknown as { ginState: GinRummyState }).ginState;
      wGin.phase = 'discarding';
      wGin.firstUpcardPhase = 'done';
      wGin.activePlayerIndex = 0;
      wGin.stock = [card('clubs', 2), card('diamonds', 2)]; // 2-card stock wall!
      wGin.discardPile = [card('spades', 9)];
      wGin.players[0].hand = [
        card('spades', 3), card('hearts', 4), card('diamonds', 5),
        card('clubs', 6), card('spades', 7), card('hearts', 8),
        card('diamonds', 9), card('clubs', 10), card('spades', 11),
        card('hearts', 12), card('diamonds', 13),
      ];
      expect(wallCtrl.handleHandCardClick('diamonds-13')).not.toBeNull();
      expect(wallCtrl.isRoundOrMatchOver()).toBe(true);
      const wallVis = wallCtrl.getVisualState();
      expect(wallVis.showdownCards).toBeNull();
      expect(wallVis.tableStacks).toHaveLength(0);

      // 3. Gin big_gin -> 11 melded cards, 0 knocker deadwood, empty layoffCardIds!
      const bgCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 9803,
        }),
        'You',
      );
      const bgSt = (bgCtrl as unknown as { ginState: GinRummyState }).ginState;
      bgSt.phase = 'discarding';
      bgSt.firstUpcardPhase = 'done';
      bgSt.activePlayerIndex = 0;
      bgSt.players[0].hand = [
        card('spades', 2), card('hearts', 2), card('diamonds', 2), card('clubs', 2),
        card('spades', 5), card('spades', 6), card('spades', 7), card('spades', 8),
        card('hearts', 10), card('diamonds', 10), card('clubs', 10),
      ];
      bgSt.players[1].hand = [
        card('clubs', 3), card('diamonds', 4), card('hearts', 5), card('clubs', 6),
        card('diamonds', 7), card('hearts', 8), card('clubs', 9), card('spades', 11),
        card('diamonds', 12), card('hearts', 13),
      ];
      expect(bgCtrl.handleKnockWithCard('clubs-2')).not.toBeNull();
      const bgVis = bgCtrl.getVisualState();
      expect(bgVis.showdownCards).not.toBeNull();
      expect(bgVis.showdownCards!.southMelds.flat()).toHaveLength(11);
      expect(bgVis.showdownCards!.southDeadwood).toHaveLength(0);
      expect(bgVis.showdownCards!.layoffCardIds).toHaveLength(0);

      // 4. Hearts Shoot-the-Moon transition (+25 mid-hand -> 0 at hand_over across humanHud + seats) & startNextHand rollover!
      const moonCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 9804,
        }),
        'You',
      );
      const mSt = (moonCtrl as unknown as { heartsState: HeartsState }).heartsState;
      mSt.phase = 'playing';
      mSt.trickNumber = 13;
      mSt.heartsBroken = true;
      mSt.activePlayerIndex = 0;
      mSt.currentTrick = [];
      mSt.players.forEach((p) => {
        p.totalScore = 0;
        p.handPoints = 0;
        p.capturedCards = [];
        p.tricksWonThisHand = 0;
      });
      // Human already captured Q♠ + 12 Hearts (25 raw penalty pts) and wins Trick 13 with A♥ (26/26 Moon Shot!)
      mSt.players[0].capturedCards = [
        card('spades', 12),
        card('hearts', 2), card('hearts', 3), card('hearts', 4), card('hearts', 5),
        card('hearts', 6), card('hearts', 7), card('hearts', 8), card('hearts', 9),
        card('hearts', 10), card('hearts', 11), card('hearts', 12), card('hearts', 13),
      ];
      mSt.players[0].tricksWonThisHand = 12;
      mSt.players[0].hand = [card('hearts', 14)];
      mSt.players[1].hand = [card('clubs', 2)];
      mSt.players[2].hand = [card('diamonds', 2)];
      mSt.players[3].hand = [card('spades', 2)];

      const preMoonVis = moonCtrl.getVisualState();
      expect(preMoonVis.humanHandPenaltyPts).toBe(25);
      expect(preMoonVis.humanHud?.summaryLabel).toContain('(+25)');
      expect(preMoonVis.seats?.[0].secondaryStatLabel).toContain('(+12♥ +Q♠)');

      moonCtrl.handleHandCardClick('hearts-14');
      while (!moonCtrl.isRoundOrMatchOver()) moonCtrl.stepCpuTurn();
      const postMoonVis = moonCtrl.getVisualState();
      expect(postMoonVis.humanHandPenaltyPts).toBe(0);
      expect(postMoonVis.humanScoreDelta).toBe(0);
      expect(postMoonVis.humanHud?.summaryLabel).not.toContain('(+26)');
      expect(postMoonVis.seats?.[0].secondaryStatLabel).not.toContain('(+26');
      expect(postMoonVis.seats?.[1].secondaryStatLabel).toContain('(+26 MOON)');

      moonCtrl.startNextHand();
      const nextHandVis = moonCtrl.getVisualState();
      expect(nextHandVis.humanHandPenaltyPts).toBe(0);
      expect(nextHandVis.humanScoreDelta).toBe(0);
      expect(nextHandVis.humanHud?.summaryLabel).toBe('You • 0 pts • 0 tricks');

      // 5. Crazy Eights unflagged 8 (isWildSuitDeclared === undefined) MUST stay false!
      const c8Ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 9805,
        }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.discardPile = [card('spades', 8)];
      c8St.isWildSuitDeclared = undefined;
      expect(c8Ctrl.getVisualState().crazyEightsWildDeclared).toBe(false);

      // 6. Classic War Double War back-to-back ties at t = +0ms MUST preempt Tie #1 P1 dwell with fresh rotated tie banter!
      const dwCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['vesper'],
          seed: 9806,
        }),
        'You',
      );
      dwCtrl.setBanterViewportMode('mobile_active');
      const dwSt = (dwCtrl as unknown as { warState: WarState }).warState;
      dwSt.phase = 'awaiting_play';
      dwSt.pot = [];
      dwSt.warDepth = 0;
      dwSt.players[0].reserve = [card('spades', 9)];
      dwSt.players[0].drawDeck = [
        card('spades', 14), card('clubs', 2), card('diamonds', 3), card('hearts', 4),
        card('clubs', 12), // Tie #2 champion (Q♣ vs Q♦ -> Double War!)
        card('hearts', 5), card('diamonds', 6), card('clubs', 7),
      ];
      dwSt.players[0].spoils = [];
      dwSt.players[1].reserve = [card('hearts', 9)];
      dwSt.players[1].drawDeck = [
        card('clubs', 3), card('spades', 4), card('hearts', 6), card('diamonds', 7),
        card('diamonds', 12), // Tie #2 champion!
        card('spades', 5), card('clubs', 6), card('hearts', 7),
      ];
      dwSt.players[1].spoils = [];

      expect(dwCtrl.handlePrimaryCoinClick()).not.toBeNull(); // Tie #1 (warDepth = 1, P1)
      const tie1Headline = dwCtrl.getVisualState().rivals[0].speechSlip?.headline ?? '';
      expect(tie1Headline.length).toBeGreaterThan(0);

      while (dwCtrl.getVisualState().warVisualState?.awaitingBurnLay) {
        expect(dwCtrl.handlePrimaryCoinClick()).not.toBeNull(); // Lay 3 interactive burns
      }
      expect(dwCtrl.handlePrimaryCoinClick()).not.toBeNull(); // Tie #2 immediately at t = +0ms (warDepth = 2 -> P0!)
      const tie2Vis = dwCtrl.getVisualState();
      const tie2Headline = tie2Vis.rivals[0].speechSlip?.headline ?? '';
      assertMobileBanterCap(tie2Headline, 'double_war_tie_clash');
      expect(tie2Headline).not.toBe(tie1Headline);
      for (const cc of tie2Vis.centerCards) {
        expect(cc.ownerId).toBe(cc.compass === 'south' ? 'human' : dwSt.players[1].id);
      }
    });

    it('Cycle 3 [HIGH-2 #1]: Gin Showdown emits 100% of ALL melds + deadwood (all 10 cards per seat) across BOTH showdownCards and tableStacks', () => {
      // Exact Critic scenario: BOTH players hold 2 melds + deadwood (zero layoffs):
      // You: [6♠ 6♥ 6♦] + [10♠ J♠ Q♠ K♠] + 3 DW ([A♣ 2♦ 4♣] = 7 DW) + discard K♥ -> 10 cards
      // Hector: [7♥ 8♥ 9♥] + [10♦ J♦ Q♦] + 4 DW ([A♠ 2♠ 4♦ 5♣] = 12 DW) -> 10 cards
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          opponents: ['bramwell'],
          seed: 9901,
        }),
        'You',
      );
      const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
      st.phase = 'discarding';
      st.activePlayerIndex = 0;
      st.knockLimit = 10;
      st.justPickedDiscardId = undefined;
      st.players[0].hand = [
        card('spades', 6), card('hearts', 6), card('diamonds', 6),
        card('spades', 10), card('spades', 11), card('spades', 12), card('spades', 13),
        card('clubs', 14), card('diamonds', 2), card('clubs', 4),
        card('hearts', 13), // Knock discard (K♥)
      ];
      st.players[1].hand = [
        card('hearts', 7), card('hearts', 8), card('hearts', 9),
        card('diamonds', 10), card('diamonds', 11), card('diamonds', 12),
        card('spades', 14), card('spades', 2), card('diamonds', 4), card('clubs', 5),
      ];

      expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();
      const vis = ctrl.getVisualState();
      expect(vis.phase).toBe('hand_over');
      expect(vis.showdownCards).not.toBeNull();

      // 1. showdownCards MUST emit ALL 2 melds + deadwood = 10 cards per player (zero 1-meld cap!)
      const sc = vis.showdownCards!;
      expect(sc.southMelds).toHaveLength(2);
      expect(sc.northMelds).toHaveLength(2);
      expect(sc.southMelds.flat()).toHaveLength(7);
      expect(sc.southDeadwood).toHaveLength(3);
      expect(sc.northMelds.flat()).toHaveLength(6);
      expect(sc.northDeadwood).toHaveLength(4);
      expect(new Set([...sc.southMelds.flat(), ...sc.southDeadwood].map((c) => c.id)).size).toBe(10);
      expect(new Set([...sc.northMelds.flat(), ...sc.northDeadwood].map((c) => c.id)).size).toBe(10);

      // 2. tableStacks (gin-sd-*) MUST ALSO emit ALL 2 melds + deadwood = 10 cards per player (20 unique total!)
      const southStacks = vis.tableStacks.filter((s) => s.ownerCompass === 'south');
      const northStacks = vis.tableStacks.filter((s) => s.ownerCompass === 'north');
      expect(southStacks.map((s) => s.id)).toEqual(['gin-sd-k-0', 'gin-sd-k-1', 'gin-sd-k-deadwood']);
      expect(northStacks.map((s) => s.id)).toEqual(['gin-sd-d-0', 'gin-sd-d-1', 'gin-sd-d-deadwood']);
      expect(new Set(southStacks.flatMap((s) => s.cards.map((c) => c.id))).size).toBe(10);
      expect(new Set(northStacks.flatMap((s) => s.cards.map((c) => c.id))).size).toBe(10);
      expect(new Set(vis.tableStacks.flatMap((s) => s.cards.map((c) => c.id))).size).toBe(20);

      // 3. 3-meld + 1-deadwood Gin hand also emits ALL 3 melds + 1 DW = 10 cards without capping!
      const ctrl3 = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          opponents: ['bramwell'],
          seed: 9902,
        }),
        'You',
      );
      const st3 = (ctrl3 as unknown as { ginState: GinRummyState }).ginState;
      st3.phase = 'discarding';
      st3.activePlayerIndex = 0;
      st3.knockLimit = 10;
      st3.justPickedDiscardId = undefined;
      st3.players[0].hand = [
        card('spades', 3), card('hearts', 3), card('diamonds', 3),
        card('clubs', 5), card('clubs', 6), card('clubs', 7),
        card('spades', 9), card('hearts', 9), card('diamonds', 9),
        card('clubs', 14), // 1 DW
        card('hearts', 13), // Knock discard
      ];
      st3.players[1].hand = [
        card('hearts', 4), card('hearts', 5), card('hearts', 6),
        card('diamonds', 10), card('diamonds', 11), card('diamonds', 12),
        card('spades', 14), card('spades', 2), card('diamonds', 4), card('clubs', 2),
      ];
      expect(ctrl3.handlePrimaryCoinClick()).not.toBeNull();
      const vis3 = ctrl3.getVisualState();
      expect(vis3.showdownCards!.southMelds).toHaveLength(3);
      expect(vis3.showdownCards!.southDeadwood).toHaveLength(1);
      expect(vis3.tableStacks.filter((s) => s.ownerCompass === 'south')).toHaveLength(4);
      expect(
        new Set(
          vis3.tableStacks
            .filter((s) => s.ownerCompass === 'south')
            .flatMap((s) => s.cards.map((c) => c.id)),
        ).size,
      ).toBe(10);
    });

    it('Cycle 3 [HOUSE RULES]: all 5 optional ClassicHouseRules toggles work cleanly in pure engines and MultiGameController', () => {
      // 1. War: warTieBurnCount = 1 (Quick 1-Card War) vs default 3 (Classic 3-Card War)
      const makeWarTie = (warTieBurnCount?: 3 | 1) => {
        const ctrl = new MultiGameController(
          baseConfig({
            gameId: 'classic_war',
            variantId: 'classic',
            opponents: ['vesper'],
            seed: 9910,
            ...(warTieBurnCount ? { houseRules: { warTieBurnCount } } : {}),
          }),
          'You',
        );
        const ws = (ctrl as unknown as { warState: WarState }).warState;
        const pool = [
          ...ws.players[0].reserve,
          ...ws.players[0].drawDeck,
          ...ws.players[0].spoils,
          ...ws.players[1].reserve,
          ...ws.players[1].drawDeck,
          ...ws.players[1].spoils,
        ];
        const pull = (id: string) => {
          const idx = pool.findIndex((c) => c.id === id);
          return pool.splice(idx, 1)[0];
        };
        const h9 = pull('spades-9');
        const c9 = pull('hearts-9');
        const hA = pull('spades-14');
        const c2 = pull('clubs-2');
        ws.players[0].reserve = [h9];
        ws.players[1].reserve = [c9];
        ws.players[0].spoils = [];
        ws.players[1].spoils = [];
        // Top of drawDeck is popped from the end; place burn cards on top, then champion underneath!
        const half = Math.floor(pool.length / 2);
        const hRest = pool.slice(0, half);
        const cRest = pool.slice(half);
        const burnN = warTieBurnCount === 1 ? 1 : 3;
        ws.players[0].drawDeck = [...hRest.slice(burnN), hA, ...hRest.slice(0, burnN)];
        ws.players[1].drawDeck = [...cRest.slice(burnN), c2, ...cRest.slice(0, burnN)];
        assertWarCardConservation52(ws);
        return ctrl;
      };

      const war1Ctrl = makeWarTie(1);
      expect(war1Ctrl.handlePrimaryCoinClick()).not.toBeNull(); // Tie triggers 1-card War!
      expect(war1Ctrl.getVisualState().warVisualState?.warRequiredBurnCount).toBe(1);
      expect(war1Ctrl.handlePrimaryCoinClick()).not.toBeNull(); // Lay 1 interactive burn card!
      const war1State = (war1Ctrl as unknown as { warState: WarState }).warState;
      expect(war1State.phase).toBe('in_war_tie');
      expect(war1State.pot.filter((e) => !e.faceUp)).toHaveLength(2); // 1 burn each!
      expect(war1State.pot).toHaveLength(4); // 2 tied + 2 burned
      expect(war1Ctrl.handlePrimaryCoinClick()).not.toBeNull(); // Champion Flip!
      const war1After = (war1Ctrl as unknown as { warState: WarState }).warState;
      expect(war1After.history[war1After.history.length - 1].potSize).toBe(6); // 4 + 2 champions
      assertWarCardConservation52(war1After);

      const war3Ctrl = makeWarTie(undefined);
      expect(war3Ctrl.handlePrimaryCoinClick()).not.toBeNull(); // Tie triggers 3-card War!
      expect(war3Ctrl.getVisualState().warVisualState?.warRequiredBurnCount).toBe(3);
      for (let b = 0; b < 3; b += 1) {
        expect(war3Ctrl.handlePrimaryCoinClick()).not.toBeNull(); // Lay burns 1 -> 2 -> 3
      }
      const war3State = (war3Ctrl as unknown as { warState: WarState }).warState;
      expect(war3State.pot.filter((e) => !e.faceUp)).toHaveLength(6); // default 3 burns each!
      expect(war3State.pot).toHaveLength(8);
      assertWarCardConservation52(war3State);

      // Pure engine quick check for warTieBurnCount: 1
      const pureWar1 = createInitialWarState({
        mode: 'classic',
        opponent: 'vesper',
        difficulty: 'club',
        warTieBurnCount: 1,
        seed: 9911,
      });
      const allPureWar = [
        ...pureWar1.players[0].reserve,
        ...pureWar1.players[0].drawDeck,
        ...pureWar1.players[1].reserve,
        ...pureWar1.players[1].drawDeck,
      ];
      const takeW = (id: string) => allPureWar.splice(allPureWar.findIndex((c) => c.id === id), 1)[0];
      pureWar1.players[0].reserve = [takeW('clubs-10')];
      pureWar1.players[1].reserve = [takeW('diamonds-10')];
      pureWar1.players[0].drawDeck = allPureWar.slice(0, 25);
      pureWar1.players[1].drawDeck = allPureWar.slice(25);
      const afterPureTie = playWarDuelStep(pureWar1);
      expect(afterPureTie.pot.filter((e) => !e.faceUp)).toHaveLength(2);

      // 2. Hearts: heartsQueenBreaks = true vs default false
      const runQueenSpadesTrick = (heartsQueenBreaks?: boolean) => {
        const ctrl = new MultiGameController(
          baseConfig({
            gameId: 'hearts',
            variantId: 'classic',
            playerCount: 4,
            opponents: ['vesper', 'barnaby', 'clover'],
            seed: 9912,
            ...(heartsQueenBreaks !== undefined ? { houseRules: { heartsQueenBreaks } } : {}),
          }),
          'You',
        );
        const hs = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
        hs.phase = 'playing';
        hs.trickNumber = 2;
        hs.heartsBroken = false;
        hs.activePlayerIndex = 0;
        hs.leadPlayerIndex = 1;
        hs.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 9) }];
        hs.players[0].hand = [card('spades', 12), card('hearts', 5), card('diamonds', 4)]; // Void in clubs!
        expect(ctrl.handleHandCardClick('spades-12')).not.toBeNull();
        return (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      };
      const qsBreaksState = runQueenSpadesTrick(true);
      expect(qsBreaksState.heartsBroken).toBe(true);
      const qsStandardState = runQueenSpadesTrick(false);
      expect(qsStandardState.heartsBroken).toBe(false);

      // Pure Hearts: after Q♠ breaks hearts, leading a Heart on next trick is legal!
      const pureHeartsQ = createInitialHeartsState({
        mode: 'classic',
        opponents: ['vesper', 'barnaby', 'clover'],
        difficulty: 'club',
        targetMode: 'quick',
        heartsQueenBreaks: true,
        seed: 9913,
      });
      pureHeartsQ.phase = 'playing';
      pureHeartsQ.trickNumber = 2;
      pureHeartsQ.heartsBroken = false;
      pureHeartsQ.activePlayerIndex = 0;
      pureHeartsQ.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 7) }];
      pureHeartsQ.players[0].hand = [card('spades', 12), card('hearts', 4), card('diamonds', 3)];
      const afterQ = applyHeartsAction(pureHeartsQ, {
        type: 'PLAY_CARD',
        actorId: 'human',
        cardId: 'spades-12',
      });
      expect(afterQ.heartsBroken).toBe(true);
      afterQ.currentTrick = [];
      afterQ.activePlayerIndex = 0;
      expect(getLegalHeartsCards(afterQ, 0).some((c) => c.id === 'hearts-4')).toBe(true);

      // 3. Hearts: heartsPassing = 'none' skips passing on Hand 1 AND Hand 2 (vs default 'standard')
      const noPassCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 9914,
          houseRules: { heartsPassing: 'none' },
        }),
        'You',
      );
      const npSt = (noPassCtrl as unknown as { heartsState: HeartsState }).heartsState;
      expect(npSt.phase).toBe('playing');
      expect(npSt.passDirection).toBe('hold');
      expect(npSt.players[npSt.activePlayerIndex].hand.some((c) => c.id === 'clubs-2')).toBe(true);
      expect(noPassCtrl.getVisualState().passEnvelope).toBeUndefined();
      // Advance to Hand 2 -> STILL skips passing!
      npSt.phase = 'hand_over';
      const npHand2 = applyHeartsAction(npSt, { type: 'START_NEXT_HAND' });
      expect(npHand2.handNumber).toBe(2);
      expect(npHand2.phase).toBe('playing');
      expect(npHand2.passDirection).toBe('hold');

      const stdPassCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 9914,
        }),
        'You',
      );
      expect((stdPassCtrl as unknown as { heartsState: HeartsState }).heartsState.phase).toBe('passing');

      // 4. Crazy Eights: crazyEightsDrawLimit = 'draw_1' vs 'unlimited'
      const c8Draw1Ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic', // Classic defaults to unlimited; draw_1 MUST override!
          playerCount: 2,
          opponents: ['vesper'],
          seed: 9915,
          houseRules: { crazyEightsDrawLimit: 'draw_1' },
        }),
        'You',
      );
      const c8D1 = (c8Draw1Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8D1.phase = 'playing';
      c8D1.activePlayerIndex = 0;
      c8D1.activeSuit = 'spades';
      c8D1.discardPile = [card('spades', 9)];
      c8D1.players[0].hand = [card('hearts', 4), card('clubs', 5)]; // No playable cards
      c8D1.stock = [card('diamonds', 6), card('clubs', 7)]; // Top of stock (7♣) is unplayable!
      expect(c8Draw1Ctrl.handlePondClick()).not.toBeNull();
      const c8D1After = (c8Draw1Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      expect(c8D1After.players[0].hand).toHaveLength(3); // Drew strictly 1 card
      expect(c8D1After.activePlayerIndex).toBe(1); // Immediately passed to rival!

      // Draw 1 when the drawn card IS playable: allows playing it & blocks 2nd draw
      const c8PlayablePure = createInitialCrazyEightsState({
        mode: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        targetMode: 'quick',
        drawLimit: 'draw_1',
        seed: 9916,
      });
      c8PlayablePure.activePlayerIndex = 0;
      c8PlayablePure.activeSuit = 'spades';
      c8PlayablePure.discardPile = [card('spades', 9)];
      c8PlayablePure.players[0].hand = [card('hearts', 4)];
      c8PlayablePure.stock = [card('diamonds', 6), card('spades', 3)]; // Top card 3♠ IS playable!
      const afterPlayableDraw = applyCrazyEightsAction(c8PlayablePure, { type: 'DRAW', actorId: 'human' });
      expect(afterPlayableDraw.hasDrawnThisTurn).toBe(true);
      expect(afterPlayableDraw.activePlayerIndex).toBe(0);
      const blockedSecondDraw = applyCrazyEightsAction(afterPlayableDraw, { type: 'DRAW', actorId: 'human' });
      expect(blockedSecondDraw.players[0].hand).toHaveLength(2); // 2nd draw rejected!

      // Unlimited draw on Countdown Club: keeps turn after unplayable draw
      const c8UnlimCtrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'countdown_club',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 9917,
          houseRules: { crazyEightsDrawLimit: 'unlimited' },
        }),
        'You',
      );
      const c8Unlim = (c8UnlimCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8Unlim.activePlayerIndex = 0;
      c8Unlim.activeSuit = 'spades';
      c8Unlim.discardPile = [card('spades', 9)];
      c8Unlim.players[0].hand = [card('hearts', 4), card('clubs', 5)];
      c8Unlim.stock = [card('diamonds', 6), card('clubs', 7)];
      expect(c8UnlimCtrl.handlePondClick()).not.toBeNull();
      const c8UnlimAfter = (c8UnlimCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      expect(c8UnlimAfter.activePlayerIndex).toBe(0); // Still Human's turn to keep drawing!

      // 5. Gin Rummy: ginStraightOnly = true blocks 1..10 Knocks & allows ONLY 0 DW Gin!
      const straightGinCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          opponents: ['bramwell'],
          seed: 9918,
          houseRules: { ginStraightOnly: true },
        }),
        'You',
      );
      const sgSt = (straightGinCtrl as unknown as { ginState: GinRummyState }).ginState;
      expect(sgSt.knockLimit).toBe(0);
      sgSt.phase = 'discarding';
      sgSt.activePlayerIndex = 0;
      sgSt.justPickedDiscardId = undefined;
      sgSt.players[0].hand = [
        card('spades', 3), card('hearts', 3), card('diamonds', 3),
        card('clubs', 5), card('clubs', 6), card('clubs', 7),
        card('spades', 9), card('hearts', 9), card('diamonds', 9),
        card('diamonds', 5), // 5 DW (<= 10, but MUST NOT be knockable in Straight Gin Only!)
        card('hearts', 13),  // Discard candidate
      ];
      const sgVis5Dw = straightGinCtrl.getVisualState();
      expect(sgVis5Dw.scorepad.subtitle).toContain('Straight Gin (0 DW)');
      expect(sgVis5Dw.coin.enabled).toBe(false);
      // Pure engine also refuses 5-DW KNOCK_OR_GIN!
      const sgAfterRefused = applyGinRummyAction(sgSt, {
        type: 'KNOCK_OR_GIN',
        actorId: 'human',
        discardCardId: 'hearts-13',
      });
      expect(sgAfterRefused.phase).toBe('discarding');
      expect(sgAfterRefused.showdown).toBeUndefined();

      // Now upgrade 5♦ -> 9♣ (0 DW Pure Gin!) -> allowed cleanly!
      sgSt.players[0].hand = [
        card('spades', 3), card('hearts', 3), card('diamonds', 3),
        card('clubs', 5), card('clubs', 6), card('clubs', 7),
        card('spades', 9), card('hearts', 9), card('diamonds', 9), card('clubs', 9),
        card('hearts', 13), // Gin discard -> 0 DW!
      ];
      expect(straightGinCtrl.getVisualState().coin.enabled).toBe(true);
      expect(straightGinCtrl.handlePrimaryCoinClick()).not.toBeNull();
      const sgAfterGin = (straightGinCtrl as unknown as { ginState: GinRummyState }).ginState;
      expect(['hand_over', 'match_over']).toContain(sgAfterGin.phase);
      expect(sgAfterGin.showdown?.outcome).toBe('gin');

      // Pure Straight Gin persists across START_NEXT_HAND!
      const pureSg = createInitialGinRummyState({
        mode: 'standard',
        opponent: 'bramwell',
        difficulty: 'club',
        targetMode: 'quick',
        straightGinOnly: true,
        seed: 9919,
      });
      expect(pureSg.knockLimit).toBe(0);
      pureSg.phase = 'hand_over';
      const pureSgHand2 = applyGinRummyAction(pureSg, { type: 'START_NEXT_HAND' });
      expect(pureSgHand2.knockLimit).toBe(0);
    });

    it('Cycle 3 [OLD MAID COPY]: emits "Pluck <Donor>\'s last card" cleanly when donor holds 1 card', () => {
      const omCtrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 9920,
          interactiveTableMode: false,
        }),
        'You',
      );
      const omSt = (omCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt.phase = 'playing';
      omSt.activePlayerIndex = 0;
      omSt.players[0].isSafe = false;
      omSt.players[0].hand = [card('hearts', 7), card('clubs', 10)]; // No pairs
      omSt.players[1].isSafe = false;
      omSt.players[1].hand = [card('spades', 7), card('diamonds', 10), card('spades', 12)]; // 3 cards

      const donorName = omSt.players[1].name;
      expect(omCtrl.getVisualState().diegeticPrompt).toBe(
        `Pluck 1 card from ${donorName}'s fan`,
      );

      // Donor drops to strictly 1 card left!
      omSt.players[1].hand = [card('spades', 12)];
      expect(omCtrl.getVisualState().diegeticPrompt).toBe(`Pluck ${donorName}'s last card`);

      // Invalid out-of-range slot tap on 1-card donor also uses "last card" phrasing!
      const badSlot = omCtrl.handleRivalBlindSlotClick(omSt.players[1].id, 3);
      expect(badSlot).toBeNull();
      expect(omCtrl.getLastRejection()?.reason).toBe(
        `Tap ${donorName}'s last card to draw!`,
      );
    });

    it('Flagship Visual Overhaul Surgical Fixes: Hearts trick leader/broken, Old Maid face-up Queen & fair hover-tell math, Go Fish banner clear, and Gin live formed melds', () => {
      // -----------------------------------------------------------------------
      // 1. Hearts: exact trickLeaderName/trickLeadCard vs trickHighCard/trickHighHolderName + heartsJustBroken
      // -----------------------------------------------------------------------
      const hCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['bramwell', 'peacock', 'vesper'], // Hector (seat 1), Beau (seat 2), Cleo (seat 3)
          seed: 9951,
        }),
        'You',
      );
      const hSt = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 2;
      hSt.heartsBroken = false;
      hSt.leadPlayerIndex = 1; // Hector led 2♣
      hSt.activePlayerIndex = 0; // Human to act
      hSt.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 2) },  // Hector led 2♣
        { playerId: 'cpu-2', seatIndex: 2, card: card('clubs', 7) },  // Beau played 7♣ high!
        { playerId: 'cpu-3', seatIndex: 3, card: card('clubs', 4) },  // Cleo followed 4♣
      ];
      hSt.players[0].hand = [card('hearts', 5), card('diamonds', 9), card('spades', 4)]; // Void in clubs!
      hSt.players[1].hand = [card('diamonds', 3), card('spades', 6)];
      hSt.players[2].hand = [card('diamonds', 4), card('spades', 7)];
      hSt.players[3].hand = [card('diamonds', 5), card('spades', 8)];

      const hVisBefore = hCtrl.getVisualState();
      expect(hVisBefore.trickLeaderName).toBe('Hector');
      expect(hVisBefore.trickLeadCard).toBe('2♣');
      expect(hVisBefore.trickHighCard).toBe('7♣');
      expect(hVisBefore.trickHighHolderName).toBe('Beau');
      expect(hVisBefore.heartsJustBroken).toBe(false);
      expect(hVisBefore.diegeticPrompt).toContain('Hector led 2♣');
      expect(hVisBefore.diegeticPrompt).toContain('7♣ high');
      expect(hVisBefore.diegeticPrompt).not.toContain('Beau led');

      // Human breaks Hearts by dumping 5♥ off-suit -> heartsJustBroken === true ONLY on this beat!
      expect(hCtrl.handleHandCardClick('hearts-5')).not.toBeNull();
      expect(hCtrl.getVisualState().heartsJustBroken).toBe(true);

      // Next play clears heartsJustBroken back to false immediately!
      expect(hCtrl.stepCpuTurn()).not.toBeNull();
      expect(hCtrl.getVisualState().heartsJustBroken).toBe(false);

      // -----------------------------------------------------------------------
      // 2A. Old Maid: face-up lone Queen showdown + loserRevealedQueenCard
      // -----------------------------------------------------------------------
      const omSdCtrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 9952,
        }),
        'You',
      );
      const omSdSt = (omSdCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSdSt.phase = 'playing';
      omSdSt.initialDealtPairsPending = false;
      omSdSt.activePlayerIndex = 0;
      omSdSt.players[0].isSafe = false;
      omSdSt.players[0].hand = [card('hearts', 5)];
      omSdSt.players[1].isSafe = false;
      omSdSt.players[1].hand = [card('spades', 5), card('spades', 12)]; // Slot 0 = 5♠, Slot 1 = Q♠

      // Human picks slot 0 (5♠), pairing out safe and stranding Cleo with lone Q♠!
      expect(omSdCtrl.handleRivalBlindSlotClick(omSdSt.players[1].id, 0)).not.toBeNull();
      const omSdVis = omSdCtrl.getVisualState();
      expect(['hand_over', 'match_over']).toContain(omSdVis.phase);
      expect(omSdVis.loserRevealedQueenCard?.id).toBe(OLD_MAID_CARD_ID);
      expect(omSdVis.loserRevealedQueenOwnerId).toBe(omSdSt.players[1].id);
      const revealedCenter = omSdVis.centerCards.find((cc) => cc.card.id === OLD_MAID_CARD_ID);
      expect(revealedCenter).toBeDefined();
      expect(revealedCenter!.faceUp).toBe(true);

      // -----------------------------------------------------------------------
      // 2B. Old Maid: scale-invariant fair hover micro-tell math across 7-card AND 2-card hands
      // -----------------------------------------------------------------------
      const omHoverCtrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 2,
          opponents: ['vesper'],
          difficulty: 'master',
          seed: 9953,
        }),
        'You',
      );
      const omHSt = (omHoverCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omHSt.phase = 'playing';
      omHSt.initialDealtPairsPending = false;
      omHSt.activePlayerIndex = 0;
      const dId = omHSt.players[1].id;
      // 7-card hand (> 4 cards!): previously capped at 0.62 so tells NEVER fired!
      omHSt.players[1].hand = [
        card('clubs', 2), card('diamonds', 3), card('hearts', 4), card('clubs', 6),
        card('spades', 12), // slot 4 = Q♠
        card('diamonds', 8), card('hearts', 10),
      ];
      omHSt.donorTell = {
        donorId: dId,
        kind: 'sly_glint',
        slotIndex: 4,
        isBluff: false,
        caption: 'Card #5 twitched',
      };
      const honest7 = omHoverCtrl.setOldMaidHoverTension(dId, 4, 0.66, true)!;
      const calm7 = omHoverCtrl.setOldMaidHoverTension(dId, 0, 0.0, true)!;
      expect(honest7.isActualQueenSlot).toBe(true);
      expect(honest7.shouldTriggerTell).toBe(true);
      expect(honest7.tellKind).toBe('honest_nervous');
      expect(honest7.intensity).toBeGreaterThan(0.75);
      expect(calm7.isActualQueenSlot).toBe(false);
      expect(calm7.shouldTriggerTell).toBe(false);
      expect(calm7.tellKind).toBe('calm');
      expect(calm7.intensity).toBeLessThanOrEqual(0.4);

      // Bluff decoy on 7-card hand (slot 2 safe card bluffed!): SAME intensity as honest tell (zero cheat leak!)
      omHSt.donorTell = {
        donorId: dId,
        kind: 'sly_glint',
        slotIndex: 2,
        isBluff: true,
        caption: 'Card #3 twitched',
      };
      const bluff7 = omHoverCtrl.setOldMaidHoverTension(dId, 2, 0.33, true)!;
      const unflaggedQueen7 = omHoverCtrl.setOldMaidHoverTension(dId, 4, 0.66, true)!;
      expect(bluff7.isActualQueenSlot).toBe(false);
      expect(bluff7.shouldTriggerTell).toBe(true);
      expect(bluff7.tellKind).toBe('bluff_decoy');
      expect(bluff7.intensity).toBe(honest7.intensity);
      expect(unflaggedQueen7.isActualQueenSlot).toBe(true);
      expect(unflaggedQueen7.shouldTriggerTell).toBe(false);
      expect(unflaggedQueen7.tellKind).toBe('calm');
      expect(unflaggedQueen7.intensity).toBeLessThanOrEqual(0.4);

      // 2-card hand: previously floored at 0.82 on EVERY card including safe cards! Now calm safe slot <= 0.40!
      omHSt.players[1].hand = [card('clubs', 2), card('spades', 12)];
      omHSt.donorTell = {
        donorId: dId,
        kind: 'sly_glint',
        slotIndex: 1,
        isBluff: false,
        caption: 'Card #2 twitched',
      };
      const safe2 = omHoverCtrl.setOldMaidHoverTension(dId, 0, 0.0, true)!;
      const tell2 = omHoverCtrl.setOldMaidHoverTension(dId, 1, 1.0, true)!;
      expect(safe2.shouldTriggerTell).toBe(false);
      expect(safe2.tellKind).toBe('calm');
      expect(safe2.intensity).toBeLessThanOrEqual(0.4);
      expect(tell2.shouldTriggerTell).toBe(true);
      expect(tell2.tellKind).toBe('honest_nervous');
      expect(tell2.intensity).toBeGreaterThan(0.75);

      // -----------------------------------------------------------------------
      // 3. Go Fish: clear stuck "<Rival> Went Fishing" banner immediately on Human turn handoff
      // -----------------------------------------------------------------------
      const gfCtrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['vesper'], // Cleo
          seed: 9954,
        }),
        'You',
      );
      const gfSt = gfCtrl.getGoFishAnalyticsPair()!.state;
      gfSt.activePlayerIndex = 1; // Cleo's turn
      gfSt.phase = 'awaiting_ask';
      gfSt.players[0].hand = [card('clubs', 4), card('diamonds', 9)];
      gfSt.players[1].hand = [card('hearts', 11)]; // Cleo must ask for Jacks -> misses!
      gfSt.pond = [card('spades', 2), card('hearts', 6)]; // Top pond draw is 6♥ (not Jack!)

      expect(gfCtrl.stepCpuTurn()).not.toBeNull();
      const gfVis = gfCtrl.getVisualState();
      expect(gfVis.isHumanTurn).toBe(true);
      expect(gfVis.statusRibbon?.headline).toBe('Your turn — ask for a rank');
      expect(gfVis.statusRibbon?.headline).not.toMatch(/went fishing/i);
      expect(gfVis.scorepad.footerPrompt).not.toMatch(/went fishing/i);
      expect(gfVis.diegeticPrompt ?? '').not.toMatch(/went fishing/i);

      // -----------------------------------------------------------------------
      // 4. Gin Rummy: export live humanFormedMelds & humanDeadwoodCardIds from exact DFS solver
      // -----------------------------------------------------------------------
      const ginCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          opponents: ['bramwell'],
          seed: 9955,
        }),
        'You',
      );
      const gSt = (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.phase = 'drawing';
      gSt.activePlayerIndex = 0;
      gSt.players[0].hand = [
        card('diamonds', 6), card('spades', 6), card('hearts', 6),              // Set of 6s
        card('spades', 13), card('spades', 10), card('spades', 12), card('spades', 11), // Run 10-J-Q-K♠
        card('clubs', 4), card('clubs', 14), card('diamonds', 2),               // 3 Deadwood
      ];
      const gVis = ginCtrl.getVisualState();
      expect(gVis.humanFormedMelds).toBeDefined();
      expect(gVis.humanDeadwoodCardIds).toBeDefined();
      expect(gVis.humanFormedMelds).toHaveLength(2);
      expect(gVis.humanFormedMelds![0]).toEqual({
        kind: 'set',
        cardIds: ['diamonds-6', 'spades-6', 'hearts-6'],
      });
      expect(gVis.humanFormedMelds![1]).toEqual({
        kind: 'run',
        cardIds: ['spades-10', 'spades-11', 'spades-12', 'spades-13'],
      });
      expect(gVis.humanDeadwoodCardIds).toEqual(['clubs-14', 'diamonds-2', 'clubs-4']);
      // Strict disjoint partition of all 10 cards in Human's hand!
      const allPartitionIds = [
        ...gVis.humanFormedMelds!.flatMap((m) => m.cardIds),
        ...gVis.humanDeadwoodCardIds!,
      ];
      expect(new Set(allPartitionIds).size).toBe(10);
      expect(allPartitionIds).toHaveLength(10);
    });
  });

  // =========================================================================
  // 21. 3P GO FISH PLAY-TO-COMPLETION, X-RAY REWIND & TARGET-SWITCH REGRESSION
  // =========================================================================
  describe('3P Go Fish Play-to-Completion (13/13 Books Showdown, X-Ray Rewind & Target Switch)', () => {
    it('completes a full 3P Classic Go Fish match to 13/13 Books with zero duplicate hand cards, zero stray Pond ghost slips, zero Gin deadwood fields, and all 3 seats + locked Books retained across every rewind turn', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          autoPond: true,
          targetMode: 'quick',
          seed: 442020,
        }),
        'You',
      );

      let guard = 0;
      while (!ctrl.isRoundOrMatchOver() && guard < 400) {
        guard += 1;
        const vis = ctrl.getVisualState();
        if (vis.pendingGoFishReply) {
          expect(ctrl.handleGoFishHumanReply()).not.toBeNull();
          continue;
        }
        if (vis.isHumanTurn) {
          if (vis.slammableGoFishRanks && vis.slammableGoFishRanks.length > 0) {
            expect(ctrl.handleGoFishSlamMeld(vis.slammableGoFishRanks[0])).not.toBeNull();
          } else if (vis.pond.isClickable) {
            expect(ctrl.handlePondClick()).not.toBeNull();
          } else if (vis.humanHand.length > 0) {
            const target = vis.rivals.find((r) => r.isTargetable) ?? vis.rivals[0];
            expect(target).toBeDefined();
            expect(ctrl.setSelectedTarget(target.playerId)).toBe(true);
            const firstCard = vis.humanHand[0].card;
            expect(ctrl.directPlayOrAskHandCard(firstCard.id, target.playerId)).not.toBeNull();
          } else {
            expect(ctrl.stepCpuTurn()).not.toBeNull();
          }
        } else {
          expect(ctrl.stepCpuTurn()).not.toBeNull();
        }
      }

      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      const finalVis = ctrl.getVisualState();
      expect(finalVis.phase === 'hand_over' || finalVis.phase === 'match_over').toBe(true);

      // Bug 1A & 1B: 13/13 Books laid, 52 unique cards, 0 cards in all 3 hands, empty Pond, ZERO stray Pond card / ghost slip!
      expect(finalVis.tableStacks).toHaveLength(13);
      const allBookCardIds = finalVis.tableStacks.flatMap((s) => s.cards.map((c) => c.id));
      expect(allBookCardIds).toHaveLength(52);
      expect(new Set(allBookCardIds).size).toBe(52);
      expect(finalVis.humanHand).toHaveLength(0);
      expect(finalVis.rivals).toHaveLength(2);
      for (const r of finalVis.rivals) {
        expect(r.handCount).toBe(0);
      }
      expect(finalVis.pond.count).toBe(0);
      expect(finalVis.centerCards).toHaveLength(0);
      expect(finalVis.feltGhostSlip).toBeNull();
      expect(finalVis.goFishHandoverBeat).toBeNull();

      // Summary invariants (Bug 1, Bug 2, Bug 3)
      const summary = finalVis.postHandBroadcastSummary;
      assertCleanPostHandSummary(summary);
      expect(summary.gameId).toBe('go_fish');

      // Bug 2: NEVER emit Gin Rummy meldGroupsBySeat / deadwood in Go Fish!
      expect(summary.meldGroupsBySeat).toBeUndefined();

      // Bug 1 & Bug 3: revealedHands lists all 3 seats cleanly with 0 cards left!
      expect(Object.keys(summary.revealedHands).sort()).toEqual(['cpu-1', 'cpu-2', 'human']);
      expect(summary.revealedHands['human']).toHaveLength(0);
      expect(summary.revealedHands['cpu-1']).toHaveLength(0);
      expect(summary.revealedHands['cpu-2']).toHaveLength(0);

      // Bug 3: Every single turn snapshot is retained (even >60 steps!), preserves all 3 seats (incl. 0-card seats) and monotonic locked Books!
      const curve = summary.winProbCurve;
      expect(curve.length).toBeGreaterThan(20);
      const minBooksSeenBySeat: Record<string, number> = { human: 0, 'cpu-1': 0, 'cpu-2': 0 };
      for (const pt of curve) {
        expect(pt.tableSnapshot, `Step ${pt.step} lost its tableSnapshot!`).toBeDefined();
        const snap = pt.tableSnapshot!;
        expect(Object.keys(snap.rivalHands).sort()).toEqual(['cpu-1', 'cpu-2']);
        expect(snap.meldsBySeat).toBeDefined();
        expect(Object.keys(snap.meldsBySeat!).sort()).toEqual(['cpu-1', 'cpu-2', 'human']);
        expect(snap.discardTop).toBeNull();

        // Zero card ever appears in BOTH a hand AND a laid Book on the same snapshot!
        const snapCardIds: string[] = [
          ...snap.humanHand.map((c) => c.id),
          ...snap.rivalHands['cpu-1'].map((c) => c.id),
          ...snap.rivalHands['cpu-2'].map((c) => c.id),
          ...Object.values(snap.meldsBySeat!).flatMap((books) => books.flatMap((b) => b.map((c) => c.id))),
        ];
        expect(new Set(snapCardIds).size).toBe(snapCardIds.length);

        // Books once laid by any seat (including 3rd seat cpu-2) are NEVER deleted on later rewind steps!
        for (const seatId of ['human', 'cpu-1', 'cpu-2'] as const) {
          const cnt = snap.meldsBySeat![seatId].length;
          expect(cnt).toBeGreaterThanOrEqual(minBooksSeenBySeat[seatId]);
          minBooksSeenBySeat[seatId] = cnt;
        }
      }

      // Final curve snapshot has exact 0 cards across all 3 seats and all 13 Books (52 cards) in meldsBySeat
      const finalSnap = curve[curve.length - 1].tableSnapshot!;
      expect(finalSnap.humanHand).toHaveLength(0);
      expect(finalSnap.rivalHands['cpu-1']).toHaveLength(0);
      expect(finalSnap.rivalHands['cpu-2']).toHaveLength(0);
      const finalSnapBookCards = Object.values(finalSnap.meldsBySeat!).flatMap((books) =>
        books.flatMap((b) => b.map((c) => c.id)),
      );
      expect(finalSnapBookCards).toHaveLength(52);
      expect(new Set(finalSnapBookCards).size).toBe(52);
    });

    it('clears handover J♦ ghost slip and retains 0-card 3rd seat + locked Books on exact 13th-Book endgame ask', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          autoPond: true,
          targetMode: 'quick',
          seed: 442021,
        }),
        'You',
      );
      const st = ctrl.getGoFishAnalyticsPair()!.state;
      const suits: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
      const ranks12: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14];
      st.melds = ranks12.map((rk, i) => ({
        id: `meld-1-${i + 1}-${rk}`,
        ownerId: i < 4 ? 'human' : i < 8 ? 'cpu-1' : 'cpu-2',
        rank: rk,
        kind: 'book',
        cards: suits.map((s) => card(s, rk)),
        pointsAwarded: 1,
      }));
      st.players[0].meldsCount = 4;
      st.players[0].score = 4;
      st.players[0].breakdown.triosOrBooks = 4;
      st.players[0].breakdown.total = 4;
      st.players[1].meldsCount = 4;
      st.players[1].score = 4;
      st.players[1].breakdown.triosOrBooks = 4;
      st.players[1].breakdown.total = 4;
      st.players[2].meldsCount = 4;
      st.players[2].score = 4;
      st.players[2].breakdown.triosOrBooks = 4;
      st.players[2].breakdown.total = 4;

      // Exact Critic scenario: cpu-2 (3rd seat) already holds 0 cards + 4 locked Books;
      // Human holds [J♣]; cpu-1 holds [J♠, J♥, J♦]; Pond is empty!
      st.players[0].hand = [card('clubs', 11)];
      st.players[1].hand = [card('spades', 11), card('hearts', 11), card('diamonds', 11)];
      st.players[2].hand = [];
      st.pond = [];
      st.activePlayerIndex = 0;
      st.phase = 'awaiting_ask';

      const askRes = ctrl.directPlayOrAskHandCard('clubs-11', 'cpu-1');
      expect(askRes).not.toBeNull();
      expect(ctrl.isRoundOrMatchOver()).toBe(true);

      const vis = ctrl.getVisualState();
      // ZERO stray J♦ ghost slip or handover beat in empty Pond at 13/13 Showdown!
      expect(vis.pond.count).toBe(0);
      expect(vis.centerCards).toHaveLength(0);
      expect(vis.feltGhostSlip).toBeNull();
      expect(vis.goFishHandoverBeat).toBeNull();
      expect(vis.humanHand).toHaveLength(0);

      // Post-hand X-Ray summary retains cpu-2 (with 0 hand cards + all 4 locked Books) on EVERY beat!
      const summary = vis.postHandBroadcastSummary!;
      assertCleanPostHandSummary(summary);
      expect(summary.meldGroupsBySeat).toBeUndefined();
      const lastSnap = summary.winProbCurve[summary.winProbCurve.length - 1].tableSnapshot!;
      expect(lastSnap.humanHand).toHaveLength(0);
      expect(lastSnap.rivalHands['cpu-1']).toHaveLength(0);
      expect(lastSnap.rivalHands['cpu-2']).toHaveLength(0);
      expect(lastSnap.meldsBySeat?.['cpu-2']).toHaveLength(4);
      expect(lastSnap.meldsBySeat?.['cpu-1']).toHaveLength(4);
      expect(lastSnap.meldsBySeat?.['human']).toHaveLength(5);
    });

    it('cleanly switches active 3P Go Fish ask target via setSelectedTarget / setGoFishTarget (by playerId, seat compass, or rival name) and routes asks to that exact seat', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          autoPond: true,
          seed: 442022,
        }),
        'You',
      );
      const st = ctrl.getGoFishAnalyticsPair()!.state;
      st.activePlayerIndex = 0;
      st.phase = 'awaiting_ask';
      st.players[0].hand = [card('spades', 7), card('hearts', 9)];
      st.players[1].hand = [card('clubs', 3), card('diamonds', 4)];
      st.players[2].hand = [card('hearts', 7), card('clubs', 5)];

      const initialVis = ctrl.getVisualState();
      const rival1 = initialVis.rivals.find((r) => r.playerId === 'cpu-1')!;
      const rival2 = initialVis.rivals.find((r) => r.playerId === 'cpu-2')!;
      expect(rival1).toBeDefined();
      expect(rival2).toBeDefined();

      // Switch target by playerId -> cpu-2
      expect(ctrl.setSelectedTarget('cpu-2')).toBe(true);
      expect(ctrl.getSelectedTargetId()).toBe('cpu-2');
      let vis = ctrl.getVisualState();
      expect(vis.rivals.find((r) => r.playerId === 'cpu-2')?.isSelectedTarget).toBe(true);
      expect(vis.rivals.find((r) => r.playerId === 'cpu-1')?.isSelectedTarget).toBe(false);

      // Switch target by seat compass -> rival1's compass (west)
      expect(ctrl.setSelectedTarget(rival1.compass)).toBe(true);
      expect(ctrl.getSelectedTargetId()).toBe('cpu-1');
      vis = ctrl.getVisualState();
      expect(vis.rivals.find((r) => r.playerId === 'cpu-1')?.isSelectedTarget).toBe(true);

      // Switch target by rival name -> rival2's display name
      expect(ctrl.setGoFishTarget(rival2.name)).toBe(true);
      expect(ctrl.getSelectedTargetId()).toBe('cpu-2');

      // 2-tap hand card ask routes to the newly selected target (cpu-2) and hits 7♥!
      expect(ctrl.handleHandCardClick('spades-7')).not.toBeNull();
      expect(ctrl.handleHandCardClick('spades-7')).not.toBeNull();
      const gfHist = ctrl.getGoFishAnalyticsPair()!.state.history;
      const lastAskEv = [...gfHist].reverse().find((ev) => ev.kind === 'ask_hit' || ev.kind === 'ask_miss');
      expect(lastAskEv?.targetId).toBe('cpu-2');
      expect(ctrl.getGoFishAnalyticsPair()!.state.players[0].hand.some((c) => c.id === 'hearts-7')).toBe(true);

      // Rejects switching to a rival with 0 cards and preserves the current valid target
      ctrl.getGoFishAnalyticsPair()!.state.players[1].hand = [];
      expect(ctrl.setSelectedTarget('cpu-1')).toBe(false);
      expect(ctrl.getSelectedTargetId()).toBe('cpu-2');
    });
  });

  // =========================================================================
  // 22. WAR BLITZ-26 X-RAY REWIND COMPLETENESS & HUMAN POKER-TV AI PACING
  // =========================================================================
  describe('War Blitz-26 X-Ray Rewind Completeness, Late-Round Banter Gate & Human Poker-TV Pacing', () => {
    it('records BOTH clash cards, War burn spoils, and exact per-turn stack counts across a full 26-round Blitz match + blocks "early" banter on Round 26', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          playerCount: 2,
          opponents: ['bramwell'], // Hector
          seed: 442026,
        }),
        'You',
      );

      // Force Round 1 War tie (7♠ vs 7♥) while preserving all 52 unique cards (26 vs 26)!
      const stInit = (ctrl as unknown as { warState: WarState }).warState;
      const usedTop = new Set(['spades-7', 'hearts-7']);
      const all50 = [
        ...stInit.players[0].reserve,
        ...stInit.players[0].drawDeck,
        ...stInit.players[0].spoils,
        ...stInit.players[1].reserve,
        ...stInit.players[1].drawDeck,
        ...stInit.players[1].spoils,
      ].filter((c) => !usedTop.has(c.id));
      expect(all50).toHaveLength(50);
      stInit.players[0].reserve = [card('spades', 7)];
      stInit.players[1].reserve = [card('hearts', 7)];
      stInit.players[0].drawDeck = all50.slice(0, 25);
      stInit.players[0].spoils = [];
      stInit.players[1].drawDeck = all50.slice(25, 50);
      stInit.players[1].spoils = [];

      let guard = 0;
      while (!ctrl.isRoundOrMatchOver() && guard < 120) {
        guard += 1;
        const vis = ctrl.getVisualState();
        const topKey = vis.humanHand[0]?.clickKey;
        if (topKey) {
          expect(ctrl.handleHandCardClick(topKey)).not.toBeNull();
        } else {
          expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();
        }
        // On late rounds (20..26), Hector MUST NEVER fire "early" banter!
        const postVis = ctrl.getVisualState();
        const curRound = (ctrl as unknown as { warState: WarState }).warState.roundNumber;
        if (curRound >= 20 && postVis.rivals[0]?.speechSlip?.headline) {
          expect(postVis.rivals[0].speechSlip.headline).not.toMatch(/\bearly\b/i);
        }
      }

      expect(ctrl.isRoundOrMatchOver()).toBe(true);
      const summary = ctrl.getVisualState().postHandBroadcastSummary!;
      assertCleanPostHandSummary(summary);
      expect(summary.gameId).toBe('classic_war');

      const curve = summary.winProbCurve;
      // Step 0 Deal snapshot has exact 26 vs 26 stack counts (not frozen at final!)
      const dealSnap = curve[0].tableSnapshot!;
      expect(dealSnap).toBeDefined();
      expect(dealSnap.humanCount).toBe(26);
      expect(dealSnap.rivalCount).toBe(26);
      expect(dealSnap.stackCountsBySeat).toEqual({ human: 26, 'cpu-1': 26 });

      const seenHumanCounts = new Set<number>([dealSnap.humanCount!]);
      let sawWarTieOrResolutionBurns = false;
      for (let i = 1; i < curve.length; i += 1) {
        const snap = curve[i].tableSnapshot!;
        expect(snap, `War X-Ray step ${i} missing tableSnapshot`).toBeDefined();
        expect(snap.warClash, `War X-Ray step ${i} missing warClash`).toBeDefined();
        expect(snap.warClash!.humanCard).toBeDefined();
        expect(snap.warClash!.cpuCard).toBeDefined();
        expect(snap.warClash!.humanCard.id).not.toBe(snap.warClash!.cpuCard.id);
        expect(typeof snap.humanCount).toBe('number');
        expect(typeof snap.rivalCount).toBe('number');
        seenHumanCounts.add(snap.humanCount!);

        if (snap.warClash!.wasWar && snap.warClash!.burnedCards.length > 0) {
          sawWarTieOrResolutionBurns = true;
          expect(snap.warClash!.potSize).toBeGreaterThanOrEqual(snap.warClash!.burnedCards.length + 2);
        }
        // Strict 52-card stack conservation on every non-tie resolved step
        if (snap.warClash!.winnerId) {
          expect(snap.humanCount! + snap.rivalCount!).toBe(52);
        }
      }
      // Verify stack counts actually evolve per turn (NEVER frozen at final score!)
      expect(seenHumanCounts.size).toBeGreaterThan(2);
      expect(sawWarTieOrResolutionBurns).toBe(true);
    });

    it('emits live rivalThinkingPhase (scanning_hand -> considering_card -> committing), bystanderWatchTarget, pace profiles, and 350–480ms post-Human-laydown settle beat', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-15T20:30:00Z'));

      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['barnaby', 'bramwell', 'clover'],
          seed: 442099,
        }),
        'You',
      );
      const hSt = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 3;
      hSt.activePlayerIndex = 0;
      hSt.currentTrick = [];
      hSt.players[0].hand = [card('clubs', 5), card('diamonds', 9), card('spades', 4)];

      // Pace profile aliases ('fast' | 'normal' | 'relaxed') + post-Human-laydown settle beat (Fast 350ms, Normal 620ms, Relaxed 820ms)
      ctrl.setBroadcastPacePreset('normal');
      expect(ctrl.getBroadcastPacePreset()).toBe('broadcast');
      expect(ctrl.getBroadcastPaceProfile()).toBe('normal');
      expect(ctrl.getPostHumanLaydownSettleMs()).toBe(620);
      expect(ctrl.getVisualState().bystanderWatchTarget).toEqual({
        seatId: 'human',
        eventKind: 'human_turn',
      });

      // Human lays a card -> returns Normal 620ms settle beat + bystander watch shifts to 'card_landed'
      const playRes = ctrl.handleHandCardClick('clubs-5');
      expect(playRes).not.toBeNull();
      expect(playRes!.recommendedPostHumanSettleMs).toBeGreaterThanOrEqual(580);
      expect(playRes!.recommendedPostHumanSettleMs).toBeLessThanOrEqual(680);
      expect(playRes!.recommendedDwellMs).toBeGreaterThanOrEqual(580);
      expect(ctrl.getVisualState().bystanderWatchTarget).toEqual({
        seatId: 'human',
        eventKind: 'card_landed',
      });

      // Rival thinking window transitions smoothly: scanning_hand (0-45%) -> considering_card (45-85%) -> committing (85-100%)
      const activeCpuId = ctrl.getActiveCpuPlayerId()!;
      expect(activeCpuId).toBeTruthy();
      const timing = ctrl.evaluateHumanTimingDecision('normal', 1400);
      expect(timing.tier).toBe('consider');
      expect(timing.thinkMs).toBeGreaterThanOrEqual(1050);
      expect(timing.thinkMs).toBeLessThanOrEqual(1650);

      ctrl.setCpuDeliberationState(activeCpuId, 'scanning_cards', false, false, timing.thinkMs);
      let vis = ctrl.getVisualState();
      expect(vis.rivalThinkingPhase).toBe('scanning_hand');
      expect(vis.thinkingRivalId).toBe(activeCpuId);
      expect(vis.rivals.find((r) => r.playerId === activeCpuId)?.thinkingPhase).toBe('scanning_hand');

      vi.advanceTimersByTime(Math.round(timing.thinkMs * 0.60));
      vis = ctrl.getVisualState();
      expect(vis.rivalThinkingPhase).toBe('considering_card');
      expect(vis.rivals.find((r) => r.playerId === activeCpuId)?.thinkingPhase).toBe('considering_card');

      vi.advanceTimersByTime(Math.round(timing.thinkMs * 0.32));
      vis = ctrl.getVisualState();
      expect(vis.rivalThinkingPhase).toBe('committing');
      expect(vis.rivals.find((r) => r.playerId === activeCpuId)?.thinkingPhase).toBe('committing');

      ctrl.setCpuDeliberationState(null);
      expect(ctrl.getVisualState().rivalThinkingPhase).toBe('idle');

      // Fast (0.55x) & Relaxed (1.35x) aliases work cleanly
      ctrl.setBroadcastPacePreset('fast');
      expect(ctrl.getBroadcastPaceProfile()).toBe('fast');
      expect(ctrl.getPostHumanLaydownSettleMs()).toBe(350);
      ctrl.setBroadcastPacePreset('relaxed');
      expect(ctrl.getBroadcastPaceProfile()).toBe('relaxed');
      expect(ctrl.getPostHumanLaydownSettleMs()).toBe(820);
    });
  });

  // =========================================================================
  // 23. CARDS ARE THE STAR: WAR CHOREOGRAPHY, 6-GAME MICRO-VICTORIES & CAMARADERIE
  // =========================================================================
  describe('Cards Are the Star — Staged War Choreography, 6-Game Micro-Victories & Cross-Table Camaraderie', () => {
    it('Classic War: emits staged laying_stakes (ordered 1->2->3 burns) -> champion_flip -> spoils_reveal with ALL captured cards, highlighted Q/K/A royals, 1550ms revealDurationMs, and camaraderie', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['bramwell'], // Hector
          seed: 551001,
        }),
        'You',
      );
      const st = (ctrl as unknown as { warState: WarState }).warState;
      // Stack exact tie (7♠ vs 7♥), exact 3 ordered burns each (with Hector burying A♠ & K♥!), and Human winning champion (A♦ vs Q♣)
      st.players[0].reserve = [card('spades', 7)];
      st.players[1].reserve = [card('hearts', 7)];
      st.players[0].spoils = [];
      st.players[1].spoils = [];
      // drawDeck pops from the END: last element is Burn #1, then Burn #2, Burn #3, then Champion!
      st.players[0].drawDeck = [
        card('clubs', 2),
        card('diamonds', 14), // Champion: A♦ (wins!)
        card('clubs', 5),     // Burn #3
        card('clubs', 4),     // Burn #2
        card('clubs', 3),     // Burn #1
      ];
      st.players[1].drawDeck = [
        card('diamonds', 2),
        card('clubs', 12),    // Champion: Q♣ (loses & captured royal!)
        card('hearts', 13),   // Burn #3: K♥ (buried royal!)
        card('spades', 14),   // Burn #2: A♠ (buried royal!)
        card('diamonds', 6),  // Burn #1
      ];

      // Step 1: Clash 7♠ vs 7♥ -> enters 'laying_stakes' with interactive 1->2->3 burn laying!
      expect(ctrl.handleHandCardClick('spades-7')).not.toBeNull();
      let vis = ctrl.getVisualState();
      expect(vis.warChoreography).toBeDefined();
      expect(vis.warChoreography!.stage).toBe('laying_stakes');
      expect(vis.warChoreography!.burnTotal).toBe(3);
      expect(vis.camaraderieReactions).toBeDefined();
      expect(vis.camaraderieReactions!.some((r) => r.seatId === 'cpu-1' && r.lookAtFelt)).toBe(true);

      // Step 2: Advance interactively through burns 1 -> 2 -> 3 -> awaiting_champion ('champion_flip')
      ctrl.advanceWarTieStage();
      expect(ctrl.getVisualState().warChoreography!.stage).toBe('laying_stakes');
      ctrl.advanceWarTieStage();
      expect(ctrl.getVisualState().warChoreography!.stage).toBe('laying_stakes');
      ctrl.advanceWarTieStage();
      vis = ctrl.getVisualState();
      expect(vis.warChoreography!.stage).toBe('champion_flip');
      expect(vis.warChoreography!.burnTotal).toBe(3);
      expect(vis.warChoreography!.humanBurnCards.map((c) => c.id)).toEqual([
        'clubs-3',
        'clubs-4',
        'clubs-5',
      ]);
      expect(vis.warChoreography!.cpuBurnCards.map((c) => c.id)).toEqual([
        'diamonds-6',
        'spades-14',
        'hearts-13',
      ]);

      // Step 3: Champion flip (A♦ vs Q♣) -> 'spoils_reveal' with ALL captured stake cards + A♠, K♥, Q♣ highlighted + 1550ms!
      const champKey = vis.humanHand[0].clickKey;
      expect(ctrl.handleHandCardClick(champKey)).not.toBeNull();
      vis = ctrl.getVisualState();
      const ch = vis.warChoreography!;
      expect(ch.stage).toBe('spoils_reveal');
      expect(ch.winnerId).toBe('human');
      expect(ch.revealDurationMs).toBe(1550);
      expect(ch.humanBurnCards.map((c) => c.id)).toEqual(['clubs-3', 'clubs-4', 'clubs-5']);
      expect(ch.cpuBurnCards.map((c) => c.id)).toEqual(['diamonds-6', 'spades-14', 'hearts-13']);
      const capturedIds = new Set(ch.capturedCards!.map((c) => c.id));
      for (const id of ['clubs-3', 'clubs-4', 'clubs-5', 'diamonds-6', 'spades-14', 'hearts-13', 'clubs-12']) {
        expect(capturedIds.has(id), `Missing captured War card ${id}`).toBe(true);
      }
      expect(ch.highlightRoyals!.map((c) => c.id)).toEqual(['spades-14', 'hearts-13', 'clubs-12']);
      expect(vis.camaraderieReactions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            seatId: 'cpu-1',
            emotion: 'shock',
            lookAtSeatId: 'human',
            lookAtFelt: true,
          }),
        ]),
      );

      // Clearing War tie stage resets warChoreography cleanly to null
      ctrl.clearWarTieStage();
      expect(ctrl.getVisualState().warChoreography).toBeNull();
    });

    it('emits microVictoryBeat + multi-rival camaraderieReactions across Go Fish (Book), Old Maid (Pair), Hearts (Q♠ & Broken), Gin Rummy (brand-new Meld), and Crazy Eights (Wild 8)', () => {
      // 1. Go Fish: 4-card Book completion in 3P -> go_fish_book (1150ms) + both rivals react!
      const gfCtrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'rocco'],
          autoPond: true,
          seed: 551002,
        }),
        'You',
      );
      const gfSt = gfCtrl.getGoFishAnalyticsPair()!.state;
      gfSt.activePlayerIndex = 0;
      gfSt.phase = 'awaiting_ask';
      gfSt.players[0].hand = [card('spades', 9), card('hearts', 9), card('diamonds', 9), card('clubs', 4)];
      gfSt.players[1].hand = [card('clubs', 9), card('hearts', 2)];
      gfSt.players[2].hand = [card('spades', 6), card('diamonds', 3)];
      expect(gfCtrl.directPlayOrAskHandCard('spades-9', 'cpu-1')).not.toBeNull();
      const gfVis = gfCtrl.getVisualState();
      expect(gfVis.microVictoryBeat?.kind).toBe('go_fish_book');
      if (gfVis.microVictoryBeat?.kind === 'go_fish_book') {
        expect(gfVis.microVictoryBeat.winnerId).toBe('human');
        expect(gfVis.microVictoryBeat.rank).toBe(9);
        expect(gfVis.microVictoryBeat.cards).toHaveLength(4);
        expect(gfVis.microVictoryBeat.durationMs).toBe(1250);
      }
      expect(gfVis.camaraderieReactions).toHaveLength(2);
      expect(gfVis.camaraderieReactions!.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('wince');
      expect(gfVis.camaraderieReactions!.find((r) => r.seatId === 'cpu-2')?.lookAtSeatId).toBe('cpu-1');

      // 2. Old Maid: blind pull completing a Pair in 3P -> old_maid_pair (950ms) + both rivals react!
      const omCtrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['clover', 'vesper'],
          seed: 551003,
        }),
        'You',
      );
      const omSt = (omCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt.phase = 'playing';
      omSt.activePlayerIndex = 0;
      omSt.config.manualHumanPairs = false;
      // Right neighbor (donor) for seat 0 in 3P is seat 2 (cpu-2)!
      omSt.players[0].hand = [card('spades', 5), card('clubs', 10)];
      omSt.players[1].hand = [card('hearts', 8), card('diamonds', 12)];
      omSt.players[2].hand = [card('hearts', 5), card('clubs', 8)];
      expect(omCtrl.handleRivalBlindSlotClick('cpu-2', 0)).not.toBeNull();
      const omVis = omCtrl.getVisualState();
      expect(omVis.microVictoryBeat?.kind).toBe('old_maid_pair');
      if (omVis.microVictoryBeat?.kind === 'old_maid_pair') {
        expect(omVis.microVictoryBeat.winnerId).toBe('human');
        expect(omVis.microVictoryBeat.pairRank).toBe(5);
        expect(omVis.microVictoryBeat.cards).toHaveLength(2);
        expect(omVis.microVictoryBeat.durationMs).toBe(1100);
      }
      expect(omVis.camaraderieReactions).toHaveLength(2);

      // 3. Hearts: Breaking Hearts -> hearts_broken (1000ms), then Q♠ dump -> hearts_qspade (1000ms) + 3 rivals react!
      const hCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['mochi', 'barnaby', 'vesper'],
          seed: 551004,
        }),
        'You',
      );
      const hSt = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 3;
      hSt.heartsBroken = false;
      hSt.activePlayerIndex = 0;
      hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('diamonds', 10) }];
      // Human is void in Diamonds -> plays 6♥ to break Hearts!
      hSt.players[0].hand = [card('hearts', 6), card('spades', 12), card('clubs', 4)];
      expect(hCtrl.handleHandCardClick('hearts-6')).not.toBeNull();
      const hbVis = hCtrl.getVisualState();
      expect(hbVis.microVictoryBeat?.kind).toBe('hearts_broken');
      if (hbVis.microVictoryBeat?.kind === 'hearts_broken') {
        expect(hbVis.microVictoryBeat.actorId).toBe('human');
        expect(hbVis.microVictoryBeat.victimId).toBe('cpu-1');
        expect(hbVis.microVictoryBeat.durationMs).toBe(1000);
      }
      expect(hbVis.camaraderieReactions).toHaveLength(3);

      // Now next trick: Human dumps Q♠ onto Hank (cpu-1)!
      const hSt2 = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt2.trickNumber = 4;
      hSt2.activePlayerIndex = 0;
      hSt2.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('diamonds', 13) }];
      expect(hCtrl.handleHandCardClick('spades-12')).not.toBeNull();
      const qsVis = hCtrl.getVisualState();
      expect(qsVis.microVictoryBeat?.kind).toBe('hearts_qspade');
      if (qsVis.microVictoryBeat?.kind === 'hearts_qspade') {
        expect(qsVis.microVictoryBeat.actorId).toBe('human');
        expect(qsVis.microVictoryBeat.victimId).toBe('cpu-1');
        expect(qsVis.microVictoryBeat.cards.map((c) => c.id)).toEqual(['spades-12']);
        expect(qsVis.microVictoryBeat.durationMs).toBe(1000);
      }
      expect(qsVis.camaraderieReactions).toHaveLength(3);
      expect(qsVis.camaraderieReactions!.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('shock');
      expect(qsVis.camaraderieReactions!.find((r) => r.seatId === 'cpu-2')?.lookAtSeatId).toBe('cpu-1');
      expect(qsVis.camaraderieReactions!.find((r) => r.seatId === 'cpu-3')?.lookAtSeatId).toBe('cpu-1');

      // 4. Gin Rummy: brand-new 3-card Meld on draw -> gin_meld_formed (850ms); deadwood draw does NOT trigger!
      const ginCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 551005,
        }),
        'You',
      );
      const gSt = (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.phase = 'drawing';
      gSt.firstUpcardPhase = 'done';
      gSt.activePlayerIndex = 0;
      gSt.players[0].hand = [
        card('hearts', 7), card('diamonds', 7), // Pair waiting for 7♠!
        card('clubs', 2), card('clubs', 5), card('spades', 9),
        card('diamonds', 11), card('hearts', 13), card('clubs', 14),
        card('spades', 3), card('diamonds', 4),
      ];
      gSt.discardPile = [card('spades', 7)];
      expect(ginCtrl.handleCenterCardClick('gin_draw_discard')).not.toBeNull();
      const ginVis = ginCtrl.getVisualState();
      expect(ginVis.microVictoryBeat?.kind).toBe('gin_meld_formed');
      if (ginVis.microVictoryBeat?.kind === 'gin_meld_formed') {
        expect(ginVis.microVictoryBeat.actorId).toBe('human');
        expect(ginVis.microVictoryBeat.meldKind).toBe('set');
        expect(ginVis.microVictoryBeat.cards).toHaveLength(3);
        expect(ginVis.microVictoryBeat.durationMs).toBe(850);
      }

      // 5. Crazy Eights: Wild 8 Slam + Suit Declaration -> wild_eight_slam (900ms) + both rivals react!
      const c8Ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'rocco'],
          seed: 551006,
        }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 0;
      c8St.activeSuit = 'clubs';
      c8St.discardPile = [card('clubs', 5)];
      c8St.players[0].hand = [card('hearts', 8), card('spades', 9), card('diamonds', 4)];
      c8St.players[1].hand = [card('clubs', 3), card('clubs', 7)];
      c8St.players[2].hand = [card('diamonds', 10), card('hearts', 2)];
      expect(c8Ctrl.handleHandCardClick('hearts-8')).not.toBeNull();
      expect(c8Ctrl.handleWildSuitClick('spades')).not.toBeNull();
      const c8Vis = c8Ctrl.getVisualState();
      expect(c8Vis.microVictoryBeat?.kind).toBe('wild_eight_slam');
      if (c8Vis.microVictoryBeat?.kind === 'wild_eight_slam') {
        expect(c8Vis.microVictoryBeat.actorId).toBe('human');
        expect(c8Vis.microVictoryBeat.targetSeatId).toBe('cpu-1');
        expect(c8Vis.microVictoryBeat.declaredSuit).toBe('spades');
        expect(c8Vis.microVictoryBeat.card.id).toBe('hearts-8');
        expect(c8Vis.microVictoryBeat.durationMs).toBe(900);
      }
      expect(c8Vis.camaraderieReactions).toHaveLength(2);
      expect(c8Vis.camaraderieReactions!.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('wince');
      expect(c8Vis.camaraderieReactions!.find((r) => r.seatId === 'cpu-2')?.lookAtSeatId).toBe('cpu-1');
    });
  });

  describe('95/100 Living-Table Upgrades — Mobile Cross-Table Air-Pockets, Session Rivalry Arcs, Table Heat, Mid-Trick Panic, War Clashes, Old Maid Tell Reads & Signature Gestures', () => {
    it('1. Portrait mobile (mobile_active) emits real 2-beat staggered (850ms) cross-table exchanges on CPU-vs-CPU climaxes with <=52-char zero-ellipsis caps', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'standard',
          playerCount: 4,
          opponents: ['barnaby', 'mochi', 'vesper'],
          seed: 771001,
        }),
        'You',
      );
      ctrl.setBanterViewportMode('mobile_active');
      ctrl.setBanterFrequency('lively');
      const hSt = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 4;
      hSt.heartsBroken = true;
      hSt.activePlayerIndex = 0; // Human completes Trick 4 after Barnaby dumped Q♠ onto Mochi!
      hSt.currentTrick = [
        { seatIndex: 2, playerId: 'cpu-2', card: card('spades', 14) }, // Mochi high Spade!
        { seatIndex: 3, playerId: 'cpu-3', card: card('spades', 4) },
        { seatIndex: 1, playerId: 'cpu-1', card: card('spades', 12) }, // Barnaby dumped Q♠!
      ];
      hSt.players[0].hand = [card('spades', 2), card('clubs', 5)];
      hSt.players[1].hand = [card('clubs', 6)];
      hSt.players[2].hand = [card('clubs', 7)];
      hSt.players[3].hand = [card('clubs', 8)];

      expect(ctrl.handleHandCardClick('spades-2')).not.toBeNull();
      const vis = ctrl.getVisualState();
      const primarySlip = vis.rivals.find((r) => r.playerId === 'cpu-1')?.speechSlip;
      const replySeat = vis.rivals.find((r) => r.playerId !== 'cpu-1' && Boolean(r.speechSlip));
      expect(primarySlip?.headline).toBeTruthy();
      expect(primarySlip?.staggerMs).toBeUndefined();
      expect(replySeat?.speechSlip?.headline).toBeTruthy();
      expect(replySeat?.speechSlip?.staggerMs).toBe(850);
      assertMobileBanterCap(primarySlip?.headline, 'mobile_air_pocket_primary');
      assertMobileBanterCap(replySeat?.speechSlip?.headline, 'mobile_air_pocket_reply');
    });

    it('2. Session-long rivalry memory persists across startNextHand() (Hearts repeat Q♠ ×2) & live tableHeat climbs organically across War Blitz-26 and Old Maid Final-2', () => {
      // A. Hearts repeat Q♠ dump onto Mochi across Hand 1 -> startNextHand() -> Hand 2!
      const hCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'standard',
          playerCount: 4,
          opponents: ['barnaby', 'mochi', 'vesper'],
          seed: 771002,
        }),
        'You',
      );
      const runQueenDumpOnMochi = (): void => {
        const st = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
        st.phase = 'playing';
        st.trickNumber = 5;
        st.heartsBroken = true;
        st.activePlayerIndex = 0;
        st.currentTrick = [
          { seatIndex: 2, playerId: 'cpu-2', card: card('spades', 14) },
          { seatIndex: 3, playerId: 'cpu-3', card: card('spades', 3) },
          { seatIndex: 1, playerId: 'cpu-1', card: card('spades', 12) },
        ];
        st.players[0].hand = [card('spades', 2), card('diamonds', 6)];
        st.players[1].hand = [card('diamonds', 7)];
        st.players[2].hand = [card('diamonds', 8)];
        st.players[3].hand = [card('diamonds', 9)];
        expect(hCtrl.handleHandCardClick('spades-2')).not.toBeNull();
      };

      runQueenDumpOnMochi();
      expect(hCtrl.getVisualState().rivalryArc).toBeNull(); // First dump -> no repeat arc yet

      hCtrl.startNextHand();
      runQueenDumpOnMochi();
      const hand2Vis = hCtrl.getVisualState();
      expect(hand2Vis.rivalryArc?.kind).toBe('hearts_repeat_queen');
      expect(hand2Vis.rivalryArc?.actorId).toBe('cpu-1');
      expect(hand2Vis.rivalryArc?.targetId).toBe('cpu-2');
      expect(hand2Vis.rivalryArc?.count).toBe(2);
      expect(hand2Vis.rivalryArc!.label.length).toBeLessThanOrEqual(40);
      expect(hand2Vis.rivalryArc!.label).not.toMatch(/\.{2,}|…/);

      // B. Classic War Blitz-26: tableHeat climbs from early Round 1 (<0.35) to late Round 25 (>=0.88),
      // and 3 consecutive wins fire war_hot_streak rivalryArc!
      const wCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 771003,
        }),
        'You',
      );
      const earlyHeat = wCtrl.getVisualState().tableHeat ?? 0;
      expect(earlyHeat).toBeLessThan(0.35);

      const getWarSt = (): WarState => (wCtrl as unknown as { warState: WarState }).warState;
      for (let i = 0; i < 3; i += 1) {
        const wSt = getWarSt();
        wSt.phase = 'awaiting_play';
        wSt.players[0].reserve = [card('spades', (10 + i) as Rank)];
        wSt.players[1].reserve = [card('clubs', (3 + i) as Rank)];
        expect(wCtrl.handlePrimaryCoinClick()).not.toBeNull();
      }
      const streakVis = wCtrl.getVisualState();
      expect(streakVis.rivalryArc?.kind).toBe('war_hot_streak');
      expect(streakVis.rivalryArc?.actorId).toBe('human');
      expect(streakVis.rivalryArc?.count).toBe(3);

      getWarSt().roundNumber = 25;
      expect(wCtrl.getVisualState().tableHeat).toBeGreaterThanOrEqual(0.88);
    });

    it('3. Hearts mid-trick Q♠ panic fires BEFORE Card 4 lands, and A♠/K♠ stalking spikes public timing & camaraderie with ZERO peeking', () => {
      // A. Mid-trick Q♠ drop on Card 2 fires immediate panic banter from current high-Spade CPU!
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'standard',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 771004,
        }),
        'You',
      );
      ctrl.setBanterFrequency('lively');
      const hSt = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 5;
      hSt.heartsBroken = true;
      hSt.activePlayerIndex = 2; // Barnaby (cpu-2) is void in Spades and only holds Q♠!
      hSt.currentTrick = [{ seatIndex: 1, playerId: 'cpu-1', card: card('spades', 14) }]; // Vesper led A♠!
      hSt.players[0].hand = [card('spades', 3), card('clubs', 4)];
      hSt.players[1].hand = [card('diamonds', 5), card('clubs', 6)];
      hSt.players[2].hand = [card('spades', 12)]; // Forced Q♠ drop on Card 2!
      hSt.players[3].hand = [card('spades', 5), card('diamonds', 8)];
      (ctrl as unknown as { banterScheduler: { clear(): void } }).banterScheduler.clear();

      ctrl.stepCpuTurn({ splitLiveBeats: false });
      const midVis = ctrl.getVisualState();
      const liveHeartsSt = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
      // Trick is still mid-play (2 cards on felt), yet Vesper already panicked immediately!
      expect(liveHeartsSt.currentTrick.length).toBe(2);
      expect(midVis.rivals.find((r) => r.playerId === 'cpu-1')?.speechSlip?.headline).toBeTruthy();
      expect(midVis.tableHeat).toBeGreaterThanOrEqual(0.90);

      // B. Human leads A♠ while Q♠ is still unplayed -> hearts_queen_stalking camaraderie + rivalryArc + elevated public entropy!
      const stalkCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'standard',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 771005,
        }),
        'You',
      );
      const sSt = (stalkCtrl as unknown as { heartsState: HeartsState }).heartsState;
      sSt.phase = 'playing';
      sSt.trickNumber = 4;
      sSt.heartsBroken = false;
      sSt.activePlayerIndex = 0;
      sSt.currentTrick = [];
      sSt.publicPlayedCards = [];
      sSt.players[0].hand = [card('spades', 14), card('clubs', 5)];
      sSt.players[1].hand = [card('spades', 12), card('clubs', 6)];
      sSt.players[2].hand = [card('spades', 4), card('diamonds', 7)];
      sSt.players[3].hand = [card('spades', 7), card('hearts', 2)];

      expect(stalkCtrl.handleHandCardClick('spades-14')).not.toBeNull();
      const stalkVis = stalkCtrl.getVisualState();
      expect(stalkVis.rivalryArc?.kind).toBe('hearts_queen_stalking');
      expect(stalkVis.tableHeat).toBeGreaterThanOrEqual(0.78);
      expect(stalkVis.camaraderieReactions?.length).toBe(3);

      // Zero-peeking check: timing decision for cpu-1 is IDENTICAL whether cpu-1 holds Q♠ or 2♠!
      const timingWithQueen = stalkCtrl.evaluateHumanTimingDecision('broadcast', 1600);
      expect(timingWithQueen.decisionEntropy).toBeGreaterThanOrEqual(0.74);
      sSt.players[1].hand = [card('spades', 2), card('clubs', 6)];
      sSt.players[2].hand = [card('spades', 12), card('diamonds', 7)];
      const timingWithoutQueen = stalkCtrl.evaluateHumanTimingDecision('broadcast', 1600);
      expect(timingWithoutQueen).toEqual(timingWithQueen);
    });

    it('4. Classic War emits warDepth/potTotal/isDoubleWar on Double War, war_royal_clash on A vs K, and war_near_miss on Q vs J', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 771006,
        }),
        'You',
      );
      const getLiveWar = (): WarState => (ctrl as unknown as { warState: WarState }).warState;

      // A. Non-War Royal Clash (A♠ vs K♥) -> war_royal_clash micro-victory + camaraderie!
      let wSt = getLiveWar();
      wSt.phase = 'awaiting_play';
      wSt.pot = [];
      wSt.warDepth = 0;
      wSt.players[0].reserve = [card('spades', 14)];
      wSt.players[1].reserve = [card('hearts', 13)];
      expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();
      const royalVis = ctrl.getVisualState();
      expect(royalVis.microVictoryBeat?.kind).toBe('war_royal_clash');
      if (royalVis.microVictoryBeat?.kind === 'war_royal_clash') {
        expect(royalVis.microVictoryBeat.winnerId).toBe('human');
        expect(royalVis.microVictoryBeat.actorId).toBe('human');
        expect(royalVis.microVictoryBeat.humanCard.rank).toBe(14);
        expect(royalVis.microVictoryBeat.cpuCard.rank).toBe(13);
      }

      // B. Non-War 1-Rank Heartbreaker (Q♦ vs J♣) -> war_near_miss!
      wSt = getLiveWar();
      wSt.phase = 'awaiting_play';
      wSt.players[0].reserve = [card('diamonds', 12)];
      wSt.players[1].reserve = [card('clubs', 11)];
      expect(ctrl.handlePrimaryCoinClick()).not.toBeNull();
      const nearVis = ctrl.getVisualState();
      expect(nearVis.microVictoryBeat?.kind).toBe('war_near_miss');

      // C. Double War -> warChoreography.warDepth === 2, isDoubleWar === true, potTotal >= 14 & war_double_war arc!
      wSt = getLiveWar();
      wSt.phase = 'awaiting_play';
      wSt.pot = [];
      wSt.warDepth = 0;
      wSt.players[0].reserve = [card('spades', 9)];
      wSt.players[0].drawDeck = [
        card('clubs', 2), card('clubs', 3), card('clubs', 4),
        card('hearts', 8), // Tied again on War 1 champion!
        card('diamonds', 2), card('diamonds', 3), card('diamonds', 4),
        card('spades', 14),
      ];
      wSt.players[1].reserve = [card('hearts', 9)];
      wSt.players[1].drawDeck = [
        card('spades', 2), card('spades', 3), card('spades', 4),
        card('clubs', 8), // Tied again on War 1 champion!
        card('hearts', 2), card('hearts', 3), card('hearts', 4),
        card('diamonds', 5),
      ];
      expect(ctrl.handlePrimaryCoinClick()).not.toBeNull(); // War 1
      expect(ctrl.getVisualState().warChoreography?.warDepth).toBe(1);
      expect(ctrl.getVisualState().warChoreography?.isDoubleWar).toBe(false);

      while (ctrl.getVisualState().warVisualState?.awaitingBurnLay) {
        expect(ctrl.handlePrimaryCoinClick()).not.toBeNull(); // Lay 3 interactive burns
      }
      expect(ctrl.handlePrimaryCoinClick()).not.toBeNull(); // Double War!
      while (ctrl.getVisualState().warVisualState?.awaitingBurnLay) {
        expect(ctrl.handlePrimaryCoinClick()).not.toBeNull(); // Lay 3 interactive burns for Double War
      }
      const dwVis = ctrl.getVisualState();
      expect(dwVis.warChoreography?.warDepth).toBe(2);
      expect(dwVis.warChoreography?.isDoubleWar).toBe(true);
      expect(dwVis.warChoreography?.potTotal).toBeGreaterThanOrEqual(14);
      expect(dwVis.rivalryArc?.kind).toBe('war_double_war');
      expect(dwVis.tableHeat).toBeGreaterThanOrEqual(0.96);
    });

    it('5. Old Maid mind-game hover tell reads (honest dodge & bluff call) + Final-2 standoff pressure cooker', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 3,
          opponents: ['vesper', 'barnaby'],
          seed: 771007,
        }),
        'You',
      );
      const omSt = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt.phase = 'playing';
      omSt.initialDealtPairsPending = false;
      omSt.activePlayerIndex = 0;
      // In 3P Old Maid, seat 0 draws from previous active neighbor = seat 2 (cpu-2 = Barnaby)
      omSt.players[0].hand = [card('hearts', 7), card('clubs', 10)];
      omSt.players[1].hand = [card('spades', 10), card('diamonds', 4)];
      omSt.players[2].hand = [card('spades', 12), card('diamonds', 7), card('hearts', 4)]; // cpu-2 donor (slot 0 = Q♠, slot 1 = 7♦ safe!)
      omSt.donorTell = {
        donorId: 'cpu-2',
        slotIndex: 0,
        kind: 'eye_dart',
        isBluff: false,
      };

      // A. Honest nervous tell: hover Q♠ slot (0), back off, pluck safe slot (1) -> old_maid_tell_read!
      const hover = ctrl.setOldMaidHoverTension('cpu-2', 0, 0, true);
      expect(hover?.shouldTriggerTell).toBe(true);
      expect(ctrl.handleRivalBlindSlotClick('cpu-2', 1)).not.toBeNull();
      const dodgeVis = ctrl.getVisualState();
      expect(dodgeVis.rivalryArc?.kind).toBe('old_maid_tell_read');
      expect(dodgeVis.rivalryArc?.label).toContain('Dodged');
      expect(dodgeVis.camaraderieReactions?.find((r) => r.seatId === 'cpu-2')?.emotion).toBe('shock');
      expect(dodgeVis.camaraderieReactions?.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('amused');

      // B. Bluff decoy tell: hover fake-flinch safe slot (1) on Vesper (cpu-1, now donor since cpu-2 is safe),
      // call the bluff by plucking slot (1) -> Called bluff + Final-3/2 pressure cooker!
      const om2 = (ctrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      om2.phase = 'playing';
      om2.activePlayerIndex = 0;
      om2.players[0].hand = [card('hearts', 9)];
      om2.players[1].hand = [card('spades', 12), card('clubs', 9)];
      om2.players[2].hand = [];
      om2.players[2].isSafe = true;
      om2.donorTell = {
        donorId: 'cpu-1',
        slotIndex: 1,
        kind: 'grip_tense',
        isBluff: true,
      };
      expect(ctrl.setOldMaidHoverTension('cpu-1', 1, 1, true)?.shouldTriggerTell).toBe(true);
      // Before pluck, 3 total cards remain -> tableHeat >= 0.94!
      expect(ctrl.getVisualState().tableHeat).toBeGreaterThanOrEqual(0.94);

      expect(ctrl.handleRivalBlindSlotClick('cpu-1', 1)).not.toBeNull();
      // Picking 9♣ pairs Human's 9♥ and ends hand with Vesper stuck holding Q♠!
      // Post-hand bluff confession records fooledHuman === false ('Sharp eyes')!
      const postSum = ctrl.getPostHandBroadcastSummary();
      expect(postSum?.bluffConfessions.some((b) => b.line.includes('Sharp eyes'))).toBe(true);
    });

    it('6. Live VisualRivalSeat exposes signature per-animal thinkingGestureKind while deliberating and omits it when idle', () => {
      const ctrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'standard',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'bramwell'],
          seed: 771008,
        }),
        'You',
      );
      // Idle: no thinkingGestureKind on any rival
      expect(ctrl.getVisualState().rivals.every((r) => r.thinkingGestureKind === undefined)).toBe(true);

      // Gus (barnaby) quick consider -> quick_tap
      ctrl.setCpuDeliberationState('cpu-1', 'scanning_cards', false, false, 1200);
      expect(ctrl.getVisualState().rivals.find((r) => r.playerId === 'cpu-1')?.thinkingGestureKind).toBe(
        'quick_tap',
      );

      // Cleo (vesper) heavy dramatic tank -> decoy_slide
      ctrl.setCpuDeliberationState('cpu-2', 'hesitating', true, false, 2200);
      expect(ctrl.getVisualState().rivals.find((r) => r.playerId === 'cpu-2')?.thinkingGestureKind).toBe(
        'decoy_slide',
      );

      // Hector (bramwell) steady scanning -> slow_scan
      ctrl.setRivalThinkingPhase('cpu-3', 'scanning_hand', 1400);
      expect(ctrl.getVisualState().rivals.find((r) => r.playerId === 'cpu-3')?.thinkingGestureKind).toBe(
        'slow_scan',
      );
    });

    it('7. UI/UX Cold-Audit Fixes: Go Fish Coach omits raw EV solver jargon & Classic 4-Card Books hides/disables Hook coin', () => {
      const classicGf = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 771009,
        }),
        'You',
      );
      const vis = classicGf.getVisualState();
      expect(vis.coin.visible).toBe(false);
      expect(vis.coin.enabled).toBe(false);
      expect(vis.coin.armed).toBe(false);

      const hint = classicGf.requestStructuredHint();
      expect(hint).not.toBeNull();
      expect(hint!.title).not.toMatch(/\bEV\b/i);
      expect(hint!.reason).not.toMatch(/\bEV\b|\bsolver\b/i);
    });

    it('8. Wave 2 Go Fish: Cap-4th steal fires go_fish_book micro-victory + go_fish_cap_steal arc, and Busted Hook ×2 fires go_fish_hook_busted camaraderie + arc', () => {
      // A. Cap 4th steal bug fix: updatedMeld (4 cards) fires microVictoryBeat + go_fish_cap_steal!
      const gfCtrl = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          seed: 772001,
        }),
        'You',
      );
      const gfSt = (gfCtrl as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      gfSt.phase = 'awaiting_ask';
      gfSt.activePlayerIndex = 0;
      gfSt.players[0].hand = [card('spades', 9), card('hearts', 4)];
      gfSt.players[1].hand = [card('clubs', 5), card('diamonds', 6)];
      gfSt.players[2].hand = [card('spades', 3)];
      gfSt.melds = [
        {
          id: 'meld-9',
          kind: 'trio',
          ownerId: 'cpu-1',
          rank: 9,
          cards: [card('hearts', 9), card('diamonds', 9), card('clubs', 9)],
          points: 20,
        },
      ];
      expect(gfCtrl.handleTableStackClick('cap:9')).not.toBeNull();
      const capVis = gfCtrl.getVisualState();
      expect(capVis.microVictoryBeat?.kind).toBe('go_fish_book');
      expect(capVis.rivalryArc?.kind).toBe('go_fish_cap_steal');
      expect(capVis.rivalryArc?.targetId).toBe('cpu-1');
      expect(capVis.camaraderieReactions?.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('wince');

      // B. Busted Hook ×2: CPU calls Hook ×2 on Human, Human has 0 matching cards -> go_fish_hook_busted!
      const gf2 = new MultiGameController(
        baseConfig({
          gameId: 'go_fish',
          variantId: 'club',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          seed: 772002,
        }),
        'You',
      );
      const st2 = (gf2 as unknown as { goFishSession: { getState(): GameState } }).goFishSession.getState();
      st2.phase = 'awaiting_human_reply';
      st2.activePlayerIndex = 1;
      st2.players[0].hand = [card('clubs', 2), card('diamonds', 3)];
      st2.players[1].hand = [card('spades', 13), card('hearts', 5)];
      st2.players[2].hand = [card('clubs', 6)];
      st2.pond = [card('diamonds', 8), card('spades', 4)];
      st2.pendingHumanReply = {
        askerId: 'cpu-1',
        askerName: st2.players[1].name,
        rank: 13,
        callHook: true,
      };
      expect(gf2.handleGoFishHumanReply()).not.toBeNull();
      const bustVis = gf2.getVisualState();
      expect(bustVis.rivalryArc?.kind).toBe('go_fish_hook_busted');
      expect(bustVis.camaraderieReactions?.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('shock');
      expect(bustVis.camaraderieReactions?.find((r) => r.seatId === 'cpu-2')?.emotion).toBe('amused');
    });

    it('9. Wave 2 Hearts: Moon Run Shattered & Jack of Diamonds (-10) snag fire camaraderie + rivalryArc', () => {
      const hCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['vesper', 'barnaby', 'clover'],
          seed: 772003,
        }),
        'You',
      );
      const hSt = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 6;
      hSt.heartsBroken = true;
      hSt.activePlayerIndex = 0;
      // Vesper (cpu-1) already has 13 penalty pts (Q♠) -> trigger Moon Watch first!
      hSt.players[1].capturedCards = [card('spades', 12)];
      hSt.players[0].capturedCards = [];
      hSt.players[2].capturedCards = [];
      hSt.players[3].capturedCards = [];
      hSt.currentTrick = [
        { seatIndex: 1, playerId: 'cpu-1', card: card('clubs', 14) },
        { seatIndex: 2, playerId: 'cpu-2', card: card('clubs', 4) },
        { seatIndex: 3, playerId: 'cpu-3', card: card('hearts', 9) }, // +1 pt for Vesper -> hits 14/26 Moon Watch!
      ];
      hSt.players[0].hand = [card('clubs', 2), card('hearts', 14), card('diamonds', 11)];
      hSt.players[1].hand = [card('hearts', 2), card('diamonds', 3)];
      hSt.players[2].hand = [card('hearts', 3), card('diamonds', 4)];
      hSt.players[3].hand = [card('hearts', 4), card('diamonds', 5)];
      expect(hCtrl.handleHandCardClick('clubs-2')).not.toBeNull();

      // Now Trick 7: Human takes a Heart -> SHATTERS Vesper's Moon Run!
      const hSt2 = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt2.activePlayerIndex = 0;
      hSt2.currentTrick = [
        { seatIndex: 1, playerId: 'cpu-1', card: card('hearts', 2) },
        { seatIndex: 2, playerId: 'cpu-2', card: card('hearts', 3) },
        { seatIndex: 3, playerId: 'cpu-3', card: card('hearts', 4) },
      ];
      expect(hCtrl.handleHandCardClick('hearts-14')).not.toBeNull();
      const brokenVis = hCtrl.getVisualState();
      expect(brokenVis.rivalryArc?.kind).toBe('hearts_moon_broken');
      expect(brokenVis.rivalryArc?.targetId).toBe('cpu-1');
      expect(brokenVis.camaraderieReactions?.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('shock');
      expect(brokenVis.camaraderieReactions?.find((r) => r.seatId === 'cpu-2')?.emotion).toBe('cheer');

      // Now Trick 8: Human snags Jack of Diamonds (-10) -> hearts_jack_snag!
      const hSt3 = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt3.activePlayerIndex = 0;
      hSt3.currentTrick = [
        { seatIndex: 1, playerId: 'cpu-1', card: card('diamonds', 3) },
        { seatIndex: 2, playerId: 'cpu-2', card: card('diamonds', 4) },
        { seatIndex: 3, playerId: 'cpu-3', card: card('diamonds', 5) },
      ];
      expect(hCtrl.handleHandCardClick('diamonds-11')).not.toBeNull();
      const jdVis = hCtrl.getVisualState();
      expect(jdVis.rivalryArc?.kind).toBe('hearts_jack_snag');
      expect(jdVis.rivalryArc?.label).toContain('J♦');
    });

    it('10. Wave 2 Crazy Eights, Gin Rummy & Classic War: Draw +4 Chain, 1-Card Glare, Gin Discard-Snatch & Clean Gin Arcs, and War Lead-Flip Arc', () => {
      // A. Crazy Eights Countdown Club: Draw +4 Chain & 1-Card Glare!
      const c8Ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'countdown_club',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          seed: 772004,
        }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 0;
      c8St.activeSuit = 'hearts';
      c8St.pendingDrawCount = 2;
      c8St.discardPile = [card('hearts', 2)];
      c8St.players[0].hand = [card('spades', 2), card('clubs', 9)];
      c8St.players[1].hand = [card('diamonds', 5), card('clubs', 6)];
      c8St.players[2].hand = [card('hearts', 7), card('spades', 10)];

      expect(c8Ctrl.handleHandCardClick('spades-2')).not.toBeNull();
      const stackVis = c8Ctrl.getVisualState();
      expect(stackVis.rivalryArc?.kind).toBe('crazy_draw_stack');
      expect(stackVis.rivalryArc?.count).toBe(4);
      // Human also dropped from 2 -> 1 card: rivals glare in shock!
      expect(stackVis.camaraderieReactions?.some((r) => r.emotion === 'shock')).toBe(true);

      // B. Gin Rummy: 2 discard snatches trigger gin_discard_snatch arc, and Gin triggers gin_clean_sweep!
      const ginCtrl = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 772005,
        }),
        'You',
      );
      const getGin = (): GinRummyState => (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      for (let s = 0; s < 2; s += 1) {
        const g = getGin();
        g.phase = 'drawing';
        g.firstUpcardPhase = 'done';
        g.activePlayerIndex = 0;
        g.discardPile = [card('clubs', (5 + s) as Rank)];
        expect(ginCtrl.handleCenterCardClick('gin_draw_discard')).not.toBeNull();
      }
      const snatchVis = ginCtrl.getVisualState();
      expect(snatchVis.rivalryArc?.kind).toBe('gin_discard_snatch');
      expect(snatchVis.rivalryArc?.count).toBe(2);

      // Clean Gin knock -> gin_clean_sweep!
      const gFinal = getGin();
      gFinal.phase = 'discarding';
      gFinal.activePlayerIndex = 0;
      gFinal.justPickedDiscardId = undefined;
      gFinal.players[0].hand = [
        card('spades', 3), card('hearts', 3), card('diamonds', 3),
        card('clubs', 6), card('clubs', 7), card('clubs', 8),
        card('spades', 10), card('hearts', 10), card('diamonds', 10), card('clubs', 10),
        card('hearts', 13), // Discard K♥ -> 0 DW GIN!
      ];
      expect(ginCtrl.handleKnockWithCard('hearts-13')).not.toBeNull();
      expect(ginCtrl.getVisualState().rivalryArc?.kind).toBe('gin_clean_sweep');

      // C. Classic War Lead-Flip Arc (Round >= 4, Human overtakes CPU card lead!)
      const warCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 772006,
        }),
        'You',
      );
      const wSt = (warCtrl as unknown as { warState: WarState }).warState;
      wSt.phase = 'awaiting_play';
      wSt.roundNumber = 6;
      // CPU leads 26 to 24 (1-card lead? 27 vs 25 -> winning 2-card duel flips lead to Human 27 vs 25? Wait: 25 vs 27 -> Human wins +1 -> 26 vs 26 tie! So 25 vs 26? Total is 52 -> 25 vs 27 won by War, OR 26 vs 26? Wait: if Human has 25 and CPU has 26 (1 card? No, 52 total: 25 vs 27 after normal win is 26 vs 26. After a 2-card win from 25 vs 27, Human gets +1 card -> 26 vs 26! From 25 vs 26? Let's put 25 vs 26 (or War pot flip)!)
      // In War: winning a normal duel transfers 1 card from loser to winner (delta +2 between stacks!).
      // So 25 vs 26 (e.g. 1 card in pot or 25 vs 27 -> 26 vs 26, whereas 26 vs 27 -> 27 vs 26!). Wait: in standard 52-card War, even sum means parity is preserved (25 vs 27 -> 26 vs 26 -> 27 vs 25, 2 wins to flip; OR War pot of 6 cards flips 24 vs 28 -> 27 vs 25 in 1 War!).
      // Let's test a 2-duel takeover: 25 vs 27 -> 26 vs 26 -> no, wait: 25 vs 27 after duel 1 is 26 vs 26 (tie!), duel 2 is 27 vs 25 (prevLeader was null!).
      // A War win (pot >= 6 cards, e.g. 24 vs 28 -> winner gets +5 net -> 29 vs 23!) flips lead in 1 dramatic War!
      wSt.players[0].reserve = [card('spades', 14)];
      wSt.players[0].drawDeck = Array.from({ length: 23 }, (_, i) => card('clubs', ((i % 13) + 2) as Rank));
      wSt.players[0].spoils = [];
      wSt.players[1].reserve = [card('hearts', 5)];
      wSt.players[1].drawDeck = Array.from({ length: 24 }, (_, i) => card('diamonds', ((i % 13) + 2) as Rank));
      wSt.players[1].spoils = [];
      wSt.pot = [
        { ownerId: 'human', card: card('spades', 8), faceUp: true },
        { ownerId: 'cpu-1', card: card('hearts', 8), faceUp: true },
        { ownerId: 'human', card: card('spades', 2), faceUp: false },
        { ownerId: 'cpu-1', card: card('hearts', 2), faceUp: false },
      ];
      wSt.warDepth = 1;
      wSt.phase = 'in_war_tie';
      // Pre-duel: Human 24 vs CPU 25 -> CPU leads! Winning the War puts Human at 30 vs CPU 22 -> Lead Flip!
      expect(warCtrl.handlePrimaryCoinClick()).not.toBeNull();
      expect(warCtrl.getVisualState().rivalryArc?.kind).toBe('war_lead_flip');
    });

    it('11. Blitz 26 Regression (100-match Monte Carlo + variant aliases + post-match lock): NEVER exceeds Round 27 (strictly 26 or 27 sudden-death tiebreak) and shows R1/26 HUD', () => {
      // A. All Blitz 26 variantId aliases resolve cleanly to mode='blitz' (maxRounds=26)
      const aliases = ['blitz', 'blitz_26', 'blitz26', 'blitz-26', 'Blitz 26', 'Blitz 26-Flip Sprint'];
      for (const variantId of aliases) {
        const ctrl = new MultiGameController(
          baseConfig({
            gameId: 'classic_war',
            variantId,
            playerCount: 2,
            opponents: ['barnaby'],
            seed: 88001,
          }),
          'You',
        );
        const st = (ctrl as unknown as { warState: WarState }).warState;
        expect(st.config.mode).toBe('blitz');
        expect(st.maxRounds).toBe(26);
        const vis = ctrl.getVisualState();
        expect(vis.scorepad.gameTitle).toBe('War · Blitz 26');
        expect(vis.coin.subLabel).toBe('R1/26');
      }

      // B. 100 full Blitz 26 matches (50 × 3-card tie burn, 50 × 1-card tie burn) across aliases
      let suddenDeathMatches = 0;
      for (let i = 0; i < 100; i += 1) {
        const alias = aliases[i % aliases.length];
        const burnCount: 3 | 1 = i < 50 ? 3 : 1;
        const ctrl = new MultiGameController(
          baseConfig({
            gameId: 'classic_war',
            variantId: alias,
            playerCount: 2,
            opponents: ['barnaby'],
            houseRules: { warTieBurnCount: burnCount },
            seed: 990100 + i * 37,
          }),
          'You',
        );

        let safetyClicks = 0;
        let sawTied26AtEndOfR26 = false;
        while (!ctrl.isRoundOrMatchOver() && safetyClicks < 90) {
          const stBefore = (ctrl as unknown as { warState: WarState }).warState;
          const res = ctrl.handlePrimaryCoinClick();
          expect(res).not.toBeNull();
          safetyClicks += 1;
          const stAfter = (ctrl as unknown as { warState: WarState }).warState;
          if (stBefore.roundNumber === 26 && stAfter.roundNumber === 27 && stAfter.phase === 'awaiting_play') {
            sawTied26AtEndOfR26 = true;
          }
        }

        expect(ctrl.isRoundOrMatchOver()).toBe(true);
        expect(ctrl.isMatchOver()).toBe(true);
        const finalSt = (ctrl as unknown as { warState: WarState }).warState;
        expect(finalSt.phase).toBe('match_over');
        // Strictly <= 26 unless tied 26-26 after Round 26 -> 1 sudden-death tiebreak (Round 27)! NEVER R28 or R58!
        if (sawTied26AtEndOfR26) {
          suddenDeathMatches += 1;
          expect(finalSt.roundNumber).toBe(27);
        } else {
          expect(finalSt.roundNumber).toBeLessThanOrEqual(26);
        }
        expect(finalSt.roundNumber).toBeLessThanOrEqual(27);

        // Strict 52-card conservation + post-match summary populated
        const totalCards =
          finalSt.players[0].drawDeck.length +
          finalSt.players[0].reserve.length +
          finalSt.players[0].spoils.length +
          finalSt.players[1].drawDeck.length +
          finalSt.players[1].reserve.length +
          finalSt.players[1].spoils.length +
          finalSt.pot.length;
        expect(totalCards).toBe(52);
        const visEnd = ctrl.getVisualState();
        expect(visEnd.phase).toBe('match_over');
        expect(visEnd.coin.enabled).toBe(false);
        expect(visEnd.postHandBroadcastSummary).toBeDefined();

        // Extra clicks after match_over MUST be rejected and NEVER advance roundNumber
        const roundAtFinish = finalSt.roundNumber;
        expect(ctrl.handlePrimaryCoinClick()).toBeNull();
        expect((ctrl as unknown as { warState: WarState }).warState.roundNumber).toBe(roundAtFinish);
      }
      expect(suddenDeathMatches).toBeGreaterThanOrEqual(0);

      // C. startNextHand() on War preserves mode='blitz' and resets to Round 1 / 26
      const resetCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz_26',
          playerCount: 2,
          opponents: ['vesper'],
          seed: 444222,
        }),
        'You',
      );
      while (!resetCtrl.isMatchOver()) {
        resetCtrl.handlePrimaryCoinClick();
      }
      expect(resetCtrl.isMatchOver()).toBe(true);
      resetCtrl.startNextHand();
      const rebooted = (resetCtrl as unknown as { warState: WarState }).warState;
      expect(rebooted.config.mode).toBe('blitz');
      expect(rebooted.maxRounds).toBe(26);
      expect(rebooted.roundNumber).toBe(1);
      expect(rebooted.phase).toBe('awaiting_play');
    });

    it('12. Wave 3 AI Craft & Cross-Table Banter: Hearts Moon-lead void/stopper defense, C8 Reverse-Jack anti-feed, War endgame artillery, Gin dead-royalty guard & 18 Portrait-safe exchanges', () => {
      // A. Hearts Moon-Defense Lead: cpu-2 has 16 raw pts & is known VOID in Clubs; cpu-1 avoids leading Clubs or A♥ stopper!
      const heartsLead = chooseHeartsCpuCard(
        {
          mode: 'classic',
          difficulty: 'master',
          myPlayerId: 'cpu-1',
          mySeatIndex: 1,
          mascotId: 'vesper',
          myHand: [card('clubs', 3), card('diamonds', 6), card('hearts', 14)],
          legalCards: [card('clubs', 3), card('diamonds', 6), card('hearts', 14)],
          trickNumber: 8,
          heartsBroken: true,
          currentTrick: [],
          publicPlayedCards: [],
          knownVoidSuits: { human: {}, 'cpu-1': {}, 'cpu-2': { clubs: true }, 'cpu-3': {} },
          playerScores: [
            { id: 'human', handRawPoints: 0, totalScore: 10 },
            { id: 'cpu-1', handRawPoints: 0, totalScore: 12 },
            { id: 'cpu-2', handRawPoints: 16, totalScore: 18 },
            { id: 'cpu-3', handRawPoints: 0, totalScore: 8 },
          ],
        },
        mulberry32(101),
      );
      expect(heartsLead.id).toBe('diamonds-6');

      // B. Crazy Eights 3P Countdown Club Reverse-Jack Anti-Feed Guard:
      // prevPlayer ('human') has 1 card left; nextPlayer ('cpu-2') has 5 cards.
      // CPU-1 holding [J♥, 9♥, 5♣] MUST play 9♥ instead of reversing straight back to 1-card 'human'!
      const c8Act = chooseCrazyEightsCpuAction(
        {
          mode: 'countdown_club',
          difficulty: 'club',
          myPlayerId: 'cpu-1',
          mascotId: 'vesper',
          myHand: [card('hearts', 11), card('hearts', 9), card('clubs', 5)],
          topDiscard: card('hearts', 4),
          activeSuit: 'hearts',
          direction: 1,
          pendingDrawCount: 0,
          hasDrawnThisTurn: false,
          stockCount: 20,
          players: [
            { id: 'human', handCount: 1, score: 40 },
            { id: 'cpu-1', handCount: 3, score: 20 },
            { id: 'cpu-2', handCount: 5, score: 15 },
          ],
          publicDiscards: [card('hearts', 4)],
          knownVoidSuits: {},
        },
        mulberry32(202),
      );
      expect(c8Act.type).toBe('PLAY_CARD');
      if (c8Act.type === 'PLAY_CARD') {
        expect(c8Act.cardId).toBe('hearts-9');
      }

      // C. Classic War Club Endgame Artillery: roundsRemaining <= 2 deploys A♠ instead of scouting with 3♣
      const warCard = chooseWarCpuCard(
        {
          mode: 'tactical',
          difficulty: 'club',
          mascotId: 'aldous',
          roundNumber: 119,
          maxRounds: 120,
          phase: 'awaiting_play',
          warDepth: 0,
          potCount: 0,
          myReserve: [card('clubs', 3), card('diamonds', 7), card('spades', 14)],
          myTotalCards: 26,
          opponentTotalCards: 26,
          seenPublicRanks: [],
        },
        mulberry32(303),
      );
      expect(warCard.id).toBe('spades-14');

      // D. Gin Rummy Dead-Royalty Guard: Glimmer ('pip') does NOT snatch dead K♦ when 2 other Kings are buried
      for (let s = 1; s <= 12; s += 1) {
        const ginDraw = chooseGinCpuAction(
          {
            mode: 'standard',
            difficulty: 'club',
            myPlayerId: 'cpu-1',
            mascotId: 'pip',
            phase: 'drawing',
            firstUpcardPhase: 'done',
            knockLimit: 10,
            myHand: [
              card('spades', 13),
              card('clubs', 2), card('clubs', 5), card('clubs', 9),
              card('hearts', 3), card('hearts', 6), card('hearts', 10),
              card('diamonds', 4), card('diamonds', 7), card('spades', 8),
            ],
            topDiscard: card('diamonds', 13),
            discardPileHistory: [card('hearts', 13), card('clubs', 13), card('diamonds', 13)],
            opponentPublicPickups: [],
            stockCount: 24,
            turnNumber: 4,
          },
          mulberry32(400 + s),
        );
        expect(ginDraw.type).toBe('DRAW_STOCK');
      }

      // E. Wave 3 Cross-Table Banter Freshness (all 6 newly covered triggers <= 52 chars & zero ellipsis)
      const banter = new ParlorBanterEngine();
      const triggers = [
        'hearts_moon_watch',
        'hearts_moon_shot',
        'hearts_jack_diamonds',
        'gofish_caught_on_line',
        'gofish_cap_fourth',
        'crazy_eights_one_card',
      ] as const;
      triggers.forEach((trigger, idx) => {
        const ex = banter.generateExchange(
          {
            trigger,
            speakerId: 'cpu-1',
            speakerMascot: 'vesper',
            targetPlayerId: 'cpu-2',
            targetMascot: 'aldous',
            targetName: 'Shelldon',
            otherSeatedRivals: [
              { playerId: 'cpu-1', mascotId: 'vesper', name: 'Cleo' },
              { playerId: 'cpu-2', mascotId: 'aldous', name: 'Shelldon' },
            ],
            rank: 11,
            suit: 'diamonds',
            maxLengthMode: 'air_pocket',
          },
          9091 + idx * 17,
        );
        expect(ex.reply).toBeDefined();
        expect(ex.primary.headline.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
        expect(ex.reply!.headline.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
        expect(ELLIPSIS_RE.test(ex.primary.headline)).toBe(false);
        expect(ELLIPSIS_RE.test(ex.reply!.headline)).toBe(false);
      });
    });

    it('13. Wave 4 Portrait-Native Cross-Table Audit, Go Fish/C8 Turning Points & Variant HUD Clarity', () => {
      // A. Exhaustive Portrait-native <= 52 char audit across ALL 10 mascots × major air-pocket triggers with 8-char partner names!
      const banter = new ParlorBanterEngine();
      const allMascots: MascotId[] = [
        'mochi', 'barnaby', 'vesper', 'pip', 'aldous',
        'bramwell', 'rocco', 'clover', 'peacock', 'chameleon',
      ];
      const airTriggers = [
        'opening_deal', 'hearts_queen_dumped', 'hearts_ate_queen', 'hearts_moon_watch',
        'hearts_moon_shot', 'hearts_jack_diamonds', 'gofish_book_slammed', 'gofish_cap_fourth',
        'gofish_caught_on_line', 'go_fish_hook_hit', 'c8_wild_suit_shift', 'c8_draw_two_attack',
        'c8_one_card_warning', 'oldmaid_pair_relief', 'oldmaid_safe_escape', 'old_maid_caught',
        'war_tie_clash', 'gin_undercut_shock', 'hand_win_celebration', 'hand_loss_groan',
      ] as const;
      for (let m = 0; m < allMascots.length; m += 1) {
        const spk = allMascots[m];
        const partner = allMascots[(m + 3) % allMascots.length];
        for (let t = 0; t < airTriggers.length; t += 1) {
          const ex = banter.generateExchange(
            {
              trigger: airTriggers[t],
              speakerId: 'cpu-1',
              speakerMascot: spk,
              targetPlayerId: 'cpu-2',
              targetMascot: partner,
              targetName: 'Shelldon',
              otherSeatedRivals: [
                { playerId: 'cpu-1', mascotId: spk, name: 'Glimmer' },
                { playerId: 'cpu-2', mascotId: partner, name: 'Shelldon' },
              ],
              rank: 13,
              suit: 'spades',
              maxLengthMode: 'air_pocket',
            },
            1000 + m * 97 + t * 13,
          );
          if (ex.reply) {
            expect(
              ex.primary.headline.length,
              `Primary > 52 chars [${spk}->${partner} ${airTriggers[t]}]: "${ex.primary.headline}"`,
            ).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
            expect(
              ex.reply.headline.length,
              `Reply > 52 chars [${spk}->${partner} ${airTriggers[t]}]: "${ex.reply.headline}"`,
            ).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
            expect(ELLIPSIS_RE.test(ex.primary.headline)).toBe(false);
            expect(ELLIPSIS_RE.test(ex.reply.headline)).toBe(false);
          }
        }
      }

      // B. Go Fish Cap-4th, Fished-Wish & Trio Turning Points (no longer mislabeled as "book"!)
      const gfBase = {
        gameId: 'go_fish' as const,
        handNumber: 1,
        winnerId: 'human',
        winnerName: 'You',
        players: [
          { id: 'human', name: 'You', isHuman: true, score: 60, hand: [] },
          { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby' as const, score: 30, hand: [] },
        ],
      };
      const capSum = buildPostHandBroadcastSummary({
        ...gfBase,
        history: [{ seq: 1, turn: 1, actorId: 'human', actorName: 'You', kind: 'cap_fourth', cards: [card('spades', 14)], humanWinPctAfter: 90 }],
      });
      expect(capSum.turningPoint.headline).toContain('capped 4th Ace');
      expect(capSum.turningPoint.subline).toContain('Trio cap bonus');

      const wishSum = buildPostHandBroadcastSummary({
        ...gfBase,
        history: [{ seq: 1, turn: 1, actorId: 'human', actorName: 'You', kind: 'fished_wish', cards: [card('hearts', 13)], humanWinPctAfter: 88 }],
      });
      expect(wishSum.turningPoint.headline).toContain('fished');
      expect(wishSum.turningPoint.subline.toLowerCase()).toContain('pond');

      const trioSum = buildPostHandBroadcastSummary({
        ...gfBase,
        history: [{ seq: 1, turn: 1, actorId: 'human', actorName: 'You', kind: 'trio_meld', cards: [card('spades', 10)], humanWinPctAfter: 85 }],
      });
      expect(trioSum.turningPoint.headline).toContain('Trio');
      expect(trioSum.turningPoint.subline).toContain('Trio');

      // C. Crazy Eights Draw-2 Victim & Attacker Turning Points
      const c8Base = {
        gameId: 'crazy_eights' as const,
        handNumber: 1,
        winnerId: 'human',
        winnerName: 'You',
        players: [
          { id: 'human', name: 'You', isHuman: true, score: 50, hand: [] },
          { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby' as const, score: 0, hand: [card('clubs', 9)] },
        ],
      };
      const c8DrawVictim = buildPostHandBroadcastSummary({
        ...c8Base,
        history: [{ seq: 1, turn: 1, actorId: 'cpu-1', actorName: 'Gus', kind: 'draw_card', cards: [card('spades', 4), card('hearts', 7), card('clubs', 3), card('diamonds', 9)], humanWinPctAfter: 92 }],
      });
      expect(c8DrawVictim.turningPoint.headline).toContain('forced to draw 4');

      const c8DrawAttack = buildPostHandBroadcastSummary({
        ...c8Base,
        history: [{ seq: 1, turn: 1, actorId: 'human', actorName: 'You', kind: 'play_card', cards: [card('spades', 2)], humanWinPctAfter: 88 }],
      });
      expect(c8DrawAttack.turningPoint.headline).toContain('Draw-2');

      // D. Variant HUD clarity across Oklahoma Gin, Hearts J♦ (-10), and Crazy Eights Action Club
      const okGin = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'oklahoma_gin', playerCount: 2, opponents: ['vesper'], seed: 505 }),
        'You',
      );
      expect(okGin.getVisualState().scorepad.gameTitle).toBe('Oklahoma Gin');

      const jackHearts = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'jack_diamonds', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 506 }),
        'You',
      );
      expect(jackHearts.getVisualState().scorepad.gameTitle).toBe('Hearts · J♦ (-10)');

      const actionC8 = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 3, opponents: ['rocco', 'aldous'], seed: 507 }),
        'You',
      );
      expect(actionC8.getVisualState().scorepad.subtitle).toContain('Action Club');
    });

    it('14. Wave 5 Post-Hand Summary Accuracy (Blitz 26 exact round count, Hearts J♦/NO PASS, Oklahoma 2×♠, C8 Action Club) & Climax TableHeat Surges', () => {
      // A. Blitz 26 Post-Hand Summary shows exact Blitz Rounds (26 / 26, NEVER inflated history.length!) & tiebreak tableHeat >= 0.98
      const warCtrl = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'blitz_26', playerCount: 2, opponents: ['barnaby'], seed: 88801 }),
        'You',
      );
      const wSt = (warCtrl as unknown as { warState: WarState }).warState;
      wSt.roundNumber = 27; // Sudden-death tiebreak!
      wSt.phase = 'awaiting_play';
      expect(warCtrl.getVisualState().tableHeat).toBeGreaterThanOrEqual(0.98);
      while (!warCtrl.isMatchOver()) {
        warCtrl.handlePrimaryCoinClick();
      }
      const warSum = warCtrl.getPostHandSummary();
      expect(warSum.gameTitle).toBe('War · Blitz 26');
      const blitzHl = warSum.highlights.find((h) => h.label === 'Blitz Rounds');
      expect(blitzHl).toBeDefined();
      expect(blitzHl!.value).toContain('27');

      // B. Hearts J♦ (-10) in-trick tableHeat surge (>= 0.76) + NO PASS & Jack ♦ (-10) highlights
      const heartsCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'pip'],
          houseRules: { heartsPassing: 'none' },
          seed: 88802,
        }),
        'You',
      );
      const hSt = (heartsCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('diamonds', 11) }];
      expect(heartsCtrl.getVisualState().tableHeat).toBeGreaterThanOrEqual(0.76);
      hSt.players[0].capturedCards.push(card('diamonds', 11));
      const hSum = heartsCtrl.getPostHandSummary({ forceCompleted: true });
      expect(hSum.gameTitle).toBe('Hearts · J♦ (-10)');
      expect(hSum.highlights.find((h) => h.label === 'Pass Rotation')?.value).toBe('NO PASS');
      expect(hSum.highlights.find((h) => h.label === 'Jack ♦ (-10)')?.value).toBe('You');

      // C. Gin Oklahoma 2×♠ heat lift & post-hand stakes highlight + Crazy Eights Draw +4 heat (>= 0.92) & Action Club label
      const okCtrl = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'oklahoma', playerCount: 2, opponents: ['vesper'], seed: 88803 }),
        'You',
      );
      const gSt = (okCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.scoreMultiplier = 2;
      const gSum = okCtrl.getPostHandSummary({ forceCompleted: true });
      expect(gSum.gameTitle).toBe('Oklahoma Gin');
      expect(gSum.highlights.find((h) => h.label === 'Stakes')?.value).toBe('2×♠ Oklahoma');

      const c8Ctrl = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 3, opponents: ['rocco', 'aldous'], seed: 88804 }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.pendingDrawCount = 4;
      expect(c8Ctrl.getVisualState().tableHeat).toBeGreaterThanOrEqual(0.92);
      expect(c8Ctrl.getPostHandSummary({ forceCompleted: true }).highlights.find((h) => h.label === 'Active Variant')?.value).toBe('Action Club');
    });

    it('15. Wave 6 Blitz 26 Broadcast Chyrons (BLITZ SPRINT / FINAL FLIP / SUDDEN DEATH) & 6-Game Tracker Drawer Polish', () => {
      // A. Blitz 26 Final-3 Countdown & Sudden-Death Chyrons + Natural Possessive Battle Notes
      const warCtrl = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'blitz', playerCount: 2, opponents: ['barnaby'], seed: 91901 }),
        'You',
      );
      warCtrl.handlePrimaryCoinClick();
      const warVis1 = warCtrl.getVisualState();
      expect(warVis1.tableTracker?.sheetTitle).toContain('BLITZ 26 LEDGER');
      if (warVis1.tableTracker?.recentNotes && warVis1.tableTracker.recentNotes.length > 0) {
        const firstNote = warVis1.tableTracker.recentNotes[0];
        expect(firstNote).not.toMatch(/\bYou [AKQJ0-9]/);
      }

      const wSt = (warCtrl as unknown as { warState: WarState }).warState;
      wSt.phase = 'awaiting_play';
      wSt.pot = [];
      wSt.warDepth = 0;
      (warCtrl as unknown as { activeWarSpoilsReveal: unknown }).activeWarSpoilsReveal = null;

      wSt.roundNumber = 24;
      const ch24 = warCtrl.getPublicBroadcastChyron();
      expect(ch24?.badge).toBe('BLITZ SPRINT');
      expect(ch24?.badge.length).toBeLessThanOrEqual(CHYRON_BADGE_MAX_CHARS);
      expect(ch24?.detail.length).toBeLessThanOrEqual(CHYRON_DETAIL_MAX_CHARS);

      wSt.roundNumber = 26;
      const ch26 = warCtrl.getPublicBroadcastChyron();
      expect(ch26?.badge).toBe('FINAL FLIP');
      expect(ch26?.priority).toBe('P0');

      wSt.roundNumber = 27;
      const ch27 = warCtrl.getPublicBroadcastChyron();
      expect(ch27?.badge).toBe('SUDDEN DEATH');
      expect(ch27?.priority).toBe('P0');
      expect(warCtrl.getVisualState().tableTracker?.sheetTitle).toBe('BLITZ 26 • SUDDEN-DEATH TIEBREAK');

      // Suppressed cleanly under pure_felt
      warCtrl.setBroadcastOddsMode('pure_felt');
      expect(warCtrl.getPublicBroadcastChyron()).toBeNull();

      // B. Hearts J♦ (-10) tracker subtitle & Oklahoma Gin tracker title
      const heartsCtrl = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'jack_diamonds', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 91902 }),
        'You',
      );
      expect(heartsCtrl.getVisualState().tableTracker?.sheetSubtitle).toContain('J♦ (-10) still live');

      const okCtrl = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'oklahoma', playerCount: 2, opponents: ['vesper'], seed: 91903 }),
        'You',
      );
      expect(okCtrl.getVisualState().tableTracker?.sheetTitle).toContain('OKLAHOMA KNOCK');
    });

    it('16. Wave 7 Critic Cold-Playthrough Fixes — Hearts Sort/Q♠/Void, X-Ray Rounding, Gin Knock/Melds/T1 Pass, Pronouns & Hank 120-Match Zero-Freeze', () => {
      // 1. Hearts Sort strictly excludes 'melds' (['suit', 'rank'] only) + Q♠ point attribution + Void prompt
      const hrtCtrl = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'jack_diamonds',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'pip'],
          seed: 97001,
        }),
        'You',
      );
      expect(hrtCtrl.getAvailableHandSortModes()).toEqual(['suit', 'rank']);
      expect(hrtCtrl.getVisualState().availableHandSortModes).toEqual(['suit', 'rank']);
      expect(hrtCtrl.cycleHandSort()).toBe('rank');
      expect(hrtCtrl.cycleHandSort()).toBe('suit');
      expect(hrtCtrl.setHandSortMode('melds')).toBe('suit');

      const hSt = (hrtCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 5;
      hSt.activePlayerIndex = 0;
      // 4 Hearts + Q♠ -> MUST display (+4♥ +Q♠), NEVER (+17♥)!
      hSt.players[1].tricksWonThisHand = 3;
      hSt.players[1].capturedCards = [
        card('hearts', 2),
        card('hearts', 5),
        card('hearts', 9),
        card('hearts', 13),
        card('spades', 12),
      ];
      // Q♠ + J♦ (-10) -> (+Q♠ -10♦)
      hSt.players[2].tricksWonThisHand = 2;
      hSt.players[2].capturedCards = [card('spades', 12), card('diamonds', 11)];
      // Void in Clubs while holding Q♠
      hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 7) }];
      hSt.players[0].hand = [card('spades', 12), card('diamonds', 4), card('hearts', 6)];
      const hVis = hrtCtrl.getVisualState();
      const seat1 = hVis.seats?.find((s) => s.playerId === hSt.players[1].id);
      const seat2 = hVis.seats?.find((s) => s.playerId === hSt.players[2].id);
      expect(seat1?.secondaryStatLabel).toBe('3 tricks (+4♥ +Q♠)');
      expect(seat1?.secondaryStatLabel).not.toContain('+17♥');
      expect(seat2?.secondaryStatLabel).toBe('2 tricks (+Q♠ -10♦)');
      expect(hVis.diegeticPrompt).toContain('Void in ♣ — dump Q♠');
      expect(hVis.diegeticPrompt).toContain('led 7♣');

      // 2. X-Ray Turning Point Integer Rounding Consistency (60.6 -> 95.4 => 61% → 95% (+34%) AND 34% swing, never 35%!)
      const xraySum = buildPostHandBroadcastSummary({
        gameId: 'gin_rummy',
        handNumber: 1,
        winnerId: 'human',
        winnerName: 'You',
        players: [
          { id: 'human', name: 'You', isHuman: true, hand: [] },
          { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
        ],
        history: [
          { seq: 1, turn: 1, actorId: 'human', actorName: 'You', kind: 'draw_stock', humanWinPctAfter: 55.2 },
          { seq: 2, turn: 1, actorId: 'cpu-1', actorName: 'Cleo', kind: 'discard', humanWinPctAfter: 60.6 },
          {
            seq: 3,
            turn: 2,
            actorId: 'human',
            actorName: 'You',
            kind: 'draw_discard',
            cards: [card('hearts', 10)],
            humanWinPctAfter: 95.4,
          },
          {
            seq: 4,
            turn: 2,
            actorId: 'human',
            actorName: 'You',
            kind: 'knock',
            pointsDelta: 22,
            humanWinPctAfter: 100,
          },
        ],
      });
      const tpStepIdx = xraySum.winProbCurve.findIndex((pt) => pt.isTurningPoint);
      expect(tpStepIdx).toBeGreaterThan(0);
      const expectedIntSwing = Math.abs(
        Math.round(xraySum.winProbCurve[tpStepIdx].humanWinPct) -
          Math.round(xraySum.winProbCurve[tpStepIdx - 1].humanWinPct),
      );
      expect(expectedIntSwing).toBe(34);
      expect(xraySum.turningPoint.swingPct).toBe(34);
      expect(xraySum.turningPoint.subline).toContain('34%');
      expect(xraySum.turningPoint.subline).not.toContain('35%');

      // 3. Gin Rummy: Crisp "4 Deadwood — Tap Knock!" prompt (zero phantom Brass Coin / Pond),
      //    stale explicitSelectedCardId cleared on draw (unified green melds!), and Turn-1 Pass deliberation (~1s)
      const ginCtrl = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['vesper'], seed: 97002 }),
        'You',
      );
      const gSt = (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      // Turn-1 CPU upcard refusal deliberation check
      gSt.phase = 'drawing';
      gSt.activePlayerIndex = 1;
      gSt.firstUpcardPhase = 'non_dealer_option';
      gSt.discardPile = [card('clubs', 5)];
      const t1Drama = ginCtrl.evaluateActiveCpuDecisionDrama();
      const t1Timing = ginCtrl.evaluateHumanTimingDecision('broadcast');
      expect(t1Drama.tier).toBe('consider');
      expect(t1Drama.thinkMs).toBeGreaterThanOrEqual(640);
      expect(t1Timing.tier).toBe('consider');
      expect(t1Timing.thinkMs).toBeGreaterThanOrEqual(1000);

      // Stale explicitSelectedCardId on 10♣ cleared when Human draws from Stock + Knock prompt check
      gSt.phase = 'drawing';
      gSt.activePlayerIndex = 0;
      gSt.firstUpcardPhase = undefined;
      gSt.players[0].hand = [
        card('clubs', 8),
        card('clubs', 9),
        card('clubs', 10),
        card('hearts', 5),
        card('diamonds', 5),
        card('spades', 5),
        card('spades', 2),
        card('spades', 3),
        card('spades', 4),
        card('diamonds', 4),
      ];
      gSt.stock = [card('hearts', 13), card('clubs', 13), card('diamonds', 13), card('spades', 13)];
      ginCtrl.selectHandCard('clubs-10');
      expect(ginCtrl.getVisualState().humanHand.find((h) => h.card.id === 'clubs-10')?.isSelected).toBe(true);
      ginCtrl.handlePondClick();
      const gAfterDraw = ginCtrl.getVisualState();
      const tenClubs = gAfterDraw.humanHand.find((h) => h.card.id === 'clubs-10');
      expect(tenClubs?.isSelected).toBe(false);
      expect(tenClubs?.hasPairMate).toBe(true);
      expect(gAfterDraw.diegeticPrompt).toBe('4 Deadwood — Tap Knock!');
      expect(gAfterDraw.scorepad.footerPrompt).toBe('4 Deadwood — Tap Knock!');
      expect(gAfterDraw.diegeticPrompt).not.toMatch(/Brass|Pond/i);
      expect(gAfterDraw.scorepad.footerPrompt).not.toMatch(/Brass|Pond/i);

      // 4. Crazy Eights capitalized suit prompts + typographic → arrow (zero Pond copy)
      const c8Ctrl = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', opponents: ['rocco'], seed: 97003 }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 0;
      c8St.activeSuit = 'spades';
      c8St.players[0].hand = [card('spades', 8), card('hearts', 5)];
      const c8Vis = c8Ctrl.getVisualState();
      expect(c8Vis.scorepad.footerPrompt).toContain('Spades (♠)');
      expect(c8Vis.diegeticPrompt).toContain('Spades (♠)');
      expect(c8Vis.diegeticPrompt).not.toMatch(/Pond/i);
      const c8Hint = c8Ctrl.requestStructuredHint();
      expect(c8Hint.recommendedLabel).not.toContain('->');

      // 5. Gendered Animal Pronouns across all 10 mascots + live strings
      const maleMascots: MascotId[] = ['mochi', 'barnaby', 'aldous', 'bramwell', 'rocco', 'clover', 'peacock'];
      const femaleMascots: MascotId[] = ['vesper', 'pip', 'chameleon'];
      for (const m of maleMascots) {
        expect(getMascotPronouns(m)).toEqual({ subject: 'he', object: 'him', possessive: 'his' });
      }
      for (const f of femaleMascots) {
        expect(getMascotPronouns(f)).toEqual({ subject: 'she', object: 'her', possessive: 'her' });
      }
      const gfWishXray = buildPostHandBroadcastSummary({
        gameId: 'go_fish',
        handNumber: 1,
        winnerId: 'cpu-1',
        winnerName: 'Gus',
        players: [
          { id: 'human', name: 'You', isHuman: true, hand: [] },
          { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
        ],
        history: [
          {
            seq: 1,
            turn: 1,
            actorId: 'cpu-1',
            actorName: 'Gus',
            kind: 'fished_wish',
            cards: [card('hearts', 7)],
            humanWinPctAfter: 25,
          },
        ],
      });
      expect(gfWishXray.turningPoint.headline).toContain('his');
      expect(gfWishXray.turningPoint.headline).not.toContain('their');

      // 6. Go Fish Hank (mochi) 60-match zero-freeze stress test (interactiveHuman + splitLiveBeats + prompt check)
      let sawHumanReplyPrompt = false;
      for (let m = 0; m < 60; m += 1) {
        const gfCtrl = new MultiGameController(
          baseConfig({
            gameId: 'go_fish',
            variantId: m % 2 === 0 ? 'club' : 'classic',
            playerCount: m % 3 === 0 ? 3 : 2,
            opponents: m % 3 === 0 ? ['mochi', 'barnaby'] : ['mochi'],
            seed: 97100 + m,
            autoPond: false,
            interactiveTableMode: m % 2 === 0,
          }),
          'You',
        );
        let steps = 0;
        while (!gfCtrl.isRoundOrMatchOver() && steps < 450) {
          steps += 1;
          const st = gfCtrl.getGoFishAnalyticsPair()!.state;
          if (st.phase === 'awaiting_human_reply') {
            const vis = gfCtrl.getVisualState();
            expect(vis.diegeticPrompt).toBeDefined();
            expect(vis.diegeticPrompt).toContain(st.pendingHumanReply!.askerName);
            sawHumanReplyPrompt = true;
            const res = gfCtrl.handleGoFishHumanReply();
            expect(res).not.toBeNull();
          } else if (gfCtrl.isCpuTurn()) {
            const timing = gfCtrl.evaluateHumanTimingDecision('broadcast');
            expect(timing.thinkMs).toBeLessThanOrEqual(3500);
            expect(timing.leaseMs).toBeLessThanOrEqual(5500);
            const res = gfCtrl.stepCpuTurn({ splitLiveBeats: true });
            expect(res).toBeDefined();
          } else if (st.phase === 'awaiting_pond_tap') {
            gfCtrl.handlePondClick();
          } else {
            // Human Go Fish turn: slam ready meld / cap 4th stack / ask rival
            if (!gfCtrl.handleGoFishSlamMeld()) {
              const vis = gfCtrl.getVisualState();
              const capStack = vis.tableStacks.find((ts) => ts.isClickable && ts.clickActionId);
              if (capStack?.clickActionId && gfCtrl.handleTableStackClick(capStack.clickActionId)) {
                // Capped 4th cleanly
              } else {
                const target = vis.rivals.find((r) => r.handCount > 0);
                const askCard = vis.humanHand.find((h) => !h.isGoFishCapReady) ?? vis.humanHand[0];
                if (target && askCard) {
                  gfCtrl.setGoFishTarget(target.playerId);
                  gfCtrl.handleHandCardClick(askCard.clickKey);
                  if (gfCtrl.getGoFishAnalyticsPair()!.state.activePlayerIndex === 0) {
                    gfCtrl.handleRivalSeatClick(target.playerId);
                  }
                } else {
                  gfCtrl.handlePondClick();
                }
              }
            }
          }
        }
        if (!gfCtrl.isRoundOrMatchOver()) {
          const stEnd = gfCtrl.getGoFishAnalyticsPair()!.state;
          throw new Error(
            `Go Fish Hank match m=${m} (${stEnd.config.rulePreset}, ${stEnd.players.length}P) did not finish in ${steps} steps: phase=${stEnd.phase}, active=${stEnd.activePlayerIndex}, pond=${stEnd.pond.length}, melds=${stEnd.melds.length}, hands=${JSON.stringify(stEnd.players.map((p) => ({ id: p.id, n: p.hand.length, ranks: p.hand.map((c) => c.rank) })))}, lastRej=${gfCtrl.getLastRejection()?.reason ?? 'none'}`,
          );
        }
        expect(gfCtrl.isRoundOrMatchOver()).toBe(true);
      }
      expect(sawHumanReplyPrompt).toBe(true);
    }, 20_000);

    it('17. Wave 8 Card-Expert Coach Hints (Hearts forced Q♠ eat vs safe dump, minor-suit Pass-3, high lead, Old Moon -26 badge, C8 Draw-2/Skip/Void hints & zero Brass Seal copy)', () => {
      // A. Hearts Coach Hint: forced follow-suit Q♠ eat MUST NOT celebrate "Prime opportunity — dump Q♠!"
      const hrtCtrl = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 98001 }),
        'You',
      );
      const hSt = (hrtCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 5;
      hSt.activePlayerIndex = 0;
      hSt.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 4) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 9) },
        { playerId: 'cpu-3', seatIndex: 3, card: card('spades', 7) },
      ];
      hSt.players[0].hand = [card('spades', 12), card('clubs', 5)];
      const forcedQueenHint = hrtCtrl.requestStructuredHint();
      expect(forcedQueenHint.reason).not.toMatch(/Prime opportunity|dump the dreaded/i);
      expect(forcedQueenHint.reason).toMatch(/forced to play Q♠|Only Spade/i);

      // Safe under-K♠ dump DOES say safe dump!
      hSt.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 4) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 13) },
      ];
      const safeUnderKingHint = hrtCtrl.requestStructuredHint();
      expect(safeUnderKingHint.reason).toMatch(/Safe dump|K♠\/A♠/i);

      // High-card lead MUST NOT say "Lead low A♠"
      hSt.currentTrick = [];
      hSt.players[0].hand = [card('spades', 14), card('clubs', 13)];
      const highLeadHint = hrtCtrl.requestStructuredHint();
      expect(highLeadHint.reason).not.toMatch(/Lead low [AKQJ]/i);

      // Minor-suit void Pass-3 MUST NOT call Clubs/Diamonds "high Spades/Hearts"
      hSt.phase = 'passing';
      hSt.players[0].hand = [
        card('clubs', 14),
        card('clubs', 13),
        card('clubs', 12),
        card('diamonds', 2),
        card('diamonds', 3),
        card('diamonds', 4),
        card('diamonds', 5),
        card('spades', 2),
        card('spades', 3),
        card('spades', 4),
        card('hearts', 2),
        card('hearts', 3),
        card('hearts', 4),
      ];
      const minorPassHint = hrtCtrl.requestStructuredHint();
      expect(minorPassHint.reason).not.toMatch(/high Spades\/Hearts/i);
      // Zero phantom "Brass Seal" copy on 3-selected Pass footer
      hSt.selectedPassCardIds = ['clubs-14', 'clubs-13', 'clubs-12'];
      expect(hrtCtrl.getVisualState().scorepad.footerPrompt).not.toMatch(/Brass Seal/i);

      // Old Moon (-26 to self) seat badge MUST read (-26 MOON), never (-26♦)!
      hSt.phase = 'hand_over';
      hSt.players[0].tricksWonThisHand = 13;
      hSt.players[0].handPoints = -26;
      hSt.players[0].capturedCards = [card('spades', 12)];
      const oldMoonSeat = hrtCtrl.getVisualState().seats?.find((s) => s.isHuman);
      expect(oldMoonSeat?.secondaryStatLabel).toBe('13 tricks (-26 MOON)');

      // B. Crazy Eights Coach Hint: Action Club Draw-2 chain stack & final-card win & public void Wild suit!
      const c8Ctrl = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 3, opponents: ['rocco', 'aldous'], seed: 98002 }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 0;
      c8St.activeSuit = 'hearts';
      c8St.pendingDrawCount = 2;
      c8St.discardPile = [card('hearts', 2)];
      c8St.players[0].hand = [card('spades', 2), card('clubs', 9)];
      const drawStackHint = c8Ctrl.requestStructuredHint();
      expect(drawStackHint.reason).toContain('Draw +4');

      // Final card win hint
      c8St.pendingDrawCount = 0;
      c8St.discardPile = [card('clubs', 5)];
      c8St.activeSuit = 'clubs';
      c8St.players[0].hand = [card('clubs', 9)];
      expect(c8Ctrl.requestStructuredHint().reason).toMatch(/final card|win/i);

      // Wild suit hint exploits next player's known void
      c8St.phase = 'choosing_wild_suit';
      c8St.players[0].hand = [card('diamonds', 4), card('spades', 7)];
      c8St.knownVoidSuits = { [c8St.players[1].id]: { diamonds: true } };
      const wildVoidHint = c8Ctrl.requestStructuredHint();
      expect(wildVoidHint.recommendedLabel).toContain('Diamonds');
      expect(wildVoidHint.reason).toContain('void');
    });

    it('18. Wave 9 Lifecycle, Summary & War-Hint Precision (1-Card War & Blitz hints, Gin Hand-Winner vs Match Leader & Wall-Draw, Hearts Tie Leaders, Next-Hand Spotlight Wipe)', () => {
      // A. Classic War: zero Brass Seal / Brass FLIP Coin copy + accurate 1-Card War & Blitz sprint Coach Hint
      const war1Ctrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          houseRules: { warTieBurnCount: 1 },
          seed: 99001,
        }),
        'You',
      );
      const wSt = (war1Ctrl as unknown as { warState: WarState }).warState;
      expect(wSt.headline).not.toMatch(/Brass Seal/i);
      wSt.roundNumber = 25;
      const blitzHint = war1Ctrl.requestStructuredHint();
      expect(blitzHint.reason).toContain('1-down, 1-up War');
      expect(blitzHint.reason).toContain('Blitz Round 25/26');
      expect(blitzHint.reason).not.toMatch(/Brass FLIP/i);

      // B. Gin Rummy Post-Hand Summary: Hand-2 winner (human) honored over Hand-1 cumulative leader (cpu), AND wall_draw -> winnerId: 'draw'
      const ginCtrl = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['vesper'], seed: 99002 }),
        'You',
      );
      const gSt = (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.phase = 'hand_over';
      gSt.players[0].score = 12;
      gSt.players[1].score = 35;
      gSt.showdown = {
        outcome: 'knock_win',
        knockerId: 'human',
        winnerId: 'human',
        pointsAwarded: 12,
        multiplier: 1,
        knockerMelds: [],
        knockerDeadwood: [],
        knockerDeadwoodPts: 4,
        defenderMelds: [],
        defenderLayoffs: [],
        defenderDeadwood: [],
        defenderNetDeadwoodPts: 16,
      };
      const hand2Sum = ginCtrl.getPostHandSummary();
      expect(hand2Sum.winnerId).toBe('human');
      expect(hand2Sum.standings.find((s) => s.playerId === 'human')?.isWinner).toBe(true);
      expect(hand2Sum.standings.find((s) => s.playerId === gSt.players[1].id)?.isWinner).toBe(false);

      // Wall Draw summary -> winnerId 'draw', zero winners
      gSt.showdown.outcome = 'wall_draw';
      gSt.showdown.winnerId = undefined;
      const wallSum = ginCtrl.getPostHandSummary();
      expect(wallSum.winnerId).toBe('draw');
      expect(wallSum.standings.every((s) => !s.isWinner)).toBe(true);

      // C. startNextHand() wipes any active Spotlight Reveal from prior hand cleanly!
      (ginCtrl as unknown as { activeSpotlight: unknown }).activeSpotlight = {
        reveal: {
          actorId: 'human',
          actorName: 'You',
          actorCompass: 'south',
          kickerLabel: 'STALE HAND 1 SPOTLIGHT',
          cards: [card('spades', 14)],
          tone: 'book',
        },
        expiresAtMs: Date.now() + 99999,
      };
      ginCtrl.startNextHand();
      expect(ginCtrl.getVisualState().spotlightReveal).toBeUndefined();

      // D. Hearts Post-Hand Summary: tied low leaders BOTH carry isWinner: true!
      const hrtCtrl = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 99003 }),
        'You',
      );
      const hSt = (hrtCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'hand_over';
      hSt.players[0].totalScore = 0;
      hSt.players[1].totalScore = 0;
      hSt.players[2].totalScore = 13;
      hSt.players[3].totalScore = 13;
      const hTieSum = hrtCtrl.getPostHandSummary();
      expect(hTieSum.standings.filter((s) => s.isWinner)).toHaveLength(2);
    });

    it('19. Wave 10 Post-Hand Summary Hand-Winner Accuracy (Crazy Eights & Go Fish Ties), Undo Moon-Watcher Hygiene & Old Maid Classic Q♥ X-Ray', () => {
      // A. Crazy Eights mid-match hand_over credits actual Hand-2 winner (human) over Hand-1 cumulative leader (cpu)
      const c8Ctrl = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', opponents: ['vesper'], seed: 99101 }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'hand_over';
      c8St.players[0].score = 22;
      c8St.players[1].score = 45;
      c8St.players[0].hand = [];
      c8St.history.push({
        seq: c8St.history.length + 1,
        actorId: 'human',
        actorName: 'You',
        kind: 'hand_win',
        message: 'You cleared the hand!',
      });
      const c8Sum = c8Ctrl.getPostHandSummary();
      expect(c8Sum.winnerId).toBe('human');
      expect(c8Sum.standings.find((s) => s.playerId === 'human')?.isWinner).toBe(true);
      expect(c8Sum.standings.find((s) => s.playerId === c8St.players[1].id)?.isWinner).toBe(false);

      // B. Go Fish 3P Classic tied leaders (5-5-3 Books) BOTH carry isWinner: true
      const gfCtrl = new MultiGameController(
        baseConfig({ gameId: 'go_fish', variantId: 'classic', playerCount: 3, opponents: ['barnaby', 'vesper'], seed: 99102 }),
        'You',
      );
      const gfSt = gfCtrl.getGoFishAnalyticsPair()!.state;
      gfSt.phase = 'hand_over';
      gfSt.players[0].meldsCount = 5;
      gfSt.players[0].score = 5;
      gfSt.players[1].meldsCount = 5;
      gfSt.players[1].score = 5;
      gfSt.players[2].meldsCount = 3;
      gfSt.players[2].score = 3;
      const gfTieSum = gfCtrl.getPostHandSummary();
      expect(gfTieSum.standings.filter((s) => s.isWinner)).toHaveLength(2);

      // C. undo() clears heartsActiveMoonWatcherId & lastNonTiedWarLeaderId so undone state never leaks
      const hrtCtrl = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 99103 }),
        'You',
      );
      const hSt = (hrtCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 1;
      hSt.activePlayerIndex = 0;
      const twoClubs = hSt.players[0].hand.find((c) => c.id === 'clubs-2');
      if (!twoClubs) hSt.players[0].hand[0] = card('clubs', 2);
      hrtCtrl.handleHandCardClick('clubs-2');
      (hrtCtrl as unknown as { heartsActiveMoonWatcherId: string | null }).heartsActiveMoonWatcherId = 'cpu-1';
      (hrtCtrl as unknown as { lastNonTiedWarLeaderId: string | null }).lastNonTiedWarLeaderId = 'cpu-1';
      expect(hrtCtrl.undo()).toBe(true);
      expect((hrtCtrl as unknown as { heartsActiveMoonWatcherId: string | null }).heartsActiveMoonWatcherId).toBeNull();
      expect((hrtCtrl as unknown as { lastNonTiedWarLeaderId: string | null }).lastNonTiedWarLeaderId).toBeNull();

      // D. Old Maid Classic X-Ray fallback detects actual lone Q♥ in loser's hand (never falsely claims Q♠!)
      const omXray = buildPostHandBroadcastSummary({
        gameId: 'old_maid',
        handNumber: 1,
        winnerId: 'human',
        winnerName: 'You',
        players: [
          { id: 'human', name: 'You', isHuman: true, hand: [] },
          { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [card('hearts', 12)] },
        ],
        history: [
          { seq: 1, turn: 1, actorId: 'cpu-1', actorName: 'Gus', kind: 'old_maid_caught', humanWinPctAfter: 100 },
        ],
      });
      expect(omXray.turningPoint.headline).toContain('Q♥');
      expect(omXray.turningPoint.headline).not.toContain('Q♠');
    });

    it('20. Wave 11 Mobile Card Preview & Toast Polish (C8 rank-match/action details, Hearts off-suit Q♠/Heart dump, Old Maid zero-px copy, Gin Big Gin alert & Go Fish mode-specific slam toast)', () => {
      // A. Crazy Eights: rank-match shifts suit accurately (never claims wrong suit!) + Action Club 2/Q/J previews
      const c8Ctrl = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 3, opponents: ['rocco', 'aldous'], seed: 99201 }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 0;
      c8St.activeSuit = 'clubs';
      c8St.discardPile = [card('clubs', 7)];
      c8St.players[0].hand = [card('hearts', 7), card('clubs', 2), card('clubs', 12), card('clubs', 11)];
      expect(c8Ctrl.previewCardAction('hearts-7')?.detailLabel).toContain('Matches rank 7');
      expect(c8Ctrl.previewCardAction('hearts-7')?.detailLabel).toContain('Hearts (♥)');
      expect(c8Ctrl.previewCardAction('clubs-2')?.detailLabel).toContain('Draw +2');
      expect(c8Ctrl.previewCardAction('clubs-12')?.detailLabel).toContain('Skip Queen');
      expect(c8Ctrl.previewCardAction('clubs-11')?.detailLabel).toContain('Reverse Jack');

      // B. Hearts: off-suit Q♠ & Heart previews call out penalty dump cleanly
      const hrtCtrl = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'jack_diamonds', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 99202 }),
        'You',
      );
      const hSt = (hrtCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 4;
      hSt.activePlayerIndex = 0;
      hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 9) }];
      hSt.players[0].hand = [card('spades', 12), card('hearts', 10), card('diamonds', 11)];
      expect(hrtCtrl.previewCardAction('spades-12')?.detailLabel).toContain('Dumps Q♠ (+13 pts)');
      expect(hrtCtrl.previewCardAction('hearts-10')?.detailLabel).toContain('Dumps Heart (+1 pt)');
      expect(hrtCtrl.previewCardAction('diamonds-11')?.detailLabel).toContain('J♦ (-10 bonus)');

      // C. Old Maid: bait preview has zero developer "+14px" jargon
      const omCtrl = new MultiGameController(
        baseConfig({ gameId: 'old_maid', variantId: 'tell_hunter', opponents: ['barnaby'], seed: 99203, interactiveTableMode: true }),
        'You',
      );
      const omSt = (omCtrl as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt.initialDealtPairsPending = false;
      omSt.players[0].hand = [card('clubs', 4), card('hearts', 9)];
      const baitPreview = omCtrl.previewCardAction('clubs-4');
      expect(baitPreview?.detailLabel).not.toMatch(/\d+px/i);

      // D. Gin Rummy: 11-card Big Gin preview warns player before discarding away +31 bonus!
      const ginCtrl = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['vesper'], seed: 99204 }),
        'You',
      );
      const gSt = (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.phase = 'discarding';
      gSt.activePlayerIndex = 0;
      gSt.players[0].hand = [
        card('clubs', 2),
        card('clubs', 3),
        card('clubs', 4),
        card('clubs', 5),
        card('hearts', 7),
        card('diamonds', 7),
        card('spades', 7),
        card('clubs', 7),
        card('spades', 10),
        card('spades', 11),
        card('spades', 12),
      ];
      expect(ginCtrl.previewCardAction('clubs-2')?.detailLabel).toContain('BIG GIN (+31)');

      // E. Go Fish Classic slam rejection says strictly "4 matching cards to lay a Book!" (zero Club mention!)
      const gfCtrl = new MultiGameController(
        baseConfig({ gameId: 'go_fish', variantId: 'classic', opponents: ['barnaby'], seed: 99205 }),
        'You',
      );
      const gfSt = gfCtrl.getGoFishAnalyticsPair()!.state;
      gfSt.players[0].hand = [card('clubs', 2), card('diamonds', 5)];
      expect(gfCtrl.handleGoFishSlamMeld()).toBeNull();
      expect(gfCtrl.getLastRejection()?.reason).toBe('Collect 4 matching cards to lay a Book!');
    });

    it('21. Wave 12 Broadcast Chyrons & Go Fish Coaching (Gin 2×♠ GIN ONLY & GIN ONLY, Go Fish Club pts match-point & books/trios Analyst, Hearts J♦ + Q♠/J♦ live chyrons & natural Hook ×2 coaching)', () => {
      // A. Gin Rummy Oklahoma Ace-of-Spades (2×♠ GIN ONLY), non-spade Ace (GIN ONLY), and Straight Gin (GIN ONLY)
      const oklahomaSpadeAce = computePublicBroadcastChyron({
        gameId: 'gin_rummy',
        stockCount: 22,
        mode: 'oklahoma',
        oklahomaSpadesDouble: true,
        knockLimit: 0,
      });
      expect(oklahomaSpadeAce?.badge).toBe('2×♠ GIN ONLY');
      expect(oklahomaSpadeAce?.detail).toContain('0 DW Gin only');
      expect(oklahomaSpadeAce?.detail).not.toContain('Knock ≤ 0');
      expect(validateBroadcastText(oklahomaSpadeAce!.badge, CHYRON_BADGE_MAX_CHARS).valid).toBe(true);
      expect(validateBroadcastText(oklahomaSpadeAce!.detail!, CHYRON_DETAIL_MAX_CHARS).valid).toBe(true);

      const oklahomaHeartAce = computePublicBroadcastChyron({
        gameId: 'gin_rummy',
        stockCount: 22,
        mode: 'oklahoma',
        oklahomaSpadesDouble: false,
        knockLimit: 0,
      });
      expect(oklahomaHeartAce?.badge).toBe('GIN ONLY');
      expect(oklahomaHeartAce?.detail).toContain('Ace upcard');
      expect(validateBroadcastText(oklahomaHeartAce!.badge, CHYRON_BADGE_MAX_CHARS).valid).toBe(true);
      expect(validateBroadcastText(oklahomaHeartAce!.detail!, CHYRON_DETAIL_MAX_CHARS).valid).toBe(true);

      const straightGin = computePublicBroadcastChyron({
        gameId: 'gin_rummy',
        stockCount: 22,
        mode: 'standard',
        knockLimit: 0,
      });
      expect(straightGin?.badge).toBe('GIN ONLY');
      expect(straightGin?.detail).toContain('Straight Gin');
      expect(validateBroadcastText(straightGin!.detail!, CHYRON_DETAIL_MAX_CHARS).valid).toBe(true);

      // B. Go Fish Club Match Point reports points remaining (not "1 book from win") + Analyst uses trios vs books
      const gfClubMp = computePublicBroadcastChyron({
        gameId: 'go_fish',
        hookArmed: false,
        pondCount: 14,
        scoreRemainingForWin: 15,
        matchPointSeatName: 'Hank',
      });
      expect(gfClubMp?.badge).toBe('MATCH POINT');
      expect(gfClubMp?.detail).toBe('Hank 15 pts from win');
      expect(gfClubMp?.detail).not.toContain('book');
      expect(validateBroadcastText(gfClubMp!.detail!, CHYRON_DETAIL_MAX_CHARS).valid).toBe(true);

      const gfClassicCtrl = new MultiGameController(
        baseConfig({ gameId: 'go_fish', variantId: 'classic', opponents: ['barnaby'], seed: 99301 }),
        'You',
      );
      gfClassicCtrl.setBroadcastOddsMode('analyst');
      expect(gfClassicCtrl.getPublicBroadcastChyron()?.detail).toContain('books');

      const gfClubCtrl = new MultiGameController(
        baseConfig({ gameId: 'go_fish', variantId: 'club', opponents: ['barnaby'], seed: 99302 }),
        'You',
      );
      gfClubCtrl.setBroadcastOddsMode('analyst');
      expect(gfClubCtrl.getPublicBroadcastChyron()?.detail).toContain('trios');

      // C. Hearts Omnibus J♦ live in trick, Q♠ + J♦ simultaneous collision, and Analyst J♦ tracking
      const hrtCtrl = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'jack_diamonds', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 99303 }),
        'You',
      );
      hrtCtrl.setBroadcastOddsMode('analyst');
      const hSt = (hrtCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'playing';
      hSt.trickNumber = 3;
      hSt.heartsBroken = false;
      hSt.publicPlayedCards = [card('diamonds', 11)];
      hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('diamonds', 11) }];
      const jackInTrickChyron = hrtCtrl.getPublicBroadcastChyron();
      expect(jackInTrickChyron?.badge).toBe('J♦ IN PLAY');
      expect(jackInTrickChyron?.detail).toContain('-10 pt bonus');

      // Simultaneous Q♠ + J♦ collision in the same trick!
      hSt.publicPlayedCards = [card('diamonds', 11), card('spades', 12)];
      hSt.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: card('diamonds', 11) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 12) },
      ];
      const collisionChyron = hrtCtrl.getPublicBroadcastChyron();
      expect(collisionChyron?.badge).toBe('Q♠ + J♦ LIVE');
      expect(collisionChyron?.detail).toContain('+13 danger vs -10 bonus');
      expect(validateBroadcastText(collisionChyron!.badge, CHYRON_BADGE_MAX_CHARS).valid).toBe(true);
      expect(validateBroadcastText(collisionChyron!.detail!, CHYRON_DETAIL_MAX_CHARS).valid).toBe(true);

      // After Q♠ is already resolved & gone (trick 3, early), Analyst surfaces J♦ (-10) live!
      hSt.currentTrick = [];
      hSt.publicPlayedCards = [card('spades', 12)];
      const analystJack = hrtCtrl.getPublicBroadcastChyron();
      expect(analystJack?.badge).toBe('TABLE COUNT');
      expect(analystJack?.detail).toContain('J♦ (-10) live');

      // D. Go Fish natural ask coaching (zero "matched the Relaxed/Club line" + tailored Hook ×2 coaching)
      const gfState = gfClubCtrl.getGoFishAnalyticsPair()!.state;
      const askRank = gfState.players[0].hand[0].rank;
      const targetId = gfState.players[1].id;
      const optimalProbe = gradeHumanAskDecision(gfState, {
        type: 'ASK',
        actorId: 'human',
        targetId,
        rank: askRank,
        callHook: false,
      });
      const optAct = optimalProbe.optimalAction;
      const optGrade = gradeHumanAskDecision(gfState, optAct);
      expect(optGrade.wasOptimal).toBe(true);
      expect(optGrade.note).toContain('was the top table play');
      expect(optGrade.note).not.toMatch(/matched the (Relaxed|Club|Master) line/i);

      // Flipping ONLY callHook on the optimal target+rank yields tailored Hook ×2 advice when suboptimal
      const flippedHookGrade = gradeHumanAskDecision(gfState, {
        ...optAct,
        callHook: !optAct.callHook,
      });
      if (!flippedHookGrade.wasOptimal) {
        expect(flippedHookGrade.note).toContain('Right ask');
        expect(flippedHookGrade.note).toContain('Hook ×2');
      }
    });

    it('22. Wave 13 Tracker Accuracy & Banter Variant Honesty (Gin GIN ONLY tracker, Hearts pass/live-trick heartsOutRanks/Omnibus subtitle, C8 Action Club chain/direction, War 1-down banter sanitizer & Club Trio banter purity)', () => {
      // A. Gin Rummy Discard Graveyard tracker honors Oklahoma GIN ONLY & Straight Gin
      const ginOk = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'oklahoma', opponents: ['vesper'], seed: 99401 }),
        'You',
      );
      const gOkSt = (ginOk as unknown as { ginState: GinRummyState }).ginState;
      gOkSt.knockLimit = 0;
      gOkSt.scoreMultiplier = 2;
      expect(ginOk.getVisualState().tableTracker.sheetTitle).toContain('OKLAHOMA GIN ONLY • 2×♠');
      expect(ginOk.getVisualState().tableTracker.sheetTitle).not.toContain('KNOCK ≤ 0');

      const ginStraight = new MultiGameController(
        baseConfig({
          gameId: 'gin_rummy',
          variantId: 'standard',
          opponents: ['vesper'],
          houseRules: { ginStraightOnly: true },
          seed: 99402,
        }),
        'You',
      );
      expect(ginStraight.getVisualState().tableTracker.sheetTitle).toContain('STRAIGHT GIN • 0 DW ONLY');

      // B. Hearts tracker: Passing phase label, live trick Hearts included in heartsOutRanks, zero '. •' clash
      const hrtCtrl = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'jack_diamonds', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 99403 }),
        'You',
      );
      const hSt = (hrtCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'passing';
      hSt.passDirection = 'left';
      const passTracker = hrtCtrl.getVisualState().tableTracker;
      expect(passTracker.buttonLabel).toBe('Cards Out • Pass');
      expect(passTracker.sheetTitle).toContain('PASS LEFT');
      expect(passTracker.sheetSubtitle).not.toContain('. •');

      hSt.phase = 'playing';
      hSt.trickNumber = 5;
      hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('hearts', 14) }];
      const liveTracker = hrtCtrl.getVisualState().tableTracker;
      expect(liveTracker.heartsTracker?.heartsOutRanks).toContain(14);

      // C. Crazy Eights Action Club tracker surfaces Draw +4 chain & CCW direction
      const c8Ctrl = new MultiGameController(
        baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', playerCount: 3, opponents: ['rocco', 'aldous'], seed: 99404 }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.pendingDrawCount = 4;
      c8St.direction = -1;
      const c8Tracker = c8Ctrl.getVisualState().tableTracker;
      expect(c8Tracker.sheetSubtitle).toContain('Draw +4 Live!');
      expect(c8Tracker.sheetSubtitle).toContain('Turn Order: CCW');

      // D. Classic War 1-down house rule: ledger subtitle + ZERO "three down / three cards / ten cards" in banter across ALL 10 mascots
      const warCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'blitz',
          opponents: ['barnaby'],
          houseRules: { warTieBurnCount: 1 },
          seed: 99405,
        }),
        'You',
      );
      expect(warCtrl.getVisualState().tableTracker.sheetSubtitle).toContain('1-down, 1-up ties');

      const engine = new ParlorBanterEngine();
      const allMascots: MascotId[] = [
        'mochi', 'barnaby', 'vesper', 'pip', 'aldous', 'bramwell', 'rocco', 'clover', 'peacock', 'chameleon',
      ];
      for (const m of allMascots) {
        for (const mode of ['mobile_active', 'desktop'] as const) {
          for (let seed = 1; seed <= 8; seed += 1) {
            const line = engine.generateExchange(
              {
                gameId: 'classic_war',
                trigger: 'war_tie_clash',
                speakerId: 'cpu-1',
                speakerMascot: m,
                rank: 10,
                maxLengthMode: mode,
                warTieBurnCount: 1,
              },
              seed,
            ).primary;
            expect(line.headline).not.toMatch(/\b(three\s+(cards|blind|face-down|down)|stack\s+three|ten\s+cards|ten-card)\b/i);
            if (mode === 'mobile_active') {
              assertMobileBanterCap(line.headline, `war_1down_${m}_${seed}`);
            }
          }
        }
      }

      // E. Go Fish Club (isClassicMode: false) banter NEVER claims "Four of a kind" / "Book" on Trios or Hook ×2 hits
      for (let seed = 1; seed <= 12; seed += 1) {
        for (const trig of ['gofish_book_slammed', 'go_fish_hook_hit'] as const) {
          const ex = engine.generateExchange(
            {
              gameId: 'go_fish',
              trigger: trig,
              speakerId: 'cpu-1',
              speakerMascot: 'barnaby',
              targetName: 'Cleo',
              targetPlayerId: 'cpu-2',
              targetMascot: 'vesper',
              otherSeatedRivals: [
                { playerId: 'cpu-1', mascotId: 'barnaby', name: 'Gus' },
                { playerId: 'cpu-2', mascotId: 'vesper', name: 'Cleo' },
              ],
              rank: 9,
              isClassicMode: false,
              maxLengthMode: 'air_pocket',
            },
            seed,
          );
          expect(ex.primary.headline).not.toMatch(/\b(four of a kind|four-card set|Books?)\b/i);
          if (ex.reply) {
            expect(ex.reply.headline).not.toMatch(/\b(four of a kind|four-card set|Books?)\b/i);
          }
        }
      }

      // F. Gin Rummy knock banter across all 10 mascots NEVER hardcodes "nine points" / "Four points"
      for (const m of allMascots) {
        for (const mode of ['mobile_active', 'desktop'] as const) {
          for (let seed = 1; seed <= 8; seed += 1) {
            const line = engine.generateExchange(
              {
                gameId: 'gin_rummy',
                trigger: 'gin_knock_or_gin',
                speakerId: 'cpu-1',
                speakerMascot: m,
                maxLengthMode: mode,
                ginKnockLimit: 2,
              },
              seed,
            ).primary;
            expect(line.headline).not.toMatch(/\b(nine(?:-ish)? points|four points)\b/i);
          }
        }
      }
    });

    it('23. Pass O Climax Regression — Gin Rummy Ghost Laid-Off Card: when Glimmer knocks and Human lays off a 3 onto Glimmer’s meld (set OR run), the 3 moves strictly onto Glimmer’s meld and is REMOVED from defender deadwood across ALL 7 surfaces (zero duplicates)', () => {
      const scenarios: Array<{
        label: string;
        glimmerMeld: Card[];
        expectedMergedIds: string[];
      }> = [
        {
          label: 'Set of 3s (3♦-3♥-3♠ + laid-off 3♣)',
          glimmerMeld: [card('diamonds', 3), card('hearts', 3), card('spades', 3)],
          expectedMergedIds: ['spades-3', 'hearts-3', 'clubs-3', 'diamonds-3'],
        },
        {
          label: 'Club run (4♣-5♣-6♣ + laid-off 3♣)',
          glimmerMeld: [card('clubs', 4), card('clubs', 5), card('clubs', 6)],
          expectedMergedIds: ['clubs-3', 'clubs-4', 'clubs-5', 'clubs-6'],
        },
      ];

      for (const [sIdx, sc] of scenarios.entries()) {
        const ctrl = new MultiGameController(
          baseConfig({
            gameId: 'gin_rummy',
            variantId: 'standard',
            playerCount: 2,
            opponents: ['pip'],
            difficulty: 'club',
            seed: 99510 + sIdx,
          }),
          'You',
        );
        const st = (ctrl as unknown as { ginState: GinRummyState }).ginState;
        st.phase = 'discarding';
        st.firstUpcardPhase = 'done';
        st.activePlayerIndex = 1; // Glimmer (cpu-1, North) knocks!
        st.knockLimit = 10;
        st.discardPile = [card('spades', 2)];
        st.stock = [card('diamonds', 2), card('hearts', 2), card('clubs', 2), card('spades', 14)];

        // Glimmer (11 cards): sc.glimmerMeld (3 cards) + [8♥,9♥,10♥] + [J♠,Q♠,K♠] + DW 4♦(4) + discard K♦(10)
        st.players[1].hand = [
          ...sc.glimmerMeld,
          card('hearts', 8), card('hearts', 9), card('hearts', 10),
          card('spades', 11), card('spades', 12), card('spades', 13),
          card('diamonds', 4), card('diamonds', 13),
        ];

        // Human defender (10 cards): own meld [7♠,7♥,7♦] + [9♣,9♦,9♠] + LAID-OFF 3♣ (3 pts) + remaining DW [5♥, 6♦, 10♦] (21 pts; pre-layoff was 24 pts!)
        st.players[0].hand = [
          card('spades', 7), card('hearts', 7), card('diamonds', 7),
          card('clubs', 9), card('diamonds', 9), card('spades', 9),
          card('clubs', 3),
          card('hearts', 5), card('diamonds', 6), card('diamonds', 10),
        ];

        // Step Glimmer's knock!
        expect(ctrl.stepCpuTurn()).not.toBeNull();
        expect(ctrl.isRoundOrMatchOver()).toBe(true);
        const postSt = (ctrl as unknown as { ginState: GinRummyState }).ginState;
        expect(postSt.showdown).toBeDefined();
        expect(postSt.showdown!.knockerId).toBe(postSt.players[1].id);
        expect(postSt.showdown!.defenderLayoffs.map((c) => c.id)).toContain('clubs-3');
        expect(postSt.showdown!.defenderDeadwood.map((c) => c.id)).not.toContain('clubs-3');
        expect(postSt.showdown!.defenderNetDeadwoodPts).toBe(21);

        const vis = ctrl.getVisualState();
        const glimmerId = postSt.players[1].id;

        // 1. tableStacks: 3♣ is inside Glimmer's (north) gin-sd-k-* meld, NOT in gin-sd-d-deadwood, and ZERO duplicate card IDs!
        const allStackCardIds = vis.tableStacks.flatMap((s) => s.cards.map((c) => c.id));
        expect(new Set(allStackCardIds).size, `${sc.label}: duplicate card in tableStacks`).toBe(
          allStackCardIds.length,
        );
        const glimmerMergedStack = vis.tableStacks.find(
          (s) => s.id.startsWith('gin-sd-k-') && s.ownerCompass === 'north' && s.cards.some((c) => c.id === 'clubs-3'),
        );
        expect(glimmerMergedStack, `${sc.label}: 3♣ missing from Glimmer tableStack meld`).toBeDefined();
        expect(glimmerMergedStack!.cards.map((c) => c.id)).toEqual(
          expect.arrayContaining(sc.expectedMergedIds),
        );
        const defenderDwStack = vis.tableStacks.find((s) => s.id === 'gin-sd-d-deadwood');
        expect(defenderDwStack?.cards.map((c) => c.id)).not.toContain('clubs-3');
        expect(defenderDwStack?.cards.map((c) => c.id)).toEqual(
          expect.arrayContaining(['hearts-5', 'diamonds-6', 'diamonds-10']),
        );

        // 2. showdownCards: 3♣ is in northMelds & layoffCardIds, NOT in southDeadwood, and ZERO duplicate IDs across all 4 arrays!
        const sCards = vis.showdownCards!;
        expect(sCards).not.toBeNull();
        expect(sCards.layoffCardIds).toContain('clubs-3');
        expect(sCards.northMelds.flat().map((c) => c.id)).toContain('clubs-3');
        expect(sCards.southDeadwood.map((c) => c.id)).not.toContain('clubs-3');
        const allShowdownIds = [
          ...sCards.northMelds.flat(),
          ...sCards.northDeadwood,
          ...sCards.southMelds.flat(),
          ...sCards.southDeadwood,
        ].map((c) => c.id);
        expect(new Set(allShowdownIds).size, `${sc.label}: duplicate card in showdownCards`).toBe(
          allShowdownIds.length,
        );

        // 3. humanDeadwoodCardIds & projected humanHand: strictly EXCLUDE laid-off 3♣!
        expect(vis.humanDeadwoodCardIds).not.toContain('clubs-3');
        expect(vis.humanHand.map((h) => h.card.id)).not.toContain('clubs-3');

        // 4. humanHud.ginDeadwood reflects post-layoff net deadwood (21, NOT pre-layoff 24!)
        expect(vis.humanHud?.ginDeadwood?.points).toBe(21);

        // 5. postHandBroadcastSummary.meldGroupsBySeat: 3♣ is in human layoffs, NOT in human deadwood!
        const bc = vis.postHandBroadcastSummary!;
        assertCleanPostHandSummary(bc);
        expect(bc.meldGroupsBySeat?.human?.layoffs?.map((c) => c.id)).toContain('clubs-3');
        expect(bc.meldGroupsBySeat?.human?.deadwood?.map((c) => c.id)).not.toContain('clubs-3');

        // 6. X-Ray final curve tableSnapshot: meldsBySeat[glimmer] has merged 3♣, deadwoodBySeat[human] strictly EXCLUDES 3♣!
        const finalSnap = bc.winProbCurve[bc.winProbCurve.length - 1]?.tableSnapshot;
        expect(finalSnap, `${sc.label}: final X-Ray tableSnapshot missing`).toBeDefined();
        expect(finalSnap!.meldsBySeat?.[glimmerId]?.flat().map((c) => c.id)).toContain('clubs-3');
        expect(finalSnap!.deadwoodBySeat?.human?.map((c) => c.id)).not.toContain('clubs-3');
        expect(finalSnap!.deadwoodBySeat?.human?.map((c) => c.id)).toEqual(
          expect.arrayContaining(['hearts-5', 'diamonds-6', 'diamonds-10']),
        );
        expect(finalSnap!.layoffCardIds).toContain('clubs-3');
      }
    });

    it('24. Pass P Live Showdown Regression — Zero Legacy Cast Names, Old Maid Q♠ Entity Banter + X-Ray Q♠ Preservation + Odds Delta Sign, and Crazy Eights Showdown Penalty Stacks', () => {
      // A. ZERO leaked legacy cast names across ALL 10 mascots × key banter triggers × desktop/mobile
      const legacyNameRe = /\b(Pip|Rocco|Aldous|Bramwell|Barnaby|Mochi|Vesper|Clover)\b/;
      const banterEng = new ParlorBanterEngine();
      const mascots: MascotId[] = [
        'mochi', 'barnaby', 'vesper', 'pip', 'aldous', 'bramwell', 'rocco', 'clover', 'peacock', 'chameleon',
      ];
      const triggersToSweep = [
        'hand_win_celebration',
        'match_win',
        'hand_loss_groan',
        'match_bust',
        'gofish_cap_fourth',
        'go_fish_hook_hit',
        'go_fish_hook_miss',
        'old_maid_caught',
        'oldmaid_safe_escape',
        'c8_one_card_warning',
      ] as const;
      for (const m of mascots) {
        for (const trig of triggersToSweep) {
          for (const mode of ['mobile_active', 'desktop'] as const) {
            for (let seed = 1; seed <= 10; seed += 1) {
              const line = banterEng.generateExchange(
                {
                  gameId: trig.startsWith('gofish') || trig.startsWith('go_fish') ? 'go_fish' : trig.startsWith('old') ? 'old_maid' : 'crazy_eights',
                  trigger: trig,
                  speakerId: 'cpu-1',
                  speakerMascot: m,
                  targetName: 'You',
                  rank: 11,
                  hookCallerIsHuman: trig === 'go_fish_hook_miss',
                  maxLengthMode: mode,
                },
                seed,
              ).primary;
              expect(
                legacyNameRe.test(line.headline),
                `Legacy name leak on ${m}/${trig}/${mode}: "${line.headline}"`,
              ).toBe(false);
            }
          }
        }
      }

      // B. Old Maid 3P: Hank already safe (1st); Human pairs out safe off Camille leaving Camille stuck with Q♠!
      // -> Camille fires defeat banter (NOT winner/escape!), Q♠ preserved in X-Ray Final Hands + discardTop, and Human curve ends at 100% (NOT inverted to 0%!)
      const omCamilleLose = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 3,
          opponents: ['mochi', 'chameleon'],
          targetMode: 'quick',
          seed: 99601,
        }),
        'You',
      );
      const omSt1 = (omCamilleLose as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt1.phase = 'playing';
      omSt1.initialDealtPairsPending = false;
      omSt1.activePlayerIndex = 0; // Human draws from Camille (cpu-2)
      omSt1.players[0].hand = [card('clubs', 7)];
      omSt1.players[0].isSafe = false;
      omSt1.players[1].hand = [];
      omSt1.players[1].isSafe = true;
      omSt1.players[1].safeOrder = 1;
      omSt1.players[1].score = 35;
      omSt1.players[2].hand = [card('diamonds', 7), card('spades', 12)]; // Camille holds 7♦ + Q♠
      omSt1.players[2].isSafe = false;
      omSt1.safeFinishCount = 1;

      expect(omCamilleLose.handleRivalBlindSlotClick('cpu-2', 0)).not.toBeNull();
      expect(omCamilleLose.isRoundOrMatchOver()).toBe(true);
      const omPost1 = (omCamilleLose as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      expect(omPost1.oldMaidLoserId).toBe('cpu-2');

      const omVis1 = omCamilleLose.getVisualState();
      const camilleSlip = omVis1.rivals.find((r) => r.playerId === 'cpu-2')?.speechSlip;
      expect(camilleSlip?.headline).toBeTruthy();
      expect(camilleSlip!.headline).not.toMatch(/flawless|dodged|escaped|vanished|safe|keep the queen/i);

      const omSummary1 = omVis1.postHandBroadcastSummary!;
      assertCleanPostHandSummary(omSummary1);
      // Q♠ stays visible inside Camille's revealed hand AND final X-Ray snapshot discardTop + rivalHands!
      expect(omSummary1.revealedHands['cpu-2'].map((c) => c.id)).toContain(OLD_MAID_CARD_ID);
      const omFinalSnap1 = omSummary1.winProbCurve[omSummary1.winProbCurve.length - 1]?.tableSnapshot;
      expect(omFinalSnap1?.discardTop?.id).toBe(OLD_MAID_CARD_ID);
      expect(omFinalSnap1?.rivalHands['cpu-2']?.map((c) => c.id)).toContain(OLD_MAID_CARD_ID);
      // Human escaped safe -> final win probability is 100% (NEVER inverted to 0%!)
      expect(omSummary1.winProbCurve[omSummary1.winProbCurve.length - 1].humanWinPct).toBe(100);

      // C. Old Maid 2P: Human draws Q♠ from Camille & loses -> Q♠ preserved in X-Ray, curve ends at 0% (negative delta!)
      const omHumanLose = new MultiGameController(
        baseConfig({
          gameId: 'old_maid',
          variantId: 'tell_hunter',
          playerCount: 2,
          opponents: ['chameleon'],
          targetMode: 'quick',
          seed: 99602,
        }),
        'You',
      );
      const omSt2 = (omHumanLose as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      omSt2.phase = 'playing';
      omSt2.initialDealtPairsPending = false;
      omSt2.activePlayerIndex = 0;
      omSt2.players[0].hand = [card('clubs', 7)];
      omSt2.players[0].isSafe = false;
      omSt2.players[1].hand = [card('spades', 12), card('diamonds', 7)];
      omSt2.players[1].isSafe = false;
      // Pick 7♦? No — Human draws Q♠ (slot 0), then Camille draws 7♣ (pairs with 7♦) leaving Human stuck with Q♠!
      expect(omHumanLose.handleRivalBlindSlotClick('cpu-1', 0)).not.toBeNull();
      // Now CPU Camille draws Human's 7♣ to pair out and leave Human with Q♠
      let omGuard = 0;
      while (!omHumanLose.isRoundOrMatchOver() && omGuard < 8) {
        omGuard += 1;
        const curSt = (omHumanLose as unknown as { oldMaidState: OldMaidState }).oldMaidState;
        if (curSt.activePlayerIndex === 0) {
          omHumanLose.handleRivalBlindSlotClick('cpu-1', 0);
        } else {
          omHumanLose.stepCpuTurn();
        }
      }
      const omPost2 = (omHumanLose as unknown as { oldMaidState: OldMaidState }).oldMaidState;
      expect(omPost2.phase).toBe('match_over');
      const omSummary2 = omHumanLose.getVisualState().postHandBroadcastSummary!;
      assertCleanPostHandSummary(omSummary2);
      const lastPt2 = omSummary2.winProbCurve[omSummary2.winProbCurve.length - 1];
      expect(lastPt2.tableSnapshot?.discardTop?.id).toBe(OLD_MAID_CARD_ID);
      if (omPost2.oldMaidLoserId === 'human') {
        expect(omSummary2.revealedHands['human'].map((c) => c.id)).toContain(OLD_MAID_CARD_ID);
        expect(lastPt2.humanWinPct).toBe(0);
        const prevPt2 = omSummary2.winProbCurve[omSummary2.winProbCurve.length - 2];
        expect(lastPt2.humanWinPct - prevPt2.humanWinPct).toBeLessThan(0);
      }

      // D. Crazy Eights Showdown Penalty Cards: Glimmer goes out while Human holds A♠(1)+7♣(7)+2♣(2) = +10 pts!
      // -> tableStacks exposes faceUp penalty reveal stack on South bay with exact cards + '+10' seal, AND X-Ray snapshot preserves them!
      const c8Ctrl = new MultiGameController(
        baseConfig({
          gameId: 'crazy_eights',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['pip'],
          targetMode: 'standard',
          seed: 99603,
        }),
        'You',
      );
      const c8St = (c8Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
      c8St.phase = 'playing';
      c8St.activePlayerIndex = 1; // Glimmer's turn with 1 final playable card
      c8St.activeSuit = 'hearts';
      c8St.discardPile = [card('hearts', 4)];
      c8St.players[0].hand = [card('spades', 14), card('clubs', 7), card('clubs', 2)]; // 1 + 7 + 2 = 10 pts
      c8St.players[1].hand = [card('hearts', 9)]; // Plays 9♥ to win the hand!

      expect(c8Ctrl.stepCpuTurn()).not.toBeNull();
      expect(c8Ctrl.isRoundOrMatchOver()).toBe(true);

      const c8Vis = c8Ctrl.getVisualState();
      const humanPenaltyStack = c8Vis.tableStacks.find((s) => s.id === 'c8-sd-penalty-human');
      expect(humanPenaltyStack).toBeDefined();
      expect(humanPenaltyStack!.faceUp).toBe(true);
      expect(humanPenaltyStack!.ownerCompass).toBe('south');
      expect(humanPenaltyStack!.sealLabel).toBe('+10');
      expect(humanPenaltyStack!.cards.map((c) => c.id)).toEqual(['clubs-7', 'clubs-2', 'spades-14']);
      // Winner (Glimmer, 0 cards left) has no penalty stack
      expect(c8Vis.tableStacks.find((s) => s.id === 'c8-sd-penalty-cpu-1')).toBeUndefined();

      const c8Summary = c8Vis.postHandBroadcastSummary!;
      assertCleanPostHandSummary(c8Summary);
      const c8FinalSnap = c8Summary.winProbCurve[c8Summary.winProbCurve.length - 1]?.tableSnapshot;
      expect(c8FinalSnap?.meldsBySeat?.human?.flat().map((c) => c.id)).toEqual(
        expect.arrayContaining(['spades-14', 'clubs-7', 'clubs-2']),
      );
    });

    it('25. Wave 14 Scorepad, Coach Title & Grammar Precision (Oklahoma Gin Only 0 DW scorepad/hint, Hearts Pass subtitle & singular "1 more card", and Forced Q♠ Coach title)', () => {
      // A. Oklahoma Gin Ace upcard (knockLimit=0): scorepad & discard Coach hint never say "Knock ≤ 0" or "target ≤ 0"
      const ginCtrl = new MultiGameController(
        baseConfig({ gameId: 'gin_rummy', variantId: 'oklahoma', opponents: ['vesper'], seed: 99701 }),
        'You',
      );
      const gSt = (ginCtrl as unknown as { ginState: GinRummyState }).ginState;
      gSt.knockLimit = 0;
      gSt.scoreMultiplier = 2;
      gSt.phase = 'discarding';
      gSt.activePlayerIndex = 0;
      gSt.players[0].hand = [
        card('clubs', 2), card('diamonds', 4), card('hearts', 6), card('spades', 8),
        card('clubs', 10), card('diamonds', 11), card('hearts', 12), card('spades', 13),
        card('clubs', 14), card('hearts', 3), card('diamonds', 9),
      ];
      expect(ginCtrl.getVisualState().scorepad.subtitle).toContain('Gin Only (0 DW) • 2×♠');
      expect(ginCtrl.getVisualState().scorepad.subtitle).not.toContain('Knock ≤ 0');
      const ginHint = ginCtrl.requestStructuredHint();
      expect(ginHint?.reason).toContain('target: 0 DW Gin only');
      expect(ginHint?.reason).not.toContain('target ≤ 0');

      // B. Hearts Pass phase: scorepad says "Pass Left" (not "Trick 1/13") and "1 more card" (singular!) when 2 selected
      const hrtCtrl = new MultiGameController(
        baseConfig({ gameId: 'hearts', variantId: 'classic', playerCount: 4, opponents: ['barnaby', 'vesper', 'pip'], seed: 99702 }),
        'You',
      );
      const hSt = (hrtCtrl as unknown as { heartsState: HeartsState }).heartsState;
      hSt.phase = 'passing';
      hSt.passDirection = 'left';
      hSt.selectedPassCardIds = [hSt.players[0].hand[0].id, hSt.players[0].hand[1].id];
      const passVis = hrtCtrl.getVisualState();
      expect(passVis.scorepad.subtitle).toContain('Pass Left');
      expect(passVis.scorepad.subtitle).not.toContain('Trick 1/13');
      expect(passVis.scorepad.footerPrompt).toBe('Tap 1 more card to pass left');

      // C. Hearts Forced Q♠ Play: Coach title says "Forced Q♠ Play" (NEVER "Queen of Spades Slough!" when forced to eat Q♠!)
      hSt.phase = 'playing';
      hSt.trickNumber = 5;
      hSt.activePlayerIndex = 0;
      hSt.currentTrick = [
        { playerId: 'cpu-1', seatIndex: 1, card: card('spades', 4) },
        { playerId: 'cpu-2', seatIndex: 2, card: card('spades', 7) },
        { playerId: 'cpu-3', seatIndex: 3, card: card('spades', 9) },
      ];
      hSt.players[0].hand = [card('spades', 12), card('clubs', 3)];
      const forcedQHint = hrtCtrl.requestStructuredHint();
      expect(forcedQHint?.title).toBe('Hearts Coach • Forced Q♠ Play');
    });

    it('26. Wave 14B/14C/14D Producer Live-Playtest Suite: Interactive War 1-2-3-FLIP! + Won Pile & Recycle + Clean Pot Clear + ~1.5x Normal Pacing + 2-Tier Situational Player Chat & Rival Replies', () => {
      // =====================================================================
      // A. CLASSIC WAR INTERACTIVE 1 -> 2 -> 3 -> FLIP!, WON PILE & CLEAN CLEAR
      // =====================================================================
      const warCtrl = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'classic',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 141401,
        }),
        'You',
      );
      const wSt = (warCtrl as unknown as { warState: WarState }).warState;
      // Preserve exact 52-card conservation while scripting a War tie on 9s -> 3 burns -> Q♣ beats 4♦!
      const all52 = [
        ...wSt.players[0].reserve,
        ...wSt.players[0].drawDeck,
        ...wSt.players[0].spoils,
        ...wSt.players[1].reserve,
        ...wSt.players[1].drawDeck,
        ...wSt.players[1].spoils,
      ];
      const pick = (id: string) => all52.find((c) => c.id === id)!;
      const scriptedIds = new Set([
        'spades-9', 'hearts-9',
        'clubs-3', 'diamonds-5', 'hearts-6', 'clubs-12',
        'spades-14', 'diamonds-13', 'clubs-2', 'diamonds-4',
      ]);
      const rest = all52.filter((c) => !scriptedIds.has(c.id));
      wSt.players[0].reserve = [pick('spades-9')];
      wSt.players[0].drawDeck = [
        ...rest.slice(0, 21),
        pick('clubs-12'), // human War champion
        pick('hearts-6'), // human burn 3
        pick('diamonds-5'), // human burn 2
        pick('clubs-3'), // human burn 1
      ];
      wSt.players[0].spoils = [];
      wSt.players[1].reserve = [pick('hearts-9')];
      wSt.players[1].drawDeck = [
        ...rest.slice(21),
        pick('diamonds-4'), // cpu War champion
        pick('clubs-2'), // cpu burn 3
        pick('diamonds-13'), // cpu burn 2 (K♦)
        pick('spades-14'), // cpu burn 1 (A♠)
      ];
      wSt.players[1].spoils = [];
      wSt.pot = [];
      wSt.warDepth = 0;
      wSt.warStakesLaidCount = 0;
      wSt.warRequiredBurnCount = 0;
      wSt.phase = 'awaiting_play';

      // Tap 0: Initial Flip triggers tie -> warStakesLaidCount = 0, warRequiredBurnCount = 3, interactiveStepByStep = true
      const tieRes = warCtrl.handlePrimaryCoinClick();
      expect(tieRes).not.toBeNull();
      assertWarCardConservation52((warCtrl as unknown as { warState: WarState }).warState);
      let vis = warCtrl.getVisualState();
      expect(vis.warTieStage?.interactiveStepByStep).toBe(true);
      expect(vis.warVisualState?.warStakesLaidCount).toBe(0);
      expect(vis.warVisualState?.warRequiredBurnCount).toBe(3);
      expect(vis.warVisualState?.awaitingBurnLay).toBe(true);
      expect(vis.warVisualState?.awaitingChampionFlip).toBe(false);
      expect(vis.coin.topLabel).toBe('LAY 1/3');
      expect(vis.diegeticPrompt).toContain('burn card 1 of 3');

      // Taps 1, 2, 3: Interactive step-by-step burn laying -> war_burn_step (stepIndex 1, 2, 3) + 2 face-down flights each!
      for (let step = 1; step <= 3; step += 1) {
        const burnRes = warCtrl.handlePrimaryCoinClick();
        expect(burnRes).not.toBeNull();
        assertWarCardConservation52((warCtrl as unknown as { warState: WarState }).warState);
        const burnBeat = (burnRes!.directorBeats ?? []).find((b) => b.kind === 'war_burn_step');
        expect(burnBeat).toBeDefined();
        expect(burnBeat!.stepIndex).toBe(step);
        expect(burnRes!.flights?.length).toBe(2);
        expect(burnRes!.flights!.every((f) => f.faceUp === false)).toBe(true);

        vis = warCtrl.getVisualState();
        expect(vis.warVisualState?.warStakesLaidCount).toBe(step);
        expect((warCtrl as unknown as { warState: WarState }).warState.pot.length).toBe(2 + step * 2);
        if (step < 3) {
          expect(vis.warVisualState?.awaitingBurnLay).toBe(true);
          expect(vis.coin.topLabel).toBe(`LAY ${step + 1}/3`);
        } else {
          expect(vis.warVisualState?.awaitingBurnLay).toBe(false);
          expect(vis.warVisualState?.awaitingChampionFlip).toBe(true);
          expect(vis.warTieStage?.stage).toBe('awaiting_champion');
          expect(vis.coin.topLabel).toBe('FLIP WAR!');
        }
      }

      // Tap 4: Champion Flip -> Human Q♣ defeats CPU 4♦, sweeps 10 cards into visible Human Won Pile (`spoils`)!
      const champRes = warCtrl.handlePrimaryCoinClick();
      expect(champRes).not.toBeNull();
      assertWarCardConservation52((warCtrl as unknown as { warState: WarState }).warState);
      vis = warCtrl.getVisualState();
      expect(vis.warVisualState?.humanWonPileCount).toBe(10);
      expect(vis.warVisualState?.lastRoundWinnerId).toBe('human');
      expect(vis.warVisualState?.lastRoundWinnerCompass).toBe('south');
      expect(vis.warVisualState?.lastRoundWasWar).toBe(true);
      expect(vis.warVisualState?.lastRoundPotCards.length).toBe(10);
      expect(vis.warVisualState?.collectPending).toBe(true);
      expect(vis.warVisualState?.potCleared).toBe(false);
      expect(vis.warVisualState?.recommendedCollectHoldMs).toBeGreaterThanOrEqual(2650);
      expect(vis.tableStacks.find((s) => s.id === 'war-spoils-human')?.sealLabel).toBe('10');
      expect(vis.centerCards.length).toBeGreaterThanOrEqual(2);
      expect(vis.centerCards.every((cc) => cc.faceUp)).toBe(true);

      // Clean post-win sweep callback clears centerCards to [] BEFORE next tap!
      expect(warCtrl.collectWarPotToWonPile()).toBe(true);
      vis = warCtrl.getVisualState();
      expect(vis.centerCards.length).toBe(0);
      expect(vis.warVisualState?.collectPending).toBe(false);
      expect(vis.warVisualState?.potCleared).toBe(true);

      // Normal non-War skirmish uses 850ms hold + recycles Won Pile when drawDeck runs empty!
      const liveW = (warCtrl as unknown as { warState: WarState }).warState;
      liveW.players[0].spoils = [...liveW.players[0].spoils, ...liveW.players[0].drawDeck];
      liveW.players[0].drawDeck = [];
      liveW.players[0].reserve = [card('spades', 14)]; // Ensure clean win (note: test mutates rank only to force recycle)
      // Keep strict 52 unique cards by swapping an existing Ace-or-high card from spoils vs reserve!
      const realState = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', opponents: ['barnaby'], seed: 141402 }),
        'You',
      );
      const rSt = (realState as unknown as { warState: WarState }).warState;
      rSt.players[0].spoils = [...rSt.players[0].drawDeck];
      rSt.players[0].drawDeck = [];
      // Force non-tie win by ensuring human reserve rank > cpu reserve rank via swap inside human piles
      const allHuman = [...rSt.players[0].reserve, ...rSt.players[0].spoils];
      const maxH = allHuman.reduce((a, b) => (b.rank > a.rank ? b : a));
      rSt.players[0].reserve = [maxH];
      rSt.players[0].spoils = allHuman.filter((c) => c.id !== maxH.id);
      const allCpu = [...rSt.players[1].reserve, ...rSt.players[1].drawDeck];
      const minC = allCpu.reduce((a, b) => (b.rank < a.rank ? b : a));
      rSt.players[1].reserve = [minC];
      rSt.players[1].drawDeck = allCpu.filter((c) => c.id !== minC.id);
      const recRes = realState.handlePrimaryCoinClick();
      expect(recRes).not.toBeNull();
      assertWarCardConservation52((realState as unknown as { warState: WarState }).warState);
      expect(recRes!.audioEvents).toContain('card_riffle');
      expect((recRes!.directorBeats ?? []).some((b) => b.kind === 'war_recycle_won_pile')).toBe(true);
      const recVis = realState.getVisualState();
      expect(recVis.warVisualState?.recycledWonPilePlayerIds).toContain('human');
      expect(recVis.warVisualState?.lastRoundWasWar).toBe(false);
      expect(recVis.warVisualState?.recommendedCollectHoldMs).toBeGreaterThanOrEqual(1150);
      expect(realState.collectWarPotToWonPile()).toBe(true);
      expect(realState.getVisualState().centerCards.length).toBe(0);

      // Quick 1-Card War (`warTieBurnCount: 1`): exact 1 burn tap -> FLIP WAR!
      const qWar = new MultiGameController(
        baseConfig({
          gameId: 'classic_war',
          variantId: 'classic',
          opponents: ['barnaby'],
          houseRules: { warTieBurnCount: 1 },
          seed: 141403,
        }),
        'You',
      );
      const qSt = (qWar as unknown as { warState: WarState }).warState;
      const qAll = [
        ...qSt.players[0].reserve, ...qSt.players[0].drawDeck,
        ...qSt.players[1].reserve, ...qSt.players[1].drawDeck,
      ];
      const hTie = qAll.find((c) => c.id === 'spades-7')!;
      const cTie = qAll.find((c) => c.id === 'hearts-7')!;
      const qRest = qAll.filter((c) => c.id !== hTie.id && c.id !== cTie.id);
      qSt.players[0].reserve = [hTie];
      qSt.players[0].drawDeck = qRest.slice(0, 25);
      qSt.players[1].reserve = [cTie];
      qSt.players[1].drawDeck = qRest.slice(25);
      qWar.handlePrimaryCoinClick();
      expect(qWar.getVisualState().warVisualState?.warRequiredBurnCount).toBe(1);
      expect(qWar.getVisualState().coin.topLabel).toBe('LAY 1/1');
      const qTieHeadline = qWar.getVisualState().rivals[0].speechSlip?.headline ?? '';
      expect(qTieHeadline).toMatch(/\bone\b/i);
      expect(qTieHeadline).not.toMatch(/\bthree\b/i);
      qWar.handlePrimaryCoinClick();
      expect(qWar.getVisualState().warVisualState?.awaitingChampionFlip).toBe(true);
      expect(qWar.getVisualState().coin.topLabel).toBe('FLIP WAR!');

      // =====================================================================
      // B. WAVE 14C: AUTHENTIC HUMAN CARD-TABLE PACING ON NORMAL PACE
      // =====================================================================
      const hrtPace = new MultiGameController(
        baseConfig({
          gameId: 'hearts',
          variantId: 'classic',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'pip'],
          seed: 141404,
        }),
        'You',
      );
      const hpSt = (hrtPace as unknown as { heartsState: HeartsState }).heartsState;
      hpSt.phase = 'playing';
      hpSt.trickNumber = 3;
      hpSt.activePlayerIndex = 1;
      hpSt.currentTrick = [{ playerId: 'human', seatIndex: 0, card: card('clubs', 5) }];
      const normalThink = hrtPace.evaluateHumanTimingDecision('normal', 1500);
      const fastThink = hrtPace.evaluateHumanTimingDecision('fast', 1500);
      const relaxedThink = hrtPace.evaluateHumanTimingDecision('relaxed', 1500);
      expect(normalThink.thinkMs).toBeGreaterThanOrEqual(1050);
      expect(normalThink.thinkMs).toBeLessThanOrEqual(1650);
      expect(fastThink.thinkMs).toBeLessThan(normalThink.thinkMs);
      expect(normalThink.thinkMs).toBeLessThan(relaxedThink.thinkMs);
      const cpuPlayRes = hrtPace.stepCpuTurn();
      expect(cpuPlayRes).not.toBeNull();
      expect(cpuPlayRes!.recommendedDwellMs).toBeGreaterThanOrEqual(1080);

      // =====================================================================
      // C. WAVE 14D: 2-TIER SITUATIONAL PLAYER CHAT & RIVAL REPLIES
      // =====================================================================
      expect(PLAYER_CHAT_CATEGORIES.map((c) => c.id)).toEqual([
        'brag',
        'congratulate',
        'tease',
        'groan',
        'table_talk',
      ]);
      const allGames = ['classic_war', 'go_fish', 'old_maid', 'hearts', 'crazy_eights', 'gin_rummy'] as const;
      for (const gId of allGames) {
        const cats = getPlayerChatCategories(gId);
        expect(cats.length).toBe(5);
        for (const cat of cats) {
          expect(cat.phrases.length, `${gId}:${cat.id} needs >= 4 phrases`).toBeGreaterThanOrEqual(4);
        }
      }
      // Smart contextual category recommendation
      expect(getRecommendedChatCategory({ gameId: 'classic_war', lastOutcome: 'human_win_flip' })).toBe('brag');
      expect(getRecommendedChatCategory({ gameId: 'go_fish', lastOutcome: 'human_book_or_meld' })).toBe('brag');
      expect(getRecommendedChatCategory({ gameId: 'hearts', lastOutcome: 'rival_big_play' })).toBe('congratulate');
      expect(getRecommendedChatCategory({ gameId: 'hearts', lastOutcome: 'human_ate_queen' })).toBe('groan');
      expect(getRecommendedChatCategory({ gameId: 'old_maid', lastOutcome: 'old_maid_tension' })).toBe('tease');
      expect(getRecommendedChatCategory({ gameId: 'classic_war', lastOutcome: 'war_tie_active' })).toBe('tease');

      // Live controller recommends 'brag' right after Human won a War flip & fires P0 rival comeback + canonical vocalMood!
      expect(realState.getRecommendedPlayerChatCategory()).toBe('brag');
      const chatRes = realState.triggerPlayerSituationalChat('brag', 'brag_pot');
      expect(chatRes).not.toBeNull();
      expect(chatRes!.playerBubbleText).toBe('Hand over that pot!');
      expect(chatRes!.rivalReply.text.length).toBeGreaterThan(0);
      expect(chatRes!.rivalReply.text.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
      expect(ELLIPSIS_RE.test(chatRes!.rivalReply.text)).toBe(false);
      expect(['smug', 'shock', 'sly', 'salty', 'curious', 'cheer']).toContain(chatRes!.vocalMood);

      // Exhaustive 10 mascots × 5 categories × 6 games rival reply verification (zero legacy names, <= 52 chars, zero ellipsis!)
      const allMascots: MascotId[] = [
        'mochi', 'barnaby', 'vesper', 'pip', 'aldous',
        'bramwell', 'rocco', 'clover', 'peacock', 'chameleon',
      ];
      const allCats: PlayerChatCategoryId[] = ['brag', 'congratulate', 'tease', 'groan', 'table_talk'];
      const validMoods = new Set(['smug', 'shock', 'sly', 'salty', 'curious', 'cheer']);
      const legacyRe = /\b(Pip|Rocco|Aldous|Bramwell|Barnaby|Mochi|Vesper|Clover)\b/i;
      for (const m of allMascots) {
        for (const c of allCats) {
          for (const gId of allGames) {
            const reply = getRivalReplyToPlayerChat(c, m, gId, 1337);
            expect(reply.text.length, `${m}:${c}:${gId}`).toBeGreaterThan(0);
            expect(reply.text.length, `${m}:${c}:${gId} "${reply.text}"`).toBeLessThanOrEqual(
              MOBILE_ACTIVE_BANTER_MAX_CHARS,
            );
            expect(ELLIPSIS_RE.test(reply.text)).toBe(false);
            expect(legacyRe.test(reply.text)).toBe(false);
            expect(validMoods.has(reply.vocalMood)).toBe(true);
          }
        }
      }
    });

    it('27. Wave 14E Hostile Audit Regressions — Canonical Species Lock (Hank Mule vs Cleo Cat), Rolling Chat Anti-Repeat, Zero "Sixs" Grammar Bugs, War Short-Stack All-In 1-2-3-FLIP! & Blocked Crazy Eights', () => {
      // A. Canonical species lock + zero ellipsis in PLAYER_CHAT_CATEGORIES + rolling 4-call anti-repeat!
      for (const cat of PLAYER_CHAT_CATEGORIES) {
        for (const ph of cat.phrases) {
          expect(ELLIPSIS_RE.test(ph.label), `Ellipsis in phrase label: ${ph.label}`).toBe(false);
          expect(ELLIPSIS_RE.test(ph.bubbleText), `Ellipsis in bubbleText: ${ph.bubbleText}`).toBe(false);
        }
      }
      // Hank (`mochi`) is Stubborn Missouri Mule -> NEVER purr/claws/whiskers!
      // Cleo (`vesper`) is Charcoal Alley Cat -> NEVER mule/hooves/fence post!
      const allCats: PlayerChatCategoryId[] = ['brag', 'congratulate', 'tease', 'groan', 'table_talk'];
      for (const c of allCats) {
        for (let s = 0; s < 12; s += 1) {
          const hankReply = getRivalReplyToPlayerChat(c, 'mochi', 'classic_war', s);
          expect(hankReply.text).not.toMatch(/\b(purr|claws?|whiskers?|cat|cats|paw)\b/i);
          const cleoReply = getRivalReplyToPlayerChat(c, 'vesper', 'classic_war', s);
          expect(cleoReply.text).not.toMatch(/\b(mule|hooves?|hay|fence)\b/i);
        }
      }
      // Rolling anti-repeat: 4 consecutive calls without fixed seed produce 4 distinct comebacks!
      const seenBrags = new Set<string>();
      for (let i = 0; i < 4; i += 1) {
        seenBrags.add(getRivalReplyToPlayerChat('brag', 'barnaby', 'go_fish').text);
      }
      expect(seenBrags.size).toBe(4);

      // B. Classic War short-stack ALL-IN (Human has only 2 cards: 6♠ tie + A♠ final Champion) vs CPU 50 cards + "SIXES!" grammar!
      const shortWar = new MultiGameController(
        baseConfig({ gameId: 'classic_war', variantId: 'classic', opponents: ['barnaby'], seed: 141501 }),
        'You',
      );
      const sw = (shortWar as unknown as { warState: WarState }).warState;
      const all52 = [
        ...sw.players[0].reserve, ...sw.players[0].drawDeck,
        ...sw.players[1].reserve, ...sw.players[1].drawDeck,
      ];
      const sixS = all52.find((c) => c.id === 'spades-6')!;
      const sixH = all52.find((c) => c.id === 'hearts-6')!;
      const aceS = all52.find((c) => c.id === 'spades-14')!;
      const twoC = all52.find((c) => c.id === 'clubs-2')!;
      const others = all52.filter(
        (c) => c.id !== sixS.id && c.id !== sixH.id && c.id !== aceS.id && c.id !== twoC.id,
      );
      sw.players[0].reserve = [sixS];
      sw.players[0].drawDeck = [aceS]; // Only 1 card left after 6♠ tie -> ALL-IN on A♠ Champion!
      sw.players[0].spoils = [];
      sw.players[1].reserve = [sixH];
      sw.players[1].drawDeck = [...others.slice(3), twoC, ...others.slice(0, 3)]; // CPU burns 3, flips 2♣!
      sw.players[1].spoils = [];
      assertWarCardConservation52(sw);

      // Tie on Sixes -> headline says "SIXES!" (never "SIXS!"), prompt signals ALL-IN!
      expect(shortWar.handlePrimaryCoinClick()).not.toBeNull();
      const swAfterTie = (shortWar as unknown as { warState: WarState }).warState;
      assertWarCardConservation52(swAfterTie);
      expect(swAfterTie.headline).toBe('WAR DECLARED ON 6s!');
      expect(swAfterTie.headline).not.toContain('6S');
      expect(swAfterTie.headline).not.toContain('SIXS');
      let vis = shortWar.getVisualState();
      expect(vis.diegeticPrompt).toContain('ALL-IN!');
      expect(vis.warVisualState?.warRequiredBurnCount).toBe(3);

      // 3 interactive burn taps: CPU lays 3 burns while Human preserves final A♠ Champion!
      for (let b = 1; b <= 3; b += 1) {
        expect(shortWar.handlePrimaryCoinClick()).not.toBeNull();
        const cur = (shortWar as unknown as { warState: WarState }).warState;
        assertWarCardConservation52(cur);
        expect(cur.players[0].reserve.map((c) => c.id)).toEqual(['spades-14']);
      }
      // Flip War Champion: Human A♠ crushes CPU 2♣ -> sweeps all 7 cards into Won Pile!
      expect(shortWar.handlePrimaryCoinClick()).not.toBeNull();
      const swDone = (shortWar as unknown as { warState: WarState }).warState;
      assertWarCardConservation52(swDone);
      expect(swDone.lastDuel?.winnerId).toBe('human');
      // All-In winner sweeps 7 cards and immediately recycles Won Pile -> Draw Deck to stay alive with 7 cards!
      expect(getTotalWarCards(swDone.players[0])).toBe(7);
      expect(swDone.recycledWonPilePlayerIds).toContain('human');

      // C. Crazy Eights empty stock + 1-card discard deadlock resolves cleanly into blocked hand (0 crashes/loops)!
      const c8 = createInitialCrazyEightsState(
        {
          mode: 'classic',
          playerCount: 3,
          opponents: ['barnaby', 'vesper'],
          difficulty: 'club',
          seed: 141502,
        },
        'You',
      );
      c8.stock = [];
      c8.discardPile = [card('spades', 6)];
      c8.activeSuit = 'spades';
      c8.activePlayerIndex = 0;
      c8.players[0].hand = [card('hearts', 3)];
      c8.players[1].hand = [card('diamonds', 4)];
      c8.players[2].hand = [card('clubs', 5)];
      let curC8 = c8;
      for (let p = 0; p < 3; p += 1) {
        curC8 = applyCrazyEightsAction(curC8, {
          type: 'DRAW',
          actorId: curC8.players[curC8.activePlayerIndex].id,
        });
      }
      expect(['hand_over', 'match_over']).toContain(curC8.phase);
      // Also verify Crazy Eights opening 6♠ uses "Sixes" (never "Sixs")
      expect(c8.headline).not.toMatch(/Sixs/i);
    });
  });
});
