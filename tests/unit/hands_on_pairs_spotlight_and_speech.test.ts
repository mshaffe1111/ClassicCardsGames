// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { ClubTableConfig } from '../../src/core/types';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  getManualTableReplies,
  loadSaveState,
  SAVE_STORAGE_KEY,
} from '../../src/storage/saveStore';
import {
  renderParlorTableChrome,
  type ParlorTableChromeCallbacks,
} from '../../src/ui/ParlorTableChrome';

function makeHandsOnConfig(patch: Partial<ClubTableConfig> = {}): ClubTableConfig {
  return {
    gameId: 'old_maid',
    variantId: 'classic',
    playerCount: 3,
    opponents: ['vesper', 'barnaby'],
    difficulty: 'club',
    targetMode: 'standard',
    worldId: 'kitchen_morning',
    deckId: 'hoyle_heritage',
    jumboIndex: false,
    autoPond: false,
    interactiveTableMode: true,
    seed: 42,
    ...patch,
  };
}

const noopCallbacks: ParlorTableChromeCallbacks = {
  onReturnLobby: () => {},
  onOpenFolio: () => {},
  onCycleSort: () => {},
  onTogglePairsPopover: () => {},
  onToggleHintPopover: () => {},
  onUndo: () => {},
  onToggleLogPopover: () => {},
  onClosePopover: () => {},
  onClaimTram: () => {},
  onHandCard: () => {},
  onPond: () => {},
  onPrimaryCoin: () => {},
  onRivalSeat: () => {},
  onRivalBlindSlot: () => {},
  onWildSuit: () => {},
  onCenterCard: () => {},
  onTableStack: () => {},
  onPassEnvelope: () => {},
};

describe('Hands-On Card Gameplay, 4-Layer Pair Visibility & Zero-Occlusion Speech Balloons', () => {
  it('enables manualTableReplies by default on fresh saves AND migrates legacy false saves via handsOnDefaultV2', () => {
    const backing = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return backing.size;
      },
      clear: () => backing.clear(),
      getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
      key: (i: number) => Array.from(backing.keys())[i] ?? null,
      removeItem: (k: string) => {
        backing.delete(k);
      },
      setItem: (k: string, v: string) => {
        backing.set(k, String(v));
      },
    };
    vi.stubGlobal('localStorage', storage);

    storage.removeItem(SAVE_STORAGE_KEY);
    const fresh = loadSaveState();
    expect(getManualTableReplies(fresh)).toBe(true);

    // Simulate an older persisted save from before handsOnDefaultV2 where profile.manualTableReplies defaulted to false
    const legacyRaw = JSON.stringify({
      ...fresh,
      profile: {
        ...fresh.profile,
        manualTableReplies: false,
        handsOnDefaultV2: undefined,
      },
    });
    storage.setItem(SAVE_STORAGE_KEY, legacyRaw);
    const migrated = loadSaveState();
    expect(getManualTableReplies(migrated)).toBe(true);
    expect(migrated.profile.handsOnDefaultV2).toBe(true);
    vi.unstubAllGlobals();
  });

  it('holds Old Maid CPU turns until human manually pairs matching twins, supports twin Pop-&-Clap + Flick pairing, and emits AI pair Spotlight reveals', () => {
    // Seed scan where human holds >= 1 opening pair and CPU would otherwise act first
    let chosenSeed = 42;
    for (let s = 1; s <= 40; s += 1) {
      const probe = new MultiGameController(
        makeHandsOnConfig({ gameId: 'old_maid', seed: s, playerCount: 3 }),
      );
      const vis = probe.getVisualState();
      if ((vis.holdableOldMaidPairCount ?? 0) >= 2) {
        chosenSeed = s;
        break;
      }
    }

    const ctrl = new MultiGameController(
      makeHandsOnConfig({ gameId: 'old_maid', seed: chosenSeed, playerCount: 3 }),
      'You',
    );
    const vis0 = ctrl.getVisualState();
    expect(vis0.holdableOldMaidPairCount).toBeGreaterThanOrEqual(1);
    // CPU must NOT snatch cards out of the human's hand while human still holds unlaid pairs!
    expect(ctrl.isCpuTurn()).toBe(false);

    // Opening deal keeps character faces completely uncovered (per-seat rank chips announce opening pairs instead of a face-covering banner!)
    expect(vis0.activeSpotlightReveal).toBeUndefined();

    // Find a matching twin pair in humanHand (excluding Old Maid Q♠)
    const pairable = vis0.humanHand.filter((h) => h.hasPairMate);
    expect(pairable.length).toBeGreaterThanOrEqual(2);
    const firstTwin = pairable[0];
    const secondTwin = pairable.find(
      (h) => h.card.id !== firstTwin.card.id && h.card.rank === firstTwin.card.rank,
    )!;
    expect(secondTwin).toBeDefined();

    // 2-tap Pop-&-Clap: tap firstTwin then tap secondTwin -> lays that exact pair onto the table!
    const stacksBefore = vis0.tableStacks.length;
    ctrl.handleHandCardClick(firstTwin.card.id);
    const pairRes = ctrl.handleHandCardClick(secondTwin.card.id);
    expect(pairRes).not.toBeNull();
    const visAfterOnePair = ctrl.getVisualState();
    expect(visAfterOnePair.tableStacks.length).toBe(stacksBefore + 1);
    expect(visAfterOnePair.activeSpotlightReveal?.kickerLabel).toContain('PAIR OF');

    // Lay any remaining opening pairs so play proceeds
    if ((visAfterOnePair.holdableOldMaidPairCount ?? 0) > 0) {
      expect(ctrl.handleLayOldMaidPairs()).not.toBeNull();
    }

    // Drive game until an AI opponent makes a pair, verifying AI slot-prowl + AI Spotlight reveal + rank chips!
    let sawAiPairSpotlight = false;
    for (let step = 0; step < 80 && !ctrl.isRoundOrMatchOver(); step += 1) {
      if ((ctrl.getVisualState().holdableOldMaidPairCount ?? 0) > 0) {
        ctrl.handleLayOldMaidPairs();
        continue;
      }
      if (ctrl.isCpuTurn()) {
        const target = ctrl.getOldMaidCpuPreviewTarget();
        if (target) {
          ctrl.setOldMaidProwlSlot(target.donorId, target.chosenSlot);
          const prowledVis = ctrl.getVisualState();
          if (target.donorId === 'human') {
            expect(prowledVis.humanProbedSlot).toBe(target.chosenSlot);
          } else {
            const donorRival = prowledVis.rivals.find((r) => r.playerId === target.donorId);
            expect(donorRival?.prowledBlindSlot).toBe(target.chosenSlot);
          }
        }
        const prevStacks = ctrl.getVisualState().tableStacks.length;
        ctrl.stepCpuTurn();
        const postCpuVis = ctrl.getVisualState();
        if (postCpuVis.tableStacks.length > prevStacks) {
          expect(postCpuVis.activeSpotlightReveal).toBeDefined();
          expect(postCpuVis.activeSpotlightReveal?.tone).toBe('pair');
          expect(postCpuVis.activeSpotlightReveal?.cards.length).toBeGreaterThanOrEqual(2);
          sawAiPairSpotlight = true;
          break;
        }
      } else {
        const donor = ctrl.getVisualState().rivals.find((r) => r.allowBlindSlotPick && r.handCount > 0);
        if (donor) {
          ctrl.handleRivalBlindSlotClick(donor.playerId, 0);
        }
      }
    }
    expect(sawAiPairSpotlight).toBe(true);
  });

  it('does NOT auto-select a rank in hands-on Go Fish and renders the 6-game Pairs & Cards Out deduction sheet with zero top-right speech-blocking boxes', () => {
    const gf = new MultiGameController(
      makeHandsOnConfig({
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 3,
        opponents: ['vesper', 'barnaby'],
        seed: 19,
      }),
      'You',
    );
    while (gf.isCpuTurn() && !gf.isRoundOrMatchOver()) {
      gf.stepCpuTurn();
    }
    const gfVis = gf.getVisualState();
    // Zero pre-selected card on a fresh Ask turn in hands-on mode!
    if (!gfVis.pendingGoFishReply && !gfVis.pond.isClickable) {
      expect(gfVis.selectedCardId).toBeUndefined();
    }

    const root = document.createElement('div');
    renderParlorTableChrome(
      root,
      {
        visual: gfVis,
        stagedCard: null,
        hoverPreview: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
      },
      noopCallbacks,
    );

    // Zero top-right .table-float-action-anchor block!
    expect(root.querySelector('.table-float-action-anchor')).toBeNull();
    expect(root.querySelector('[data-testid="console-pairs-tracker"]')?.textContent).toContain(
      'Sets',
    );
    if (!gfVis.pendingGoFishReply && !gfVis.pond.isClickable && !gfVis.slammableGoFishRanks) {
      const cta = root.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]')!;
      expect(cta.disabled).toBe(true);
      expect(cta.textContent).toContain('Touch Card to Ask');
    }

    // Render Pairs & Table Cards Popover across Old Maid, Gin Rummy, Hearts, and Crazy Eights
    for (const gameId of ['old_maid', 'go_fish', 'gin_rummy', 'hearts', 'crazy_eights', 'classic_war'] as const) {
      const c = new MultiGameController(
        makeHandsOnConfig({
          gameId,
          playerCount: gameId === 'hearts' ? 4 : gameId === 'gin_rummy' || gameId === 'classic_war' ? 2 : 3,
          opponents:
            gameId === 'hearts'
              ? ['vesper', 'barnaby', 'rocco']
              : gameId === 'gin_rummy' || gameId === 'classic_war'
                ? ['aldous']
                : ['vesper', 'barnaby'],
          seed: 77,
        }),
        'You',
      );
      const vis = c.getVisualState();
      expect(vis.tableTracker).toBeDefined();
      // Zero robotic engine-prose speech bubbles on opening state
      expect(vis.rivals.every((r) => r.speechSlip === undefined)).toBe(true);

      renderParlorTableChrome(
        root,
        {
          visual: vis,
          stagedCard: null,
          hoverPreview: null,
          activePopover: 'pairs',
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: true,
        },
        noopCallbacks,
      );
      const pop = root.querySelector('[data-testid="table-pairs-popover"]');
      expect(pop, `${gameId}: missing table-pairs-popover`).not.toBeNull();
      // Speech balloons auto-hide while Pairs Sheet is open
      expect(root.querySelectorAll('[data-testid^="seat-speech-"]').length).toBe(0);
    }
  });

  it('lays all 4 cards cleanly when holding 4-of-a-kind in Go Fish Club rules, auto-surfaces Cap 4th without Hint, and defaults Classic War to face-down decks with Shuffle Deck', () => {
    const gf = new MultiGameController(
      makeHandsOnConfig({
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 101,
      }),
      'You',
    );
    while (gf.isCpuTurn() && !gf.isRoundOrMatchOver()) {
      gf.stepCpuTurn();
    }
    // Inject all four 8s into human hand + an open Trio of Kings on Barnaby + 4th King in human hand!
    const gfSession = (gf as unknown as { goFishSession: { getState: () => import('../../src/core/types').GameState } }).goFishSession;
    const st = gfSession.getState();
    st.phase = 'awaiting_ask';
    st.activePlayerIndex = 0;
    const allCards = [
      ...st.players[0].hand,
      ...st.players[1].hand,
      ...st.pond,
      ...st.melds.flatMap((m) => m.cards),
    ];
    const eights = allCards.filter((c) => c.rank === 8);
    const kings = allCards.filter((c) => c.rank === 13);
    const others = allCards.filter((c) => c.rank !== 8 && c.rank !== 13);
    expect(eights).toHaveLength(4);
    expect(kings).toHaveLength(4);

    st.melds = [
      {
        id: 'meld-1-1-13',
        ownerId: st.players[1].id,
        rank: 13,
        kind: 'trio',
        cards: kings.slice(0, 3),
        pointsAwarded: 45,
      },
    ];
    st.players[0].hand = [...eights, kings[3], others[0]];
    st.players[1].hand = others.slice(1, 7);
    st.pond = others.slice(7);

    // 1) Slamming 8s when holding all four 8s must lay ALL 4 cards (Trio + Cap) with 0 stranded 8s left in hand!
    const slamRes = gf.handleGoFishSlamMeld(8);
    expect(slamRes).not.toBeNull();
    const afterSlam = gf.getVisualState();
    expect(afterSlam.humanHand.filter((h) => h.card.rank === 8)).toHaveLength(0);
    const eightStack = afterSlam.tableStacks.find((ts) => ts.cards[0]?.rank === 8);
    expect(eightStack?.cards).toHaveLength(4);
    expect(eightStack?.stackKind).toBe('book');
    expect(afterSlam.humanHud?.rankChips?.some((ch) => ch.label.includes('8'))).toBe(true);

    // 2) Remaining 4th King in hand must auto-surface Cap 4th K on primary CTA WITHOUT pressing Hint, and direct-play caps Barnaby's Trio!
    expect(afterSlam.capableGoFishRanks).toContain(13);
    const root = document.createElement('div');
    renderParlorTableChrome(
      root,
      {
        visual: afterSlam,
        stagedCard: null,
        hoverPreview: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
      },
      noopCallbacks,
    );
    const ctaText = root.querySelector('[data-testid="console-primary-cta"]')?.textContent ?? '';
    expect(ctaText).toContain('Cap 4th K');
    // Single-line .seat-medallion must NOT embed seat-chips-* rows; they live inside table-pairs-popover
    expect(root.querySelector('.seat-medallion [data-testid^="seat-chips-"]')).toBeNull();

    renderParlorTableChrome(
      root,
      {
        visual: afterSlam,
        stagedCard: null,
        hoverPreview: null,
        activePopover: 'pairs',
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
      },
      noopCallbacks,
    );
    expect(
      root.querySelector('[data-testid="table-pairs-popover"] [data-testid="seat-chips-south"]'),
    ).not.toBeNull();

    const previewK = gf.previewCardAction(kings[3].id);
    expect(previewK?.canCommit).toBe(true);
    expect(previewK?.actionLabel).toContain('Cap 4th K');

    const capRes = gf.directPlayOrAskHandCard(kings[3].id);
    expect(capRes).not.toBeNull();
    const afterCap = gf.getVisualState();
    expect(afterCap.humanHand.filter((h) => h.card.rank === 13)).toHaveLength(0);
    const kingStack = afterCap.tableStacks.find((ts) => ts.cards[0]?.rank === 13);
    expect(kingStack?.cards).toHaveLength(4);

    // 3) Classic War defaults to face-down decks with 0 floating CPU hand cards, forbids Shuffle Deck in Classic mode, and allows Shuffle Deck in Tactical mode!
    const war = new MultiGameController(
      makeHandsOnConfig({
        gameId: 'classic_war',
        variantId: 'default',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 55,
      }),
      'You',
    );
    const warVis0 = war.getVisualState();
    expect(warVis0.humanHand).toHaveLength(1);
    expect(warVis0.humanHand[0].faceDown).toBe(true);
    expect(warVis0.rivals[0].handCount).toBe(0);
    expect(warVis0.pond.count).toBe(26);
    expect(war.handleWarShuffleDeck()).toBeNull();
    expect(war.getLastRejection()?.reason).toContain('Tactical');
    expect(war.getVisualState().pond.count).toBe(26);

    const tacWar = new MultiGameController(
      makeHandsOnConfig({
        gameId: 'classic_war',
        variantId: 'tactical',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 55,
      }),
      'You',
    );
    expect(tacWar.handleWarShuffleDeck()).not.toBeNull();
    expect(tacWar.getVisualState().pond.count).toBe(23);
  });
});
