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
});
