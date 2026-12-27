import { describe, expect, it, vi } from 'vitest';
import { BEGINNER_RULEBOOK_CHAPTERS } from '../../src/core/catalog';
import type { Card, Rank, Suit } from '../../src/core/types';
import {
  buildGoFishBroadcastMonitorTelemetry,
  buildRecommendedCameraBeat,
} from '../../src/games/BroadcastTelemetryEngine';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  createInitialCrazyEightsState,
  type CrazyEightsState,
} from '../../src/games/crazy-eights/rules';
import {
  computeHeartsHint,
  createInitialHeartsState,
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
});
