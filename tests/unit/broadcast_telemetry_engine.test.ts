import { describe, expect, it } from 'vitest';
import type { Card, MascotId, Rank, Suit } from '../../src/core/types';
import {
  BROADCAST_PACE_MULTIPLIERS,
  CHYRON_BADGE_MAX_CHARS,
  CHYRON_DETAIL_MAX_CHARS,
  EDGE_SWIPE_SAFE_INSET_PX,
  GHOST_SLIP_LABEL_MAX_CHARS,
  GHOST_SLIP_TTL_MS,
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  OLD_MAID_PULL_PLUCK_PX,
  PILE_SPLAY_HOLD_MS,
  SIX_MAX_ROUTINE_WAVE_CEILING_MS,
  TABLE_CAM_HOLD_THRESHOLD_MS,
  TURNING_POINT_HEADLINE_MAX_CHARS,
  TURNING_POINT_SUBLINE_MAX_CHARS,
  WAR_PEEL_COMMIT_THRESHOLD,
} from '../../src/games/BroadcastTelemetryContract';
import {
  buildCamaraderieReactions,
  buildFeltGhostSlip,
  buildPostHandBroadcastSummary,
  buildWarSpoilsRevealState,
  clampChyronBadge,
  clampChyronDetail,
  clampGhostSlipLabel,
  clampMobileBanterText,
  clampTurningPointHeadline,
  clampTurningPointSubline,
  composeConciseBroadcastPhrase,
  computeGinOmniscientHumanWinPct,
  computeHumanTimingDecision,
  computeOverlappedWaveMs,
  computePokerAllInEquity,
  computePokerPotOddsAndOuts,
  computePublicBroadcastChyron,
  evaluatePokerHand,
  fitBroadcastText,
  getBlackjackDealerBustPct,
  resolveThinkingGestureKind,
  validateBroadcastText,
} from '../../src/games/BroadcastTelemetryEngine';
import { solveOptimalGinMelds } from '../../src/games/gin-rummy/rules';
import * as AdapterModule from '../../src/games/adapter';
import { MASCOT_AI_PERSONALITIES } from '../../src/games/personalities';

function c(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

const ALL_MASCOTS: readonly MascotId[] = [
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

describe('Phase 0 — Broadcast Telemetry Contract, Engine, Poker/BJ Math & Human Timing', () => {
  it('1. Locks all canonical mobile constants, re-exports cleanly from adapter.ts, and adds personality broadcast traits without altering legacy fields', () => {
    expect(TABLE_CAM_HOLD_THRESHOLD_MS).toBe(220);
    expect(WAR_PEEL_COMMIT_THRESHOLD).toBe(0.70);
    expect(OLD_MAID_PULL_PLUCK_PX).toBe(36);
    expect(PILE_SPLAY_HOLD_MS).toBe(180);
    expect(EDGE_SWIPE_SAFE_INSET_PX).toBe(22);
    expect(MOBILE_ACTIVE_BANTER_MAX_CHARS).toBe(52);
    expect(CHYRON_BADGE_MAX_CHARS).toBe(14);
    expect(CHYRON_DETAIL_MAX_CHARS).toBe(28);
    expect(GHOST_SLIP_LABEL_MAX_CHARS).toBe(22);
    expect(GHOST_SLIP_TTL_MS).toBe(2400);
    expect(TURNING_POINT_HEADLINE_MAX_CHARS).toBe(36);
    expect(TURNING_POINT_SUBLINE_MAX_CHARS).toBe(52);
    expect(SIX_MAX_ROUTINE_WAVE_CEILING_MS).toBe(9500);
    expect(BROADCAST_PACE_MULTIPLIERS).toEqual({
      snappy: 0.42,
      broadcast: 1.00,
      cinema: 1.35,
    });

    // Re-exports through adapter.ts stay identical
    expect(AdapterModule.GHOST_SLIP_TTL_MS).toBe(2400);
    expect(AdapterModule.SIX_MAX_ROUTINE_WAVE_CEILING_MS).toBe(9500);

    // All 10 personalities expose broadcast timing traits cleanly
    const hollywoodIds = ALL_MASCOTS.filter((id) => MASCOT_AI_PERSONALITIES[id].hollywoodCapable);
    expect(hollywoodIds.sort()).toEqual(['chameleon', 'peacock', 'vesper']);
    expect(MASCOT_AI_PERSONALITIES.chameleon.tempoMirrorStrength).toBe(0.85);
    for (const id of ALL_MASCOTS) {
      const p = MASCOT_AI_PERSONALITIES[id];
      if (id !== 'chameleon') {
        expect(p.tempoMirrorStrength).toBe(0.15);
      }
      expect(p.routineSnapBias).toBeGreaterThan(0);
      expect(p.routineSnapBias).toBeLessThanOrEqual(1);
      expect(p.bystanderExpressiveness).toBeGreaterThan(0);
      expect(p.bystanderExpressiveness).toBeLessThanOrEqual(1);
    }
  });

  it('2. Clamping and validation enforce strict character limits with ZERO ellipsis truncation', () => {
    const nasty = 'Supercalifragilistic... dramatic play with way too many words…';
    const badge = clampChyronBadge(nasty, 'BIG PLAY');
    expect(badge).toBe('BIG PLAY');
    expect(validateBroadcastText(badge, CHYRON_BADGE_MAX_CHARS).valid).toBe(true);

    const detail = clampChyronDetail('Cleo dumped the Queen of Spades right onto Hank...');
    expect(detail.length).toBeLessThanOrEqual(CHYRON_DETAIL_MAX_CHARS);
    expect(detail).not.toMatch(/\.{2,}|…/);

    const label = clampGhostSlipLabel('VeryLongUnspacedIdentifierNameHere...extra');
    expect(label.length).toBeLessThanOrEqual(GHOST_SLIP_LABEL_MAX_CHARS);
    expect(label).not.toMatch(/\.{2,}|…/);

    const headline = clampTurningPointHeadline(
      'An extraordinarily long broadcast headline that must trim cleanly at word bounds...',
    );
    expect(headline.length).toBeLessThanOrEqual(TURNING_POINT_HEADLINE_MAX_CHARS);
    expect(headline).not.toMatch(/\.{2,}|…/);

    const subline = clampTurningPointSubline(
      'An extraordinarily verbose post-hand turning-point subline that exceeds fifty two characters…',
    );
    expect(subline.length).toBeLessThanOrEqual(TURNING_POINT_SUBLINE_MAX_CHARS);
    expect(subline).not.toMatch(/\.{2,}|…/);

    const banter = clampMobileBanterText(
      'This banter line goes well beyond fifty-two chars to verify zero ellipsis trimming...',
    );
    expect(banter.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
    expect(banter).not.toMatch(/\.{2,}|…/);

    const picked = composeConciseBroadcastPhrase(
      ['Too long phrase for a 14 char badge', 'HOOK ×2 ARMED', 'HOOK'],
      CHYRON_BADGE_MAX_CHARS,
    );
    expect(picked).toBe('HOOK ×2 ARMED');
    expect(fitBroadcastText('Hello   ...  world', 20)).toBe('Hello world');
  });

  it('3. buildFeltGhostSlip enforces HARD SECURITY INVARIANT stripping visibleCards on all secret-draw kinds and stamping 1400ms TTL', () => {
    const secretCards = [c('spades', 14), c('hearts', 12)];
    for (const kind of ['gin_stock_draw', 'gofish_pond_refill', 'crazy_eights_draw'] as const) {
      const slip = buildFeltGhostSlip({
        id: `slip-${kind}`,
        kind,
        actorId: 'cpu-1',
        actorName: 'Cleo',
        fromSeat: 'pond',
        toSeat: 'north',
        visibleCards: secretCards, // Intentionally attempt leak!
        faceDownCount: 1,
        createdAtMs: 5000,
      });
      expect(slip.visibleCards).toEqual([]);
      expect(slip.faceDownCount).toBe(2); // Preserves card count without leaking faces
      expect(slip.ttlMs).toBe(GHOST_SLIP_TTL_MS);
      expect(slip.createdAtMs).toBe(5000);
      expect(slip.expiresAtMs).toBe(5000 + GHOST_SLIP_TTL_MS);
      expect(validateBroadcastText(slip.label, GHOST_SLIP_LABEL_MAX_CHARS).valid).toBe(true);
    }

    // Public slips retain defensively cloned visibleCards
    const handed = [c('diamonds', 13), c('clubs', 13)];
    const publicSlip = buildFeltGhostSlip({
      id: 'slip-gf-handover',
      kind: 'gofish_handover',
      actorId: 'human',
      actorName: 'You',
      fromSeat: 'north',
      toSeat: 'south',
      visibleCards: handed,
      faceDownCount: 0,
    });
    handed.push(c('spades', 13));
    expect(publicSlip.visibleCards).toHaveLength(2);
    expect(publicSlip.ttlMs).toBe(GHOST_SLIP_TTL_MS);
    expect(validateBroadcastText(publicSlip.label, GHOST_SLIP_LABEL_MAX_CHARS).valid).toBe(true);
  });

  it('4. buildWarSpoilsRevealState flips all burned cards, extracts captured Royals (>= Q) and loser-owned stolen Royals across prevPot + lastDuel', () => {
    const prevPot = [
      // Initial tie on 9s (faceUp)
      { ownerId: 'human', card: c('hearts', 9), faceUp: true },
      { ownerId: 'cpu-1', card: c('clubs', 9), faceUp: true },
      // 3 human burn cards (faceDown) — includes human's own Q♦
      { ownerId: 'human', card: c('diamonds', 12), faceUp: false },
      { ownerId: 'human', card: c('clubs', 4), faceUp: false },
      { ownerId: 'human', card: c('spades', 11), faceUp: false }, // Jack (11) is NOT rank >= 12!
      // 3 cpu burn cards (faceDown) — includes cpu's A♠ and Q♥
      { ownerId: 'cpu-1', card: c('spades', 14), faceUp: false },
      { ownerId: 'cpu-1', card: c('hearts', 12), faceUp: false },
      { ownerId: 'cpu-1', card: c('diamonds', 3), faceUp: false },
    ];
    const lastDuel = {
      humanCard: c('hearts', 14), // Winner champion Ace
      cpuCard: c('spades', 13),   // Loser champion King -> stolen royal!
      winnerId: 'human',
      wasWar: true,
    };

    const reveal = buildWarSpoilsRevealState(prevPot, 'human', 'You', 'south', lastDuel, 1);
    expect(reveal.spoilsCount).toBe(10);
    expect(reveal.burnedCardsRevealed).toHaveLength(6);
    expect(reveal.warDepth).toBe(1);
    // Captured royals (rank >= 12): A♠, A♥, K♠, Q♥, Q♦ (5 royals, Jack excluded!)
    expect(reveal.capturedRoyals.map((x) => x.id)).toEqual([
      'spades-14',
      'hearts-14',
      'spades-13',
      'hearts-12',
      'diamonds-12',
    ]);
    // Stolen from loser (cpu-1) royals: A♠ (burned), K♠ (champion), Q♥ (burned)
    expect(reveal.stolenFromLoserRoyals.map((x) => x.id)).toEqual([
      'spades-14',
      'spades-13',
      'hearts-12',
    ]);

    // Deduplication check when lastDuel cards are already in prevPot + CPU win orientation
    const cpuReveal = buildWarSpoilsRevealState(
      [...prevPot, { ownerId: 'human', card: c('hearts', 13), faceUp: true }, { ownerId: 'cpu-1', card: c('diamonds', 14), faceUp: true }],
      'cpu-1',
      'Gus',
      'north',
      { humanCard: c('hearts', 13), cpuCard: c('diamonds', 14), winnerId: 'cpu-1', wasWar: true },
      2,
    );
    expect(cpuReveal.spoilsCount).toBe(10);
    expect(cpuReveal.stolenFromLoserRoyals.map((x) => x.id)).toEqual(['hearts-13', 'diamonds-12']);
  });

  it('5. computePublicBroadcastChyron stays quiet (null) on routine turns and fires strictly validated leverage beats across all 6 games', () => {
    // Routine turns -> null across ALL 6 games
    expect(computePublicBroadcastChyron({ gameId: 'classic_war', potSize: 2, warDepth: 0 })).toBeNull();
    expect(
      computePublicBroadcastChyron({
        gameId: 'hearts',
        seatHandPoints: [
          { playerId: 'human', name: 'You', points: 0 },
          { playerId: 'cpu-1', name: 'Gus', points: 0 },
        ],
        queenOfSpadesPlayed: false,
        heartsBroken: false,
        jackOfDiamondsMode: false,
        tricksRemaining: 13,
      }),
    ).toBeNull();
    expect(
      computePublicBroadcastChyron({ gameId: 'go_fish', hookArmed: false, pondCount: 18 }),
    ).toBeNull();
    expect(
      computePublicBroadcastChyron({ gameId: 'gin_rummy', stockCount: 22, mode: 'standard' }),
    ).toBeNull();
    expect(
      computePublicBroadcastChyron({ gameId: 'crazy_eights', oneCardDangerSeats: [] }),
    ).toBeNull();
    expect(
      computePublicBroadcastChyron({
        gameId: 'old_maid',
        activePlayersCount: 4,
        totalCardsRemaining: 25,
      }),
    ).toBeNull();

    // pure_felt mode suppresses even P0 chyrons
    expect(
      computePublicBroadcastChyron({
        gameId: 'go_fish',
        oddsMode: 'pure_felt',
        hookArmed: true,
        pondCount: 4,
      }),
    ).toBeNull();

    // Broken Moon (2 seats have points) does NOT fire Moon Watch
    const brokenMoon = computePublicBroadcastChyron({
      gameId: 'hearts',
      seatHandPoints: [
        { playerId: 'human', name: 'You', points: 10 },
        { playerId: 'cpu-1', name: 'Cleo', points: 1 },
      ],
      queenOfSpadesPlayed: true,
      heartsBroken: true,
      jackOfDiamondsMode: false,
      tricksRemaining: 8,
    });
    expect(brokenMoon).toBeNull();

    // Positive leverage triggers across all 6 games
    const leverageChyrons = [
      computePublicBroadcastChyron({ gameId: 'classic_war', potSize: 10, warDepth: 1 }),
      computePublicBroadcastChyron({
        gameId: 'hearts',
        seatHandPoints: [
          { playerId: 'human', name: 'You', points: 0 },
          { playerId: 'cpu-1', name: 'Cleo', points: 14 },
        ],
        queenOfSpadesPlayed: true,
        heartsBroken: true,
        jackOfDiamondsMode: false,
      }),
      computePublicBroadcastChyron({
        gameId: 'hearts',
        seatHandPoints: [{ playerId: 'human', name: 'You', points: 0 }],
        queenOfSpadesPlayed: false,
        heartsBroken: true,
        jackOfDiamondsMode: false,
        tricksRemaining: 5,
      }),
      computePublicBroadcastChyron({
        gameId: 'hearts',
        seatHandPoints: [{ playerId: 'human', name: 'You', points: 0 }],
        queenOfSpadesPlayed: true,
        heartsBroken: true,
        jackOfDiamondsMode: true,
        jackOfDiamondsPlayed: false,
        tricksRemaining: 6,
      }),
      computePublicBroadcastChyron({
        gameId: 'go_fish',
        hookArmed: true,
        hookCallerName: 'Barnaby',
        pondCount: 12,
      }),
      computePublicBroadcastChyron({
        gameId: 'go_fish',
        hookArmed: false,
        pondCount: 3,
      }),
      computePublicBroadcastChyron({
        gameId: 'go_fish',
        hookArmed: false,
        pondCount: 10,
        booksNeededForWin: 1,
        matchPointSeatName: 'You',
      }),
      computePublicBroadcastChyron({
        gameId: 'gin_rummy',
        stockCount: 4,
        mode: 'standard',
      }),
      computePublicBroadcastChyron({
        gameId: 'gin_rummy',
        stockCount: 20,
        mode: 'oklahoma',
        oklahomaSpadesDouble: true,
        knockLimit: 7,
      }),
      computePublicBroadcastChyron({
        gameId: 'crazy_eights',
        oneCardDangerSeats: [{ playerId: 'cpu-1', name: 'Jinx' }],
      }),
      computePublicBroadcastChyron({
        gameId: 'crazy_eights',
        oneCardDangerSeats: [],
        justRecycledStock: { recycledCount: 24, keptTopCardId: 'spades-8', newStockCount: 24 },
      }),
      computePublicBroadcastChyron({
        gameId: 'old_maid',
        activePlayersCount: 3,
        totalCardsRemaining: 9,
      }),
      computePublicBroadcastChyron({
        gameId: 'old_maid',
        activePlayersCount: 2,
        totalCardsRemaining: 3,
      }),
    ];

    for (const ch of leverageChyrons) {
      expect(ch).not.toBeNull();
      expect(validateBroadcastText(ch!.badge, CHYRON_BADGE_MAX_CHARS).valid).toBe(true);
      if (ch!.detail) {
        expect(validateBroadcastText(ch!.detail, CHYRON_DETAIL_MAX_CHARS).valid).toBe(true);
      }
    }
  });

  it('6. computeHumanTimingDecision guarantees <= 3500ms 6-Max routine wave ceiling, symmetric 18% dual-tail Hollywooding, tempo mirroring, staggered bystanders & leases', () => {
    // A. Hard 6-Max Wave Ceiling: 5 consecutive routine plays in Broadcast (1.00×) <= 3500ms EVEN for 5× Aldous + slow EMA!
    for (let trial = 0; trial < 200; trial += 1) {
      const waveFlagged = Array.from({ length: 5 }, (_, seatIdx) =>
        computeHumanTimingDecision({
          mascotId: trial < 50 ? 'aldous' : ALL_MASCOTS[(trial + seatIdx) % ALL_MASCOTS.length],
          difficulty: 'master',
          decisionEntropy: 0.12,
          pacePreset: 'broadcast',
          humanTempoEmaMs: trial < 50 ? 4500 : 1600,
          isForcedOrTrivial: true,
          isSixMaxRoutineWave: true,
          rngSeed: 1000 + trial * 31 + seatIdx,
        }),
      );
      expect(computeOverlappedWaveMs(waveFlagged)).toBeLessThanOrEqual(SIX_MAX_ROUTINE_WAVE_CEILING_MS);

      const waveUnflagged = Array.from({ length: 5 }, (_, seatIdx) =>
        computeHumanTimingDecision({
          mascotId: 'aldous',
          difficulty: 'club',
          decisionEntropy: 0.10,
          pacePreset: 'broadcast',
          humanTempoEmaMs: 5000,
          isForcedOrTrivial: true,
          rngSeed: 9000 + trial * 17 + seatIdx,
        }),
      );
      expect(computeOverlappedWaveMs(waveUnflagged)).toBeLessThanOrEqual(SIX_MAX_ROUTINE_WAVE_CEILING_MS);
    }

    // B. Exact overlapTailMs across presets for routine snaps
    const snapBroadcast = computeHumanTimingDecision({
      mascotId: 'mochi',
      difficulty: 'club',
      decisionEntropy: 0.1,
      pacePreset: 'broadcast',
      isForcedOrTrivial: true,
      rngSeed: 7,
    });
    const snapSnappy = computeHumanTimingDecision({
      mascotId: 'mochi',
      difficulty: 'club',
      decisionEntropy: 0.1,
      pacePreset: 'snappy',
      isForcedOrTrivial: true,
      rngSeed: 7,
    });
    const snapCinema = computeHumanTimingDecision({
      mascotId: 'mochi',
      difficulty: 'club',
      decisionEntropy: 0.1,
      pacePreset: 'cinema',
      isForcedOrTrivial: true,
      rngSeed: 7,
    });
    expect(snapBroadcast.overlapTailMs).toBe(120);
    expect(snapSnappy.overlapTailMs).toBe(90);
    expect(snapCinema.overlapTailMs).toBe(60);
    expect(snapBroadcast.leaseMs).toBe(Math.max(1200, snapBroadcast.thinkMs + 2200));

    // C. Anti-Tell Dual-Tail Hollywooding: identical ~18% rate & IDENTICAL thinkMs on monster vs bluff!
    const TRIALS = 2000;
    let monsterHollywood = 0;
    let bluffHollywood = 0;
    for (let s = 1; s <= TRIALS; s += 1) {
      const m = computeHumanTimingDecision({
        mascotId: 'vesper',
        difficulty: 'master',
        decisionEntropy: 0.45,
        pacePreset: 'broadcast',
        isMonsterHand: true,
        rngSeed: s * 97,
      });
      const b = computeHumanTimingDecision({
        mascotId: 'vesper',
        difficulty: 'master',
        decisionEntropy: 0.45,
        pacePreset: 'broadcast',
        isBluff: true,
        rngSeed: s * 97,
      });
      expect('hollywoodKind' in m).toBe(false);
      expect('hollywoodKind' in b).toBe(false);
      expect(m).toEqual(b);
      expect(m.isHollywooding).toBe(b.isHollywooding);
      expect(m.thinkMs).toBe(b.thinkMs);
      if (m.isHollywooding) {
        expect(m.tier).toBe('dramatic');
        monsterHollywood += 1;
        bluffHollywood += 1;
      }
    }
    const rate = monsterHollywood / TRIALS;
    expect(rate).toBeGreaterThan(0.15);
    expect(rate).toBeLessThan(0.21);
    expect(monsterHollywood).toBe(bluffHollywood);

    // Non-hollywood mascot & Relaxed difficulty never Hollywood
    for (let s = 1; s <= 100; s += 1) {
      expect(
        computeHumanTimingDecision({
          mascotId: 'clover',
          difficulty: 'master',
          decisionEntropy: 0.5,
          pacePreset: 'broadcast',
          isMonsterHand: true,
          rngSeed: s,
        }).isHollywooding,
      ).toBe(false);
      expect(
        computeHumanTimingDecision({
          mascotId: 'chameleon',
          difficulty: 'relaxed',
          decisionEntropy: 0.5,
          pacePreset: 'broadcast',
          isBluff: true,
          rngSeed: s,
        }).isHollywooding,
      ).toBe(false);
    }

    // D. Adaptive humanTempoEmaMs mirroring: Camille mirrors strongly (0.82x..1.22x) vs subtle ±15% on others
    const camFast = computeHumanTimingDecision({
      mascotId: 'chameleon',
      difficulty: 'club',
      decisionEntropy: 0.5,
      pacePreset: 'broadcast',
      humanTempoEmaMs: 500,
      rngSeed: 42,
    });
    const camSlow = computeHumanTimingDecision({
      mascotId: 'chameleon',
      difficulty: 'club',
      decisionEntropy: 0.5,
      pacePreset: 'broadcast',
      humanTempoEmaMs: 3200,
      rngSeed: 42,
    });
    const ratioCam = camSlow.thinkMs / camFast.thinkMs;
    expect(ratioCam).toBeGreaterThan(1.42);
    expect(ratioCam).toBeLessThan(1.55); // 1.22 / 0.82 ≈ 1.488

    const gusFast = computeHumanTimingDecision({
      mascotId: 'barnaby',
      difficulty: 'club',
      decisionEntropy: 0.5,
      pacePreset: 'broadcast',
      humanTempoEmaMs: 400,
      rngSeed: 42,
    });
    const gusSlow = computeHumanTimingDecision({
      mascotId: 'barnaby',
      difficulty: 'club',
      decisionEntropy: 0.5,
      pacePreset: 'broadcast',
      humanTempoEmaMs: 3200,
      rngSeed: 42,
    });
    const ratioGus = gusSlow.thinkMs / gusFast.thinkMs;
    expect(ratioGus).toBeGreaterThan(1.25);
    expect(ratioGus).toBeLessThan(1.40); // 1.15 / 0.85 ≈ 1.353

    // E. Parallel staggered bystander reactions stay strictly within [60, 180]ms
    const dramaticWithBystanders = computeHumanTimingDecision({
      mascotId: 'vesper',
      difficulty: 'club',
      decisionEntropy: 0.88,
      pacePreset: 'broadcast',
      dramaticContext: 'queen_drop',
      bystanders: [
        { seatId: 'cpu-2', mascotId: 'aldous', role: 'victim' },
        { seatId: 'cpu-3', mascotId: 'clover', role: 'rival' },
        { seatId: 'cpu-4', mascotId: 'peacock', role: 'rival' },
      ],
      rngSeed: 77,
    });
    expect(dramaticWithBystanders.bystanderReactions.length).toBeGreaterThan(0);
    for (const r of dramaticWithBystanders.bystanderReactions) {
      expect(r.delayMs).toBeGreaterThanOrEqual(60);
      expect(r.delayMs).toBeLessThanOrEqual(180);
    }
    const aldousReaction = dramaticWithBystanders.bystanderReactions.find(
      (r) => r.mascotId === 'aldous',
    );
    if (aldousReaction) {
      expect(aldousReaction.expr).toBe('shell_retract');
    }

    // F. Human Poker-TV Pacing Locks in Normal (1.00x) + 'fast'|'normal'|'relaxed' aliases
    for (let s = 1; s <= 40; s += 1) {
      const snapN = computeHumanTimingDecision({
        mascotId: ALL_MASCOTS[s % ALL_MASCOTS.length],
        difficulty: 'club',
        decisionEntropy: 0.12,
        pacePreset: 'normal',
        humanTempoEmaMs: 1400,
        isForcedOrTrivial: true,
        rngSeed: 5000 + s,
      });
      expect(snapN.tier).toBe('snap');
      expect(snapN.pacePreset).toBe('broadcast');
      expect(snapN.paceProfile).toBe('normal');
      expect(snapN.thinkMs).toBeGreaterThanOrEqual(1000);
      expect(snapN.thinkMs).toBeLessThanOrEqual(1850);
      expect(snapN.postHumanSettleMs).toBeGreaterThanOrEqual(1200);
      expect(snapN.postHumanSettleMs).toBeLessThanOrEqual(1300);

      const considerN = computeHumanTimingDecision({
        mascotId: ALL_MASCOTS[s % ALL_MASCOTS.length],
        difficulty: 'club',
        decisionEntropy: 0.48,
        pacePreset: 'normal',
        humanTempoEmaMs: 1400,
        rngSeed: 6000 + s,
      });
      expect(considerN.tier).toBe('consider');
      expect(considerN.thinkMs).toBeGreaterThanOrEqual(1450);
      expect(considerN.thinkMs).toBeLessThanOrEqual(2750);
      expect(considerN.thinkingPhaseSchedule).toBeDefined();
      expect(considerN.thinkingPhaseSchedule!.scanningHandEndMs).toBeLessThan(
        considerN.thinkingPhaseSchedule!.consideringCardEndMs,
      );

      const dramaticN = computeHumanTimingDecision({
        mascotId: ALL_MASCOTS[s % ALL_MASCOTS.length],
        difficulty: 'club',
        decisionEntropy: 0.84,
        pacePreset: 'normal',
        humanTempoEmaMs: 1400,
        dramaticContext: 'queen_drop',
        rngSeed: 7000 + s,
      });
      expect(dramaticN.tier).toBe('dramatic');
      expect(dramaticN.thinkMs).toBeGreaterThanOrEqual(1800);
      expect(dramaticN.thinkMs).toBeLessThanOrEqual(4100);
      expect(dramaticN.falsePull).toBe(true);

      const fastN = computeHumanTimingDecision({
        mascotId: ALL_MASCOTS[s % ALL_MASCOTS.length],
        difficulty: 'club',
        decisionEntropy: 0.48,
        pacePreset: 'fast',
        humanTempoEmaMs: 1400,
        rngSeed: 6000 + s,
      });
      const relaxedN = computeHumanTimingDecision({
        mascotId: ALL_MASCOTS[s % ALL_MASCOTS.length],
        difficulty: 'club',
        decisionEntropy: 0.48,
        pacePreset: 'relaxed',
        humanTempoEmaMs: 1400,
        rngSeed: 6000 + s,
      });
      expect(fastN.paceProfile).toBe('fast');
      expect(relaxedN.paceProfile).toBe('relaxed');
      expect(fastN.thinkMs).toBeLessThan(considerN.thinkMs);
      expect(considerN.thinkMs).toBeLessThan(relaxedN.thinkMs);
    }
  });

  it('7. buildPostHandBroadcastSummary builds bounded 0..100 curves, single turning point, valid zero-ellipsis copy, revealed hands & bluff confessions across all 6 games', () => {
    const games = [
      {
        gameId: 'classic_war' as const,
        history: [
          { seq: 1, actorId: 'human', actorName: 'You', kind: 'duel_win', cards: [c('hearts', 10)] },
          { seq: 2, actorId: 'human', actorName: 'You', kind: 'war_win', cards: [c('spades', 14), c('hearts', 13)] },
        ],
      },
      {
        gameId: 'hearts' as const,
        history: [
          { seq: 1, actorId: 'cpu-1', actorName: 'Cleo', kind: 'trick_win', pointsDelta: 2 },
          { seq: 2, actorId: 'cpu-1', actorName: 'Cleo', victimId: 'human', victimName: 'You', kind: 'trick_win', cards: [c('spades', 12)], pointsDelta: 13 },
        ],
      },
      {
        gameId: 'go_fish' as const,
        history: [
          { seq: 1, actorId: 'human', actorName: 'You', kind: 'ask_hit', cards: [c('spades', 13)] },
          { seq: 2, actorId: 'human', actorName: 'You', kind: 'hook_win', cards: [c('hearts', 13), c('clubs', 13)], pointsDelta: 40 },
        ],
      },
      {
        gameId: 'old_maid' as const,
        history: [
          { seq: 1, actorId: 'human', actorName: 'You', kind: 'pick_pair', cards: [c('diamonds', 7)] },
          { seq: 2, actorId: 'cpu-1', actorName: 'Gus', kind: 'old_maid_caught', cards: [c('spades', 12)] },
        ],
      },
      {
        gameId: 'gin_rummy' as const,
        history: [
          { seq: 1, actorId: 'cpu-1', actorName: 'Cleo', kind: 'draw_discard', cards: [c('clubs', 9)] },
          { seq: 2, actorId: 'human', actorName: 'You', kind: 'undercut', pointsDelta: 29 },
        ],
      },
      {
        gameId: 'crazy_eights' as const,
        history: [
          { seq: 1, actorId: 'cpu-1', actorName: 'Jinx', kind: 'play_card', cards: [c('hearts', 5)] },
          { seq: 2, actorId: 'human', actorName: 'You', kind: 'wild_suit', cards: [c('clubs', 8)] },
          { seq: 3, actorId: 'human', actorName: 'You', kind: 'hand_win', cards: [c('clubs', 14)] },
        ],
      },
    ];

    for (const g of games) {
      const summary = buildPostHandBroadcastSummary({
        gameId: g.gameId,
        handNumber: 2,
        winnerId: 'human',
        winnerName: 'You',
        players: [
          { id: 'human', name: 'You', isHuman: true, hand: [c('spades', 14), c('hearts', 7)] },
          { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [c('clubs', 12), c('diamonds', 4)] },
        ],
        history: g.history,
        bluffEvents: [
          { mascotId: 'vesper', actorName: 'Cleo', turn: 3, wasBluff: true, fooledHuman: true },
          { mascotId: 'barnaby', actorName: 'Gus', turn: 4, wasBluff: false, fooledHuman: false },
        ],
      });

      expect(summary.gameId).toBe(g.gameId);
      expect(validateBroadcastText(summary.turningPoint.headline, TURNING_POINT_HEADLINE_MAX_CHARS).valid).toBe(true);
      expect(validateBroadcastText(summary.turningPoint.subline, TURNING_POINT_SUBLINE_MAX_CHARS).valid).toBe(true);
      expect(summary.turningPoint.swingPct).toBeGreaterThanOrEqual(0);
      expect(summary.turningPoint.swingPct).toBeLessThanOrEqual(100);

      // Win probability curve strictly 0..100 with EXACTLY ONE turning point marker
      let tpMarkers = 0;
      for (const pt of summary.winProbCurve) {
        expect(pt.humanWinPct).toBeGreaterThanOrEqual(0);
        expect(pt.humanWinPct).toBeLessThanOrEqual(100);
        if (pt.isTurningPoint) tpMarkers += 1;
      }
      expect(tpMarkers).toBe(1);

      // Revealed hands populated cleanly
      expect(summary.revealedHands['human']).toHaveLength(2);
      expect(summary.revealedHands['cpu-1']).toHaveLength(2);

      // Only genuine bluffs confessed
      expect(summary.bluffConfessions).toHaveLength(1);
      expect(summary.bluffConfessions[0].mascotId).toBe('vesper');
      expect(validateBroadcastText(summary.bluffConfessions[0].line, MOBILE_ACTIVE_BANTER_MAX_CHARS).valid).toBe(true);
    }

    // Empty history edge case stays valid
    const emptySummary = buildPostHandBroadcastSummary({
      gameId: 'classic_war',
      handNumber: 1,
      winnerId: 'cpu-1',
      winnerName: 'Gus',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
      ],
      history: [],
    });
    expect(emptySummary.winProbCurve).toHaveLength(2);
    expect(emptySummary.winProbCurve.filter((p) => p.isTurningPoint)).toHaveLength(1);
  });

  it('8. Poker 7-card evaluator, zero-peeking Pot Odds & Outs, All-In Equity & 6-Deck Blackjack Bust Math match exact textbook combinatorics', () => {
    // A. 7-Card Poker Hand Ranking Torture Tests
    const royalFlush = evaluatePokerHand([
      c('spades', 14), c('spades', 13), c('spades', 12), c('spades', 11), c('spades', 10),
      c('hearts', 2), c('clubs', 3),
    ]);
    const steelWheel = evaluatePokerHand([
      c('hearts', 14), c('hearts', 2), c('hearts', 3), c('hearts', 4), c('hearts', 5),
      c('spades', 13), c('clubs', 12),
    ]);
    const quads = evaluatePokerHand([
      c('spades', 8), c('hearts', 8), c('diamonds', 8), c('clubs', 8),
      c('spades', 14), c('hearts', 2), c('clubs', 3),
    ]);
    const doubleTripsBoat = evaluatePokerHand([
      c('spades', 13), c('hearts', 13), c('diamonds', 13),
      c('spades', 9), c('hearts', 9), c('diamonds', 9), c('clubs', 14),
    ]);
    const queensFullOfAces = evaluatePokerHand([
      c('spades', 12), c('hearts', 12), c('diamonds', 12),
      c('spades', 14), c('hearts', 14), c('clubs', 2), c('diamonds', 3),
    ]);
    const flushPlusUnrelatedStraight = evaluatePokerHand([
      // Flush in spades (A-9-7-4-2) + straight (5-6-7-8-9) across mixed suits -> MUST be Flush, NOT Straight Flush!
      c('spades', 14), c('spades', 9), c('spades', 7), c('spades', 4), c('spades', 2),
      c('hearts', 8), c('clubs', 6),
    ]);
    const wheelStraight = evaluatePokerHand([
      c('spades', 14), c('hearts', 2), c('diamonds', 3), c('clubs', 4), c('spades', 5),
      c('hearts', 13), c('clubs', 11),
    ]);
    const threePairsHighKicker = evaluatePokerHand([
      c('spades', 13), c('hearts', 13), c('diamonds', 12), c('clubs', 12),
      c('spades', 11), c('hearts', 11), c('clubs', 2),
    ]);
    const twoPairLowerKicker = evaluatePokerHand([
      c('spades', 13), c('hearts', 13), c('diamonds', 12), c('clubs', 12),
      c('spades', 10), c('hearts', 4), c('clubs', 2),
    ]);

    expect(royalFlush.category).toBe('straight_flush');
    expect(steelWheel.category).toBe('straight_flush');
    expect(royalFlush.score).toBeGreaterThan(steelWheel.score);
    expect(steelWheel.score).toBeGreaterThan(quads.score);
    expect(quads.score).toBeGreaterThan(doubleTripsBoat.score);
    expect(doubleTripsBoat.category).toBe('full_house');
    expect(doubleTripsBoat.score).toBeGreaterThan(queensFullOfAces.score);
    expect(flushPlusUnrelatedStraight.category).toBe('flush');
    expect(queensFullOfAces.score).toBeGreaterThan(flushPlusUnrelatedStraight.score);
    expect(flushPlusUnrelatedStraight.score).toBeGreaterThan(wheelStraight.score);
    expect(wheelStraight.category).toBe('straight');
    expect(threePairsHighKicker.category).toBe('two_pair');
    expect(threePairsHighKicker.score).toBeGreaterThan(twoPairLowerKicker.score);

    // B. Zero-Peeking Pot Odds & Exact Outs
    // 1) Pure Flush Draw (7♠ 6♠ on A♠ K♠ 2♦) -> 9 outs, 19.15% turn, 34.97% flop-to-river
    const flushDraw = computePokerPotOddsAndOuts(
      [c('spades', 7), c('spades', 6)],
      [c('spades', 14), c('spades', 13), c('diamonds', 2)],
      100,
      50,
    );
    expect(flushDraw.totalOuts).toBe(9);
    expect(flushDraw.potOddsPct).toBe(33.33);
    expect(flushDraw.turnHitPct).toBe(19.15);
    expect(flushDraw.riverHitPct).toBe(19.57);
    expect(flushDraw.flopToRiverPct).toBe(34.97);
    expect(flushDraw.isProfitableCall).toBe(true);

    // 2) Flush Draw + 2 Overcards (A♠ K♠ on J♠ 7♠ 2♦) -> 15 outs (9 flush + 6 overs, zero double count)
    const flushPlusOvers = computePokerPotOddsAndOuts(
      [c('spades', 14), c('spades', 13)],
      [c('spades', 11), c('spades', 7), c('diamonds', 2)],
      120,
      40,
    );
    expect(flushPlusOvers.totalOuts).toBe(15);
    expect(flushPlusOvers.potOddsPct).toBe(25);

    // 3) Open-Ended Straight Draw (8♣ 7♦ on K♠ 6♥ 5♣) -> 8 outs
    const oesd = computePokerPotOddsAndOuts(
      [c('clubs', 8), c('diamonds', 7)],
      [c('spades', 13), c('hearts', 6), c('clubs', 5)],
      80,
      20,
    );
    expect(oesd.totalOuts).toBe(8);

    // 4) Combo Flush + OESD (8♠ 7♠ on A♦ 6♠ 5♠) -> 15 unique outs (9 flush + 6 non-spade straight)
    const monsterCombo = computePokerPotOddsAndOuts(
      [c('spades', 8), c('spades', 7)],
      [c('diamonds', 14), c('spades', 6), c('spades', 5)],
      100,
      0,
    );
    expect(monsterCombo.totalOuts).toBe(15);
    expect(monsterCombo.potOddsRatioLabel).toBe('FREE');
    expect(monsterCombo.isProfitableCall).toBe(true);

    // 5) Pocket Pair to Set (8♠ 8♦ on K♣ 9♥ 2♠) -> 2 outs
    const setDraw = computePokerPotOddsAndOuts(
      [c('spades', 8), c('diamonds', 8)],
      [c('clubs', 13), c('hearts', 9), c('spades', 2)],
      100,
      50,
    );
    expect(setDraw.totalOuts).toBe(2);

    // 6) Board-only straight on Turn (2♠ 3♦ on 5♠ 6♥ 7♦ 8♣) -> 0 fake outs!
    const boardStraightTrap = computePokerPotOddsAndOuts(
      [c('spades', 2), c('diamonds', 3)],
      [c('spades', 5), c('hearts', 6), c('diamonds', 7), c('clubs', 8)],
      100,
      50,
    );
    expect(boardStraightTrap.totalOuts).toBe(0);

    // C. Real All-In Equity (Turn exact, deadCards, Drawing Dead, Flop exact, River Split, 6-Max Flop, Pre-Flop AA vs KK)
    const turnExact = computePokerAllInEquity(
      [
        { seatId: 'hero', holeCards: [c('spades', 14), c('spades', 13)] },
        { seatId: 'villain', holeCards: [c('hearts', 12), c('diamonds', 12)] },
      ],
      [c('spades', 9), c('spades', 4), c('clubs', 2), c('diamonds', 7)],
    );
    expect(turnExact.exact).toBe(true);
    expect(turnExact.boardsEvaluated).toBe(44);
    expect(turnExact.seats[0].outsCards).toHaveLength(15); // 9 spades (incl. Q♠!) + 3 Aces + 3 Kings
    expect(turnExact.seats[0].winPct).toBe(34.09);
    expect(turnExact.seats[1].winPct).toBe(65.91);
    expect(turnExact.seats[0].equityPct + turnExact.seats[1].equityPct).toBeCloseTo(100, 1);

    // Dead card removes 1 spade out cleanly
    const turnWithDead = computePokerAllInEquity(
      [
        { seatId: 'hero', holeCards: [c('spades', 14), c('spades', 13)] },
        { seatId: 'villain', holeCards: [c('hearts', 12), c('diamonds', 12)] },
      ],
      [c('spades', 9), c('spades', 4), c('clubs', 2), c('diamonds', 7)],
      [c('spades', 11)],
    );
    expect(turnWithDead.boardsEvaluated).toBe(43);
    expect(turnWithDead.seats[0].outsCards).toHaveLength(14);

    // Drawing Dead detection (KK vs Quad Aces on Turn)
    const drawingDead = computePokerAllInEquity(
      [
        { seatId: 'kk', holeCards: [c('hearts', 13), c('diamonds', 13)] },
        { seatId: 'aa', holeCards: [c('spades', 14), c('clubs', 14)] },
      ],
      [c('hearts', 14), c('diamonds', 14), c('clubs', 7), c('spades', 2)],
    );
    expect(drawingDead.seats[0].isDrawingDead).toBe(true);
    expect(drawingDead.seats[0].equityPct).toBe(0);
    expect(drawingDead.seats[1].equityPct).toBe(100);

    // Flop exact C(45, 2) = 990 boards
    const flopExact = computePokerAllInEquity(
      [
        { seatId: 'aks', holeCards: [c('spades', 14), c('spades', 13)] },
        { seatId: 'qq', holeCards: [c('hearts', 12), c('diamonds', 12)] },
      ],
      [c('spades', 9), c('spades', 4), c('clubs', 2)],
    );
    expect(flopExact.exact).toBe(true);
    expect(flopExact.boardsEvaluated).toBe(990);
    expect(flopExact.seats[0].equityPct).toBeGreaterThan(52); // Flush draw + 2 overs is slight favorite over QQ!
    expect(flopExact.seats[0].equityPct + flopExact.seats[1].equityPct).toBeCloseTo(100, 1);

    // River Split Pot (Board plays Broadway)
    const riverSplit = computePokerAllInEquity(
      [
        { seatId: 'p1', holeCards: [c('spades', 2), c('diamonds', 3)] },
        { seatId: 'p2', holeCards: [c('clubs', 4), c('hearts', 5)] },
      ],
      [c('spades', 14), c('hearts', 13), c('diamonds', 12), c('clubs', 11), c('spades', 10)],
    );
    expect(riverSplit.exact).toBe(true);
    expect(riverSplit.boardsEvaluated).toBe(1);
    expect(riverSplit.seats[0].tiePct).toBe(100);
    expect(riverSplit.seats[0].equityPct).toBe(50);
    expect(riverSplit.seats[1].equityPct).toBe(50);

    // 6-Max Flop exact enumeration C(37, 2) = 666 boards
    const sixMaxFlop = computePokerAllInEquity(
      [
        { seatId: 's1', holeCards: [c('spades', 14), c('hearts', 14)] },
        { seatId: 's2', holeCards: [c('diamonds', 13), c('clubs', 13)] },
        { seatId: 's3', holeCards: [c('spades', 11), c('spades', 10)] },
        { seatId: 's4', holeCards: [c('hearts', 9), c('diamonds', 9)] },
        { seatId: 's5', holeCards: [c('clubs', 8), c('clubs', 7)] },
        { seatId: 's6', holeCards: [c('hearts', 6), c('diamonds', 5)] },
      ],
      [c('spades', 9), c('spades', 4), c('clubs', 2)],
    );
    expect(sixMaxFlop.exact).toBe(true);
    expect(sixMaxFlop.boardsEvaluated).toBe(666);
    const sixMaxSum = sixMaxFlop.seats.reduce((acc, s) => acc + s.equityPct, 0);
    expect(Math.abs(sixMaxSum - 100)).toBeLessThanOrEqual(0.1);

    // Pre-Flop AA vs KK (~81.9% vs 18.1%)
    const preflopAaKk = computePokerAllInEquity(
      [
        { seatId: 'aa', holeCards: [c('spades', 14), c('hearts', 14)] },
        { seatId: 'kk', holeCards: [c('diamonds', 13), c('clubs', 13)] },
      ],
      [],
    );
    expect(preflopAaKk.exact).toBe(false);
    expect(preflopAaKk.seats[0].equityPct).toBeGreaterThan(79);
    expect(preflopAaKk.seats[0].equityPct).toBeLessThan(85);
    expect(
      Math.abs(preflopAaKk.seats[0].equityPct + preflopAaKk.seats[1].equityPct - 100),
    ).toBeLessThanOrEqual(0.1);

    // D. Exact 6-Deck Blackjack Dealer Bust & Shoe Penetration
    const bj6S17 = getBlackjackDealerBustPct(6, 's17', {
      remainingCards: 156,
      totalCards: 312,
      cutCardDepthCards: 69,
    });
    const bj6H17 = getBlackjackDealerBustPct(6, 'h17');
    const bjAceS17 = getBlackjackDealerBustPct(14, 's17', {
      remainingCards: 80,
      totalCards: 312,
      cutCardDepthCards: 69,
    });
    const bjAceH17 = getBlackjackDealerBustPct(14, 'h17');
    const bjKingS17 = getBlackjackDealerBustPct(13, 's17');

    expect(bj6S17.bustPct).toBe(42.28);
    expect(bj6H17.bustPct).toBe(43.93);
    expect(bj6S17.shoePenetrationPct).toBe(50);
    expect(bj6S17.cardsUntilCutCard).toBe(87);
    expect(bj6S17.isNearShuffle).toBe(false);

    expect(bjAceS17.bustPct).toBe(11.55);
    expect(bjAceH17.bustPct).toBe(13.91);
    expect(bjAceS17.natural21RiskPct).toBe(30.87);
    expect(bjAceS17.bustPctAfterNoBlackjack).toBe(16.70);
    expect(bjAceS17.isNearShuffle).toBe(true); // 80 - 69 = 11 <= 20

    expect(bjKingS17.bustPct).toBe(21.25);
    expect(bjKingS17.natural21RiskPct).toBe(7.72);
    expect(bjKingS17.bustPctAfterNoBlackjack).toBe(23.02);
  });

  it('9. Edge-case hardening: monotone flush->Royal Flush out, Full House->Quads out, post-War cleared-pot chyron, and NaN/negative guards', () => {
    // Already made Flush on flop (A♠ K♠ on Q♠ J♠ 2♠) -> T♠ completes Royal Flush (1 out!)
    const royalOut = computePokerPotOddsAndOuts(
      [c('spades', 14), c('spades', 13)],
      [c('spades', 12), c('spades', 11), c('spades', 2)],
      200,
      50,
    );
    expect(royalOut.currentCategory).toBe('flush');
    expect(royalOut.outCards.map((x) => x.id)).toEqual(['spades-10']);

    // Already made Full House (A♠ A♦ on A♣ K♥ K♦) -> A♥ makes Quad Aces (1 out; K♠/K♣ would make board trips/quads? Wait: K♠/K♣ makes KKKK beating AAAKK!)
    // Actually K♠/K♣ on A♣ K♥ K♦ makes KKKK-A for hero? Wait: K♠/K♣ gives BOARD KKK-K (quads on board, boardEval == KKKKA == nextEval? No, boardEval on A♣ K♥ K♦ K♠ is 4 cards -> add K♠: board has KKK-A, hero has A♠ A♦ -> still AAAKK vs KKKAA, wait: K♠ gives board K♥ K♦ K♠ A♣, NOT quads!).
    // On Turn (A♣ K♥ K♦ 2♣), A♥ gives hero Quad Aces (1 out), K♠/K♣ only make KKKAA which is still full house (not > category 6).
    const quadsOut = computePokerPotOddsAndOuts(
      [c('spades', 14), c('diamonds', 14)],
      [c('clubs', 14), c('hearts', 13), c('diamonds', 13), c('clubs', 2)],
      200,
      50,
    );
    expect(quadsOut.currentCategory).toBe('full_house');
    expect(quadsOut.outCards.map((x) => x.id)).toEqual(['hearts-14']);

    // Post-resolution 10-card War with 0 Royals and cleared live pot still fires BIG WAR POT
    const clearedPotReveal = buildWarSpoilsRevealState(
      [
        { ownerId: 'human', card: c('spades', 8), faceUp: true },
        { ownerId: 'cpu-1', card: c('hearts', 8), faceUp: true },
        { ownerId: 'human', card: c('clubs', 2), faceUp: false },
        { ownerId: 'human', card: c('clubs', 3), faceUp: false },
        { ownerId: 'human', card: c('clubs', 4), faceUp: false },
        { ownerId: 'cpu-1', card: c('diamonds', 2), faceUp: false },
        { ownerId: 'cpu-1', card: c('diamonds', 3), faceUp: false },
        { ownerId: 'cpu-1', card: c('diamonds', 4), faceUp: false },
      ],
      'human',
      'You',
      'south',
      { humanCard: c('spades', 10), cpuCard: c('hearts', 9), winnerId: 'human', wasWar: true },
      Number.NaN,
    );
    expect(clearedPotReveal.warDepth).toBe(0);
    expect(clearedPotReveal.spoilsCount).toBe(10);
    const postWarChyron = computePublicBroadcastChyron({
      gameId: 'classic_war',
      potSize: 0,
      warDepth: 0,
      warSpoilsReveal: clearedPotReveal,
    });
    expect(postWarChyron).not.toBeNull();
    expect(postWarChyron!.badge).toBe('BIG WAR POT');

    // NaN / negative guards on ghost slip & Blackjack shoe
    const nanSlip = buildFeltGhostSlip({
      id: 'nan-slip',
      kind: 'gin_stock_draw',
      actorId: 'cpu-1',
      fromSeat: 'pond',
      toSeat: 'north',
      faceDownCount: Number.NaN,
      visibleCards: [c('spades', 14)],
    });
    expect(nanSlip.visibleCards).toEqual([]);
    expect(nanSlip.faceDownCount).toBe(1);

    const nanBj = getBlackjackDealerBustPct(6, 's17', {
      remainingCards: Number.NaN,
      totalCards: Number.NaN,
      cutCardDepthCards: Number.NaN,
    });
    expect(Number.isFinite(nanBj.shoePenetrationPct)).toBe(true);
    expect(nanBj.shoePenetrationPct).toBe(0);
  });

  it('10. Red-team adversarial probes: 4-card two-pair, board SF/quads non-outs, two-pair board overs, starved deck, exact BJ post-peek, fallback text, anti-tell seed, 6-max wave, Hearts Q♠ direction & 10,000-hand brute-force evaluator proof', () => {
    // 1) fitBroadcastText / buildFeltGhostSlip with empty or ellipsis-only strings must use fallback!
    expect(fitBroadcastText('...', CHYRON_BADGE_MAX_CHARS, 'BIG PLAY')).toBe('BIG PLAY');
    expect(fitBroadcastText('   ', CHYRON_BADGE_MAX_CHARS, 'BIG PLAY')).toBe('BIG PLAY');
    expect(fitBroadcastText('...', 8, 'Very long fallback text')).toBe('Very');
    expect(validateBroadcastText('hello', Number.NaN).valid).toBe(false);
    expect(fitBroadcastText('hello', Number.NaN, 'OK')).toBe('hello');
    const ellipsisSlip = buildFeltGhostSlip({
      id: 'ellipsis-slip',
      kind: 'gin_stock_draw',
      actorId: 'cpu-1',
      actorName: 'Cleo',
      fromSeat: 'pond',
      toSeat: 'north',
      label: '...',
    });
    expect(validateBroadcastText(ellipsisSlip.label, GHOST_SLIP_LABEL_MAX_CHARS).valid).toBe(true);
    expect(ellipsisSlip.label).toBe('Cleo drew stock');

    // Nameless ghost slip uses properly capitalized fallback
    const namelessSlip = buildFeltGhostSlip({
      id: 'nameless-slip',
      kind: 'gin_stock_draw',
      actorId: 'cpu-1',
      fromSeat: 'pond',
      toSeat: 'north',
    });
    expect(namelessSlip.label).toBe('Stock draw');

    // 2) evaluatePokerHand on 4-card Two Pair must match score >> 20 === 2 ('two_pair')
    const fourCardTwoPair = evaluatePokerHand([
      c('spades', 7),
      c('hearts', 7),
      c('diamonds', 2),
      c('clubs', 2),
    ]);
    expect(fourCardTwoPair.category).toBe('two_pair');
    expect(fourCardTwoPair.categoryIndex).toBe(2);
    expect(fourCardTwoPair.score >> 20).toBe(2);

    // 3) computePokerPotOddsAndOuts: Board Royal/SF trap (Hero 2♠ 3♦ on K♠ Q♠ J♠ T♠ -> 0 outs!)
    const boardSfTrap = computePokerPotOddsAndOuts(
      [c('spades', 2), c('diamonds', 3)],
      [c('spades', 13), c('spades', 12), c('spades', 11), c('spades', 10)],
      100,
      50,
    );
    expect(boardSfTrap.totalOuts).toBe(0);

    // Hero J♠ 3♦ on A♠ K♠ Q♠ 2♠ -> T♠ IS a genuine Royal Flush out (1 out)
    const realRoyalFromFlush = computePokerPotOddsAndOuts(
      [c('spades', 11), c('diamonds', 3)],
      [c('spades', 14), c('spades', 13), c('spades', 12), c('spades', 2)],
      100,
      50,
    );
    expect(realRoyalFromFlush.outCards.map((x) => x.id)).toEqual(['spades-10']);

    // 4) computePokerPotOddsAndOuts: Board Quads trap on BOTH Flop and Turn — 7♣ MUST be excluded!
    // On Flop 7♠ 7♥ 7♦ with Hero 2♦ 3♣: 7♣ makes Board Quads (NOT an out!), while 2s & 3s make Hero Full Houses (6 outs).
    const boardQuadsFlop = computePokerPotOddsAndOuts(
      [c('diamonds', 2), c('clubs', 3)],
      [c('spades', 7), c('hearts', 7), c('diamonds', 7)],
      100,
      50,
    );
    expect(boardQuadsFlop.outCards.map((x) => x.id)).not.toContain('clubs-7');
    expect(boardQuadsFlop.totalOuts).toBe(6);

    // On Turn 7♠ 7♥ 7♦ 2♠ with Hero 4♦ 3♣: 7♣ (Board Quads) & 2s (Board Full House) MUST be excluded; only 4s & 3s count (6 outs).
    const boardQuadsTurn = computePokerPotOddsAndOuts(
      [c('diamonds', 4), c('clubs', 3)],
      [c('spades', 7), c('hearts', 7), c('diamonds', 7), c('spades', 2)],
      100,
      50,
    );
    expect(boardQuadsTurn.outCards.map((x) => x.id)).not.toContain('clubs-7');
    expect(boardQuadsTurn.outCards.some((x) => x.rank === 2)).toBe(false);
    expect(boardQuadsTurn.totalOuts).toBe(6);

    // Pure 0-out Board Quads trap: Hero K♠ K♦ (Full House 777KK) on Turn Q♠ 7♥ 7♦ 7♣ -> 7♠ makes Board Quads (0 outs!)
    const boardQuadsFromBoat = computePokerPotOddsAndOuts(
      [c('spades', 13), c('diamonds', 13)],
      [c('spades', 12), c('hearts', 7), c('diamonds', 7), c('clubs', 7)],
      100,
      50,
    );
    expect(boardQuadsFromBoat.totalOuts).toBe(0);

    // 5) computePokerPotOddsAndOuts: Two-Pair board overcard outs (A♦ K♣ on 7♠ 7♥ 2♦ 2♣ -> 6 outs!)
    const twoPairBoardOvers = computePokerPotOddsAndOuts(
      [c('diamonds', 14), c('clubs', 13)],
      [c('spades', 7), c('hearts', 7), c('diamonds', 2), c('clubs', 2)],
      100,
      50,
    );
    expect(twoPairBoardOvers.totalOuts).toBe(6);

    // 6) computePokerAllInEquity: starved deck (too many deadCards) never corrupts with undefined cards
    const dead45: Card[] = [];
    for (const s of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      for (const r of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const) {
        const id = `${s}-${r}`;
        if (!['spades-14', 'hearts-14', 'diamonds-13', 'clubs-13'].includes(id) && dead45.length < 45) {
          dead45.push(c(s, r));
        }
      }
    }
    const starved = computePokerAllInEquity(
      [
        { seatId: 'aa', holeCards: [c('spades', 14), c('hearts', 14)] },
        { seatId: 'kk', holeCards: [c('diamonds', 13), c('clubs', 13)] },
      ],
      [],
      dead45,
    );
    expect(starved.boardsEvaluated).toBe(0);
    expect(starved.seats.every((s) => Number.isFinite(s.equityPct))).toBe(true);
    expect(starved.seats.every((s) => !s.isFavorite && !s.isDrawingDead)).toBe(true);

    // 7) Exact 6-deck Blackjack post-peek bust % without 0.01% double-rounding drift
    expect(getBlackjackDealerBustPct(14, 's17').bustPctAfterNoBlackjack).toBe(16.70);
    expect(getBlackjackDealerBustPct(14, 'h17').bustPctAfterNoBlackjack).toBe(20.13);
    expect(getBlackjackDealerBustPct(13, 's17').bustPctAfterNoBlackjack).toBe(23.02);

    // 8) Anti-tell fallback seed symmetry when rngSeed is omitted
    for (const entropy of [0.25, 0.45, 0.65, 0.85]) {
      const m = computeHumanTimingDecision({
        mascotId: 'vesper',
        difficulty: 'master',
        decisionEntropy: entropy,
        pacePreset: 'broadcast',
        isMonsterHand: true,
      });
      const b = computeHumanTimingDecision({
        mascotId: 'vesper',
        difficulty: 'master',
        decisionEntropy: entropy,
        pacePreset: 'broadcast',
        isBluff: true,
      });
      expect(m.isHollywooding).toBe(b.isHollywooding);
      expect(m.thinkMs).toBe(b.thinkMs);
    }

    // 9) 6-Max routine wave with isSixMaxRoutineWave: true stays <= 3500ms even at moderate entropy 0.35..0.50
    for (const entropy of [0.30, 0.35, 0.45, 0.50]) {
      const wave = Array.from({ length: 5 }, (_, idx) =>
        computeHumanTimingDecision({
          mascotId: 'aldous',
          difficulty: 'master',
          decisionEntropy: entropy,
          pacePreset: 'broadcast',
          humanTempoEmaMs: 4500,
          isSixMaxRoutineWave: true,
          rngSeed: 500 + idx,
        }),
      );
      expect(computeOverlappedWaveMs(wave)).toBeLessThanOrEqual(SIX_MAX_ROUTINE_WAVE_CEILING_MS);
    }

    // 10) Hearts Q♠ victim attribution: Cleo dropping Q♠ on Human MUST drop Human winProb, not raise it!
    const heartsVictim = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 1,
      winnerId: 'cpu-1',
      winnerName: 'Cleo',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          victimId: 'human',
          victimName: 'You',
          kind: 'trick_win',
          cards: [c('spades', 12)],
          pointsDelta: 13,
        },
        { seq: 2, actorId: 'cpu-1', actorName: 'Cleo', kind: 'trick_win', pointsDelta: 0 },
      ],
    });
    expect(heartsVictim.turningPoint.headline).toContain('Cleo dropped Q♠ on You');
    expect(heartsVictim.winProbCurve[1].humanWinPct).toBeLessThan(heartsVictim.winProbCurve[0].humanWinPct);

    // 11) Gin Rummy undercut: turningPoint.actorId matches defender who undercut, not knocker
    const ginUndercut = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      handNumber: 1,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [
        { seq: 1, actorId: 'cpu-1', actorName: 'Cleo', kind: 'knock', pointsDelta: 0 },
      ],
      ginShowdown: {
        knockerId: 'cpu-1',
        knockerName: 'Cleo',
        defenderId: 'human',
        defenderName: 'You',
        outcome: 'undercut',
        knockerMelds: [],
        knockerDeadwood: [],
        knockerDwPts: 8,
        defenderMelds: [],
        defenderLayoffs: [{ card: c('hearts', 5), targetMeldIndex: 0 }],
        defenderRemainingDeadwood: [],
        defenderFinalDwPts: 6,
        netPointsAwarded: 27,
      },
    });
    expect(ginUndercut.turningPoint.headline).toContain('You undercut Cleo');
    expect(ginUndercut.turningPoint.actorId).toBe('human');
    expect(ginUndercut.turningPoint.victimId).toBe('cpu-1');

    // 12) Public chyron edge cases: Hearts 26/26 MOON SHOT, NaN War pot, J♦ in current trick priority
    const moonShotChyron = computePublicBroadcastChyron({
      gameId: 'hearts',
      seatHandPoints: [
        { playerId: 'human', name: 'You', points: 26 },
        { playerId: 'cpu-1', name: 'Cleo', points: 0 },
      ],
      queenOfSpadesPlayed: true,
      heartsBroken: true,
      jackOfDiamondsMode: false,
    });
    expect(moonShotChyron?.badge).toBe('MOON SHOT!');

    const warNanPot = computePublicBroadcastChyron({
      gameId: 'classic_war',
      potSize: Number.NaN,
      warDepth: 0,
      warSpoilsReveal: {
        winnerId: 'human',
        winnerName: 'You',
        winnerCompass: 'south',
        spoilsCount: 12,
        burnedCardsRevealed: [],
        capturedRoyals: [],
        stolenFromLoserRoyals: [],
        warDepth: 1,
      },
    });
    expect(warNanPot?.badge).toBe('BIG WAR POT');

    const jackActiveChyron = computePublicBroadcastChyron({
      gameId: 'hearts',
      seatHandPoints: [
        { playerId: 'human', name: 'You', points: 2 },
        { playerId: 'cpu-1', name: 'Cleo', points: 1 },
      ],
      queenOfSpadesPlayed: false,
      heartsBroken: true,
      jackOfDiamondsMode: true,
      jackOfDiamondsPlayed: false,
      jackOfDiamondsInCurrentTrick: true,
      tricksRemaining: 5,
    });
    expect(jackActiveChyron?.badge).toBe('J♦ IN PLAY');

    // Hearts rawPenaltyPoints Moon Watch when shooter also grabbed J♦ (-10)
    const moonWithJack = computePublicBroadcastChyron({
      gameId: 'hearts',
      seatHandPoints: [
        { playerId: 'human', name: 'You', points: 4, rawPenaltyPoints: 14 },
        { playerId: 'cpu-1', name: 'Cleo', points: 0, rawPenaltyPoints: 0 },
      ],
      queenOfSpadesPlayed: true,
      heartsBroken: true,
      jackOfDiamondsMode: true,
      jackOfDiamondsPlayed: true,
    });
    expect(moonWithJack?.badge).toBe('MOON WATCH');

    // 13) 3-way split pot exact 1/3 share + 35-turn long hand summary without early flatlining
    const threeWaySplit = computePokerAllInEquity(
      [
        { seatId: 'p1', holeCards: [c('spades', 2), c('hearts', 3)] },
        { seatId: 'p2', holeCards: [c('diamonds', 2), c('clubs', 3)] },
        { seatId: 'p3', holeCards: [c('spades', 4), c('hearts', 5)] },
      ],
      [c('spades', 14), c('hearts', 13), c('diamonds', 12), c('clubs', 11), c('hearts', 10)],
    );
    expect(threeWaySplit.seats.map((s) => s.equityPct)).toEqual([33.33, 33.33, 33.33]);
    expect(threeWaySplit.seats.every((s) => s.tiePct === 100 && s.isFavorite)).toBe(true);

    // 35-turn War hand with mid-hand Double War stays expressive and aligns turningPoint.actorId
    const longWarHistory = Array.from({ length: 35 }, (_, idx) => {
      if (idx === 0) {
        return { seq: 1, actorId: 'human', actorName: 'You', kind: 'deal' };
      }
      if (idx === 18) {
        return {
          seq: idx + 1,
          actorId: 'cpu-1',
          actorName: 'Gus',
          kind: 'war_win',
          cards: [c('spades', 14), c('hearts', 13)],
        };
      }
      return {
        seq: idx + 1,
        actorId: idx % 3 === 0 ? 'cpu-1' : 'human',
        actorName: idx % 3 === 0 ? 'Gus' : 'You',
        kind: 'duel_win',
        cards: [c('clubs', 7)],
      };
    });
    const longWarSummary = buildPostHandBroadcastSummary({
      gameId: 'classic_war',
      handNumber: 1,
      winnerId: 'cpu-1',
      winnerName: 'Gus',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
      ],
      history: longWarHistory,
      warSpoilsReveals: [
        {
          winnerId: 'cpu-1',
          winnerName: 'Gus',
          winnerCompass: 'north',
          spoilsCount: 14,
          burnedCardsRevealed: [c('hearts', 12)],
          capturedRoyals: [c('spades', 14), c('hearts', 13), c('hearts', 12)],
          stolenFromLoserRoyals: [c('spades', 14)],
          warDepth: 2,
        },
      ],
    });
    // Deal event at step 1 does NOT shift win probability
    expect(longWarSummary.winProbCurve[1].humanWinPct).toBe(longWarSummary.winProbCurve[0].humanWinPct);
    expect(longWarSummary.winProbCurve.filter((p) => p.isTurningPoint)).toHaveLength(1);
    expect(longWarSummary.turningPoint.actorId).toBe('cpu-1');
    expect(validateBroadcastText(longWarSummary.turningPoint.headline, TURNING_POINT_HEADLINE_MAX_CHARS).valid).toBe(true);
    expect(validateBroadcastText(longWarSummary.turningPoint.subline, TURNING_POINT_SUBLINE_MAX_CHARS).valid).toBe(true);
  });

  it('11. Exhaustive 5,000-hand brute-force C(7,5) equivalence proof for evaluatePokerHand', () => {
    // Independent simple 5-card evaluator (no bitmask shortcuts) checking all 21 5-card subsets
    const eval5Independent = (five: readonly Card[]): number => {
      const counts = new Map<number, number>();
      for (const card of five) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
      const isFlush = five.every((card) => card.suit === five[0].suit);
      const uniqueRanks = [...counts.keys()].sort((a, b) => b - a);
      let straightHigh = 0;
      if (uniqueRanks.length === 5) {
        if (uniqueRanks[0] - uniqueRanks[4] === 4) {
          straightHigh = uniqueRanks[0];
        } else if (
          uniqueRanks[0] === 14 &&
          uniqueRanks[1] === 5 &&
          uniqueRanks[2] === 4 &&
          uniqueRanks[3] === 3 &&
          uniqueRanks[4] === 2
        ) {
          straightHigh = 5;
        }
      }
      const groups = [...counts.entries()].sort((a, b) =>
        b[1] !== a[1] ? b[1] - a[1] : b[0] - a[0],
      );
      if (isFlush && straightHigh > 0) return (8 << 20) | (straightHigh << 16);
      if (groups[0][1] === 4) return (7 << 20) | (groups[0][0] << 16) | (groups[1][0] << 12);
      if (groups[0][1] === 3 && groups[1][1] === 2) {
        return (6 << 20) | (groups[0][0] << 16) | (groups[1][0] << 12);
      }
      if (isFlush) {
        return (
          (5 << 20) |
          (uniqueRanks[0] << 16) |
          (uniqueRanks[1] << 12) |
          (uniqueRanks[2] << 8) |
          (uniqueRanks[3] << 4) |
          uniqueRanks[4]
        );
      }
      if (straightHigh > 0) return (4 << 20) | (straightHigh << 16);
      if (groups[0][1] === 3) {
        return (
          (3 << 20) |
          (groups[0][0] << 16) |
          (groups[1][0] << 12) |
          (groups[2][0] << 8)
        );
      }
      if (groups[0][1] === 2 && groups[1][1] === 2) {
        return (
          (2 << 20) |
          (groups[0][0] << 16) |
          (groups[1][0] << 12) |
          (groups[2][0] << 8)
        );
      }
      if (groups[0][1] === 2) {
        return (
          (1 << 20) |
          (groups[0][0] << 16) |
          (groups[1][0] << 12) |
          (groups[2][0] << 8) |
          (groups[3][0] << 4)
        );
      }
      return (
        (uniqueRanks[0] << 16) |
        (uniqueRanks[1] << 12) |
        (uniqueRanks[2] << 8) |
        (uniqueRanks[3] << 4) |
        uniqueRanks[4]
      );
    };

    const deck: Card[] = [];
    for (const s of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      for (const r of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const) {
        deck.push(c(s, r));
      }
    }

    // Deterministic LCG shuffle for 5,000 distinct random 7-card hands
    let seed = 0x13579bdf;
    const nextInt = (max: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % max;
    };

    for (let trial = 0; trial < 5000; trial += 1) {
      const pool = [...deck];
      const hand: Card[] = [];
      for (let k = 0; k < 7; k += 1) {
        const idx = k + nextInt(52 - k);
        const tmp = pool[k];
        pool[k] = pool[idx];
        pool[idx] = tmp;
        hand.push(pool[k]);
      }

      let best5 = -1;
      for (let a = 0; a < 7; a += 1) {
        for (let b = a + 1; b < 7; b += 1) {
          const five: Card[] = [];
          for (let i = 0; i < 7; i += 1) {
            if (i !== a && i !== b) five.push(hand[i]);
          }
          const sc = eval5Independent(five);
          if (sc > best5) best5 = sc;
        }
      }

      const fast = evaluatePokerHand(hand);
      expect(fast.score).toBe(best5);
      expect(fast.categoryIndex).toBe(best5 >> 20);
    }
  });

  it('12. Red-team polish wave regressions: P0-2 anti-leak Hollywooding, P1-1 Classic Hearts J♦, P1-2 Gin knock_win, P1-3 Old Maid blind_pick vs old_maid_caught, P1-6 Poker duplicate-card defenses & starved-deck flags', () => {
    // -----------------------------------------------------------------------
    // P0-2: hollywoodKind NEVER emitted on HumanTimingDecisionSpec + exact monster/bluff symmetry
    // -----------------------------------------------------------------------
    for (const mascotId of ['vesper', 'peacock', 'chameleon'] as const) {
      let sawHollywood = false;
      for (let seed = 1; seed <= 80; seed += 1) {
        const monsterSpec = computeHumanTimingDecision({
          mascotId,
          difficulty: 'master',
          decisionEntropy: 0.48,
          pacePreset: 'broadcast',
          isMonsterHand: true,
          rngSeed: seed * 131,
        });
        const bluffSpec = computeHumanTimingDecision({
          mascotId,
          difficulty: 'master',
          decisionEntropy: 0.48,
          pacePreset: 'broadcast',
          isBluff: true,
          rngSeed: seed * 131,
        });
        expect('hollywoodKind' in monsterSpec).toBe(false);
        expect('hollywoodKind' in bluffSpec).toBe(false);
        expect(monsterSpec).toEqual(bluffSpec);
        if (monsterSpec.isHollywooding) sawHollywood = true;
      }
      expect(sawHollywood).toBe(true);

      // With bystanders and omitted rngSeed (fallback hash), monster vs bluff stay byte-identical with no hollywoodKind
      const monsterWithBystanders = computeHumanTimingDecision({
        mascotId,
        difficulty: 'club',
        decisionEntropy: 0.52,
        pacePreset: 'broadcast',
        isMonsterHand: true,
        bystanders: [
          { seatId: 'cpu-2', mascotId: 'aldous', role: 'rival' },
          { seatId: 'cpu-3', mascotId: 'clover', role: 'victim' },
        ],
      });
      const bluffWithBystanders = computeHumanTimingDecision({
        mascotId,
        difficulty: 'club',
        decisionEntropy: 0.52,
        pacePreset: 'broadcast',
        isBluff: true,
        bystanders: [
          { seatId: 'cpu-2', mascotId: 'aldous', role: 'rival' },
          { seatId: 'cpu-3', mascotId: 'clover', role: 'victim' },
        ],
      });
      expect('hollywoodKind' in monsterWithBystanders).toBe(false);
      expect('hollywoodKind' in bluffWithBystanders).toBe(false);
      expect(monsterWithBystanders).toEqual(bluffWithBystanders);
    }

    // -----------------------------------------------------------------------
    // P1-1: Classic Hearts trick with J♦ (pointsDelta: 0 or +2) NEVER fires J♦ (-10) bonus
    // -----------------------------------------------------------------------
    const classicHeartsJackZero = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 1,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
        { id: 'cpu-2', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
        { id: 'cpu-3', name: 'Pip', isHuman: false, mascotId: 'pip', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'human',
          actorName: 'You',
          kind: 'trick_win',
          cards: [c('diamonds', 11), c('diamonds', 9), c('diamonds', 5), c('diamonds', 2)],
          pointsDelta: 0,
        },
        {
          seq: 2,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'trick_win',
          cards: [c('hearts', 10), c('hearts', 8), c('hearts', 4), c('clubs', 3)],
          pointsDelta: 3,
        },
        {
          seq: 3,
          actorId: 'human',
          actorName: 'You',
          kind: 'trick_win',
          cards: [c('clubs', 14)],
          pointsDelta: 0,
        },
      ],
    });
    // Step 1 (Classic J♦, 0 pts) must only nudge +2%, NEVER +18% / +20%
    expect(classicHeartsJackZero.winProbCurve[1].humanWinPct - classicHeartsJackZero.winProbCurve[0].humanWinPct).toBeLessThanOrEqual(2.5);
    expect(classicHeartsJackZero.turningPoint.headline).not.toContain('J♦ (-10)');
    expect(classicHeartsJackZero.turningPoint.headline).not.toContain('Jack of Diamonds');

    // Classic Hearts trick where Human ate +2 penalty Hearts alongside J♦ (pointsDelta: +2) -> MUST DROP Human winPct!
    const classicHeartsJackWithPenalty = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 2,
      winnerId: 'cpu-1',
      winnerName: 'Cleo',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
        { id: 'cpu-2', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
        { id: 'cpu-3', name: 'Pip', isHuman: false, mascotId: 'pip', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'human',
          actorName: 'You',
          victimId: 'human',
          victimName: 'You',
          kind: 'trick_win',
          cards: [c('diamonds', 11), c('hearts', 9), c('hearts', 6), c('diamonds', 3)],
          pointsDelta: 2,
        },
        {
          seq: 2,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'trick_win',
          cards: [c('clubs', 10)],
          pointsDelta: 0,
        },
      ],
    });
    expect(classicHeartsJackWithPenalty.winProbCurve[1].humanWinPct).toBeLessThan(
      classicHeartsJackWithPenalty.winProbCurve[0].humanWinPct,
    );
    expect(classicHeartsJackWithPenalty.turningPoint.headline).not.toContain('J♦ (-10)');
    expect(classicHeartsJackWithPenalty.turningPoint.headline).not.toContain('Jack of Diamonds');

    // Even when a Classic J♦ (pointsDelta: 0) trick is the ONLY trick in history, copy NEVER says J♦ (-10)
    const classicJackOnlyBeat = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 3,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'human',
          actorName: 'You',
          kind: 'trick_win',
          cards: [c('diamonds', 11)],
          pointsDelta: 0,
        },
      ],
    });
    expect(classicJackOnlyBeat.turningPoint.headline).not.toContain('J♦ (-10)');
    expect(classicJackOnlyBeat.turningPoint.headline).not.toContain('Jack of Diamonds');

    // Omnibus Hearts (J♦ = -10, pointsDelta: -10 or net -8 with 2 Hearts) STILL awards the genuine J♦ (-10) turning point!
    const omnibusHeartsJack = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 4,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
        { id: 'cpu-2', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
        { id: 'cpu-3', name: 'Pip', isHuman: false, mascotId: 'pip', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'human',
          actorName: 'You',
          kind: 'trick_win',
          cards: [c('diamonds', 11)],
          pointsDelta: -10,
        },
        {
          seq: 2,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'trick_win',
          cards: [c('clubs', 7)],
          pointsDelta: 0,
          humanWinPctAfter: 45,
        },
      ],
    });
    expect(omnibusHeartsJack.winProbCurve[1].humanWinPct - omnibusHeartsJack.winProbCurve[0].humanWinPct).toBe(18);
    expect(omnibusHeartsJack.turningPoint.headline).toContain('snagged J♦ (-10)');

    // Omnibus Hearts net -8 (J♦ -10 plus 2 Hearts +2) still recognizes J♦ bonus, while non-J♦ negative beat does NOT fabricate J♦
    const omnibusJackPlusTwoHearts = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 5,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
        { id: 'cpu-2', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
        { id: 'cpu-3', name: 'Pip', isHuman: false, mascotId: 'pip', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'human',
          actorName: 'You',
          kind: 'trick_win',
          cards: [c('diamonds', 11), c('hearts', 4), c('hearts', 8), c('diamonds', 2)],
          pointsDelta: -8,
        },
        { seq: 2, actorId: 'cpu-1', actorName: 'Cleo', kind: 'trick_win', pointsDelta: 0, humanWinPctAfter: 44 },
      ],
    });
    expect(omnibusJackPlusTwoHearts.winProbCurve[1].humanWinPct - omnibusJackPlusTwoHearts.winProbCurve[0].humanWinPct).toBe(18);
    expect(omnibusJackPlusTwoHearts.turningPoint.headline).toContain('snagged J♦ (-10)');

    const nonJackNegativeBeat = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 6,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'human',
          actorName: 'You',
          kind: 'trick_win',
          cards: [c('hearts', 10), c('clubs', 4)],
          pointsDelta: -12,
        },
      ],
    });
    expect(nonJackNegativeBeat.turningPoint.headline).not.toContain('J♦ (-10)');
    expect(nonJackNegativeBeat.turningPoint.headline).not.toContain('Jack of Diamonds');

    // -----------------------------------------------------------------------
    // P1-2: Gin Rummy 'knock_win' matches 'knock' with full climax delta, dramaPriority & copy
    // -----------------------------------------------------------------------
    const makeGinSummary = (knockKind: 'knock' | 'knock_win') =>
      buildPostHandBroadcastSummary({
        gameId: 'gin_rummy',
        handNumber: 1,
        winnerId: 'human',
        winnerName: 'You',
        players: [
          { id: 'human', name: 'You', isHuman: true, hand: [] },
          { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
        ],
        history: [
          { seq: 1, actorId: 'cpu-1', actorName: 'Cleo', kind: 'draw_discard', cards: [c('hearts', 9)] },
          { seq: 2, actorId: 'human', actorName: 'You', kind: knockKind, cards: [c('spades', 7), c('hearts', 7), c('clubs', 7)], pointsDelta: 14 },
          { seq: 3, actorId: 'human', actorName: 'You', kind: 'discard', cards: [c('diamonds', 2)], humanWinPctAfter: 72 },
        ],
      });
    const ginKnock = makeGinSummary('knock');
    const ginKnockWin = makeGinSummary('knock_win');
    expect(ginKnockWin.winProbCurve[2].humanWinPct - ginKnockWin.winProbCurve[1].humanWinPct).toBe(24);
    expect(ginKnockWin.turningPoint.seq).toBe(2);
    expect(ginKnockWin.turningPoint.headline).toContain('won the knock');
    expect(ginKnockWin.turningPoint.headline).toBe(ginKnock.turningPoint.headline);
    expect(ginKnockWin.turningPoint.subline).toBe(ginKnock.turningPoint.subline);
    expect(ginKnockWin.turningPoint.swingPct).toBe(ginKnock.turningPoint.swingPct);
    expect(validateBroadcastText(ginKnockWin.turningPoint.headline, TURNING_POINT_HEADLINE_MAX_CHARS).valid).toBe(true);
    expect(validateBroadcastText(ginKnockWin.turningPoint.subline, TURNING_POINT_SUBLINE_MAX_CHARS).valid).toBe(true);

    // Tie-breaker check: 'knock_win' beats 'draw_discard' on equal swing because dramaPriority (9) > draw_discard (6)
    const ginPriorityTie = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      handNumber: 2,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [
        { seq: 1, actorId: 'cpu-1', actorName: 'Cleo', kind: 'draw_discard', cards: [c('hearts', 9)], humanWinPctAfter: 30 },
        { seq: 2, actorId: 'human', actorName: 'You', kind: 'knock_win', cards: [c('spades', 8)], pointsDelta: 12, humanWinPctAfter: 50 },
      ],
    });
    expect(ginPriorityTie.turningPoint.seq).toBe(2);

    // -----------------------------------------------------------------------
    // P1-3: Old Maid mid-hand 'blind_pick' / 'old_maid_pass' vs terminal 'old_maid_caught'
    // -----------------------------------------------------------------------
    const oldMaidMidVsTerminal = buildPostHandBroadcastSummary({
      gameId: 'old_maid',
      handNumber: 1,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
      ],
      history: [
        { seq: 1, actorId: 'human', actorName: 'You', kind: 'blind_pick', cards: [c('spades', 12)] },
        { seq: 2, actorId: 'cpu-1', actorName: 'Gus', victimId: 'human', victimName: 'You', kind: 'old_maid_pass', cards: [c('spades', 12)] },
        { seq: 3, actorId: 'cpu-1', actorName: 'Gus', kind: 'old_maid_caught', cards: [c('spades', 12)] },
      ],
    });
    // Mid-hand blind_pick of Q♠ drops Human modestly (-14%), NOT a terminal -48% collapse!
    expect(oldMaidMidVsTerminal.winProbCurve[1].humanWinPct).toBe(36);
    // Mid-hand old_maid_pass off Human recovers modestly (+14%) back to 50%!
    expect(oldMaidMidVsTerminal.winProbCurve[2].humanWinPct).toBe(50);
    // Terminal old_maid_caught wins as climax turning point with "stuck with Q♠"
    expect(oldMaidMidVsTerminal.turningPoint.seq).toBe(3);
    expect(oldMaidMidVsTerminal.turningPoint.headline).toContain('stuck with Q♠');

    // Terminal old_maid_caught on Human mid-array delivers full -48% climax delta
    const oldMaidHumanCaught = buildPostHandBroadcastSummary({
      gameId: 'old_maid',
      handNumber: 2,
      winnerId: 'cpu-1',
      winnerName: 'Gus',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [c('spades', 12)] },
        { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
      ],
      history: [
        { seq: 1, actorId: 'human', actorName: 'You', kind: 'pick_pair', cards: [c('hearts', 5)] },
        { seq: 2, actorId: 'human', actorName: 'You', kind: 'old_maid_caught', cards: [c('spades', 12)] },
        { seq: 3, actorId: 'human', actorName: 'You', kind: 'hand_end' },
      ],
    });
    // Step 0 = 50, Step 1 (pick_pair) = 61, Step 2 (old_maid_caught -48) = 13!
    expect(oldMaidHumanCaught.winProbCurve[1].humanWinPct - oldMaidHumanCaught.winProbCurve[2].humanWinPct).toBe(48);
    expect(oldMaidHumanCaught.turningPoint.seq).toBe(2);
    expect(oldMaidHumanCaught.turningPoint.headline).toBe('You stuck with Q♠');

    // Mid-hand 'blind_pick' (with Q♠) as turning point NEVER declares holder "stuck with Q♠" or "dodged"
    const oldMaidMidOnly = buildPostHandBroadcastSummary({
      gameId: 'old_maid',
      handNumber: 3,
      winnerId: 'cpu-1',
      winnerName: 'Gus',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
      ],
      history: [
        { seq: 1, actorId: 'human', actorName: 'You', kind: 'blind_pick', cards: [c('spades', 12)] },
        { seq: 2, actorId: 'cpu-1', actorName: 'Gus', kind: 'pick_pair', cards: [c('clubs', 4)], humanWinPctAfter: 30 },
      ],
    });
    expect(oldMaidMidOnly.turningPoint.seq).toBe(1);
    expect(oldMaidMidOnly.turningPoint.headline).not.toContain('stuck with Q♠');
    expect(oldMaidMidOnly.turningPoint.headline).not.toContain('dodged');
    expect(validateBroadcastText(oldMaidMidOnly.turningPoint.headline, TURNING_POINT_HEADLINE_MAX_CHARS).valid).toBe(true);
    expect(validateBroadcastText(oldMaidMidOnly.turningPoint.subline, TURNING_POINT_SUBLINE_MAX_CHARS).valid).toBe(true);

    // Classic Old Maid: pairing two Queens (Q♠ + Q♣) on 'pick_pair' MUST raise Human winPct (+11%) and say "cleared a pair", NOT "pulled Q♠ mid-hand"!
    const oldMaidQueenPairClear = buildPostHandBroadcastSummary({
      gameId: 'old_maid',
      handNumber: 4,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'human',
          actorName: 'You',
          kind: 'pick_pair',
          cards: [c('spades', 12), c('clubs', 12)],
        },
        { seq: 2, actorId: 'cpu-1', actorName: 'Gus', kind: 'pick_no_pair', cards: [c('hearts', 5)], humanWinPctAfter: 65 },
      ],
    });
    expect(oldMaidQueenPairClear.winProbCurve[1].humanWinPct).toBe(61);
    expect(oldMaidQueenPairClear.turningPoint.seq).toBe(1);
    expect(oldMaidQueenPairClear.turningPoint.headline).toBe('You cleared a pair');
    expect(oldMaidQueenPairClear.turningPoint.headline).not.toContain('pulled Q♠');

    // Classic Old Maid: mid-hand 'blind_pick' of a non-spade lone Queen (Q♥) MUST drop Human winPct (-14%) and never say "stuck with Q♠"
    const oldMaidClassicHeartQueenPick = buildPostHandBroadcastSummary({
      gameId: 'old_maid',
      handNumber: 5,
      winnerId: 'cpu-1',
      winnerName: 'Gus',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [] },
      ],
      history: [
        { seq: 1, actorId: 'human', actorName: 'You', kind: 'blind_pick', cards: [c('hearts', 12)] },
        { seq: 2, actorId: 'cpu-1', actorName: 'Gus', kind: 'pick_pair', cards: [c('diamonds', 9)], humanWinPctAfter: 30 },
      ],
    });
    expect(oldMaidClassicHeartQueenPick.winProbCurve[1].humanWinPct).toBe(36);
    expect(oldMaidClassicHeartQueenPick.turningPoint.seq).toBe(1);
    expect(oldMaidClassicHeartQueenPick.turningPoint.headline).toBe('You pulled Q♥ mid-hand');
    expect(oldMaidClassicHeartQueenPick.turningPoint.headline).not.toContain('stuck with');

    // -----------------------------------------------------------------------
    // P1-6: Poker Evaluator, Pot Odds & All-In Equity Duplicate-Card Defenses + Starved-Deck Flags
    // -----------------------------------------------------------------------
    // 1) 5-Ace duplicate [A♠, A♥, A♦, A♣, A♠] -> Four of a Kind (never high_card!), even with distinct card.ids
    const fiveAces = evaluatePokerHand([
      c('spades', 14),
      c('hearts', 14),
      c('diamonds', 14),
      c('clubs', 14),
      { id: 'dup-spades-14', suit: 'spades', rank: 14 },
    ]);
    expect(fiveAces.category).toBe('four_of_a_kind');
    expect(fiveAces.categoryIndex).toBe(7);

    // 2) Duplicate spade [A♠, A♠, K♠, Q♠, J♠] -> High Card (4 distinct spades — never bogus flush or pair!)
    const fourDistinctSpades = evaluatePokerHand([
      c('spades', 14),
      { id: 'dup-spades-14', suit: 'spades', rank: 14 },
      c('spades', 13),
      c('spades', 12),
      c('spades', 11),
    ]);
    expect(fourDistinctSpades.category).toBe('high_card');
    expect(fourDistinctSpades.categoryIndex).toBe(0);

    // 3) Triplicated A♠ in computePokerPotOddsAndOuts: [A♠, A♠] on [A♠, K♥, Q♣] NEVER fabricates trips or bogus outs!
    const triplicatedAcePotOdds = computePokerPotOddsAndOuts(
      [c('spades', 14), { id: 'dup-hole-a', suit: 'spades', rank: 14 }],
      [{ id: 'dup-board-a', suit: 'spades', rank: 14 }, c('hearts', 13), c('clubs', 12)],
      100,
      50,
    );
    expect(triplicatedAcePotOdds.currentCategory).toBe('high_card');
    expect(triplicatedAcePotOdds.totalOuts).toBe(0);
    expect(triplicatedAcePotOdds.outCards).toEqual([]);
    expect(triplicatedAcePotOdds.unseenCardCount).toBe(49);

    // Duplicate hole cards on valid distinct 3-card flop -> high_card with 3 genuine overcard Ace outs (never pair/set!)
    const dupHoleValidFlop = computePokerPotOddsAndOuts(
      [c('spades', 14), c('spades', 14)],
      [c('hearts', 13), c('clubs', 12), c('diamonds', 2)],
      100,
      50,
    );
    expect(dupHoleValidFlop.currentCategory).toBe('high_card');
    expect(dupHoleValidFlop.totalOuts).toBe(3);
    expect(dupHoleValidFlop.outCards.every((x) => x.rank === 14 && x.suit !== 'spades')).toBe(true);

    // 4) Cross-seat duplicate A♠ in computePokerAllInEquity -> zeroed safe result, no throw, no bogus 100% vs 0%
    const crossSeatDup = computePokerAllInEquity(
      [
        { seatId: 'hero', holeCards: [c('spades', 14), c('diamonds', 13)] },
        { seatId: 'villain', holeCards: [{ id: 'dup-s14', suit: 'spades', rank: 14 }, c('clubs', 12)] },
      ],
      [c('hearts', 7), c('clubs', 4), c('diamonds', 2)],
    );
    expect(crossSeatDup.boardsEvaluated).toBe(0);
    expect(crossSeatDup.exact).toBe(false);
    for (const seat of crossSeatDup.seats) {
      expect(seat.winPct).toBe(0);
      expect(seat.tiePct).toBe(0);
      expect(seat.equityPct).toBe(0);
      expect(seat.isFavorite).toBe(false);
      expect(seat.isDrawingDead).toBe(false);
      expect(seat.outsCards).toEqual([]);
    }

    // Seat + Board duplicate A♠ -> zeroed safe result
    const seatBoardDup = computePokerAllInEquity(
      [
        { seatId: 'hero', holeCards: [c('spades', 14), c('diamonds', 13)] },
        { seatId: 'villain', holeCards: [c('hearts', 12), c('clubs', 12)] },
      ],
      [c('spades', 14), c('hearts', 7), c('clubs', 2)],
    );
    expect(seatBoardDup.boardsEvaluated).toBe(0);
    expect(seatBoardDup.seats.every((s) => !s.isFavorite && !s.isDrawingDead && s.equityPct === 0)).toBe(true);

    // Intra-seat duplicate (even 1-seat fast path) -> zeroed safe result
    const singleSeatDup = computePokerAllInEquity(
      [{ seatId: 'hero', holeCards: [c('spades', 14), c('spades', 14)] }],
      [c('hearts', 7), c('clubs', 4), c('diamonds', 2)],
    );
    expect(singleSeatDup.boardsEvaluated).toBe(0);
    expect(singleSeatDup.seats[0].isFavorite).toBe(false);
    expect(singleSeatDup.seats[0].isDrawingDead).toBe(false);
    expect(singleSeatDup.seats[0].equityPct).toBe(0);

    // 5) 0-unseen starved deck on Turn (4 board + 4 hole + 44 dead = 52 cards -> 0 unseen) -> isFavorite: false & isDrawingDead: false!
    const liveTurnCards = new Set([
      'spades-14',
      'hearts-14',
      'diamonds-13',
      'clubs-13',
      'spades-9',
      'hearts-7',
      'diamonds-4',
      'clubs-2',
    ]);
    const dead44: Card[] = [];
    for (const s of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      for (const r of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const) {
        if (!liveTurnCards.has(`${s}-${r}`)) {
          dead44.push(c(s, r));
        }
      }
    }
    expect(dead44).toHaveLength(44);
    const starvedTurn = computePokerAllInEquity(
      [
        { seatId: 'aa', holeCards: [c('spades', 14), c('hearts', 14)] },
        { seatId: 'kk', holeCards: [c('diamonds', 13), c('clubs', 13)] },
      ],
      [c('spades', 9), c('hearts', 7), c('diamonds', 4), c('clubs', 2)],
      dead44,
    );
    expect(starvedTurn.boardsEvaluated).toBe(0);
    expect(starvedTurn.exact).toBe(false);
    for (const seat of starvedTurn.seats) {
      expect(seat.winPct).toBe(0);
      expect(seat.tiePct).toBe(0);
      expect(seat.equityPct).toBe(0);
      expect(seat.isFavorite).toBe(false);
      expect(seat.isDrawingDead).toBe(false);
    }

    // 6) Starved Flop (only 1 unseen card < 2 needed) -> boardsEvaluated: 0, exact: false, !isFavorite && !isDrawingDead
    const liveFlopCards = new Set([
      'spades-14',
      'hearts-14',
      'diamonds-13',
      'clubs-13',
      'spades-9',
      'hearts-7',
      'diamonds-4',
    ]);
    const dead44ForFlop: Card[] = [];
    for (const s of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      for (const r of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const) {
        if (!liveFlopCards.has(`${s}-${r}`) && dead44ForFlop.length < 44) {
          dead44ForFlop.push(c(s, r));
        }
      }
    }
    const starvedFlop = computePokerAllInEquity(
      [
        { seatId: 'aa', holeCards: [c('spades', 14), c('hearts', 14)] },
        { seatId: 'kk', holeCards: [c('diamonds', 13), c('clubs', 13)] },
      ],
      [c('spades', 9), c('hearts', 7), c('diamonds', 4)],
      dead44ForFlop,
    );
    expect(starvedFlop.boardsEvaluated).toBe(0);
    expect(starvedFlop.exact).toBe(false);
    expect(starvedFlop.seats.every((s) => !s.isFavorite && !s.isDrawingDead && s.equityPct === 0)).toBe(true);

    // River with 0 unseen cards (all 43 remaining cards dead) STILL evaluates exact 1 board!
    const liveRiverCards = new Set([
      'spades-14',
      'hearts-14',
      'diamonds-13',
      'clubs-13',
      'spades-9',
      'hearts-7',
      'diamonds-4',
      'clubs-2',
      'spades-3',
    ]);
    const dead43River: Card[] = [];
    for (const s of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      for (const r of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const) {
        if (!liveRiverCards.has(`${s}-${r}`)) dead43River.push(c(s, r));
      }
    }
    expect(dead43River).toHaveLength(43);
    const riverZeroUnseen = computePokerAllInEquity(
      [
        { seatId: 'aa', holeCards: [c('spades', 14), c('hearts', 14)] },
        { seatId: 'kk', holeCards: [c('diamonds', 13), c('clubs', 13)] },
      ],
      [c('spades', 9), c('hearts', 7), c('diamonds', 4), c('clubs', 2), c('spades', 3)],
      dead43River,
    );
    expect(riverZeroUnseen.boardsEvaluated).toBe(1);
    expect(riverZeroUnseen.exact).toBe(true);
    expect(riverZeroUnseen.seats[0].equityPct).toBe(100);
    expect(riverZeroUnseen.seats[0].isFavorite).toBe(true);
    expect(riverZeroUnseen.seats[1].isDrawingDead).toBe(true);

    // 7) Out-of-domain suit/rank cards NEVER fabricate real cards (e.g. 'invalid' -> spades or rank 18 -> 2♥)
    const malformedEval = evaluatePokerHand([
      c('spades', 14),
      c('hearts', 13),
      { id: 'bad-suit', suit: 'joker' as Suit, rank: 14 },
      { id: 'bad-rank', suit: 'spades', rank: 18 as Rank },
      c('clubs', 2),
    ]);
    expect(malformedEval.category).toBe('high_card');
    expect(malformedEval.categoryIndex).toBe(0);

    const emptyHolePotOdds = computePokerPotOddsAndOuts(
      [],
      [c('spades', 14), c('spades', 13), c('spades', 12), c('spades', 11)],
      100,
      50,
    );
    expect(emptyHolePotOdds.totalOuts).toBe(0);

    const malformedEquity = computePokerAllInEquity(
      [
        { seatId: 'a', holeCards: [c('clubs', 2), { id: 'bad', suit: 'joker' as Suit, rank: 14 }] },
        { seatId: 'b', holeCards: [c('hearts', 13), c('diamonds', 13)] },
      ],
      [c('spades', 9), c('hearts', 7), c('diamonds', 4)],
    );
    expect(malformedEquity.boardsEvaluated).toBe(0);
    expect(malformedEquity.exact).toBe(false);
    expect(malformedEquity.seats.every((s) => !s.isFavorite && !s.isDrawingDead && s.equityPct === 0)).toBe(true);

    // 8) 6-card malformed community board aligns currentCategory with the 5-card River evaluation
    const sixCardBoard = computePokerAllInEquity(
      [
        { seatId: 'p1', holeCards: [c('spades', 14), c('diamonds', 13)] },
        { seatId: 'p2', holeCards: [c('hearts', 12), c('clubs', 12)] },
      ],
      [
        c('spades', 9),
        c('hearts', 7),
        c('diamonds', 4),
        c('clubs', 2),
        c('spades', 3),
        c('hearts', 14), // 6th extra card should NOT desync currentCategory from 5-card showdown!
      ],
    );
    expect(sixCardBoard.seats[0].currentCategory).toBe('high_card');
    expect(sixCardBoard.seats[1].equityPct).toBe(100);

    // 9) Multi-suit flush (10-card input with Spade low flush + Heart Royal Flush) selects Royal Flush!
    const multiSuitFlush = evaluatePokerHand([
      c('spades', 7),
      c('spades', 6),
      c('spades', 5),
      c('spades', 3),
      c('spades', 2),
      c('hearts', 14),
      c('hearts', 13),
      c('hearts', 12),
      c('hearts', 11),
      c('hearts', 10),
    ]);
    expect(multiSuitFlush.category).toBe('straight_flush');
    expect(multiSuitFlush.score).toBe((8 << 20) | (14 << 16));
  });

  it('13. Cycle 2 Rebuild — Gin Rummy omniscient deadwood equity, earlier strategic turning point, sorted tableSnapshots (<= 60 cap), meldGroupsBySeat & showdown fallback', () => {
    // -----------------------------------------------------------------------
    // A. computeGinOmniscientHumanWinPct hard verification (Rival DW 4 vs Human DW 35)
    // -----------------------------------------------------------------------
    const rivalDw4Hand: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),       // Set of 3s
      c('clubs', 5), c('clubs', 6), c('clubs', 7),            // Run 5-6-7♣
      c('spades', 9), c('hearts', 9), c('diamonds', 9),       // Set of 9s
      c('spades', 4),                                         // 4 pts deadwood (does not extend 5-6-7♣!)
    ];
    const humanDw35Hand: Card[] = [
      c('spades', 2), c('hearts', 2), c('diamonds', 2),       // Set of 2s
      c('hearts', 4), c('hearts', 5), c('hearts', 6),         // Run 4-5-6♥
      c('spades', 13), c('diamonds', 12), c('clubs', 9), c('spades', 6), // 10+10+9+6 = 35 DW
    ];
    expect(solveOptimalGinMelds(rivalDw4Hand).deadwoodPoints).toBe(4);
    expect(solveOptimalGinMelds(humanDw35Hand).deadwoodPoints).toBe(35);

    const criticHumanPctHumanTurn = computeGinOmniscientHumanWinPct(humanDw35Hand, rivalDw4Hand, {
      knockLimit: 10,
      stockRemaining: 20,
      isHumanTurn: true,
    });
    const criticHumanPctRivalTurn = computeGinOmniscientHumanWinPct(humanDw35Hand, rivalDw4Hand, {
      knockLimit: 10,
      stockRemaining: 20,
      isHumanTurn: false,
    });
    expect(criticHumanPctHumanTurn).toBeGreaterThanOrEqual(3);
    expect(criticHumanPctHumanTurn).toBeLessThan(20);
    expect(criticHumanPctRivalTurn).toBeGreaterThanOrEqual(3);
    expect(criticHumanPctRivalTurn).toBeLessThan(20);

    // Symmetric flip: Human DW 4 vs Rival DW 35 MUST be > 80%
    const flippedHumanPct = computeGinOmniscientHumanWinPct(rivalDw4Hand, humanDw35Hand, {
      knockLimit: 10,
      stockRemaining: 20,
      isHumanTurn: false,
    });
    expect(flippedHumanPct).toBeGreaterThan(80);
    expect(flippedHumanPct).toBeLessThanOrEqual(97);
    expect(criticHumanPctHumanTurn + flippedHumanPct).toBeCloseTo(100, 1);

    // 11-card hand (post-draw, pre-discard) evaluates optimal post-discard 10-card deadwood (DW 4, not DW 14!)
    const rival11CardPostDraw = [...rivalDw4Hand, c('clubs', 13)];
    const postDrawPct = computeGinOmniscientHumanWinPct(humanDw35Hand, rival11CardPostDraw, {
      knockLimit: 10,
      stockRemaining: 18,
      isHumanTurn: false,
    });
    expect(postDrawPct).toBeLessThan(20);

    // Stock-Wall urgency amplifies deadwood lead as stockRemaining drops below 12
    const rivalDw14: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),
      c('clubs', 5), c('clubs', 6), c('clubs', 7),
      c('spades', 8), c('diamonds', 6), // 14 DW
    ];
    const humanDw24: Card[] = [
      c('spades', 2), c('hearts', 2), c('diamonds', 2),
      c('hearts', 4), c('hearts', 5), c('hearts', 6),
      c('spades', 13), c('diamonds', 8), c('clubs', 6), // 24 DW
    ];
    const highStockPct = computeGinOmniscientHumanWinPct(humanDw24, rivalDw14, {
      knockLimit: 10,
      stockRemaining: 24,
    });
    const lowStockPct = computeGinOmniscientHumanWinPct(humanDw24, rivalDw14, {
      knockLimit: 10,
      stockRemaining: 3,
    });
    expect(lowStockPct).toBeLessThan(highStockPct);

    // Empty hands return 50%; Oklahoma knockLimit=0 (Gin only) denies knock bonus on DW 4 vs Gin DW 0
    expect(computeGinOmniscientHumanWinPct([], [])).toBe(50);
    const oklaDw4Pct = computeGinOmniscientHumanWinPct(humanDw35Hand, rivalDw4Hand, {
      knockLimit: 0,
      stockRemaining: 20,
      isHumanTurn: true,
    });
    const rivalGinHand: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),
      c('clubs', 5), c('clubs', 6), c('clubs', 7),
      c('spades', 9), c('hearts', 9), c('diamonds', 9), c('clubs', 9),
    ];
    const oklaGinPct = computeGinOmniscientHumanWinPct(humanDw35Hand, rivalGinHand, {
      knockLimit: 0,
      stockRemaining: 20,
      isHumanTurn: true,
    });
    expect(oklaGinPct).toBeLessThanOrEqual(oklaDw4Pct);

    // -----------------------------------------------------------------------
    // B. Full Gin Rummy hand with tableSnapshots: earlier strategic draw_discard turning point (< finalKnockSeq)
    //    AND bypasses bogus heuristic humanWinPctAfter: 58!
    // -----------------------------------------------------------------------
    const rivalDw22Hand: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),       // Set of 3s
      c('clubs', 5), c('clubs', 6),                           // Incomplete run (needs 7♣)
      c('spades', 9), c('hearts', 9), c('diamonds', 9),       // Set of 9s
      c('spades', 4), c('spades', 7),                         // 5+6+4+7 = 22 DW
    ];
    expect(solveOptimalGinMelds(rivalDw22Hand).deadwoodPoints).toBe(22);

    const humanDw24Start: Card[] = [
      c('spades', 2), c('hearts', 2), c('diamonds', 2),
      c('hearts', 4), c('hearts', 5), c('hearts', 6),
      c('clubs', 7), c('spades', 8), c('diamonds', 5), c('clubs', 4), // 7+8+5+4 = 24 DW
    ];
    expect(solveOptimalGinMelds(humanDw24Start).deadwoodPoints).toBe(24);

    const humanAfterDiscard7c: Card[] = [
      c('spades', 2), c('hearts', 2), c('diamonds', 2),
      c('hearts', 4), c('hearts', 5), c('hearts', 6),
      c('spades', 13), c('diamonds', 12), c('clubs', 9), c('spades', 6), // 35 DW
    ];

    const ginWithSnapshots = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      handNumber: 1,
      winnerId: 'cpu-1',
      winnerName: 'Cleo',
      ginKnockLimit: 10,
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [...humanAfterDiscard7c].reverse() },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [...rivalDw4Hand].reverse() },
      ],
      initialTableSnapshot: {
        humanHand: [...humanDw24Start].reverse(),
        rivalHands: { 'cpu-1': [...rivalDw22Hand].reverse() },
        discardTop: c('diamonds', 10),
      },
      history: [
        {
          seq: 1,
          actorId: 'human',
          actorName: 'You',
          kind: 'draw_stock',
          stockRemaining: 30,
          isHumanTurnAfter: true,
          humanWinPctAfter: 54,
          tableSnapshot: {
            humanHand: humanDw24Start,
            rivalHands: { 'cpu-1': rivalDw22Hand },
            discardTop: c('diamonds', 10),
          },
        },
        {
          seq: 2,
          actorId: 'human',
          actorName: 'You',
          kind: 'discard',
          cards: [c('clubs', 7)],
          stockRemaining: 30,
          isHumanTurnAfter: false,
          humanWinPctAfter: 56,
          tableSnapshot: {
            humanHand: humanDw24Start,
            rivalHands: { 'cpu-1': rivalDw22Hand },
            discardTop: c('clubs', 7),
          },
        },
        {
          seq: 3,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'draw_discard',
          cards: [c('clubs', 7)],
          stockRemaining: 30,
          isHumanTurnAfter: false,
          humanWinPctAfter: 58, // Bogus heuristic MUST be ignored!
          tableSnapshot: {
            humanHand: humanAfterDiscard7c,
            rivalHands: { 'cpu-1': [...rivalDw4Hand, c('spades', 7)] }, // 11-card hand -> effective DW 4!
            discardTop: c('diamonds', 10),
          },
        },
        {
          seq: 4,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'discard',
          cards: [c('spades', 7)],
          stockRemaining: 30,
          isHumanTurnAfter: true,
          humanWinPctAfter: 58, // Bogus heuristic MUST be ignored!
          tableSnapshot: {
            humanHand: humanAfterDiscard7c,
            rivalHands: { 'cpu-1': rivalDw4Hand },
            discardTop: c('spades', 7),
          },
        },
        {
          seq: 5,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          kind: 'knock',
          cards: [c('spades', 4)],
          pointsDelta: 31,
          stockRemaining: 29,
          isHumanTurnAfter: false,
          tableSnapshot: {
            humanHand: humanAfterDiscard7c,
            rivalHands: { 'cpu-1': rivalDw4Hand },
            discardTop: c('spades', 7),
          },
        },
      ],
      ginShowdown: {
        knockerId: 'cpu-1',
        knockerName: 'Cleo',
        defenderId: 'human',
        defenderName: 'You',
        outcome: 'knock_win',
        knockerMelds: [
          [c('diamonds', 3), c('spades', 3), c('hearts', 3)],
          [c('clubs', 7), c('clubs', 5), c('clubs', 6)],
          [c('diamonds', 9), c('spades', 9), c('hearts', 9)],
        ],
        knockerDeadwood: [c('spades', 4)],
        knockerDwPts: 4,
        defenderMelds: [
          [c('diamonds', 2), c('spades', 2), c('hearts', 2)],
          [c('hearts', 6), c('hearts', 4), c('hearts', 5)],
        ],
        defenderLayoffs: [],
        defenderRemainingDeadwood: [c('spades', 13), c('spades', 6), c('clubs', 9), c('diamonds', 12)],
        defenderFinalDwPts: 35,
        netPointsAwarded: 31,
      },
    });

    // Real omniscient equity strictly < 20% at step 3 & step 4 (NEVER bogus 58%!) and exact 0% at terminal step 5
    expect(ginWithSnapshots.winProbCurve[3].humanWinPct).toBeLessThan(20);
    expect(ginWithSnapshots.winProbCurve[4].humanWinPct).toBeLessThan(20);
    expect(ginWithSnapshots.winProbCurve[5].humanWinPct).toBe(0);

    // Turning point MUST be earlier strategic draw_discard (seq 3), strictly < finalKnockSeq (5)!
    expect(ginWithSnapshots.turningPoint.seq).toBe(3);
    expect(ginWithSnapshots.turningPoint.actorId).toBe('cpu-1');
    expect(ginWithSnapshots.winProbCurve[3].isTurningPoint).toBe(true);
    expect(ginWithSnapshots.winProbCurve[5].isTurningPoint).not.toBe(true);
    expect(ginWithSnapshots.winProbCurve.filter((pt) => pt.isTurningPoint)).toHaveLength(1);
    expect(ginWithSnapshots.turningPoint.headline).toContain('Cleo snatched 7♣');
    expect(ginWithSnapshots.turningPoint.subline).toContain('DW 22 to 4');
    expect(validateBroadcastText(ginWithSnapshots.turningPoint.headline, TURNING_POINT_HEADLINE_MAX_CHARS).valid).toBe(true);
    expect(validateBroadcastText(ginWithSnapshots.turningPoint.subline, TURNING_POINT_SUBLINE_MAX_CHARS).valid).toBe(true);

    // meldGroupsBySeat populated with internally sorted melds and A->K sorted deadwood!
    expect(ginWithSnapshots.meldGroupsBySeat).toBeDefined();
    expect(ginWithSnapshots.meldGroupsBySeat!['cpu-1'].melds).toHaveLength(3);
    expect(ginWithSnapshots.meldGroupsBySeat!['cpu-1'].melds[1].map((x) => x.id)).toEqual([
      'clubs-5',
      'clubs-6',
      'clubs-7',
    ]);
    expect(ginWithSnapshots.meldGroupsBySeat!['cpu-1'].deadwood.map((x) => x.id)).toEqual(['spades-4']);
    expect(ginWithSnapshots.meldGroupsBySeat!['human'].melds).toHaveLength(2);
    expect(ginWithSnapshots.meldGroupsBySeat!['human'].deadwood.map((x) => x.rank)).toEqual([6, 9, 12, 13]);

    // revealedHands & tableSnapshot hands sorted with melds first, then deadwood A->K!
    expect(ginWithSnapshots.revealedHands['cpu-1'].slice(9).map((x) => x.id)).toEqual(['spades-4']);
    expect(ginWithSnapshots.revealedHands['human'].slice(6).map((x) => x.rank)).toEqual([6, 9, 12, 13]);
    expect(ginWithSnapshots.winProbCurve[0].tableSnapshot?.humanHand.slice(0, 3).map((x) => x.rank)).toEqual([2, 2, 2]);
    expect(ginWithSnapshots.winProbCurve[4].tableSnapshot?.rivalHands['cpu-1'].slice(9).map((x) => x.id)).toEqual([
      'spades-4',
    ]);

    // Gin deadwood A->K sorting check (Ace = 1 comes BEFORE 2..K!)
    const aceDeadwoodSummary = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      handNumber: 2,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        {
          id: 'human',
          name: 'You',
          isHuman: true,
          hand: [c('spades', 13), c('clubs', 5), c('hearts', 14), c('diamonds', 2)],
        },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [{ seq: 1, actorId: 'human', actorName: 'You', kind: 'knock', pointsDelta: 10 }],
    });
    expect(aceDeadwoodSummary.revealedHands['human'].map((x) => x.rank)).toEqual([14, 2, 5, 13]);
    expect(aceDeadwoodSummary.meldGroupsBySeat!['human'].deadwood.map((x) => x.rank)).toEqual([14, 2, 5, 13]);

    // -----------------------------------------------------------------------
    // C. Gin Rummy WITHOUT tableSnapshot but WITH ginShowdown (Rival DW 4 vs Human DW 35):
    //    Pre-knock equity converges realistically (< 20%, NEVER 58%!) and picks earlier turning point!
    // -----------------------------------------------------------------------
    const ginNoSnapShowdown = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      handNumber: 3,
      winnerId: 'cpu-1',
      winnerName: 'Cleo',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: humanAfterDiscard7c },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: rivalDw4Hand },
      ],
      history: [
        { seq: 1, actorId: 'human', actorName: 'You', kind: 'draw_stock', humanWinPctAfter: 52 },
        { seq: 2, actorId: 'human', actorName: 'You', kind: 'discard', cards: [c('clubs', 7)], humanWinPctAfter: 54 },
        { seq: 3, actorId: 'cpu-1', actorName: 'Cleo', kind: 'draw_discard', cards: [c('clubs', 7)], humanWinPctAfter: 58 },
        { seq: 4, actorId: 'cpu-1', actorName: 'Cleo', kind: 'discard', cards: [c('spades', 7)], humanWinPctAfter: 58 },
        { seq: 5, actorId: 'cpu-1', actorName: 'Cleo', kind: 'knock', pointsDelta: 31, humanWinPctAfter: 0 },
      ],
      ginShowdown: {
        knockerId: 'cpu-1',
        knockerName: 'Cleo',
        defenderId: 'human',
        defenderName: 'You',
        outcome: 'knock_win',
        knockerMelds: [
          [c('spades', 3), c('hearts', 3), c('diamonds', 3)],
          [c('clubs', 5), c('clubs', 6), c('clubs', 7)],
          [c('spades', 9), c('hearts', 9), c('diamonds', 9)],
        ],
        knockerDeadwood: [c('spades', 4)],
        knockerDwPts: 4,
        defenderMelds: [
          [c('spades', 2), c('hearts', 2), c('diamonds', 2)],
          [c('hearts', 4), c('hearts', 5), c('hearts', 6)],
        ],
        defenderLayoffs: [],
        defenderRemainingDeadwood: [c('spades', 13), c('diamonds', 12), c('clubs', 9), c('spades', 6)],
        defenderFinalDwPts: 35,
        netPointsAwarded: 31,
      },
    });
    expect(ginNoSnapShowdown.winProbCurve[4].humanWinPct).toBeLessThan(20);
    expect(ginNoSnapShowdown.winProbCurve[5].humanWinPct).toBe(0);
    expect(ginNoSnapShowdown.turningPoint.seq).toBeLessThan(5);

    // -----------------------------------------------------------------------
    // D. Per-Game Hand Sorting (Hearts, Go Fish / Old Maid / Crazy Eights, Classic War) + >60 Snapshot Cap
    // -----------------------------------------------------------------------
    const heartsSorted = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 1,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        {
          id: 'human',
          name: 'You',
          isHuman: true,
          hand: [c('hearts', 14), c('clubs', 10), c('spades', 12), c('diamonds', 3), c('clubs', 2)],
        },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [{ seq: 1, actorId: 'human', actorName: 'You', kind: 'trick_win', pointsDelta: 0 }],
    });
    // Hearts: clubs, diamonds, spades, hearts; rank ascending
    expect(heartsSorted.revealedHands['human'].map((x) => x.id)).toEqual([
      'clubs-2',
      'clubs-10',
      'diamonds-3',
      'spades-12',
      'hearts-14',
    ]);

    const goFishSorted = buildPostHandBroadcastSummary({
      gameId: 'go_fish',
      handNumber: 1,
      winnerId: 'human',
      winnerName: 'You',
      players: [
        {
          id: 'human',
          name: 'You',
          isHuman: true,
          hand: [c('clubs', 13), c('spades', 4), c('hearts', 13), c('diamonds', 2)],
        },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [{ seq: 1, actorId: 'human', actorName: 'You', kind: 'book_meld', pointsDelta: 20 }],
    });
    // Go Fish: rank ascending then suit (spades, hearts, diamonds, clubs)
    expect(goFishSorted.revealedHands['human'].map((x) => x.id)).toEqual([
      'diamonds-2',
      'spades-4',
      'hearts-13',
      'clubs-13',
    ]);

    // 95-beat Classic War hand with 96 snapshots -> capped to <= 60 while keeping Step 0, Turning Point, and Final Step + War descending sort!
    const war95Beats = Array.from({ length: 95 }, (_, idx) => ({
      seq: idx + 1,
      actorId: idx === 42 ? 'cpu-1' : idx % 2 === 0 ? 'human' : 'cpu-1',
      actorName: idx === 42 ? 'Gus' : idx % 2 === 0 ? 'You' : 'Gus',
      kind: idx === 42 ? 'war_win' : 'duel_win',
      cards: idx === 42 ? [c('spades', 14), c('hearts', 13)] : [c('clubs', 6)],
      tableSnapshot: {
        humanHand: [c('clubs', 3), c('spades', 14), c('hearts', 12)],
        rivalHands: { 'cpu-1': [c('diamonds', 4), c('hearts', 13)] },
      },
    }));
    const warLongSnapSummary = buildPostHandBroadcastSummary({
      gameId: 'classic_war',
      handNumber: 1,
      winnerId: 'cpu-1',
      winnerName: 'Gus',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [c('clubs', 3), c('spades', 14), c('hearts', 12)] },
        { id: 'cpu-1', name: 'Gus', isHuman: false, mascotId: 'barnaby', hand: [c('diamonds', 4), c('hearts', 13)] },
      ],
      initialTableSnapshot: {
        humanHand: [c('clubs', 3), c('spades', 14)],
        rivalHands: { 'cpu-1': [c('diamonds', 4), c('hearts', 13)] },
      },
      history: war95Beats,
    });
    // Classic War: rank descending so Royals stand out first!
    expect(warLongSnapSummary.revealedHands['human'].map((x) => x.id)).toEqual([
      'spades-14',
      'hearts-12',
      'clubs-3',
    ]);
    const retainedSnaps = warLongSnapSummary.winProbCurve.filter((pt) => pt.tableSnapshot !== undefined);
    expect(retainedSnaps.length).toBeLessThanOrEqual(60);
    expect(retainedSnaps.length).toBe(60);
    expect(warLongSnapSummary.winProbCurve[0].tableSnapshot).toBeDefined();
    expect(warLongSnapSummary.winProbCurve[warLongSnapSummary.winProbCurve.length - 1].tableSnapshot).toBeDefined();
    const tpCurvePoint = warLongSnapSummary.winProbCurve.find((pt) => pt.isTurningPoint)!;
    expect(tpCurvePoint.tableSnapshot).toBeDefined();
    expect(tpCurvePoint.tableSnapshot!.humanHand.map((x) => x.id)).toEqual([
      'spades-14',
      'hearts-12',
      'clubs-3',
    ]);

    // -----------------------------------------------------------------------
    // E. Adversarial Review Regressions:
    //    1) 2-beat Gin Rummy without snapshots converges pre-knock equity < 20% (not clamped to 42%)
    //    2) knock_win with defender layoffs reconstructs true pre-knock deadwood
    //    3) Trailing neutral admin beat (`hand_end`) NEVER steals Turning Point (Hearts & Gin)
    //    4) Exhaustive 500-hand equivalence proof: fast 11-card computeGinOmniscientHumanWinPct === brute-force 11-subset eval
    // -----------------------------------------------------------------------
    const twoBeatNoSnap = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      handNumber: 4,
      winnerId: 'cpu-1',
      winnerName: 'Cleo',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: humanAfterDiscard7c },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: rivalDw4Hand },
      ],
      history: [
        { seq: 1, actorId: 'cpu-1', actorName: 'Cleo', kind: 'draw_discard', cards: [c('clubs', 7)] },
        { seq: 2, actorId: 'cpu-1', actorName: 'Cleo', kind: 'knock', pointsDelta: 31 },
      ],
      ginShowdown: {
        knockerId: 'cpu-1',
        knockerName: 'Cleo',
        defenderId: 'human',
        defenderName: 'You',
        outcome: 'knock_win',
        knockerMelds: [
          [c('spades', 3), c('hearts', 3), c('diamonds', 3)],
          [c('clubs', 5), c('clubs', 6), c('clubs', 7)],
          [c('spades', 9), c('hearts', 9), c('diamonds', 9)],
        ],
        knockerDeadwood: [c('spades', 4)],
        knockerDwPts: 4,
        defenderMelds: [
          [c('spades', 2), c('hearts', 2), c('diamonds', 2)],
          [c('hearts', 4), c('hearts', 5), c('hearts', 6)],
        ],
        defenderLayoffs: [{ card: c('clubs', 8), targetMeldIndex: 1 }],
        defenderRemainingDeadwood: [c('spades', 13), c('diamonds', 12), c('spades', 7)],
        defenderFinalDwPts: 27, // Pre-knock DW was 27 + 8 = 35!
        netPointsAwarded: 23,
      },
    });
    expect(twoBeatNoSnap.winProbCurve[1].humanWinPct).toBeLessThan(20);
    expect(twoBeatNoSnap.winProbCurve[2].humanWinPct).toBe(0);
    expect(twoBeatNoSnap.turningPoint.seq).toBe(1);

    // Trailing neutral `hand_end` beat in Hearts & Gin NEVER steals Turning Point from actual gameplay
    const heartsTrailingHandEnd = buildPostHandBroadcastSummary({
      gameId: 'hearts',
      handNumber: 1,
      winnerId: 'cpu-1',
      winnerName: 'Cleo',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: [] },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: [] },
      ],
      history: [
        {
          seq: 1,
          actorId: 'cpu-1',
          actorName: 'Cleo',
          victimId: 'human',
          victimName: 'You',
          kind: 'trick_win',
          cards: [c('spades', 12)],
          pointsDelta: 13,
        },
        { seq: 2, actorId: 'cpu-1', actorName: 'Cleo', kind: 'hand_end' },
      ],
    });
    expect(heartsTrailingHandEnd.turningPoint.seq).toBe(1);
    expect(heartsTrailingHandEnd.turningPoint.headline).toContain('Q♠');

    const ginTrailingHandEnd = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      handNumber: 5,
      winnerId: 'cpu-1',
      winnerName: 'Cleo',
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: humanAfterDiscard7c },
        { id: 'cpu-1', name: 'Cleo', isHuman: false, mascotId: 'vesper', hand: rivalDw4Hand },
      ],
      history: [
        { seq: 1, actorId: 'human', actorName: 'You', kind: 'draw_stock' },
        { seq: 2, actorId: 'cpu-1', actorName: 'Cleo', kind: 'knock', pointsDelta: 31 },
        { seq: 3, actorId: 'cpu-1', actorName: 'Cleo', kind: 'hand_end' },
      ],
    });
    expect(ginTrailingHandEnd.turningPoint.seq).not.toBe(3);
    expect(ginTrailingHandEnd.turningPoint.headline).not.toContain('controlled the discard');

    // 500-hand brute-force equivalence check for 11-card pruned evaluateGinEffectiveHand inside computeGinOmniscientHumanWinPct
    const fullDeck: Card[] = [];
    for (const s of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      for (const r of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const) {
        fullDeck.push(c(s, r));
      }
    }
    let eqSeed = 0x51a7c0de;
    const nextEqInt = (max: number): number => {
      eqSeed = (Math.imul(eqSeed, 1664525) + 1013904223) >>> 0;
      return eqSeed % max;
    };
    const bruteBest10CardHand = (eleven: readonly Card[]): Card[] => {
      const full = solveOptimalGinMelds(eleven);
      if (full.deadwoodPoints === 0) return [...eleven];
      let bestDw = Infinity;
      let bestMelded = -1;
      let bestSub: Card[] = eleven.slice(0, 10);
      for (let i = 0; i < 11; i += 1) {
        const sub = eleven.filter((_, idx) => idx !== i);
        const sol = solveOptimalGinMelds(sub);
        const melded = 10 - sol.deadwood.length;
        if (sol.deadwoodPoints < bestDw || (sol.deadwoodPoints === bestDw && melded > bestMelded)) {
          bestDw = sol.deadwoodPoints;
          bestMelded = melded;
          bestSub = sub;
        }
      }
      return bestSub;
    };
    for (let trial = 0; trial < 500; trial += 1) {
      const pool = [...fullDeck];
      for (let k = 0; k < 21; k += 1) {
        const idx = k + nextEqInt(52 - k);
        const tmp = pool[k];
        pool[k] = pool[idx];
        pool[idx] = tmp;
      }
      const eleven = pool.slice(0, 11);
      const tenOpp = pool.slice(11, 21);
      const bestTen = bruteBest10CardHand(eleven);
      const fastPct = computeGinOmniscientHumanWinPct(eleven, tenOpp, {
        knockLimit: 10,
        stockRemaining: 16,
        isHumanTurn: true,
      });
      const brutePct = computeGinOmniscientHumanWinPct(bestTen, tenOpp, {
        knockLimit: 10,
        stockRemaining: 16,
        isHumanTurn: true,
      });
      expect(fastPct).toBe(brutePct);
    }
  });

  it('14. Cycle 3 — Gin turning-point copy honesty (deadwood trim vs real meld) & early-turn equity bounds (18%..82%)', () => {
    // -----------------------------------------------------------------------
    // A. Deadwood trim (15 -> 10 DW, SAME 2 melds / 6 melded cards) MUST NOT say "drew a key meld card"!
    // -----------------------------------------------------------------------
    const humanDw15: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),       // Meld 1: 3s
      c('clubs', 5), c('clubs', 6), c('clubs', 7),            // Meld 2: 5-6-7♣
      c('spades', 10), c('diamonds', 2), c('clubs', 2), c('hearts', 14), // 10+2+2+1 = 15 DW
    ];
    // Human draws 5♦ from stock -> optimal post-discard swaps 10♠ -> 5♦ => 10 DW (still 2 melds, 6 melded cards!)
    const humanDw10PostDraw: Card[] = [...humanDw15, c('diamonds', 5)];
    const humanDw10AfterDiscard: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),
      c('clubs', 5), c('clubs', 6), c('clubs', 7),
      c('diamonds', 5), c('diamonds', 2), c('clubs', 2), c('hearts', 14), // 5+2+2+1 = 10 DW
    ];
    const rivalDw28: Card[] = [
      c('spades', 9), c('hearts', 9), c('diamonds', 9),
      c('hearts', 4), c('hearts', 5), c('hearts', 6),
      c('spades', 13), c('diamonds', 12), c('clubs', 4), c('spades', 4), // 10+10+4+4 = 28 DW
    ];
    expect(solveOptimalGinMelds(humanDw15).deadwoodPoints).toBe(15);
    expect(solveOptimalGinMelds(humanDw15).melds).toHaveLength(2);
    expect(solveOptimalGinMelds(humanDw10AfterDiscard).deadwoodPoints).toBe(10);
    expect(solveOptimalGinMelds(humanDw10AfterDiscard).melds).toHaveLength(2);

    const trimKnockRangeSummary = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      winnerId: 'human',
      winnerName: 'You',
      ginKnockLimit: 10,
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: humanDw10AfterDiscard },
        { id: 'cpu-1', name: 'Hector', isHuman: false, mascotId: 'bramwell', hand: rivalDw28 },
      ],
      initialTableSnapshot: {
        humanHand: humanDw15,
        rivalHands: { 'cpu-1': rivalDw28 },
        discardTop: c('hearts', 12),
      },
      history: [
        {
          seq: 1,
          turn: 7,
          actorId: 'human',
          actorName: 'You',
          kind: 'draw_stock',
          stockRemaining: 19,
          isHumanTurnAfter: true,
          tableSnapshot: {
            humanHand: humanDw10PostDraw,
            rivalHands: { 'cpu-1': rivalDw28 },
            discardTop: c('hearts', 12),
          },
          summary: 'You drew stock',
        },
        {
          seq: 2,
          turn: 7,
          actorId: 'human',
          actorName: 'You',
          kind: 'knock_win',
          pointsDelta: 18,
          stockRemaining: 19,
          tableSnapshot: {
            humanHand: humanDw10AfterDiscard,
            rivalHands: { 'cpu-1': rivalDw28 },
            discardTop: c('spades', 10),
          },
          summary: 'You knocked at 10',
        },
      ],
    });
    expect(trimKnockRangeSummary.turningPoint.headline).not.toMatch(/key meld/i);
    expect(trimKnockRangeSummary.turningPoint.headline).toMatch(/locked knock range \(10 DW\)|trimmed deadwood/i);
    expect(trimKnockRangeSummary.turningPoint.subline).toContain('15 → 10 DW');

    // Non-knock-crossing deadwood trim (22 -> 14 DW, same melds) also emits "trimmed deadwood (22 → 14 DW)"!
    const trim22Hand: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),
      c('clubs', 5), c('clubs', 6), c('clubs', 7),
      c('spades', 13), c('diamonds', 7), c('diamonds', 4), c('hearts', 14), // 10+7+4+1 = 22 DW, 2 melds
    ];
    const trim14HandPostDraw: Card[] = [...trim22Hand, c('spades', 2)]; // drops K♠ -> 2+7+4+1 = 14 DW, STILL 2 melds!
    const trim14Hand: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),
      c('clubs', 5), c('clubs', 6), c('clubs', 7),
      c('spades', 2), c('diamonds', 7), c('diamonds', 4), c('hearts', 14), // 2+7+4+1 = 14 DW, 2 melds
    ];
    expect(solveOptimalGinMelds(trim22Hand).deadwoodPoints).toBe(22);
    expect(solveOptimalGinMelds(trim22Hand).melds).toHaveLength(2);
    expect(solveOptimalGinMelds(trim14Hand).deadwoodPoints).toBe(14);
    expect(solveOptimalGinMelds(trim14Hand).melds).toHaveLength(2);

    const trimMidSummary = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      winnerId: 'human',
      winnerName: 'You',
      ginKnockLimit: 10,
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: trim14Hand },
        { id: 'cpu-1', name: 'Hector', isHuman: false, mascotId: 'bramwell', hand: rivalDw28 },
      ],
      initialTableSnapshot: {
        humanHand: trim22Hand,
        rivalHands: { 'cpu-1': rivalDw28 },
        discardTop: c('hearts', 12),
      },
      history: [
        {
          seq: 1,
          turn: 10,
          actorId: 'human',
          actorName: 'You',
          kind: 'draw_stock',
          stockRemaining: 10,
          isHumanTurnAfter: true,
          tableSnapshot: {
            humanHand: trim14HandPostDraw,
            rivalHands: { 'cpu-1': rivalDw28 },
            discardTop: c('hearts', 12),
          },
          summary: 'You drew stock',
        },
        {
          seq: 2,
          turn: 10,
          actorId: 'human',
          actorName: 'You',
          kind: 'knock_win',
          pointsDelta: 14,
          stockRemaining: 10,
          tableSnapshot: {
            humanHand: trim14Hand,
            rivalHands: { 'cpu-1': rivalDw28 },
            discardTop: c('spades', 13),
          },
          summary: 'Hand ended',
        },
      ],
    });
    expect(trimMidSummary.turningPoint.headline).not.toMatch(/key meld/i);
    expect(trimMidSummary.turningPoint.headline).toContain('trimmed deadwood (22 → 14 DW)');

    // Genuine meld formation on draw_stock STILL emits "drew a key meld card"!
    const humanOneMeldBefore: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),       // Meld 1 (3 cards)
      c('clubs', 5), c('clubs', 6),                           // Partial run waiting on 7♣
      c('spades', 13), c('diamonds', 8), c('diamonds', 4), c('hearts', 2), c('hearts', 14), // 5+6+10+8+4+2+1 = 36 DW
    ];
    const humanTwoMeldsDraw: Card[] = [...humanOneMeldBefore, c('clubs', 7)]; // Completes 5-6-7♣ -> 2 melds, 6 melded cards, 15 DW!
    expect(solveOptimalGinMelds(humanOneMeldBefore).melds).toHaveLength(1);
    expect(solveOptimalGinMelds(humanTwoMeldsDraw).melds).toHaveLength(2);

    const realMeldSummary = buildPostHandBroadcastSummary({
      gameId: 'gin_rummy',
      winnerId: 'human',
      winnerName: 'You',
      ginKnockLimit: 10,
      players: [
        { id: 'human', name: 'You', isHuman: true, hand: humanTwoMeldsDraw.filter((x) => x.id !== 'spades-13') },
        { id: 'cpu-1', name: 'Hector', isHuman: false, mascotId: 'bramwell', hand: rivalDw28 },
      ],
      initialTableSnapshot: {
        humanHand: humanOneMeldBefore,
        rivalHands: { 'cpu-1': rivalDw28 },
        discardTop: c('hearts', 12),
      },
      history: [
        {
          seq: 1,
          turn: 8,
          actorId: 'human',
          actorName: 'You',
          kind: 'draw_stock',
          stockRemaining: 16,
          isHumanTurnAfter: true,
          tableSnapshot: {
            humanHand: humanTwoMeldsDraw,
            rivalHands: { 'cpu-1': rivalDw28 },
            discardTop: c('hearts', 12),
          },
          summary: 'You drew 7♣',
        },
        {
          seq: 2,
          turn: 8,
          actorId: 'human',
          actorName: 'You',
          kind: 'knock_win',
          pointsDelta: 13,
          stockRemaining: 16,
          tableSnapshot: {
            humanHand: humanTwoMeldsDraw.filter((x) => x.id !== 'spades-13'),
            rivalHands: { 'cpu-1': rivalDw28 },
            discardTop: c('spades', 13),
          },
          summary: 'You won knock',
        },
      ],
    });
    expect(realMeldSummary.turningPoint.headline).toBe('You drew a key meld card');

    // -----------------------------------------------------------------------
    // B. Early-turn Gin win-equity calibration (Turns 1..6, stockRemaining 25..31)
    //    Non-knock hands MUST stay inside [18%, 82%] (zero bogus 97% on Turn 2!),
    //    only reaching >92% / <8% once genuinely knock-ready (DW <= 10) or late in the hand!
    // -----------------------------------------------------------------------
    const strongNonKnockDw12: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),
      c('clubs', 5), c('clubs', 6), c('clubs', 7),
      c('diamonds', 8), c('spades', 2), c('hearts', 14), c('clubs', 14), // 8+2+1+1 = 12 DW (NOT knock-ready)
    ];
    const roughHandDw68: Card[] = [
      c('spades', 13), c('hearts', 12), c('diamonds', 11), c('clubs', 10),
      c('hearts', 9), c('diamonds', 8), c('spades', 7), c('clubs', 4),
      c('spades', 2), c('hearts', 14), // 10+10+10+10+9+8+7+4+2+1 = 71 DW -> 0 melds
    ];
    expect(solveOptimalGinMelds(strongNonKnockDw12).deadwoodPoints).toBe(12);
    expect(solveOptimalGinMelds(roughHandDw68).deadwoodPoints).toBeGreaterThanOrEqual(65);

    for (let turn = 1; turn <= 6; turn += 1) {
      const stockRem = 31 - turn;
      const pctHumanAhead = computeGinOmniscientHumanWinPct(strongNonKnockDw12, roughHandDw68, {
        knockLimit: 10,
        stockRemaining: stockRem,
        turnNumber: turn,
        isHumanTurn: true,
      });
      const pctHumanBehind = computeGinOmniscientHumanWinPct(roughHandDw68, strongNonKnockDw12, {
        knockLimit: 10,
        stockRemaining: stockRem,
        turnNumber: turn,
        isHumanTurn: false,
      });
      expect(pctHumanAhead).toBeGreaterThanOrEqual(18);
      expect(pctHumanAhead).toBeLessThanOrEqual(82);
      expect(pctHumanBehind).toBeGreaterThanOrEqual(18);
      expect(pctHumanBehind).toBeLessThanOrEqual(82);
      expect(pctHumanAhead + pctHumanBehind).toBeCloseTo(100, 1);
    }

    // Once genuinely knock-ready on own turn (DW 2 vs DW 71) OR late in hand (stockRemaining = 4), equity can exceed 92%!
    const knockReadyDw2: Card[] = [
      c('spades', 3), c('hearts', 3), c('diamonds', 3),
      c('clubs', 5), c('clubs', 6), c('clubs', 7),
      c('spades', 9), c('hearts', 9), c('diamonds', 9),
      c('diamonds', 2), // 2 DW
    ];
    const knockReadyPct = computeGinOmniscientHumanWinPct(knockReadyDw2, roughHandDw68, {
      knockLimit: 10,
      stockRemaining: 16,
      turnNumber: 9,
      isHumanTurn: true,
    });
    expect(knockReadyPct).toBeGreaterThan(92);
    expect(knockReadyPct).toBeLessThanOrEqual(97);

    const lateStockPct = computeGinOmniscientHumanWinPct(strongNonKnockDw12, roughHandDw68, {
      knockLimit: 10,
      stockRemaining: 4,
      turnNumber: 15,
      isHumanTurn: true,
    });
    expect(lateStockPct).toBeGreaterThan(92);
    expect(lateStockPct).toBeLessThanOrEqual(97);
  });

  it('15. Signature per-animal thinkingGestureKind (100% zero-peeking) & expanded camaraderie beats', () => {
    expect(resolveThinkingGestureKind('barnaby', 'snap', 0.15, false)).toBe('quick_tap');
    expect(resolveThinkingGestureKind('barnaby', 'dramatic', 0.85, false)).toBe('nervous_shuffle');
    expect(resolveThinkingGestureKind('clover', 'snap', 0.15, false)).toBe('quick_tap');
    expect(resolveThinkingGestureKind('clover', 'consider', 0.45, false)).toBe('nervous_shuffle');
    expect(resolveThinkingGestureKind('vesper', 'consider', 0.50, false)).toBe('confident_poise');
    expect(resolveThinkingGestureKind('vesper', 'dramatic', 0.85, false)).toBe('decoy_slide');
    expect(resolveThinkingGestureKind('chameleon', 'dramatic', 0.80, true)).toBe('decoy_slide');
    expect(resolveThinkingGestureKind('bramwell', 'consider', 0.48, false)).toBe('slow_scan');
    expect(resolveThinkingGestureKind('bramwell', 'dramatic', 0.85, false)).toBe('confident_poise');
    expect(resolveThinkingGestureKind('aldous', 'consider', 0.45, false)).toBe('slow_scan');
    expect(resolveThinkingGestureKind('aldous', 'dramatic', 0.85, false)).toBe('nervous_shuffle');

    // Dual-tail Hollywooding zero-leak proof: identical thinkingGestureKind on monster vs bluff!
    const monster = computeHumanTimingDecision({
      mascotId: 'vesper',
      difficulty: 'master',
      decisionEntropy: 0.55,
      pacePreset: 'broadcast',
      isMonsterHand: true,
      isBluff: false,
      rngSeed: 123456,
    });
    const bluff = computeHumanTimingDecision({
      mascotId: 'vesper',
      difficulty: 'master',
      decisionEntropy: 0.55,
      pacePreset: 'broadcast',
      isMonsterHand: false,
      isBluff: true,
      rngSeed: 123456,
    });
    expect(monster.thinkingGestureKind).toBeDefined();
    expect(monster.thinkingGestureKind).toBe(bluff.thinkingGestureKind);

    const seats = [
      { seatId: 'cpu-1', mascotId: 'vesper' as MascotId },
      { seatId: 'cpu-2', mascotId: 'barnaby' as MascotId },
      { seatId: 'cpu-3', mascotId: 'aldous' as MascotId },
    ];
    const stalk = buildCamaraderieReactions({
      kind: 'hearts_queen_stalking',
      seatedRivals: seats,
      actorId: 'cpu-1',
    });
    expect(stalk.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('smug');
    expect(stalk.find((r) => r.seatId === 'cpu-2')?.emotion).toBe('shock');
    expect(stalk.find((r) => r.seatId === 'cpu-3')?.emotion).toBe('wince');
    expect(stalk.every((r) => r.lookAtFelt === true)).toBe(true);

    const tellRead = buildCamaraderieReactions({
      kind: 'old_maid_tell_read',
      seatedRivals: seats,
      winnerId: 'human',
      victimId: 'cpu-1',
    });
    expect(tellRead.find((r) => r.seatId === 'cpu-1')?.emotion).toBe('shock');
    expect(tellRead.find((r) => r.seatId === 'cpu-2')?.emotion).toBe('amused');
    expect(tellRead.find((r) => r.seatId === 'cpu-3')?.emotion).toBe('amused');

    const royal = buildCamaraderieReactions({
      kind: 'war_royal_clash',
      seatedRivals: [{ seatId: 'cpu-1', mascotId: 'barnaby' }],
      winnerId: 'human',
      victimId: 'cpu-1',
    });
    expect(royal[0].emotion).toBe('shock');

    const nearMiss = buildCamaraderieReactions({
      kind: 'war_near_miss',
      seatedRivals: [{ seatId: 'cpu-1', mascotId: 'barnaby' }],
      winnerId: 'human',
      victimId: 'cpu-1',
    });
    expect(nearMiss[0].emotion).toBe('wince');
  });
});
