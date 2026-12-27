import { describe, expect, it } from 'vitest';
import type { GameId } from '../../src/core/types';
import {
  ACTION_STATEMENT_MAX_CHARS,
  PRE_ACTION_THINK_ROUTINE_MAX_MS,
  PRE_ACTION_THINK_ROUTINE_MIN_MS,
  PRE_ACTION_THINK_TANK_MAX_MS,
  PRE_ACTION_THINK_TANK_MIN_MS,
} from '../../src/games/BroadcastTelemetryContract';
import {
  buildBlackjackActionStatement,
  buildCrazyEightsActionStatement,
  buildGinRummyActionStatement,
  buildGoFishAskStatement,
  buildGoFishPondStatement,
  buildGoFishResponseStatement,
  buildHeartsActionStatement,
  buildOldMaidActionStatement,
  buildOldMaidPairLayStatement,
  buildPokerActionStatement,
  buildSilentReactions,
  buildWarActionStatement,
} from '../../src/games/ActionStatementEngine';
import { buildGoFishMascotAskHeadline } from '../../src/games/go-fish/rules';
import {
  buildRecommendedCameraBeat,
  computeFourBeatPreActionThinkMs,
} from '../../src/games/BroadcastTelemetryEngine';
import {
  buildTvBroadcastDirectorSpec,
  selectNextSplitVariant,
  selectRotatingTelevisedStyle,
  selectRotatingTvBroadcastStyle,
  TV_CHANNEL_IDENTITIES,
  TV_LOWER_THIRD_MAX_CHARS,
  TV_MATCHUP_LINE_MAX_CHARS,
} from '../../src/games/TvBroadcastDirectorEngine';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  DEFAULT_BROADCAST_PREFERENCES,
  DEFAULT_GAMEPLAY_OPTIONS,
  createDefaultSaveState,
  getBanterFrequency,
  getBroadcastStyle,
  getVoiceFoleyEnabled,
  normalizeBroadcastPreferences,
  normalizeBroadcastStyle,
} from '../../src/storage/saveStore';

const BANNED_WORD_SALAD_RE =
  /brushed the crumbs|darling|amateurs sweat|watching amateurs|deal 'em|not to make this too easy|whoa|ooh,|\.{3}|\u2026/i;

function makeController(gameId: GameId, seed: number): MultiGameController {
  const playerCount: 2 | 3 | 4 =
    gameId === 'classic_war' || gameId === 'gin_rummy'
      ? 2
      : gameId === 'hearts' || gameId === 'poker_holdem'
        ? 4
        : 3;
  return new MultiGameController(
    {
      gameId,
      playerCount,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi'].slice(0, playerCount - 1),
      difficulty: 'club',
      seed,
      worldId: 'aquarium_slate',
      deckId: 'vegas_74',
    },
    'Alex',
  );
}

function advanceHumanAction(ctrl: MultiGameController, gameId: GameId): boolean {
  const vis = ctrl.getVisualState();
  if (vis.phase === 'hand_over' || vis.phase === 'match_over') return false;
  if (!vis.isHumanTurn) return false;

  if (gameId === 'go_fish') {
    if (vis.pendingGoFishReply) {
      return ctrl.handleGoFishHumanReply() !== null;
    }
    if (vis.pond.isClickable) {
      return ctrl.handlePondClick() !== null;
    }
    if (vis.slammableGoFishRanks && vis.slammableGoFishRanks.length > 0) {
      return ctrl.handleGoFishSlamMeld(vis.slammableGoFishRanks[0]) !== null;
    }
    const card = vis.humanHand[0];
    const target = vis.rivals.find((r) => !r.seatDeparted && r.handCount > 0);
    if (card && target) {
      ctrl.setGoFishTarget(target.playerId);
      ctrl.handleHandCardClick(card.clickKey);
      // If first tap only selected the card, tapping target commits the ask immediately
      const mid = ctrl.getVisualState();
      if (mid.isHumanTurn && !mid.pond.isClickable && !mid.pendingGoFishReply) {
        return ctrl.handleRivalSeatClick(target.playerId) !== null;
      }
      return true;
    }
    return ctrl.handlePondClick() !== null;
  }

  if (gameId === 'classic_war') {
    const top = vis.humanHand[0];
    return top ? ctrl.handleHandCardClick(top.card.id) !== null : ctrl.handleCenterCardClick('war_flip') !== null;
  }

  if (gameId === 'crazy_eights') {
    if (vis.phase === 'choosing_wild_suit') {
      return ctrl.handleWildSuitClick('clubs') !== null;
    }
    const playable = vis.humanHand.find((c) => c.isPlayable);
    if (playable) {
      return ctrl.handleHandCardClick(playable.clickKey ?? playable.card.id) !== null;
    }
    return ctrl.handlePondClick() !== null;
  }

  if (gameId === 'old_maid') {
    if (vis.primaryCoin?.visible && /Lay/i.test(vis.primaryCoin.label)) {
      return ctrl.handlePrimaryCoinClick() !== null;
    }
    const donor = vis.rivals.find((r) => r.canTarget && r.handCount > 0) ?? vis.rivals.find((r) => r.handCount > 0);
    if (donor) {
      return ctrl.handleRivalBlindSlotClick(donor.playerId, 0) !== null;
    }
    return false;
  }

  if (gameId === 'gin_rummy') {
    if (vis.humanHand.length < 11) {
      return (
        ctrl.handlePondClick() !== null ||
        ctrl.handleCenterCardClick('gin_draw_discard') !== null ||
        ctrl.handleGinPassUpcard() !== null
      );
    }
    const disc = vis.humanHand.find((c) => c.isPlayable) ?? vis.humanHand[0];
    return disc ? ctrl.handleHandCardClick(disc.clickKey ?? disc.card.id) !== null : false;
  }

  if (gameId === 'hearts') {
    if (/pass/i.test(vis.phase)) {
      for (const hc of vis.humanHand.slice(0, 3)) {
        ctrl.handleHandCardClick(hc.clickKey ?? hc.card.id);
      }
      return ctrl.handlePassEnvelopeClick() !== null;
    }
    const playable = vis.humanHand.find((c) => c.isPlayable) ?? vis.humanHand[0];
    return playable ? ctrl.handleHandCardClick(playable.clickKey ?? playable.card.id) !== null : false;
  }

  if (gameId === 'poker_holdem') {
    return (
      ctrl.pokerCheck() !== null ||
      ctrl.pokerCall() !== null ||
      ctrl.pokerAllIn() !== null ||
      ctrl.pokerFold(true) !== null
    );
  }

  if (gameId === 'blackjack') {
    const bjPhase = vis.blackjackHud?.phase;
    if (bjPhase === 'betting') {
      return ctrl.blackjackDeal(25) !== null;
    }
    if (bjPhase === 'insurance_offer') {
      return ctrl.blackjackInsurance(false) !== null;
    }
    return ctrl.blackjackStand() !== null || ctrl.blackjackHit() !== null;
  }

  return false;
}

describe('Stage 4 — Zero Word-Salad Action Statements, Go Fish 2-Beat, Zero Voice & Organic Rhythm', () => {
  it('enforces 100% zero-voice and quiet banter defaults in saveStore', () => {
    expect(DEFAULT_BROADCAST_PREFERENCES.voiceFoleyEnabled).toBe(false);
    expect(DEFAULT_GAMEPLAY_OPTIONS.banterFrequency).toBe('quiet');
    expect(normalizeBroadcastPreferences({ voiceFoleyEnabled: true }).voiceFoleyEnabled).toBe(false);
    const fresh = createDefaultSaveState();
    expect(getVoiceFoleyEnabled(fresh)).toBe(false);
    expect(fresh.audio.partnerChimes).toBe(false);
    expect(getBanterFrequency(fresh)).toBe('quiet');
  });

  it('produces natural organic bimodal human think times (routine 1.0–1.28s vs tank 1.85–2.55s) with non-metronome variance', () => {
    const routineSamples: number[] = [];
    const tankSamples: number[] = [];

    for (let i = 1; i <= 40; i += 1) {
      const rMs = computeFourBeatPreActionThinkMs({
        tablePace: 'broadcast',
        publicDecisionTension01: 0.08,
        isRoutineForced: true,
        isTankSpot: false,
        rngSeed: (i * 2654435761) >>> 0,
      }).preActionThinkMs;
      const tMs = computeFourBeatPreActionThinkMs({
        tablePace: 'broadcast',
        publicDecisionTension01: 0.88,
        isRoutineForced: false,
        isTankSpot: true,
        rngSeed: ((i + 100) * 2654435761) >>> 0,
      }).preActionThinkMs;
      expect(rMs).toBeGreaterThanOrEqual(PRE_ACTION_THINK_ROUTINE_MIN_MS);
      expect(rMs).toBeLessThanOrEqual(PRE_ACTION_THINK_ROUTINE_MAX_MS);
      expect(tMs).toBeGreaterThanOrEqual(PRE_ACTION_THINK_TANK_MIN_MS);
      expect(tMs).toBeLessThanOrEqual(PRE_ACTION_THINK_TANK_MAX_MS);
      routineSamples.push(rMs);
      tankSamples.push(tMs);
    }

    // Must NOT be robotic identical metronome intervals!
    expect(new Set(routineSamples).size).toBeGreaterThanOrEqual(8);
    expect(new Set(tankSamples).size).toBeGreaterThanOrEqual(10);

    const avgRoutine = routineSamples.reduce((a, b) => a + b, 0) / routineSamples.length;
    const avgTank = tankSamples.reduce((a, b) => a + b, 0) / tankSamples.length;
    expect(avgTank - avgRoutine).toBeGreaterThanOrEqual(700);
  });

  it('executes true 2-beat Go Fish CPU-vs-CPU Ask -> Response with Diagonal Split-Screen triggers & zero word salad', () => {
    let sawBeat1CpuVsCpuAsk = false;
    let sawBeat2Response = false;
    let sawDiagonalCameraCut = false;

    for (let seed = 101; seed <= 125 && !(sawBeat1CpuVsCpuAsk && sawBeat2Response); seed += 1) {
      const ctrl = makeController('go_fish', seed);
      for (let stepIdx = 0; stepIdx < 45; stepIdx += 1) {
        const vis = ctrl.getVisualState();
        if (vis.phase === 'hand_over' || vis.phase === 'match_over') break;
        if (vis.isHumanTurn) {
          if (!advanceHumanAction(ctrl, 'go_fish')) break;
          continue;
        }

        const preCounts = vis.rivals.map((r) => r.handCount).join(',');
        const res1 = ctrl.stepCpuTurn({ splitLiveBeats: true });
        expect(res1.spokenCall).toBeUndefined();
        expect(res1.audioEvents.some((ev) => ev.startsWith('mascot_'))).toBe(false);

        const vis1 = ctrl.getVisualState();
        expect(vis1.rivals.every((r) => !r.speechSlip)).toBe(true);
        const stmt1 = vis1.actionStatement;
        expect(stmt1).toEqual(vis1.northStarTelemetry?.actionStatement);

        if (
          stmt1 &&
          stmt1.phase === 'action' &&
          stmt1.outcomeKind === 'ask' &&
          stmt1.actorSeatId !== 'human' &&
          stmt1.targetSeatId &&
          stmt1.targetSeatId !== 'human'
        ) {
          sawBeat1CpuVsCpuAsk = true;
          expect(stmt1.headline.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
          expect(stmt1.headline).toMatch(/Do you have any|Got any|GOT ANY|\?/);
          // Stage 6 Law 1 & Law 2: Routine Go Fish CPU-vs-CPU asks use clean 2-beat `0°` Asker -> Target lock (ZERO diagonal split ping-pong!)
          expect(stmt1.goFishExchange?.beat).toBe('ask');
          expect(stmt1.headline).not.toMatch(BANNED_WORD_SALAD_RE);
          // Beat 1 pauses cleanly BEFORE mutating rival hands!
          expect(vis1.rivals.map((r) => r.handCount).join(',')).toBe(preCounts);
          // Stage 5 #7: While Hero is actively in the hand, mid-hand CPU-vs-CPU Go Fish stays calm clockwise
          // (no jarring diagonal_split cut while Hero is active; stmt1.triggerDiagonalSplit remains true for spectate/overlay).
          if (vis1.heroParticipationState === 'active') {
            expect(vis1.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('diagonal_split');
            sawDiagonalCameraCut = true;
          }

          // Beat 2 immediately commits the response (`Go Fish!` or `gives ...`)
          const res2 = ctrl.stepCpuTurn({ splitLiveBeats: true });
          expect(res2.spokenCall).toBeUndefined();
          const vis2 = ctrl.getVisualState();
          const stmt2 = vis2.actionStatement;
          expect(stmt2).toBeTruthy();
          expect(stmt2!.seq).toBeGreaterThan(stmt1.seq);
          expect(stmt2!.phase).toBe('response');
          expect(stmt2!.headline.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
          expect(stmt2!.headline).toMatch(/Go Fish!|gives (one|two|three|four)/i);
          // Stage 6 Law 1 & Law 2: Beat 2 makes a single clean 0° cut to Target (ZERO diagonal split ping-pong!)
          expect(stmt2!.goFishExchange?.beat).toMatch(/^reply_(hit|miss)$/);
          expect(vis2.rivals.every((r) => !r.speechSlip)).toBe(true);
          if (vis2.northStarTelemetry?.recommendedCameraBeat?.goFishFocusRole === 'target') {
            sawDiagonalCameraCut = true;
          }
          sawBeat2Response = true;
          break;
        }
      }
    }

    expect(sawBeat1CpuVsCpuAsk).toBe(true);
    expect(sawBeat2Response).toBe(true);
    expect(sawDiagonalCameraCut).toBe(true);
  });

  it('emits crisp <= 38-char zero-word-salad ActionStatements, silentReactions, and 0 spokenCalls across ALL 8 games', () => {
    const allGames: readonly GameId[] = [
      'go_fish',
      'poker_holdem',
      'blackjack',
      'hearts',
      'crazy_eights',
      'gin_rummy',
      'old_maid',
      'classic_war',
    ];

    for (const gameId of allGames) {
      const ctrl = makeController(gameId, 4242);
      // Verify opening deal emits ZERO word-salad speech slips and ZERO spokenCalls
      const openRes = ctrl.triggerOpeningDealBeat();
      expect(openRes.spokenCall).toBeUndefined();
      expect(openRes.audioEvents.some((ev) => ev.startsWith('mascot_'))).toBe(false);
      expect(ctrl.getVisualState().rivals.every((r) => !r.speechSlip)).toBe(true);
      expect(ctrl.triggerSlowPlayNeedle()).toBe(false);

      let emittedStatements = 0;
      let sawSilentReactions = false;
      let lastSeq = 0;

      for (let step = 0; step < 30; step += 1) {
        const visBefore = ctrl.getVisualState();
        if (visBefore.phase === 'hand_over' || visBefore.phase === 'match_over') break;

        if (visBefore.isHumanTurn) {
          if (!advanceHumanAction(ctrl, gameId)) break;
        } else {
          const res = ctrl.stepCpuTurn({ splitLiveBeats: true });
          expect(res.spokenCall).toBeUndefined();
          expect(res.audioEvents.some((ev) => ev.startsWith('mascot_'))).toBe(false);
        }

        const visAfter = ctrl.getVisualState();
        // Zero chatty AI banter anywhere in live play
        expect(visAfter.rivals.every((r) => !r.speechSlip)).toBe(true);

        // Zero voice cues on recommendedCameraBeat
        const camBeat = visAfter.northStarTelemetry?.recommendedCameraBeat;
        expect(camBeat?.spokenCueHint).toBeUndefined();
        expect(camBeat?.spokenIntent).toBeUndefined();

        // Synced ActionStatement invariants
        const stmt = visAfter.actionStatement;
        expect(stmt).toEqual(visAfter.northStarTelemetry?.actionStatement);
        if (stmt) {
          emittedStatements += 1;
          expect(stmt.gameId).toBe(gameId);
          expect(stmt.headline.length).toBeGreaterThan(0);
          expect(stmt.headline.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
          expect(stmt.text.length).toBeGreaterThan(0);
          expect(stmt.text.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
          expect(stmt.headline).not.toMatch(BANNED_WORD_SALAD_RE);
          if (stmt.responseHeadline) {
            expect(stmt.responseHeadline.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
            expect(stmt.responseHeadline).not.toMatch(BANNED_WORD_SALAD_RE);
          }
          expect(stmt.seq).toBeGreaterThanOrEqual(lastSeq);
          lastSeq = stmt.seq;
        }

        // Silent non-verbal reaction telemetry populated for live rivals
        const reactions = visAfter.silentReactions ?? [];
        expect(reactions).toEqual(visAfter.northStarTelemetry?.silentReactions ?? []);
        if (reactions.length > 0) {
          sawSilentReactions = true;
          for (const sr of reactions) {
            expect(['neutral', 'focus', 'surprise', 'smug', 'sweat', 'flinch', 'grin']).toContain(
              sr.expression,
            );
            expect(['player', 'table_pot', 'own_hand', 'target_rival']).toContain(sr.glanceTarget);
            if (sr.hoverMicroHesitationMs !== undefined) {
              expect(sr.hoverMicroHesitationMs).toBeGreaterThanOrEqual(220);
              expect(sr.hoverMicroHesitationMs).toBeLessThanOrEqual(480);
            }
          }
        }
      }

      expect(emittedStatements, `${gameId} must emit crisp ActionStatements`).toBeGreaterThan(0);
      expect(sawSilentReactions, `${gameId} must emit silent non-verbal reactions`).toBe(true);
    }
  });

  it('S4-M2: covers all 10 rare ActionStatement paths, Aces/Kings plural hygiene & zero word-salad engine asks', () => {
    const c = (suit: 'spades' | 'hearts' | 'diamonds' | 'clubs', rank: 2 | 7 | 8 | 9 | 11 | 12 | 13 | 14) => ({
      id: `${suit}-${rank}`,
      suit,
      rank,
    });

    // 1. Go Fish Aces plural hygiene + Hook x2 + Cap-4th + Refill + YOU grammar + Stage 8 concise phrasing
    expect(buildGoFishMascotAskHeadline('barnaby', 'Aces', false, 1)).toBe('Got any Aces?');
    expect(buildGoFishMascotAskHeadline('vesper', 'Kings', true, 2)).toBe('HOOK ×2! Got any Kings?');
    const gfAskAces = buildGoFishAskStatement({
      seq: 1,
      actorSeatId: 'cpu-1',
      actorName: 'Gus',
      targetSeatId: 'human',
      targetName: 'You',
      rank: 14,
      isAskingHuman: true,
    });
    expect(gfAskAces.headline).toBe('GUS: "GOT ANY ACES?"');
    expect(gfAskAces.triggerDiagonalSplit).toBe(false);

    const gfHookAsk = buildGoFishAskStatement({
      seq: 2,
      actorSeatId: 'cpu-1',
      actorName: 'Gus',
      targetSeatId: 'cpu-2',
      targetName: 'Cleo',
      rank: 13,
      isAskingHuman: false,
      callHook: true,
    });
    expect(gfHookAsk.headline).toMatch(/HOOK ×2!.*Kings/i);
    expect(gfHookAsk.triggerDiagonalSplit).toBe(true);

    const gfHookBust = buildGoFishResponseStatement({
      seq: 3,
      askerSeatId: 'human',
      askerName: 'You',
      responderSeatId: 'cpu-1',
      responderName: 'Gus',
      rank: 14,
      cardsGivenCount: 0,
      hookOutcome: 'loss',
      hookDeltaPts: -20,
    });
    expect(gfHookBust.headline).toContain('HOOK ×2 BUST');
    expect(gfHookBust.responseHeadline).toBe('HOOK ×2 BUST! (-20)');

    const gfCap = buildGoFishPondStatement({
      seq: 4,
      actorSeatId: 'human',
      actorName: 'You',
      meldFormedKind: 'cap_fourth',
      meldRank: 7,
      capPoints: 22,
    });
    expect(gfCap.headline).toBe('YOU CAP 4TH 7! (+22)');

    const gfFishedYou = buildGoFishPondStatement({
      seq: 5,
      actorSeatId: 'human',
      actorName: 'You',
      caughtOnLineRank: 7,
    });
    expect(gfFishedYou.headline).toBe('YOU FISHED 7! GO AGAIN');

    const gfRefill = buildGoFishPondStatement({
      seq: 6,
      actorSeatId: 'cpu-1',
      actorName: 'Gus',
      refilledCount: 3,
    });
    expect(gfRefill.headline).toBe('GUS REFILLS 3 CARDS');

    // 2. Blackjack Double Flip + Split H1/H2
    const bjDoubleFlip = buildBlackjackActionStatement({
      seq: 7,
      actorSeatId: 'human',
      actorName: 'You',
      actionKind: 'DOUBLE_FLIP',
      totalLabel: '20',
      card: c('spades', 9),
    });
    expect(bjDoubleFlip.headline).toBe('DOUBLE FLIP: 9♠ → 20');
    expect(bjDoubleFlip.triggerDiagonalSplit).toBe(true);

    const bjSplitHit = buildBlackjackActionStatement({
      seq: 8,
      actorSeatId: 'human',
      actorName: 'You',
      actionKind: 'HIT',
      totalLabel: '18',
      splitHandNumber: 2,
      splitTotalHands: 2,
    });
    expect(bjSplitHit.headline).toBe('YOU H2 HIT → 18');

    // 3. Hearts Pass-3, TRAM & Shoot the Moon
    expect(
      buildHeartsActionStatement({
        seq: 9,
        actorSeatId: 'human',
        actorName: 'You',
        specialEvent: 'PASS_EXCHANGE',
        passDirection: 'across',
      }).headline,
    ).toBe('PASSED 3 CARDS ACROSS');
    expect(
      buildHeartsActionStatement({
        seq: 10,
        actorSeatId: 'human',
        actorName: 'You',
        specialEvent: 'TRAM_CLAIM',
      }).headline,
    ).toBe('YOU CLAIM ALL TRICKS!');
    expect(
      buildHeartsActionStatement({
        seq: 11,
        actorSeatId: 'cpu-2',
        actorName: 'Cleo',
        specialEvent: 'SHOOT_THE_MOON',
      }).headline,
    ).toBe('CLEO SHOT THE MOON!');

    // 4. Crazy Eights Pass-after-Draw, Queen Skip, Jack Reverse, Deadlock
    expect(
      buildCrazyEightsActionStatement({
        seq: 12,
        actorSeatId: 'human',
        actorName: 'You',
        passedAfterDraw: true,
      }).headline,
    ).toBe('YOU PASS');
    expect(
      buildCrazyEightsActionStatement({
        seq: 13,
        actorSeatId: 'cpu-2',
        actorName: 'Cleo',
        card: c('spades', 12),
        specialRule: 'QUEEN_SKIP',
      }).headline,
    ).toBe('CLEO PLAYS Q♠ · SKIP!');
    expect(
      buildCrazyEightsActionStatement({
        seq: 14,
        actorSeatId: 'cpu-2',
        actorName: 'Cleo',
        card: c('hearts', 11),
        specialRule: 'JACK_REVERSE',
      }).headline,
    ).toBe('CLEO PLAYS J♥ · REVERSE!');
    expect(
      buildCrazyEightsActionStatement({
        seq: 15,
        actorSeatId: 'human',
        actorName: 'You',
        specialRule: 'DEADLOCK_TIE',
      }).headline,
    ).toBe('DEADLOCK TIE · 0 PTS');

    // 5. Old Maid manual pair lay + Aces plural hygiene
    expect(
      buildOldMaidPairLayStatement({
        seq: 16,
        actorSeatId: 'human',
        actorName: 'You',
        pairRanks: [13],
      }).headline,
    ).toBe('YOU LAY PAIR OF KINGS');
    expect(
      buildOldMaidActionStatement({
        seq: 17,
        drawerSeatId: 'human',
        drawerName: 'You',
        donorSeatId: 'cpu-1',
        donorName: 'Gus',
        pairedRank: 14,
      }).responseHeadline,
    ).toBe('MATCH! PAIR OF ACES!');

    // 6. Gin Rummy Wall Draw
    expect(
      buildGinRummyActionStatement({
        seq: 18,
        actorSeatId: 'human',
        actorName: 'You',
        actionKind: 'WALL_DRAW',
      }).headline,
    ).toBe('WALL DRAW · 0 PTS');

    // 7. Classic War interactive burn & crisp 1-line ALL-CAPS War / Double War (zero orphan Line-2 wrap!)
    expect(
      buildWarActionStatement({
        seq: 19,
        warBurnStep: { laid: 2, total: 3 },
      }).headline,
    ).toBe('WAR BURN 2/3');
    expect(
      buildWarActionStatement({
        seq: 20,
        isWarDeclared: true,
        warDepth: 1,
        warBurnCount: 3,
        humanCard: c('spades', 11),
      }).headline,
    ).toBe('WAR ON JACKS!');
    expect(
      buildWarActionStatement({
        seq: 20,
        isWarDeclared: true,
        warDepth: 1,
        warBurnCount: 1,
        humanCard: c('hearts', 7),
      }).headline,
    ).toBe('WAR ON 7s!');
    expect(
      buildWarActionStatement({
        seq: 20,
        isWarDeclared: true,
        warDepth: 2,
        warBurnCount: 3,
        humanCard: c('spades', 14),
      }).headline,
    ).toBe('DOUBLE WAR!');

    // Blackjack Even Money & Decline Insurance statements
    expect(
      buildBlackjackActionStatement({
        seq: 22,
        actorSeatId: 'human',
        actorName: 'You',
        actionKind: 'EVEN_MONEY',
      }).headline,
    ).toBe('YOU TAKE EVEN MONEY');
    expect(
      buildBlackjackActionStatement({
        seq: 23,
        actorSeatId: 'human',
        actorName: 'You',
        actionKind: 'DECLINE_INSURANCE',
      }).headline,
    ).toBe('YOU DECLINE INSURANCE');

    // 8. Poker non-all-in street advance preserves action headline + street responseHeadline
    const pokerFlopCall = buildPokerActionStatement({
      seq: 21,
      actorSeatId: 'human',
      actorName: 'You',
      actionType: 'CALL',
      amountChips: 50,
      streetAdvanced: { street: 'flop', cards: [c('spades', 14), c('diamonds', 13), c('clubs', 7)] },
    });
    expect(pokerFlopCall.headline).toBe('YOU CALL $50');
    expect(pokerFlopCall.responseHeadline).toBe('FLOP: A♠ K♦ 7♣');

    // Turn & River show ONLY the single newly dealt card (never 3 stale board cards!), and 3-Bets light up crimson!
    const pokerRiverThreeBet = buildPokerActionStatement({
      seq: 24,
      actorSeatId: 'cpu-2',
      actorName: 'Cleo',
      actionType: 'RAISE',
      amountChips: 150,
      isThreeBet: true,
      streetAdvanced: {
        street: 'river',
        cards: [c('spades', 14), c('diamonds', 13), c('clubs', 7), c('hearts', 9), c('spades', 12)],
      },
    });
    expect(pokerRiverThreeBet.headline).toBe('CLEO 3-BETS TO $150!');
    expect(pokerRiverThreeBet.tone).toBe('crimson');
    expect(pokerRiverThreeBet.responseHeadline).toBe('RIVER: Q♠');
    expect(pokerRiverThreeBet.triggerDiagonalSplit).toBe(false);

    for (const spec of [gfAskAces, gfHookAsk, gfHookBust, gfCap, gfFishedYou, gfRefill, bjDoubleFlip, bjSplitHit, pokerFlopCall]) {
      expect(spec.headline.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
      expect(spec.headline).not.toMatch(BANNED_WORD_SALAD_RE);
    }
  });

  it('S4-M2: restores Go Fish 2-Up monitors on Hero bonus turn (s4c2_01b) and wires live Hearts Pass-3 & Old Maid pair statements', () => {
    // 1. Go Fish bonus turn -> selecting a target/card snaps goFishMonitor.mode back to dual_target_select
    const gf = makeController('go_fish', 103);
    const vis0 = gf.getVisualState();
    const target = vis0.rivals[0];
    const card0 = vis0.humanHand[0];
    expect(vis0.northStarTelemetry?.goFishMonitor?.mode).toBe('dual_target_select');
    gf.setGoFishTarget(target.playerId);
    gf.handleHandCardClick(card0.clickKey);
    const mid = gf.getVisualState();
    if (mid.isHumanTurn && !mid.pond.isClickable && !mid.pendingGoFishReply) {
      gf.handleRivalSeatClick(target.playerId);
    }
    // Whenever Hero has an active awaiting_ask turn again (e.g. bonus turn), tapping a rival or card immediately restores 2-Up monitors
    const afterAsk = gf.getVisualState();
    if (afterAsk.isHumanTurn && !afterAsk.pond.isClickable && !afterAsk.pendingGoFishReply) {
      gf.setGoFishTarget(afterAsk.rivals[0].playerId);
      expect(gf.getVisualState().northStarTelemetry?.goFishMonitor?.mode).toBe('dual_target_select');
    }

    // 2. Hearts Pass-3 live controller statement
    const hrt = makeController('hearts', 42);
    const hVis = hrt.getVisualState();
    if (/pass/i.test(hVis.phase)) {
      for (const hc of hVis.humanHand.slice(0, 3)) {
        hrt.handleHandCardClick(hc.clickKey ?? hc.card.id);
      }
      const passRes = hrt.handlePassEnvelopeClick();
      expect(passRes?.actionStatement?.headline).toMatch(/^(FROM [A-Z]+: |PASSED 3 CARDS (LEFT|RIGHT|ACROSS))/);
    }

    // 3. Old Maid manual pair laydown live controller statement
    const om = makeController('old_maid', 77);
    if (om.canLayOldMaidPairs() > 0) {
      const layRes = om.handleLayOldMaidPairs();
      expect(layRes?.actionStatement?.headline).toMatch(/^YOU LAY /);
      expect(layRes?.actionStatement?.headline.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
    }
  });

  it('S4-M3: emits game-context-aware silent non-verbal tells & species-calibrated hover micro-hesitations across all 8 games', () => {
    // 1. Old Maid donor honest flinch vs bluff smug (species temperament: Cleo smug vs Sunny grin)
    const omFlinch = buildSilentReactions({
      rivals: [{ playerId: 'cpu-1', mascotId: 'vesper', heartRateBpm: 92, handCount: 3 }],
      isHumanTurn: true,
      gameContext: {
        gameId: 'old_maid',
        oldMaidDonorSeatId: 'cpu-1',
        oldMaidTellMood: 'honest_flinch',
      },
      rngSeed: 123,
    });
    expect(omFlinch[0].expression).toBe('flinch');
    expect(omFlinch[0].glanceTarget).toBe('player');
    expect(omFlinch[0].hoverMicroHesitationMs).toBeGreaterThanOrEqual(220);

    const omBluffCleo = buildSilentReactions({
      rivals: [{ playerId: 'cpu-1', mascotId: 'vesper', heartRateBpm: 92 }],
      isHumanTurn: true,
      gameContext: {
        gameId: 'old_maid',
        oldMaidDonorSeatId: 'cpu-1',
        oldMaidTellMood: 'bluff_smug',
      },
      rngSeed: 123,
    });
    expect(omBluffCleo[0].expression).toBe('smug');

    // 2. Crazy Eights 1-card threat: threatening Sunny grins, other rival sweats looking at Sunny
    const c8OneCard = buildSilentReactions({
      rivals: [
        { playerId: 'cpu-1', mascotId: 'clover', heartRateBpm: 90, handCount: 1 },
        { playerId: 'cpu-2', mascotId: 'mochi', heartRateBpm: 88, handCount: 5 },
      ],
      isHumanTurn: true,
      gameContext: { gameId: 'crazy_eights', crazyOneCardSeatId: 'cpu-1' },
      rngSeed: 456,
    });
    expect(c8OneCard[0].expression).toBe('grin');
    expect(c8OneCard[1].expression).toBe('sweat');
    expect(c8OneCard[1].glanceTarget).toBe('target_rival');
    expect(c8OneCard[1].targetSeatId).toBe('cpu-1');

    // 3. Hearts Moon Threat: Cleo threatening Moon looks smug at table_pot; rival sweats looking at Cleo
    const hrtMoon = buildSilentReactions({
      rivals: [
        { playerId: 'cpu-1', mascotId: 'vesper', heartRateBpm: 95 },
        { playerId: 'cpu-2', mascotId: 'barnaby', heartRateBpm: 102 },
      ],
      isHumanTurn: true,
      gameContext: { gameId: 'hearts', heartsMoonThreatSeatId: 'cpu-1', heartsQueenLive: true },
      rngSeed: 789,
    });
    expect(hrtMoon[0].expression).toBe('smug');
    expect(hrtMoon[1].expression).toBe('sweat');
    expect(hrtMoon[1].targetSeatId).toBe('cpu-1');

    // 4. Blackjack Dealer Bust -> tablemates beam grin at table_pot
    const bjBust = buildSilentReactions({
      rivals: [{ playerId: 'cpu-1', mascotId: 'barnaby', heartRateBpm: 86 }],
      isHumanTurn: false,
      gameContext: { gameId: 'blackjack', blackjackDealerBusted: true },
      rngSeed: 999,
    });
    expect(bjBust[0].expression).toBe('grin');
    expect(bjBust[0].glanceTarget).toBe('table_pot');

    // 5. Species micro-hesitation separation: Shelldon (Rock) deliberate >= 350ms vs Jinx (Monkey) brisk <= 340ms
    const shelldonTank = buildSilentReactions({
      rivals: [{ playerId: 'cpu-1', mascotId: 'aldous', heartRateBpm: 118 }],
      isHumanTurn: false,
      isTankSpot: true,
      activeActorSeatId: 'cpu-1',
      gameContext: { gameId: 'gin_rummy', ginLowStockZone: true },
      rngSeed: 321,
    });
    const jinxTank = buildSilentReactions({
      rivals: [{ playerId: 'cpu-1', mascotId: 'rocco', heartRateBpm: 118 }],
      isHumanTurn: false,
      isTankSpot: true,
      activeActorSeatId: 'cpu-1',
      gameContext: { gameId: 'gin_rummy', ginLowStockZone: true },
      rngSeed: 321,
    });
    expect(shelldonTank[0].hoverMicroHesitationMs!).toBeGreaterThanOrEqual(350);
    expect(jinxTank[0].hoverMicroHesitationMs!).toBeLessThanOrEqual(340);
    expect(shelldonTank[0].hoverMicroHesitationMs!).toBeGreaterThan(jinxTank[0].hoverMicroHesitationMs!);
  });

  it('Wave 4.5: emits 5 non-repetitive TV Broadcast Styles, 8 Channel Identities, Triptych, Spotlight Sweat, Cutaways, Lower-Thirds & 60Hz stability across all 8 games', () => {
    // 1. Stage 8 Single Canonical TV Style Lock: all hands & retired preferences normalize cleanly to 'championship_wsop'
    let prevTelevised = selectRotatingTelevisedStyle({
      gameId: 'poker_holdem',
      handNumber: 1,
      isAllInOrFinalTwo: false,
      isTankSpot: false,
      isHotStreakOrComeback: false,
    });
    expect(prevTelevised).toBe('championship_wsop');
    for (let h = 2; h <= 5; h += 1) {
      const nextTel = selectRotatingTelevisedStyle({
        gameId: 'poker_holdem',
        handNumber: h,
        previousTelevisedStyle: prevTelevised,
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      });
      expect(nextTel).toBe('championship_wsop');
      prevTelevised = nextTel;
    }

    // Legacy preferences & invalid values all normalize cleanly to canonical 'championship_wsop'
    expect(DEFAULT_BROADCAST_PREFERENCES.broadcastStyle).toBe('championship_wsop');
    expect(getBroadcastStyle(createDefaultSaveState())).toBe('championship_wsop');
    expect(normalizeBroadcastStyle('invalid_theme')).toBe('championship_wsop');
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'go_fish',
        handNumber: 3,
        preferredBroadcastStyle: 'late_night_cinema',
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: true,
      }),
    ).toBe('championship_wsop');

    let prevStyle = selectRotatingTvBroadcastStyle({
      gameId: 'poker_holdem',
      handNumber: 1,
      isAllInOrFinalTwo: false,
      isSplitClash: false,
      isHotStreakOrComeback: false,
      isTankSpot: false,
    });
    const seenStyles = new Set([prevStyle]);
    for (let h = 2; h <= 6; h += 1) {
      const nextStyle = selectRotatingTvBroadcastStyle({
        gameId: 'poker_holdem',
        handNumber: h,
        previousHandStyle: prevStyle,
        isAllInOrFinalTwo: false,
        isSplitClash: false,
        isHotStreakOrComeback: false,
        isTankSpot: false,
      });
      expect(nextStyle).not.toBe(prevStyle);
      seenStyles.add(nextStyle);
      prevStyle = nextStyle;
    }
    expect(seenStyles.size).toBe(5);

    let prevSplit = selectNextSplitVariant(1, 'go_fish', null);
    for (let s = 2; s <= 8; s += 1) {
      const nextSplit = selectNextSplitVariant(s, 'go_fish', prevSplit);
      expect(nextSplit).not.toBe(prevSplit);
      prevSplit = nextSplit;
    }

    // 2. Dramatic multi-way All-In triggers Triptych 3-pane + Spotlight Sweat + Reaction Cutaway
    const allInTv = buildTvBroadcastDirectorSpec({
      seq: 10,
      gameId: 'poker_holdem',
      handNumber: 3,
      turnNumber: 9,
      isHumanTurn: false,
      isHandOver: false,
      isTankSpot: true,
      peakHeartRateBpm: 126,
      tableHeat01: 0.9,
      actionStatement: {
        seq: 10,
        gameId: 'poker_holdem',
        headline: 'GUS ALL-IN ($500)',
        text: 'GUS ALL-IN ($500)',
        actorSeatId: 'cpu-1',
        actorName: 'Gus',
        outcomeKind: 'bet',
        phase: 'action',
        tone: 'crimson',
        triggerDiagonalSplit: true,
        durationMs: 2100,
      },
      silentReactions: [
        { seatId: 'cpu-1', mascotId: 'barnaby', expression: 'sweat', glanceTarget: 'table_pot' },
        { seatId: 'cpu-2', mascotId: 'vesper', expression: 'flinch', glanceTarget: 'target_rival', targetSeatId: 'cpu-1' },
      ],
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 2, stackChips: 0 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 2, stackChips: 800 },
      ],
      heroStreakCount: 0,
      pokerContext: {
        street: 'river',
        isAllInRunout: true,
        potChips: 1500,
        potOddsRatioLabel: '2.5:1',
        heroChipSharePct: 42,
        contendingSeatIds: ['human', 'cpu-1', 'cpu-2'],
      },
    });
    expect(allInTv.triptychSeatIds).toEqual(['cpu-1', 'human', 'cpu-2']);
    expect(allInTv.cameraShotVariant).toBe('triptych_3pane');
    expect(allInTv.spotlightSweat?.active).toBe(true);
    expect(allInTv.spotlightSweat?.reason).toBe('poker_all_in');
    expect(allInTv.reactionCutaway?.seatId).toBe('cpu-2');
    expect(allInTv.reactionCutaway?.tag).toBe('CLEO · RATTLED');
    expect(allInTv.lowerThirdStatCard?.headline.length).toBeLessThanOrEqual(TV_LOWER_THIRD_MAX_CHARS);
    expect(allInTv.lowerThirdStat).toEqual(allInTv.lowerThirdStatCard);
    expect(allInTv.dramaMomentKind).toBe('instant_replay_worthy');
    expect(allInTv.instantReplayWorthy).toBe(true);
    expect(allInTv.matchupBumper?.matchupLine).toBe('YOU vs GUS & CLEO');
    expect(allInTv.matchupBumper!.matchupLine.length).toBeLessThanOrEqual(TV_MATCHUP_LINE_MAX_CHARS);
    expect(allInTv.momentum.tension01).toBeGreaterThanOrEqual(0.9);

    // Producer Red Alert Lock: poker_holdem NEVER emits 'wide_rare' even if isHandOpeningEstablish is true!
    const holdemNoWide = buildRecommendedCameraBeat({
      gameId: 'poker_holdem',
      tablePace: 'broadcast',
      isHumanTurn: true,
      isHandOpeningEstablish: true,
      isMidHand: false,
      isHandOver: false,
      publicDecisionTension01: 0.25,
      isRoutineForced: false,
      isTankSpot: false,
      rngSeed: 12345,
      beatSeq: 1,
    });
    expect(holdemNoWide.kind).not.toBe('wide_rare');

    // Stage 8 Single Canonical TV Style Lock: all games & venues resolve cleanly to 'championship_wsop'
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'hearts',
        worldId: 'conservatory_hearth',
        handNumber: 1,
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      }),
    ).toBe('championship_wsop');
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'poker_holdem',
        worldId: 'park_bench',
        handNumber: 1,
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      }),
    ).toBe('championship_wsop');
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'go_fish',
        worldId: 'aquarium_slate',
        handNumber: 1,
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      }),
    ).toBe('championship_wsop');
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'blackjack',
        worldId: 'velvet_club',
        handNumber: 1,
        isAllInOrFinalTwo: false,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      }),
    ).toBe('championship_wsop');

    // Go Fish miss headline includes rank clarity (`(No 7s)`) <= 38 chars;
    // Hero-asks-Rival stays off Diagonal Split so Gus's face never gets slashed during Hero's bonus turn!
    const gfMiss = buildGoFishResponseStatement({
      seq: 99,
      askerSeatId: 'human',
      askerName: 'You',
      responderSeatId: 'cpu-1',
      responderName: 'Gus',
      rank: 7,
      cardsGivenCount: 0,
    });
    expect(gfMiss.headline).toBe('GUS: "GO FISH!"');
    expect(gfMiss.headline.length).toBeLessThanOrEqual(ACTION_STATEMENT_MAX_CHARS);
    expect(gfMiss.triggerDiagonalSplit).toBe(false);

    // Stage 6 Law 2: Routine CPU-vs-CPU Go Fish response uses single clean 0° Target cut (ZERO diagonal split ping-pong!)
    const gfCpuResp = buildGoFishResponseStatement({
      seq: 100,
      askerSeatId: 'cpu-1',
      askerName: 'Gus',
      responderSeatId: 'cpu-2',
      responderName: 'Cleo',
      rank: 7,
      cardsGivenCount: 2,
    });
    expect(gfCpuResp.triggerDiagonalSplit).toBe(false);
    expect(gfCpuResp.goFishExchange?.beat).toBe('reply_hit');

    // Zero duplicate channel code / duplicate 'ODDS' tokens in lower-third stat cards (C4 c4_09 regression lock!)
    const potOddsTv = buildTvBroadcastDirectorSpec({
      seq: 101,
      gameId: 'poker_holdem',
      handNumber: 1,
      turnNumber: 3,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 92,
      tableHeat01: 0.4,
      silentReactions: [],
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 2 }],
      heroStreakCount: 0,
      pokerContext: {
        street: 'preflop',
        isAllInRunout: false,
        potChips: 50,
        potOddsRatioLabel: '2.5:1 odds',
        contendingSeatIds: ['human', 'cpu-1'],
      },
    });
    expect(potOddsTv.lowerThirdStatCard?.eyebrow).toBe('POT ANALYTICS');
    expect(potOddsTv.lowerThirdStatCard?.headline).toBe('POT ODDS 2.5:1');
    expect(potOddsTv.lowerThirdStatCard?.headline).not.toMatch(/ODDS.*ODDS/i);

    // Blackjack settlement NEVER hijacks into 3-rival triptych_3pane (Dealer vs Hero winner_spotlight_0deg!)
    // AND Vegas Dealer Bust Odds stat card fires cleanly on bust upcards (e.g. Dealer 6 -> 42%)
    const bjSettleTv = buildTvBroadcastDirectorSpec({
      seq: 102,
      gameId: 'blackjack',
      handNumber: 1,
      turnNumber: 4,
      isHumanTurn: false,
      isHandOver: true,
      isTankSpot: false,
      peakHeartRateBpm: 95,
      tableHeat01: 0.6,
      silentReactions: [],
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 0 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 0 },
      ],
      heroStreakCount: 0,
      blackjackContext: {
        isDealerPeek: false,
        isDealerReveal: false,
        dealerUpcardIsTenOrAce: false,
        dealerUpcardLabel: '6',
        dealerBustPct: 42.08,
        heroTotal: 19,
        heroIsSoft: false,
        heroHandsCount: 1,
      },
    });
    expect(bjSettleTv.triptychSeatIds).toBeNull();
    expect(bjSettleTv.cameraShotVariant).toBe('winner_spotlight_0deg');
    expect(bjSettleTv.lowerThirdStatCard?.headline).toBe('DEALER 6 UP · 42% BUST ODDS');

    // C5-GP-BUG-01 lock: Blackjack matchupBumper MUST spotlight the House Dealer (NEVER tablemates "GUS vs CLEO" / "GUS LEADS 1–0")!
    const bjDealerBumperH1 = buildTvBroadcastDirectorSpec({
      seq: 103,
      gameId: 'blackjack',
      worldId: 'velvet_club',
      handNumber: 1,
      turnNumber: 0,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 92,
      tableHeat01: 0.4,
      silentReactions: [],
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 0 },
        { playerId: 'dealer', name: 'Hector', mascotId: 'bramwell', handCount: 2 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 0 },
      ],
      heroStreakCount: 0,
    });
    expect(bjDealerBumperH1.matchupBumper?.matchupLine).toBe('YOU vs DEALER HECTOR');
    expect(bjDealerBumperH1.matchupBumper?.featuredRivalArchetype).toBe('DEALER HECTOR · HOUSE');

    const bjDealerBumperH2 = buildTvBroadcastDirectorSpec({
      seq: 104,
      gameId: 'blackjack',
      worldId: 'velvet_club',
      handNumber: 2,
      turnNumber: 0,
      isOpeningTurnOfHand: true,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 94,
      tableHeat01: 0.45,
      silentReactions: [],
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 0 },
        { playerId: 'dealer', name: 'Hector', mascotId: 'bramwell', handCount: 2 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 0 },
      ],
      heroStreakCount: 0,
      heroWinsInSession: 0,
      rivalWinsInSession: 1,
    });
    expect(bjDealerBumperH2.matchupBumper?.matchupLine).toBe('REVENGE SPOT · DEALER HECTOR LEADS 1–0');
    expect(bjDealerBumperH2.matchupBumper?.matchupLine).not.toMatch(/GUS|CLEO/i);

    // C5-GP-BUG-03 lock: Early-hand Old Maid (21 cards left) shows DECK TRACKER, NOT a premature BPM PRESSURE SPIKE!
    const omEarlyTv = buildTvBroadcastDirectorSpec({
      seq: 105,
      gameId: 'old_maid',
      worldId: 'aquarium_slate',
      handNumber: 1,
      turnNumber: 3,
      isHumanTurn: false,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 118,
      tableHeat01: 0.55,
      silentReactions: [],
      rivals: [
        { playerId: 'cpu-1', name: 'Camille', mascotId: 'chameleon', handCount: 9 },
        { playerId: 'cpu-2', name: 'Gus', mascotId: 'barnaby', handCount: 7 },
      ],
      heroStreakCount: 0,
      oldMaidContext: {
        isFinalTwo: false,
        hasActiveTell: false,
        totalCardsRemaining: 21,
      },
    });
    expect(omEarlyTv.lowerThirdStatCard?.eyebrow).toBe('DECK TRACKER');
    expect(omEarlyTv.lowerThirdStatCard?.headline).toBe('21 CARDS LEFT · 1 OLD MAID LIVE');

    // 3. Live MultiGameController streams 1:1 tvBroadcastDirector, matchupBumper, style override & 60Hz seq stability across ALL 8 games
    const allGames: readonly GameId[] = [
      'poker_holdem',
      'blackjack',
      'go_fish',
      'classic_war',
      'old_maid',
      'hearts',
      'gin_rummy',
      'crazy_eights',
    ];
    for (const gameId of allGames) {
      const ctrl = makeController(gameId, 777);
      const vis1 = ctrl.getVisualState();
      const vis2 = ctrl.getVisualState();
      expect(vis1.tvBroadcastDirector).toBeTruthy();
      expect(vis1.tvBroadcastDirector).toEqual(vis1.northStarTelemetry?.tvBroadcastDirector);
      expect(vis1.tvBroadcastDirector!.channel.code).toBe(TV_CHANNEL_IDENTITIES[gameId].code);
      expect(vis1.tvBroadcastDirector!.networkBugLabel.length).toBeLessThanOrEqual(24);
      // 60Hz stability: identical seq across back-to-back reads without mutation!
      expect(vis2.tvBroadcastDirector!.seq).toBe(vis1.tvBroadcastDirector!.seq);
      // Mirrored cleanly onto recommendedCameraBeat
      expect(vis1.northStarTelemetry?.recommendedCameraBeat?.televisedStyle).toBe(
        vis1.tvBroadcastDirector!.televisedStyle,
      );
      expect(vis1.northStarTelemetry?.recommendedCameraBeat?.broadcastStyle).toBe(
        vis1.tvBroadcastDirector!.broadcastStyle,
      );
      expect(vis1.northStarTelemetry?.recommendedCameraBeat?.cameraShotVariant).toBe(
        vis1.tvBroadcastDirector!.cameraShotVariant,
      );
      expect(vis1.tvBroadcastDirector!.matchupBumper?.networkTitle).toBe('AQUARIUM INVITATIONAL');
      // Hand-1 Matchup Bumper MUST open cleanly across ALL 8 live games (C4 marathon_report regression lock!)
      expect(
        vis1.tvBroadcastDirector!.matchupBumper?.showOnMatchOpen,
        `${gameId} must open Hand 1 with matchupBumper.showOnMatchOpen = true`,
      ).toBe(true);
      // Stage 8 Single Canonical TV Style Lock: any override normalizes to canonical 'championship_wsop'
      ctrl.setBroadcastStylePreference('late_night_cinema');
      const visLocked = ctrl.getVisualState();
      expect(visLocked.tvBroadcastDirector!.televisedStyle).toBe('championship_wsop');
      expect(visLocked.tvBroadcastDirector!.seq).toBeGreaterThan(vis1.tvBroadcastDirector!.seq);
      ctrl.setBroadcastStylePreference('auto');
      if (vis1.tvBroadcastDirector!.lowerThirdStatCard) {
        expect(vis1.tvBroadcastDirector!.lowerThirdStatCard.headline.length).toBeLessThanOrEqual(
          TV_LOWER_THIRD_MAX_CHARS,
        );
        expect(vis1.tvBroadcastDirector!.lowerThirdStatCard.headline).not.toMatch(BANNED_WORD_SALAD_RE);
      }
      if (vis1.tvBroadcastDirector!.matchupBumper) {
        expect(vis1.tvBroadcastDirector!.matchupBumper.matchupLine.length).toBeLessThanOrEqual(
          TV_MATCHUP_LINE_MAX_CHARS,
        );
      }
    }

    // 4. Verify ZERO ghost union members: isMatchPoint, comebackAlert, rivalryFeud, and Hand-2+ dynamic rematch bumper ALL fire!
    const matchPointTv = buildTvBroadcastDirectorSpec({
      seq: 20,
      gameId: 'classic_war',
      worldId: 'park_bench',
      handNumber: 2,
      turnNumber: 0,
      isHumanTurn: true,
      isHandOver: false,
      isMatchPoint: true,
      isTankSpot: false,
      peakHeartRateBpm: 118,
      tableHeat01: 0.85,
      silentReactions: [],
      rivals: [{ playerId: 'cpu-1', name: 'Hector', mascotId: 'bramwell', handCount: 8 }],
      heroStreakCount: 2,
      heroWinsInSession: 1,
      rivalWinsInSession: 1,
      comebackAlert: { label: 'WAR RALLY · YOU CLAW BACK TO 28' },
      rivalryFeud: { seatId: 'cpu-1', name: 'Hector', hits: 3 },
      warContext: { warDepth: 0, humanCards: 44, rivalCards: 8, isRoyalClash: true },
    });
    expect(matchPointTv.dramaMomentKind).toBe('match_point');
    expect(matchPointTv.matchupBumper?.matchupLine).toBe('RUBBER MATCH · TIED 1–1 vs HECTOR');
    expect(matchPointTv.matchupBumper?.showOnMatchOpen).toBe(true);
    expect(matchPointTv.lowerThirdStatCard?.kind).toBe('comeback_alert');
    expect(matchPointTv.spotlightSweat?.reason).toBe('war_royal_clash');

    const feudTv = buildTvBroadcastDirectorSpec({
      seq: 21,
      gameId: 'go_fish',
      worldId: 'aquarium_slate',
      handNumber: 2,
      turnNumber: 4,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 94,
      tableHeat01: 0.55,
      silentReactions: [],
      rivals: [{ playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 5 }],
      heroStreakCount: 0,
      heroWinsInSession: 0,
      rivalWinsInSession: 2,
      rivalryFeud: { seatId: 'cpu-1', name: 'Gus', hits: 2 },
    });
    expect(feudTv.lowerThirdStatCard?.kind).toBe('rivalry_feud');
    expect(feudTv.lowerThirdStatCard?.headline).toBe('GUS HIT YOU 2× THIS SESSION');
    expect(feudTv.matchupBumper?.matchupLine).toBe('REVENGE SPOT · GUS LEADS 2–0');

    // 5. Graphics #1 Challenge: Verify real 8-game multi-turn gameplay exercises distinct shot variants & styles early (NOT buried behind 1-in-20 states!)
    const globalShotsSeen = new Set<string>();
    const globalStylesSeen = new Set<string>();
    for (const gameId of allGames) {
      const ctrl = makeController(gameId, 909);
      for (let step = 0; step < 18; step += 1) {
        const vis = ctrl.getVisualState();
        const tv = vis.tvBroadcastDirector;
        if (tv) {
          globalShotsSeen.add(tv.cameraShotVariant);
          globalStylesSeen.add(tv.televisedStyle);
        }
        if (vis.phase === 'hand_over' || vis.phase === 'match_over') break;
        if (vis.isHumanTurn) {
          if (!advanceHumanAction(ctrl, gameId)) break;
        } else {
          ctrl.stepCpuTurn({ splitLiveBeats: true });
        }
      }
    }
    // Stage 8 Single Canonical TV Style Lock: unified heirloom broadcast look across all 8 games
    expect([...globalStylesSeen]).toEqual(['championship_wsop']);
    expect(globalShotsSeen.size).toBeGreaterThanOrEqual(5);

    // 6. C5/C6 live controller regression locks:
    // (a) Live Blackjack Hand 1 bumper names the House Dealer (NEVER tablemates "GUS vs CLEO")!
    const liveBj = makeController('blackjack', 2026);
    const bjVis0 = liveBj.getVisualState();
    expect(bjVis0.tvBroadcastDirector?.matchupBumper?.matchupLine).toMatch(/^YOU vs DEALER /);
    expect(bjVis0.tvBroadcastDirector?.matchupBumper?.matchupLine).not.toMatch(/GUS|CLEO/i);
    // (b) Live Hold'em Hand 1 routine preflop/flop play NEVER triggers a false RIVALRY FEUD ("2× THIS SESSION")!
    const livePk = makeController('poker_holdem', 2026);
    for (let i = 0; i < 6; i += 1) {
      const pv = livePk.getVisualState();
      if (pv.phase === 'hand_over' || pv.phase === 'match_over') break;
      expect(pv.tvBroadcastDirector?.lowerThirdStatCard?.kind).not.toBe('rivalry_feud');
      if (pv.isHumanTurn) {
        if (!advanceHumanAction(livePk, 'poker_holdem')) break;
      } else {
        livePk.stepCpuTurn({ splitLiveBeats: true });
      }
    }
    // (c) Live Go Fish Club Trio Ready prompt guides Hero cleanly the moment Hero holds a 3-of-a-kind,
    // AND Classic 3-of-4 prompts "3 OF 4! Ask ... for the final 3 to finish a Book!"
    const liveGfClub = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'club',
        worldId: 'aquarium_slate',
        deckId: 'royal_linen',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        interactiveTableMode: true,
        seed: 303,
      },
      'Matt',
    );
    const gfClubInternal = (liveGfClub as unknown as { goFishSession: { getState: () => { players: Array<{ hand: Card[] }> } } }).goFishSession.getState();
    gfClubInternal.players[0].hand = [
      { id: 'clubs-3', suit: 'clubs', rank: 3 },
      { id: 'spades-3', suit: 'spades', rank: 3 },
      { id: 'hearts-3', suit: 'hearts', rank: 3 },
      { id: 'clubs-9', suit: 'clubs', rank: 9 },
      { id: 'spades-13', suit: 'spades', rank: 13 },
    ];
    expect(liveGfClub.getVisualState().diegeticPrompt).toMatch(/TRIO READY.*3s/i);

    const liveGfClassic = makeController('go_fish', 304);
    const gfClassicInternal = (liveGfClassic as unknown as { goFishSession: { getState: () => { players: Array<{ hand: Card[] }> } } }).goFishSession.getState();
    gfClassicInternal.players[0].hand = [
      { id: 'clubs-3', suit: 'clubs', rank: 3 },
      { id: 'spades-3', suit: 'spades', rank: 3 },
      { id: 'hearts-3', suit: 'hearts', rank: 3 },
      { id: 'clubs-9', suit: 'clubs', rank: 9 },
      { id: 'spades-13', suit: 'spades', rank: 13 },
    ];
    expect(liveGfClassic.getVisualState().diegeticPrompt).toMatch(/3 OF 4!.*final 3/i);

    // (f) Zero back-to-back repeated Lower-Third Stat Cards across consecutive turns (multi-fact slot rotation!)
    const gfStat1 = buildTvBroadcastDirectorSpec({
      seq: 201,
      gameId: 'go_fish',
      worldId: 'aquarium_slate',
      handNumber: 1,
      turnNumber: 2,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 90,
      tableHeat01: 0.35,
      silentReactions: [],
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 4 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 5 },
      ],
      heroStreakCount: 0,
      goFishContext: {
        oceanCount: 37,
        isHookArmed: false,
        isDualMonitorMode: true,
        heroBooks: 0,
        totalBooks: 0,
        lowestRivalName: 'Gus',
        lowestRivalCards: 4,
      },
    });
    const slot1 = gfStat1.lowerThirdStatCard!.id.replace(/^lt-\d+-/, '');
    const gfStat2 = buildTvBroadcastDirectorSpec({
      seq: 202,
      gameId: 'go_fish',
      worldId: 'aquarium_slate',
      handNumber: 1,
      turnNumber: 2,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 92,
      tableHeat01: 0.4,
      silentReactions: [],
      recentStatCardSlots: [slot1],
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 4 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 5 },
      ],
      heroStreakCount: 0,
      goFishContext: {
        oceanCount: 37,
        isHookArmed: false,
        isDualMonitorMode: true,
        heroBooks: 0,
        totalBooks: 0,
        lowestRivalName: 'Gus',
        lowestRivalCards: 4,
      },
    });
    expect(gfStat2.lowerThirdStatCard?.headline).not.toBe(gfStat1.lowerThirdStatCard?.headline);
    expect(gfStat2.lowerThirdStatCard?.eyebrow).toBe('HAND WATCH');

    // (g) Exec Driver C5 catch lock: Natural Blackjack mid-turn (`isHandOver: false`, tablemates still acting)
    // NEVER flashes `• INSTANT REPLAY` prematurely — only once `isHandOver: true`!
    const bjMidTurnNatural = buildTvBroadcastDirectorSpec({
      seq: 205,
      gameId: 'blackjack',
      worldId: 'velvet_club',
      handNumber: 1,
      turnNumber: 2,
      isHumanTurn: false,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 98,
      tableHeat01: 0.65,
      silentReactions: [],
      rivals: [
        { playerId: 'cpu-1', name: 'Hank', mascotId: 'mochi', handCount: 0 },
        { playerId: 'cpu-2', name: 'Hector', mascotId: 'bramwell', handCount: 0 },
      ],
      heroStreakCount: 0,
      blackjackContext: {
        dealerName: 'Cleo',
        isDealerPeek: false,
        isDealerReveal: false,
        dealerUpcardIsTenOrAce: false,
        heroTotal: 21,
        heroIsSoft: true,
        heroHandsCount: 1,
        isNaturalBlackjack: true,
      },
    });
    expect(bjMidTurnNatural.instantReplayWorthy).toBe(false);
    expect(bjMidTurnNatural.dramaMomentKind).not.toBe('instant_replay_worthy');

    const bjSettledNatural = buildTvBroadcastDirectorSpec({
      seq: 206,
      gameId: 'blackjack',
      worldId: 'velvet_club',
      handNumber: 1,
      turnNumber: 5,
      isHumanTurn: false,
      isHandOver: true,
      isTankSpot: false,
      peakHeartRateBpm: 102,
      tableHeat01: 0.85,
      silentReactions: [],
      rivals: [
        { playerId: 'cpu-1', name: 'Hank', mascotId: 'mochi', handCount: 0 },
        { playerId: 'cpu-2', name: 'Hector', mascotId: 'bramwell', handCount: 0 },
      ],
      heroStreakCount: 1,
      blackjackContext: {
        dealerName: 'Cleo',
        isDealerPeek: false,
        isDealerReveal: false,
        dealerUpcardIsTenOrAce: false,
        heroTotal: 21,
        heroIsSoft: true,
        heroHandsCount: 1,
        isNaturalBlackjack: true,
      },
    });
    expect(bjSettledNatural.instantReplayWorthy).toBe(true);
    expect(bjSettledNatural.dramaMomentKind).toBe('instant_replay_worthy');

    // (d) Live Blackjack Insurance break-even ($0 net on single hand) NEVER mislabels as "SPLIT EVEN"!
    const liveBjIns = makeController('blackjack', 2027);
    const bjInternal = (liveBjIns as unknown as { blackjackState: Record<string, unknown> }).blackjackState;
    bjInternal.phase = 'hand_over';
    bjInternal.dealerHoleRevealed = true;
    bjInternal.dealerCards = [
      { id: 'spades-14', suit: 'spades', rank: 14 },
      { id: 'hearts-13', suit: 'hearts', rank: 13 },
    ];
    bjInternal.humanInsuranceNetPayoutChips = 25;
    bjInternal.humanHands = [
      {
        handIndex: 0,
        cards: [
          { id: 'diamonds-9', suit: 'diamonds', rank: 9 },
          { id: 'clubs-10', suit: 'clubs', rank: 10 },
        ],
        betChips: 25,
        total: 19,
        isSoft: false,
        isFromSplit: false,
        outcome: 'loss',
        netPayoutChips: -25,
      },
    ];
    const bjInsSummary = liveBjIns.getPostHandSummary();
    expect(bjInsSummary.handOutcome?.headline).toBe('INSURANCE SAVED — $0 NET');
    expect(bjInsSummary.handOutcome?.reasonLine).toContain('Insurance paid 2:1');
    expect(bjInsSummary.handOutcome?.headline).not.toMatch(/SPLIT EVEN/i);

    // (e) Stage 8 Unified Look Lock: Blackjack Hand 1 resolves cleanly to canonical championship_wsop
    expect(
      selectRotatingTelevisedStyle({
        gameId: 'blackjack',
        worldId: 'park_bench',
        handNumber: 1,
        isAllInOrFinalTwo: true,
        isTankSpot: false,
        isHotStreakOrComeback: false,
      }),
    ).toBe('championship_wsop');

    // (h) Old Maid post-lay 51-card strict zero-duplicate invariant (humanHand ∩ tableStacks === ∅)
    const omClean = makeController('old_maid', 608);
    if (omClean.canLayOldMaidPairs() > 0) {
      omClean.handleLayOldMaidPairs();
    }
    const omVisAfterLay = omClean.getVisualState();
    const handIds = new Set(omVisAfterLay.humanHand.map((h) => h.card.id));
    const stackIds = new Set(omVisAfterLay.tableStacks.flatMap((s) => s.cards.map((c) => c.id)));
    for (const hid of handIds) {
      expect(stackIds.has(hid), `Duplicate Old Maid card ${hid} found in both hand & tableStacks!`).toBe(false);
    }

    // (i) Authentic Hearts rule guard: J♦ NEVER claims `(-10)` in Classic Hearts, ONLY in `jack_diamonds` variant!
    const classicJD = buildHeartsActionStatement({
      seq: 210,
      actorSeatId: 'human',
      actorName: 'You',
      card: { id: 'diamonds-11', suit: 'diamonds', rank: 11 },
      isJackDiamondsVariant: false,
    });
    expect(classicJD.headline).toBe('YOU PLAY J♦');
    expect(classicJD.triggerDiagonalSplit).toBe(false);
    const variantJD = buildHeartsActionStatement({
      seq: 211,
      actorSeatId: 'human',
      actorName: 'You',
      card: { id: 'diamonds-11', suit: 'diamonds', rank: 11 },
      isJackDiamondsVariant: true,
    });
    expect(variantJD.headline).toBe('YOU PLAY J♦ (-10)');
    expect(variantJD.triggerDiagonalSplit).toBe(false);

    // (j) Authentic Vegas Basic Strategy math: Even Money on 6:5 takes 1:1 (1.00 > 0.831 EV), on 3:2 declines!
    const bj65 = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_6to5',
        worldId: 'velvet_club',
        deckId: 'royal_linen',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 4444,
      },
      'Matt',
    );
    const bj65State = (bj65 as unknown as { blackjackState: Record<string, unknown> }).blackjackState;
    (bj65State.config as Record<string, unknown>).payoutRatio = '6:5';
    bj65State.phase = 'insurance_offer';
    bj65State.activeActorId = 'human';
    bj65State.humanHands = [
      {
        handIndex: 0,
        cards: [
          { id: 'spades-14', suit: 'spades', rank: 14 },
          { id: 'hearts-13', suit: 'hearts', rank: 13 },
        ],
        betChips: 25,
        total: 21,
        isSoft: true,
        isNaturalBlackjack: true,
        isFromSplit: false,
      },
    ];
    // Stage 7 [BUG-S7-06]: Authentic Vegas rules forbid Even Money on 6:5 tables (`canTakeEvenMoney === false`),
    // so Coach MUST recommend legal `Decline Insurance` on 6:5 and `Decline Even Money` on 3:2!
    expect(bj65.requestStructuredHint().recommendedLabel).toMatch(/Decline Insurance/i);
    (bj65State.config as Record<string, unknown>).payoutRatio = '3:2';
    expect(bj65.requestStructuredHint().recommendedLabel).toMatch(/Decline Even Money/i);

    // (k) C6 live-caught regression lock: Blackjack Hand 0 (betting) -> Hand 1 (dealt) MUST stay on
    // `late_night_cinema` (NEVER rotated into Poker `championship_wsop` by handNum 0 -> 1!), and across
    // hands 1..6 Blackjack rotates Noir/Grand Slam/Showtime without ever wearing WSOP.
    const bjH0ToH1 = new MultiGameController(
      {
        gameId: 'blackjack',
        variantId: 'vegas_3to2',
        worldId: 'velvet_club',
        deckId: 'royal_linen',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 7070,
      },
      'Matt',
    );
    const bjPreDealStyle = bjH0ToH1.getVisualState().tvBroadcastDirector?.televisedStyle;
    expect(bjPreDealStyle).toBe('championship_wsop');
    bjH0ToH1.blackjackDeal(25);
    const bjH1DealtStyle = bjH0ToH1.getVisualState().tvBroadcastDirector?.televisedStyle;
    expect(bjH1DealtStyle).toBe('championship_wsop');
    for (let h = 1; h <= 6; h += 1) {
      expect(
        selectRotatingTelevisedStyle({
          gameId: 'blackjack',
          worldId: 'velvet_club',
          handNumber: h,
          isAllInOrFinalTwo: false,
          isTankSpot: false,
          isHotStreakOrComeback: false,
        }),
      ).toBe('championship_wsop');
    }

    // (l) C6 live-caught regression lock: LRU Lower-Third rotation NEVER repeats recentSlotOrder[0]
    // back-to-back even when all candidates have been visited!
    const gfStat3 = buildTvBroadcastDirectorSpec({
      seq: 203,
      gameId: 'go_fish',
      worldId: 'aquarium_slate',
      handNumber: 1,
      turnNumber: 3,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 94,
      tableHeat01: 0.42,
      silentReactions: [],
      recentStatCardSlots: ['gflow', 'gfstat', 'gftable'],
      rivals: [
        { playerId: 'cpu-1', name: 'Gus', mascotId: 'barnaby', handCount: 4 },
        { playerId: 'cpu-2', name: 'Cleo', mascotId: 'vesper', handCount: 5 },
      ],
      heroStreakCount: 0,
      goFishContext: {
        oceanCount: 37,
        isHookArmed: false,
        isDualMonitorMode: true,
        heroBooks: 0,
        totalBooks: 0,
        heroCards: 6,
        lowestRivalName: 'Gus',
        lowestRivalCards: 4,
      },
    });
    const slot3 = gfStat3.lowerThirdStatCard!.id.replace(/^lt-\d+-/, '');
    expect(slot3).not.toBe('gflow');
    expect(slot3).toBe('gftable');

    // (m) BUG-S4-C6-06 + Second-person grammar lock: TV Lower-Thirds NEVER emit "YOU LEADS" / "YOU TAKES" / "YOU HAS"!
    const heartsYouLead = buildTvBroadcastDirectorSpec({
      seq: 220,
      gameId: 'hearts',
      worldId: 'conservatory_hearth',
      handNumber: 2,
      turnNumber: 3,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 88,
      tableHeat01: 0.35,
      silentReactions: [],
      recentStatCardSlots: ['hrts', 'hpass'],
      rivals: [
        { playerId: 'cpu-1', name: 'Beau', mascotId: 'peacock', handCount: 11 },
        { playerId: 'cpu-2', name: 'Glimmer', mascotId: 'pip', handCount: 11 },
        { playerId: 'cpu-3', name: 'Gus', mascotId: 'barnaby', handCount: 11 },
      ],
      heroStreakCount: 0,
      heartsContext: {
        heartsBroken: false,
        queenSpadesLive: true,
        spadesRemainingUnseen: 9,
        trickNumber: 3,
        lowestScoreName: 'You',
        lowestScorePts: 0,
      },
    });
    expect(heartsYouLead.lowerThirdStatCard?.headline).toBe('YOU LEAD · 0 PTS');
    expect(heartsYouLead.lowerThirdStatCard?.headline).not.toMatch(/\bYOU\s+(LEADS|TAKES|HAS|WINS)\b/);

    const leadChangeYou = buildTvBroadcastDirectorSpec({
      seq: 221,
      gameId: 'classic_war',
      worldId: 'park_bench',
      handNumber: 1,
      turnNumber: 4,
      isHumanTurn: true,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 90,
      tableHeat01: 0.5,
      silentReactions: [],
      rivals: [{ playerId: 'cpu-1', name: 'Hector', mascotId: 'bramwell', handCount: 24 }],
      heroStreakCount: 0,
      leadChangedThisTurn: true,
      leaderName: 'You',
      warContext: { warDepth: 0, humanCards: 28, rivalCards: 24, isRoyalClash: false },
    });
    expect(leadChangeYou.lowerThirdStatCard?.headline).toBe('YOU TAKE THE TABLE LEAD');

    // (n) Smart Dramatic 3-Pane WebGL2 Triptych Director + Climax Lower-Thirds:
    // Promotes the ACTUAL Moon Shooter (`cpu-3`) into triptychSeatIds[0] ahead of passive seats AND
    // fires Danger Zone Q♠ (`<= 5` Spades), Gin Wall Countdown & Crazy Eights Deadlock Tie ceremony!
    const heartsDramaticTriptych = buildTvBroadcastDirectorSpec({
      seq: 222,
      gameId: 'hearts',
      worldId: 'conservatory_hearth',
      handNumber: 1,
      turnNumber: 9,
      isHumanTurn: false,
      isHandOver: false,
      isTankSpot: false,
      peakHeartRateBpm: 112,
      tableHeat01: 0.85,
      silentReactions: [],
      recentStatCardSlots: ['hmoon'],
      rivals: [
        { playerId: 'cpu-1', name: 'Beau', mascotId: 'peacock', handCount: 4 },
        { playerId: 'cpu-2', name: 'Glimmer', mascotId: 'pip', handCount: 4 },
        { playerId: 'cpu-3', name: 'Gus', mascotId: 'barnaby', handCount: 4 },
      ],
      heroStreakCount: 0,
      heartsContext: {
        heartsBroken: true,
        queenSpadesLive: true,
        spadesRemainingUnseen: 4,
        moonThreatSeatId: 'cpu-3',
        moonThreatName: 'Gus',
        trickNumber: 9,
      },
    });
    expect(heartsDramaticTriptych.triptychSeatIds).toEqual(['cpu-3', 'human', 'cpu-1']);
    expect(heartsDramaticTriptych.lowerThirdStatCard?.headline).toBe('Q♠ IN LAST 4 SPADES!');

    const c8Deadlock = makeController('crazy_eights', 509);
    const c8Internal = (c8Deadlock as unknown as { crazyState: Record<string, unknown> }).crazyState;
    c8Internal.phase = 'hand_over';
    c8Internal.headline = 'Hand 1 Blocked — Draw (0 pts)';
    c8Internal.detail = 'Tied at 12 penalty pts — no points awarded; deal advances cleanly.';
    (c8Internal.history as Array<Record<string, unknown>>).push({
      seq: 99,
      actorId: 'human',
      actorName: 'You',
      kind: 'hand_win',
      count: 0,
      message: 'Hand 1 Blocked — Draw (0 pts)',
    });
    const c8Summary = c8Deadlock.getPostHandSummary();
    expect(c8Summary.handOutcome?.heroOutcome).toBe('push');
    expect(c8Summary.handOutcome?.headline).toBe('DEADLOCK TIE — 0 PTS');

    // (o) Exec Driver C7 catch lock: 6-Max Hold'em Hand-1 Matchup Bumper stays alive across early UTG/MP CPU folds
    // until Hero gets their first Preflop action (never prematurely cleared at 700ms by CPU Turn 1)!
    const pk6Max = new MultiGameController(
      {
        gameId: 'poker_holdem',
        variantId: 'no_limit_club',
        worldId: 'park_bench',
        deckId: 'royal_linen',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'aldous'],
        difficulty: 'club',
        targetMode: 'standard',
        seed: 810,
      },
      'Matt',
    );
    let pkGuard = 0;
    while (!pk6Max.getVisualState().isHumanTurn && pkGuard < 6) {
      pk6Max.stepCpuTurn({ splitLiveBeats: true });
      pkGuard += 1;
    }
    const pk6HeroFirst = pk6Max.getVisualState();
    expect(pk6HeroFirst.tvBroadcastDirector?.matchupBumper?.showOnMatchOpen).toBe(true);

    // (p) Source-level Gin Rummy "YOU WIN" vs "CLEO WINS" grammar lock:
    const youBigGin = buildGinRummyActionStatement({
      seq: 223,
      actorSeatId: 'human',
      actorName: 'You',
      actionKind: 'BIG_GIN',
    });
    const youGin = buildGinRummyActionStatement({
      seq: 224,
      actorSeatId: 'human',
      actorName: 'You',
      actionKind: 'GIN',
    });
    const cleoGin = buildGinRummyActionStatement({
      seq: 225,
      actorSeatId: 'cpu-1',
      actorName: 'Cleo',
      actorMascotId: 'vesper',
      actionKind: 'GIN',
    });
    expect(youBigGin.headline).toBe('BIG GIN! YOU WIN');
    expect(youGin.headline).toBe('GIN! YOU WIN');
    expect(cleoGin.headline).toBe('GIN! CLEO WINS');

    // (q) Stage 9 Rock-Steady Hold'em Law: Routine flop raise stays locked on Studio Monitors (`allowCameraCut: false`,
    // `rockSteadyStage: true`), while genuine showpiece Split-Duels (e.g. Old Maid Final-2 / War Clash) anchor
    // `actorSeatId` to `leftSeatId` and `reactionSeatId` to `rightSeatId` with zero pane inversions!
    const flopClashBeat = buildRecommendedCameraBeat({
      gameId: 'poker_holdem',
      beatSeq: 91,
      isHumanTurn: false,
      isHandOver: false,
      isHandOpeningEstablish: false,
      isMidHand: true,
      activeActorSeatId: 'cpu-2',
      reactionSeatId: 'cpu-1',
      actionStatement: buildPokerActionStatement({
        seq: 91,
        actorSeatId: 'cpu-1',
        actorName: 'Gus',
        actorMascotId: 'barnaby',
        action: 'BET',
        amountChips: 80,
      }),
      splitDuelContext: {
        leftSeatId: 'cpu-1',
        rightSeatId: 'cpu-2',
        leftLabel: 'GUS · BET $80',
        rightLabel: 'CLEO · TO CALL $80',
        badgeText: 'FLOP CLASH',
        headline: 'POT $180 · CLEO TO ACT',
        triggerKind: 'poker_big_bet',
      },
      reason: 'poker_raise_faceoff',
    });
    expect(flopClashBeat.kind).toBe('iso_actor_0deg');
    expect(flopClashBeat.allowCameraCut).toBe(false);
    expect(flopClashBeat.rockSteadyStage).toBe(true);

    const climaxSplitBeat = buildRecommendedCameraBeat({
      gameId: 'hearts',
      beatSeq: 92,
      isHumanTurn: false,
      isHandOver: false,
      isHandOpeningEstablish: false,
      isMidHand: true,
      activeActorSeatId: 'cpu-2',
      reactionSeatId: 'cpu-1',
      splitDuelContext: {
        leftSeatId: 'cpu-1',
        rightSeatId: 'cpu-2',
        leftLabel: 'GUS · Q♠',
        rightLabel: 'CLEO',
        badgeText: 'QUEEN DROP',
        headline: 'GUS DUMPS Q♠ ON CLEO',
        triggerKind: 'hearts_qspade',
      },
      reason: 'hearts_shoot_the_moon_climax',
    });
    expect(climaxSplitBeat.kind).toBe('split_duel');
    expect(climaxSplitBeat.actorSeatId).toBe('cpu-1');
    expect(climaxSplitBeat.reactionSeatId).toBe('cpu-2');
  });
});
