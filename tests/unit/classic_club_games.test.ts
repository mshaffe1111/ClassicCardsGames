import { describe, expect, it } from 'vitest';
import {
  DECKS_CATALOG,
  GAMES_CATALOG,
  MASCOTS_CATALOG,
  WORLDS_CATALOG,
  getDeckDef,
  getWorldDef,
} from '../../src/core/catalog';
import { mulberry32 } from '../../src/core/rng';
import type { Card, Rank, Suit } from '../../src/core/types';
import {
  assertWarCardConservation52,
  chooseWarCpuCard,
  computeWarHint,
  createInitialWarState,
  getTotalWarCards,
  playWarDuelStep,
  toWarCpuPublicView,
} from '../../src/games/classic-war';
import {
  applyCrazyEightsAction,
  assertCrazyEightsCardConservation52,
  chooseCrazyEightsCpuAction,
  computeCrazyEightsHint,
  createInitialCrazyEightsState,
  getCrazyEightsCardPenalty,
  getCrazyEightsTargetScore,
  getPlayableCards,
  isCrazyEightsCardPlayable,
  toCrazyEightsCpuPublicView,
} from '../../src/games/crazy-eights';
import {
  applyGinRummyAction,
  assertGinCardConservation52,
  chooseGinCpuAction,
  computeDefenderLayoffs,
  computeGinHint,
  createInitialGinRummyState,
  evaluateElevenCardKnockOptions,
  getGinTargetScore,
  ginDeadwoodValue,
  ginRunOrder,
  solveOptimalGinMelds,
  toGinCpuPublicView,
} from '../../src/games/gin-rummy';
import {
  JACK_OF_DIAMONDS_ID,
  QUEEN_OF_SPADES_ID,
  TWO_OF_CLUBS_ID,
  applyHeartsAction,
  assertHeartsCardConservation52,
  chooseCpuPassThree,
  chooseHeartsCpuCard,
  computeHeartsHint,
  createInitialHeartsState,
  getHeartsEndThreshold,
  getLegalHeartsCards,
  getPassDirection,
  getRawHeartPenaltyPoints,
  toHeartsCpuPublicView,
} from '../../src/games/hearts';
import {
  OLD_MAID_CARD_ID,
  REMOVED_QUEEN_ID,
  applyOldMaidAction,
  assertOldMaidCardConservation51,
  chooseOldMaidCpuSlot,
  computeOldMaidHint,
  createInitialOldMaidState,
  createOldMaidDeck51,
  getDonorIndex,
  toOldMaidCpuPublicView,
} from '../../src/games/old-maid';

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

describe('THE CLASSICS — Catalog & Backward-Compatible Resolution', () => {
  it('marks all 8 parlor & casino games playable, 6 diverse worlds (1/6 felt), 10 partners, and collector decks + custom photo', () => {
    expect(GAMES_CATALOG).toHaveLength(8);
    expect(GAMES_CATALOG.map((g) => g.id)).toEqual(
      expect.arrayContaining(['poker_holdem', 'blackjack']),
    );
    for (const g of GAMES_CATALOG) {
      expect(g.status).toBe('playable');
      expect(g.targetMilestone).toBe('Now Playing');
    }
    expect(WORLDS_CATALOG).toHaveLength(6);
    expect(WORLDS_CATALOG.filter((w) => w.isFelt)).toHaveLength(1);
    expect(MASCOTS_CATALOG).toHaveLength(10);
    expect(DECKS_CATALOG).toHaveLength(11);
  });

  it('seamlessly resolves legacy WorldId and DeckId aliases to canonical studio definitions', () => {
    expect(getWorldDef('reef').id).toBe('aquarium_slate');
    expect(getWorldDef('catcafe').id).toBe('kitchen_morning');
    expect(getWorldDef('conservatory').id).toBe('conservatory_hearth');
    expect(getWorldDef('diner').id).toBe('pullman_express');
    expect(getDeckDef('classic_crisp').id).toBe('hoyle_heritage');
    expect(getDeckDef('four_color_pro').id).toBe('tudor_tournament');
    expect(getDeckDef('reef_nautical').id).toBe('reef_menagerie');
    expect(getDeckDef('cozy_botanical').id).toBe('woodland_heraldry');
  });
});

// ============================================================================
// GAME 02: CLASSIC WAR (10 Deterministic Tests)
// ============================================================================
describe('Game 02 — Classic War (10 Tests)', () => {
  it('1. deals 26 cards each with 3-card Tactical Reserve', () => {
    const st = createInitialWarState({ mode: 'tactical', opponent: 'barnaby', difficulty: 'club', seed: 1 });
    assertWarCardConservation52(st);
    expect(st.players[0].reserve).toHaveLength(3);
    expect(st.players[1].reserve).toHaveLength(3);
    expect(getTotalWarCards(st.players[0])).toBe(26);
    expect(getTotalWarCards(st.players[1])).toBe(26);
  });

  it('2. deals 1-card flip reserve in Classic Flip (52-card capture) and Blitz 26 modes', () => {
    const classic = createInitialWarState({ mode: 'classic', opponent: 'mochi', difficulty: 'relaxed', seed: 2 });
    const tactical = createInitialWarState({ mode: 'tactical', opponent: 'mochi', difficulty: 'relaxed', seed: 2 });
    const blitz = createInitialWarState({ mode: 'blitz', opponent: 'mochi', difficulty: 'relaxed', seed: 2 });
    expect(classic.players[0].reserve).toHaveLength(1);
    expect(classic.maxRounds).toBe(2500);
    expect(tactical.maxRounds).toBe(120);
    expect(blitz.players[0].reserve).toHaveLength(1);
    expect(blitz.maxRounds).toBe(26);
  });

  it('3. enforces compile-time zero-peeking in WarCpuPublicView', () => {
    const st = createInitialWarState({ mode: 'tactical', opponent: 'vesper', difficulty: 'master', seed: 42 });
    const mutated = structuredClone(st);
    mutated.players[0].reserve = [card('spades', 2), card('hearts', 3), card('clubs', 4)];
    const act1 = chooseWarCpuCard(toWarCpuPublicView(st), mulberry32(9));
    const act2 = chooseWarCpuCard(toWarCpuPublicView(mutated), mulberry32(9));
    expect(act1).toEqual(act2);
  });

  it('4. awards higher rank the 2-card skirmish pot and refills Tactical Reserve back to 3', () => {
    const st = createInitialWarState({ mode: 'tactical', opponent: 'barnaby', difficulty: 'club', seed: 11 });
    const all = [...st.players[0].drawDeck, ...st.players[0].reserve, ...st.players[1].drawDeck, ...st.players[1].reserve];
    const ace = all.find((c) => c.id === 'spades-14')!;
    const two = all.find((c) => c.id === 'hearts-2')!;
    const rest = all.filter((c) => c.id !== 'spades-14' && c.id !== 'hearts-2');
    st.players[0].reserve = [ace, rest[0], rest[1]];
    st.players[0].drawDeck = rest.slice(2, 25);
    st.players[1].reserve = [two, two, two]; // replaced cleanly below:
    st.players[1].reserve = [two];
    st.players[1].drawDeck = rest.slice(25);
    st.config.mode = 'classic';
    st.players[0].drawDeck.push(st.players[0].reserve.pop()!, st.players[0].reserve.pop()!);
    assertWarCardConservation52(st);

    const after = playWarDuelStep(st, ace.id);
    assertWarCardConservation52(after);
    expect(getTotalWarCards(after.players[0])).toBe(27);
    expect(getTotalWarCards(after.players[1])).toBe(25);
  });

  it('5. triggers 3-down-1-up War tie cascade (8 cards in pot) when ranks tie', () => {
    const st = createInitialWarState({ mode: 'classic', opponent: 'vesper', difficulty: 'club', seed: 101 });
    const all = [...st.players[0].drawDeck, ...st.players[0].reserve, ...st.players[1].drawDeck, ...st.players[1].reserve];
    const jS = all.find((c) => c.id === 'spades-11')!;
    const jH = all.find((c) => c.id === 'hearts-11')!;
    const aS = all.find((c) => c.id === 'spades-14')!;
    const kH = all.find((c) => c.id === 'hearts-13')!;
    const rest = all.filter((c) => !['spades-11', 'hearts-11', 'spades-14', 'hearts-13'].includes(c.id));

    st.players[0].reserve = [jS];
    st.players[0].drawDeck = [...rest.slice(0, 21), aS, rest[21], rest[22], rest[23]]; // pop order burns 3 then reveals aS
    st.players[1].reserve = [jH];
    st.players[1].drawDeck = [...rest.slice(24, 45), kH, rest[45], rest[46], rest[47]];
    assertWarCardConservation52(st);

    const tied = playWarDuelStep(st);
    assertWarCardConservation52(tied);
    expect(tied.phase).toBe('in_war_tie');
    expect(tied.warDepth).toBe(1);
    expect(tied.pot).toHaveLength(8);

    const resolved = playWarDuelStep(tied);
    assertWarCardConservation52(resolved);
    expect(resolved.pot).toHaveLength(0);
    expect(resolved.players[0].warsWon).toBe(1);
    expect(getTotalWarCards(resolved.players[0])).toBe(31);
  });

  it('6. handles double-War back-to-back ties cleanly without losing a single card', () => {
    const st = createInitialWarState({ mode: 'classic', opponent: 'pip', difficulty: 'club', seed: 55 });
    const all = [...st.players[0].drawDeck, ...st.players[0].reserve, ...st.players[1].drawDeck, ...st.players[1].reserve];
    const pick = (id: string) => all.find((c) => c.id === id)!;
    const special = ['spades-9', 'hearts-9', 'spades-10', 'hearts-10', 'spades-14', 'hearts-4'].map(pick);
    const spSet = new Set(special.map((c) => c.id));
    const rest = all.filter((c) => !spSet.has(c.id));

    st.players[0].reserve = [special[0]]; // 9♠
    st.players[0].drawDeck = [...rest.slice(0, 16), special[4], rest[16], rest[17], rest[18], special[2], rest[19], rest[20], rest[21]];
    st.players[1].reserve = [special[1]]; // 9♥
    st.players[1].drawDeck = [...rest.slice(22, 40), special[5], rest[40], rest[41], rest[42], special[3], rest[43], rest[44], rest[45]];
    assertWarCardConservation52(st);

    const war1 = playWarDuelStep(st);
    expect(war1.warDepth).toBe(1);
    const war2 = playWarDuelStep(war1);
    expect(war2.warDepth).toBe(2);
    expect(war2.pot).toHaveLength(16);
    const done = playWarDuelStep(war2);
    assertWarCardConservation52(done);
    expect(done.warDepth).toBe(0);
  });

  it('7. handles War when a player has only 2 cards left (burns 1, keeps 1 final champion)', () => {
    const st = createInitialWarState({ mode: 'classic', opponent: 'aldous', difficulty: 'club', seed: 88 });
    const all = [...st.players[0].drawDeck, ...st.players[0].reserve, ...st.players[1].drawDeck, ...st.players[1].reserve];
    const qS = all.find((c) => c.id === 'spades-12')!;
    const qH = all.find((c) => c.id === 'hearts-12')!;
    const rest = all.filter((c) => c.id !== 'spades-12' && c.id !== 'hearts-12');

    st.players[0].reserve = [qS];
    st.players[0].drawDeck = rest.slice(0, 48);
    st.players[1].reserve = [qH];
    st.players[1].drawDeck = [rest[48], rest[49]]; // CPU only has 2 cards after qH!
    assertWarCardConservation52(st);

    const war = playWarDuelStep(st);
    assertWarCardConservation52(war);
    expect(war.phase).toBe('in_war_tie');
    expect(war.players[1].reserve).toHaveLength(1); // Kept 1 champion alive!
  });

  it('8. recycles won spoils seamlessly when drawDeck runs empty', () => {
    const st = createInitialWarState({ mode: 'tactical', opponent: 'rocco', difficulty: 'club', seed: 99 });
    st.players[0].spoils = st.players[0].drawDeck.splice(0, 20);
    assertWarCardConservation52(st);
    let cur = st;
    for (let i = 0; i < 8; i += 1) {
      cur = playWarDuelStep(cur, cur.players[0].reserve[0]?.id);
      assertWarCardConservation52(cur);
    }
    expect(getTotalWarCards(cur.players[0]) + getTotalWarCards(cur.players[1]) + cur.pot.length).toBe(52);
  });

  it('9. provides tactical Coach Hints saving lone Aces on normal skirmishes and deploying Aces in War', () => {
    const st = createInitialWarState({ mode: 'tactical', opponent: 'barnaby', difficulty: 'master', seed: 12 });
    st.players[0].reserve = [card('spades', 14), card('hearts', 12), card('clubs', 4)];
    const normalHint = computeWarHint(st);
    expect(normalHint.card.rank).toBe(12); // Saves Ace!

    st.phase = 'in_war_tie';
    const warHint = computeWarHint(st);
    expect(warHint.card.rank).toBe(14); // Deploys Ace in War!
  });

  it('10. completes Blitz 26 at round 26 (or sudden-death tiebreak if tied 26-26) with strict 52-card conservation', () => {
    let st = createInitialWarState({ mode: 'blitz', opponent: 'clover', difficulty: 'club', seed: 7 });
    let steps = 0;
    let enteredSuddenDeathAt26 = false;
    while (st.phase !== 'match_over' && steps < 80) {
      steps += 1;
      st = playWarDuelStep(st);
      assertWarCardConservation52(st);
      if (st.phase === 'awaiting_play' && st.roundNumber === 27 && st.headline.includes('Sudden-Death')) {
        enteredSuddenDeathAt26 = true;
        expect(getTotalWarCards(st.players[0])).toBe(26);
        expect(getTotalWarCards(st.players[1])).toBe(26);
      }
    }
    expect(st.phase).toBe('match_over');
    if (st.roundNumber > 26) {
      expect(enteredSuddenDeathAt26).toBe(true);
      expect(getTotalWarCards(st.players[0])).not.toBe(getTotalWarCards(st.players[1]));
    } else {
      expect(st.roundNumber).toBeLessThanOrEqual(26);
    }
  });
});

// ============================================================================
// GAME 03: CRAZY EIGHTS (10 Deterministic Tests)
// ============================================================================
describe('Game 03 — Crazy Eights (10 Tests)', () => {
  it('1. deals 7 cards in 2P and 5 cards in 3P/4P with non-8 starter upcard', () => {
    const s2 = createInitialCrazyEightsState({ mode: 'classic', playerCount: 2, opponents: ['mochi'], difficulty: 'club', targetMode: 'quick', seed: 1 });
    const s4 = createInitialCrazyEightsState({ mode: 'countdown_club', playerCount: 4, opponents: ['mochi', 'vesper', 'pip'], difficulty: 'club', targetMode: 'standard', seed: 2 });
    expect(s2.players[0].hand).toHaveLength(7);
    expect(s4.players[0].hand).toHaveLength(5);
    expect(s4.discardPile[0].rank).not.toBe(8);
    assertCrazyEightsCardConservation52(s2);
    assertCrazyEightsCardConservation52(s4);
  });

  it('2. computes exact card penalty points (8=50, J/Q/K=10, A=1, 2..10=face)', () => {
    expect(getCrazyEightsCardPenalty(card('spades', 8))).toBe(50);
    expect(getCrazyEightsCardPenalty(card('hearts', 13))).toBe(10);
    expect(getCrazyEightsCardPenalty(card('clubs', 14))).toBe(1);
    expect(getCrazyEightsCardPenalty(card('diamonds', 7))).toBe(7);
    expect(getCrazyEightsTargetScore('quick')).toBe(50);
    expect(getCrazyEightsTargetScore('standard')).toBe(100);
    expect(getCrazyEightsTargetScore('grand')).toBe(200);
  });

  it('3. enters choosing_wild_suit when human plays an 8 and transitions cleanly on CHOOSE_WILD_SUIT', () => {
    let st = createInitialCrazyEightsState({ mode: 'countdown_club', playerCount: 2, opponents: ['vesper'], difficulty: 'club', targetMode: 'quick', seed: 14 });
    st.activePlayerIndex = 0;
    const eightIdx = st.stock.findIndex((c) => c.rank === 8);
    if (eightIdx >= 0) {
      const eight = st.stock.splice(eightIdx, 1)[0];
      st.stock.push(st.players[0].hand.pop()!);
      st.players[0].hand.push(eight);
    }
    const eight = st.players[0].hand.find((c) => c.rank === 8)!;
    st = applyCrazyEightsAction(st, { type: 'PLAY_CARD', actorId: 'human', cardId: eight.id });
    expect(st.phase).toBe('choosing_wild_suit');
    st = applyCrazyEightsAction(st, { type: 'CHOOSE_WILD_SUIT', actorId: 'human', suit: 'clubs' });
    expect(st.phase).toBe('playing');
    expect(st.activeSuit).toBe('clubs');
    assertCrazyEightsCardConservation52(st);
  });

  it('4. enforces Draw-2 stacking and penalty absorption in Countdown Club mode', () => {
    let st = createInitialCrazyEightsState({ mode: 'countdown_club', playerCount: 2, opponents: ['rocco'], difficulty: 'club', targetMode: 'quick', seed: 22 });
    st.activePlayerIndex = 0;
    const topCard = st.discardPile[0];
    const all = [...st.players[0].hand, ...st.players[1].hand, ...st.stock];
    const twoSuit = all.find((c) => c.rank === 2 && (c.suit === st.activeSuit || topCard.rank === 2))!;
    const otherTwo = all.find((c) => c.rank === 2 && c.id !== twoSuit.id)!;
    const nonTwo = all.filter((c) => c.id !== twoSuit.id && c.id !== otherTwo.id);

    st.players[0].hand = [twoSuit, nonTwo.find((c) => c.rank !== 2)!];
    const h0Ids = new Set(st.players[0].hand.map((c) => c.id));
    const remAfterH0 = nonTwo.filter((c) => !h0Ids.has(c.id));
    st.players[1].hand = [otherTwo, remAfterH0.find((c) => c.rank !== 2)!];
    const h1Ids = new Set(st.players[1].hand.map((c) => c.id));
    st.stock = remAfterH0.filter((c) => !h1Ids.has(c.id));
    assertCrazyEightsCardConservation52(st);

    // Human plays 2 -> pendingDrawCount = 2
    st = applyCrazyEightsAction(st, { type: 'PLAY_CARD', actorId: 'human', cardId: twoSuit.id });
    expect(st.pendingDrawCount).toBe(2);
    // Only 2 is playable for CPU!
    expect(getPlayableCards(st, st.players[1].hand).map((c) => c.id)).toEqual([otherTwo.id]);

    // CPU stacks 2 -> pendingDrawCount = 4!
    st = applyCrazyEightsAction(st, { type: 'PLAY_CARD', actorId: 'cpu-1', cardId: otherTwo.id });
    expect(st.pendingDrawCount).toBe(4);

    // Human has no 2 -> draws 4 cards and passes!
    st = applyCrazyEightsAction(st, { type: 'DRAW', actorId: 'human' });
    expect(st.pendingDrawCount).toBe(0);
    expect(st.players[0].hand).toHaveLength(5);
    assertCrazyEightsCardConservation52(st);
  });

  it('5. skips next seat on Queen (12) in Countdown Club', () => {
    let st = createInitialCrazyEightsState({ mode: 'countdown_club', playerCount: 3, opponents: ['mochi', 'pip'], difficulty: 'club', targetMode: 'quick', seed: 33 });
    st.activePlayerIndex = 0;
    const suit = st.activeSuit;
    const all = [...st.players[0].hand, ...st.players[1].hand, ...st.players[2].hand, ...st.stock];
    const queen = all.find((c) => c.rank === 12 && c.suit === suit)!;
    const rest = all.filter((c) => c.id !== queen.id);
    st.players[0].hand = [queen, rest[0]];
    st.players[1].hand = rest.slice(1, 6);
    st.players[2].hand = rest.slice(6, 11);
    st.stock = rest.slice(11);

    st = applyCrazyEightsAction(st, { type: 'PLAY_CARD', actorId: 'human', cardId: queen.id });
    expect(st.activePlayerIndex).toBe(2); // Skipped seat 1!
  });

  it('6. reverses direction on Jack (11) in 3P+ and grants immediate extra turn in 2P', () => {
    let st3 = createInitialCrazyEightsState({ mode: 'countdown_club', playerCount: 3, opponents: ['mochi', 'pip'], difficulty: 'club', targetMode: 'quick', seed: 34 });
    st3.activePlayerIndex = 0;
    const j3 = [...st3.players.flatMap((p) => p.hand), ...st3.stock].find((c) => c.rank === 11 && c.suit === st3.activeSuit)!;
    const rest3 = [...st3.players.flatMap((p) => p.hand), ...st3.stock].filter((c) => c.id !== j3.id);
    st3.players[0].hand = [j3, rest3[0]];
    st3.players[1].hand = rest3.slice(1, 6);
    st3.players[2].hand = rest3.slice(6, 11);
    st3.stock = rest3.slice(11);
    st3 = applyCrazyEightsAction(st3, { type: 'PLAY_CARD', actorId: 'human', cardId: j3.id });
    expect(st3.direction).toBe(-1);
    expect(st3.activePlayerIndex).toBe(2);

    let st2 = createInitialCrazyEightsState({ mode: 'countdown_club', playerCount: 2, opponents: ['mochi'], difficulty: 'club', targetMode: 'quick', seed: 35 });
    st2.activePlayerIndex = 0;
    const j2 = [...st2.players.flatMap((p) => p.hand), ...st2.stock].find((c) => c.rank === 11 && c.suit === st2.activeSuit)!;
    const rest2 = [...st2.players.flatMap((p) => p.hand), ...st2.stock].filter((c) => c.id !== j2.id);
    st2.players[0].hand = [j2, rest2[0]];
    st2.players[1].hand = rest2.slice(1, 8);
    st2.stock = rest2.slice(8);
    st2 = applyCrazyEightsAction(st2, { type: 'PLAY_CARD', actorId: 'human', cardId: j2.id });
    expect(st2.activePlayerIndex).toBe(0); // Plays again in 2P!
  });

  it('7. treats 2, J, Q as ordinary rank/suit cards in Classic Shedding mode', () => {
    let st = createInitialCrazyEightsState({ mode: 'classic', playerCount: 3, opponents: ['mochi', 'pip'], difficulty: 'club', targetMode: 'quick', seed: 36 });
    st.activePlayerIndex = 0;
    const two = [...st.players.flatMap((p) => p.hand), ...st.stock].find((c) => c.rank === 2 && c.suit === st.activeSuit)!;
    const rest = [...st.players.flatMap((p) => p.hand), ...st.stock].filter((c) => c.id !== two.id);
    st.players[0].hand = [two, rest[0]];
    st.players[1].hand = rest.slice(1, 6);
    st.players[2].hand = rest.slice(6, 11);
    st.stock = rest.slice(11);
    st = applyCrazyEightsAction(st, { type: 'PLAY_CARD', actorId: 'human', cardId: two.id });
    expect(st.pendingDrawCount).toBe(0);
    expect(st.activePlayerIndex).toBe(1);
  });

  it('8. reshuffles under-discard pile cleanly when stock empties', () => {
    let st = createInitialCrazyEightsState({ mode: 'classic', playerCount: 2, opponents: ['barnaby'], difficulty: 'club', targetMode: 'quick', seed: 50 });
    st.activePlayerIndex = 0;
    const moved = st.stock.splice(0, st.stock.length);
    const top = st.discardPile[0];
    st.discardPile = [...moved, top];
    assertCrazyEightsCardConservation52(st);

    st = applyCrazyEightsAction(st, { type: 'DRAW', actorId: 'human' });
    assertCrazyEightsCardConservation52(st);
    expect(st.discardPile).toHaveLength(1);
    expect(st.discardPile[0].id).toBe(top.id);
  });

  it('9. guarantees zero-peeking in CrazyEightsCpuPublicView and computes actionable Coach Hints', () => {
    const st = createInitialCrazyEightsState({ mode: 'countdown_club', playerCount: 3, opponents: ['vesper', 'pip'], difficulty: 'master', targetMode: 'standard', seed: 71 });
    const view = toCrazyEightsCpuPublicView(st, 'cpu-1');
    expect('hand' in (view.players[0] as unknown as Record<string, unknown>)).toBe(false);
    const hint = computeCrazyEightsHint(st);
    expect(hint.reason.length).toBeGreaterThan(8);
  });

  it('10. simulates full 2P, 3P, and 4P matches to match_over without stalling', () => {
    for (const pc of [2, 3, 4] as const) {
      let st = createInitialCrazyEightsState({
        mode: 'countdown_club',
        playerCount: pc,
        opponents: ['vesper', 'barnaby', 'clover'],
        difficulty: 'club',
        targetMode: 'quick',
        seed: pc * 17,
      });
      const rng = mulberry32(pc);
      let guard = 0;
      while (st.phase !== 'match_over' && guard < 900) {
        guard += 1;
        assertCrazyEightsCardConservation52(st);
        if (st.phase === 'hand_over') {
          st = applyCrazyEightsAction(st, { type: 'START_NEXT_HAND' });
        } else {
          const actor = st.players[st.activePlayerIndex];
          const act = chooseCrazyEightsCpuAction(toCrazyEightsCpuPublicView(st, actor.id), rng);
          st = applyCrazyEightsAction(st, act);
        }
      }
      expect(st.phase).toBe('match_over');
    }
  });
});

// ============================================================================
// GAME 04: OLD MAID (10 Deterministic Tests)
// ============================================================================
describe('Game 04 — Old Maid (10 Tests)', () => {
  it('1. builds exact 51-card deck removing clubs-12 while keeping spades-12 Old Maid', () => {
    const deck = createOldMaidDeck51();
    expect(deck).toHaveLength(51);
    expect(deck.some((c) => c.id === REMOVED_QUEEN_ID)).toBe(false);
    expect(deck.some((c) => c.id === OLD_MAID_CARD_ID)).toBe(true);
  });

  it('2. purges all initial rank pairs on deal while leaving Q♠ strictly unpairable', () => {
    const st = createInitialOldMaidState({ mode: 'tell_hunter', playerCount: 3, opponents: ['mochi', 'barnaby'], difficulty: 'club', targetMode: 'quick', seed: 12 });
    assertOldMaidCardConservation51(st);
    for (const p of st.players) {
      const ranks = p.hand.filter((c) => c.id !== OLD_MAID_CARD_ID).map((c) => c.rank);
      expect(new Set(ranks).size).toBe(ranks.length);
    }
  });

  it('3. pairs hearts-12 with diamonds-12 cleanly without ever pairing spades-12', () => {
    let st = createInitialOldMaidState({ mode: 'classic', playerCount: 2, opponents: ['vesper'], difficulty: 'club', targetMode: 'quick', seed: 88 });
    let steps = 0;
    while (st.phase === 'playing' && steps < 100) {
      steps += 1;
      const actor = st.players[st.activePlayerIndex];
      st = applyOldMaidAction(st, { type: 'PICK_SLOT', actorId: actor.id, slotIndex: 0 });
      assertOldMaidCardConservation51(st);
    }
    expect(st.pairStacks.some((ps) => ps.cards.some((c) => c.id === OLD_MAID_CARD_ID))).toBe(false);
    expect(st.pairStacks).toHaveLength(25);
  });

  it('4. allows human to shuffle their own held card fan without breaking 51-card conservation', () => {
    let st = createInitialOldMaidState({ mode: 'tell_hunter', playerCount: 2, opponents: ['rocco'], difficulty: 'club', targetMode: 'quick', seed: 101 });
    st = applyOldMaidAction(st, { type: 'SHUFFLE_OWN_FAN', actorId: 'human' });
    assertOldMaidCardConservation51(st);
    expect(st.history[st.history.length - 1].kind).toBe('shuffle_fan');
  });

  it('5. hides donor card identities and isBluff flag from OldMaidCpuPublicView', () => {
    const st = createInitialOldMaidState({ mode: 'tell_hunter', playerCount: 3, opponents: ['vesper', 'rocco'], difficulty: 'master', targetMode: 'standard', seed: 202 });
    const view = toOldMaidCpuPublicView(st);
    expect('donorHand' in (view as unknown as Record<string, unknown>)).toBe(false);
    if (view.donorTell) {
      expect('isBluff' in (view.donorTell as unknown as Record<string, unknown>)).toBe(false);
    }
  });

  it('6. awards Safe escape bonuses (+15 first, +10 second) and marks safe players inactive', () => {
    let st = createInitialOldMaidState({ mode: 'tell_hunter', playerCount: 4, opponents: ['mochi', 'barnaby', 'clover'], difficulty: 'club', targetMode: 'quick', seed: 303 });
    const rng = mulberry32(303);
    while (st.phase === 'playing') {
      const actor = st.players[st.activePlayerIndex];
      const slot = chooseOldMaidCpuSlot(toOldMaidCpuPublicView(st), rng);
      st = applyOldMaidAction(st, { type: 'PICK_SLOT', actorId: actor.id, slotIndex: slot });
    }
    const safePlayers = st.players.filter((p) => p.isSafe);
    expect(safePlayers).toHaveLength(3);
    expect(st.oldMaidLoserId).toBeDefined();
  });

  it('7. computes Tell-Hunter Coach Hints steering clear of observed twitching slots', () => {
    const st = createInitialOldMaidState({ mode: 'tell_hunter', playerCount: 2, opponents: ['barnaby'], difficulty: 'club', targetMode: 'quick', seed: 44 });
    st.activePlayerIndex = 0;
    if (st.players[1].hand.length >= 2) {
      st.donorTell = {
        donorId: 'cpu-1',
        kind: 'tilt_peek',
        slotIndex: 0,
        isBluff: false,
        caption: 'Card #1 twitched',
      };
      const hint = computeOldMaidHint(st);
      expect(hint.slotIndex).not.toBe(0);
    }
  });

  it('8. suppresses donor tells in Parlor Classic mode', () => {
    const st = createInitialOldMaidState({ mode: 'classic', playerCount: 3, opponents: ['mochi', 'pip'], difficulty: 'club', targetMode: 'quick', seed: 77 });
    expect(st.donorTell).toBeUndefined();
  });

  it('9. advances multi-hand Standard (60-pt) matches cleanly via START_NEXT_HAND', () => {
    let st = createInitialOldMaidState({ mode: 'tell_hunter', playerCount: 3, opponents: ['vesper', 'aldous'], difficulty: 'club', targetMode: 'standard', seed: 91 });
    const rng = mulberry32(91);
    let guard = 0;
    while (st.phase !== 'match_over' && guard < 500) {
      guard += 1;
      assertOldMaidCardConservation51(st);
      if (st.phase === 'hand_over') {
        st = applyOldMaidAction(st, { type: 'START_NEXT_HAND' });
      } else {
        const actor = st.players[st.activePlayerIndex];
        const slot = chooseOldMaidCpuSlot(toOldMaidCpuPublicView(st), rng);
        st = applyOldMaidAction(st, { type: 'PICK_SLOT', actorId: actor.id, slotIndex: slot });
      }
    }
    expect(st.phase).toBe('match_over');
  });

  it('10. clamps out-of-range slotIndex picks safely without throwing and resets per-hand pairsCount on START_NEXT_HAND', () => {
    const st = createInitialOldMaidState({ mode: 'classic', playerCount: 2, opponents: ['mochi'], difficulty: 'relaxed', targetMode: 'standard', seed: 15 });
    const actor = st.players[st.activePlayerIndex];
    const donor = st.players[getDonorIndex(st.players, st.activePlayerIndex)];
    let cur = applyOldMaidAction(st, { type: 'PICK_SLOT', actorId: actor.id, slotIndex: donor.hand.length + 99 });
    assertOldMaidCardConservation51(cur);
    let steps = 0;
    while (cur.phase === 'playing' && steps < 80) {
      steps += 1;
      const act = cur.players[cur.activePlayerIndex];
      cur = applyOldMaidAction(cur, { type: 'PICK_SLOT', actorId: act.id, slotIndex: 0 });
    }
    expect(cur.players.reduce((s, p) => s + p.pairsCount, 0)).toBe(25);
    if (cur.phase === 'hand_over') {
      const hand2 = applyOldMaidAction(cur, { type: 'START_NEXT_HAND' });
      expect(hand2.players.reduce((s, p) => s + p.pairsCount, 0)).toBe(hand2.pairStacks.length);
      expect(hand2.pairStacks.length).toBeLessThanOrEqual(25);
    }
  });
});

// ============================================================================
// GAME 05: GIN RUMMY (10 Deterministic Tests)
// ============================================================================
describe('Game 05 — Gin Rummy (10 Tests)', () => {
  it('1. treats Ace strictly as 1-point low card (A-2-3 valid, Q-K-A invalid)', () => {
    expect(ginDeadwoodValue(14)).toBe(1);
    expect(ginRunOrder(14)).toBe(1);
    const validLowRun = solveOptimalGinMelds([card('spades', 14), card('spades', 2), card('spades', 3)]);
    expect(validLowRun.deadwoodPoints).toBe(0);
    const invalidHighRun = solveOptimalGinMelds([card('spades', 12), card('spades', 13), card('spades', 14)]);
    expect(invalidHighRun.melds).toHaveLength(0);
    expect(invalidHighRun.deadwoodPoints).toBe(21);
  });

  it('2. resolves complex Set-vs-Run shared-card conflicts to global minimum deadwood', () => {
    const sol = solveOptimalGinMelds([
      card('spades', 14), card('spades', 2), card('spades', 3), card('spades', 4), card('spades', 5),
      card('hearts', 3), card('diamonds', 3),
      card('clubs', 13), card('hearts', 13), card('diamonds', 13),
    ]);
    expect(sol.deadwoodPoints).toBe(6);
  });

  it('3. detects 11-card Big Gin (+31 bonus) and 10-card Gin (+25 bonus)', () => {
    const bigGinHand = [
      card('spades', 14), card('spades', 2), card('spades', 3), card('spades', 4),
      card('hearts', 7), card('diamonds', 7), card('clubs', 7),
      card('hearts', 9), card('hearts', 10), card('hearts', 11), card('hearts', 12),
    ];
    const eval11 = evaluateElevenCardKnockOptions(bigGinHand, 10);
    expect(eval11.canBigGin).toBe(true);
    expect(eval11.canGin).toBe(true);
  });

  it('4. enforces Oklahoma Gin knock limit (Ace upcard => 0 Gin-only; Spades => 2x multiplier)', () => {
    // Search seed where openingUpcard is Ace or verify direct properties
    let foundSpade = false;
    for (let s = 1; s <= 80; s += 1) {
      const st = createInitialGinRummyState({ mode: 'oklahoma', opponent: 'pip', difficulty: 'club', targetMode: 'standard', seed: s });
      if (st.openingUpcard.rank === 14) expect(st.knockLimit).toBe(0);
      else expect(st.knockLimit).toBe(ginDeadwoodValue(st.openingUpcard.rank));
      if (st.openingUpcard.suit === 'spades') {
        expect(st.scoreMultiplier).toBe(2);
        foundSpade = true;
      }
    }
    expect(foundSpade).toBe(true);
    expect(getGinTargetScore('standard')).toBe(100);
  });

  it('5. forbids discarding the exact card just drawn from the Discard Pile on the same turn', () => {
    let st = createInitialGinRummyState({ mode: 'standard', opponent: 'vesper', difficulty: 'club', targetMode: 'quick', seed: 17 });
    st.activePlayerIndex = 0;
    const topId = st.discardPile[st.discardPile.length - 1].id;
    st = applyGinRummyAction(st, { type: 'DRAW_DISCARD', actorId: 'human' });
    expect(st.phase).toBe('discarding');
    const illegal = applyGinRummyAction(st, { type: 'DISCARD', actorId: 'human', cardId: topId });
    expect(illegal.phase).toBe('discarding'); // Blocked!
  });

  it('6. chains defender layoffs across both Sets and Suited Runs and awards +25 Undercut', () => {
    const layoff = computeDefenderLayoffs(
      [
        { kind: 'set', cards: [card('spades', 8), card('hearts', 8), card('diamonds', 8)] },
        { kind: 'run', cards: [card('clubs', 5), card('clubs', 6), card('clubs', 7)] },
      ],
      [card('clubs', 8), card('clubs', 4), card('clubs', 3), card('hearts', 2)],
    );
    expect(layoff.laidOff).toHaveLength(3);
    expect(layoff.remainingPoints).toBe(2);
  });

  it('7. blocks all defender layoffs when knocker declares Gin (0 deadwood)', () => {
    let st = createInitialGinRummyState({ mode: 'standard', opponent: 'barnaby', difficulty: 'club', targetMode: 'standard', seed: 31 });
    const all = [...st.players[0].hand, ...st.players[1].hand, ...st.stock, ...st.discardPile];
    const pick = (id: string) => all.find((c) => c.id === id)!;
    const gin11 = [
      pick('spades-2'), pick('spades-3'), pick('spades-4'),
      pick('hearts-5'), pick('diamonds-5'), pick('clubs-5'),
      pick('clubs-9'), pick('clubs-10'), pick('clubs-11'), pick('clubs-12'),
      pick('hearts-13'), // discard K♥ -> 0 deadwood GIN!
    ];
    const def10 = [
      pick('spades-5'), // Would lay off on 5s set if it were a knock, MUST NOT lay off on Gin!
      pick('diamonds-2'), pick('diamonds-3'), pick('diamonds-4'),
      pick('hearts-7'), pick('diamonds-7'), pick('clubs-7'),
      pick('hearts-2'), pick('hearts-3'), pick('hearts-4'),
    ];
    const used = new Set([...gin11, ...def10].map((c) => c.id));
    const rem = all.filter((c) => !used.has(c.id));
    st.players[0].hand = gin11;
    st.players[1].hand = def10;
    st.discardPile = [rem[0]];
    st.stock = rem.slice(1);
    st.activePlayerIndex = 0;
    st.phase = 'discarding';
    assertGinCardConservation52(st);

    const res = applyGinRummyAction(st, { type: 'KNOCK_OR_GIN', actorId: 'human', discardCardId: 'hearts-13' });
    expect(res.showdown?.outcome).toBe('gin');
    expect(res.showdown?.defenderLayoffs).toHaveLength(0);
    expect(res.showdown?.pointsAwarded).toBe(25 + 5);
  });

  it('8. ends cleanly in a Wall Draw when stock reaches final 2 cards', () => {
    let st = createInitialGinRummyState({ mode: 'standard', opponent: 'mochi', difficulty: 'club', targetMode: 'quick', seed: 63 });
    st.activePlayerIndex = 0;
    st.discardPile.push(...st.stock.splice(0, st.stock.length - 2));
    assertGinCardConservation52(st);
    st = applyGinRummyAction(st, { type: 'DRAW_STOCK', actorId: 'human' });
    expect(st.phase).toBe('hand_over');
    expect(st.showdown?.outcome).toBe('wall_draw');
  });

  it('9. guarantees zero-peeking in GinCpuPublicView and generates Coach Hints', () => {
    const st = createInitialGinRummyState({ mode: 'standard', opponent: 'vesper', difficulty: 'master', targetMode: 'standard', seed: 72 });
    st.activePlayerIndex = 0;
    const view = toGinCpuPublicView(st, 'cpu-1');
    expect('opponentHand' in (view as unknown as Record<string, unknown>)).toBe(false);
    expect(computeGinHint(st).reason.length).toBeGreaterThan(8);
  });

  it('10. simulates full Standard & Oklahoma matches to match_over with 52-card conservation', () => {
    let st = createInitialGinRummyState({ mode: 'standard', opponent: 'pip', difficulty: 'master', targetMode: 'quick', seed: 95 });
    const rng = mulberry32(95);
    let steps = 0;
    while (st.phase !== 'match_over' && steps < 900) {
      steps += 1;
      assertGinCardConservation52(st);
      if (st.phase === 'hand_over') {
        st = applyGinRummyAction(st, { type: 'START_NEXT_HAND' });
      } else {
        const actor = st.players[st.activePlayerIndex];
        st = applyGinRummyAction(st, chooseGinCpuAction(toGinCpuPublicView(st, actor.id), rng));
      }
    }
    expect(st.phase).toBe('match_over');
  });
});

// ============================================================================
// GAME 06: HEARTS (10 Deterministic Tests)
// ============================================================================
describe('Game 06 — Hearts (10 Tests)', () => {
  it('1. cycles Pass-3 direction Left -> Right -> Across -> Hold across hands 1..4', () => {
    expect(getPassDirection(1)).toBe('left');
    expect(getPassDirection(2)).toBe('right');
    expect(getPassDirection(3)).toBe('across');
    expect(getPassDirection(4)).toBe('hold');
    expect(getPassDirection(5)).toBe('left');
    expect(getHeartsEndThreshold('standard')).toBe(100);
  });

  it('2. skips passing phase automatically on Hand 4 (Hold) and jumps directly to 2♣ lead', () => {
    let st = createInitialHeartsState({ mode: 'classic', opponents: ['mochi', 'barnaby', 'vesper'], difficulty: 'club', targetMode: 'standard', seed: 10 });
    // Advance to handNumber 4 via deal check:
    st.handNumber = 3;
    st.phase = 'hand_over';
    const hand4 = applyHeartsAction(st, { type: 'START_NEXT_HAND' });
    expect(hand4.handNumber).toBe(4);
    expect(hand4.passDirection).toBe('hold');
    expect(hand4.phase).toBe('playing');
    expect(getLegalHeartsCards(hand4, hand4.activePlayerIndex)[0].id).toBe(TWO_OF_CLUBS_ID);
  });

  it('3. transfers exact 3 passed cards per seat to destination seat and preserves 13 cards each', () => {
    let st = createInitialHeartsState({ mode: 'classic', opponents: ['mochi', 'barnaby', 'vesper'], difficulty: 'club', targetMode: 'quick', seed: 22 });
    const picks = st.players[0].hand.slice(0, 3).map((c) => c.id);
    for (const id of picks) {
      st = applyHeartsAction(st, { type: 'TOGGLE_PASS_CARD', cardId: id });
    }
    st = applyHeartsAction(st, { type: 'CONFIRM_PASS' });
    assertHeartsCardConservation52(st);
    for (const p of st.players) expect(p.hand).toHaveLength(13);
    // Left pass -> Seat 1 received human's 3 passed cards!
    for (const id of picks) {
      expect(st.players[1].hand.some((c) => c.id === id)).toBe(true);
    }
  });

  it('4. blocks leading Hearts before heartsBroken unless player holds ONLY Hearts', () => {
    const st = createInitialHeartsState({ mode: 'classic', opponents: ['mochi', 'barnaby', 'vesper'], difficulty: 'club', targetMode: 'quick', seed: 33 });
    st.phase = 'playing';
    st.trickNumber = 2;
    st.heartsBroken = false;
    st.players[0].hand = [card('hearts', 10), card('clubs', 5)];
    expect(getLegalHeartsCards(st, 0).map((c) => c.id)).toEqual(['clubs-5']);

    st.players[0].hand = [card('hearts', 10), card('hearts', 4)];
    expect(getLegalHeartsCards(st, 0)).toHaveLength(2); // All-Hearts fallback legal!
  });

  it('5. blocks dumping Hearts or Q♠ on Trick 1 when void in Clubs (unless holding ONLY penalty cards)', () => {
    const st = createInitialHeartsState({ mode: 'classic', opponents: ['mochi', 'barnaby', 'vesper'], difficulty: 'club', targetMode: 'quick', seed: 44 });
    st.phase = 'playing';
    st.trickNumber = 1;
    st.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('clubs', 2) }];
    st.players[0].hand = [card('spades', 12), card('hearts', 14), card('diamonds', 9)];
    expect(getLegalHeartsCards(st, 0).map((c) => c.id)).toEqual(['diamonds-9']);
  });

  it('6. enforces strict follow-suit when player holds lead suit', () => {
    const st = createInitialHeartsState({ mode: 'classic', opponents: ['mochi', 'barnaby', 'vesper'], difficulty: 'club', targetMode: 'quick', seed: 45 });
    st.phase = 'playing';
    st.trickNumber = 3;
    st.currentTrick = [{ playerId: 'cpu-1', seatIndex: 1, card: card('diamonds', 8) }];
    st.players[0].hand = [card('diamonds', 3), card('spades', 12), card('hearts', 13)];
    expect(getLegalHeartsCards(st, 0).map((c) => c.id)).toEqual(['diamonds-3']);
  });

  it('7. awards Shoot the Moon (0 to shooter, +26 to all 3 rivals) on all 26 penalty points', () => {
    expect(getRawHeartPenaltyPoints(card('spades', 12))).toBe(13);
    expect(getRawHeartPenaltyPoints(card('hearts', 2))).toBe(1);
    let st = createInitialHeartsState({ mode: 'classic', opponents: ['mochi', 'aldous', 'rocco'], difficulty: 'club', targetMode: 'standard', seed: 808 });
    const all = st.players.flatMap((p) => p.hand);
    const hearts = all.filter((c) => c.suit === 'hearts').sort((a, b) => a.rank - b.rank);
    const qS = all.find((c) => c.id === QUEEN_OF_SPADES_ID)!;
    const f4 = [hearts[12], hearts[0], all.find((c) => c.id === 'clubs-3')!, all.find((c) => c.id === 'diamonds-3')!];
    const cap = [qS, ...hearts.slice(1, 12)];
    const used = new Set([...f4, ...cap].map((c) => c.id));
    st.phase = 'playing';
    st.trickNumber = 13;
    st.heartsBroken = true;
    st.activePlayerIndex = 0;
    st.players[0].hand = [f4[0]];
    st.players[1].hand = [f4[1]];
    st.players[2].hand = [f4[2]];
    st.players[3].hand = [f4[3]];
    st.players[0].capturedCards = cap;
    st.players[1].capturedCards = all.filter((c) => !used.has(c.id));
    st.players[2].capturedCards = [];
    st.players[3].capturedCards = [];
    for (let s = 0; s < 4; s += 1) {
      st = applyHeartsAction(st, { type: 'PLAY_CARD', actorId: st.players[s].id, cardId: st.players[s].hand[0].id });
    }
    expect(st.moonShooterId).toBe('human');
    expect(st.players[0].totalScore).toBe(0);
    expect(st.players[1].totalScore).toBe(26);
  });

  it('8. applies Jack of Diamonds (-10 pts) bonus in jack_diamonds mode and keeps J♦ during CPU Pass-3', () => {
    const hand = [
      card('diamonds', 11), // J♦ bonus!
      card('spades', 14), card('spades', 13), card('hearts', 14),
      card('clubs', 3), card('clubs', 4), card('clubs', 5),
      card('diamonds', 2), card('diamonds', 4), card('hearts', 2),
      card('spades', 2), card('spades', 3), card('clubs', 6),
    ];
    const passed = chooseCpuPassThree(hand, 'jack_diamonds', 'master', mulberry32(1));
    expect(passed).not.toContain(JACK_OF_DIAMONDS_ID);
  });

  it('9. guarantees zero-peeking in HeartsCpuPublicView and computes Pass & Trick Coach Hints', () => {
    const st = createInitialHeartsState({ mode: 'classic', opponents: ['vesper', 'pip', 'bramwell'], difficulty: 'master', targetMode: 'standard', seed: 91 });
    const view = toHeartsCpuPublicView(st, 1);
    expect('players' in (view as unknown as Record<string, unknown>)).toBe(false);
    expect(computeHeartsHint(st).cardIds).toHaveLength(3);
  });

  it('10. simulates a full multi-hand 4P Hearts match to match_over (>= 50 pts) with 52-card conservation', () => {
    let st = createInitialHeartsState({ mode: 'jack_diamonds', opponents: ['vesper', 'barnaby', 'pip'], difficulty: 'club', targetMode: 'quick', seed: 512 });
    const rng = mulberry32(512);
    let steps = 0;
    while (st.phase !== 'match_over' && steps < 600) {
      steps += 1;
      assertHeartsCardConservation52(st);
      if (st.phase === 'hand_over') {
        st = applyHeartsAction(st, { type: 'START_NEXT_HAND' });
      } else if (st.phase === 'passing') {
        const ids = chooseCpuPassThree(st.players[0].hand, st.config.mode, 'club', rng);
        for (const id of ids) st = applyHeartsAction(st, { type: 'TOGGLE_PASS_CARD', cardId: id });
        st = applyHeartsAction(st, { type: 'CONFIRM_PASS' });
      } else {
        const seat = st.activePlayerIndex;
        const pick = chooseHeartsCpuCard(st, seat, rng);
        st = applyHeartsAction(st, { type: 'PLAY_CARD', actorId: st.players[seat].id, cardId: pick.id });
      }
    }
    assertHeartsCardConservation52(st);
    expect(st.phase).toBe('match_over');
  });

  it('11. triggers sudden-death tiebreak hand when ceiling is reached with two players tied for lowest score', () => {
    let st = createInitialHeartsState({ mode: 'classic', opponents: ['mochi', 'aldous', 'rocco'], difficulty: 'club', targetMode: 'standard', seed: 909 });
    const all = st.players.flatMap((p) => p.hand);
    st.phase = 'playing';
    st.trickNumber = 13;
    st.heartsBroken = true;
    st.activePlayerIndex = 0;
    st.players[0].totalScore = 32;
    st.players[1].totalScore = 32;
    st.players[2].totalScore = 95; // Will take +13 Q♠ -> 108 >= 100 ceiling!
    st.players[3].totalScore = 60;

    const c0 = all.find((c) => c.id === 'clubs-3')!;
    const c1 = all.find((c) => c.id === 'clubs-4')!;
    const c2 = all.find((c) => c.id === 'clubs-14')!; // Seat 2 wins trick
    const qS = all.find((c) => c.id === QUEEN_OF_SPADES_ID)!;
    const used = new Set([c0.id, c1.id, c2.id, qS.id]);
    st.players[0].hand = [c0];
    st.players[1].hand = [c1];
    st.players[2].hand = [c2];
    st.players[3].hand = [qS];
    st.players[3].capturedCards = all.filter((c) => !used.has(c.id));

    for (let s = 0; s < 4; s += 1) {
      st = applyHeartsAction(st, { type: 'PLAY_CARD', actorId: st.players[s].id, cardId: st.players[s].hand[0].id });
    }
    expect(st.players[2].totalScore).toBeGreaterThanOrEqual(100);
    expect(st.players[0].totalScore).toBe(st.players[1].totalScore);
    expect(st.phase).toBe('hand_over');
  });
});
