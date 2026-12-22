// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Card, Rank, Suit } from '../../src/core/types';
import type { ClubTableConfig } from '../../src/games/adapter';
import type { CrazyEightsState } from '../../src/games/crazy-eights';
import type { GinRummyState } from '../../src/games/gin-rummy';
import { MultiGameController } from '../../src/games/MultiGameController';
import { OLD_MAID_CARD_ID, type OldMaidPairStack, type OldMaidState } from '../../src/games/old-maid';
import { CardInstancedPool } from '../../src/scene/cards/CardInstancedPool';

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
    autoPond: false,
    seed: 20261208,
    ...overrides,
  };
}

describe('Gameplay Kinesthetics — Physical Deck Draws, Multi-Beat CPU Pacing, Direct Play & 25-Pair Table Aprons', () => {
  it('1. Go Fish: direct 1-click ask, specific scattered pond-slot picking, 2-beat CPU Go-Fish -> Pond peel, and Trio bouquet flight', () => {
    const gf = new MultiGameController(
      baseConfig({ gameId: 'go_fish', variantId: 'club', autoPond: false, seed: 77 }),
      'You',
    );
    const st = gf.getGoFishAnalyticsPair()!.state;
    st.activePlayerIndex = 0;
    st.phase = 'awaiting_ask';
    st.players[0].hand = [card('spades', 9), card('hearts', 9), card('clubs', 4)];
    st.players[1].hand = [card('diamonds', 11), card('clubs', 12)];
    st.pond = [card('clubs', 2), card('diamonds', 5), card('diamonds', 9), card('hearts', 13)];

    // 1-click tactile ask on clubs-4 immediately asks lone rival without requiring a 2nd tap or bottom button!
    const askMissRes = gf.directPlayOrAskHandCard('clubs-4');
    expect(askMissRes).not.toBeNull();
    expect(gf.getGoFishAnalyticsPair()!.state.phase).toBe('awaiting_pond_tap');

    // Pick specific scattered Pond slot #2 (diamonds-9 -> completes our Trio of 9s!)
    const pondPickRes = gf.handlePondClick(2);
    expect(pondPickRes).not.toBeNull();
    expect(pondPickRes!.flights).toBeDefined();
    // Flight 0 peels diamonds-9 from pondSlot 2 -> human with peekPoise; Flights 1..3 lay the 3 Nines onto tableStack!
    expect(pondPickRes!.flights![0].card.id).toBe('diamonds-9');
    expect(pondPickRes!.flights![0].from).toEqual({ pondSlot: 2 });
    expect(pondPickRes!.flights![0].to).toBe('human');
    expect(pondPickRes!.flights![0].peekPoise).toBe(true);
    const meldFlights = pondPickRes!.flights!.filter(
      (f) => typeof f.to === 'object' && 'tableStackId' in f.to,
    );
    expect(meldFlights).toHaveLength(3);
    expect(meldFlights[0].delayMs).toBeGreaterThanOrEqual(520);

    // Now verify CPU live choreography when CPU asks human & misses (Stage 6 Law 2 human reply + Pond peel):
    // Beat 1 asks human & pauses at awaiting_human_reply; human taps "Go Fish!" -> awaiting_pond_tap; Beat 2 peels from Pond!
    const cpuState = gf.getGoFishAnalyticsPair()!.state;
    cpuState.activePlayerIndex = 1;
    cpuState.phase = 'awaiting_ask';
    cpuState.players[0].hand = [card('clubs', 4)];
    cpuState.players[1].hand = [card('diamonds', 11)]; // CPU must ask for Jacks -> human misses!
    cpuState.pond = [card('spades', 6), card('hearts', 8)];

    const beat1 = gf.stepCpuTurn({ splitLiveBeats: true });
    expect(gf.getGoFishAnalyticsPair()!.state.phase).toBe('awaiting_human_reply');
    expect(beat1.recommendedDwellMs).toBeGreaterThanOrEqual(900);

    const humanReply = gf.handleGoFishHumanReply();
    expect(humanReply).not.toBeNull();
    expect(gf.getGoFishAnalyticsPair()!.state.phase).toBe('awaiting_pond_tap');
    expect(gf.isCpuTurn()).toBe(true);
    expect(gf.getVisualState().statusRibbon?.headline).toContain('Go Fish');

    const beat2 = gf.stepCpuTurn({ splitLiveBeats: true });
    expect(beat2.flights).toBeDefined();
    expect(beat2.flights![0].from).toBe('pond');
    expect(beat2.flights![0].to).toEqual({ rivalId: cpuState.players[1].id });
    expect(beat2.flights![0].faceUp).toBe(false);
  });

  it('2. Deck/Stock/Discard/Duel flights across Crazy Eights, Gin Rummy, Classic War & Old Maid (human + CPU)', () => {
    // --- A. Crazy Eights: human & CPU Stock draws emit staggered flights from pond ---
    const c8 = new MultiGameController(
      baseConfig({ gameId: 'crazy_eights', variantId: 'countdown_club', opponents: ['rocco'], seed: 12 }),
      'You',
    );
    const c8St = (c8 as unknown as { crazyState: CrazyEightsState }).crazyState;
    c8St.phase = 'playing';
    c8St.activePlayerIndex = 0;
    c8St.pendingDrawCount = 2;
    const humanDraw2 = c8.handlePondClick();
    expect(humanDraw2?.flights).toHaveLength(2);
    expect(humanDraw2!.flights![0].from).toBe('pond');
    expect(humanDraw2!.flights![1].delayMs).toBeGreaterThan(0);

    // Force CPU draw from Stock (re-read immutable crazyState after handlePondClick!)
    const c8AfterHuman = (c8 as unknown as { crazyState: CrazyEightsState }).crazyState;
    c8AfterHuman.activePlayerIndex = 1;
    c8AfterHuman.pendingDrawCount = 0;
    c8AfterHuman.activeSuit = 'spades';
    c8AfterHuman.discardPile = [card('spades', 13)];
    c8AfterHuman.players[1].hand = [card('hearts', 4)]; // no spades, no K, no 8 -> must draw!
    const cpuC8Draw = c8.stepCpuTurn({ splitLiveBeats: true });
    expect(cpuC8Draw.flights).toBeDefined();
    expect(cpuC8Draw.flights![0].from).toBe('pond');
    expect(cpuC8Draw.flights![0].to).toEqual({ rivalId: c8AfterHuman.players[1].id });

    // --- B. Gin Rummy: human Stock draw & CPU Draw + Discard both emit flights ---
    const gin = new MultiGameController(
      baseConfig({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['pip'], seed: 29 }),
      'You',
    );
    const ginSt = (gin as unknown as { ginState: GinRummyState }).ginState;
    ginSt.phase = 'drawing';
    ginSt.firstUpcardPhase = undefined;
    ginSt.activePlayerIndex = 0;
    const ginStockDraw = gin.handlePondClick();
    expect(ginStockDraw?.flights).toHaveLength(1);
    expect(ginStockDraw!.flights![0].from).toBe('pond');
    expect(ginStockDraw!.flights![0].to).toBe('human');

    const discardId = gin.getVisualState().humanHand.find((h) => h.isPlayable)!.card.id;
    const ginHumanDiscard = gin.directPlayOrAskHandCard(discardId);
    expect(ginHumanDiscard?.flights?.[0].to).toBe('discard');

    // CPU beat 1 (draw from Stock or Discard) + CPU beat 2 (discard)
    const ginCpuDraw = gin.stepCpuTurn({ splitLiveBeats: true });
    expect(ginCpuDraw.flights).toHaveLength(1);
    expect(['pond', 'discard']).toContain(ginCpuDraw.flights![0].from);
    expect(ginCpuDraw.recommendedDwellMs).toBeGreaterThanOrEqual(850);

    if (gin.isCpuTurn() && !gin.isRoundOrMatchOver()) {
      const ginCpuDiscard = gin.stepCpuTurn({ splitLiveBeats: true });
      expect(ginCpuDiscard.flights).toHaveLength(1);
      expect(ginCpuDiscard.flights![0].to).toBe('discard');
    }

    // --- C. Classic War: BOTH human and CPU cards fly from their respective draw decks! ---
    const war = new MultiGameController(
      baseConfig({ gameId: 'classic_war', variantId: 'blitz', opponents: ['barnaby'], seed: 88 }),
      'You',
    );
    const warDuel = war.handlePondClick();
    expect(warDuel?.flights).toHaveLength(2);
    expect(warDuel!.flights![0].from).toBe('pond');
    expect(warDuel!.flights![1].from).toBe('war_cpu_deck');
    expect(warDuel!.flights![1].delayMs).toBeGreaterThan(0);

    // --- D. Old Maid: plucking a matching rank emits pluck flight + delayed 2-card pair laydown onto tableStack! ---
    const om = new MultiGameController(
      baseConfig({ gameId: 'old_maid', variantId: 'classic', playerCount: 2, opponents: ['vesper'], seed: 33 }),
      'You',
    );
    const omSt = (om as unknown as { oldMaidState: OldMaidState }).oldMaidState;
    omSt.phase = 'playing';
    omSt.activePlayerIndex = 0;
    omSt.players[0].hand = [card('spades', 7), { id: OLD_MAID_CARD_ID, suit: 'spades', rank: 12 }];
    omSt.players[1].hand = [card('hearts', 7), card('clubs', 10)];

    const pluckRes = om.handleRivalBlindSlotClick(omSt.players[1].id, 0);
    expect(pluckRes?.flights).toHaveLength(3); // 1 pluck to human + 2 paired 7s to tableStack!
    expect(pluckRes!.flights![0].to).toBe('human');
    expect(pluckRes!.flights![1].delayMs).toBeGreaterThanOrEqual(520);
    expect(pluckRes!.flights![1].to).toHaveProperty('tableStackId');
  });

  it('3. CardInstancedPool Destination Hold & 25-Pair / 13-Book Capacity across 1280x800, 390x844, and 844x390 (0px clip, 0 face-covering wax seals)', () => {
    const canvasSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation((() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext);

    const scene = new THREE.Scene();
    const pool = new CardInstancedPool(scene, 2);

    // Build a synthetic 25-pair 4-player Old Maid state (10 + 6 + 5 + 4 = 25 pairs = 50 face-up cards on table!)
    const om = new MultiGameController(
      baseConfig({
        gameId: 'old_maid',
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        seed: 505,
      }),
      'You',
    );
    const omSt = (om as unknown as { oldMaidState: OldMaidState }).oldMaidState;
    const suits: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
    const owners = ['human', omSt.players[1].id, omSt.players[2].id, omSt.players[3].id];
    const counts = [10, 6, 5, 4]; // 25 pairs total!
    const all25Pairs: OldMaidPairStack[] = [];
    let rankCursor = 2;
    let pairSeq = 0;
    counts.forEach((cnt, ownerIdx) => {
      for (let k = 0; k < cnt; k += 1) {
        pairSeq += 1;
        const rk = (((rankCursor - 2 + pairSeq) % 13) + 2) as Rank;
        rankCursor += 1;
        const sA = suits[(pairSeq * 2) % 4];
        const sB = suits[(pairSeq * 2 + 1) % 4];
        all25Pairs.push({
          id: `stress-pair-${pairSeq}`,
          ownerId: owners[ownerIdx],
          rank: rk,
          cards: [
            { id: `${sA}-${rk}-p${pairSeq}a`, suit: sA, rank: rk },
            { id: `${sB}-${rk}-p${pairSeq}b`, suit: sB, rank: rk },
          ],
        });
      }
    });
    omSt.pairStacks = all25Pairs;
    omSt.players[0].hand = [card('clubs', 3), { id: OLD_MAID_CARD_ID, suit: 'spades', rank: 12 }];

    const vis25 = om.getVisualState();
    // Zero .slice(-14) truncation in MultiGameController!
    expect(vis25.tableStacks).toHaveLength(25);
    expect(vis25.tableStacks.every((s) => s.sealLabel === undefined)).toBe(true);

    const viewports: Array<[number, number, [number, number, number]]> = [
      [1280, 800, [0, 1.46, 1.25]],
      [390, 844, [0, 1.66, 1.40]],
      [844, 390, [0, 1.46, 1.25]],
    ];

    for (const [vw, vh, camPos] of viewports) {
      const cam = new THREE.PerspectiveCamera(vh > vw ? 48 : vh < 520 ? 41 : 39.5, vw / vh, 0.06, 22);
      cam.position.set(camPos[0], camPos[1], camPos[2]);
      cam.lookAt(0, 0.02, -0.07);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();

      const rect = {
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: vw,
        bottom: vh,
        width: vw,
        height: vh,
        toJSON: () => ({}),
      } as DOMRect;

      pool.setViewportAndFocus(vw, vh, false);
      pool.syncVisualState(vis25, cam);

      // Zero .slice(0, 8) truncation in CardInstancedPool: all 25 pair stacks placed on screen!
      const stackBounds = pool.getTableStackScreenBounds(cam, rect);
      expect(stackBounds, `${vw}x${vh} must render all 25 pairs`).toHaveLength(25);
      for (const sb of stackBounds) {
        expect(sb.minX, `${vw}x${vh} ${sb.stackId} minX`).toBeGreaterThanOrEqual(-2);
        expect(sb.maxX, `${vw}x${vh} ${sb.stackId} maxX`).toBeLessThanOrEqual(vw + 2);
        expect(sb.minY, `${vw}x${vh} ${sb.stackId} minY`).toBeGreaterThanOrEqual(-2);
        expect(sb.maxY, `${vw}x${vh} ${sb.stackId} maxY`).toBeLessThanOrEqual(vh + 2);
      }
    }

    // Verify Destination Hold: while clubs-3 is flying into human hand, handCardMesh holds it back until flight completes!
    const camDesktop = new THREE.PerspectiveCamera(39.5, 1280 / 800, 0.06, 22);
    camDesktop.position.set(0, 1.46, 1.25);
    camDesktop.lookAt(0, 0.02, -0.07);
    camDesktop.updateMatrixWorld(true);
    camDesktop.updateProjectionMatrix();

    pool.setViewportAndFocus(1280, 800, false);
    pool.triggerFlightSpec({
      card: card('clubs', 3),
      faceUp: true,
      startFaceUp: false,
      from: 'pond',
      to: 'human',
      durationMs: 500,
      holdDestinationUntilLand: true,
    });
    pool.syncVisualState(vis25, camDesktop);
    const handBoundsDuringFlight = pool.getHandCardScreenBounds(camDesktop, {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1280,
      bottom: 800,
      width: 1280,
      height: 800,
      toJSON: () => ({}),
    } as DOMRect);
    // Hit/slot bounds still report all 2 target slots while static duplicate mesh is suppressed!
    expect(handBoundsDuringFlight).toHaveLength(2);

    pool.dispose();
    canvasSpy.mockRestore();
  });
});
