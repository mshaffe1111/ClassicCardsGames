import { describe, expect, it } from 'vitest';
import { MASCOTS_CATALOG } from '../../src/core/catalog';
import type { Card, MascotId } from '../../src/core/types';
import {
  buildBlackjackTablemateQuip,
  chooseBlackjackTablemateAction,
} from '../../src/games/blackjack/ai';
import {
  createBlackjackState,
  toBlackjackCpuPublicView,
} from '../../src/games/blackjack/rules';
import {
  computeCrazyEightsHint,
  createInitialCrazyEightsState,
} from '../../src/games/crazy-eights/rules';
import { MultiGameController } from '../../src/games/MultiGameController';
import { computePublicBroadcastChyron } from '../../src/games/BroadcastTelemetryEngine';
import { ginRunOrder } from '../../src/games/gin-rummy/rules';
import { buildGoFishMascotAskHeadline } from '../../src/games/go-fish/rules';
import {
  applyOldMaidAction,
  createInitialOldMaidState,
} from '../../src/games/old-maid/rules';
import {
  buildConfessionLine,
  type PokerBluffConfessionKind,
} from '../../src/games/poker-holdem/rules';
import {
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  ParlorBanterEngine,
  classifyBanterPriority,
  type BanterTrigger,
} from '../../src/ui/ParlorBanterEngine';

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

const DANGLING_POSSESSIVE_RE = /\b(to|on|onto|for|from|hits|into)\s+your([.,!?—]|$)/i;
const CARTOON_SLOP_RE = /\b(ooh-ooh|bananas?|squawk)\b/i;
const ELLIPSIS_RE = /(\.\.\.|…|\.{2,})/;

describe('Wave C & D — Gameplay Precision, Hearts BUG-040, 90-Pair Cross-Talk & Poker/Blackjack Comedy', () => {
  it('enforces strict 1:1 mascot audioEvent mapping across all 10 animals in MASCOTS_CATALOG', () => {
    expect(MASCOTS_CATALOG).toHaveLength(10);
    const seenEvents = new Set<string>();
    for (const m of MASCOTS_CATALOG) {
      expect(m.audioEvent, `mascot ${m.id} audioEvent must match mascot_${m.id}`).toBe(
        `mascot_${m.id}`,
      );
      expect(seenEvents.has(m.audioEvent)).toBe(false);
      seenEvents.add(m.audioEvent);
    }
  });

  it('[BUG-037] syncs Crazy Eights Coach Hint draw text to drawLimit (draw_1 vs unlimited)', () => {
    const base = createInitialCrazyEightsState({
      mode: 'classic',
      drawLimit: 'draw_1',
      playerCount: 4,
      opponents: ['barnaby', 'vesper', 'pip'],
      difficulty: 'club',
      seed: 42,
    });
    // Force a clean non-matching hand vs top 6♦ so Coach recommends DRAW
    const topDiscard: Card = { id: 'diamonds-6', suit: 'diamonds', rank: 6 };
    const stuckHand: Card[] = [
      { id: 'clubs-3', suit: 'clubs', rank: 3 },
      { id: 'spades-9', suit: 'spades', rank: 9 },
      { id: 'hearts-11', suit: 'hearts', rank: 11 },
    ];
    const drawOneState = {
      ...base,
      phase: 'playing' as const,
      activePlayerIndex: 0,
      activeSuit: 'diamonds' as const,
      pendingDrawCount: 0,
      discardPile: [topDiscard],
      players: base.players.map((p, idx) => (idx === 0 ? { ...p, hand: stuckHand } : p)),
    };
    const drawOneHint = computeCrazyEightsHint(drawOneState);
    expect(drawOneHint.reason).toContain('draw 1 card');
    expect(drawOneHint.reason.toLowerCase()).not.toContain('until you find a playable');

    const unlimitedHint = computeCrazyEightsHint({
      ...drawOneState,
      config: { ...drawOneState.config, drawLimit: 'unlimited' },
    });
    expect(unlimitedHint.reason.toLowerCase()).toContain('draw until you find a playable');
  });

  it('[BUG-040] attributes Hearts Q♠ trick lead & exact 13..16 penalty points accurately across Shelldon/Hector and all pairs', () => {
    const engine = new ParlorBanterEngine();
    const seatedRivals = [
      { playerId: 'cpu-1', mascotId: 'bramwell' as MascotId, name: 'Hector' },
      { playerId: 'cpu-2', mascotId: 'aldous' as MascotId, name: 'Shelldon' },
      { playerId: 'cpu-3', mascotId: 'chameleon' as MascotId, name: 'Camille' },
    ];

    // Exact BUG-040 scenario: Hector led 8♠, Shelldon ate Q♠ + 1♥ (14 pts!)
    for (const seed of [11, 22, 33, 44, 55, 66]) {
      const ex = engine.generateExchange(
        {
          gameId: 'hearts',
          trigger: 'hearts_ate_queen',
          speakerId: 'cpu-2',
          speakerMascot: 'aldous',
          targetPlayerId: 'cpu-1',
          targetMascot: 'bramwell',
          targetName: 'Hector',
          trickLeadPlayerId: 'cpu-1',
          trickLeadName: 'Hector',
          trickLeadSuit: 'spades',
          trickPenaltyPoints: 14,
          pointsDelta: 14,
          otherSeatedRivals: seatedRivals,
          maxLengthMode: 'air_pocket',
        },
        seed,
      );
      expect(ex.lines).toHaveLength(2);
      expect(ex.primary.headline).not.toMatch(/\bon my (?:own )?lead\b/i);
      expect(ex.primary.headline).not.toMatch(/\b(13|thirteen)\b/i);
      expect(ex.primary.headline).toContain('14');
      for (const line of ex.lines) {
        expect(line.text.length, `<=52 chars: "${line.text}"`).toBeLessThanOrEqual(
          MOBILE_ACTIVE_BANTER_MAX_CHARS,
        );
        expect(line.text).not.toMatch(ELLIPSIS_RE);
      }
    }

    // Off-suit slough (Clubs lead, Q♠ sloughed + 2♥ = 15 pts): must NOT say "Spade trap" or "13"
    const clubSloughEx = engine.generateExchange(
      {
        gameId: 'hearts',
        trigger: 'hearts_ate_queen',
        speakerId: 'cpu-3',
        speakerMascot: 'chameleon',
        targetPlayerId: 'cpu-1',
        targetMascot: 'bramwell',
        targetName: 'Hector',
        trickLeadPlayerId: 'cpu-2',
        trickLeadName: 'Shelldon',
        trickLeadSuit: 'clubs',
        trickPenaltyPoints: 15,
        pointsDelta: 15,
        otherSeatedRivals: seatedRivals,
        maxLengthMode: 'air_pocket',
      },
      99,
    );
    expect(clubSloughEx.primary.headline).not.toMatch(/\bon my (?:own )?lead\b/i);
    expect(clubSloughEx.primary.headline).toContain('15');
    expect(clubSloughEx.reply?.headline ?? '').not.toMatch(/Spade trap/i);
  });

  it('produces species-specific non-Mad-Lib Old Maid Tell-Hunter captions across all 10 mascots with reliable tell rate', () => {
    let observedTells = 0;
    let cpuHeldQueenTurns = 0;
    const totalTrials = 50;
    const seenCaptions = new Set<string>();

    for (let i = 0; i < totalTrials; i += 1) {
      const mascot = ALL_MASCOTS[i % ALL_MASCOTS.length];
      let st = createInitialOldMaidState({
        mode: 'tell_hunter',
        playerCount: 2,
        difficulty: 'club',
        seed: 700 + i * 17,
        opponents: [mascot],
        manualHumanPairs: false,
      });
      // Advance if CPU goes first so human becomes active drawer
      let guard = 0;
      while (st.phase === 'playing' && st.activePlayerIndex !== 0 && guard < 12) {
        const donor = st.players[0];
        if (donor.hand.length === 0) break;
        st = applyOldMaidAction(st, {
          type: 'DRAW_FROM_DONOR',
          actorId: st.players[st.activePlayerIndex].id,
          slotIndex: 0,
        });
        guard += 1;
      }
      const cpuHasQueen =
        st.phase === 'playing' &&
        st.activePlayerIndex === 0 &&
        st.players[1].hand.length >= 2 &&
        st.players[1].hand.some((c) => c.id === 'spades-12');
      if (cpuHasQueen) {
        cpuHeldQueenTurns += 1;
        if (st.donorTell) {
          observedTells += 1;
          seenCaptions.add(st.donorTell.caption);
          expect(st.donorTell.caption).not.toMatch(/subtle .+ twitch!/i);
          expect(st.donorTell.caption).not.toMatch(ELLIPSIS_RE);
        }
      }
    }

    // Whenever the donor actually holds Q♠ in Tell-Hunter mode, tell emission must be reliable (>= 55%)
    expect(cpuHeldQueenTurns).toBeGreaterThanOrEqual(10);
    expect(observedTells / cpuHeldQueenTurns).toBeGreaterThanOrEqual(0.55);
    expect(seenCaptions.size).toBeGreaterThanOrEqual(6);
  });

  it('delivers 2-beat character-voiced cross-talk across ALL 90 ordered animal pairs with zero cartoon slop or dangling possessives', () => {
    const triggers: readonly BanterTrigger[] = [
      'hearts_ate_queen',
      'hearts_queen_dumped',
      'hearts_broken',
      'hearts_heavy_dump',
      'c8_wild_suit_shift',
      'c8_one_card_warning',
      'poker_bluff_reveal',
      'blackjack_bold_double',
    ];
    const violations: string[] = [];

    for (const attacker of ALL_MASCOTS) {
      for (const defender of ALL_MASCOTS) {
        if (attacker === defender) continue;
        const engine = new ParlorBanterEngine();
        const rivals = [
          { playerId: 'cpu-a', mascotId: attacker, name: MASCOTS_CATALOG.find((m) => m.id === attacker)!.name },
          { playerId: 'cpu-d', mascotId: defender, name: MASCOTS_CATALOG.find((m) => m.id === defender)!.name },
        ];
        for (const trigger of triggers) {
          const ex = engine.generateExchange(
            {
              gameId: trigger.startsWith('hearts_')
                ? 'hearts'
                : trigger.startsWith('c8_')
                  ? 'crazy_eights'
                  : 'go_fish',
              trigger,
              speakerId: 'cpu-a',
              speakerMascot: attacker,
              targetPlayerId: 'cpu-d',
              targetMascot: defender,
              targetName: rivals[1].name,
              trickLeadPlayerId: 'cpu-d',
              trickLeadName: rivals[1].name,
              trickLeadSuit: 'spades',
              trickPenaltyPoints: trigger === 'hearts_heavy_dump' ? 3 : 14,
              pointsDelta: trigger === 'hearts_heavy_dump' ? 3 : 14,
              otherSeatedRivals: rivals,
              maxLengthMode: 'air_pocket',
            },
            101,
          );
          if (ex.lines.length !== 2) {
            violations.push(`${attacker}->${defender} [${trigger}]: expected 2 beats, got ${ex.lines.length}`);
            continue;
          }
          for (const line of ex.lines) {
            if (line.text.length > MOBILE_ACTIVE_BANTER_MAX_CHARS) {
              violations.push(
                `${attacker}->${defender} [${trigger}]: >52 chars (${line.text.length}): "${line.text}"`,
              );
            }
            if (ELLIPSIS_RE.test(line.text)) {
              violations.push(`${attacker}->${defender} [${trigger}]: ellipsis in "${line.text}"`);
            }
            if (CARTOON_SLOP_RE.test(line.text)) {
              violations.push(`${attacker}->${defender} [${trigger}]: cartoon slop in "${line.text}"`);
            }
            if (DANGLING_POSSESSIVE_RE.test(line.text)) {
              violations.push(`${attacker}->${defender} [${trigger}]: dangling possessive in "${line.text}"`);
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('classifies all 6 new Wave C & D triggers cleanly and guards mobile lines against cartoon slop and dangling possessives', () => {
    expect(classifyBanterPriority('hearts_heavy_dump')).toBe('P1');
    expect(classifyBanterPriority('poker_cooler_clash')).toBe('P0');
    expect(classifyBanterPriority('poker_hero_call')).toBe('P1');
    expect(classifyBanterPriority('blackjack_bold_double')).toBe('P1');
    expect(classifyBanterPriority('blackjack_split_action')).toBe('P1');
    expect(classifyBanterPriority('blackjack_table_bust')).toBe('P1');

    const newTriggers: readonly BanterTrigger[] = [
      'hearts_heavy_dump',
      'poker_cooler_clash',
      'poker_hero_call',
      'blackjack_bold_double',
      'blackjack_split_action',
      'blackjack_table_bust',
      'hearts_queen_dumped_on_human',
      'oldmaid_pluck_suspense',
    ];
    const violations: string[] = [];

    for (const mascot of ALL_MASCOTS) {
      const engine = new ParlorBanterEngine();
      for (const trigger of newTriggers) {
        for (const seed of [1, 2, 3, 4]) {
          const ex = engine.generateExchange(
            {
              gameId: trigger.startsWith('hearts_')
                ? 'hearts'
                : trigger.startsWith('oldmaid_')
                  ? 'old_maid'
                  : 'go_fish',
              trigger,
              speakerId: 'cpu-1',
              speakerMascot: mascot,
              targetName: 'You',
              pointsDelta: 3,
              maxLengthMode: 'mobile_active',
            },
            seed * 37,
          );
          if (ex.headline.length > MOBILE_ACTIVE_BANTER_MAX_CHARS) {
            violations.push(`${mascot}|${trigger}: >52 chars (${ex.headline.length}): "${ex.headline}"`);
          }
          if (ELLIPSIS_RE.test(ex.headline)) {
            violations.push(`${mascot}|${trigger}: ellipsis in "${ex.headline}"`);
          }
          if (CARTOON_SLOP_RE.test(ex.headline)) {
            violations.push(`${mascot}|${trigger}: cartoon slop in "${ex.headline}"`);
          }
          if (DANGLING_POSSESSIVE_RE.test(ex.headline)) {
            violations.push(`${mascot}|${trigger}: dangling possessive in "${ex.headline}"`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('[Wave D] gives all 10 mascots distinct, rotating <=52-char Poker Hold’em confessions across all 4 kinds and both outcomes', () => {
    const kinds: readonly PokerBluffConfessionKind[] = [
      'river_bluff',
      'hero_call',
      'cooler',
      'slowplay_trap',
    ];

    for (const kind of kinds) {
      for (const fooled of [true, false]) {
        const distinctAcrossCast = new Set<string>();
        for (const mascot of ALL_MASCOTS) {
          const v0 = buildConfessionLine(mascot, kind, fooled, 0);
          const v1 = buildConfessionLine(mascot, kind, fooled, 1);
          expect(v0.length, `${mascot}|${kind}|${fooled}|0`).toBeLessThanOrEqual(52);
          expect(v1.length, `${mascot}|${kind}|${fooled}|1`).toBeLessThanOrEqual(52);
          expect(v0).not.toBe(v1);
          expect(v0).not.toMatch(ELLIPSIS_RE);
          expect(v1).not.toMatch(ELLIPSIS_RE);
          expect(v0).not.toMatch(CARTOON_SLOP_RE);
          expect(v1).not.toMatch(CARTOON_SLOP_RE);
          distinctAcrossCast.add(v0);
        }
        // Every single mascot must have its own distinct line — zero shared generic strings!
        expect(distinctAcrossCast.size, `${kind} (fooled=${fooled})`).toBe(10);
      }
    }
  });

  it('[Wave D] gives all 10 mascots distinct <=52-char Blackjack casino tablemate quips and exact banterTrigger hooks', () => {
    const actions = ['DOUBLE', 'SPLIT', 'SURRENDER', 'HIT', 'STAND'] as const;
    for (const action of actions) {
      const distinct = new Set<string>();
      for (const mascot of ALL_MASCOTS) {
        const q0 = buildBlackjackTablemateQuip(
          mascot,
          action,
          { total: action === 'STAND' ? 20 : 11, isSoft: false },
          6,
          action === 'HIT',
          0,
        );
        const q1 = buildBlackjackTablemateQuip(
          mascot,
          action,
          { total: action === 'STAND' ? 20 : 11, isSoft: false },
          6,
          action === 'HIT',
          1,
        );
        expect(q0.length, `${mascot}|${action}|0`).toBeLessThanOrEqual(52);
        expect(q1.length, `${mascot}|${action}|1`).toBeLessThanOrEqual(52);
        expect(q0).not.toBe(q1);
        expect(q0).not.toMatch(ELLIPSIS_RE);
        expect(q0).not.toMatch(CARTOON_SLOP_RE);
        distinct.add(q0);
      }
      expect(distinct.size, `Blackjack ${action} distinct cast quips`).toBe(10);
    }

    // Verify live chooseBlackjackTablemateAction emits non-empty quip & banterTrigger on Double/Split
    const bjState = createBlackjackState({
      tablemates: ['barnaby', 'vesper', 'bramwell'],
      seed: 2026,
    });
    const tm = bjState.tablemates[0];
    const mockState = {
      ...bjState,
      phase: 'tablemate_turn' as const,
      activeActorId: tm.seatId,
      dealerCards: [
        { id: 'd-6', suit: 'diamonds' as const, rank: 6 as const },
        { id: 'd-10', suit: 'clubs' as const, rank: 10 as const },
      ],
      tablemates: bjState.tablemates.map((t, idx) =>
        idx === 0
          ? {
              ...t,
              activeHandIndex: 0,
              hands: [
                {
                  handId: `${t.seatId}-h0`,
                  cards: [
                    { id: 'h-5', suit: 'hearts' as const, rank: 5 as const },
                    { id: 'h-6', suit: 'spades' as const, rank: 6 as const },
                  ],
                  total: 11,
                  isSoft: false,
                  betChips: 25,
                  isDoubled: false,
                  isFromSplit: false,
                  isSplitAce: false,
                  status: 'active' as const,
                  settled: false,
                },
              ],
            }
          : t,
      ),
    };
    const view = toBlackjackCpuPublicView(mockState, tm.seatId);
    const decision = chooseBlackjackTablemateAction(view);
    expect(decision.action.type).toBe('DOUBLE');
    expect(decision.banterTrigger).toBe('blackjack_bold_double');
    expect(decision.quip.length).toBeGreaterThan(8);
    expect(decision.quip.length).toBeLessThanOrEqual(52);
  });

  it('[BUG-050] keeps Sort • Suit strictly monotonically ascending inside every suit across all 6 classic games (including Gin K♠ vs 5♠,9♠,10♠)', () => {
    const games = [
      'go_fish',
      'crazy_eights',
      'old_maid',
      'gin_rummy',
      'hearts',
    ] as const;

    for (const gameId of games) {
      const ctrl = new MultiGameController({
        gameId,
        variantId: gameId === 'gin_rummy' ? 'standard' : 'classic',
        playerCount: gameId === 'hearts' ? 4 : 2,
        difficulty: 'club',
        seed: 9012,
        opponents: ['mochi', 'barnaby', 'vesper'],
      });
      ctrl.setHandSortMode('suit');
      const vis = ctrl.getVisualState();
      expect(vis.humanHand.length).toBeGreaterThan(0);

      // Verify suit blocks never interleave and ranks inside each suit strictly ascend
      const seenSuits = new Set<string>();
      let prevSuit: string | null = null;
      let prevOrder = -1;
      for (const hc of vis.humanHand) {
        const suit = hc.card.suit;
        const ord = gameId === 'gin_rummy' ? ginRunOrder(hc.card.rank) : hc.card.rank;
        if (suit !== prevSuit) {
          expect(seenSuits.has(suit), `${gameId} Sort • Suit must group ${suit} contiguously`).toBe(false);
          seenSuits.add(suit);
          prevSuit = suit;
          prevOrder = ord;
        } else {
          expect(
            ord,
            `${gameId} Sort • Suit rank order inside ${suit} (${prevOrder} -> ${ord})`,
          ).toBeGreaterThan(prevOrder);
          prevOrder = ord;
        }
      }
    }
  });

  it('[Wave E] delivers distinct 10-animal Go Fish rival ask headlines, BUG-054 1-card chyron grammar, and >=1000ms routine War felt hold', () => {
    const distinctAsks = new Set<string>();
    for (const mascot of ALL_MASCOTS) {
      const a0 = buildGoFishMascotAskHeadline(mascot, 'Jacks', false, 0);
      const a1 = buildGoFishMascotAskHeadline(mascot, 'Jacks', false, 1);
      expect(a0).toContain('Jacks');
      expect(a1).toContain('Jacks');
      expect(a0).not.toBe(a1);
      for (let seed = 0; seed < 3; seed += 1) {
        const normalAsk = buildGoFishMascotAskHeadline(mascot, 'Queens', false, seed);
        const hookAsk = buildGoFishMascotAskHeadline(mascot, 'Queens', true, seed);
        expect(normalAsk.length, `${mascot} Go Fish ask #${seed}`).toBeLessThanOrEqual(52);
        expect(hookAsk.length, `${mascot} Go Fish HOOK ask #${seed}`).toBeLessThanOrEqual(52);
        expect(normalAsk).not.toMatch(ELLIPSIS_RE);
        expect(normalAsk).not.toMatch(CARTOON_SLOP_RE);
        expect(hookAsk).toContain('HOOK ×2!');
        expect(hookAsk).toContain('Queens');
      }
      distinctAsks.add(a0);
    }
    expect(distinctAsks.size).toBe(10);

    // BUG-054: Crazy Eights 1-card danger chyron must say "You're one card away!" (never "You one card away")
    const humanDanger = computePublicBroadcastChyron({
      gameId: 'crazy_eights',
      oddsMode: 'broadcast',
      oneCardDangerSeats: [{ playerId: 'human', name: 'You' }],
      justRecycledStock: null,
    });
    expect(humanDanger?.detail).toBe('You’re one card away!');
    const rivalDanger = computePublicBroadcastChyron({
      gameId: 'crazy_eights',
      oddsMode: 'broadcast',
      oneCardDangerSeats: [{ playerId: 'cpu-1', name: 'Hank' }],
      justRecycledStock: null,
    });
    expect(rivalDanger?.detail).toBe('Hank is one card away');

    // Classic War routine flip dwell hold must be >= 1000ms (accounting for 380ms flight -> >=620ms flat on felt)
    const warCtrl = new MultiGameController({
      gameId: 'classic_war',
      variantId: 'classic',
      playerCount: 2,
      difficulty: 'club',
      seed: 1234,
      opponents: ['barnaby'],
    });
    const warVis = warCtrl.getVisualState();
    expect(warVis.warVisualState?.recommendedCollectHoldMs).toBeGreaterThanOrEqual(1000);
  });
});
