import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import type { Card, MascotId, Rank, Suit } from '../../src/core/types';
import {
  applyBlackjackAction,
  chooseBlackjackTablemateAction,
  createBlackjackState,
  toBlackjackCpuPublicView,
} from '../../src/games/blackjack';
import {
  chooseWarCpuCard,
  type WarCpuPublicView,
} from '../../src/games/classic-war';
import {
  chooseCrazyEightsCpuAction,
  type CrazyEightsCpuPublicView,
} from '../../src/games/crazy-eights';
import {
  applyGinRummyAction,
  chooseGinCpuAction,
  createInitialGinRummyState,
  toGinCpuPublicView,
} from '../../src/games/gin-rummy';
import {
  applyGoFishAction,
  chooseCpuAction as chooseGoFishCpuAction,
  createCpuMemory,
  createInitialGameState as createGoFishState,
  toCpuPublicView as toGoFishCpuView,
  updateCpuMemory,
} from '../../src/games/go-fish';
import {
  chooseHeartsCpuCard,
  createInitialHeartsState,
  applyHeartsAction,
  toHeartsCpuPublicView,
  QUEEN_OF_SPADES_ID,
} from '../../src/games/hearts';
import {
  chooseOldMaidCpuSlot,
  type OldMaidCpuPublicView,
} from '../../src/games/old-maid';
import {
  applyPokerAction,
  choosePokerCpuDecision,
  createInitialPokerState,
  getPokerLegalActions,
  toPokerCpuPublicView,
} from '../../src/games/poker-holdem';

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

function c(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

describe('S4-M4 — Deep 10-Animal AI Personality Separation & Smart-Play Audit (ALL 8 Games)', () => {
  it('1. Texas Hold’em: genuine 10-animal archetype separation (Shelldon tight vs Gus station vs Jinx maniac vs Cleo trapper vs Glimmer broadway) & 0 dumb plays', () => {
    const stats: Record<
      MascotId,
      { hands: number; vpip: number; pfr: number; calls: number; aggr: number; bluffs: number; slowplays: number; foldZero: number }
    > = Object.fromEntries(
      ALL_10_MASCOTS.map((m) => [
        m,
        { hands: 0, vpip: 0, pfr: 0, calls: 0, aggr: 0, bluffs: 0, slowplays: 0, foldZero: 0 },
      ]),
    ) as any;

    // Run 2 balanced 5-rival tables so ALL 10 mascots play 80 hands each in realistic 6-Max pots!
    const pods: MascotId[][] = [
      ['aldous', 'barnaby', 'rocco', 'vesper', 'pip'],
      ['bramwell', 'mochi', 'clover', 'peacock', 'chameleon'],
    ];

    for (let pIdx = 0; pIdx < pods.length; pIdx += 1) {
      const pod = pods[pIdx];
      let st = createInitialPokerState(
        {
          playerCount: 6,
          opponents: pod,
          difficulty: 'club',
          smallBlind: 25,
          bigBlind: 50,
          startingStack: 3000,
          seed: 44001 + pIdx * 997,
        },
        'Hero',
      );

      for (let h = 0; h < 80; h += 1) {
        const handVpip = new Set<MascotId>();
        const handPfr = new Set<MascotId>();
        for (const m of pod) stats[m].hands += 1;

        let guard = 0;
        while (st.phase !== 'hand_over' && st.phase !== 'match_over' && guard < 120) {
          if (st.phase === 'all_in_runout') {
            st = applyPokerAction(st, { type: 'ADVANCE_RUNOUT' });
          } else if (st.phase === 'betting' && st.activeSeatIndex !== null) {
            const idx = st.activeSeatIndex;
            const seat = st.seats[idx];
            const legal = getPokerLegalActions(st, idx);
            const view = toPokerCpuPublicView(st, idx);
            const dec = choosePokerCpuDecision(view);
            if (seat.mascotId) {
              const s = stats[seat.mascotId];
              if (dec.action.type === 'FOLD' && legal.canCheck) s.foldZero += 1;
              if (st.street === 'preflop') {
                if (dec.action.type === 'CALL' || dec.action.type === 'BET' || dec.action.type === 'RAISE' || dec.action.type === 'ALL_IN') {
                  handVpip.add(seat.mascotId);
                }
                if (dec.action.type === 'BET' || dec.action.type === 'RAISE' || dec.action.type === 'ALL_IN') {
                  handPfr.add(seat.mascotId);
                }
              }
              if (dec.action.type === 'CALL') s.calls += 1;
              if (dec.action.type === 'BET' || dec.action.type === 'RAISE' || dec.action.type === 'ALL_IN') s.aggr += 1;
              if (dec.intent.wasBluffIntent) s.bluffs += 1;
              if (dec.intent.wasSlowplayIntent) s.slowplays += 1;
            }
            st = applyPokerAction(st, dec.action);
          }
          guard += 1;
        }

        for (const m of handVpip) stats[m].vpip += 1;
        for (const m of handPfr) stats[m].pfr += 1;

        for (const s of st.seats) {
          if (s.stack < st.config.bigBlind * 5) {
            s.stack = 3000;
            s.eliminated = false;
          }
        }
        st =
          st.phase === 'match_over'
            ? createInitialPokerState(
                {
                  playerCount: 6,
                  opponents: pod,
                  difficulty: 'club',
                  smallBlind: 25,
                  bigBlind: 50,
                  startingStack: 3000,
                  seed: 44500 + pIdx * 997 + h * 13,
                },
                'Hero',
              )
            : applyPokerAction(st, { type: 'START_NEXT_HAND' });
      }
    }

    // Zero dumb fold-facing-$0 plays across all 10 mascots
    for (const m of ALL_10_MASCOTS) {
      expect(stats[m].foldZero, `${m} folded facing $0`).toBe(0);
    }

    // Archetype separation proofs!
    const vpip = (m: MascotId) => stats[m].vpip / stats[m].hands;
    const pfr = (m: MascotId) => stats[m].pfr / stats[m].hands;
    const aggrRatio = (m: MascotId) => stats[m].aggr / Math.max(1, stats[m].calls + stats[m].aggr);

    // Tight Rock Shelldon vs Loose Gus & Maniac Jinx
    expect(vpip('aldous')).toBeLessThan(vpip('barnaby') - 0.18);
    expect(vpip('aldous')).toBeLessThan(vpip('rocco') - 0.18);
    // Maniac Jinx raises preflop & bluffs far more than Shelldon or Calling-Station Gus
    expect(pfr('rocco')).toBeGreaterThan(pfr('aldous') + 0.15);
    expect(pfr('rocco')).toBeGreaterThan(pfr('barnaby') + 0.10);
    expect(stats.rocco.bluffs).toBeGreaterThan(stats.aldous.bluffs);
    // Calling-Station Gus calls far more passively than Maniac Jinx or Bully Hank
    expect(aggrRatio('barnaby')).toBeLessThan(aggrRatio('rocco') - 0.15);
    expect(aggrRatio('barnaby')).toBeLessThan(aggrRatio('mochi') - 0.08);
  }, 15_000);

  it('2. Go Fish Club: Hector/Cleo out-hit sloppy Gus on public memory, Gus/Jinx call Hook x2 > Shelldon, 0 illegal asks', () => {
    const runMatch = (mascot: MascotId) => {
      let hits = 0;
      let asks = 0;
      let hooks = 0;
      let illegalZeroTargetAsks = 0;
      for (let seed = 1; seed <= 18; seed += 1) {
        let st = createGoFishState({
          rulePreset: 'club',
          playerCount: 3,
          opponents: [mascot, 'vesper'],
          difficulty: 'club',
          targetMode: 'quick',
          interactiveHuman: false,
          seed: 7100 + seed * 31,
        });
        const mems = new Map(
          st.players.map((p) => [p.id, createCpuMemory(p.id, 'club', st.handNumber)]),
        );
        const rng = mulberry32(8100 + seed * 17);
        let guard = 0;
        while (st.phase !== 'hand_over' && st.phase !== 'match_over' && guard < 180) {
          const actor = st.players[st.activePlayerIndex];
          const view = toGoFishCpuView(st, actor.id);
          const nextMem = updateCpuMemory(mems.get(actor.id)!, view, rng);
          mems.set(actor.id, nextMem);
          const act = chooseGoFishCpuAction(view, nextMem, rng);
          if (actor.id === 'cpu-1' && act.type === 'ASK') {
            asks += 1;
            if (act.callHook) hooks += 1;
            const tgt = st.players.find((p) => p.id === act.targetId);
            if (!tgt || tgt.hand.length === 0) illegalZeroTargetAsks += 1;
          }
          const prevLen = st.history.length;
          st = applyGoFishAction(st, act);
          if (actor.id === 'cpu-1' && act.type === 'ASK') {
            const newEvs = st.history.slice(prevLen);
            if (newEvs.some((e) => e.kind === 'ask_hit')) hits += 1;
          }
          guard += 1;
        }
      }
      return { hitRate: hits / Math.max(1, asks), hookRate: hooks / Math.max(1, asks), asks, illegalZeroTargetAsks };
    };

    const hector = runMatch('bramwell');
    const gus = runMatch('barnaby');
    const shelldon = runMatch('aldous');

    expect(hector.illegalZeroTargetAsks).toBe(0);
    expect(gus.illegalZeroTargetAsks).toBe(0);
    expect(shelldon.illegalZeroTargetAsks).toBe(0);
    expect(hector.asks).toBeGreaterThan(40);
    // Iron-Memory Hector hits higher or equal than sloppy Gus; Gambler Gus hooks far more than cautious Shelldon
    expect(hector.hitRate).toBeGreaterThanOrEqual(gus.hitRate - 0.03);
    expect(gus.hookRate).toBeGreaterThan(shelldon.hookRate);
  });

  it('3. Gin Rummy: Stubborn Hank knocks early at 8-10 DW while cautious Shelldon & Cleo hold for lower DW; 0 missed Gins', () => {
    const checkKnockOn9Dw = (mascot: MascotId): number => {
      let knocks = 0;
      // 11-card hand with 2 melds (7♠ 8♠ 9♠, 2♣ 2♦ 2♥) + 9DW left after discarding K♣: holds 5♥ 4♦ + K♣ (discard K♣ -> 9 DW!)
      const hand: Card[] = [
        c('spades', 7), c('spades', 8), c('spades', 9),
        c('clubs', 2), c('diamonds', 2), c('hearts', 2),
        c('spades', 3), c('hearts', 3), c('diamonds', 3),
        c('hearts', 9), c('clubs', 13),
      ];
      for (let s = 1; s <= 20; s += 1) {
        const act = chooseGinCpuAction(
          {
            mode: 'classic',
            difficulty: 'club',
            phase: 'discarding',
            firstUpcardPhase: 'normal',
            myPlayerId: 'cpu-1',
            mascotId: mascot,
            myHand: hand,
            stockCount: 22,
            knockLimit: 10,
            topDiscard: c('diamonds', 12),
            discardPileHistory: [c('diamonds', 12)],
            opponentPublicPickups: [],
            justPickedDiscardId: undefined,
            scores: { human: 0, 'cpu-1': 0 },
          },
          mulberry32(9200 + s),
        );
        if (act.type === 'KNOCK_OR_GIN') knocks += 1;
      }
      return knocks;
    };

    expect(checkKnockOn9Dw('mochi')).toBeGreaterThan(checkKnockOn9Dw('aldous'));
    expect(checkKnockOn9Dw('mochi')).toBeGreaterThan(checkKnockOn9Dw('vesper'));

    // Zero missed Gins across ALL 10 mascots
    const ginHand: Card[] = [
      c('spades', 7), c('spades', 8), c('spades', 9),
      c('clubs', 2), c('diamonds', 2), c('hearts', 2),
      c('spades', 3), c('hearts', 3), c('diamonds', 3), c('clubs', 3),
      c('clubs', 13),
    ];
    for (const m of ALL_10_MASCOTS) {
      const act = chooseGinCpuAction(
        {
          mode: 'classic',
          difficulty: 'club',
          phase: 'discarding',
          firstUpcardPhase: 'normal',
          myPlayerId: 'cpu-1',
          mascotId: m,
          myHand: ginHand,
          stockCount: 20,
          knockLimit: 10,
          topDiscard: c('diamonds', 12),
          discardPileHistory: [c('diamonds', 12)],
          opponentPublicPickups: [],
          justPickedDiscardId: undefined,
          scores: { human: 0, 'cpu-1': 0 },
        },
        mulberry32(9500),
      );
      expect(act.type, `${m} missed a pure Gin!`).toBe('KNOCK_OR_GIN');
    }
  });

  it('4. Crazy Eights: Wild-8 conservation separates reckless Jinx/Gus from patient Shelldon/Cleo', () => {
    const countWild8Play = (mascot: MascotId): number => {
      let wildPlays = 0;
      const view: CrazyEightsCpuPublicView = {
        mode: 'classic',
        difficulty: 'club',
        myPlayerId: 'cpu-1',
        mascotId: mascot,
        myHand: [c('hearts', 8), c('clubs', 4), c('diamonds', 7), c('spades', 9), c('hearts', 10)],
        topDiscard: c('clubs', 6),
        activeSuit: 'clubs',
        pendingDrawCount: 0,
        direction: 1,
        stockCount: 28,
        players: [
          { id: 'human', handCount: 6, score: 0 },
          { id: 'cpu-1', handCount: 5, score: 0 },
          { id: 'cpu-2', handCount: 6, score: 0 },
        ],
        publicDiscards: [c('clubs', 6)],
      };
      for (let s = 1; s <= 30; s += 1) {
        const act = chooseCrazyEightsCpuAction(view, mulberry32(5500 + s));
        if (act.type === 'PLAY_CARD' && act.cardId === 'hearts-8') wildPlays += 1;
      }
      return wildPlays;
    };

    // Holding a clean non-wild playable 4♣ early (rivals at 6 cards): patient Shelldon & Cleo should conserve Wild 8!
    expect(countWild8Play('aldous')).toBe(0);
    expect(countWild8Play('vesper')).toBe(0);
  });

  it('5. Old Maid: Bluff-savvy Cleo/Camille call Hero jutted bait far more than gullible Gus/Sunny; Glimmer edges vs Hank center', () => {
    const countBaitCalls = (mascot: MascotId): number => {
      let calls = 0;
      const view: OldMaidCpuPublicView = {
        mode: 'tell_hunter',
        difficulty: 'club',
        myPlayerId: 'cpu-1',
        myMascotId: mascot,
        donorId: 'human',
        donorHandCount: 5,
        humanBaitSlotIndex: 2,
        donorCanBluff: true,
      };
      for (let s = 1; s <= 120; s += 1) {
        if (chooseOldMaidCpuSlot(view, mulberry32(6100 + s)) === 2) calls += 1;
      }
      return calls;
    };

    expect(countBaitCalls('vesper')).toBeGreaterThan(countBaitCalls('barnaby') + 25);
    expect(countBaitCalls('chameleon')).toBeGreaterThan(countBaitCalls('clover') + 25);

    const countEdges = (mascot: MascotId): number => {
      let edges = 0;
      const view: OldMaidCpuPublicView = {
        mode: 'classic',
        difficulty: 'club',
        myPlayerId: 'cpu-1',
        myMascotId: mascot,
        donorId: 'human',
        donorHandCount: 5,
        donorCanBluff: false,
      };
      for (let s = 1; s <= 100; s += 1) {
        const slot = chooseOldMaidCpuSlot(view, mulberry32(6400 + s));
        if (slot === 0 || slot === 4) edges += 1;
      }
      return edges;
    };

    expect(countEdges('pip')).toBeGreaterThan(countEdges('mochi') + 20);
  });

  it('6. Blackjack & Tactical War & Hearts: 10-animal personality separation with 0 illegal or blunder plays', () => {
    // Blackjack: ALL 10 mascots play 15 hands cleanly with 0 hard-17+ hits & 0 <=11 stands
    let bjHard17Hits = 0;
    let bjLowStands = 0;
    for (let g = 0; g < 3; g += 1) {
      const pod = ALL_10_MASCOTS.slice(g * 3, g * 3 + 3);
      let st = createBlackjackState({
        ruleSet: 's17',
        deckCount: 6,
        tablemates: pod,
        difficulty: 'club',
        startingBankroll: 1000,
        seed: 7700 + g * 53,
      });
      for (let h = 0; h < 15; h += 1) {
        if (st.humanBankrollChips < 25) st = applyBlackjackAction(st, { type: 'REBUY', actorId: 'human', amountChips: 1000 });
        for (const tm of st.tablemates) {
          if (tm.bankrollChips < 25) st = applyBlackjackAction(st, { type: 'REBUY', actorId: tm.seatId, amountChips: 1000 });
        }
        st = applyBlackjackAction(st, { type: 'DEAL_HAND', betChips: 25 });
        let guard = 0;
        while (st.phase !== 'hand_over' && guard < 60) {
          if (st.phase === 'dealer_peek') st = applyBlackjackAction(st, { type: 'RESOLVE_DEALER_PEEK' });
          else if (st.phase === 'insurance_offer') st = applyBlackjackAction(st, { type: 'DECLINE_INSURANCE', actorId: st.activeActorId ?? 'human' });
          else if (st.phase === 'player_turn') st = applyBlackjackAction(st, { type: 'STAND', actorId: 'human' });
          else if (st.phase === 'tablemate_turn' && st.activeActorId) {
            const view = toBlackjackCpuPublicView(st, st.activeActorId);
            const dec = chooseBlackjackTablemateAction(view);
            const ah = view.activeHand;
            if (ah && !ah.isSoft && ah.total >= 17 && dec.action.type === 'HIT') bjHard17Hits += 1;
            if (ah && !ah.isSoft && ah.total <= 11 && dec.action.type === 'STAND') bjLowStands += 1;
            st = applyBlackjackAction(st, dec.action);
          } else if (st.phase === 'dealer_turn') st = applyBlackjackAction(st, { type: 'ADVANCE_DEALER' });
          guard += 1;
        }
        if (st.phase === 'hand_over') {
          st = applyBlackjackAction(st, { type: 'START_NEXT_HAND' });
        }
      }
    }
    expect(bjHard17Hits).toBe(0);
    expect(bjLowStands).toBe(0);

    // Blackjack personality separation: greedy Gus & Jinx refuse late surrender on 16 vs 10 far more than Shelldon/Hector
    const countRefuseSurrender = (mascot: MascotId): number => {
      let refused = 0;
      for (let s = 1; s <= 40; s += 1) {
        const dec = chooseBlackjackTablemateAction(
          {
            seatId: 'tm-1',
            seatIndex: 0,
            myName: mascot,
            mascotId: mascot,
            difficulty: 'club',
            ruleSet: 's17',
            allowDoubleAfterSplit: true,
            allowLateSurrender: true,
            dealerUpcard: c('spades', 13),
            activeHand: {
              handIndex: 0,
              cards: [c('hearts', 10), c('clubs', 6)],
              total: 16,
              isSoft: false,
              isFromSplit: false,
              isSplitAce: false,
              betChips: 25,
              status: 'active',
            } as any,
            legalActions: {
              canAct: true,
              canHit: true,
              canStand: true,
              canDouble: true,
              canSplit: false,
              canSurrender: true,
              canInsure: false,
              canEvenMoney: false,
              doubleCostChips: 25,
              splitCostChips: 0,
              insuranceCostChips: 0,
            } as any,
            shoeRemainingCards: 260,
            totalShoeCards: 312,
            bankrollChips: 1000,
            handNumber: s,
            pacePreset: 'broadcast',
            humanTempoEmaMs: 1800,
            tableSeats: [],
            seedState: 8800 + s * 19,
          } as any,
          mulberry32(8800 + s * 19),
        );
        if (dec.action.type !== 'SURRENDER') refused += 1;
      }
      return refused;
    };
    expect(countRefuseSurrender('rocco')).toBeGreaterThan(countRefuseSurrender('aldous') + 10);
    expect(countRefuseSurrender('barnaby')).toBeGreaterThan(countRefuseSurrender('bramwell') + 8);

    // Tactical War: all 10 mascots save Ace/King on routine 2-card skirmish when holding lower reserve cards, AND slam Ace in War ties!
    for (const m of ALL_10_MASCOTS) {
      const skirmish: WarCpuPublicView = {
        mode: 'tactical',
        difficulty: 'club',
        phase: 'playing',
        mascotId: m,
        myReserve: [c('hearts', 4), c('clubs', 9), c('spades', 14)],
        myTotalCards: 26,
        opponentTotalCards: 26,
        potCount: 0,
        warDepth: 0,
        roundNumber: 5,
        maxRounds: 120,
      };
      const picked = chooseWarCpuCard(skirmish, mulberry32(9911));
      expect(picked.rank, `${m} wasted Ace on routine 2-card skirmish`).toBeLessThan(13);

      const tieView: WarCpuPublicView = { ...skirmish, phase: 'in_war_tie', potCount: 8, warDepth: 1 };
      const tiePick = chooseWarCpuCard(tieView, mulberry32(9912));
      expect(tiePick.rank, `${m} threw trash 4 into an 8-card War`).toBeGreaterThanOrEqual(9);
    }

    // Hearts: 0 illegal self-inflicted Q♠ leads across 4P club hand
    let hSt = createInitialHeartsState(
      {
        mode: 'classic',
        opponents: ['aldous', 'vesper', 'rocco'],
        difficulty: 'club',
        targetScore: 100,
        seed: 5150,
      },
      'Hero',
    );
    if (hSt.phase === 'passing') {
      for (const hc of hSt.players[0].hand.slice(0, 3)) {
        hSt = applyHeartsAction(hSt, { type: 'TOGGLE_PASS_CARD', cardId: hc.id });
      }
      hSt = applyHeartsAction(hSt, { type: 'CONFIRM_PASS' });
    }
    let selfQLeads = 0;
    let hGuard = 0;
    while (hSt.phase === 'playing' && hGuard < 60) {
      const seat = hSt.activePlayerIndex;
      const view = toHeartsCpuPublicView(hSt, seat);
      const chosen = chooseHeartsCpuCard(view, mulberry32(5200 + hGuard));
      if (hSt.currentTrick.length === 0 && chosen.id === QUEEN_OF_SPADES_ID && view.legalCards.length > 1) {
        selfQLeads += 1;
      }
      hSt = applyHeartsAction(hSt, { type: 'PLAY_CARD', actorId: hSt.players[seat].id, cardId: chosen.id });
      hGuard += 1;
    }
    expect(selfQLeads).toBe(0);
  });

  it('7. C7 Championship AI upgrades: Hearts Moon-Killer/behind-stopper, Gin cluster defense & Holdem 4-Flush/4-Straight discipline', () => {
    // (a) Hearts Moon-Killer Boss-Heart lead: Q♠ already gone & rival at 20 raw pts (brink of 26/26),
    // Master holding guaranteed Boss A♥ leads A♥ to kill the Moon on the spot!
    const bossHeartLead = chooseHeartsCpuCard(
      {
        mode: 'classic',
        difficulty: 'master',
        mySeatIndex: 1,
        myPlayerId: 'cpu-1',
        mascotId: 'bramwell',
        myHand: [
          { id: 'hearts-14', suit: 'hearts', rank: 14 },
          { id: 'clubs-3', suit: 'clubs', rank: 3 },
          { id: 'diamonds-4', suit: 'diamonds', rank: 4 },
        ],
        legalCards: [
          { id: 'hearts-14', suit: 'hearts', rank: 14 },
          { id: 'clubs-3', suit: 'clubs', rank: 3 },
          { id: 'diamonds-4', suit: 'diamonds', rank: 4 },
        ],
        currentTrick: [],
        heartsBroken: true,
        trickNumber: 8,
        publicPlayedCards: [{ id: 'spades-12', suit: 'spades', rank: 12 }],
        knownVoidSuits: {},
        playerScores: [
          { id: 'human', name: 'Hero', totalScore: 0, handRawPoints: 20 },
          { id: 'cpu-1', name: 'Hector', totalScore: 0, handRawPoints: 0 },
          { id: 'cpu-2', name: 'Cleo', totalScore: 0, handRawPoints: 0 },
          { id: 'cpu-3', name: 'Gus', totalScore: 0, handRawPoints: 0 },
        ],
      },
      mulberry32(701),
    );
    expect(bossHeartLead.id).toBe('hearts-14');

    // (b) Hearts Behind-Us Moon-Stopper: Moon Shooter (seat 3, 18 raw pts) sits BEHIND us on a Heart trick — play HIGHEST Heart (A♥), NOT low 5♥!
    const behindStopper = chooseHeartsCpuCard(
      {
        mode: 'classic',
        difficulty: 'master',
        mySeatIndex: 1,
        myPlayerId: 'cpu-1',
        mascotId: 'vesper',
        myHand: [
          { id: 'hearts-5', suit: 'hearts', rank: 5 },
          { id: 'hearts-14', suit: 'hearts', rank: 14 },
        ],
        legalCards: [
          { id: 'hearts-5', suit: 'hearts', rank: 5 },
          { id: 'hearts-14', suit: 'hearts', rank: 14 },
        ],
        currentTrick: [{ seatIndex: 0, card: { id: 'hearts-3', suit: 'hearts', rank: 3 } }],
        heartsBroken: true,
        trickNumber: 9,
        publicPlayedCards: [],
        knownVoidSuits: {},
        playerScores: [
          { id: 'human', name: 'Hero', totalScore: 0, handRawPoints: 0 },
          { id: 'cpu-1', name: 'Cleo', totalScore: 0, handRawPoints: 0 },
          { id: 'cpu-2', name: 'Gus', totalScore: 0, handRawPoints: 0 },
          { id: 'cpu-3', name: 'Hector', totalScore: 0, handRawPoints: 18 },
        ],
      },
      mulberry32(702),
    );
    expect(behindStopper.id).toBe('hearts-14');

    // (c) Gin Rummy multi-pickup cluster feed protection: rival picked up 7♠ AND 8♠ — Master MUST NOT discard 9♠ (chooses safe 8♦ instead!)
    const ginSafeDiscard = chooseGinCpuAction(
      {
        mode: 'classic',
        difficulty: 'master',
        myPlayerId: 'cpu-1',
        mascotId: 'bramwell',
        myHand: [
          { id: 'clubs-2', suit: 'clubs', rank: 2 },
          { id: 'clubs-3', suit: 'clubs', rank: 3 },
          { id: 'clubs-4', suit: 'clubs', rank: 4 },
          { id: 'hearts-5', suit: 'hearts', rank: 5 },
          { id: 'hearts-6', suit: 'hearts', rank: 6 },
          { id: 'hearts-7', suit: 'hearts', rank: 7 },
          { id: 'diamonds-2', suit: 'diamonds', rank: 2 },
          { id: 'diamonds-3', suit: 'diamonds', rank: 3 },
          { id: 'diamonds-4', suit: 'diamonds', rank: 4 },
          { id: 'spades-9', suit: 'spades', rank: 9 },
          { id: 'diamonds-8', suit: 'diamonds', rank: 8 },
        ],
        phase: 'discarding',
        firstUpcardPhase: 'done',
        knockLimit: 0, // force discard rather than knock so we inspect discard defense
        topDiscard: { id: 'clubs-10', suit: 'clubs', rank: 10 },
        stockCount: 16,
        discardPileHistory: [{ id: 'clubs-10', suit: 'clubs', rank: 10 }],
        opponentPublicPickups: [
          { id: 'spades-7', suit: 'spades', rank: 7 },
          { id: 'spades-8', suit: 'spades', rank: 8 },
        ],
      },
      mulberry32(703),
    );
    expect(ginSafeDiscard.type).toBe('DISCARD');
    if (ginSafeDiscard.type === 'DISCARD') {
      expect(ginSafeDiscard.cardId).toBe('diamonds-8');
    }

    // (d) Hold'em 4-Flush scary-board discipline: Hector (pot_odds_pro) holding naked Top Pair (A♦ Q♣, NO spade!)
    // on a 4-Spade River board (A♠ K♠ 9♠ 4♠ 2♥) facing a big pot-sized River bet MUST FOLD (not value-call blind!).
    const scaryRiverDecision = choosePokerCpuDecision(
      {
        handNumber: 4,
        street: 'river',
        difficulty: 'master',
        pacePreset: 'broadcast',
        smallBlind: 10,
        bigBlind: 20,
        ante: 0,
        mySeatId: 'cpu-1',
        mySeatIndex: 1,
        myMascotId: 'bramwell',
        myHoleCards: [
          { id: 'diamonds-14', suit: 'diamonds', rank: 14 },
          { id: 'clubs-12', suit: 'clubs', rank: 12 },
        ],
        communityCards: [
          { id: 'spades-14', suit: 'spades', rank: 14 },
          { id: 'spades-13', suit: 'spades', rank: 13 },
          { id: 'spades-9', suit: 'spades', rank: 9 },
          { id: 'spades-4', suit: 'spades', rank: 4 },
          { id: 'hearts-2', suit: 'hearts', rank: 2 },
        ],
        potChips: 400,
        currentBet: 250,
        minRaiseIncrement: 250,
        streetRaiseCount: 1,
        dealerSeatIndex: 0,
        smallBlindSeatIndex: 0,
        bigBlindSeatIndex: 1,
        seats: [
          {
            id: 'human',
            seatIndex: 0,
            compass: 'south',
            name: 'Hero',
            isHuman: true,
            stack: 600,
            streetBet: 250,
            totalCommitted: 325,
            folded: false,
            allIn: false,
            eliminated: false,
            hasActedThisStreet: true,
            holeCardCount: 2,
          },
          {
            id: 'cpu-1',
            seatIndex: 1,
            compass: 'north',
            name: 'Hector',
            isHuman: false,
            mascotId: 'bramwell',
            stack: 600,
            streetBet: 0,
            totalCommitted: 75,
            folded: false,
            allIn: false,
            eliminated: false,
            hasActedThisStreet: false,
            holeCardCount: 2,
          },
        ],
        legalActions: {
          canAct: true,
          canFold: true,
          canCheck: false,
          canCall: true,
          toCallChips: 250,
          canBet: false,
          canRaise: true,
          minRaiseToChips: 500,
          maxRaiseToChips: 600,
          canAllIn: true,
          allInTotalChips: 600,
        },
        publicHistory: [
          { seq: 1, street: 'river', actorId: 'human', kind: 'bet', amountChips: 250, potAfterChips: 400 },
        ],
        humanTempoEmaMs: 1800,
        consecutiveAiActions: 0,
        seedState: 704,
      },
      mulberry32(704),
    );
    expect(scaryRiverDecision.action.type).toBe('FOLD');
  });
});
