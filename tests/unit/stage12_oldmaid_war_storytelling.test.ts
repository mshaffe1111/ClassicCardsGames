import { describe, expect, it } from 'vitest';
import { BEGINNER_RULEBOOK_CHAPTERS } from '../../src/core/catalog';
import type { GameId, MascotId } from '../../src/core/types';
import {
  buildOldMaidActionStatement,
  buildSilentReactions,
  buildWarActionStatement,
} from '../../src/games/ActionStatementEngine';
import {
  buildOldMaidFinalDrawTelemetry,
  buildRecommendedCameraBeat,
} from '../../src/games/BroadcastTelemetryEngine';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  createDefaultSaveState,
  getCareerSnapshot,
  recordMatchCareerPayout,
} from '../../src/storage/saveStore';

const ALL_10_MASCOTS: readonly MascotId[] = [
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

const ALL_8_GAMES: readonly GameId[] = [
  'classic_war',
  'go_fish',
  'old_maid',
  'crazy_eights',
  'gin_rummy',
  'hearts',
  'poker_holdem',
  'blackjack',
];

describe('Stage 12 — Rock-Steady Old Maid (2-4P) + Classic War (2P) + Cross-Game P0 Closures', () => {
  it('1. Old Maid (2P/3P/4P): rock-steady 0% wide_rare, OLD MAID channel, zero ghost cards on SAFE seats, non-pair CPU statements & Plate 06 <=32ch tells', () => {
    const ctrl4 = new MultiGameController({
      gameId: 'old_maid',
      variantId: 'tell_hunter',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'mochi'],
      difficulty: 'club',
      seed: 20261241,
    });

    const vis0 = ctrl4.getVisualState();
    expect(vis0.oldMaidHud).toBeTruthy();
    expect(vis0.oldMaidHud?.mode).toBe('tell_hunter');
    expect(vis0.oldMaidHud?.stakesLabel).toBe('OLD MAID · TELL HUNTER');
    expect(vis0.oldMaidHud?.oldMaidCardBadge).toBe('Q♠');
    expect(vis0.tvBroadcastDirector?.channel.code).toBe('OLD MAID');
    expect(vis0.tvBroadcastDirector?.channel.code).not.toBe('OMTV');
    expect(vis0.tvBroadcastDirector?.matchupBumper.stakesBadge).toBe('OLD MAID · TELL HUNTER');
    expect(vis0.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('wide_rare');

    let sawCpuNoPairStatement = false;
    let sawSafeSeatZeroCards = false;
    let sawRoutineRockSteady = false;
    let guard = 0;
    while (!ctrl4.isRoundOrMatchOver() && guard < 240) {
      guard += 1;
      const v = ctrl4.getVisualState();
      const beat = v.northStarTelemetry?.recommendedCameraBeat;
      expect(beat?.kind).not.toBe('wide_rare');
      if (v.oldMaidHud && v.oldMaidHud.phase === 'drawing') {
        expect(v.oldMaidHud.rockSteadyStage).toBe(true);
        sawRoutineRockSteady = true;
      }
      // Hard invariant: SAFE seats ALWAYS have handCount === 0 on both rivals[] and seatSnapshots[]!
      for (const snap of v.oldMaidHud?.seatSnapshots ?? []) {
        if (snap.isSafe) {
          expect(snap.handCount).toBe(0);
          sawSafeSeatZeroCards = true;
          if (!snap.isHuman) {
            const rv = v.rivals.find((r) => r.playerId === snap.seatId);
            expect(rv?.handCount).toBe(0);
          }
        }
      }

      if (v.holdableOldMaidPairCount && v.holdableOldMaidPairCount > 0) {
        ctrl4.handleLayOldMaidPairs();
      } else if (v.isHumanTurn) {
        const donor = v.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
        if (donor) {
          ctrl4.handleRivalBlindSlotClick(donor.playerId, 0);
        } else {
          break;
        }
      } else if (ctrl4.isCpuTurn()) {
        const res = ctrl4.stepCpuTurn({ splitLiveBeats: false });
        if (res?.actionStatement && /NO PAIR/i.test(res.actionStatement.headline)) {
          sawCpuNoPairStatement = true;
          expect(res.actionStatement.triggerDiagonalSplit).toBe(false);
        }
      } else {
        break;
      }
    }

    expect(sawRoutineRockSteady).toBe(true);
    expect(sawCpuNoPairStatement).toBe(true);
    expect(sawSafeSeatZeroCards).toBe(true);

    // [CRITIC-S12-P0-04]: On Old Maid hand_over, ALL safe players get isWinner: true (NEVER DEFEATED alongside SAFE!)
    const omEndVis = ctrl4.getVisualState();
    if (omEndVis.phase === 'hand_over') {
      const omSum = ctrl4.getPostHandSummary();
      for (const snap of omEndVis.oldMaidHud?.seatSnapshots ?? []) {
        const stRow = omSum.standings.find((s) => s.playerId === snap.seatId);
        if (snap.isSafe && !snap.isOldMaidLoser) {
          expect(stRow?.isWinner).toBe(true);
        }
        if (snap.isOldMaidLoser) {
          expect(stRow?.isWinner).toBe(false);
        }
      }
      // [CRITIC-S12-P1-05]: TAPE READ has no trailing space-before-! and doesn't duplicate "Caught with Q♠"
      const tapeRead = omEndVis.handOutcome?.tapeReadNote ?? '';
      expect(tapeRead).not.toMatch(/\s+!/);
      expect(tapeRead).not.toMatch(/got pinned with/i);
    }

    // [S12-OM-02] Plate 06 Final-2: ALL 10 mascots emit <= 32-char hover tells, preserve split_duel & never leak X-Ray on Hero draws!
    for (const mascot of ALL_10_MASCOTS) {
      const p6 = buildOldMaidFinalDrawTelemetry({
        activePlayersWithCards: 2,
        drawerId: 'human',
        drawerName: 'You',
        drawerHandCount: 1,
        drawerPairsCount: 12,
        donorId: 'cpu-1',
        donorName: 'Rival',
        donorMascot: mascot,
        donorHandCount: 2,
        donorPairsCount: 12,
        donorCardsForSpectatorXRay: [
          { id: 'spades-12', suit: 'spades', rank: 12 },
          { id: 'hearts-7', suit: 'hearts', rank: 7 },
        ],
        donorBpm: 94,
        drawerBpm: 90,
        isHeroDrawing: true,
        isPostDrawReplay: false,
      });
      expect(p6, `Mascot ${mascot} Plate 06 telemetry null`).toBeTruthy();
      expect(p6!.hoverTellCommentary.length, `Mascot ${mascot} Plate 06 commentary > 32 chars`).toBeLessThanOrEqual(32);
      expect(p6!.isSpectatorXRayLegal).toBe(false);
      expect(p6!.spectatorXRayCards).toBeUndefined();
    }

    const p6Beat = buildRecommendedCameraBeat({
      gameId: 'old_maid',
      beatSeq: 7,
      isHumanTurn: true,
      activeActorSeatId: 'cpu-1',
      oldMaidFinalDraw: buildOldMaidFinalDrawTelemetry({
        activePlayersWithCards: 2,
        drawerId: 'human',
        drawerName: 'You',
        drawerHandCount: 1,
        drawerPairsCount: 12,
        donorId: 'cpu-1',
        donorName: 'Cleo',
        donorMascot: 'vesper',
        donorHandCount: 2,
        donorPairsCount: 12,
        donorCardsForSpectatorXRay: [
          { id: 'spades-12', suit: 'spades', rank: 12 },
          { id: 'hearts-7', suit: 'hearts', rank: 7 },
        ],
        donorBpm: 94,
        drawerBpm: 90,
        isHeroDrawing: true,
        isPostDrawReplay: false,
      }),
      splitDuelContext: {
        leftSeatId: 'cpu-1',
        rightSeatId: 'human',
        leftLabel: 'CLEO',
        rightLabel: 'YOU',
        badgeText: 'FINAL DRAW',
        headline: '50/50 FOR THE OLD MAID!',
        triggerKind: 'old_maid_final_two',
      },
    });
    expect(p6Beat.kind).toBe('split_duel');
  });

  it('2. [CRITIC-S12-GP-01 / S12-OM-06]: Classic Old Maid keeps oldMaidCardBadge null mid-hand and NEVER prints hardcoded Caught with Q♠ when Q♦/Q♥/Q♣ is the lone Queen', () => {
    let testedNonSpadeQueen = false;
    for (let seed = 100; seed < 140 && !testedNonSpadeQueen; seed += 1) {
      const ctrl = new MultiGameController({
        gameId: 'old_maid',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        seed,
      });
      const v0 = ctrl.getVisualState();
      expect(v0.oldMaidHud?.mode).toBe('classic');
      expect(v0.oldMaidHud?.stakesLabel).toBe('OLD MAID · CLASSIC');
      // Strictly null mid-hand in Classic (zero hidden-Queen suit leak!)
      expect(v0.oldMaidHud?.oldMaidCardBadge).toBeNull();
      // [CRITIC-SWEEP4-P1-02]: When `Sort • Rank` is displayed (and player hasn't tapped Mix), singletons are monotonically rank-sorted!
      if ((v0.holdableOldMaidPairCount ?? 0) === 0 && v0.humanHand.length >= 2) {
        const ranks = v0.humanHand.map((h) => h.card.rank);
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
      }

      let steps = 0;
      while (!ctrl.isRoundOrMatchOver() && steps < 180) {
        steps += 1;
        const v = ctrl.getVisualState();
        if (v.phase === 'playing') {
          expect(v.oldMaidHud?.oldMaidCardBadge).toBeNull();
        }
        if (v.holdableOldMaidPairCount && v.holdableOldMaidPairCount > 0) {
          ctrl.handleLayOldMaidPairs();
        } else if (v.isHumanTurn) {
          const donor = v.rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
          if (donor) ctrl.handleRivalBlindSlotClick(donor.playerId, 0);
          else break;
        } else if (ctrl.isCpuTurn()) {
          ctrl.stepCpuTurn({ splitLiveBeats: false });
        } else {
          break;
        }
      }

      const endVis = ctrl.getVisualState();
      const revealed = endVis.loserRevealedQueenCard;
      expect(revealed).toBeTruthy();
      if (revealed && revealed.suit !== 'spades') {
        testedNonSpadeQueen = true;
        const expectedSymbol =
          revealed.suit === 'diamonds' ? '♦' : revealed.suit === 'hearts' ? '♥' : '♣';
        const expectedBadge = `Q${expectedSymbol}`;
        expect(endVis.oldMaidHud?.oldMaidCardBadge).toBe(expectedBadge);
        const summary = ctrl.getPostHandSummary();
        const loserStanding = summary.standings.find((s) => /Caught/i.test(s.deltaText));
        expect(loserStanding?.deltaText).toBe(`Caught ${expectedBadge}`);
        expect(loserStanding?.deltaText).not.toContain('Q♠');
        if (endVis.handOutcome?.heroOutcome === 'loss') {
          expect(endVis.handOutcome.matchHighlight).toBe(`Caught with ${expectedBadge}`);
          expect(endVis.handOutcome.matchHighlight).not.toContain('Q♠');
        }
        // [CRITIC-S12-SWEEP3-P0]: 2P Old Maid X-Ray final blind pull pivot MUST be 50% (NEVER false 98% -> 0%!)
        const xray = endVis.postHandBroadcastSummary;
        if (xray && xray.winProbCurve.length >= 2) {
          const preFinalPct = xray.winProbCurve[xray.winProbCurve.length - 2].humanWinPct;
          expect(preFinalPct).toBe(50);
          expect(Math.abs(xray.turningPoint.swingPct)).toBeLessThanOrEqual(55);
        }
      }
    }
    expect(testedNonSpadeQueen).toBe(true);

    // Direct unit lock on buildOldMaidActionStatement with non-Q♠ Classic badge:
    const stmt = buildOldMaidActionStatement({
      seq: 1,
      drawerSeatId: 'human',
      drawerName: 'You',
      donorSeatId: 'cpu-1',
      donorName: 'Cleo',
      drewOldMaid: true,
      oldMaidCardLabel: 'Q♦',
    });
    expect(stmt.headline).toBe('YOU DREW Q♦!');
    expect(stmt.inlineCardLabels).toEqual(['Q♦']);
    expect(stmt.triggerDiagonalSplit).toBe(false);
  });

  it('3. Classic War (Classic / Blitz 26 / Tactical): rock-steady 0° duel, CLASSIC WAR channel, public royalsRemaining, zero YOU ▸ HANK burn prefix, living reactions & spoils clear (p0_06b)', () => {
    // (a) Classic mode + War tie / burn / 4th-card / spoils collect clear
    let sawWarTieAndCollect = false;
    for (let seed = 202601; seed < 202640 && !sawWarTieAndCollect; seed += 1) {
      const ctrl = new MultiGameController({
        gameId: 'classic_war',
        variantId: 'classic',
        playerCount: 2,
        opponents: ['mochi'],
        difficulty: 'club',
        seed,
      });
      const v0 = ctrl.getVisualState();
      expect(v0.classicWarHud).toBeTruthy();
      expect(v0.classicWarHud?.mode).toBe('classic');
      expect(v0.classicWarHud?.rockSteadyStage).toBe(true);
      expect(v0.classicWarHud?.stakesLabel).toBe('CLASSIC WAR · 26v26');
      expect(v0.scorepad.subtitle).toBe('Round 1');
      expect(v0.scorepad.subtitle).not.toContain('/ 2500');
      expect(v0.classicWarHud?.royalsRemaining).toEqual({ aces: 4, kings: 4, queens: 4 });
      expect(v0.tvBroadcastDirector?.channel.code).toBe('CLASSIC WAR');
      expect(v0.tvBroadcastDirector?.channel.code).not.toBe('WBN');
      expect(v0.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('wide_rare');

      for (let step = 0; step < 60 && !ctrl.isRoundOrMatchOver(); step += 1) {
        const res = ctrl.handlePrimaryCoinClick();
        const v = ctrl.getVisualState();
        expect(v.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('wide_rare');
        expect(v.northStarTelemetry?.recommendedCameraBeat?.kind).not.toBe('split_duel');
        if (v.classicWarHud?.warState === 'war_burn') {
          // [CRITIC-S12-WAR-P0-01]: Exact 52-card conservation — potSizeAtStake equals actual cards on felt (ZERO +2 double-count!)
          expect(
            (v.classicWarHud.humanCards ?? 0) +
              (v.classicWarHud.rivalCards ?? 0) +
              (v.warTieStage?.potSizeAtStake ?? v.classicWarHud.potAtStake),
          ).toBe(52);
          if (v.actionStatement) {
            // [S12-WAR-03]: War tie & simultaneous burns have ZERO directional `targetSeatId` (`YOU ▸ HANK` killed!)
            expect(v.actionStatement.targetSeatId).toBeUndefined();
            expect(v.actionStatement.targetName).toBeUndefined();
            if (v.classicWarHud.warBurnsLaid > 0 && v.classicWarHud.warBurnsLaid < v.classicWarHud.warBurnsRequired) {
              expect(v.actionStatement.headline).toMatch(/AT STAKE/i);
            }
            expect(v.silentReactions?.[0]?.expression).toMatch(/surprise|sweat/);
          }
        }
        if (v.warFourthCardReveal?.awaitingSpoilsCollect) {
          sawWarTieAndCollect = true;
          expect(v.warFourthCardReveal.heroCard).toBeTruthy();
          expect(v.warFourthCardReveal.rivalCard).toBeTruthy();
          expect(v.warFourthCardReveal.winnerId).toBeTruthy();
          expect(v.warFourthCardReveal.winnerName).toBeTruthy();
          expect(v.warFourthCardReveal.spoilsCount).toBeGreaterThanOrEqual(4);
          // [CRITIC-S12-WAR-P0-02]: ALL pot cards (initial tie cards + burn cards) + 2 champions === spoilsCount!
          expect(v.warFourthCardReveal.spoilsCards.length + 2).toBe(v.warFourthCardReveal.spoilsCount);
          expect(v.warFourthCardReveal.warDepth).toBeGreaterThanOrEqual(1);
          expect(res?.recommendedDwellMs ?? 0).toBeGreaterThanOrEqual(1450);
          expect(v.classicWarHud?.awaitingSpoilsCollect).toBe(true);
          expect(v.classicWarHud?.spoilsCollectLabel).toMatch(/Collect \d+ Spoils|Takes \d+ · Continue/i);
          // [CRITIC-S12-WAR-P0-02]: Bottom HUD reflects Wars won score (`Wars 1–0` or `Wars 0–1`), never stale `0 Wars`!
          expect(v.humanHud?.summaryLabel).toMatch(/Wars \d+–\d+/);
          // p0_06b lock: Collecting spoils clears stale classic_war activeActionStatement!
          ctrl.collectWarPotToWonPile();
          const afterCollect = ctrl.getVisualState();
          expect(afterCollect.actionStatement).toBeNull();
          expect(afterCollect.classicWarHud?.awaitingSpoilsCollect).toBe(false);
          break;
        }
        // Always flush normal pot collection so loop progresses smoothly
        if (v.classicWarHud?.duelWinner === 'human' || v.classicWarHud?.duelWinner === 'rival') {
          const rx = v.silentReactions?.[0];
          expect(rx?.expression).not.toBe('neutral');
        }
      }
    }
    expect(sawWarTieAndCollect).toBe(true);

    // Direct unit lock on buildWarActionStatement & buildSilentReactions:
    const burnStmt = buildWarActionStatement({
      seq: 2,
      warBurnStep: { laid: 2, total: 3, potAtStake: 8 },
      warDepth: 1,
    });
    expect(burnStmt.actorName).toBe('WAR');
    expect(burnStmt.targetSeatId).toBeUndefined();
    expect(burnStmt.targetName).toBeUndefined();
    expect(burnStmt.headline).toContain('8 AT STAKE');
    expect(burnStmt.triggerDiagonalSplit).toBe(false);

    const winReactions = buildSilentReactions({
      rivals: [{ playerId: 'cpu-1', mascotId: 'mochi' }],
      actionStatement: buildWarActionStatement({
        seq: 3,
        winnerSeatId: 'human',
        winnerName: 'You',
        humanCard: { id: 'spades-14', suit: 'spades', rank: 14 },
        cpuCard: { id: 'hearts-7', suit: 'hearts', rank: 7 },
      }),
      isHumanTurn: true,
      gameContext: { gameId: 'classic_war', warDepth: 0 },
    });
    expect(winReactions[0].expression).toBe('flinch');

    // (b) Blitz 26 & Tactical War stakes + modeLabel honesty
    const blitz = new MultiGameController({
      gameId: 'classic_war',
      variantId: 'blitz',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      seed: 20261242,
    });
    const bVis = blitz.getVisualState();
    expect(bVis.classicWarHud?.mode).toBe('blitz26');
    expect(bVis.classicWarHud?.stakesLabel).toBe('BLITZ 26 · R1/26');
    expect(bVis.tvBroadcastDirector?.channel.code).toBe('BLITZ 26');
    expect(bVis.tvBroadcastDirector?.matchupBumper.stakesBadge).toBe('BLITZ 26 · R1/26');

    const tac = new MultiGameController({
      gameId: 'classic_war',
      variantId: 'tactical',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      seed: 20261243,
    });
    const tVis = tac.getVisualState();
    expect(tVis.classicWarHud?.mode).toBe('tactical');
    expect(tVis.classicWarHud?.tacticalChoicesRemaining).toBe(3);
    expect(tVis.classicWarHud?.stakesLabel).toBe('TACTICAL WAR · 3-CARD');
    expect(tVis.tvBroadcastDirector?.channel.code).toBe('TACTICAL WAR');
    expect(tVis.tvBroadcastDirector?.matchupBumper.stakesBadge).toBe('TACTICAL WAR · 3-CARD');
    const tacHint = tac.requestStructuredHint();
    expect(tacHint?.recommendedLabel).toMatch(/^Play /);
    expect(tacHint?.recommendedLabel).not.toMatch(/^Deploy /);
  });

  it('4. [CRITIC-S12-GP-02]: BEGINNER_RULEBOOK_CHAPTERS covers ALL 8/8 games truthfully with zero phantom War/Old Maid UI labels', () => {
    for (const gid of ALL_8_GAMES) {
      const chap = BEGINNER_RULEBOOK_CHAPTERS[gid];
      expect(chap, `Missing BEGINNER_RULEBOOK_CHAPTERS.${gid}`).toBeTruthy();
      expect(chap.specs.length).toBeGreaterThan(10);
      expect(chap.tagline.length).toBeGreaterThan(15);
      expect(chap.sections.length).toBeGreaterThanOrEqual(3);
    }

    const omText = JSON.stringify(BEGINNER_RULEBOOK_CHAPTERS.old_maid);
    expect(omText).toMatch(/Lay Pairs/i);
    expect(omText).toMatch(/Classic/i);
    expect(omText).toMatch(/Tell[- ]Hunter/i);
    expect(omText).toMatch(/50\/50/);

    const warText = JSON.stringify(BEGINNER_RULEBOOK_CHAPTERS.classic_war);
    expect(warText).toMatch(/Flip Card/i);
    expect(warText).toMatch(/Cards Out/i);
    expect(warText).not.toMatch(/Flip blade/i);
    expect(warText).not.toMatch(/flick up/i);
    expect(warText).not.toMatch(/Cards button/i);
  });

  it('5. [S12-PRE-05 & S12-PRE-01]: Straight Gin DW 21 (0 req), Club Career cumulative 71% + .50 rival rounding, and Gin Coach clearHint() -> Take Upcard clickability', () => {
    // S12-PRE-05A: Straight Gin (houseRules.ginStraightOnly: true -> knockLimit === 0) NEVER prints `DW 21 (GIN)` when deadwood > 0!
    const sg = new MultiGameController({
      gameId: 'gin_rummy',
      variantId: 'classic_100',
      houseRules: { ginStraightOnly: true },
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      seed: 20261244,
    });
    const sgVis = sg.getVisualState();
    const dwPts = sgVis.humanHud?.ginDeadwood?.points ?? 0;
    const heroSeatStat = sgVis.seats?.[0]?.secondaryStatLabel ?? '';
    const rivalSeatStat = sgVis.seats?.[1]?.secondaryStatLabel ?? '';
    if (dwPts > 0) {
      expect(heroSeatStat).toBe(`DW ${dwPts} (0 req)`);
      expect(heroSeatStat).not.toContain('(GIN)');
    } else {
      expect(heroSeatStat).toBe('DW 0 (GIN!)');
    }
    expect(rivalSeatStat).toContain('0 DW req');
    expect(rivalSeatStat).not.toContain('DW GIN');

    // Classic Gin (knockLimit === 10) preserves `DW ≤10 • 0 Gins`!
    const cg = new MultiGameController({
      gameId: 'gin_rummy',
      variantId: 'classic_100',
      playerCount: 2,
      opponents: ['vesper'],
      difficulty: 'club',
      seed: 20261244,
    });
    const cgVis = cg.getVisualState();
    expect(cgVis.seats?.[1]?.secondaryStatLabel).toContain('DW ≤10');

    // S12-PRE-01: Gin Coach Hint (`gin_draw_discard`) -> clearHint() -> Take Upcard stays 100% clickable!
    let verifiedGinHintTake = false;
    for (let seed = 2026200; seed < 2026260 && !verifiedGinHintTake; seed += 1) {
      const gin = new MultiGameController({
        gameId: 'gin_rummy',
        variantId: 'classic_100',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'club',
        seed,
      });
      if (!gin.getVisualState().isHumanTurn) continue;
      const hint = gin.requestStructuredHint();
      if (hint?.highlightTarget === 'gin_draw_discard') {
        verifiedGinHintTake = true;
        expect(gin.getVisualState().structuredHint?.highlightTarget).toBe('gin_draw_discard');
        gin.clearHint();
        const afterClear = gin.getVisualState();
        expect(afterClear.structuredHint).toBeUndefined();
        const topDiscard = afterClear.centerCards[afterClear.centerCards.length - 1];
        expect(topDiscard?.clickActionId).toBe('gin_draw_discard');
        expect(topDiscard?.isClickable).toBe(true);
        const takeRes = gin.handleCenterCardClick('gin_draw_discard');
        expect(takeRes).toBeTruthy();
        expect(gin.getVisualState().humanHand.length).toBe(11);
      }
    }
    expect(verifiedGinHintTake).toBe(true);

    // S12-PRE-05B: Club Career cumulative `tourProgress01` ($12,693 / $18,000 -> 71%) + `.50` rival shareChips parity!
    const save = createDefaultSaveState();
    save.career!.lifetimeEarnings = 12693;
    const tour = getCareerSnapshot(save);
    expect(tour.nextTourTarget).toBe(18000);
    expect(Math.round(tour.tourProgress01 * 100)).toBe(71);
    expect(tour.currentStopMinEarnings).toBe(9000);
    expect(Math.round((tour.tierSpanProgress01 ?? 0) * 100)).toBe(41);

    const bjRes = recordMatchCareerPayout({
      gameId: 'blackjack',
      won: true,
      casinoNetChips: 37.5,
      worldId: 'velvet_club',
      opponents: ['bramwell'],
      isMatchOver: false,
    });
    expect(bjRes.deltaChips).toBe(37.5);
    expect(bjRes.save.career?.rivalRecords.bramwell?.netChips).toBe(37.5);
  });

  it('6. [PRODUCER-BJ-P0]: Blackjack Rebet & Deal survives 12 consecutive hands across 1-deck 4P, 1-deck 1P & 6-deck 4P shoe reshuffles with zero throws or empty deals', () => {
    const scenarios: Array<{
      label: string;
      variantId: 'single_deck' | 'vegas_3_2';
      playerCount: 1 | 4;
      opponents: MascotId[];
      hands: number;
      seed: number;
      expectMinShoeNumber: number;
    }> = [
      {
        label: '1-deck 4P',
        variantId: 'single_deck',
        playerCount: 4,
        opponents: ['bramwell', 'barnaby', 'vesper'],
        hands: 12,
        seed: 20261291,
        expectMinShoeNumber: 3,
      },
      {
        label: '1-deck 1P',
        variantId: 'single_deck',
        playerCount: 1,
        opponents: ['bramwell'],
        hands: 12,
        seed: 20261292,
        expectMinShoeNumber: 2,
      },
      {
        label: '6-deck 4P',
        variantId: 'vegas_3_2',
        playerCount: 4,
        opponents: ['bramwell', 'barnaby', 'vesper'],
        hands: 12,
        seed: 20261293,
        expectMinShoeNumber: 1,
      },
    ];

    for (const sc of scenarios) {
      const ctrl = new MultiGameController({
        gameId: 'blackjack',
        variantId: sc.variantId,
        playerCount: sc.playerCount,
        opponents: sc.opponents,
        difficulty: 'club',
        seed: sc.seed,
      });

      // Opening deal (with optional 21+3 side bet on 1-deck 4P to verify side-bet carryover across reshuffles)
      if (sc.label === '1-deck 4P') {
        ctrl.blackjackPlaceSideBet(10);
      }
      const firstDeal = ctrl.blackjackDeal(25);
      expect(firstDeal, `${sc.label} Hand 1 deal failed`).not.toBeNull();

      let maxShoeNumberSeen = 1;
      for (let h = 1; h <= sc.hands; h += 1) {
        const dealtVis = ctrl.getVisualState();
        const bjHud = dealtVis.blackjackHud;
        expect(bjHud, `${sc.label} Hand ${h} missing blackjackHud`).toBeTruthy();
        expect(bjHud?.phase, `${sc.label} Hand ${h} stuck in betting!`).not.toBe('betting');
        expect(
          dealtVis.pokerBlackjackState?.blackjackDealerCards?.length ?? 0,
          `${sc.label} Hand ${h} empty dealerCards!`,
        ).toBeGreaterThanOrEqual(2);
        expect(
          dealtVis.pokerBlackjackState?.blackjackSplitHands?.[0]?.cards?.length ?? 0,
          `${sc.label} Hand ${h} empty humanCards!`,
        ).toBeGreaterThanOrEqual(2);
        if (sc.playerCount === 4) {
          expect(
            dealtVis.pokerBlackjackState?.blackjackTablemateHands?.length ?? 0,
            `${sc.label} Hand ${h} missing tablemate hands!`,
          ).toBe(3);
        }
        const shoeNum = dealtVis.blackjackBroadcastSnapshot?.shoe.shoeNumber ?? 1;
        if (shoeNum > maxShoeNumberSeen) maxShoeNumberSeen = shoeNum;

        // Play hand cleanly to `hand_over` (including insurance, peek, tablemate turns, staged dealer reveal)
        let guard = 0;
        while (guard < 80) {
          guard += 1;
          const v = ctrl.getVisualState();
          const hud = v.blackjackHud;
          if (!hud) break;
          if (hud.phase === 'hand_over' && hud.dealerRevealStep === 'settled') break;
          if (hud.phase === 'insurance_offer' && (hud.canInsure || hud.canTakeEvenMoney || v.isHumanTurn)) {
            ctrl.blackjackInsurance(false, false);
          } else if (hud.phase === 'player_turn' && hud.canStand) {
            ctrl.blackjackStand();
          } else if (ctrl.isCpuTurn()) {
            ctrl.stepCpuTurn();
          } else {
            break;
          }
        }
        const settledVis = ctrl.getVisualState();
        expect(settledVis.blackjackHud?.phase, `${sc.label} Hand ${h} did not settle`).toBe('hand_over');

        // Rebuy automatically if unlucky streak dips bankroll below minBet before rebetting
        if (settledVis.blackjackHud?.canRebuy) {
          expect(ctrl.blackjackRebuy()).not.toBeNull();
        }
        if (h < sc.hands) {
          const mult: 1 | 2 = h === 3 ? 2 : 1;
          const rebetRes = ctrl.blackjackRebetAndDeal(mult);
          expect(rebetRes, `${sc.label} Rebet & Deal into Hand ${h + 1} returned null!`).not.toBeNull();
        }
      }

      expect(
        maxShoeNumberSeen,
        `${sc.label} expected >= ${sc.expectMinShoeNumber} shoes across ${sc.hands} hands`,
      ).toBeGreaterThanOrEqual(sc.expectMinShoeNumber);
    }
  });
});
