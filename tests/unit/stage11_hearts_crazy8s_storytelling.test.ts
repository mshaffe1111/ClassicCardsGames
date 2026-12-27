import { describe, expect, it, vi } from 'vitest';
import { BEGINNER_RULEBOOK_CHAPTERS } from '../../src/core/catalog';
import { mulberry32 } from '../../src/core/rng';
import type { Card, Rank, Suit } from '../../src/core/types';
import {
  buildGoFishBroadcastMonitorTelemetry,
  buildRecommendedCameraBeat,
  computePublicBroadcastChyron,
} from '../../src/games/BroadcastTelemetryEngine';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  chooseCrazyEightsCpuAction,
  computeCrazyEightsHint,
  createInitialCrazyEightsState,
  toCrazyEightsCpuPublicView,
  type CrazyEightsState,
} from '../../src/games/crazy-eights/rules';
import {
  chooseHeartsCpuCard,
  computeHeartsHint,
  createInitialHeartsState,
  toHeartsCpuPublicView,
  type HeartsState,
} from '../../src/games/hearts/rules';
import { type PokerState } from '../../src/games/poker-holdem/rules';
import {
  loadSaveState,
  recordUniversalMatchCompletion,
  writeSaveState,
} from '../../src/storage/saveStore';

function mkCard(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
}

describe('Stage 11 — Rock-Steady 0% Side-View Hearts (4P), Crazy Eights (2–4P) & Shared Critic Part 2 Closures', () => {
  it('1. Hearts (4P): Rock-Steady 0% side-view camera, Pass-3 recipient + arrival reveal, >= 1,350ms/1,750ms trick hold, [CRITIC-A2] clean sweep clear, public heartsHud & HEARTS channel', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'jack_diamonds',
        playerCount: 4,
        opponents: ['pip', 'peacock', 'chameleon'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: 110101,
      },
      'You',
    );
    ctrl.setBroadcastPacePreset('broadcast');

    // A. Turn-0 Pass-3: rockSteadyStage, HEARTS channel (zero HTV), dynamic J♦ -10 · TO 50 stakes, recipient named!
    const visPass = ctrl.getVisualState();
    expect(visPass.phase).toBe('passing_cards');
    expect(visPass.heartsHud).toBeTruthy();
    expect(visPass.heartsHud?.rockSteadyStage).toBe(true);
    expect(visPass.heartsHud?.phase).toBe('passing');
    expect(visPass.heartsHud?.targetLimit).toBe(50);
    expect(visPass.heartsHud?.jackOfDiamondsEnabled).toBe(true);
    expect(visPass.heartsHud?.passDirection).toBe('left');
    expect(visPass.heartsHud?.passRecipientName).toBe('Glimmer');
    expect(visPass.passEnvelope?.recipientName).toBe('Glimmer');
    expect(visPass.heartsHud?.topStatusLabel).toBe('PASS 3 LEFT → GLIMMER');
    expect(visPass.heartsHud?.stakesLabel).toBe('HEARTS · J♦ -10 · TO 50');
    expect(visPass.diegeticPrompt).toMatch(/Glimmer/i);
    expect(visPass.tvBroadcastDirector?.channel.code).toBe('HEARTS');
    expect(visPass.tvBroadcastDirector?.matchupBumper?.stakesBadge).toBe('HEARTS · J♦ -10 · TO 50');
    expect(visPass.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('wide_rare');
    expect(visPass.northStarTelemetry?.recommendedCameraBeat?.allowCameraCut).toBe(false);
    expect(visPass.northStarTelemetry?.recommendedCameraBeat?.rockSteadyStage).toBe(true);
    expect(visPass.heartsHud?.seatSnapshots.length).toBe(4);
    // Zero phantom [● LIVE] on rivals during Pass-3!
    expect(visPass.rivals.every((r) => !r.isActiveTurn)).toBe(true);
    // Zero hidden-card Q♠ leak before Q♠ is played!
    expect(visPass.heartsHud?.queenOfSpadesPlayed).toBe(false);
    expect(visPass.heartsHud?.seatSnapshots.every((s) => !s.hasQueenOfSpades)).toBe(true);

    // B. Confirm Pass-3 -> verify persistent Pass-3 Arrival Reveal (`receivedPassCardIds` + `receivedFromName`)
    const pick3 = visPass.humanHand.slice(0, 3);
    for (const c of pick3) {
      ctrl.handleHandCardClick(c.clickKey);
    }
    const passRes = ctrl.handlePassEnvelopeClick();
    expect(passRes).toBeTruthy();
    expect(passRes?.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(1500);
    expect(passRes?.actionStatement?.headline ?? '').toMatch(/^FROM .+: /);
    const afterPass = ctrl.getVisualState();
    expect(afterPass.heartsHud?.receivedPassCardIds.length).toBe(3);
    expect(afterPass.heartsHud?.receivedPassLabels?.length).toBe(3);
    expect(afterPass.heartsHud?.receivedPassBanner ?? '').toMatch(/^RECEIVED FROM /);
    expect(afterPass.heartsHud?.receivedFromName).toBeTruthy();
    expect(afterPass.heartsHud?.roundScoreLedger?.length).toBe(4);
    expect(afterPass.humanHand.filter((c) => c.isNewlyReceived).length).toBe(3);

    // C. Play Trick 1 cleanly to completion -> verify >= 1,350ms dwell, 4-card hold, reasonLine, and [CRITIC-A2] clean sweep clear!
    let completedHoldRes: ReturnType<MultiGameController['stepCpuTurn']> | null = null;
    for (let step = 0; step < 12; step += 1) {
      const cur = ctrl.getVisualState();
      expect(cur.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('diagonal_split');
      expect(cur.northStarTelemetry?.recommendedCameraBeat?.allowCameraCut).toBe(false);
      if (cur.isHumanTurn) {
        const playable = cur.humanHand.find((h) => h.isPlayable)!;
        const r = ctrl.handleHandCardClick(playable.clickKey);
        // Playing Hero's first card clears Pass-3 arrival highlight cleanly
        expect(ctrl.getVisualState().heartsHud?.receivedPassCardIds).toEqual([]);
        if (r?.completedTrickHold) {
          completedHoldRes = r;
          break;
        }
      } else {
        const r = ctrl.stepCpuTurn();
        if (r.completedTrickHold) {
          completedHoldRes = r;
          break;
        }
      }
    }
    expect(completedHoldRes?.completedTrickHold).toBeTruthy();
    expect(completedHoldRes?.completedTrickHold?.cardIds.length).toBe(4);
    expect(completedHoldRes?.completedTrickHold?.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(1350);

    const holdVis = ctrl.getVisualState();
    expect(holdVis.centerCards.length).toBe(4);
    expect(holdVis.heartsHud?.phase).toBe('trick_hold');
    expect(holdVis.heartsHud?.completedTrickSummary?.reasonLine).toMatch(/Trick 1/i);
    expect(holdVis.heartsHud?.completedTrickSummary?.dwellMs ?? 0).toBeGreaterThanOrEqual(1350);

    // [CRITIC-A2] Sweeping & clearing completed trick hold leaves ZERO ghost center cards and ZERO stale WINS TRICK banner!
    ctrl.clearCompletedTrickHold();
    const postSweepVis = ctrl.getVisualState();
    expect(postSweepVis.centerCards.length).toBe(0);
    expect(postSweepVis.heartsHud?.completedTrickSummary).toBeNull();
    expect(postSweepVis.actionStatement?.headline ?? '').not.toMatch(/\bWINS?\s+TRICK\b/i);

    // D. Q♠ trick completion dwell >= 1,750ms + public queenOfSpadesPlayed flips true ONLY once played!
    const hSt = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
    hSt.phase = 'playing';
    hSt.trickNumber = 5;
    hSt.activePlayerIndex = 0;
    hSt.currentTrick = [
      { playerId: 'cpu-1', seatIndex: 1, card: mkCard('clubs', 6) },
      { playerId: 'cpu-2', seatIndex: 2, card: mkCard('clubs', 10) },
      { playerId: 'cpu-3', seatIndex: 3, card: mkCard('clubs', 4) },
    ];
    hSt.players[0].hand = [mkCard('spades', 12), mkCard('diamonds', 3)];
    hSt.players[1].hand = [mkCard('diamonds', 4)];
    hSt.players[2].hand = [mkCard('diamonds', 5)];
    hSt.players[3].hand = [mkCard('diamonds', 6)];
    const qRes = ctrl.handleHandCardClick('spades-12');
    expect(qRes?.completedTrickHold?.hasQueenOfSpades).toBe(true);
    expect(qRes?.completedTrickHold?.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(1750);
    const qVis = ctrl.getVisualState();
    expect(qVis.heartsHud?.queenOfSpadesPlayed).toBe(true);
    expect(qVis.heartsHud?.topStatusLabel).toContain('Q♠ TAKEN');
    expect(qVis.heartsHud?.completedTrickSummary?.reasonLine).toMatch(/Q♠ \+13/);

    // E. [ALPHA-GP-01] Hearts Pass-3 Coach copy dynamically matches the ACTUAL recommended suits
    // (never claims "high Spades" when recommending e.g. J♥, A♦, J♦!).
    const alphaGpState = createInitialHeartsState({
      mode: 'classic',
      targetScore: 100,
      difficulty: 'club',
      opponents: ['pip', 'peacock', 'chameleon'],
      seed: 110199,
    }, 'You');
    alphaGpState.phase = 'passing';
    alphaGpState.players[0].hand = [
      mkCard('hearts', 11),
      mkCard('diamonds', 14),
      mkCard('diamonds', 11),
      mkCard('clubs', 2),
      mkCard('clubs', 3),
      mkCard('clubs', 4),
      mkCard('clubs', 5),
      mkCard('clubs', 6),
      mkCard('clubs', 7),
      mkCard('diamonds', 2),
      mkCard('diamonds', 3),
      mkCard('diamonds', 4),
      mkCard('diamonds', 5),
    ];
    const alphaHint = computeHeartsHint(alphaGpState);
    expect(alphaHint.cardIds).toHaveLength(3);
    expect(alphaHint.reason).not.toMatch(/\bhigh Spades\b/i);
    expect(alphaHint.reason).toMatch(/high Hearts|high off-suit|high cards/i);

    for (let s = 1; s <= 25; s += 1) {
      const stSeed = createInitialHeartsState({
        mode: s % 2 === 0 ? 'jack_diamonds' : 'classic',
        targetScore: 100,
        difficulty: 'club',
        opponents: ['pip', 'peacock', 'chameleon'],
        seed: 110500 + s,
      }, 'You');
      if (stSeed.phase !== 'passing') continue;
      const hint = computeHeartsHint(stSeed);
      const cards = hint.cardIds
        .map((id) => stSeed.players[0].hand.find((c) => c.id === id))
        .filter((c): c is Card => Boolean(c));
      const anySpade = cards.some((c) => c.suit === 'spades');
      const anyHeart = cards.some((c) => c.suit === 'hearts');
      if (!anySpade) {
        expect(hint.reason).not.toMatch(/\bhigh Spades\b/i);
      }
      if (!anyHeart && !cards.some((c) => c.id === 'spades-12')) {
        expect(hint.reason).not.toMatch(/\bhigh Hearts\b/i);
      }
    }
  });

  it('2. Crazy Eights (2P Classic + 4P Action Club): Rock-Steady Stage, zero COUNTDOWN CLUB Classic lie, CRAZY EIGHTS channel, Hero/CPU 1-card draw statements, [BUG-S7-02] PASSES, recycle seq & LAST CARD! alert', () => {
    // A. 2P Classic: honest CLASSIC · WILD 8s stakes (ZERO COUNTDOWN CLUB / C8TV!)
    const classicCtrl = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['rocco'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 110201,
      },
      'You',
    );
    classicCtrl.setBroadcastPacePreset('broadcast');
    const cVis = classicCtrl.getVisualState();
    expect(cVis.crazyEightsHud).toBeTruthy();
    expect(cVis.crazyEightsHud?.rockSteadyStage).toBe(true);
    expect(cVis.crazyEightsHud?.variantId).toBe('classic');
    expect(cVis.crazyEightsHud?.isActionClub).toBe(false);
    expect(cVis.crazyEightsHud?.drawRuleLabel).toBe('Draw until playable');
    expect(cVis.crazyEightsHud?.stakesLabel).toBe('CLASSIC · WILD 8s · TO 100');
    expect(cVis.crazyEightsHud?.stockCount).toBe(cVis.pond.count);
    expect(cVis.tvBroadcastDirector?.channel.code).toBe('CRAZY EIGHTS');
    expect(cVis.tvBroadcastDirector?.matchupBumper?.stakesBadge).not.toMatch(/COUNTDOWN CLUB/i);
    expect(cVis.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('wide_rare');
    expect(cVis.northStarTelemetry?.recommendedCameraBeat?.allowCameraCut).toBe(false);

    // B. [CRITIC-B3] Hero unplayable hand surfaces crisp Draw Card CTA & tapping Stock emits visible YOU DRAW 1 feedback!
    const cSt = (classicCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    cSt.phase = 'playing';
    cSt.activePlayerIndex = 0;
    cSt.activeSuit = 'spades';
    cSt.discardPile = [mkCard('spades', 13)];
    cSt.players[0].hand = [mkCard('hearts', 4), mkCard('clubs', 7)];
    cSt.stock = [mkCard('diamonds', 3), mkCard('clubs', 5)];
    const drawReadyVis = classicCtrl.getVisualState();
    expect(drawReadyVis.crazyEightsHud?.mustDrawFromStock).toBe(true);
    expect(drawReadyVis.crazyEightsHud?.canPlayAnyCard).toBe(false);
    expect(drawReadyVis.crazyEightsHud?.drawActionLabel).toBe('Draw Card ▸');
    expect(drawReadyVis.crazyEightsHud?.stockCount).toBe(2);

    const heroDrawRes = classicCtrl.handlePondClick();
    expect(heroDrawRes?.actionStatement?.headline).toBe('YOU DRAW 1');
    const postHeroDrawVis = classicCtrl.getVisualState();
    expect(postHeroDrawVis.crazyEightsHud?.lastMoveKind).toBe('draw');
    expect(postHeroDrawVis.crazyEightsHud?.lastMoveSeatId).toBe('human');
    expect(postHeroDrawVis.crazyEightsHud?.stockCount).toBe(1);

    // C. Stock depletion recycle increments lastRecycleSeq cleanly (re-read live immutable crazyState!)
    const cStAfterDraw = (classicCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    cStAfterDraw.activePlayerIndex = 0;
    cStAfterDraw.hasDrawnThisTurn = false;
    cStAfterDraw.stock = [];
    cStAfterDraw.discardPile = [
      mkCard('clubs', 2),
      mkCard('diamonds', 9),
      mkCard('hearts', 6),
      mkCard('spades', 13),
    ];
    const prevRecycleSeq = classicCtrl.getVisualState().crazyEightsHud?.lastRecycleSeq ?? 0;
    classicCtrl.handlePondClick();
    const postRecycleVis = classicCtrl.getVisualState();
    expect(postRecycleVis.crazyEightsHud?.lastRecycleSeq ?? 0).toBeGreaterThan(prevRecycleSeq);
    expect(postRecycleVis.crazyEightsHud?.lastRecycledCount ?? 0).toBeGreaterThanOrEqual(3);

    // [S11-C8-10] Crazy Eights Round-End perCardPointTicks MUST NOT double-embed "+pts" inside label!
    const cStEnd = (classicCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    cStEnd.phase = 'hand_over';
    cStEnd.players[0].hand = [];
    cStEnd.players[1].hand = [mkCard('spades', 4), mkCard('hearts', 10), mkCard('clubs', 8)];
    const endVis = classicCtrl.getVisualState();
    // Zero phantom [● LIVE] on rivals at Crazy Eights hand_over!
    expect(endVis.rivals.every((r) => !r.isActiveTurn)).toBe(true);
    const endTicks = endVis.handOutcome?.perCardPointTicks ?? [];
    expect(endTicks.length).toBe(3);
    for (const tick of endTicks) {
      expect(tick.label, `Tick ${tick.label} must not embed +pts`).not.toMatch(/[+-]\d+/);
    }

    // D. 4P Action Club: honest stakes, CPU 1-card draw emits ROCCO DRAWS 1 at brisk 4P tempo (960-1780ms), LAST CARD! alert & [BUG-S7-02] PASSES!
    const clubCtrl = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'countdown_club',
        playerCount: 4,
        opponents: ['rocco', 'clover', 'pip'],
        difficulty: 'club',
        seed: 110202,
      },
      'You',
    );
    clubCtrl.setBroadcastPacePreset('broadcast');
    const clubVis0 = clubCtrl.getVisualState();
    expect(clubVis0.crazyEightsHud?.variantId).toBe('countdown_club');
    expect(clubVis0.crazyEightsHud?.isActionClub).toBe(true);
    expect(clubVis0.crazyEightsHud?.drawRuleLabel).toBe('Draw 1 card');
    expect(clubVis0.crazyEightsHud?.stakesLabel).toBe('ACTION CLUB · +2 / SKIP / REV');
    expect(clubVis0.crazyEightsHud?.directionLabel).toBe('CLOCKWISE');
    expect(clubVis0.crazyEightsHud?.topStatusLabel).not.toMatch(/\bCW\b/);

    // Force CPU 1-card draw -> emits explicit DRAWS 1 statement & brisk 4P dwell (960..1780ms)
    const clubSt = (clubCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    clubSt.phase = 'playing';
    clubSt.activePlayerIndex = 1;
    clubSt.activeSuit = 'spades';
    clubSt.discardPile = [mkCard('spades', 14)];
    clubSt.stock = [mkCard('clubs', 3), mkCard('diamonds', 4)];
    clubSt.players[1].hand = [mkCard('hearts', 5), mkCard('diamonds', 7)];
    const cpuDrawStep = clubCtrl.stepCpuTurn();
    expect(cpuDrawStep.actionStatement?.headline).toBe('ROCCO DRAWS 1');
    expect(cpuDrawStep.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(960);
    expect(cpuDrawStep.recommendedDwellMs ?? 0).toBeLessThanOrEqual(1780);
    expect(
      clubCtrl.getVisualState().crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-1')?.lastActionTag,
    ).toBe('DRAWS 1');

    // Force CPU play down to 1 card -> LAST CARD! danger tag + crazy_eights_one_card_alert beat!
    // (Re-read live immutable crazyState after the preceding CPU draw!)
    const clubSt2 = (clubCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    clubSt2.activePlayerIndex = 2;
    clubSt2.activeSuit = 'spades';
    clubSt2.discardPile = [mkCard('spades', 14)];
    clubSt2.players[2].hand = [mkCard('spades', 9), mkCard('hearts', 4)];
    const oneCardStep = clubCtrl.stepCpuTurn();
    expect(oneCardStep.directorBeats.some((b) => b.kind === 'crazy_eights_one_card_alert')).toBe(true);
    const oneCardVis = clubCtrl.getVisualState();
    expect(oneCardVis.crazyEightsHud?.oneCardWarningSeatIds).toContain('cpu-2');
    const cpu2Snap = oneCardVis.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-2');
    expect(cpu2Snap?.isOneCardDanger).toBe(true);
    expect(cpu2Snap?.lastActionTag).toBe('LAST CARD!');

    // [BUG-S7-02] Empty stock CPU auto-pass still emits explicit PASSES statement!
    const emptyCtrl = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        seed: 110203,
      },
      'You',
    );
    const eSt = (emptyCtrl as unknown as { crazyState: ReturnType<typeof createInitialCrazyEightsState> }).crazyState;
    eSt.phase = 'playing';
    eSt.activePlayerIndex = 1;
    eSt.activeSuit = 'spades';
    eSt.discardPile = [mkCard('spades', 14)];
    eSt.stock = [];
    eSt.players[1].hand = [mkCard('hearts', 3), mkCard('clubs', 5)];
    const passStep = emptyCtrl.stepCpuTurn();
    expect(passStep.actionStatement?.headline).toBe('CLEO PASSES');
    expect(
      emptyCtrl.getVisualState().crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-1')?.lastActionTag,
    ).toBe('PASSES');

    // E. Critic Strike #5 (`step_303_shot_2`): Action Club +2 & Skip ALWAYS name the exact victim/actor (never bare "DRAW +2!")!
    const strike5Ctrl = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'countdown_club',
        playerCount: 4,
        opponents: ['rocco', 'clover', 'pip'],
        difficulty: 'club',
        seed: 110209,
      },
      'You',
    );
    const s5St = (strike5Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    s5St.phase = 'playing';
    s5St.activePlayerIndex = 0;
    s5St.direction = 1;
    s5St.activeSuit = 'clubs';
    s5St.discardPile = [mkCard('clubs', 7)];
    s5St.players[0].hand = [mkCard('clubs', 2), mkCard('clubs', 12), mkCard('hearts', 9)];
    s5St.players[1].hand = [mkCard('diamonds', 4), mkCard('hearts', 5)]; // Rocco (next seat) cannot stack 2
    const play2Res = strike5Ctrl.handleHandCardClick('clubs-2');
    expect(play2Res?.actionStatement?.headline).toContain('ROCCO DRAW +2!');
    expect(strike5Ctrl.getVisualState().tableEventPop?.label).toBe('ROCCO DRAWS +2!');
    const absorb2Res = strike5Ctrl.stepCpuTurn();
    expect(absorb2Res.actionStatement?.headline).toBe('ROCCO DRAWS +2!');
    expect(strike5Ctrl.getVisualState().tableEventPop?.label).toBe('ROCCO DRAWS +2!');

    // Queen Skip names the exact SKIPPED seat (`SKIPS ROCCO!`)
    const s5StSkip = (strike5Ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    s5StSkip.activePlayerIndex = 0;
    s5StSkip.direction = 1;
    s5StSkip.pendingDrawCount = 0;
    s5StSkip.activeSuit = 'clubs';
    s5StSkip.discardPile = [mkCard('clubs', 7)];
    const skipRes = strike5Ctrl.handleHandCardClick('clubs-12');
    expect(skipRes?.actionStatement?.headline).toContain('SKIPS ROCCO!');

    // Routine Crazy Eights camera beat locks rockSteadyStage + allowCameraCut: false
    const c8Cam = buildRecommendedCameraBeat({
      gameId: 'crazy_eights',
      tablePace: 'broadcast',
      beatSeq: 12,
      isHumanTurn: false,
      isHandOver: false,
      isHandOpeningEstablish: true,
      activeActorSeatId: 'cpu-1',
    });
    expect(c8Cam.kind).not.toBe('wide_rare');
    expect(c8Cam.allowCameraCut).toBe(false);
    expect(c8Cam.rockSteadyStage).toBe(true);
  });

  it('3. Beginner Rulebook Truthfulness (Hearts, Crazy Eights & Gin Section 03 "three simple steps") + Plain-English Hearts Coach ([S11-HRT-05])', () => {
    // A. Gin Rulebook Section 03 shared Critic closure
    const ginSec03 = BEGINNER_RULEBOOK_CHAPTERS.gin_rummy.sections.find((s) => s.num === '03');
    expect(ginSec03?.body).toBe('Every turn has three simple steps:');
    expect(ginSec03?.body).not.toMatch(/two simple steps/i);

    // B. Hearts & Crazy Eights canonical chapters: single-tap play, zero flick-up lies, accurate Action Club cards
    const heartsBlob = JSON.stringify(BEGINNER_RULEBOOK_CHAPTERS.hearts);
    expect(BEGINNER_RULEBOOK_CHAPTERS.hearts.sections.length).toBe(6);
    expect(heartsBlob).toMatch(/tap any bright legal card once/i);
    expect(heartsBlob).not.toMatch(/flick up|stage it/i);
    expect(heartsBlob).toMatch(/\+1 penalty point/i);
    expect(heartsBlob).toMatch(/\+13 penalty points/i);

    const c8Blob = JSON.stringify(BEGINNER_RULEBOOK_CHAPTERS.crazy_eights);
    expect(BEGINNER_RULEBOOK_CHAPTERS.crazy_eights.sections.length).toBe(6);
    expect(c8Blob).toMatch(/tap any legal card once/i);
    expect(c8Blob).not.toMatch(/flick up|lift it and tap again/i);
    expect(c8Blob).toMatch(/Twos.*Draw \+2/i);
    expect(c8Blob).toMatch(/Queens.*Skip/i);
    expect(c8Blob).toMatch(/Jacks.*Reverse/i);

    // C. Plain-English Hearts Coach: zero insider jargon ("ducking" / "slough" / "ship high danger"), preserves Forced Q♠ Play lock!
    const hCtrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['pip', 'peacock', 'chameleon'],
        difficulty: 'club',
        seed: 110301,
      },
      'You',
    );
    const passHint = hCtrl.requestStructuredHint();
    expect(passHint?.reason ?? '').not.toMatch(/\b(ducking|slough|ship high danger)\b/i);
    expect(passHint?.reason ?? '').toMatch(/Hearts|Q♠|penalty|lowest/i);

    const hSt = (hCtrl as unknown as { heartsState: HeartsState }).heartsState;
    hSt.phase = 'playing';
    hSt.trickNumber = 5;
    hSt.activePlayerIndex = 0;
    hSt.currentTrick = [
      { playerId: 'cpu-1', seatIndex: 1, card: mkCard('spades', 4) },
      { playerId: 'cpu-2', seatIndex: 2, card: mkCard('spades', 7) },
      { playerId: 'cpu-3', seatIndex: 3, card: mkCard('spades', 9) },
    ];
    hSt.players[0].hand = [mkCard('spades', 12), mkCard('clubs', 3)];
    const forcedQ = hCtrl.requestStructuredHint();
    expect(forcedQ?.title).toBe('Hearts Coach • Forced Q♠ Play');

    // Off-suit dump hint must ALSO avoid "slough"
    hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: mkCard('clubs', 8) }];
    hSt.players[0].hand = [mkCard('hearts', 14), mkCard('diamonds', 4)];
    const dumpHint = hCtrl.requestStructuredHint();
    expect(dumpHint?.title).not.toMatch(/slough/i);
    expect(dumpHint?.reason).not.toMatch(/\bslough\b/i);
  });

  it('4. Shared Critic Part 2 Closures: 6-Max Hold’em preflop-fold never shows CLUB $0 alongside live $500 stack + Go Fish duplicate lastPublicAskSummary dedupe', () => {
    const prevStorage = globalThis.localStorage;
    vi.stubGlobal('localStorage', makeMemoryStorage());
    try {
      // A. Seed drained Club Bankroll ($0) -> open 6-Max Hold'em ($500 live stack) -> fold Hero preflop -> run to Showdown
      const seedSave = loadSaveState();
      seedSave.career.clubBankroll = 0;
      seedSave.stats.pokerBankroll = 0;
      writeSaveState(seedSave);

      const pkCtrl = new MultiGameController(
        {
          gameId: 'poker_holdem',
          variantId: 'nl_holdem',
          playerCount: 6,
          opponents: ['bramwell', 'vesper', 'barnaby', 'mochi', 'chameleon'],
          difficulty: 'club',
          seed: 110401,
        },
        'You',
      );
      let folded = false;
      for (let i = 0; i < 80 && !pkCtrl.isRoundOrMatchOver(); i += 1) {
        const v = pkCtrl.getVisualState();
        if (v.isHumanTurn && !folded) {
          pkCtrl.pokerFold(true);
          folded = true;
        } else {
          pkCtrl.stepCpuTurn();
        }
      }
      expect(pkCtrl.isRoundOrMatchOver()).toBe(true);
      const pkSt = (pkCtrl as unknown as { pokerState: PokerState }).pokerState;
      const liveHeroStack = pkSt.seats.find((s) => s.isHuman)?.stack ?? 0;
      expect(liveHeroStack).toBeGreaterThan(0);

      const summary = pkCtrl.getPostHandSummary();
      expect(summary.handOutcome?.careerBankrollAfter).toBe(liveHeroStack);
      expect(summary.handOutcome?.careerBankrollAfter).toBeGreaterThan(0);

      // Persist through saveStore: clubBankroll reconciles cleanly to liveHeroStack instead of $0
      const persisted = recordUniversalMatchCompletion('poker_holdem', false, 6, {
        isMatchOver: false,
        casinoNetChips: summary.handOutcome?.payoutChips ?? 0,
        milestones: { pokerBankrollAfter: liveHeroStack },
      });
      expect(persisted.careerSnapshot?.clubBankroll).toBe(liveHeroStack);

      // Healthy $1,200 Club Bankroll MUST NOT be overwritten down to $500 table stack!
      const healthySave = loadSaveState();
      healthySave.career.clubBankroll = 1200;
      writeSaveState(healthySave);
      const healthyOutcome = recordUniversalMatchCompletion('poker_holdem', true, 6, {
        isMatchOver: false,
        casinoNetChips: 50,
        milestones: { pokerBankrollAfter: 550 },
      });
      expect(healthyOutcome.careerSnapshot?.clubBankroll).toBeGreaterThanOrEqual(1250);
    } finally {
      vi.stubGlobal('localStorage', prevStorage);
    }

    // B. Go Fish duplicate lastPublicAskSummary dedupe when activeAskBeat displays the exact same exchange!
    const dupMon = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: false,
      oceanCount: 28,
      humanHand: [mkCard('hearts', 4)],
      activeAskBeat: {
        seq: 9,
        askerId: 'cpu-1',
        askerName: 'Hank',
        targetId: 'human',
        targetName: 'You',
        rank: 2,
        outcome: 'go_fish',
        count: 0,
        cards: [],
        wentFishing: true,
        dwellMs: 1450,
      },
      lastPublicAskSummary: 'Hank → You: 2s — Go Fish!',
      rivals: [
        { seatId: 'cpu-1', name: 'Hank', mascotId: 'mochi', title: 'Mule', handCount: 5, booksCompleted: 0 },
        { seatId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', title: 'Cat', handCount: 5, booksCompleted: 0 },
      ],
      publicHistory: [],
    });
    expect(dupMon.lastPublicAskSummary).toBeUndefined();

    // Once activeAskBeat clears (Hero turn), the exact same summary surfaces cleanly as a 1-line memory cue!
    const idleMon = buildGoFishBroadcastMonitorTelemetry({
      isHeroTurn: true,
      oceanCount: 28,
      humanHand: [mkCard('hearts', 4)],
      activeAskBeat: null,
      lastPublicAskSummary: 'Hank → You: 2s — Go Fish!',
      rivals: [
        { seatId: 'cpu-1', name: 'Hank', mascotId: 'mochi', title: 'Mule', handCount: 5, booksCompleted: 0 },
        { seatId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', title: 'Cat', handCount: 5, booksCompleted: 0 },
      ],
      publicHistory: [],
    });
    expect(idleMon.lastPublicAskSummary).toBe('Hank → You: 2s — Go Fish!');
  });

  it('5. Multi-Hand Stress Invariants (Hearts 4-Way Pass Cycle + Crazy Eights 2P/3P/4P): zero phantom isActiveTurn, zero Q♠ mid-hand leak, exact stockCount parity & zero double-printed point ticks', () => {
    // A. Hearts 4-hand continuity (Left -> Right -> Across -> Hold)
    const hCtrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['pip', 'peacock', 'chameleon'],
        difficulty: 'club',
        targetMode: 'grand',
        seed: 110501,
      },
      'You',
    );
    hCtrl.setBroadcastPacePreset('broadcast');
    const seenPassDirs: string[] = [];
    for (let hand = 1; hand <= 4; hand += 1) {
      const v0 = hCtrl.getVisualState();
      seenPassDirs.push(v0.heartsHud?.passDirection ?? 'none');
      expect(v0.heartsHud?.rockSteadyStage).toBe(true);
      expect(v0.tvBroadcastDirector?.channel.code).toBe('HEARTS');
      if (v0.phase === 'passing_cards') {
        expect(v0.rivals.every((r) => !r.isActiveTurn)).toBe(true);
        for (const c of v0.humanHand.slice(0, 3)) hCtrl.handleHandCardClick(c.clickKey);
        const pRes = hCtrl.handlePassEnvelopeClick();
        expect(pRes?.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(1500);
      }
      let safety = 0;
      while (!hCtrl.isRoundOrMatchOver() && safety < 80) {
        safety += 1;
        const cur = hCtrl.getVisualState();
        expect(cur.northStarTelemetry?.recommendedCameraBeat?.allowCameraCut).toBe(false);
        expect(cur.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('wide_rare');
        if (cur.completedTrickHold) {
          expect(cur.completedTrickHold.cardIds.length).toBe(4);
          expect(cur.completedTrickHold.recommendedDwellMs).toBeGreaterThanOrEqual(
            cur.completedTrickHold.hasQueenOfSpades ? 1750 : 1350,
          );
          expect(cur.rivals.every((r) => !r.isActiveTurn)).toBe(true);
          hCtrl.clearCompletedTrickHold();
          expect(hCtrl.getVisualState().centerCards.length).toBe(0);
          continue;
        }
        if (cur.isHumanTurn) {
          const legal = cur.humanHand.find((h) => h.isPlayable)!;
          hCtrl.handleHandCardClick(legal.clickKey);
        } else {
          hCtrl.stepCpuTurn();
        }
      }
      const endVis = hCtrl.getVisualState();
      if (endVis.completedTrickHold) {
        hCtrl.clearCompletedTrickHold();
      }
      const endClean = hCtrl.getVisualState();
      expect(endClean.rivals.every((r) => !r.isActiveTurn)).toBe(true);
      expect(endClean.heartsHud?.roundScoreLedger?.length).toBe(4);
      for (const tick of endClean.handOutcome?.perCardPointTicks ?? []) {
        expect(tick.label).not.toMatch(/[+-]\d+/);
      }
      if (!hCtrl.isMatchOver() && hand < 4) {
        hCtrl.startNextHand();
      }
    }
    expect(seenPassDirs).toEqual(['left', 'right', 'across', 'hold']);

    // B. Crazy Eights 2P Classic + 3P/4P Action Club live multi-turn invariants
    for (const cfg of [
      { variantId: 'classic', playerCount: 2 as const, opponents: ['rocco'] as const, seed: 110511 },
      { variantId: 'countdown_club', playerCount: 3 as const, opponents: ['rocco', 'clover'] as const, seed: 110512 },
      { variantId: 'countdown_club', playerCount: 4 as const, opponents: ['rocco', 'clover', 'pip'] as const, seed: 110513 },
    ]) {
      const cCtrl = new MultiGameController(
        {
          gameId: 'crazy_eights',
          variantId: cfg.variantId,
          playerCount: cfg.playerCount,
          opponents: [...cfg.opponents],
          difficulty: 'club',
          seed: cfg.seed,
        },
        'You',
      );
      cCtrl.setBroadcastPacePreset('broadcast');
      let guard = 0;
      while (!cCtrl.isRoundOrMatchOver() && guard < 120) {
        guard += 1;
        const v = cCtrl.getVisualState();
        expect(v.crazyEightsHud?.stockCount).toBe(v.pond.count);
        expect(v.crazyEightsHud?.topStatusLabel).not.toMatch(/\bCW\b/);
        expect(v.tvBroadcastDirector?.channel.code).toBe('CRAZY EIGHTS');
        if (cfg.variantId === 'classic') {
          expect(v.crazyEightsHud?.stakesLabel).not.toMatch(/COUNTDOWN CLUB/i);
        }
        if (v.phase === 'choosing_wild_suit') {
          cCtrl.handleWildSuitClick('hearts');
        } else if (v.isHumanTurn) {
          const legal = v.humanHand.find((h) => h.isPlayable);
          if (legal) {
            cCtrl.handleHandCardClick(legal.clickKey);
          } else if (v.canHoldAndPass) {
            cCtrl.handleHoldAndPassAfterDraw();
          } else {
            const dRes = cCtrl.handlePondClick();
            expect(dRes?.actionStatement).toBeTruthy();
          }
        } else {
          const step = cCtrl.stepCpuTurn();
          expect(step.actionStatement).toBeTruthy();
          expect(step.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(960);
        }
      }
      const finalC8 = cCtrl.getVisualState();
      if (cCtrl.isRoundOrMatchOver()) {
        expect(finalC8.rivals.every((r) => !r.isActiveTurn)).toBe(true);
        for (const tick of finalC8.handOutcome?.perCardPointTicks ?? []) {
          expect(tick.label).not.toMatch(/[+-]\d+/);
        }
      }
    }
  });

  it('6. Stage 11 Round 2 Hearts Deep Polish: [S11R2-H-05] P0 zero false Q♠ Moon Alert, >=18 Moon Watch + AI sniping, void-suit Q♠ & J♦ (-10) emerald Coach/callout, and [S11R2-H-02] Trick-1 pass-lift clear', () => {
    // A. [S11R2-H-05] P0: Camille dumping Q♠ (+13) onto Beau while Camille has 0 pts MUST NEVER fire MOON ALERT!
    const ctrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'jack_diamonds',
        playerCount: 4,
        opponents: ['pip', 'peacock', 'chameleon'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112101,
      },
      'You',
    );
    const passVis = ctrl.getVisualState();
    expect(passVis.heartsHud?.jackOfDiamondsEnabled).toBe(true);

    // [S11R2-H-02] & [S11R2-H-01]: Complete Pass-3 -> banner & lifted incoming cards show BEFORE Trick 1 starts,
    // then clear immediately once Trick 1's first card hits the felt!
    for (const hc of passVis.humanHand.slice(0, 3)) {
      ctrl.handleHandCardClick(hc.clickKey);
    }
    ctrl.handlePassEnvelopeClick();
    const afterPassVis = ctrl.getVisualState();
    expect(afterPassVis.heartsHud?.receivedPassBanner).toMatch(/^RECEIVED FROM /);
    expect(afterPassVis.humanHand.some((h) => h.isNewlyReceived)).toBe(true);

    const hSt = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
    // Simulate Trick 1 lead (Glimmer leads 2♣)
    hSt.trickNumber = 1;
    hSt.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: mkCard('clubs', 2) }];
    const afterTrick1LeadVis = ctrl.getVisualState();
    expect(afterTrick1LeadVis.heartsHud?.receivedPassBanner).toBeNull();
    expect(afterTrick1LeadVis.humanHand.every((h) => !h.isNewlyReceived)).toBe(true);

    // Now test Camille dumping Q♠ onto Beau (Beau = +13, Camille = 0):
    hSt.phase = 'playing';
    hSt.trickNumber = 6;
    hSt.heartsBroken = true;
    hSt.activePlayerIndex = 0;
    hSt.players.forEach((p) => {
      p.capturedCards = [];
      p.handPoints = 0;
    });
    hSt.currentTrick = [
      { playerId: 'cpu-1', seatIndex: 1, card: mkCard('diamonds', 5) },
      { playerId: 'cpu-2', seatIndex: 2, card: mkCard('diamonds', 14) }, // Beau currently winning
      { playerId: 'cpu-3', seatIndex: 3, card: mkCard('spades', 12) }, // Camille dumps Q♠!
    ];
    hSt.players[0].hand = [mkCard('diamonds', 2), mkCard('clubs', 3)];
    hSt.players[1].hand = [mkCard('clubs', 4)];
    hSt.players[2].hand = [mkCard('clubs', 5)];
    hSt.players[3].hand = [mkCard('clubs', 6)];

    const qLiveVis = ctrl.getVisualState();
    expect(qLiveVis.heartsHud?.qSpadeOnTable).toBe(true);
    expect(qLiveVis.heartsHud?.moonWatchSeatId).toBeNull();
    expect(qLiveVis.heartsHud?.moonWatchPts).toBe(0);
    expect(qLiveVis.clutchDrama?.reason).not.toBe('hearts_moon');

    // Complete trick (Beau takes +13, Camille has 0 pts) -> STILL zero Moon Watch!
    ctrl.handleHandCardClick('diamonds-2');
    const postQVis = ctrl.getVisualState();
    expect(postQVis.heartsHud?.qSpadeOnTable).toBe(true); // Visible during Trick-Complete Hold!
    expect(postQVis.heartsHud?.moonWatchSeatId).toBeNull();
    expect(postQVis.clutchDrama?.reason).not.toBe('hearts_moon');

    // Public Broadcast Chyron also requires >= 18 raw pts (NOT 13!)
    expect(
      computePublicBroadcastChyron({
        gameId: 'hearts',
        seatHandPoints: [
          { playerId: 'human', name: 'You', points: 0, rawPenaltyPoints: 0 },
          { playerId: 'cpu-2', name: 'Beau', points: 13, rawPenaltyPoints: 13 },
          { playerId: 'cpu-3', name: 'Camille', points: 0, rawPenaltyPoints: 0 },
        ],
        queenOfSpadesPlayed: true,
        heartsBroken: true,
        jackOfDiamondsMode: false,
        tricksRemaining: 7,
      }),
    ).toBeNull();

    // B. Genuine >= 18-pt Moon Watch (Beau holds Q♠ + 5 Hearts = 18 raw pts, all 3 others = 0):
    ctrl.clearCompletedTrickHold();
    const hSt2 = (ctrl as unknown as { heartsState: HeartsState }).heartsState;
    hSt2.players[2].capturedCards = [
      mkCard('spades', 12),
      mkCard('hearts', 2),
      mkCard('hearts', 3),
      mkCard('hearts', 4),
      mkCard('hearts', 5),
      mkCard('hearts', 6),
    ];
    hSt2.currentTrick = [];
    const moonVis = ctrl.getVisualState();
    expect(moonVis.heartsHud?.moonWatchSeatId).toBe('cpu-2');
    expect(moonVis.heartsHud?.moonWatchPts).toBe(18);
    expect(moonVis.clutchDrama?.reason).toBe('hearts_moon');
    expect(moonVis.clutchDrama?.potSweepWinnerSeatId).toBe('cpu-2');

    // Club-tier AI actively snipes 1 cheap Heart to block an 18+ Moon Watch rival!
    const moonDefenseState = createInitialHeartsState(
      {
        mode: 'classic',
        targetMode: 'standard',
        difficulty: 'club',
        opponents: ['pip', 'peacock', 'chameleon'],
        seed: 112109,
      },
      'You',
    );
    moonDefenseState.phase = 'playing';
    moonDefenseState.trickNumber = 9;
    moonDefenseState.heartsBroken = true;
    moonDefenseState.players.forEach((p) => {
      p.capturedCards = [];
    });
    moonDefenseState.players[2].capturedCards = [
      mkCard('spades', 12),
      mkCard('hearts', 2),
      mkCard('hearts', 3),
      mkCard('hearts', 4),
      mkCard('hearts', 5),
      mkCard('hearts', 6),
    ]; // Beau = 18 raw pts!
    moonDefenseState.currentTrick = [
      { playerId: 'cpu-2', seatIndex: 2, card: mkCard('hearts', 10) }, // Beau leading 10♥!
    ];
    moonDefenseState.activePlayerIndex = 3; // Camille to act
    moonDefenseState.players[3].hand = [mkCard('hearts', 7), mkCard('hearts', 14)];
    const cpuSnipe = chooseHeartsCpuCard(toHeartsCpuPublicView(moonDefenseState, 3), mulberry32(9));
    expect(cpuSnipe.id).toBe('hearts-14'); // Actively snipes the Heart to kill Beau's Moon!

    // C. Void-suit Q♠ Coach names BOTH void suit AND rival ("Void in Clubs — drop Q♠ (+13) onto Beau!")
    const voidQState = createInitialHeartsState(
      {
        mode: 'classic',
        targetMode: 'standard',
        difficulty: 'club',
        opponents: ['pip', 'peacock', 'chameleon'],
        seed: 112110,
      },
      'You',
    );
    voidQState.phase = 'playing';
    voidQState.trickNumber = 4;
    voidQState.activePlayerIndex = 0;
    voidQState.currentTrick = [
      { playerId: 'cpu-1', seatIndex: 1, card: mkCard('clubs', 6) },
      { playerId: 'cpu-2', seatIndex: 2, card: mkCard('clubs', 13) }, // Beau winning with K♣
    ];
    voidQState.players[0].hand = [mkCard('spades', 12), mkCard('diamonds', 4)];
    const voidQHint = computeHeartsHint(voidQState);
    expect(voidQHint.cardIds).toEqual(['spades-12']);
    expect(voidQHint.reason).toMatch(/Void in Clubs.*drop Q♠ \(\+13\) onto Beau!/);

    // D. [S11R2-H-08] Jack of Diamonds (-10) Coach & Emerald Trick-Win Callout (`YOU TAKE J♦ (-10)!`)
    const jCtrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'jack_diamonds',
        playerCount: 4,
        opponents: ['pip', 'peacock', 'chameleon'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112111,
      },
      'You',
    );
    const jSt = (jCtrl as unknown as { heartsState: HeartsState }).heartsState;
    jSt.phase = 'playing';
    jSt.trickNumber = 5;
    jSt.activePlayerIndex = 0;
    jSt.currentTrick = [
      { playerId: 'cpu-1', seatIndex: 1, card: mkCard('diamonds', 4) },
      { playerId: 'cpu-2', seatIndex: 2, card: mkCard('diamonds', 7) },
      { playerId: 'cpu-3', seatIndex: 3, card: mkCard('diamonds', 9) },
    ];
    jSt.players[0].hand = [mkCard('diamonds', 11), mkCard('diamonds', 2)]; // Hero can bank J♦ (-10) last!
    jSt.players[1].hand = [mkCard('clubs', 5)];
    jSt.players[2].hand = [mkCard('clubs', 6)];
    jSt.players[3].hand = [mkCard('clubs', 7)];
    const jHint = computeHeartsHint(jSt);
    expect(jHint.cardIds).toEqual(['diamonds-11']);
    expect(jHint.reason).toMatch(/Jack of Diamonds \(J♦\).*-10/);
    const jRes = jCtrl.handleHandCardClick('diamonds-11');
    expect(jRes?.actionStatement?.headline).toBe('YOU TAKE J♦ (-10)!');
    expect(jRes?.actionStatement?.tone).toBe('emerald');

    // E. Critic #1, #2, #3/#8: Zero spurious Q♠ +13! explosion on Pass-3 receive; zero duplicate Q♠ +13 on shedder + winner;
    // named HEARTS BROKEN! clears cleanly on clearCompletedTrickHold()!
    const qPassCtrl = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['pip', 'peacock', 'chameleon'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112112,
      },
      'You',
    );
    const qPassSt = (qPassCtrl as unknown as { heartsState: HeartsState }).heartsState;
    // Force sender (cpu-3 Camille on Pass Left) to hold Q♠ + A♠ + K♠ so Q♠ is guaranteed passed to Human!
    qPassSt.players[3].hand = [
      mkCard('spades', 12),
      mkCard('spades', 14),
      mkCard('spades', 13),
      ...qPassSt.players[3].hand.filter((c) => c.suit !== 'spades').slice(0, 10),
    ];
    for (const hc of qPassCtrl.getVisualState().humanHand.slice(0, 3)) {
      qPassCtrl.handleHandCardClick(hc.clickKey);
    }
    qPassCtrl.handlePassEnvelopeClick();
    const afterQPass = qPassCtrl.getVisualState();
    expect(afterQPass.tableEventPop?.label ?? '').not.toMatch(/Q♠ \+13/);

    // Complete a trick where Beau (cpu-2) sloughed Q♠ and Camille (cpu-3) won the trick:
    // ONLY Camille has `TAKES Q♠ +13` (Beau's shedder tag wiped so zero duplicate Q♠ +13!).
    const dupQSt = (qPassCtrl as unknown as { heartsState: HeartsState }).heartsState;
    dupQSt.phase = 'playing';
    dupQSt.trickNumber = 4;
    dupQSt.heartsBroken = false;
    dupQSt.activePlayerIndex = 2; // Beau to slough Q♠
    dupQSt.currentTrick = [
      { playerId: 'cpu-1', seatIndex: 1, card: mkCard('diamonds', 4) },
    ];
    dupQSt.players[2].hand = [mkCard('spades', 12), mkCard('clubs', 4)];
    dupQSt.players[3].hand = [mkCard('diamonds', 14), mkCard('clubs', 5)];
    dupQSt.players[0].hand = [mkCard('diamonds', 2), mkCard('clubs', 6)];
    dupQSt.players[1].hand = [mkCard('clubs', 7)];
    qPassCtrl.stepCpuTurn(); // Beau sloughs Q♠ (`DROPS Q♠!`, NOT `DROPS Q♠ +13`)
    expect(
      qPassCtrl.getVisualState().heartsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-2')?.lastActionTag,
    ).toBe('DROPS Q♠!');
    qPassCtrl.stepCpuTurn(); // Camille plays A♦
    qPassCtrl.handleHandCardClick('diamonds-2'); // Human finishes trick -> Camille takes Q♠ +13
    const afterDupQ = qPassCtrl.getVisualState();
    const beauTag = afterDupQ.heartsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-2')?.lastActionTag;
    const camilleTag = afterDupQ.heartsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-3')?.lastActionTag;
    expect(camilleTag).toBe('TAKES Q♠ +13');
    expect(beauTag).toBeNull();

    // [CRITIC-ALPHA-P0-02]: When HUMAN already took +7 raw penalty pts (even if J♦ -10 offsets human net
    // score to -3!), a rival holding 18 raw penalty pts MUST NEVER trigger Moon Watch/Threat/Clutch!
    const hCtrlBlocked = new MultiGameController(
      {
        gameId: 'hearts',
        variantId: 'jack_diamonds',
        playerCount: 4,
        opponents: ['pip', 'peacock', 'vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112109,
      },
      'You',
    );
    const hBlockedSt = (hCtrlBlocked as unknown as { heartsState: HeartsState }).heartsState;
    hBlockedSt.phase = 'playing';
    hBlockedSt.trickNumber = 10;
    hBlockedSt.heartsBroken = true;
    hBlockedSt.players[0].capturedCards = [
      mkCard('diamonds', 11), // J♦ (-10) -> net score is -3, BUT raw penalty is STILL +7!
      mkCard('hearts', 2),
      mkCard('hearts', 3),
      mkCard('hearts', 4),
      mkCard('hearts', 5),
      mkCard('hearts', 6),
      mkCard('hearts', 7),
      mkCard('hearts', 8),
    ];
    hBlockedSt.players[1].capturedCards = [];
    hBlockedSt.players[2].capturedCards = [];
    hBlockedSt.players[3].capturedCards = [
      mkCard('spades', 12), // Q♠ (+13) + 5 Hearts = 18 raw penalty pts (26/26 IMPOSSIBLE!)
      mkCard('hearts', 9),
      mkCard('hearts', 10),
      mkCard('hearts', 11),
      mkCard('hearts', 12),
      mkCard('hearts', 13),
    ];
    const visBlocked = hCtrlBlocked.getVisualState();
    expect(visBlocked.heartsHud?.moonWatchSeatId).toBeNull();
    expect(visBlocked.heartsHud?.moonWatchPts).toBe(0);
    expect(visBlocked.heartsHud?.moonThreatSeatId).toBeNull();
    expect(visBlocked.clutchDrama?.reason).not.toBe('hearts_moon');

    // Critic #3/#8: Breaking Hearts names actor + card and clears on clearCompletedTrickHold()!
    qPassCtrl.clearCompletedTrickHold();
    const brkSt = (qPassCtrl as unknown as { heartsState: HeartsState }).heartsState;
    brkSt.phase = 'playing';
    brkSt.trickNumber = 5;
    brkSt.heartsBroken = false;
    brkSt.activePlayerIndex = 0;
    brkSt.currentTrick = [
      { playerId: 'cpu-1', seatIndex: 1, card: mkCard('clubs', 3) },
      { playerId: 'cpu-2', seatIndex: 2, card: mkCard('clubs', 8) },
      { playerId: 'cpu-3', seatIndex: 3, card: mkCard('clubs', 9) },
    ];
    brkSt.players[0].hand = [mkCard('hearts', 13), mkCard('diamonds', 3)];
    const brkRes = qPassCtrl.handleHandCardClick('hearts-13');
    expect(brkRes?.actionStatement?.headline).toBe('YOU BREAK ♥ (K♥)!');
    expect(qPassCtrl.getVisualState().heartsJustBroken).toBe(true);
    qPassCtrl.clearCompletedTrickHold();
    const postSweepBrk = qPassCtrl.getVisualState();
    expect(postSweepBrk.heartsJustBroken).toBe(false);
    expect(postSweepBrk.actionStatement).toBeNull();
    expect(postSweepBrk.tableEventPop).toBeNull();
  });

  it('7. Stage 11 Round 2 Crazy Eights Deep Polish: non-8 heldSuitCounts, lastActionClubBeat, [S11R2-C8-04/08] victim tags, 2P Reverse extra turn, 1-card Wild-8 blocking, [S11R2-C8-07] full penalty ticks & Rulebook 2♥/Q♠/J♦ parity', () => {
    // A. Non-8 heldSuitCounts + Action Club lastActionClubBeat + [S11R2-C8-04/08] Victim Attribution
    const ctrl = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'countdown_club',
        playerCount: 4,
        opponents: ['rocco', 'clover', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112201,
      },
      'You',
    );
    const st = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    st.phase = 'playing';
    st.activePlayerIndex = 0;
    st.direction = 1;
    st.activeSuit = 'clubs';
    st.discardPile = [mkCard('clubs', 6)];
    st.players[0].hand = [
      mkCard('clubs', 2),
      mkCard('hearts', 8), // Wild 8 MUST be excluded from heldSuitCounts!
      mkCard('hearts', 9),
      mkCard('hearts', 13),
      mkCard('spades', 4),
    ];
    st.players[1].hand = [mkCard('diamonds', 2), mkCard('clubs', 9)];
    st.players[2].hand = [mkCard('spades', 10), mkCard('diamonds', 7)];
    st.players[3].hand = [mkCard('clubs', 12), mkCard('hearts', 5)];

    const beforeVis = ctrl.getVisualState();
    expect(beforeVis.crazyEightsHud?.heldSuitCounts).toEqual({
      clubs: 1,
      hearts: 2, // 8♥ excluded!
      spades: 1,
      diamonds: 0,
    });

    // Human plays 2♣ -> Draw +2 beat targets Rocco (`cpu-1`), and Rocco gets `DRAW +2` tag (NOT Hero!)
    ctrl.handleHandCardClick('clubs-2');
    const afterTwoVis = ctrl.getVisualState();
    expect(afterTwoVis.crazyEightsHud?.lastActionClubBeat?.kind).toBe('draw_two_stack');
    expect(afterTwoVis.crazyEightsHud?.lastActionClubBeat?.actorSeatId).toBe('human');
    expect(afterTwoVis.crazyEightsHud?.lastActionClubBeat?.victimSeatId).toBe('cpu-1');
    expect(afterTwoVis.crazyEightsHud?.lastActionClubBeat?.stackTotal).toBe(2);
    const heroSnap = afterTwoVis.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'human');
    const roccoSnap = afterTwoVis.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-1');
    expect(heroSnap?.lastActionTag).not.toMatch(/DRAW \+2/);
    expect(roccoSnap?.lastActionTag).toBe('DRAW +2');

    // Rocco stacks 2♦ -> Draw +4 beat targets Sunny (`cpu-2`)!
    ctrl.stepCpuTurn();
    const afterStack4 = ctrl.getVisualState();
    expect(afterStack4.crazyEightsHud?.lastActionClubBeat?.kind).toBe('draw_two_stack');
    expect(afterStack4.crazyEightsHud?.lastActionClubBeat?.actorSeatId).toBe('cpu-1');
    expect(afterStack4.crazyEightsHud?.lastActionClubBeat?.victimSeatId).toBe('cpu-2');
    expect(afterStack4.crazyEightsHud?.lastActionClubBeat?.stackTotal).toBe(4);
    expect(afterStack4.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-2')?.lastActionTag).toBe('DRAW +4');

    // Queen Skip puts `SKIPPED!` on the VICTIM (`cpu-1`), NOT the caster!
    const stSkip = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    stSkip.phase = 'playing';
    stSkip.activePlayerIndex = 0;
    stSkip.pendingDrawCount = 0;
    stSkip.direction = 1;
    stSkip.activeSuit = 'spades';
    stSkip.discardPile = [mkCard('spades', 5)];
    stSkip.players[0].hand = [mkCard('spades', 12), mkCard('hearts', 4)];
    ctrl.handleHandCardClick('spades-12');
    const afterSkip = ctrl.getVisualState();
    expect(afterSkip.crazyEightsHud?.lastActionClubBeat?.kind).toBe('skip');
    expect(afterSkip.crazyEightsHud?.lastActionClubBeat?.victimSeatId).toBe('cpu-1');
    expect(afterSkip.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'human')?.lastActionTag).not.toMatch(/SKIP/);
    expect(afterSkip.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-1')?.lastActionTag).toBe('SKIPPED!');

    // B. 2P Action Club Jack Reverse grants an immediate extra turn!
    const twoP = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'countdown_club',
        playerCount: 2,
        opponents: ['rocco'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112202,
      },
      'You',
    );
    const st2p = (twoP as unknown as { crazyState: CrazyEightsState }).crazyState;
    st2p.phase = 'playing';
    st2p.activePlayerIndex = 0;
    st2p.activeSuit = 'diamonds';
    st2p.discardPile = [mkCard('diamonds', 4)];
    st2p.players[0].hand = [mkCard('diamonds', 11), mkCard('clubs', 3)];
    twoP.handleHandCardClick('diamonds-11');
    const afterRev2p = twoP.getVisualState();
    expect(afterRev2p.isHumanTurn).toBe(true); // Immediate extra turn in 2P!
    expect(afterRev2p.crazyEightsHud?.lastActionClubBeat?.kind).toBe('reverse');

    // C. Smarter AI Wild-8 1-card blocking: shifts AWAY from activeSuit even when holding 2 activeSuit cards vs 1 other suit!
    const blockState = createInitialCrazyEightsState(
      {
        mode: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'master',
        targetMode: 'standard',
        seed: 112203,
      },
      'You',
    );
    blockState.phase = 'playing';
    blockState.activePlayerIndex = 1; // Cleo to act
    blockState.activeSuit = 'spades';
    blockState.discardPile = [mkCard('spades', 4)];
    blockState.players[0].hand = [mkCard('spades', 9)]; // Human on 1 CARD!
    blockState.players[1].hand = [
      mkCard('hearts', 8),
      mkCard('spades', 10),
      mkCard('spades', 13),
      mkCard('diamonds', 7),
    ];
    const wildBlockAct = chooseCrazyEightsCpuAction(toCrazyEightsCpuPublicView(blockState, 'cpu-1'), mulberry32(3));
    if (wildBlockAct.type === 'PLAY_CARD' && wildBlockAct.cardId === 'hearts-8') {
      expect(wildBlockAct.chosenSuit).not.toBe('spades');
    }
    // Also verify Wild-8 Suit Picker Coach explicitly blocks 1-card rival!
    blockState.phase = 'choosing_wild_suit';
    blockState.activePlayerIndex = 0;
    blockState.players[1].hand = [mkCard('spades', 9)]; // Rival on 1 card!
    blockState.players[0].hand = [mkCard('spades', 10), mkCard('spades', 13), mkCard('hearts', 7)];
    const wildHint = computeCrazyEightsHint(blockState);
    expect(wildHint.recommendedSuit).toBe('hearts');
    expect(wildHint.reason).toMatch(/1 card/);

    // D. [S11R2-C8-07] Round-End perCardPointTicks sums to 100% of losing rival's 9-card hand (ZERO 8-card cap truncation!)
    const nineCardCtrl = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['rocco'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112204,
      },
      'You',
    );
    const st9 = (nineCardCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    st9.phase = 'playing';
    st9.activePlayerIndex = 0;
    st9.activeSuit = 'clubs';
    st9.discardPile = [mkCard('clubs', 5)];
    st9.players[0].hand = [mkCard('clubs', 9)]; // Winning final card!
    st9.players[1].hand = [
      mkCard('hearts', 13), // 10
      mkCard('spades', 12), // 10
      mkCard('diamonds', 11), // 10
      mkCard('clubs', 10), // 10
      mkCard('hearts', 7), // 7
      mkCard('spades', 6), // 6
      mkCard('diamonds', 4), // 4
      mkCard('clubs', 3), // 3
      mkCard('hearts', 14), // 1 -> Total = 61 pts across 9 cards!
    ];
    nineCardCtrl.handleHandCardClick('clubs-9');
    const vis9 = nineCardCtrl.getVisualState();
    const ticks9 = vis9.handOutcome?.perCardPointTicks ?? [];
    expect(ticks9).toHaveLength(9);
    const tickSum9 = ticks9.reduce((acc, t) => acc + t.points, 0);
    expect(tickSum9).toBe(61);

    // E. Rulebook Section 04 prose matches Mobile UI diagram 1-for-1 (`2♥ / Q♠ / J♦`) + [S11R2-POP-01B] plain English Clockwise/Counter-Clockwise
    const sec04 = BEGINNER_RULEBOOK_CHAPTERS.crazy_eights.sections.find((s) => s.num === '04');
    const actionItem = sec04?.items?.find((i) => /Action Club/i.test(i)) ?? '';
    expect(actionItem).toContain('[2♥]');
    expect(actionItem).toContain('[Q♠]');
    expect(actionItem).toContain('[J♦]');
    const trackerSub = ctrl.getVisualState().tableTracker?.sheetSubtitle ?? '';
    expect(trackerSub).toMatch(/Turn Order: (Clockwise|Counter-Clockwise)/);
    expect(trackerSub).not.toMatch(/Turn Order: (CW|CCW)\b/);
  });

  it('8. Stage 11 Round 2 Crazy Eights Critic P0/P1 Closures: stale SKIP/REVERSE/DRAW tag wipe preserving LAST CARD!, exact 1-card match_point seat attribution, runaway-leader LOCKED IN temperament, Action Club Skip/Reverse dwell & explicit pts Showdown subtotals', () => {
    const ctrl = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'countdown_club',
        playerCount: 4,
        opponents: ['barnaby', 'mochi', 'vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112208,
      },
      'You',
    );
    ctrl.setBroadcastPacePreset('broadcast');
    const st = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    st.phase = 'playing';
    st.direction = 1;
    st.activePlayerIndex = 0; // Human
    st.activeSuit = 'hearts';
    st.discardPile = [mkCard('hearts', 5)];
    st.pendingDrawCount = 0;
    st.players[0].hand = [mkCard('hearts', 12), mkCard('clubs', 7), mkCard('spades', 9)]; // Q♥ skips Gus (cpu-1)!
    st.players[1].hand = [mkCard('diamonds', 4), mkCard('clubs', 6), mkCard('spades', 3), mkCard('hearts', 10)]; // Gus 4 cards
    st.players[2].hand = [mkCard('hearts', 9), mkCard('diamonds', 11)]; // Hank 2 cards -> plays 9♥ -> 1 card (LAST CARD!)
    st.players[3].hand = [mkCard('hearts', 3), mkCard('clubs', 4), mkCard('spades', 5)]; // Cleo 3 cards

    // Step 1: Human plays Q♥ -> Gus (cpu-1) is tagged SKIPPED!, Hank (cpu-2) is next to act
    ctrl.handleHandCardClick('hearts-12');
    const vAfterSkip = ctrl.getVisualState();
    const gusAfterSkip = vAfterSkip.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-1');
    expect(gusAfterSkip?.lastActionTag).toBe('SKIPPED!');

    // Step 2: Hank (cpu-2) plays 9♥ -> drops to 1 card (LAST CARD!); Gus's stale SKIPPED! MUST wipe cleanly!
    const hankRes = ctrl.stepCpuTurn();
    expect(hankRes).toBeTruthy();
    const vAfterHank = ctrl.getVisualState();
    const gusAfterHank = vAfterHank.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-1');
    const hankAfterHank = vAfterHank.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-2');
    expect(gusAfterHank?.lastActionTag).toBeNull();
    expect(hankAfterHank?.lastActionTag).toBe('LAST CARD!');
    // Clutch Drama match_point MUST attribute to 1-card threat seat Hank (cpu-2), NEVER null or 4-card Gus!
    expect(vAfterHank.clutchDrama?.reason).toBe('match_point');
    expect(vAfterHank.clutchDrama?.potSweepWinnerSeatId).toBe('cpu-2');

    // Step 3: Cleo (cpu-3) plays 3♥ -> Hank STILL retains LAST CARD!, Gus stays null, Cleo gets PLAYS 3♥
    ctrl.stepCpuTurn();
    const vAfterCleo = ctrl.getVisualState();
    expect(vAfterCleo.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-1')?.lastActionTag).toBeNull();
    expect(vAfterCleo.crazyEightsHud?.seatSnapshots.find((s) => s.seatId === 'cpu-2')?.lastActionTag).toBe('LAST CARD!');

    // Step 4: Human draws 1 card from Stock -> summary names WHY (`No ♥ or 3 — you drew 1 card`)
    const stAfterCleo = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    stAfterCleo.activePlayerIndex = 0;
    stAfterCleo.players[0].hand = [mkCard('clubs', 7), mkCard('spades', 9)];
    stAfterCleo.stock = [mkCard('diamonds', 6), mkCard('clubs', 10)];
    ctrl.handlePondClick();
    const vAfterDraw = ctrl.getVisualState();
    expect(vAfterDraw.crazyEightsHud?.lastMoveSummary).toMatch(/No ♥ or 3 — you drew 1 card/);

    // Step 5: CPU Action Club Skip dwell >= 1380ms even on fast-tempo Gus (clear back-to-back Skip readability)
    const stForSkip = (ctrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    stForSkip.hasDrawnThisTurn = false;
    stForSkip.pendingDrawCount = 0;
    stForSkip.activePlayerIndex = 1; // Gus
    stForSkip.activeSuit = 'diamonds';
    stForSkip.discardPile = [mkCard('diamonds', 6)];
    stForSkip.players[1].hand = [mkCard('diamonds', 12), mkCard('clubs', 3)];
    const skipStep = ctrl.stepCpuTurn();
    expect(skipStep?.actionStatement?.headline ?? '').toMatch(/SKIPS/i);
    expect(skipStep?.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(1380);

    // Step 6: Runaway Hand-1 winner Hank (+88 pts) gets `ice_cold` (`LOCKED IN`), NOT 0-pt loser on random TILT + explicit pts Showdown subtotals!
    const winCtrl = new MultiGameController(
      {
        gameId: 'crazy_eights',
        variantId: 'countdown_club',
        playerCount: 4,
        opponents: ['barnaby', 'mochi', 'vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 112209,
      },
      'You',
    );
    const wst = (winCtrl as unknown as { crazyState: CrazyEightsState }).crazyState;
    wst.phase = 'playing';
    wst.activePlayerIndex = 2; // Hank
    wst.activeSuit = 'spades';
    wst.discardPile = [mkCard('spades', 4)];
    wst.players[0].hand = [mkCard('hearts', 13), mkCard('clubs', 12), mkCard('diamonds', 11), mkCard('hearts', 7)]; // 37 pts
    wst.players[1].hand = [mkCard('clubs', 13), mkCard('diamonds', 12), mkCard('hearts', 9)]; // 29 pts (below 45 -> stays calm!)
    wst.players[2].hand = [mkCard('spades', 9)]; // Hank empties hand -> scores 37+29+22 = 88 pts!
    wst.players[3].hand = [mkCard('diamonds', 13), mkCard('clubs', 9), mkCard('hearts', 3)]; // 22 pts
    winCtrl.stepCpuTurn();
    const winVis = winCtrl.getVisualState();
    const hankRival = winVis.rivals.find((r) => r.playerId === 'cpu-2');
    const gusRival = winVis.rivals.find((r) => r.playerId === 'cpu-1');
    expect(hankRival?.temperament).toBe('ice_cold');
    expect(gusRival?.temperament).not.toBe('tilted');
    const postSum = winCtrl.getPostHandSummary();
    const hankRow = postSum.standings.find((row) => row.playerId === 'cpu-2');
    const gusRow = postSum.standings.find((row) => row.playerId === 'cpu-1');
    expect(hankRow?.detail).toContain('+88 pts');
    expect(gusRow?.detail).toContain('29 pts trapped');
  });
});
