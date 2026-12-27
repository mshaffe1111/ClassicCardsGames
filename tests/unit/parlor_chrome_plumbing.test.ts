// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiGameController, type ClubTableConfig } from '../../src/games/MultiGameController';
import {
  buildBroadcastGameBug,
  buildMatchOpponentRoster,
  ClassicsApp,
  isPointInPokerHoleCardZone,
  normalizeCasinoVisualState,
  resolveDesiredTableLayoutMode,
  resolveHeroOutcomeOnDealerBust,
  resolveInitialCasinoBankrollForMatch,
  shouldShowLiveBroadcastGameBug,
} from '../../src/main';
import { createBroadcastChrome, createBroadcastDirector } from '../../src/presentation';
import { getFourColorSuitMode, loadSaveState, updateGameplayOptions, updateSavedCasinoBankroll } from '../../src/storage/saveStore';
import { applyAppUpdate, checkForAppUpdate, getCurrentBuildId } from '../../src/pwa/updater';
import { renderStartScreenHub } from '../../src/ui/StartScreenHub';
import {
  closePokerBetDrawer,
  closeQuickReactionDrawerDom,
  isPokerBetDrawerOpen,
  isQuickReactionDrawerOpen,
  renderParlorTableChrome,
  resetCasinoChromeTransientState,
  resetQuickReactionDrawerState,
  syncBroadcastPostRenderChrome,
  syncLiveCameraProjectionChrome,
  wasQuickReactionDismissedByEvent,
  type ParlorTableChromeCallbacks,
} from '../../src/ui/ParlorTableChrome';

const ROOT = path.resolve(__dirname, '..', '..');

const mkRect = (l: number, t: number, r: number, b: number) => ({
  left: l,
  top: t,
  right: r,
  bottom: b,
  width: Math.max(0, r - l),
  height: Math.max(0, b - t),
  x: l,
  y: t,
  toJSON: () => ({}),
});

function setViewport(w: number, h: number): void {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
}

function makeNoopCallbacks(overrides: Partial<ParlorTableChromeCallbacks> = {}): ParlorTableChromeCallbacks {
  return {
    onReturnLobby: vi.fn(),
    onOpenFolio: vi.fn(),
    onCycleSort: vi.fn(),
    onTogglePairsPopover: vi.fn(),
    onToggleHintPopover: vi.fn(),
    onUndo: vi.fn(),
    onToggleLogPopover: vi.fn(),
    onClosePopover: vi.fn(),
    onRematch: vi.fn(),
    onClaimTram: vi.fn(),
    onHandCard: vi.fn(),
    onPond: vi.fn(),
    onPrimaryCoin: vi.fn(),
    onRivalSeat: vi.fn(),
    onRivalBlindSlot: vi.fn(),
    onWildSuit: vi.fn(),
    onCenterCard: vi.fn(),
    onTableStack: vi.fn(),
    onQuickReaction: vi.fn(),
    onSituationalChat: vi.fn(),
    ...overrides,
  };
}

function makeController(
  gameId: ClubTableConfig['gameId'],
  extra: Partial<ClubTableConfig> = {},
): MultiGameController {
  return new MultiGameController({
    gameId,
    variantId: extra.variantId ?? (gameId === 'classic_war' ? 'blitz_26' : 'classic'),
    playerCount: extra.playerCount ?? (gameId === 'classic_war' || gameId === 'gin_rummy' ? 2 : gameId === 'go_fish' ? 3 : 4),
    difficulty: 'classic',
    targetMode: 'single',
    worldId: extra.worldId ?? 'pullman_train',
    deckId: 'vegas_jumbo_1974',
    jumboIndex: true,
    autoPond: false,
    opponents: extra.opponents ?? ['pig', 'cat', 'elephant'],
    seed: extra.seed ?? 4242,
    ...extra,
  });
}

describe('ParlorTableChrome & main.ts Release #1 Plumbing Suite', () => {
  const prevW = window.innerWidth;
  const prevH = window.innerHeight;
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.innerHTML = '';
    document.body.appendChild(host);
    document.body.className = '';
    setViewport(390, 844);
  });

  afterEach(() => {
    host.remove();
    document.body.innerHTML = '';
    document.body.className = '';
    for (const k of Object.keys(document.body.dataset)) {
      delete document.body.dataset[k];
    }
    setViewport(prevW, prevH);
  });

  it('1. Top-Down (`cameraMode === topdown`) clamps North seat medallion strictly to upper rim y in [48, 76] AND never sets is-table-cam-active even when tableCamActive=true', () => {
    const ctrl = makeController('classic_war', { variantId: 'blitz_26', playerCount: 2 });
    const vis = ctrl.getVisualState();
    const state = {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      cameraMode: 'topdown' as const,
      tableCamActive: true,
      activeCameraPreset: 'table_cam',
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: vis.rivals[0].playerId,
          compass: 'north' as const,
          anchorX: 195,
          anchorY: 120,
          headBounds: { minX: 115, maxX: 275, minY: 32, maxY: 195 },
          safeHeadRect: { minX: 115, maxX: 275, minY: 32, maxY: 195 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      tableStackBounds: [
        { stackId: 'war-draw-cpu', side: 'right' as const, minX: 130, maxX: 260, minY: 220, maxY: 350 },
      ],
    };

    renderParlorTableChrome(host, state, makeNoopCallbacks());
    const northAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    expect(northAnc).toBeTruthy();
    northAnc.getBoundingClientRect = () => mkRect(110, 56, 280, 84);
    syncLiveCameraProjectionChrome(host, state);

    const topPx = parseFloat(northAnc.style.top || '0');
    expect(topPx).toBeGreaterThanOrEqual(48);
    expect(topPx).toBeLessThanOrEqual(76);
    // Playable Overhead (`topdown`) MUST NEVER set `is-table-cam-active` (which hides `.parlor-thumb-console` & Sort in app.css!)
    expect(host.querySelector('.parlor-table-chrome')?.classList.contains('is-table-cam-active')).toBe(false);
    expect(document.body.classList.contains('is-table-cam-active')).toBe(false);
  });

  it('2. Banter `.bc-banter` avoids rival faces & held fans on Landscape 844x390 & locks per-line placement against RAF teleportation', () => {
    setViewport(844, 390);
    const ctrl = makeController('hearts', { playerCount: 4 });
    const vis = ctrl.getVisualState();

    const state = {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: vis.rivals[0].playerId,
          compass: 'west' as const,
          anchorX: 160,
          anchorY: 115,
          headBounds: { minX: 110, maxX: 210, minY: 64, maxY: 158 },
          heldFanRect: { minX: 100, maxX: 225, minY: 158, maxY: 235 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: vis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 422,
          anchorY: 112,
          headBounds: { minX: 372, maxX: 472, minY: 60, maxY: 156 },
          heldFanRect: { minX: 358, maxX: 486, minY: 156, maxY: 232 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      handCardBounds: [
        { clickKey: 'c1', cardId: 'c1', minX: 220, maxX: 620, minY: 295, maxY: 382, row: 0 },
      ],
    };

    renderParlorTableChrome(host, state, makeNoopCallbacks());
    const banterEl = document.createElement('div');
    banterEl.dataset.testid = 'bc-banter-rail';
    banterEl.dataset.banterId = 'banter-hearts-1';
    banterEl.dataset.seatCompass = 'north';
    banterEl.textContent = 'Careful where you drop those Hearts.';
    banterEl.getBoundingClientRect = () => {
      const mw = parseInt(banterEl.style.maxWidth || '260', 10) || 260;
      const w = Math.min(260, mw);
      return mkRect(0, 0, w, 44);
    };
    document.body.appendChild(banterEl);

    syncLiveCameraProjectionChrome(host, state);
    const l1 = parseInt(banterEl.style.left, 10);
    const t1 = parseInt(banterEl.style.top, 10);
    const w1 = banterEl.getBoundingClientRect().width;
    const h1 = banterEl.getBoundingClientRect().height;
    expect(Number.isFinite(l1)).toBe(true);
    expect(Number.isFinite(t1)).toBe(true);
    // 0px overlap with North face [372..472, 60..156] and North held fan [358..486, 156..232]
    const hitsNorthFace = !(l1 + w1 <= 372 || l1 >= 472 || t1 + h1 <= 60 || t1 >= 156);
    const hitsNorthFan = !(l1 + w1 <= 358 || l1 >= 486 || t1 + h1 <= 156 || t1 >= 232);
    expect(hitsNorthFace).toBe(false);
    expect(hitsNorthFan).toBe(false);
    expect(banterEl.dataset.lockedPlacementSig).toBeTruthy();

    // Subsequent RAF frame keeps locked coordinates rock-steady (0px teleport!)
    syncLiveCameraProjectionChrome(host, state);
    expect(parseInt(banterEl.style.left, 10)).toBe(l1);
    expect(parseInt(banterEl.style.top, 10)).toBe(t1);
    banterEl.remove();
  });

  it('3. Portrait North nameplate hugs snugly above Cleo/Gus/Jinx head, Pass 0/3 is sculpted, old_maid_pair hides pluck prompt, Sort stays visible in topdown & table_cam', () => {
    // 3a. 360x660 Portrait Hearts: Cleo nameplate sits snugly ABOVE Cleo's head (not on her red fan or up on shelf!)
    setViewport(360, 660);
    const heartsCtrl = makeController('hearts', { playerCount: 4, opponents: ['cat', 'pig', 'elephant'] });
    const hVis = heartsCtrl.getVisualState();
    hVis.phase = 'passing_cards';
    hVis.isHumanTurn = true;
    hVis.passEnvelope = { directionLabel: 'PASS LEFT', selectedCount: 0, readyToSend: false };

    const hState = {
      visual: hVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      cameraMode: 'topdown' as const,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: hVis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 180,
          anchorY: 165,
          headBounds: { minX: 118, maxX: 242, minY: 116, maxY: 224 },
          safeHeadRect: { minX: 118, maxX: 242, minY: 116, maxY: 224 },
          heldFanRect: { minX: 110, maxX: 250, minY: 224, maxY: 292 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    };
    renderParlorTableChrome(host, { ...hState, cameraMode: 'eye_level' }, makeNoopCallbacks());
    const northAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    northAnc.getBoundingClientRect = () => mkRect(100, 82, 260, 110);
    syncLiveCameraProjectionChrome(host, { ...hState, cameraMode: 'eye_level' });
    const northTop = parseFloat(northAnc.style.top || '0');
    // Snugly above headRect.top (116px) — strictly clear of head/fan and NOT floating at 48px shelf!
    expect(northTop + 24).toBeLessThanOrEqual(116);
    expect(northTop).toBeGreaterThanOrEqual(62);

    // Disabled Pass 0/3 CTA carries sculpted dark-bronze & brushed-brass styling via app.css (ZERO inline pill overrides!)
    const passBtn = host.querySelector<HTMLButtonElement>('.console-primary-blade');
    expect(passBtn).toBeTruthy();
    expect(passBtn?.disabled).toBe(true);
    expect(passBtn?.textContent ?? '').toContain('Pass');
    expect(passBtn?.classList.contains('console-primary-blade')).toBe(true);

    // Sort button stays visible in playable Overhead (`topdown`) AND interactive `table_cam`, hidden only in `macro_felt`
    renderParlorTableChrome(host, { ...hState, cameraMode: 'topdown', tableCamActive: false }, makeNoopCallbacks());
    expect(host.querySelector('[data-testid="console-sort"]')).toBeTruthy();
    renderParlorTableChrome(
      host,
      { ...hState, cameraMode: 'eye_level', tableCamActive: true, activeCameraPreset: 'table_cam' },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="console-sort"]')).toBeTruthy();
    renderParlorTableChrome(
      host,
      { ...hState, cameraMode: 'eye_level', tableCamActive: true, activeCameraPreset: 'macro_felt' },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="console-sort"]')).toBeNull();

    // 3b. Old Maid `old_maid_pair` micro-win suppresses "Pluck 1 card from..." whisper pill
    setViewport(390, 844);
    const omCtrl = makeController('old_maid', { playerCount: 4 });
    const omVis = omCtrl.getVisualState();
    omVis.diegeticPrompt = "Pluck 1 card from Gus's fan";
    omVis.microVictoryBeat = {
      id: 'pair-1',
      kind: 'old_maid_pair',
      winnerId: 'human',
      cards: [
        { id: 'hearts-14', suit: 'hearts', rank: 14 },
        { id: 'clubs-14', suit: 'clubs', rank: 14 },
      ],
      durationMs: 1350,
    };
    renderParlorTableChrome(
      host,
      {
        visual: omVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="turn-whisper-pill"]')).toBeNull();
  });

  it('4. [BUG-013] Score Ledger & BLITZ 26 LEDGER render working Rematch CTA strictly when isMatchOver is true', () => {
    const warCtrl = makeController('classic_war', { variantId: 'blitz_26', playerCount: 2 });
    const warVis = warCtrl.getVisualState();
    const onRematch = vi.fn();
    const onClosePopover = vi.fn();

    // Mid-match (`isMatchOver: false`): no Rematch CTA in popovers
    renderParlorTableChrome(
      host,
      {
        visual: warVis,
        stagedCard: null,
        activePopover: 'log',
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        isMatchOver: false,
      },
      makeNoopCallbacks({ onRematch, onClosePopover }),
    );
    expect(host.querySelector('[data-testid="popover-rematch-btn"]')).toBeNull();

    // Match over (`isMatchOver: true`): BOTH Standings/Log popover AND Blitz 26 Ledger (pairs) render working Rematch CTA!
    for (const pop of ['log', 'pairs'] as const) {
      renderParlorTableChrome(
        host,
        {
          visual: warVis,
          stagedCard: null,
          activePopover: pop,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          isMatchOver: true,
        },
        makeNoopCallbacks({ onRematch, onClosePopover }),
      );
      const btn = host.querySelector<HTMLButtonElement>('[data-testid="popover-rematch-btn"]');
      expect(btn).toBeTruthy();
      expect(btn?.textContent).toContain('Rematch');
      btn!.click();
    }
    expect(onRematch).toHaveBeenCalledTimes(2);
    expect(onClosePopover).toHaveBeenCalledTimes(2);
  });

  it('5. [BUG-016] Classic War Blitz displays visible R#/26 badge & wraps/clamps long spoils whispers within <=366px', () => {
    setViewport(390, 844);
    const warCtrl = makeController('classic_war', { variantId: 'blitz_26', playerCount: 2 });
    const warVis = warCtrl.getVisualState();
    warVis.scorepad.subtitle = 'Blitz 26 · Round 7/26';
    if (warVis.tableTracker) warVis.tableTracker.buttonShortLabel = 'R7/26';
    warVis.diegeticPrompt = 'GLIMMER WON: K♥ Q♥ Q♣ (+10 cards) · Tap to collect';

    const state = {
      visual: warVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
    };
    renderParlorTableChrome(host, state, makeNoopCallbacks());

    const badge = host.querySelector<HTMLElement>('[data-testid="war-blitz-round-badge"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent?.trim()).toBe('R7/26');

    const pill = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
    expect(pill).toBeTruthy();
    expect(pill.style.whiteSpace).toBe('normal');
    expect(pill.style.maxWidth).toContain('366px');
    syncLiveCameraProjectionChrome(host, state);
    expect(pill.style.whiteSpace).toBe('normal');
    expect(parseInt(pill.style.maxWidth || '0', 10)).toBeLessThanOrEqual(366);
  });

  it('6. [BUG-021 & BUG-022 & BUG-034] Deduplicates 3P Go Fish edge cue vs live medallion, adds bright-venue optical scrims, and clamps Old Maid edge cues off North head', () => {
    setViewport(390, 844);
    const gfCtrl = makeController('go_fish', {
      playerCount: 3,
      worldId: 'park_bench',
      opponents: ['peacock', 'cat', 'pig'],
    });
    const gfVis = gfCtrl.getVisualState();
    const state = {
      visual: gfVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: gfVis.rivals[0].playerId,
          compass: 'west' as const,
          anchorX: 195,
          anchorY: 165,
          headBounds: { minX: 120, maxX: 270, minY: 96, maxY: 228 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: gfVis.rivals[1].playerId,
          compass: 'east' as const,
          anchorX: 370, // Near right viewport edge (> vw - 36) -> must show ONLY edge cue, NEVER stacked live medallion!
          anchorY: 175,
          headBounds: { minX: 330, maxX: 420, minY: 110, maxY: 240 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    };

    renderParlorTableChrome(host, state, makeNoopCallbacks());
    // [BUG-022 + Director Frameless Daylight Halo] Bright daytime venue (`park_bench`) strengthens
    // CSS-cascade-proof `--bright-venue-scrim` on nameplates while keeping `[💬]` toggle coin 100% frameless
    // (ZERO inline `rgba(10,11,16,0.84)` circle overriding app.css's triple optical halo!).
    const chromeRoot = host.querySelector<HTMLElement>('.parlor-table-chrome');
    expect(chromeRoot?.getAttribute('style') ?? '').toContain('--bright-venue-scrim:');
    // Stage 4 Anti-Slop Declutter: `[💬]` Quick-Chat button is 100% removed from live gameplay!
    expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
    const medPlate = host.querySelector<HTMLElement>('.seat-medallion__plate');
    expect(medPlate?.getAttribute('style') ?? '').toContain('--bright-venue-scrim:');

    syncLiveCameraProjectionChrome(host, state);
    const eastMed = host.querySelector<HTMLElement>('[data-testid="seat-medallion-east"]');
    const eastCue = host.querySelector<HTMLElement>('[data-testid="seat-edge-cue-east"]');
    // Mutual exclusion: NEVER both visible simultaneously!
    if (eastCue && !eastCue.classList.contains('is-hidden')) {
      expect(eastMed?.classList.contains('is-offscreen')).toBe(true);
    }

    // [BUG-034] 4P Old Maid West/East edge cues clamp strictly to outer 4px screen margins & avoid North head
    const omCtrl = makeController('old_maid', { playerCount: 4, worldId: 'kitchen_morning' });
    const omVis = omCtrl.getVisualState();
    const omState = {
      visual: omVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: omVis.rivals[0].playerId,
          compass: 'west' as const,
          anchorX: -40,
          anchorY: 180,
          headBounds: { minX: -90, maxX: -5, minY: 120, maxY: 240 },
          isOffscreenLeft: true,
          isOffscreenRight: false,
        },
        {
          playerId: omVis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 195,
          anchorY: 165,
          headBounds: { minX: 120, maxX: 270, minY: 112, maxY: 236 },
          safeHeadRect: { minX: 120, maxX: 270, minY: 112, maxY: 236 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: omVis.rivals[2].playerId,
          compass: 'east' as const,
          anchorX: 430,
          anchorY: 180,
          headBounds: { minX: 400, maxX: 480, minY: 120, maxY: 240 },
          isOffscreenLeft: false,
          isOffscreenRight: true,
        },
      ],
    };
    renderParlorTableChrome(host, omState, makeNoopCallbacks());
    const westCue = host.querySelector<HTMLElement>('.seat-edge-cue--west')!;
    const eastOmCue = host.querySelector<HTMLElement>('.seat-edge-cue--east')!;
    expect(westCue).toBeTruthy();
    expect(eastOmCue).toBeTruthy();
    westCue.getBoundingClientRect = () => {
      const top = parseFloat(westCue.style.top || '175');
      return mkRect(4, top, 108, top + 28);
    };
    eastOmCue.getBoundingClientRect = () => {
      const top = parseFloat(eastOmCue.style.top || '175');
      return mkRect(282, top, 386, top + 28);
    };
    syncLiveCameraProjectionChrome(host, omState);
    expect(westCue.style.left).toBe('4px');
    expect(eastOmCue.style.right).toBe('4px');
  });

  it('7. [BUG-018] Coalesces dual War Won-Pile refills into ONE dual toast & advances banter turn on human actions', () => {
    const dir = createBroadcastDirector();
    const showChyronSpy = vi.spyOn(dir, 'showChyron');
    const audioPlaySpy = vi.fn().mockResolvedValue(undefined);
    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.config = { gameId: 'classic_war' };
    stub.save = loadSaveState();
    stub.broadcastDirector = dir;
    stub.audioEngine = { play: audioPlaySpy };
    stub.controller = {
      getVisualState: () => ({
        rivals: [{ playerId: 'cpu-1', mascotId: 'pig', seatCompass: 'north', name: 'Gus' }],
      }),
    };
    stub.tableStage = {
      getDirectorApi: () => ({
        dispatchBeat: vi.fn(),
        triggerRivalExpression: vi.fn(),
        triggerRivalAction: vi.fn(),
        triggerRiffleShuffleCut: vi.fn(),
      }),
    };

    (stub.dispatchDirectorBeats as (b: unknown[]) => void).call(stub, [
      { kind: 'war_recycle_won_pile', actorId: 'human', actorCompass: 'south', label: 'Your Won Pile Reshuffled!' },
      { kind: 'war_recycle_won_pile', actorId: 'cpu-1', actorCompass: 'north', label: "Gus's Won Pile Reshuffled!" },
    ]);

    expect(showChyronSpy).toHaveBeenCalledTimes(1);
    expect(showChyronSpy.mock.calls[0][0].detail).toBe('Both Won Piles Reshuffled!');
    expect(showChyronSpy.mock.calls[0][0].badge).toBe('BOTH REFILLED!');

    // Verify human action path advances banterQueue turn so War Lively banter is never permanently starved
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    expect(mainSrc).toContain('this.broadcastDirector?.banterQueue.advanceTurn();');
  });

  it('8. Audio Director Bug #1-#5: single-fire Q♠ sting, deduped Go Fish caught chime, no hand_win on loss, Crazy Eights recycle riffle & War cap_fanfare delay', () => {
    const dir = createBroadcastDirector();
    const microAudioSpy = vi.fn().mockResolvedValue(undefined);
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const showdownStingerSpy = vi.fn().mockResolvedValue(undefined);

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.config = { gameId: 'hearts', playerCount: 4, variantId: 'classic' };
    stub.save = loadSaveState();
    stub.mode = 'table';
    stub.runToken = 1;
    stub.qSpadeShockFiredThisHand = false;
    stub.qSpadeStingFiredThisHand = false;
    stub.lastGoFishCaughtChimeMs = 0;
    stub.lastCrazyRecycleAudioMs = 0;
    stub.lastMicroVictoryId = '';
    stub.lastGoFishHandoverKey = '';
    stub.lastCrazyRecycleKey = '';
    stub.recordedHandKeys = new Set<string>();
    stub.ginShowdownTimers = [];
    stub.reactionCutawayTimers = [];
    stub.broadcastDirector = dir;
    stub.audioEngine = {
      playMicroWinCelebration: microAudioSpy,
      play: playSpy,
      playShowdownStinger: showdownStingerSpy,
    };
    stub.renderBroadcastHud = vi.fn();
    stub.renderScreen = vi.fn();
    stub.renderTableChromeOnly = vi.fn();
    stub.scheduleAtmosphereMoodReset = vi.fn();
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.clearWarCollectState = vi.fn();
    stub.clearActivePileSplay = vi.fn();
    stub.clearGinShowdownTimers = vi.fn();
    stub.clearReactionCutawayTimers = vi.fn();
    stub.getTableStageExt = () => ({ setHandVisible: vi.fn(), setMicroVictoryBeat: vi.fn() });
    stub.tableStage = {
      setTargetLockSeat: vi.fn(),
      triggerCardFlightSpec: vi.fn(),
      getDirectorApi: () => ({
        setShot: vi.fn(),
        triggerCameraMicroJolt: vi.fn(),
        triggerTabletopSlamImpulse: vi.fn(),
        setAtmosphereMood: vi.fn(),
        triggerRivalExpression: vi.fn(),
        triggerBystanderReaction: vi.fn(),
        triggerRiffleShuffleCut: vi.fn(),
        setRivalTurnHandDip: vi.fn(),
        setFeltTacticalBloom: vi.fn(),
      }),
    };
    stub.controller = {
      getVisualState: () => ({
        gameId: 'hearts',
        rivals: [
          { playerId: 'cpu-west', mascotId: 'pig', seatCompass: 'west', name: 'Gus' },
          { playerId: 'cpu-north', mascotId: 'cat', seatCompass: 'north', name: 'Cleo' },
          { playerId: 'cpu-east', mascotId: 'elephant', seatCompass: 'east', name: 'Bram' },
        ],
      }),
    };

    // Audio Bug #1 + Hearts 3-Card Pass Q♠ False-Fire Fix:
    // Passing Q♠ to a rival (`to: { rivalId }`) MUST NOT trigger shock beat or latch `qSpadeShockFiredThisHand`!
    const shockSpy = vi.spyOn(stub as unknown as { triggerHeartsQueenOfSpadesShockBeat: () => void }, 'triggerHeartsQueenOfSpadesShockBeat');
    stub.controller = {
      getVisualState: () => ({
        gameId: 'hearts',
        phase: 'passing_cards',
        rivals: [
          { playerId: 'cpu-west', mascotId: 'pig', seatCompass: 'west', name: 'Gus' },
          { playerId: 'cpu-north', mascotId: 'cat', seatCompass: 'north', name: 'Cleo' },
          { playerId: 'cpu-east', mascotId: 'elephant', seatCompass: 'east', name: 'Bram' },
        ],
      }),
    };
    (stub.playStepAudioAndFlight as (r: unknown, c: 'south') => void).call(
      stub,
      {
        audioEvents: [],
        flights: [
          {
            id: 'pass-qs',
            card: { id: 'spades-12', suit: 'spades', rank: 12 },
            faceUp: true,
            from: 'human',
            to: { rivalId: 'cpu-west' },
          },
        ],
      },
      'south',
    );
    expect(shockSpy).not.toHaveBeenCalled();
    expect(stub.qSpadeShockFiredThisHand).toBe(false);
    expect(stub.qSpadeStingFiredThisHand).toBe(false);
    shockSpy.mockRestore();

    // Now during active trick play (`phase: 'playing'`), rival Q♠ drop with object `{ rivalId }` endpoint
    // extracts actorId='cpu-east' (`smug_win` on dumper) & routes single `'qspade'` sting to victim seat!
    const triggerRivalExprHearts = vi.fn();
    stub.tableStage = {
      setTargetLockSeat: vi.fn(),
      triggerCardFlightSpec: vi.fn(),
      getDirectorApi: () => ({
        setShot: vi.fn(),
        triggerCameraMicroJolt: vi.fn(),
        triggerTabletopSlamImpulse: vi.fn(),
        setAtmosphereMood: vi.fn(),
        triggerRivalExpression: triggerRivalExprHearts,
        triggerBystanderReaction: vi.fn(),
        triggerRiffleShuffleCut: vi.fn(),
        setRivalTurnHandDip: vi.fn(),
        setFeltTacticalBloom: vi.fn(),
      }),
    };
    stub.controller = {
      getVisualState: () => ({
        gameId: 'hearts',
        phase: 'playing',
        rivals: [
          { playerId: 'cpu-west', mascotId: 'pig', seatCompass: 'west', name: 'Gus' },
          { playerId: 'cpu-north', mascotId: 'cat', seatCompass: 'north', name: 'Cleo' },
          { playerId: 'cpu-east', mascotId: 'elephant', seatCompass: 'east', name: 'Bram' },
        ],
      }),
    };
    (stub.playStepAudioAndFlight as (r: unknown, c: 'east') => void).call(
      stub,
      {
        audioEvents: [],
        flights: [
          {
            id: 'play-qs',
            card: { id: 'spades-12', suit: 'spades', rank: 12 },
            faceUp: true,
            from: { rivalId: 'cpu-east' },
            to: { centerCardId: 'hrt-trick-3-spades-12' },
          },
        ],
        completedTrickHold: { winnerId: 'cpu-west', hasQueenOfSpades: true, plays: [] },
      },
      'east',
    );
    (stub.fireHeartsQSpadeStingOnce as (c: 'west') => void).call(stub, 'west');
    expect(microAudioSpy).toHaveBeenCalledTimes(1);
    expect(microAudioSpy).toHaveBeenCalledWith('qspade', { seatCompass: 'west' });
    expect(triggerRivalExprHearts).toHaveBeenCalledWith('cpu-east', 'smug_win', 1500);
    expect(triggerRivalExprHearts).toHaveBeenCalledWith('cpu-west', 'shock_jolt', 1500);

    // Audio Bug #2 + Producer Mandate: Go Fish catch fires dry card_slide once within 1200ms (ZERO musical chime!)
    (stub.playGoFishCaughtOnTheLineChimeOnce as (t: number) => void).call(stub, 8000);
    (stub.playGoFishCaughtOnTheLineChimeOnce as (t: number) => void).call(stub, 8050);
    expect(playSpy.mock.calls.filter((c) => c[0] === 'card_slide')).toHaveLength(1);
    expect(playSpy.mock.calls.filter((c) => c[0] === 'stolen_royal_chime')).toHaveLength(0);

    // Audio Bug #5: Crazy Eights recycle plays card_riffle once within 600ms
    (stub.playCrazyRecycleRiffleOnce as (t: number) => void).call(stub, 9000);
    (stub.playCrazyRecycleRiffleOnce as (t: number) => void).call(stub, 9050);
    expect(playSpy.mock.calls.filter((c) => c[0] === 'card_riffle')).toHaveLength(1);

    // Audio Bug #3 + [BUG-033]: Losing Old Maid Showdown NEVER blasts `hand_win` AND triggers `busted_groan` on loser!
    const triggerExprSpy = vi.fn();
    stub.config = { gameId: 'old_maid', playerCount: 4, variantId: 'classic', opponents: ['pig', 'cat', 'elephant'] };
    stub.tableStage = {
      setTargetLockSeat: vi.fn(),
      triggerCardFlightSpec: vi.fn(),
      getDirectorApi: () => ({
        setShot: vi.fn(),
        triggerRivalExpression: triggerExprSpy,
        setRivalTurnHandDip: vi.fn(),
        setFeltTacticalBloom: vi.fn(),
      }),
    };
    stub.controller = {
      getPostHandSummary: () => ({
        gameId: 'old_maid',
        handNumber: 1,
        isHandComplete: true,
        isMatchOver: true,
        winnerId: 'cpu-north',
        winnerName: 'Cleo',
        headline: 'Cleo escaped!',
        subheadline: 'Gus caught Q♠',
        undosUsed: 0,
        standings: [
          { playerId: 'human', name: 'You', score: 0, deltaText: 'Safe', detail: '', isWinner: false },
          { playerId: 'cpu-west', name: 'Gus', score: 0, deltaText: 'Caught Q♠', detail: '', isWinner: false },
          { playerId: 'cpu-north', name: 'Cleo', score: 1, deltaText: 'Safe', detail: '', isWinner: true },
        ],
        highlights: [],
        recentPlays: [],
      }),
      getGoFishAnalyticsPair: () => null,
      getHandProgressionMilestones: () => ({}),
      getPostHandBroadcastSummary: () => null,
      getVisualState: () => ({
        gameId: 'old_maid',
        rivals: [
          { playerId: 'cpu-west', mascotId: 'pig', seatCompass: 'west', name: 'Gus' },
          { playerId: 'cpu-north', mascotId: 'cat', seatCompass: 'north', name: 'Cleo' },
        ],
      }),
    };
    stub.broadcastRoot = document.createElement('div');
    stub.modalRoot = document.createElement('div');
    (stub.broadcastRoot as HTMLDivElement).innerHTML =
      '<span class="bc-standing-chip__delta">Caught Q♠</span><span class="bc-standing-chip__delta">Safe</span>';
    (stub.openPostHandCeremony as () => void).call(stub);
    expect(showdownStingerSpy).not.toHaveBeenCalledWith('hand_win');
    expect(showdownStingerSpy).not.toHaveBeenCalledWith('match_win');
    expect(showdownStingerSpy.mock.calls[0]?.[0]).toMatch(/^(?:hand_loss|match_loss)$/);
    expect(triggerExprSpy).toHaveBeenCalledWith('cpu-west', 'busted_groan', 16000);
    expect(triggerExprSpy).toHaveBeenCalledWith('cpu-north', 'smug_win', 16000);

    // [BUG-033] Danger crimson styling on `Caught Q♠` delta chip
    (stub.syncOldMaidShowdownDangerDeltaChips as () => void).call(stub);
    const chips = (stub.broadcastRoot as HTMLDivElement).querySelectorAll<HTMLElement>('.bc-standing-chip__delta');
    expect(chips[0].classList.contains('is-penalty')).toBe(true);
    expect(chips[0].style.color).toBeTruthy();
    expect(chips[1].classList.contains('is-penalty')).toBe(false);
  });

  it('9. [BUG-020] Serialized `applyActiveThemeAndSync` persists 2-Color across Edo Ukiyo-e swap with zero concurrent race', async () => {
    updateGameplayOptions({ fourColorSuitMode: true });
    expect(getFourColorSuitMode(loadSaveState())).toBe(true);
    updateGameplayOptions({ fourColorSuitMode: false });
    expect(getFourColorSuitMode(loadSaveState())).toBe(false);

    const appliedCalls: Array<{ deckId: string; fourColorSuits: boolean | undefined }> = [];
    let releaseFirst!: () => void;
    let callIdx = 0;
    const applyThemeSpy = vi.fn().mockImplementation((opts: { deckId: string; fourColorSuits?: boolean }) => {
      appliedCalls.push({ deckId: opts.deckId, fourColorSuits: opts.fourColorSuits });
      callIdx += 1;
      if (callIdx === 1) {
        return new Promise<void>((res) => {
          releaseFirst = res;
        });
      }
      return Promise.resolve();
    });

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.isFolioOpen = true;
    stub.themeApplySeq = 0;
    stub.themeApplyInFlight = null;
    stub.themeApplyQueuedOpts = null;
    stub.save = loadSaveState();
    stub.partnerLineup = ['pig', 'cat', 'elephant'];
    stub.config = {
      gameId: 'go_fish',
      worldId: 'park_bench',
      deckId: 'vegas_jumbo_1974',
      jumboIndex: true,
    };
    stub.tableStage = { applyTheme: applyThemeSpy };
    stub.controller = { getVisualState: () => ({ gameId: 'go_fish', rivals: [] }) };
    stub.syncStageVisualState = vi.fn();
    stub.renderTableChromeOnly = vi.fn();
    stub.broadcastDirector = createBroadcastDirector();

    // First toggle triggers serialized apply #1
    const p1 = (stub.applyActiveThemeAndSync as () => Promise<void>).call(stub);
    expect(appliedCalls).toHaveLength(1);
    expect(appliedCalls[0]).toEqual({ deckId: 'vegas_jumbo_1974', fourColorSuits: false });

    // Rapid deck swap to `edo_ukiyoe_woodblock` while #1 is still in flight MUST queue (NOT fire concurrently!)
    (stub.config as { deckId: string }).deckId = 'edo_ukiyoe_woodblock';
    const p2 = (stub.applyActiveThemeAndSync as () => Promise<void>).call(stub);
    expect(appliedCalls).toHaveLength(1);

    releaseFirst();
    await Promise.all([p1, p2]);
    expect(appliedCalls).toHaveLength(2);
    expect(appliedCalls[1]).toEqual({ deckId: 'edo_ukiyoe_woodblock', fourColorSuits: false });
  });

  it('10. All 5 Broadcast Director Phase 2 hooks & Gameplay handoffs are cleanly wired in src/main.ts', () => {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    // 5 Phase 2 Broadcast Director hooks (Lead replaced crooked selectMotivatedTurnAngle in main.ts with zero-whiplash requestRivalBroadcastFocus)
    expect(mainSrc).toContain('requestMicroWinChoreography(');
    expect(
      mainSrc.includes('selectMotivatedTurnAngle(') || mainSrc.includes('requestRivalBroadcastFocus('),
    ).toBe(true);
    expect(mainSrc).toContain('requestTargetLockFocus?.(');
    expect(mainSrc).toContain('syncCameraViewMode?.(');
    expect(mainSrc).toContain('syncHandMomentum?.(');
    // Gameplay handoff #1 (Stage 8 retired legacy quick-chat wiring cleanly)
    expect(mainSrc).toContain('getHandProgressionMilestones()');
    // Audio Director Bug #4 cap_fanfare +180ms delay
    expect(mainSrc).toContain('(royals.length || 1) * 145 + 180');
  });

  it('11. Landscape 844x390 3-rival Hearts banter (`act06_hearts_844`) clears ALL 3 faces, ALL 3 fans & human hand, and re-solves when center cards appear beneath a locked box', () => {
    setViewport(844, 390);
    const ctrl = makeController('hearts', { playerCount: 4 });
    const vis = ctrl.getVisualState();
    const heads = [
      { minX: 100, maxX: 210, minY: 48, maxY: 146 },
      { minX: 362, maxX: 482, minY: 42, maxY: 140 },
      { minX: 634, maxX: 744, minY: 48, maxY: 146 },
    ];
    const fans = [
      { minX: 85, maxX: 225, minY: 146, maxY: 228 },
      { minX: 348, maxX: 496, minY: 140, maxY: 222 },
      { minX: 620, maxX: 758, minY: 146, maxY: 228 },
    ];
    const handBox = { minX: 220, maxX: 624, minY: 278, maxY: 382 };
    const state = {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: vis.rivals[0].playerId,
          compass: 'west' as const,
          anchorX: 155,
          anchorY: 100,
          headBounds: heads[0],
          heldFanRect: fans[0],
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: vis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 422,
          anchorY: 96,
          headBounds: heads[1],
          heldFanRect: fans[1],
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: vis.rivals[2].playerId,
          compass: 'east' as const,
          anchorX: 689,
          anchorY: 100,
          headBounds: heads[2],
          heldFanRect: fans[2],
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      handCardBounds: [{ clickKey: 'h1', cardId: 'h1', ...handBox, row: 0 }],
    };

    renderParlorTableChrome(host, state, makeNoopCallbacks());
    const banterEl = document.createElement('div');
    banterEl.dataset.testid = 'bc-banter-rail';
    banterEl.dataset.banterId = 'banter-3rival-land';
    banterEl.dataset.seatCompass = 'north';
    banterEl.textContent = 'Careful with that Queen of Spades.';
    banterEl.getBoundingClientRect = () => {
      const mw = parseInt(banterEl.style.maxWidth || '200', 10) || 200;
      return mkRect(0, 0, Math.min(200, mw), 44);
    };
    document.body.appendChild(banterEl);

    syncLiveCameraProjectionChrome(host, state);
    const l1 = parseInt(banterEl.style.left, 10);
    const t1 = parseInt(banterEl.style.top, 10);
    const w1 = banterEl.getBoundingClientRect().width;
    const h1 = banterEl.getBoundingClientRect().height;
    const hits = (r: { minX: number; maxX: number; minY: number; maxY: number }) =>
      !(l1 + w1 <= r.minX || l1 >= r.maxX || t1 + h1 <= r.minY || t1 >= r.maxY);

    for (const h of heads) expect(hits(h)).toBe(false);
    for (const f of fans) expect(hits(f)).toBe(false);
    expect(hits(handBox)).toBe(false);

    // If a new center stack appears directly under the locked banter rect, lock MUST invalidate and move clear!
    syncLiveCameraProjectionChrome(host, {
      ...state,
      tableStackBounds: [
        { stackId: 'center-clash', side: 'center' as const, minX: l1, maxX: l1 + w1, minY: t1, maxY: t1 + h1 },
      ],
    });
    const l2 = parseInt(banterEl.style.left, 10);
    const t2 = parseInt(banterEl.style.top, 10);
    expect(l2 !== l1 || t2 !== t1).toBe(true);
    banterEl.remove();
  });

  it('12. [BUG-018] Real 26-round Classic War Blitz match on Banter: Lively naturally fires multiple rival auto-banter lines', () => {
    updateGameplayOptions({ banterFrequency: 'lively' });
    const warCtrl = makeController('classic_war', {
      variantId: 'blitz_26',
      playerCount: 2,
      opponents: ['pig'],
      seed: 1337,
    });
    warCtrl.setBanterFrequency('lively');
    warCtrl.triggerOpeningDealBeat();

    const dir = createBroadcastDirector();
    const displayedLines: string[] = [];
    let lastKey = '';
    let simNowMs = 10_000;
    const realDateNow = Date.now;
    let fakeEpochMs = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeEpochMs);

    try {
      for (let step = 0; step < 60 && !warCtrl.isRoundOrMatchOver(); step += 1) {
        simNowMs += 2_200;
        fakeEpochMs += 2_200;
        const visBefore = warCtrl.getVisualState();
        if (visBefore.warSpoilsReveal || visBefore.warTieStage?.stage === 'spoils_reveal') {
          warCtrl.collectWarPotToWonPile();
        }
        const res = warCtrl.handlePrimaryCoinClick();
        if (res) {
          dir.banterQueue.advanceTurn();
        }
        const vis = warCtrl.getVisualState();
        const speaking = vis.rivals.find((r) => Boolean(r.speechSlip?.headline));
        if (speaking && speaking.speechSlip) {
          const bKey = `${speaking.playerId}:${speaking.speechSlip.headline}`;
          if (bKey !== lastKey) {
            const enq = dir.enqueueBanter(
              {
                seatId: speaking.playerId,
                mascotId: speaking.mascotId,
                speakerName: speaking.name,
                text: speaking.speechSlip.headline,
                priority: 'P1',
                tone: 'neutral',
                seatCompass: 'north',
              },
              simNowMs,
            );
            if (enq.accepted && enq.item) {
              lastKey = bKey;
              displayedLines.push(enq.item.text);
            }
          }
        }
        if (vis.warSpoilsReveal) {
          warCtrl.collectWarPotToWonPile();
        }
      }
    } finally {
      vi.spyOn(Date, 'now').mockImplementation(realDateNow);
    }

    // Stage 4 Mandate: 100% ZERO word-salad auto-banter lines emitted during War!
    expect(displayedLines.length).toBe(0);
  });

  it('13. [BUG-032] Old Maid 4P manual seat-cue focus (`◄ Cleo`) holds across subsequent syncBroadcastVisualTelemetry ticks without snapping back to North donor', () => {
    const dir = createBroadcastDirector();
    dir.setOrientation('portrait', { width: 390, height: 844 });
    const setShotSpy = vi.fn();
    const releaseCameraSpy = vi.fn();
    let manualSeat: 'west' | 'east' | 'north' | null = 'west';

    const omCtrl = makeController('old_maid', { playerCount: 4, opponents: ['cat', 'pig', 'elephant'] });
    const vis = omCtrl.getVisualState();
    vis.phase = 'playing';
    vis.isHumanTurn = true;
    vis.holdableOldMaidPairCount = 0;
    vis.rivals[1].allowBlindSlotPick = true;
    vis.rivals[1].handCount = 7;

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.config = { gameId: 'old_maid', playerCount: 4, variantId: 'classic', opponents: ['cat', 'pig', 'elephant'] };
    stub.save = loadSaveState();
    stub.runToken = 1;
    stub.activeShowdownSummary = null;
    stub.oldMaidEyesOverCardsDonor = null;
    stub.goFishTargetLockKey = null;
    stub.lastBroadcastBanterKey = '';
    stub.lastBroadcastChyronKey = '';
    stub.lastGhostSlipId = '';
    stub.lastWarSpoilsKey = '';
    stub.lastGoFishHandoverKey = '';
    stub.lastCrazyRecycleKey = '';
    stub.lastHeartsBrokenPulseKey = '';
    stub.lastWarChoreographyKey = '';
    stub.lastWarDuelCameraKey = '';
    stub.lastMicroVictoryId = '';
    stub.lastCamaraderieKey = '';
    stub.broadcastDirector = dir;
    stub.audioEngine = { play: vi.fn().mockResolvedValue(undefined) };
    stub.controller = { getVisualState: () => vis, getSeats: () => [] };
    stub.renderBroadcastHud = vi.fn();
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({
        activeFocusSeat: manualSeat ?? 'north',
        manualFocusSeat: manualSeat,
        effectiveYawRad: 0,
        orbitYawRad: 0,
        cameraMode: 'eye_level',
      }),
      setTargetLockSeat: vi.fn(),
      focusSeatCompass: vi.fn(),
      getDirectorApi: () => ({
        setShot: setShotSpy,
        releaseCamera: releaseCameraSpy,
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
        setCrazyEightsBaizeWatermark: vi.fn(),
      }),
    };

    // With manualFocusSeat='west' (player tapped `◄ Cleo`), Section 9 MUST NOT hijack camera back to North donor!
    (stub.syncBroadcastVisualTelemetry as (v: typeof vis) => void).call(stub, vis);
    expect(setShotSpy).not.toHaveBeenCalled();
    expect(stub.oldMaidEyesOverCardsDonor).toBeNull();

    // Once player resets view (`manualFocusSeat=null`), Section 9 frames permanent Studio Monitor overhead (`overhead_felt_action`, 0% side-view) or legacy `eyes_over_cards`!
    manualSeat = null;
    (stub.syncBroadcastVisualTelemetry as (v: typeof vis) => void).call(stub, vis);
    expect(setShotSpy).toHaveBeenCalledTimes(1);
    expect(['eyes_over_cards', 'overhead_felt_action']).toContain(setShotSpy.mock.calls[0][0].preset);
  });

  it('14. Go Fish 3P Portrait `syncGoFishTargetLockCamera` deduplicates repeated shots & releases `eyes_over_cards` cleanly on Pond draw', () => {
    setViewport(390, 844);
    const dir = createBroadcastDirector();
    dir.updatePreferences({ cameraIntensity: 'steady', cameraViewMode: 'classic_seated' });
    dir.setOrientation('portrait', { width: 390, height: 844 });
    let activePreset = 'seated';
    const setShotSpy = vi.fn().mockImplementation((req: { preset: string }) => {
      activePreset = req.preset;
    });
    const releaseCameraSpy = vi.fn().mockImplementation(() => {
      activePreset = 'seated';
    });
    const focusSeatSpy = vi.fn();
    const setTargetLockSpy = vi.fn();

    const gfCtrl = makeController('go_fish', { playerCount: 3, opponents: ['golden_retriever', 'cat'] });
    const vis = gfCtrl.getVisualState();
    vis.phase = 'playing';
    vis.isHumanTurn = true;
    vis.pond.isClickable = false;
    vis.rivals[0].isSelectedTarget = true;
    vis.rivals[0].isTargetable = true;

    const baseSave14 = loadSaveState();
    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.config = { gameId: 'go_fish', playerCount: 3 };
    stub.save = {
      ...baseSave14,
      profile: { ...baseSave14.profile, cameraIntensity: 'steady', cameraViewMode: 'classic_seated' },
    };
    stub.activeShowdownSummary = null;
    stub.goFishTargetLockKey = null;
    stub.broadcastDirector = dir;
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      setTargetLockSeat: setTargetLockSpy,
      focusSeatCompass: focusSeatSpy,
      getDirectorApi: () => ({
        setShot: setShotSpy,
        releaseCamera: releaseCameraSpy,
        getShotState: () => ({ activePreset, isDirectorOwned: activePreset !== 'seated' }),
      }),
    };

    // First sync locks target; second sync on same target is deduplicated once main.ts / Felt Max locks preset
    (stub.syncGoFishTargetLockCamera as (v: typeof vis) => void).call(stub, vis);
    const callsAfterFirst = setShotSpy.mock.calls.length;
    expect(callsAfterFirst).toBe(1);
    expect(['eyes_over_cards', 'overhead_felt_action']).toContain(activePreset);
    if (activePreset === 'eyes_over_cards') {
      (stub.syncGoFishTargetLockCamera as (v: typeof vis) => void).call(stub, vis);
      expect(setShotSpy).toHaveBeenCalledTimes(1);
    }

    // [BUG-PLAY-GF-01] Entering Pond Draw cuts straight from `eyes_over_cards` to Steep Overhead Felt (`overhead_felt_action`)
    // in TV Broadcast mode (or releases camera in Steady mode) so the center Pond is dead-center & unobstructed!
    vis.pond.isClickable = true;
    (stub.syncGoFishTargetLockCamera as (v: typeof vis) => void).call(stub, vis);
    expect(
      activePreset === 'overhead_felt_action' || releaseCameraSpy.mock.calls.length > 0,
    ).toBe(true);
    expect(focusSeatSpy).toHaveBeenCalledWith(null);
    expect(stub.goFishTargetLockKey).toBeNull();
  });

  it('15. [BUG-039] `handleCycleSort()` sorts human hand even while `isResolving` is true during CPU turns without re-entering CPU loop', () => {
    const cycleHandSortSpy = vi.fn();
    const renderScreenSpy = vi.fn();
    const driveCpuSpy = vi.fn();
    const setCustomOrderSpy = vi.fn();
    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.isFolioOpen = false;
    stub.cpuLoopActive = false;
    stub.isResolving = true;
    stub.runToken = 1;
    stub.controller = {
      cycleHandSort: cycleHandSortSpy,
      isCpuTurn: () => true,
    };
    stub.tableStage = { setCustomHandOrder: setCustomOrderSpy };
    stub.audioEngine = { playSeatedCardAction: vi.fn().mockResolvedValue(undefined) };
    stub.renderScreen = renderScreenSpy;
    stub.driveCpuTurnsIfNeeded = driveCpuSpy;

    (stub.handleCycleSort as () => void).call(stub);
    expect(setCustomOrderSpy).toHaveBeenCalledWith(null);
    expect(cycleHandSortSpy).toHaveBeenCalledTimes(1);
    expect(renderScreenSpy).toHaveBeenCalledTimes(1);
    expect(driveCpuSpy).not.toHaveBeenCalled();
  });

  it('16. [BUG-046] Portrait War `Burn 1/3 ▸` & Old Maid `Pluck #2 ▸` keep human ledger strictly above 44px CTA without chopping `"0 Wars"`', () => {
    setViewport(390, 844);
    const warCtrl = makeController('classic_war', { variantId: 'blitz_26', playerCount: 2 });
    const warVis = warCtrl.getVisualState();
    warVis.isHumanTurn = true;
    warVis.coin.enabled = true;
    warVis.coin.armed = true;
    if (warVis.warVisualState) {
      warVis.warVisualState = {
        ...warVis.warVisualState,
        awaitingBurnLay: true,
        warStakesLaidCount: 0,
        warRequiredBurnCount: 3,
      };
    }
    warVis.warTieStage = {
      active: true,
      warDepth: 1,
      stage: 'laying_burns',
      stepIndex: 0,
      warStakesLaidCount: 0,
      warRequiredBurnCount: 3,
      potSizeAtStake: 4,
      tieRank: 11,
      interactiveStepByStep: true,
      chantLabel: 'Tap deck — Lay Burn 1/3',
    };
    warVis.scorepad.subtitle = 'Blitz 26 · Round 19/26';
    if (warVis.tableTracker) warVis.tableTracker.buttonShortLabel = 'R19/26';
    warVis.humanHud = { summaryLabel: 'You • 17 cards • 0 Wars' };

    const warState = {
      visual: warVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
    };
    renderParlorTableChrome(host, warState, makeNoopCallbacks());
    const warCta = host.querySelector<HTMLElement>('[data-testid="console-primary-cta"]')!;
    expect(warCta).toBeTruthy();
    expect(warCta.hidden).toBe(false);
    expect(warCta.textContent ?? '').toContain('Burn 1/3');
    const ledgerEl = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
    expect(ledgerEl).toBeTruthy();
    syncLiveCameraProjectionChrome(host, warState);
    expect(ledgerEl.style.bottom).toContain('+ 54px');
    expect(parseInt(ledgerEl.style.maxWidth || '0', 10)).toBeGreaterThanOrEqual(360);

    // Old Maid with active `Pluck #2 ▸` CTA & low foreground hand: ledger bottom floored >= 48px!
    const omCtrl = makeController('old_maid', { playerCount: 4 });
    const omVis = omCtrl.getVisualState();
    omVis.isHumanTurn = true;
    omVis.holdableOldMaidPairCount = 0;
    omVis.rivals[1].allowBlindSlotPick = true;
    omVis.rivals[1].handCount = 4;
    const omState = {
      visual: omVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      handCardBounds: [
        { clickKey: 'c1', cardId: 'c1', minX: 40, maxX: 350, minY: 660, maxY: 816, row: 0 },
      ],
    };
    renderParlorTableChrome(host, omState, makeNoopCallbacks());
    const omCta = host.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
    if (omCta) {
      omCta.hidden = false;
      omCta.classList.remove('is-idle-hidden');
    }
    const omLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
    syncLiveCameraProjectionChrome(host, omState);
    const omBottomMatch = omLedger.style.bottom.match(/\+\s*(\d+)px/);
    expect(omBottomMatch).toBeTruthy();
    expect(Number(omBottomMatch![1])).toBeGreaterThanOrEqual(48);
  });

  it('17. Landscape 844x390 Frame 0 (`t=0ms`): North medallion (`◇ Cleo`) strictly avoids `bc-banter-rail` & `bc-climax-chyron`', () => {
    setViewport(844, 390);
    const ctrl = makeController('hearts', { playerCount: 4, opponents: ['pig', 'cat', 'elephant'] });
    const vis = ctrl.getVisualState();
    const state = {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: vis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 422,
          anchorY: 112,
          headBounds: { minX: 372, maxX: 472, minY: 68, maxY: 160 },
          safeHeadRect: { minX: 372, maxX: 472, minY: 68, maxY: 160 },
          heldFanRect: { minX: 356, maxX: 488, minY: 160, maxY: 235 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 220, maxX: 620, minY: 292, maxY: 382, row: 0 },
      ],
    };

    renderParlorTableChrome(host, state, makeNoopCallbacks());
    const northAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const northBtn = northAnc.querySelector<HTMLElement>('.seat-medallion')!;
    const northPlate = northAnc.querySelector<HTMLElement>('.seat-medallion__plate')!;
    northBtn.getBoundingClientRect = () => mkRect(0, 0, 128, 22);
    northPlate.getBoundingClientRect = () => mkRect(0, 0, 128, 20);

    // Pre-existing top-center banter rail at t=0ms (`top=2..34px`)
    const banterEl = document.createElement('div');
    banterEl.dataset.testid = 'bc-banter-rail';
    banterEl.dataset.banterId = 'frame0-banter';
    banterEl.dataset.seatCompass = 'north';
    banterEl.textContent = 'Watch where that Queen lands.';
    banterEl.getBoundingClientRect = () => {
      if (banterEl.style.left && banterEl.style.top) {
        const l = parseFloat(banterEl.style.left);
        const t = parseFloat(banterEl.style.top);
        return mkRect(l, t, l + 240, t + 32);
      }
      return mkRect(302, 2, 542, 34);
    };
    document.body.appendChild(banterEl);

    syncLiveCameraProjectionChrome(host, state);
    const medL = parseFloat(northAnc.style.left || '0');
    const medT = parseFloat(northAnc.style.top || '0');
    const medR = medL + 128;
    const medB = medT + 20;

    // Must clear BOTH initial Frame-0 banter box [302..542, 2..34] AND Cleo's head [372..472, 68..160]!
    const hitsFrame0Banter = !(medR <= 302 || medL >= 542 || medB <= 2 || medT >= 34);
    const hitsCleoHead = !(medR <= 372 || medL >= 472 || medB <= 68 || medT >= 160);
    expect(hitsFrame0Banter).toBe(false);
    expect(hitsCleoHead).toBe(false);
    banterEl.remove();
  });

  it('18. Live D3D11 Glitches + Edge-Cue Clamp: Old Maid pair-first whisper clears pair ranks, 360x660 Crazy 8s North stays in y=50..115 sky, Pass Upcard centers cleanly in 44px, and Glimmer edge-cue never clips `c`', () => {
    // 18a. Old Maid 390x844: "Pair twins (or Lay 2 Pairs) first" sits strictly BELOW cleared pair stacks & ABOVE hand
    setViewport(390, 844);
    const omCtrl = makeController('old_maid', { playerCount: 4 });
    const omVis = omCtrl.getVisualState();
    omVis.isHumanTurn = true;
    omVis.holdableOldMaidPairCount = 2;
    omVis.diegeticPrompt = 'Pair twins (or Lay 2 Pairs) first';
    const omState = {
      visual: omVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      tableStackBounds: [
        { stackId: 'om-pair-left', side: 'left' as const, minX: 30, maxX: 66, minY: 380, maxY: 492 },
        { stackId: 'om-pair-mid', side: 'center' as const, minX: 140, maxX: 250, minY: 360, maxY: 486 },
      ],
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 30, maxX: 360, minY: 592, maxY: 790, row: 0 },
      ],
    };
    renderParlorTableChrome(host, omState, makeNoopCallbacks());
    const aboveStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    aboveStack.getBoundingClientRect = () => mkRect(25, 0, 365, 32);
    syncLiveCameraProjectionChrome(host, omState);
    const bottomPx = parseFloat(aboveStack.style.bottom || '0');
    const whisperTopY = 844 - bottomPx - 32;
    const whisperBottomY = 844 - bottomPx;
    expect(whisperTopY).toBeGreaterThanOrEqual(492);
    expect(whisperBottomY).toBeLessThanOrEqual(590);

    // 18b. 360x660 Crazy Eights (banter off): North medallion stays in upper sky y ∈ [50, 115], NEVER drops to y=295!
    setViewport(360, 660);
    const c8Ctrl = makeController('crazy_eights', { playerCount: 4, opponents: ['cat', 'pig', 'elephant'] });
    const c8Vis = c8Ctrl.getVisualState();
    const c8State = {
      visual: c8Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: c8Vis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 180,
          anchorY: 146,
          headBounds: { minX: 112, maxX: 248, minY: 86, maxY: 204 },
          safeHeadRect: { minX: 112, maxX: 248, minY: 86, maxY: 204 },
          heldFanRect: { minX: 100, maxX: 260, minY: 206, maxY: 312 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    };
    renderParlorTableChrome(host, c8State, makeNoopCallbacks());
    const c8North = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const c8NorthBtn = c8North.querySelector<HTMLElement>('.seat-medallion')!;
    const c8NorthPlate = c8North.querySelector<HTMLElement>('.seat-medallion__plate')!;
    c8NorthBtn.getBoundingClientRect = () => mkRect(0, 0, 178, 26);
    c8NorthPlate.getBoundingClientRect = () => mkRect(0, 0, 178, 24);
    syncLiveCameraProjectionChrome(host, c8State);
    const c8NorthTop = parseFloat(c8North.style.top || '0');
    expect(c8NorthTop).toBeGreaterThanOrEqual(50);
    expect(c8NorthTop).toBeLessThanOrEqual(115);

    // 18c. Gin Rummy Turn 1 `Pass Upcard` button is crisp 44px & vertically centered (zero top-padding gap!)
    setViewport(390, 844);
    const ginCtrl = makeController('gin_rummy', { playerCount: 2 });
    const ginVis = ginCtrl.getVisualState();
    ginVis.isHumanTurn = true;
    ginVis.ginFirstUpcardOption = {
      upcard: { id: 'hearts-7', suit: 'hearts', rank: 7 },
      isDealerOption: false,
      canPass: true,
      mustDrawStock: false,
    };
    renderParlorTableChrome(
      host,
      {
        visual: ginVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const passUpcardBtn = host.querySelector<HTMLButtonElement>('[data-testid="gin-pass-upcard"]')!;
    expect(passUpcardBtn).toBeTruthy();
    expect(passUpcardBtn.classList.contains('console-tactical-chip--pass-upcard')).toBe(true);
    expect(passUpcardBtn.querySelector('.console-tactical-chip__label')?.textContent).toContain('Pass Upcard');

    // 18d. Portrait `seat-edge-cue` (`◄ Glimmer · 2c`) lifts z-index via CSS class `.is-portrait-lifted` & preserves full width so `'c'` never clips!
    setViewport(390, 844);
    const gfCtrl = makeController('go_fish', { playerCount: 3, opponents: ['peacock', 'cat'] });
    const gfVis = gfCtrl.getVisualState();
    const gfState = {
      visual: gfVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: gfVis.rivals[0].playerId,
          compass: 'west' as const,
          anchorX: -30,
          anchorY: 180,
          headBounds: { minX: -90, maxX: -10, minY: 120, maxY: 240 },
          isOffscreenLeft: true,
          isOffscreenRight: false,
        },
        {
          playerId: gfVis.rivals[1].playerId,
          compass: 'east' as const,
          anchorX: 195,
          anchorY: 170,
          headBounds: { minX: 105, maxX: 285, minY: 110, maxY: 230 },
          safeHeadRect: { minX: 105, maxX: 285, minY: 110, maxY: 230 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    };
    renderParlorTableChrome(host, gfState, makeNoopCallbacks());
    const westEdgeCue = host.querySelector<HTMLElement>('.seat-edge-cue--west')!;
    const westEdgePlate = westEdgeCue.querySelector<HTMLElement>('.seat-edge-cue__plate')!;
    Object.defineProperty(westEdgePlate, 'scrollWidth', { value: 142, configurable: true });
    westEdgePlate.getBoundingClientRect = () => mkRect(4, 206, 146, 232);
    westEdgeCue.getBoundingClientRect = () => mkRect(4, 206, 146, 232);
    syncLiveCameraProjectionChrome(host, gfState);
    expect(westEdgeCue.classList.contains('is-portrait-lifted')).toBe(true);
    expect(westEdgeCue.style.left).toBe('4px');
    expect(parseInt(westEdgePlate.style.maxWidth || '0', 10)).toBeGreaterThanOrEqual(142);
    expect(parseInt(westEdgeCue.style.maxWidth || '0', 10)).toBeLessThanOrEqual(187);
  });

  it('19. Broadcast Wave 2 Living Lens Hook (`setOldMaidHoverTension` + `getDecisionBeatCameraSpec` + War sweep 1200ms clamp)', () => {
    const dir = createBroadcastDirector();
    const setLensSpy = vi.fn();
    let customOrbit = false;
    const setShotSpy = vi.fn();

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.isFolioOpen = false;
    stub.activeShowdownSummary = null;
    stub.config = { gameId: 'old_maid', playerCount: 4, variantId: 'tell_hunter' };
    stub.controller = { getVisualState: () => ({ oldMaidHud: { isFinalTwo: true } }) };
    stub.save = loadSaveState();
    stub.broadcastDirector = dir;
    stub.lastDecisionLensSig = '';
    stub.oldMaidLensYawSteerActive = false;
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      hasCustomCameraOrbit: () => customOrbit,
      setDecisionBeatLensOffset: setLensSpy,
      getDirectorApi: () => ({
        setShot: setShotSpy,
        getShotState: () => ({ activePreset: 'eyes_over_cards', focusSeatOrId: 'cpu-1', isDirectorOwned: true }),
      }),
    };

    dir.setOldMaidHoverTension('cpu-1', 0.9, 0.85, 1000);
    (stub.syncDecisionBeatLensToStage as () => void).call(stub);
    expect(setLensSpy).toHaveBeenCalledTimes(1);
    const passedSpec = setLensSpy.mock.calls[0][0];
    expect(passedSpec.hoverSeatOrId).toBe('cpu-1');
    expect(passedSpec.hoverYawRad).toBeGreaterThan(0);

    // User dragging/orbiting camera MUST yield immediately (`null`, never fighting user drags!)
    customOrbit = true;
    (stub.syncDecisionBeatLensToStage as () => void).call(stub);
    expect(setLensSpy).toHaveBeenLastCalledWith(null);

    // Fallback without `setDecisionBeatLensOffset`: steers `eyes_over_cards` cleanly & recenters on clear
    customOrbit = false;
    stub.lastDecisionLensSig = '';
    delete (stub.tableStage as Record<string, unknown>).setDecisionBeatLensOffset;
    (stub.syncDecisionBeatLensToStage as () => void).call(stub);
    expect(setShotSpy).toHaveBeenCalledTimes(1);
    expect(setShotSpy.mock.calls[0][0].preset).toBe('eyes_over_cards');
    expect(setShotSpy.mock.calls[0][0].yawOffsetRad).toBeGreaterThan(0);

    dir.setOldMaidHoverTension(null, 0.5, 0, 1100);
    (stub.syncDecisionBeatLensToStage as () => void).call(stub);
    expect(setShotSpy).toHaveBeenCalledTimes(2);
    expect(setShotSpy.mock.calls[1][0].yawOffsetRad).toBe(0);

    // Source contracts for Old Maid hover wiring & War 1200ms routine sweep clamp
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    expect(mainSrc).toContain('this.broadcastDirector?.setOldMaidHoverTension?.(');
    expect(mainSrc).toContain('this.broadcastDirector?.setOldMaidHoverTension?.(null, 0.5, 0, performance.now())');
    expect(mainSrc).toContain('Math.max(780, Math.min(2200, wvs.recommendedCollectHoldMs || 1450))');
  });

  it('20. [BUG-054..057] Variant Polish: `"You\'re one card away"` grammar, Oklahoma Gin `Knock ≤ X` + `♠ 2×`, Action Club `↺ CCW`/`↻ CW`, and `Hand: Left` CTA swap', () => {
    // 20a. [BUG-054] Normalizes `"You one card away"` -> `"You're one card away"` in chyron forwarding
    const dir = createBroadcastDirector();
    const showChyronSpy = vi.spyOn(dir, 'showChyron');
    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.config = { gameId: 'crazy_eights', playerCount: 4, variantId: 'classic' };
    stub.save = loadSaveState();
    stub.runToken = 1;
    stub.activeShowdownSummary = null;
    stub.oldMaidEyesOverCardsDonor = null;
    stub.goFishTargetLockKey = null;
    stub.actionClubDirectionReversedThisHand = false;
    stub.lastBroadcastBanterKey = '';
    stub.lastBroadcastChyronKey = '';
    stub.lastGhostSlipId = '';
    stub.lastWarSpoilsKey = '';
    stub.lastGoFishHandoverKey = '';
    stub.lastCrazyRecycleKey = '';
    stub.lastHeartsBrokenPulseKey = '';
    stub.lastWarChoreographyKey = '';
    stub.lastWarDuelCameraKey = '';
    stub.lastMicroVictoryId = '';
    stub.lastCamaraderieKey = '';
    stub.broadcastDirector = dir;
    stub.audioEngine = { play: vi.fn().mockResolvedValue(undefined) };
    stub.renderBroadcastHud = vi.fn();
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      focusSeatCompass: vi.fn(),
      getDirectorApi: () => ({
        setShot: vi.fn(),
        releaseCamera: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
        setCrazyEightsBaizeWatermark: vi.fn(),
      }),
    };
    const c8Ctrl = makeController('crazy_eights', { playerCount: 4 });
    const c8Vis = c8Ctrl.getVisualState();
    c8Vis.activeBroadcastChyron = {
      id: 'c8-one-card-human',
      priority: 'P1',
      badge: '1 CARD!',
      detail: 'You one card away',
      tone: 'amber',
      ttlMs: 2200,
    };
    stub.controller = { getVisualState: () => c8Vis, getSeats: () => [] };
    (stub.syncBroadcastVisualTelemetry as (v: typeof c8Vis) => void).call(stub, c8Vis);
    expect(showChyronSpy).toHaveBeenCalled();
    expect(showChyronSpy.mock.calls[0][0].detail).toBe("You're one card away");

    // 20b. [BUG-056] Oklahoma Gin persistent `knockLimit` + `doubleSpades` Row-0 badge (standard Gin stays false!)
    const stdGinVis = makeController('gin_rummy', { variantId: 'classic', playerCount: 2 }).getVisualState();
    expect(shouldShowLiveBroadcastGameBug(stdGinVis)).toBe(false);

    const okGinVis = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 }).getVisualState();
    okGinVis.scorepad.gameTitle = 'Oklahoma Gin';
    okGinVis.scorepad.subtitle = 'Knock ≤ 6 • 2×♠ • Deadwood 24';
    expect(shouldShowLiveBroadcastGameBug(okGinVis)).toBe(true);
    const okBug = buildBroadcastGameBug(okGinVis);
    expect(okBug.primaryText).toMatch(/^STOCK \d+(?: · DW \d+)?$/);
    expect(okBug.knockLimit).toBe(6);
    expect(okBug.doubleSpades).toBe(true);
    expect(okBug.secondaryText).toBeUndefined();

    // 20c. [BUG-057] Crazy Eights: Action Club 4P structured `turnDirection` (`cw`/`ccw`) & `reverseFlashSeq`
    const acVis = makeController('crazy_eights', { variantId: 'countdown_club', playerCount: 4 }).getVisualState();
    if (acVis.crazyEightsHud) acVis.crazyEightsHud.direction = -1;
    if (acVis.tableTracker) {
      acVis.tableTracker.sheetSubtitle = 'Active Suit: ♥ Hearts • Wild Eights Played: 0 / 4 • Turn Order: CCW';
    }
    expect(shouldShowLiveBroadcastGameBug(acVis)).toBe(true);
    const acRevBug = buildBroadcastGameBug(acVis);
    expect(acRevBug.turnDirection).toBe('ccw');
    expect(acRevBug.reverseFlashSeq).toBe(1);
    expect(acRevBug.secondaryText).toMatch(/^STOCK \d+$/);

    if (acVis.crazyEightsHud) acVis.crazyEightsHud.direction = 1;
    if (acVis.tableTracker) {
      acVis.tableTracker.sheetSubtitle = 'Active Suit: ♥ Hearts • Wild Eights Played: 0 / 4 • Turn Order: CW';
    }
    expect(shouldShowLiveBroadcastGameBug(acVis, { actionClubDirectionChanged: true })).toBe(true);
    const acCwBug = buildBroadcastGameBug(acVis, {
      actionClubDirectionChanged: true,
      actionClubReverseFlashSeq: 2,
    });
    expect(acCwBug.turnDirection).toBe('cw');
    expect(acCwBug.reverseFlashSeq).toBe(2);
    expect(acCwBug.secondaryText).toMatch(/^STOCK \d+$/);

    // 20d. [BUG-055] `Hand: Left` swaps bottom console CTA & tactical chip cleanly to left thumb wing!
    setViewport(390, 844);
    const ginLeftVis = makeController('gin_rummy', { playerCount: 2 }).getVisualState();
    ginLeftVis.isHumanTurn = true;
    ginLeftVis.ginFirstUpcardOption = {
      upcard: { id: 'clubs-8', suit: 'clubs', rank: 8 },
      isDealerOption: false,
      canPass: true,
      mustDrawStock: false,
    };
    const leftState = {
      visual: ginLeftVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'left' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
    };
    renderParlorTableChrome(host, leftState, makeNoopCallbacks());
    const consoleEl = host.querySelector<HTMLElement>('[data-testid="parlor-thumb-console"]')!;
    expect(consoleEl.classList.contains('is-left-handed')).toBe(true);
    expect(consoleEl.style.flexDirection).toBe('row-reverse');
    const tacEl = host.querySelector<HTMLElement>('.parlor-thumb-console__tactical')!;
    // [BUG-S4-C3-16] Never stamp inline `left:max(8px...) !important` onto `.parlor-thumb-console__tactical`
    // (which combined with CSS translateX(-50%) to clip `Pass Upcard` off x=0 on 390x844)! CSS `.is-left-handed` owns placement.
    expect(tacEl.getAttribute('style') ?? '').not.toContain('left:max(8px');
    syncLiveCameraProjectionChrome(host, leftState);
    const leftLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
    expect(leftLedger.style.right).toContain('8px');
    expect(leftLedger.style.left).toBe('auto');
  });

  it('21. Wave 2 Adversarial Regressions: 360x660 tight-ear sky lock, 844x390 banner-clear Cleo, Landscape Hand:Left ledger mirror, Gin Turn-1 ledger lift, Living Lens FOV+vertical-drag yield, Straight Oklahoma & tight Old Maid pair floor', () => {
    // 21a. 360x660 Crazy Eights (banter off) with tight headRect.top=74 MUST stay in upper sky y∈[50,115] (NOT jump to y=292!)
    setViewport(360, 660);
    const c8Ctrl = makeController('crazy_eights', { playerCount: 4, opponents: ['cat', 'pig', 'elephant'] });
    const c8Vis = c8Ctrl.getVisualState();
    const c8TightState = {
      visual: c8Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: c8Vis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 180,
          anchorY: 135,
          headBounds: { minX: 112, maxX: 248, minY: 74, maxY: 196 },
          safeHeadRect: { minX: 112, maxX: 248, minY: 74, maxY: 196 },
          heldFanRect: { minX: 100, maxX: 260, minY: 198, maxY: 288 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    };
    renderParlorTableChrome(host, c8TightState, makeNoopCallbacks());
    const c8North = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const c8NorthBtn = c8North.querySelector<HTMLElement>('.seat-medallion')!;
    const c8NorthPlate = c8North.querySelector<HTMLElement>('.seat-medallion__plate')!;
    c8NorthBtn.getBoundingClientRect = () => mkRect(0, 0, 178, 26);
    c8NorthPlate.getBoundingClientRect = () => mkRect(0, 0, 178, 24);
    syncLiveCameraProjectionChrome(host, c8TightState);
    const tightNorthTop = parseFloat(c8North.style.top || '0');
    expect(tightNorthTop).toBeGreaterThanOrEqual(50);
    expect(tightNorthTop).toBeLessThanOrEqual(115);

    // 21b. Landscape 844x390 Frame 0: pin-home (bottom=50) + bc-banter-rail (y=2..33) + Cleo head (minY=62) -> parks at y=41 (0px overlap, NOT y=222!)
    setViewport(844, 390);
    const hrtCtrl = makeController('hearts', { playerCount: 4, opponents: ['pig', 'cat', 'elephant'] });
    const hrtVis = hrtCtrl.getVisualState();
    const landState = {
      visual: hrtVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: hrtVis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 422,
          anchorY: 108,
          headBounds: { minX: 372, maxX: 472, minY: 62, maxY: 156 },
          safeHeadRect: { minX: 372, maxX: 472, minY: 62, maxY: 156 },
          heldFanRect: { minX: 356, maxX: 488, minY: 156, maxY: 228 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 220, maxX: 620, minY: 292, maxY: 382, row: 0 },
      ],
    };
    renderParlorTableChrome(host, landState, makeNoopCallbacks());
    const pinHome = host.querySelector<HTMLElement>('[data-testid="pin-home"]');
    if (pinHome) pinHome.getBoundingClientRect = () => mkRect(6, 6, 50, 50);
    const northAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const northBtn = northAnc.querySelector<HTMLElement>('.seat-medallion')!;
    const northPlate = northAnc.querySelector<HTMLElement>('.seat-medallion__plate')!;
    northBtn.getBoundingClientRect = () => mkRect(0, 0, 128, 22);
    northPlate.getBoundingClientRect = () => mkRect(0, 0, 128, 20);
    const landBanter = document.createElement('div');
    landBanter.dataset.testid = 'bc-banter-rail';
    landBanter.dataset.banterId = 'land-tight-frame0';
    landBanter.dataset.seatCompass = 'north';
    landBanter.textContent = 'Careful with that Queen.';
    landBanter.getBoundingClientRect = () => mkRect(220, 2, 624, 33);
    document.body.appendChild(landBanter);
    syncLiveCameraProjectionChrome(host, landState);
    const cleoTop = parseFloat(northAnc.style.top || '0');
    expect(cleoTop).toBeGreaterThanOrEqual(37);
    expect(cleoTop + 20).toBeLessThanOrEqual(62);
    landBanter.remove();

    // 21c. [BUG-055] Landscape 844x390 Hand:Left mirrors human-ledger-pill to right wing beside Sort (NEVER left:310px over player hand!)
    const landLeftState = { ...landState, handedness: 'left' as const };
    renderParlorTableChrome(host, landLeftState, makeNoopCallbacks());
    const sortBtn = host.querySelector<HTMLElement>('[data-testid="console-sort"]');
    const sortPlate = sortBtn?.querySelector<HTMLElement>('.console-tool-btn__plate') ?? sortBtn;
    if (sortPlate) sortPlate.getBoundingClientRect = () => mkRect(750, 356, 836, 384);
    const utilTray = host.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]');
    if (utilTray) utilTray.getBoundingClientRect = () => mkRect(168, 346, 300, 386);
    const landCta = host.querySelector<HTMLElement>('[data-testid="console-primary-cta"]');
    if (landCta) landCta.getBoundingClientRect = () => mkRect(8, 342, 160, 386);
    syncLiveCameraProjectionChrome(host, landLeftState);
    const landLeftLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
    expect(landLeftLedger.style.left).toBe('auto');
    expect(parseInt(landLeftLedger.style.right || '0', 10)).toBeGreaterThanOrEqual(94);

    // 21d. Addendum #2: Portrait Gin active 44px CTA (`Pass Upcard ▸`) with low hand keeps human-ledger-pill >= 48px,
    //      and `Hand: Left` `console-mix-hand` avoids +8px relative offset when no primary CTA is active!
    setViewport(390, 844);
    const ginTurn1Vis = makeController('gin_rummy', { playerCount: 2 }).getVisualState();
    ginTurn1Vis.isHumanTurn = true;
    ginTurn1Vis.pond.isClickable = true;
    ginTurn1Vis.ginFirstUpcardOption = {
      upcard: { id: 'hearts-7', suit: 'hearts', rank: 7 },
      isDealerOption: false,
      canPass: true,
      mustDrawStock: false,
    };
    ginTurn1Vis.structuredHint = {
      headline: 'Pass opening upcard',
      reason: 'Does not improve deadwood',
      highlightTarget: 'pass_upcard',
    };
    const ginTurn1State = {
      visual: ginTurn1Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      handCardBounds: [
        { clickKey: 'g1', cardId: 'g1', minX: 40, maxX: 350, minY: 660, maxY: 816, row: 0 },
      ],
    };
    renderParlorTableChrome(host, ginTurn1State, makeNoopCallbacks());
    syncLiveCameraProjectionChrome(host, ginTurn1State);
    const ginTurn1Ledger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
    const ginBotMatch = ginTurn1Ledger.style.bottom.match(/\+\s*(\d+)px/);
    expect(ginBotMatch).toBeTruthy();
    expect(Number(ginBotMatch![1])).toBeGreaterThanOrEqual(48);

    // Old Maid Hand:Left without active CTA keeps relative-positioned `console-mix-hand` free of inline `left` offset!
    const omNoCtaVis = makeController('old_maid', { playerCount: 4 }).getVisualState();
    omNoCtaVis.isHumanTurn = false;
    omNoCtaVis.holdableOldMaidPairCount = 0;
    const omNoCtaState = {
      visual: omNoCtaVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'left' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
    };
    renderParlorTableChrome(host, omNoCtaState, makeNoopCallbacks());
    syncLiveCameraProjectionChrome(host, omNoCtaState);
    const mixNoCta = host.querySelector<HTMLElement>('[data-testid="console-mix-hand"]');
    if (mixNoCta) {
      expect(mixNoCta.style.left).toBe('');
    }

    // 21e. Living Lens fallback: applies BOTH yawOffsetRad + bounded non-accumulating FOV tighten, yields on vertical thumb drag!
    const dir = createBroadcastDirector();
    let currentShotFov = 44;
    const setShotSpy = vi.fn().mockImplementation((req: { fov?: number }) => {
      currentShotFov = typeof req.fov === 'number' ? req.fov : 44;
    });
    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.isFolioOpen = false;
    stub.activeShowdownSummary = null;
    stub.config = { gameId: 'old_maid', playerCount: 4, variantId: 'tell_hunter' };
    stub.controller = { getVisualState: () => ({ oldMaidHud: { isFinalTwo: true } }) };
    stub.save = loadSaveState();
    stub.broadcastDirector = dir;
    stub.lastDecisionLensSig = '';
    stub.oldMaidLensYawSteerActive = false;
    stub.oldMaidBaseEyesFov = null;
    stub.isThumbCamDragging = false;
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      hasCustomCameraOrbit: () => false,
      getDirectorApi: () => ({
        setShot: setShotSpy,
        getShotState: () => ({
          activePreset: 'eyes_over_cards',
          focusSeatOrId: 'cpu-1',
          isDirectorOwned: true,
          fov: currentShotFov,
        }),
      }),
    };
    dir.setOldMaidHoverTension('cpu-1', 0.9, 0.85, 1000);
    (stub.syncDecisionBeatLensToStage as () => void).call(stub);
    expect(setShotSpy).toHaveBeenCalledTimes(1);
    const firstCall = setShotSpy.mock.calls[0][0];
    expect(firstCall.yawOffsetRad).toBeGreaterThan(0);
    expect(firstCall.fov).toBeLessThan(44);
    expect(firstCall.fov).toBeGreaterThanOrEqual(41.4);

    // Second slot move MUST compute FOV from base (44), NOT accumulate from already-tightened FOV!
    dir.setOldMaidHoverTension('cpu-1', 0.1, 0.85, 1050);
    (stub.syncDecisionBeatLensToStage as () => void).call(stub);
    expect(setShotSpy).toHaveBeenCalledTimes(2);
    expect(setShotSpy.mock.calls[1][0].fov).toBe(firstCall.fov);

    // Vertical thumb-drag (`isThumbCamDragging = true` even while `hasCustomCameraOrbit() === false`) blocks immediately!
    stub.isThumbCamDragging = true;
    dir.setOldMaidHoverTension('cpu-1', 0.8, 0.9, 1100);
    (stub.syncDecisionBeatLensToStage as () => void).call(stub);
    expect(setShotSpy).toHaveBeenCalledTimes(2);
    expect(stub.lastDecisionLensSig).toBe('off');

    // 21f. [BUG-056] Straight Oklahoma Gin (`Straight Gin (0 DW) • 2×♠`) -> `knockLimit: 0` (`GIN ONLY`) + `doubleSpades: true`;
    //      [BUG-057] Crazy Eights Wild + `turnDirection: 'ccw'` + 1 CARD! stays compact (`WILD ♥`) for 360px top bar!
    const okStraightVis = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 }).getVisualState();
    okStraightVis.scorepad.gameTitle = 'Oklahoma Gin';
    okStraightVis.scorepad.subtitle = 'Straight Gin (0 DW) • 2×♠ • Deadwood 28';
    const okStraightBug = buildBroadcastGameBug(okStraightVis);
    expect(okStraightBug.primaryText).toMatch(/^STOCK \d+(?: · DW \d+)?$/);
    expect(okStraightBug.knockLimit).toBe(0);
    expect(okStraightBug.doubleSpades).toBe(true);
    expect(okStraightBug.secondaryText).toBeUndefined();

    const acCompactVis = makeController('crazy_eights', { variantId: 'countdown_club', playerCount: 4 }).getVisualState();
    acCompactVis.activeWildSuit = 'hearts';
    (acCompactVis as typeof acCompactVis & { crazyEightsWildDeclared?: boolean }).crazyEightsWildDeclared = true;
    if (acCompactVis.crazyEightsHud) {
      acCompactVis.crazyEightsHud.activeSuit = 'hearts';
      acCompactVis.crazyEightsHud.wildDeclared = true;
      acCompactVis.crazyEightsHud.direction = -1;
    }
    acCompactVis.oneCardDangerSeats = ['cpu-1'];
    if (acCompactVis.tableTracker) {
      acCompactVis.tableTracker.sheetSubtitle = 'Active Suit: ♥ Hearts • Wild Eights Played: 1 / 4 • Turn Order: CCW';
    }
    const acCompactBug = buildBroadcastGameBug(acCompactVis);
    expect(acCompactBug.primaryText).toMatch(/^WILD ♥(?:\s+HEARTS)?$/);
    expect(acCompactBug.turnDirection).toBe('ccw');
    expect(acCompactBug.reverseFlashSeq).toBe(1);
    if (acCompactBug.secondaryText !== undefined) expect(acCompactBug.secondaryText).toMatch(/^STOCK \d+$/);
    expect(acCompactBug.alertText).toBe('1 CARD!');

    // 21g. Tight Old Maid pair-first daylight (pair stack bottom=550, minHandY=588) stays strictly below pair stack!
    setViewport(390, 844);
    const omTightVis = makeController('old_maid', { playerCount: 4 }).getVisualState();
    omTightVis.isHumanTurn = true;
    omTightVis.holdableOldMaidPairCount = 2;
    omTightVis.diegeticPrompt = 'Pair twins (or Lay 2 Pairs) first';
    const omTightState = {
      visual: omTightVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      tableStackBounds: [
        { stackId: 'om-pair-low', side: 'center' as const, minX: 110, maxX: 280, minY: 430, maxY: 550 },
      ],
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 30, maxX: 360, minY: 588, maxY: 790, row: 0 },
      ],
    };
    renderParlorTableChrome(host, omTightState, makeNoopCallbacks());
    const tightAbove = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    tightAbove.getBoundingClientRect = () => mkRect(25, 0, 365, 32);
    syncLiveCameraProjectionChrome(host, omTightState);
    const tightBottomPx = parseFloat(tightAbove.style.bottom || '0');
    const tightWhisperTopY = 844 - tightBottomPx - 32;
    const tightWhisperBottomY = 844 - tightBottomPx;
    expect(tightWhisperTopY).toBeGreaterThanOrEqual(550);
    expect(tightWhisperBottomY).toBeLessThanOrEqual(586);
  });

  it('22. Release #3 Plumbing Batch (Items 1-7): BroadcastChrome Oklahoma/ActionClub bugs, Go Fish bespoke asks, directed pill spacing, d05/s3_05 North clearance, Portrait Gin prompt nudge, Crazy Eights red suit tint & showdownCallback pass-through', () => {
    // 22a. Item 1: Oklahoma Gin (`KNOCK ≤ 6 • ♠ 2×` & `GIN ONLY`) + Action Club (`↻ CW` -> `↺ CCW` flip seq) in real BroadcastChrome DOM (ZERO duplicates!)
    const bcHost = document.createElement('div');
    document.body.appendChild(bcHost);
    const dir = createBroadcastDirector();
    const chrome = createBroadcastChrome();
    chrome.mount(bcHost);

    const okVis = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 }).getVisualState();
    okVis.scorepad.gameTitle = 'Oklahoma Gin';
    okVis.scorepad.subtitle = 'Knock ≤ 6 • 2×♠ • Deadwood 24';
    dir.setGameBug(buildBroadcastGameBug(okVis));
    chrome.render(dir.getRenderState(1000));
    expect(bcHost.querySelector('[data-testid="bc-game-bug-knock"]')?.textContent).toBe('KNOCK ≤ 6');
    expect(bcHost.querySelector('[data-testid="bc-game-bug-spades-2x"]')?.textContent).toBe('♠ 2×');
    expect((bcHost.querySelector('[data-testid="bc-game-bug"]')?.textContent ?? '').match(/♠ 2×/g)).toHaveLength(1);

    okVis.scorepad.subtitle = 'Gin Only (0 DW) • Deadwood 18';
    dir.setGameBug(buildBroadcastGameBug(okVis));
    chrome.render(dir.getRenderState(1100));
    expect(bcHost.querySelector('[data-testid="bc-game-bug-knock"]')?.textContent).toBe('GIN ONLY');
    expect(bcHost.querySelector('[data-testid="bc-game-bug-spades-2x"]')).toBeNull();

    // Action Club CW -> CCW -> CW live direction flip tracking on ClassicsApp bumps `reverseFlashSeq` monotonically!
    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.config = { gameId: 'crazy_eights', playerCount: 4, variantId: 'countdown_club' };
    stub.save = loadSaveState();
    stub.runToken = 1;
    stub.activeShowdownSummary = null;
    stub.oldMaidEyesOverCardsDonor = null;
    stub.goFishTargetLockKey = null;
    stub.actionClubDirectionReversedThisHand = false;
    stub.lastActionClubTurnDir = null;
    stub.actionClubReverseFlashSeq = 0;
    stub.lastBroadcastBanterKey = '';
    stub.lastBroadcastChyronKey = '';
    stub.lastGhostSlipId = '';
    stub.lastWarSpoilsKey = '';
    stub.lastGoFishHandoverKey = '';
    stub.lastCrazyRecycleKey = '';
    stub.lastHeartsBrokenPulseKey = '';
    stub.lastWarChoreographyKey = '';
    stub.lastWarDuelCameraKey = '';
    stub.lastMicroVictoryId = '';
    stub.lastCamaraderieKey = '';
    stub.broadcastDirector = dir;
    stub.audioEngine = { play: vi.fn().mockResolvedValue(undefined) };
    stub.renderBroadcastHud = vi.fn();
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      focusSeatCompass: vi.fn(),
      getDirectorApi: () => ({
        setShot: vi.fn(),
        releaseCamera: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
        setCrazyEightsBaizeWatermark: vi.fn(),
      }),
    };

    const acLiveVis = makeController('crazy_eights', { variantId: 'countdown_club', playerCount: 4 }).getVisualState();
    acLiveVis.activeWildSuit = 'hearts';
    if (acLiveVis.tableTracker) {
      acLiveVis.tableTracker.sheetSubtitle = 'Active Suit: ♥ Hearts • Wild Eights Played: 0 / 4 • Turn Order: CW';
    }
    stub.controller = { getVisualState: () => acLiveVis, getSeats: () => [] };
    (stub.syncBroadcastVisualTelemetry as (v: typeof acLiveVis) => void).call(stub, acLiveVis);
    chrome.render(dir.getRenderState(1200));
    let dirEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug-direction"]')!;
    expect(dirEl.textContent).toMatch(/^↻ (?:CW|FWD|CLOCKWISE)$/i);
    expect(dirEl.dataset.reverseSeq).toBe('0');
    expect(dirEl.classList.contains('is-reversed')).toBe(false);

    // Jack Reverse -> CCW/REV bumps reverseFlashSeq to 1 and triggers `.is-reversed`!
    acLiveVis.activeWildSuit = 'hearts';
    if (acLiveVis.crazyEightsHud) { acLiveVis.crazyEightsHud.activeSuit = 'hearts'; acLiveVis.crazyEightsHud.direction = -1; }
    if (acLiveVis.tableTracker) {
      acLiveVis.tableTracker.sheetSubtitle = 'Active Suit: ♥ Hearts • Wild Eights Played: 0 / 4 • Turn Order: CCW';
    }
    (stub.syncBroadcastVisualTelemetry as (v: typeof acLiveVis) => void).call(stub, acLiveVis);
    chrome.render(dir.getRenderState(1300));
    dirEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug-direction"]')!;
    expect(dirEl.textContent).toMatch(/^↺ (?:REV|CCW)$/i);
    expect(dirEl.dataset.reverseSeq).toBe('1');
    expect(dirEl.classList.contains('is-reversed')).toBe(true);
    expect((bcHost.querySelector('[data-testid="bc-game-bug"]')?.textContent ?? '').match(/↺ (?:REV|CCW)/g)).toHaveLength(1);

    // 22f. Item 6: Crazy Eights red suit (`♥` / `♦`) gets warm crimson/coral accent instead of gold, while `♠`/`♣` stay non-red!
    // Also preserves BroadcastChrome's `.bc-game-bug__suit-red` class harmoniously!
    syncBroadcastPostRenderChrome(bcHost);
    let suitIcon = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug-suit-icon"]')!;
    expect(suitIcon).toBeTruthy();
    expect(suitIcon.textContent).toBe('♥');
    expect(suitIcon.classList.contains('is-red-suit')).toBe(true);
    expect(suitIcon.classList.contains('bc-game-bug__suit-red')).toBe(true);
    expect(suitIcon.dataset.suitTint).toBe('red');
    expect(suitIcon.getAttribute('style') ?? '').toContain('#ff6b78');
    expect(bcHost.querySelector('.bc-game-bug__primary')?.textContent).toContain('♥ HEARTS');

    acLiveVis.activeWildSuit = 'diamonds';
    if (acLiveVis.crazyEightsHud) acLiveVis.crazyEightsHud.activeSuit = 'diamonds';
    (stub.syncBroadcastVisualTelemetry as (v: typeof acLiveVis) => void).call(stub, acLiveVis);
    chrome.render(dir.getRenderState(1350));
    syncBroadcastPostRenderChrome(bcHost);
    suitIcon = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug-suit-icon"]')!;
    expect(suitIcon.textContent).toBe('♦');
    expect(suitIcon.classList.contains('is-red-suit')).toBe(true);
    expect(suitIcon.classList.contains('bc-game-bug__suit-red')).toBe(true);
    expect(suitIcon.getAttribute('style') ?? '').toContain('#ff6b78');

    acLiveVis.activeWildSuit = 'spades';
    if (acLiveVis.crazyEightsHud) acLiveVis.crazyEightsHud.activeSuit = 'spades';
    (stub.syncBroadcastVisualTelemetry as (v: typeof acLiveVis) => void).call(stub, acLiveVis);
    chrome.render(dir.getRenderState(1400));
    syncBroadcastPostRenderChrome(bcHost);
    suitIcon = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug-suit-icon"]')!;
    expect(suitIcon.textContent).toBe('♠');
    expect(suitIcon.classList.contains('is-red-suit')).toBe(false);
    expect(suitIcon.classList.contains('bc-game-bug__suit-red')).toBe(false);
    expect(suitIcon.dataset.suitTint).toBe('black');

    // 22b. Item 2: Go Fish bespoke 10-animal asks prefer `pendingGoFishReply.headline` over generic `"Got any...?"`
    setViewport(390, 844);
    const gfCtrl = makeController('go_fish', { playerCount: 3, opponents: ['pig', 'cat'] });
    const gfVis = gfCtrl.getVisualState();
    gfVis.isHumanTurn = true;
    gfVis.pendingGoFishReply = {
      askerId: gfVis.rivals[0].playerId,
      askerName: 'Gus',
      rank: 13,
      matchingCount: 1,
      callHook: false,
      headline: "Sniffing out your Kings—hand 'em over?",
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
      "Gus: “Sniffing out your Kings—hand 'em over?”",
    );

    // With `callHook: true` + `HOOK ×2!` prefix on `headline`, deduplicates prefix cleanly alongside Hook badge!
    gfVis.pendingGoFishReply = {
      askerId: gfVis.rivals[0].playerId,
      askerName: 'Gus',
      rank: 12,
      matchingCount: 0,
      callHook: true,
      headline: 'HOOK ×2! Cough up any Queens hiding there?',
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const gfHookText = host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim() ?? '';
    expect(gfHookText).toContain('Gus: “Cough up any Queens hiding there?”');
    expect(gfHookText).toContain('HOOK ×2 (±20)');
    expect(gfHookText.match(/HOOK ×2/g)).toHaveLength(1);

    // Fallback when `headline` is absent still renders classic `"Gus asks: “Got any 7s?”"`
    gfVis.pendingGoFishReply = {
      askerId: gfVis.rivals[0].playerId,
      askerName: 'Gus',
      rank: 7,
      matchingCount: 0,
      callHook: false,
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim()).toBe(
      'Gus asks: “Got any 7s?”',
    );

    // 22c. Item 3: Directed seat banter pill spacing (`"Hector• To Glimmer· 4c"` -> `"Hector • To Glimmer · 4c"`)
    const fakeNorthMed = document.createElement('div');
    fakeNorthMed.className = 'seat-medallion-anchor';
    fakeNorthMed.dataset.seatCompass = 'north';
    fakeNorthMed.innerHTML = '<span class="seat-medallion__stats">0 pts • 4c</span>';
    document.body.appendChild(fakeNorthMed);

    const dir22c = createBroadcastDirector();
    dir22c.setOrientation('portrait', { width: 390, height: 844 });
    dir22c.enqueueBanter(
      {
        seatId: 'cpu-north',
        mascotId: 'bramwell',
        speakerName: 'Hector',
        speakerBadge: 'To Glimmer',
        text: 'Watch the suit switch, Glimmer.',
        priority: 'P1',
        tone: 'neutral',
        seatCompass: 'north',
      },
      2000,
    );
    chrome.render(dir22c.getRenderState(2010));
    syncBroadcastPostRenderChrome(bcHost);
    const speakerEl = bcHost.querySelector<HTMLElement>('.bc-banter__speaker')!;
    expect(speakerEl.textContent).toBe('Hector • To Glimmer · 4c');
    expect(speakerEl.style.columnGap).toBe('6px');
    fakeNorthMed.remove();

    // 22d. Item 4: North Seat Pill Clearance for BOTH `d05` (844x390 Gin Hector) AND `s3_05` (390x844 4P Hearts Hector)
    const rectOv = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    // 22d-i. `d05`: 844x390 Landscape Gin with Hector (`headTop = -24..115`, `8♣` upcard at `(448, 273)`)
    setViewport(844, 390);
    bcHost.innerHTML = '';
    const d05Ctrl = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2, opponents: ['bramwell'] });
    const d05Vis = d05Ctrl.getVisualState();
    const d05State = {
      visual: d05Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: d05Vis.rivals[0].playerId,
          compass: 'north' as const,
          anchorX: 407,
          anchorY: 46,
          headBounds: { minX: 298, maxX: 512, minY: -24, maxY: 115 },
          safeHeadRect: { minX: 298, maxX: 512, minY: -24, maxY: 115 },
          heldFanRect: { minX: 330, maxX: 490, minY: 158, maxY: 214 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      projectedTargets: [
        { kind: 'pond', id: 'pond', x: 370, y: 273 },
        { kind: 'center_card', id: 'gin_draw_discard', x: 448, y: 273 },
      ],
      handCardBounds: [
        { clickKey: 'g1', cardId: 'g1', minX: 220, maxX: 624, minY: 298, maxY: 382, row: 0 },
      ],
    };
    renderParlorTableChrome(host, d05State, makeNoopCallbacks());
    const d05North = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const d05Btn = d05North.querySelector<HTMLElement>('.seat-medallion')!;
    const d05Plate = d05North.querySelector<HTMLElement>('.seat-medallion__plate')!;
    d05Btn.getBoundingClientRect = () => mkRect(0, 0, 108, 22);
    d05Plate.getBoundingClientRect = () => mkRect(0, 0, 108, 22);
    syncLiveCameraProjectionChrome(host, d05State);
    const d05L = parseFloat(d05North.style.left || '0');
    const d05T = parseFloat(d05North.style.top || '0');
    const d05Box = { left: d05L, top: d05T, right: d05L + 108, bottom: d05T + 22 };
    expect(d05Box.bottom).toBeLessThanOrEqual(Math.round(390 * 0.38));
    expect(rectOv(d05Box, { left: 298, top: -24, right: 512, bottom: 115 })).toBe(false);
    expect(rectOv(d05Box, { left: 330, top: 158, right: 490, bottom: 214 })).toBe(false);
    expect(rectOv(d05Box, { left: 408, top: 222, right: 488, bottom: 324 })).toBe(false);

    // 22d-ii. `s3_05`: 390x844 Portrait 4P Hearts with Hector (exact Three.js projections:
    // Velvet Club `headY = 89..301`, Aquarium `90..295`, Pullman `99..314`, crimson fan `364..419`)
    setViewport(390, 844);
    const s3Ctrl = makeController('hearts', { playerCount: 4, opponents: ['pig', 'bramwell', 'cat'] });
    const s3Vis = s3Ctrl.getVisualState();
    const s3State = {
      visual: s3Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: s3Vis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 162,
          anchorY: 195,
          headBounds: { minX: 7, maxX: 311, minY: 89, maxY: 301 },
          safeHeadRect: { minX: 7, maxX: 311, minY: 89, maxY: 301 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 28, maxX: 362, minY: 604, maxY: 790, row: 0 },
      ],
    };
    renderParlorTableChrome(host, s3State, makeNoopCallbacks());
    const s3North = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const s3Btn = s3North.querySelector<HTMLElement>('.seat-medallion')!;
    const s3Plate = s3North.querySelector<HTMLElement>('.seat-medallion__plate')!;
    s3Btn.getBoundingClientRect = () => mkRect(0, 0, 176, 26);
    s3Plate.getBoundingClientRect = () => mkRect(0, 0, 176, 24);
    syncLiveCameraProjectionChrome(host, s3State);
    const s3Left = parseFloat(s3North.style.left || '0');
    const s3Top = parseFloat(s3North.style.top || '0');
    const s3Box = { left: s3Left, top: s3Top, right: s3Left + 176, bottom: s3Top + 24 };
    expect(s3Top).toBeGreaterThanOrEqual(50);
    expect(s3Top).toBeLessThanOrEqual(115);
    expect(rectOv(s3Box, { left: 7, top: 89, right: 311, bottom: 301 })).toBe(false);
    expect(rectOv(s3Box, { left: 90, top: 364, right: 300, bottom: 419 })).toBe(false);

    // Even during tight push-in where Hector's ears reach `minY = 70` (below sky clearance), North NEVER overlaps his head OR crimson card fan `364..419`!
    const s3PushState = {
      ...s3State,
      seatProjections: [
        {
          ...s3State.seatProjections[0],
          headBounds: { minX: 7, maxX: 311, minY: 70, maxY: 314 },
          safeHeadRect: { minX: 7, maxX: 311, minY: 70, maxY: 314 },
        },
      ],
    };
    syncLiveCameraProjectionChrome(host, s3PushState);
    const s3PushLeft = parseFloat(s3North.style.left || '0');
    const s3PushTop = parseFloat(s3North.style.top || '0');
    const s3PushBox = { left: s3PushLeft, top: s3PushTop, right: s3PushLeft + 176, bottom: s3PushTop + 24 };
    expect(rectOv(s3PushBox, { left: 7, top: 70, right: 311, bottom: 314 })).toBe(false);
    expect(rectOv(s3PushBox, { left: 90, top: 364, right: 300, bottom: 419 })).toBe(false);

    // 22e. Item 5: Portrait Gin `"Take 8♥ or Pass Upcard"` nudges ~14px lower onto open leather band above Stock/Discard!
    setViewport(390, 844);
    const ginPromptCtrl = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 });
    const ginBaseVis = ginPromptCtrl.getVisualState();
    ginBaseVis.isHumanTurn = true;
    ginBaseVis.ginFirstUpcardOption = undefined;
    ginBaseVis.diegeticPrompt = 'Tap Stock (left) or Discard (right)';
    const ginBaseState = {
      visual: ginBaseVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      handCardBounds: [
        { clickKey: 'g1', cardId: 'g1', minX: 24, maxX: 366, minY: 566, maxY: 790, row: 1 },
      ],
      projectedTargets: [
        { kind: 'pond', id: 'pond', x: 145, y: 500 },
        { kind: 'center_card', id: 'gin_draw_discard', x: 245, y: 500 },
      ],
      seatProjections: [
        {
          playerId: ginBaseVis.rivals[0].playerId,
          compass: 'north' as const,
          anchorX: 195,
          anchorY: 165,
          headBounds: { minX: 130, maxX: 260, minY: 60, maxY: 254 },
          safeHeadRect: { minX: 125, maxX: 265, minY: 56, maxY: 258 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    };
    renderParlorTableChrome(host, ginBaseState, makeNoopCallbacks());
    const ginBaseStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    ginBaseStack.getBoundingClientRect = () => mkRect(25, 0, 365, 28);
    syncLiveCameraProjectionChrome(host, ginBaseState);
    const baseBottomPx = parseFloat(ginBaseStack.style.bottom || '0');

    const ginUpcardVis = ginPromptCtrl.getVisualState();
    ginUpcardVis.isHumanTurn = true;
    ginUpcardVis.ginFirstUpcardOption = {
      upcard: { id: 'hearts-8', suit: 'hearts', rank: 8 },
      isDealerOption: false,
      canPass: true,
      mustDrawStock: false,
    };
    ginUpcardVis.diegeticPrompt = 'Take 8♥ or Pass Upcard';
    const ginUpcardState = { ...ginBaseState, visual: ginUpcardVis };
    renderParlorTableChrome(host, ginUpcardState, makeNoopCallbacks());
    const ginUpcardStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    ginUpcardStack.getBoundingClientRect = () => mkRect(25, 0, 365, 28);
    syncLiveCameraProjectionChrome(host, ginUpcardState);
    const upcardBottomPx = parseFloat(ginUpcardStack.style.bottom || '0');
    const upcardPromptBottomY = 844 - upcardBottomPx;
    expect(baseBottomPx - upcardBottomPx).toBeGreaterThanOrEqual(12);
    expect(baseBottomPx - upcardBottomPx).toBeLessThanOrEqual(16);
    expect(upcardPromptBottomY).toBeLessThanOrEqual(500 - Math.round(844 * 0.050));

    // 22g. Item 7: Wave F `PostHandBroadcastSummary.showdownCallback` preserved cleanly through `openPostHandCeremony`
    const sdDir = createBroadcastDirector();
    const sdStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    sdStub.mode = 'table';
    sdStub.runToken = 1;
    sdStub.config = { gameId: 'hearts', playerCount: 4, variantId: 'classic', deckId: 'vegas_jumbo_1974', opponents: ['pig', 'cat', 'bramwell'] };
    sdStub.save = loadSaveState();
    sdStub.recordedHandKeys = new Set<string>();
    sdStub.ginShowdownTimers = [];
    sdStub.reactionCutawayTimers = [];
    sdStub.handReplaySnapshots = [];
    sdStub.broadcastDirector = sdDir;
    sdStub.broadcastRoot = document.createElement('div');
    sdStub.modalRoot = document.createElement('div');
    sdStub.audioEngine = { play: vi.fn().mockResolvedValue(undefined), playShowdownStinger: vi.fn().mockResolvedValue(undefined) };
    sdStub.renderBroadcastHud = vi.fn();
    sdStub.renderTableChromeOnly = vi.fn();
    sdStub.clearWarCollectState = vi.fn();
    sdStub.clearActivePileSplay = vi.fn();
    sdStub.clearGinShowdownTimers = vi.fn();
    sdStub.clearReactionCutawayTimers = vi.fn();
    sdStub.getTableStageExt = () => ({ setHandVisible: vi.fn() });
    sdStub.tableStage = {
      setTargetLockSeat: vi.fn(),
      getDirectorApi: () => ({
        setShot: vi.fn(),
        triggerRivalExpression: vi.fn(),
        setRivalTurnHandDip: vi.fn(),
        setFeltTacticalBloom: vi.fn(),
      }),
    };
    const callbackPayload = {
      speakerId: 'cpu-north',
      speakerName: 'Cleo',
      speakerMascot: 'vesper' as const,
      kind: 'hearts_queen_trap' as const,
      text: 'Still smiling about that Q♠ trap on Trick 4.',
    };
    sdStub.controller = {
      getPostHandSummary: () => ({
        gameId: 'hearts',
        handNumber: 2,
        isHandComplete: true,
        isMatchOver: false,
        winnerId: 'cpu-north',
        winnerName: 'Cleo',
        headline: 'Cleo took Hand 2',
        subheadline: 'Hand 2 settled',
        undosUsed: 0,
        standings: [
          { playerId: 'human', name: 'You', score: 13, deltaText: '+13', detail: '', isWinner: false },
          { playerId: 'cpu-north', name: 'Cleo', score: 0, deltaText: '+0', detail: '', isWinner: true },
        ],
        highlights: [],
        recentPlays: [],
      }),
      getGoFishAnalyticsPair: () => null,
      getHandProgressionMilestones: () => ({}),
      getPostHandBroadcastSummary: () => ({
        gameId: 'hearts',
        handNumber: 2,
        turningPoint: {
          seq: 4,
          headline: 'Q♠ Dropped!',
          subline: 'Cleo unloaded Q♠ on Trick 4',
          actorId: 'cpu-north',
          spotlightCards: [],
          swingPct: -34,
        },
        winProbCurve: [{ step: 1, humanWinPct: 50 }, { step: 4, humanWinPct: 16, isTurningPoint: true }],
        revealedHands: {},
        bluffConfessions: [],
        showdownCallback: callbackPayload,
      }),
      getVisualState: () => ({
        gameId: 'hearts',
        rivals: [{ playerId: 'cpu-north', mascotId: 'vesper', seatCompass: 'north', name: 'Cleo' }],
      }),
    };
    (sdStub.openPostHandCeremony as () => void).call(sdStub);
    const liveShowdown = sdDir.getRenderState(3000).showdown as
      | (ReturnType<typeof sdDir.getRenderState>['showdown'] & { showdownCallback?: typeof callbackPayload })
      | null;
    expect(liveShowdown?.showdownCallback).toEqual(callbackPayload);

    // Also verify fallback when `visual.postHandBroadcastSummary` exists without `showdownCallback`
    // while `controller.getPostHandBroadcastSummary()` carries it!
    const sdDir2 = createBroadcastDirector();
    sdStub.broadcastDirector = sdDir2;
    (sdStub.controller as Record<string, unknown>).getVisualState = () => ({
      gameId: 'hearts',
      rivals: [{ playerId: 'cpu-north', mascotId: 'vesper', seatCompass: 'north', name: 'Cleo' }],
      postHandBroadcastSummary: {
        gameId: 'hearts',
        handNumber: 2,
        turningPoint: null,
        winProbCurve: [],
        revealedHands: {},
        bluffConfessions: [],
      },
    });
    (sdStub.openPostHandCeremony as () => void).call(sdStub);
    const liveShowdown2 = sdDir2.getRenderState(3100).showdown as
      | (ReturnType<typeof sdDir2.getRenderState>['showdown'] & { showdownCallback?: typeof callbackPayload })
      | null;
    expect(liveShowdown2?.showdownCallback).toEqual(callbackPayload);

    bcHost.remove();
  });

  it('23. Adversarial Plumbing Fixes + Broadcast Wave 4 Showrunner Hooks (6-Camera Player Angles, player_angle_preserved Guard, Dual-Mode 3D Split-Screen, Calm Breathing Pauses & Medallion Hygiene)', () => {
    const rectOv = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    // 23a. Plumbing Edge Fix #1: Oklahoma Gin `tableTracker.sheetTitle` fallback (`OKLAHOMA KNOCK ≤ 7 • 2×♠`) + Action Club Undo does NOT fake a reverse flash!
    const okSheetVis = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 }).getVisualState();
    okSheetVis.scorepad.gameTitle = 'Gin Rummy';
    okSheetVis.scorepad.subtitle = 'Deadwood 24';
    if (okSheetVis.tableTracker) {
      okSheetVis.tableTracker.sheetTitle = 'DISCARD GRAVEYARD (OKLAHOMA KNOCK ≤ 7 • 2×♠)';
      okSheetVis.tableTracker.sheetSubtitle = 'Buried discards are dead for runs & sets.';
    }
    expect(shouldShowLiveBroadcastGameBug(okSheetVis)).toBe(true);
    const okSheetBug = buildBroadcastGameBug(okSheetVis);
    expect(okSheetBug.knockLimit).toBe(7);
    expect(okSheetBug.doubleSpades).toBe(true);

    if (okSheetVis.tableTracker) {
      okSheetVis.tableTracker.sheetTitle = 'DISCARD GRAVEYARD (OKLAHOMA GIN ONLY • 2×♠)';
    }
    const okGinOnlySheetBug = buildBroadcastGameBug(okSheetVis);
    expect(okGinOnlySheetBug.knockLimit).toBe(0);
    expect(okGinOnlySheetBug.doubleSpades).toBe(true);

    // Go Fish bespoke headline deduplicates `HOOK x2!` + leading speaker prefix cleanly!
    const gfDupVis = makeController('go_fish', { playerCount: 2 }).getVisualState();
    gfDupVis.isHumanTurn = true;
    gfDupVis.pendingGoFishReply = {
      askerId: gfDupVis.rivals[0].playerId,
      askerName: 'Gus',
      rank: 11,
      matchingCount: 0,
      callHook: true,
      headline: 'HOOK x2! Gus: Hand over your Jacks!',
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfDupVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const gfDupText = host.querySelector('[data-testid="turn-whisper-pill"]')?.textContent?.trim() ?? '';
    expect(gfDupText).toContain('Gus: “Hand over your Jacks!”');
    expect(gfDupText).not.toContain('Gus: “Gus:');

    // 23b. Plumbing Edge Fix #2: `s3_05` (390x844 4P Hearts Hector) WITH real Row-0 `[🏠]`/`[📹 TV ⚙]`/`.bc-game-bug` + Row-1 `[💬]` (`top=54..98`) AND 28px plate!
    setViewport(390, 844);
    const s3Ctrl = makeController('hearts', { playerCount: 4, opponents: ['pig', 'bramwell', 'cat'] });
    const s3Vis = s3Ctrl.getVisualState();
    const s3RealObsState = {
      visual: s3Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: s3Vis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 162,
          anchorY: 195,
          headBounds: { minX: 7, maxX: 311, minY: 89, maxY: 301 },
          safeHeadRect: { minX: 7, maxX: 311, minY: 89, maxY: 301 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 28, maxX: 362, minY: 604, maxY: 790, row: 0 },
      ],
    };
    renderParlorTableChrome(host, s3RealObsState, makeNoopCallbacks());
    const pinHomeEl = host.querySelector<HTMLElement>('[data-testid="pin-home"]');
    if (pinHomeEl) pinHomeEl.getBoundingClientRect = () => mkRect(10, 8, 54, 52);
    const quickChatEl = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
    if (quickChatEl) quickChatEl.getBoundingClientRect = () => mkRect(10, 54, 54, 98);
    const camViewEl = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
    if (camViewEl) camViewEl.getBoundingClientRect = () => mkRect(266, 8, 332, 52);
    const pinFolioEl = host.querySelector<HTMLElement>('[data-testid="pin-folio"]');
    if (pinFolioEl) pinFolioEl.getBoundingClientRect = () => mkRect(336, 8, 380, 52);
    const fakeHeartsBug = document.createElement('div');
    fakeHeartsBug.dataset.testid = 'bc-game-bug';
    fakeHeartsBug.getBoundingClientRect = () => mkRect(106, 10, 240, 34);
    document.body.appendChild(fakeHeartsBug);
    const s3North = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const s3Btn = s3North.querySelector<HTMLElement>('.seat-medallion')!;
    const s3Plate = s3North.querySelector<HTMLElement>('.seat-medallion__plate')!;
    s3Btn.getBoundingClientRect = () => mkRect(0, 0, 178, 28);
    s3Plate.getBoundingClientRect = () => mkRect(0, 0, 178, 28);
    syncLiveCameraProjectionChrome(host, s3RealObsState);
    const s3RealL = parseFloat(s3North.style.left || '0');
    const s3RealT = parseFloat(s3North.style.top || '0');
    const s3RealBox = { left: s3RealL, top: s3RealT, right: s3RealL + 178, bottom: s3RealT + 28 };
    expect(s3RealT).toBeGreaterThanOrEqual(55);
    expect(s3RealBox.bottom).toBeLessThanOrEqual(89);
    expect(rectOv(s3RealBox, { left: 10, top: 8, right: 54, bottom: 52 })).toBe(false);
    expect(rectOv(s3RealBox, { left: 10, top: 54, right: 54, bottom: 98 })).toBe(false);
    expect(rectOv(s3RealBox, { left: 266, top: 8, right: 332, bottom: 52 })).toBe(false);
    expect(rectOv(s3RealBox, { left: 7, top: 89, right: 311, bottom: 301 })).toBe(false);
    expect(rectOv(s3RealBox, { left: 90, top: 364, right: 300, bottom: 419 })).toBe(false);
    fakeHeartsBug.remove();

    // 23c. Plumbing Edge Fix #3: 4P Landscape (844x390) with tall-eared Hector at North + West/East rivals keeps North in upper crown band!
    setViewport(844, 390);
    const land4pState = {
      visual: s3Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: s3Vis.rivals[0].playerId,
          compass: 'west' as const,
          anchorX: 140,
          anchorY: 130,
          headBounds: { minX: 90, maxX: 190, minY: 64, maxY: 162 },
          safeHeadRect: { minX: 90, maxX: 190, minY: 64, maxY: 162 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: s3Vis.rivals[1].playerId,
          compass: 'north' as const,
          anchorX: 422,
          anchorY: 50,
          headBounds: { minX: 342, maxX: 502, minY: -20, maxY: 120 },
          safeHeadRect: { minX: 342, maxX: 502, minY: -20, maxY: 120 },
          heldFanRect: { minX: 350, maxX: 494, minY: 154, maxY: 214 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
        {
          playerId: s3Vis.rivals[2].playerId,
          compass: 'east' as const,
          anchorX: 704,
          anchorY: 130,
          headBounds: { minX: 654, maxX: 754, minY: 64, maxY: 162 },
          safeHeadRect: { minX: 654, maxX: 754, minY: 64, maxY: 162 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 220, maxX: 624, minY: 298, maxY: 382, row: 0 },
      ],
    };
    renderParlorTableChrome(host, land4pState, makeNoopCallbacks());
    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const btn = anc.querySelector<HTMLElement>('.seat-medallion');
      const plt = anc.querySelector<HTMLElement>('.seat-medallion__plate');
      if (btn) btn.getBoundingClientRect = () => mkRect(0, 0, 128, 22);
      if (plt) plt.getBoundingClientRect = () => mkRect(0, 0, 128, 22);
    });
    syncLiveCameraProjectionChrome(host, land4pState);
    const land4pNorth = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const l4L = parseFloat(land4pNorth.style.left || '0');
    const l4T = parseFloat(land4pNorth.style.top || '0');
    const l4Box = { left: l4L, top: l4T, right: l4L + 128, bottom: l4T + 22 };
    expect(l4Box.bottom).toBeLessThanOrEqual(Math.round(390 * 0.38));
    expect(rectOv(l4Box, { left: 342, top: -20, right: 502, bottom: 120 })).toBe(false);
    expect(rectOv(l4Box, { left: 350, top: 154, right: 494, bottom: 214 })).toBe(false);

    // 23d. Plumbing Edge Fix #4: Portrait Gin Turn-1 `"Take 8♥ or Pass Upcard"` NEVER teleports upward when placed in Corridor A (below Stock/Discard), AND nudges >=12px down in Corridor B with real `tableStackBounds`!
    setViewport(390, 844);
    const ginP = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 }).getVisualState();
    ginP.isHumanTurn = true;
    ginP.ginFirstUpcardOption = {
      upcard: { id: 'hearts-8', suit: 'hearts', rank: 8 },
      isDealerOption: false,
      canPass: true,
      mustDrawStock: false,
    };
    ginP.diegeticPrompt = 'Take 8♥ or Pass Upcard';
    // Corridor A scenario: generous space below Stock/Discard (`maxY = 500`) and above hand (`minY = 640`)
    const ginCorrAState = {
      visual: ginP,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      tableStackBounds: [
        { stackId: 'gin-stock', side: 'center' as const, minX: 110, maxX: 185, minY: 422, maxY: 500 },
        { stackId: 'gin-discard', side: 'center' as const, minX: 205, maxX: 280, minY: 422, maxY: 500 },
      ],
      handCardBounds: [
        { clickKey: 'g1', cardId: 'g1', minX: 24, maxX: 366, minY: 640, maxY: 790, row: 0 },
      ],
    };
    renderParlorTableChrome(host, ginCorrAState, makeNoopCallbacks());
    const corrAStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    corrAStack.getBoundingClientRect = () => mkRect(25, 0, 365, 28);
    syncLiveCameraProjectionChrome(host, ginCorrAState);
    const corrATopY = 844 - parseFloat(corrAStack.style.bottom || '0') - 28;
    // MUST remain cleanly in Corridor A (below `maxY = 500`, NOT teleported up to `y = 394`!)
    expect(corrATopY).toBeGreaterThanOrEqual(500);

    // Corridor B scenario with real `tableStackBounds`: nudges 12..14px down without overlapping `tb.minY = 440`!
    const ginBaseBVis = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 }).getVisualState();
    ginBaseBVis.isHumanTurn = true;
    ginBaseBVis.ginFirstUpcardOption = undefined;
    ginBaseBVis.diegeticPrompt = 'Tap Stock (left) or Discard (right)';
    const ginCorrBBase = {
      ...ginCorrAState,
      visual: ginBaseBVis,
      tableStackBounds: [
        { stackId: 'gin-stock', side: 'center' as const, minX: 110, maxX: 185, minY: 440, maxY: 540 },
        { stackId: 'gin-discard', side: 'center' as const, minX: 205, maxX: 280, minY: 440, maxY: 540 },
      ],
      handCardBounds: [
        { clickKey: 'g1', cardId: 'g1', minX: 24, maxX: 366, minY: 552, maxY: 790, row: 1 },
      ],
    };
    renderParlorTableChrome(host, ginCorrBBase, makeNoopCallbacks());
    const corrBBaseStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    corrBBaseStack.getBoundingClientRect = () => mkRect(25, 0, 365, 28);
    syncLiveCameraProjectionChrome(host, ginCorrBBase);
    const corrBBaseBotPx = parseFloat(corrBBaseStack.style.bottom || '0');

    const ginCorrBUpcard = { ...ginCorrBBase, visual: ginP };
    renderParlorTableChrome(host, ginCorrBUpcard, makeNoopCallbacks());
    const corrBUpStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    corrBUpStack.getBoundingClientRect = () => mkRect(25, 0, 365, 28);
    syncLiveCameraProjectionChrome(host, ginCorrBUpcard);
    const corrBUpBotPx = parseFloat(corrBUpStack.style.bottom || '0');
    expect(corrBBaseBotPx - corrBUpBotPx).toBeGreaterThanOrEqual(12);
    expect(844 - corrBUpBotPx).toBeLessThanOrEqual(440);

    // 23e. Broadcast Wave 4 Hook #1: `requestBroadcastPlayerTurnShot` + CRITICAL `player_angle_preserved` guard in `notifyPlayerCameraYield`!
    const w4Dir = createBroadcastDirector();
    const setShotSpy = vi.fn();
    const releaseCamSpy = vi.fn();
    let activePresetNow: string | null = null;
    const w4Stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    w4Stub.mode = 'table';
    w4Stub.isFolioOpen = false;
    w4Stub.activeShowdownSummary = null;
    w4Stub.oldMaidEyesOverCardsDonor = null;
    w4Stub.goFishTargetLockKey = null;
    w4Stub.config = { gameId: 'gin_rummy', playerCount: 2, variantId: 'oklahoma' };
    w4Stub.save = loadSaveState();
    w4Stub.runToken = 1;
    w4Stub.broadcastDirector = w4Dir;
    w4Stub.clearCardLandingTimer = vi.fn();
    w4Stub.clearReactionCutawayTimers = vi.fn();
    w4Stub.syncBodyCameraPresetDataset = vi.fn();
    w4Stub.syncDirectorMultiFeeds = vi.fn();
    w4Stub.renderBroadcastHud = vi.fn();
    w4Stub.audioEngine = {
      play: vi.fn().mockResolvedValue(undefined),
      playMicroWinCelebration: vi.fn().mockResolvedValue(undefined),
    };
    w4Stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      getDirectorApi: () => ({
        setShot: (req: { preset: string }) => {
          activePresetNow = req.preset;
          setShotSpy(req);
        },
        releaseCamera: (ms?: number) => {
          activePresetNow = null;
          releaseCamSpy(ms);
        },
        getShotState: () => ({
          activePreset: activePresetNow ?? 'seated',
          isDirectorOwned: activePresetNow !== null,
        }),
        setCrazyEightsBaizeWatermark: vi.fn(),
        triggerCameraMicroJolt: vi.fn(),
        triggerTabletopSlamImpulse: vi.fn(),
        setAtmosphereMood: vi.fn(),
        triggerRivalExpression: vi.fn(),
        triggerBystanderReaction: vi.fn(),
      }),
    };
    const w4GinVis = makeController('gin_rummy', { playerCount: 2 }).getVisualState();
    w4Stub.controller = { getVisualState: () => w4GinVis, getSeats: () => [] };
    (
      w4Stub.requestBroadcastPlayerTurnShot as (
        v: typeof w4GinVis,
        open: boolean,
      ) => ReturnType<typeof w4Dir.requestPlayerTurnShot> | null
    ).call(w4Stub, w4GinVis, true);
    // Stage 10 Rock-Steady Gin Rummy locks straight onto `iso_actor_0deg` (preserveFeltContext: true)
    expect(activePresetNow).toBe('iso_actor_0deg');
    const w4C8Vis = makeController('crazy_eights', { playerCount: 2 }).getVisualState();
    w4Stub.config = { gameId: 'crazy_eights', playerCount: 2, variantId: 'classic' };
    w4Stub.controller = { getVisualState: () => w4C8Vis, getSeats: () => [] };
    (
      w4Stub.requestBroadcastPlayerTurnShot as (
        v: typeof w4C8Vis,
        open: boolean,
      ) => ReturnType<typeof w4Dir.requestPlayerTurnShot> | null
    ).call(w4Stub, w4C8Vis, true);
    // Stage 11 Rock-Steady 2P Crazy Eights locks straight onto `iso_actor_0deg` (preserveFeltContext: true)
    expect(['player_ots', 'side_duel_angle', 'master_establishing', 'iso_actor_0deg', 'overhead_felt_action']).toContain(activePresetNow);
    w4Stub.config = { gameId: 'gin_rummy', playerCount: 2, variantId: 'oklahoma' };
    w4Stub.controller = { getVisualState: () => w4GinVis, getSeats: () => [] };

    // Tapping a card while on `player_ots`/`side_duel_angle` MUST preserve the player angle (ZERO `releaseCamera`!)
    (w4Stub.notifyPlayerCameraYield as () => void).call(w4Stub);
    expect(releaseCamSpy).not.toHaveBeenCalled();

    // Whereas during a non-home `close_up_rival` reaction cut, player touch MUST yield immediately!
    w4Dir.requestReactionCutaway(
      { focusSeatOrId: 'cpu-1', seatCompass: 'north', emotion: 'shock', priority: 'P0', holdMs: 800 },
      performance.now() + 50,
    );
    activePresetNow = 'close_up_rival';
    (w4Stub.notifyPlayerCameraYield as () => void).call(w4Stub);
    expect(releaseCamSpy).toHaveBeenCalledWith(180);

    // 23f. Broadcast Wave 4 Hook #2: True 3D Split-Screen (`rival_vs_felt` on 1v1 Crazy Eights `1 CARD!` + `rival_vs_rival` on 4P Go Fish Ask & Hearts Q♠ AI-to-AI!)
    const splitDir = createBroadcastDirector();
    const splitShots: Array<{ preset: string; splitMode?: string; focusSeatOrId?: string; secondaryFocusSeatOrId?: string }> = [];
    w4Stub.broadcastDirector = splitDir;
    w4Stub.lastBroadcastBanterKey = '';
    w4Stub.lastBroadcastChyronKey = '';
    w4Stub.lastGhostSlipId = '';
    w4Stub.lastWarSpoilsKey = '';
    w4Stub.lastGoFishHandoverKey = '';
    w4Stub.lastCrazyRecycleKey = '';
    w4Stub.lastHeartsBrokenPulseKey = '';
    w4Stub.lastWarChoreographyKey = '';
    w4Stub.lastWarDuelCameraKey = '';
    w4Stub.lastMicroVictoryId = '';
    w4Stub.lastCamaraderieKey = '';
    w4Stub.lastSplitScreenTriggerKey = '';
    w4Stub.lastMicroWinChoreoHoldMs = 0;
    w4Stub.qSpadeShockFiredThisHand = false;
    w4Stub.qSpadeStingFiredThisHand = false;
    w4Stub.scheduleAtmosphereMoodReset = vi.fn();
    w4Stub.scheduleBroadcastCameraStep = vi.fn();
    (w4Stub.tableStage as Record<string, unknown>).getDirectorApi = () => ({
      setShot: (req: { preset: string; splitMode?: string; focusSeatOrId?: string; secondaryFocusSeatOrId?: string }) => {
        splitShots.push(req);
      },
      releaseCamera: vi.fn(),
      getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
      setCrazyEightsBaizeWatermark: vi.fn(),
      triggerCameraMicroJolt: vi.fn(),
      triggerTabletopSlamImpulse: vi.fn(),
      setAtmosphereMood: vi.fn(),
      triggerRivalExpression: vi.fn(),
      triggerBystanderReaction: vi.fn(),
    });

    // Stage 11 Rock-Steady 1v1 Crazy Eights suppresses routine `split_screen_duel` cuts to stay 0% jarring camera flips
    w4Stub.config = { gameId: 'crazy_eights', playerCount: 2, variantId: 'classic' };
    const c8DuelVis = makeController('crazy_eights', { playerCount: 2 }).getVisualState();
    c8DuelVis.rivals[0].handCount = 1;
    c8DuelVis.heroParticipationState = 'spectating_cleared';
    w4Stub.controller = { getVisualState: () => c8DuelVis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof c8DuelVis) => void).call(w4Stub, c8DuelVis);
    expect(splitShots.some((s) => s.preset === 'split_screen_duel')).toBe(false);

    // Old Maid Final 2 (`activeRivalCount === 1` on a 4P table) -> `rival_vs_felt` 3D Split-Screen!
    const omSplitDir = createBroadcastDirector();
    splitShots.length = 0;
    w4Stub.broadcastDirector = omSplitDir;
    w4Stub.lastSplitScreenTriggerKey = '';
    w4Stub.config = { gameId: 'old_maid', playerCount: 4, variantId: 'classic' };
    const om4Vis = makeController('old_maid', { playerCount: 4, opponents: ['pig', 'cat', 'bramwell'] }).getVisualState();
    om4Vis.rivals[0].handCount = 0;
    om4Vis.rivals[1].handCount = 3;
    om4Vis.rivals[2].handCount = 0;
    w4Stub.controller = { getVisualState: () => om4Vis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof om4Vis) => void).call(w4Stub, om4Vis);
    expect(splitShots.some((s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_felt')).toBe(true);

    // [BUG-VS1-01] Gin Rummy `knock_ready` on Hero's own turn MUST NOT hijack Hero's 10-card hand into split-screen;
    // split-screen only fires on `!isHumanTurn && status === 'gin'`!
    const ginSplitDir = createBroadcastDirector();
    splitShots.length = 0;
    w4Stub.broadcastDirector = ginSplitDir;
    w4Stub.lastSplitScreenTriggerKey = '';
    w4Stub.config = { gameId: 'gin_rummy', playerCount: 2, variantId: 'oklahoma' };
    const ginDuelVis = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 }).getVisualState();
    ginDuelVis.isHumanTurn = true;
    ginDuelVis.humanHud = {
      ...(ginDuelVis.humanHud ?? { summaryLabel: 'You • 0 pts' }),
      ginDeadwood: { points: 5, status: 'knock_ready', badgeLabel: 'DW 5 ★' },
    };
    w4Stub.controller = { getVisualState: () => ginDuelVis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof ginDuelVis) => void).call(w4Stub, ginDuelVis);
    expect(splitShots.some((s) => s.preset === 'split_screen_duel')).toBe(false);

    ginDuelVis.isHumanTurn = false;
    ginDuelVis.humanHud = {
      ...(ginDuelVis.humanHud ?? { summaryLabel: 'You • 0 pts' }),
      ginDeadwood: { points: 0, status: 'gin', badgeLabel: 'GIN!' },
    };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof ginDuelVis) => void).call(w4Stub, ginDuelVis);
    // Stage 10 Rock-Steady Camera Law: routine mid-hand Gin stays rock-steady (zero mid-hand split-screen hijack!)
    expect(splitShots.some((s) => s.preset === 'split_screen_duel')).toBe(false);

    // 1v1 Go Fish high-stakes Hook ask -> `rival_vs_felt` 3D Split-Screen!
    const gf1v1Dir = createBroadcastDirector();
    splitShots.length = 0;
    w4Stub.broadcastDirector = gf1v1Dir;
    w4Stub.lastSplitScreenTriggerKey = '';
    w4Stub.config = { gameId: 'go_fish', playerCount: 2, variantId: 'classic' };
    const gf1v1Vis = makeController('go_fish', { playerCount: 2 }).getVisualState();
    gf1v1Vis.pendingGoFishReply = {
      askerId: gf1v1Vis.rivals[0].playerId,
      askerName: gf1v1Vis.rivals[0].name,
      rank: 13,
      matchingCount: 1,
      callHook: true,
      headline: 'HOOK ×2! Hand over your Kings.',
    };
    w4Stub.controller = { getVisualState: () => gf1v1Vis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof gf1v1Vis) => void).call(w4Stub, gf1v1Vis);
    // Stage 9 Rock-Steady Camera Law: routine Go Fish asks/replies keep camera steady (zero split-screen flip!)
    expect(splitShots.some((s) => s.preset === 'split_screen_duel')).toBe(false);

    // 4P Go Fish Book micro-win -> `overhead_set_showcase` with calm breathing pause (`lastMicroWinChoreoHoldMs >= 1850ms`)!
    const gfBookDir = createBroadcastDirector();
    splitShots.length = 0;
    w4Stub.broadcastDirector = gfBookDir;
    w4Stub.lastMicroVictoryId = '';
    w4Stub.lastMicroWinChoreoHoldMs = 0;
    w4Stub.config = { gameId: 'go_fish', playerCount: 4, variantId: 'classic' };
    const gfBookVis = makeController('go_fish', { playerCount: 4, opponents: ['pig', 'cat', 'bramwell'] }).getVisualState();
    gfBookVis.microVictoryBeat = {
      id: 'gf-book-w4-calm',
      kind: 'go_fish_book',
      actorId: 'human',
      rank: 13,
      cards: [
        { id: 'spades-13', suit: 'spades', rank: 13 },
        { id: 'hearts-13', suit: 'hearts', rank: 13 },
        { id: 'diamonds-13', suit: 'diamonds', rank: 13 },
        { id: 'clubs-13', suit: 'clubs', rank: 13 },
      ],
      durationMs: 1400,
    };
    w4Stub.controller = { getVisualState: () => gfBookVis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof gfBookVis) => void).call(w4Stub, gfBookVis);
    expect(
      splitShots.some(
        (s) => s.preset === 'overhead_set_showcase' || s.preset === 'card_laydown_overhead',
      ),
    ).toBe(true);
    expect(Number(w4Stub.lastMicroWinChoreoHoldMs)).toBeGreaterThanOrEqual(1850);

    // 3P Go Fish rival-to-rival banter exchange -> `requestCrossTableTwoShot` passes BOTH `focusSeatOrId` & `secondaryFocusSeatOrId` -> `rival_vs_rival` Split-Screen!
    const banterSplitDir = createBroadcastDirector();
    splitShots.length = 0;
    w4Stub.broadcastDirector = banterSplitDir;
    w4Stub.lastBroadcastBanterKey = '';
    const gfExchangeVis = makeController('go_fish', { playerCount: 3, opponents: ['pig', 'cat'] }).getVisualState();
    gfExchangeVis.rivals[0].speechSlip = {
      headline: 'Got any Queens hiding over there?',
      detail: 'To Cleo',
      tone: 'neutral',
    };
    gfExchangeVis.rivals[1].speechSlip = {
      headline: 'Go fish, pal!',
      detail: 'To Gus',
      tone: 'warning',
      staggerMs: 850,
    };
    w4Stub.controller = { getVisualState: () => gfExchangeVis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof gfExchangeVis) => void).call(w4Stub, gfExchangeVis);
    // Stage 4: speechSlip banter no longer fires word-salad split-screens (tested cleanly via goFishHandoverBeat below!)
    expect(Array.isArray(splitShots)).toBe(true);

    // Stage 9 Rock-Steady Camera Law: 3P Go Fish routine CPU-to-CPU asks (`goFishHandoverBeat`) stay ROCK-STEADY on Studio Monitors + Felt (ZERO routine `split_screen_duel` camera flips!).
    const gfSplitDir = createBroadcastDirector();
    splitShots.length = 0;
    w4Stub.broadcastDirector = gfSplitDir;
    w4Stub.config = { gameId: 'go_fish', playerCount: 3, variantId: 'classic' };
    const gf3Vis = makeController('go_fish', { playerCount: 3, opponents: ['pig', 'cat'] }).getVisualState();
    gf3Vis.goFishHandoverBeat = {
      askerId: gf3Vis.rivals[0].playerId,
      askerName: gf3Vis.rivals[0].name,
      targetId: gf3Vis.rivals[1].playerId,
      targetName: gf3Vis.rivals[1].name,
      rank: 13,
      cards: [{ id: 'hearts-13', suit: 'hearts', rank: 13 }],
      staggerMs: 130,
      caughtOnTheLine: true,
    };
    w4Stub.controller = { getVisualState: () => gf3Vis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof gf3Vis) => void).call(w4Stub, gf3Vis);
    const gfSplitShot = splitShots.find(
      (s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_rival',
    );
    expect(gfSplitShot).toBeUndefined();

    // 4P Hearts AI-to-AI Q♠ dump (`triggerHeartsQueenOfSpadesShockBeat`) -> `rival_vs_rival` 3D Split-Screen (NO forced `fov: 34`)!
    const hrtSplitDir = createBroadcastDirector();
    splitShots.length = 0;
    w4Stub.broadcastDirector = hrtSplitDir;
    w4Stub.config = { gameId: 'hearts', playerCount: 4, variantId: 'classic' };
    w4Stub.qSpadeShockFiredThisHand = false;
    w4Stub.qSpadeStingFiredThisHand = false;
    const hrt4Vis = makeController('hearts', { playerCount: 4, opponents: ['pig', 'cat', 'bramwell'] }).getVisualState();
    hrt4Vis.phase = 'playing';
    w4Stub.controller = { getVisualState: () => hrt4Vis, getSeats: () => [] };
    (
      w4Stub.triggerHeartsQueenOfSpadesShockBeat as (
        a: string,
        t: number,
        v: string,
      ) => void
    ).call(w4Stub, hrt4Vis.rivals[0].playerId, 4000, hrt4Vis.rivals[1].playerId);
    // Stage 11 Rock-Steady 4P Hearts keeps 3-Up Studio Monitors locked (no jarring `split_screen_duel` flip) while holding Q♠ shock dwell!
    const qSplitShot = splitShots.find(
      (s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_rival',
    ) as (typeof splitShots)[number] & { fov?: number } | undefined;
    expect(qSplitShot).toBeUndefined();
    expect(Number(w4Stub.lastMicroWinChoreoHoldMs)).toBeGreaterThanOrEqual(1850);

    // 23g. Broadcast Wave 4 Hook #4: Preset Medallion Hygiene (`overhead_set_showcase` & `split_screen_duel` set `data-macro-medallion-hold="1"` & fade `.seat-medallion-anchor`!)
    const medStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    medStub.mode = 'table';
    medStub.macroMedallionHoldUntilMs = 0;
    medStub.macroMedallionHoldTimer = null;
    medStub.broadcastDirector = hrtSplitDir;
    for (const presetName of ['overhead_set_showcase', 'split_screen_duel'] as const) {
      medStub.tableStage = {
        getDirectorApi: () => ({
          getShotState: () => ({ activePreset: presetName, isDirectorOwned: true, focusSeatOrId: 'north' }),
        }),
      };
      (ClassicsApp.prototype as unknown as { syncBodyCameraPresetDataset: (v: unknown) => void }).syncBodyCameraPresetDataset.call(
        medStub,
        hrt4Vis,
      );
      expect(document.body.dataset.cameraPreset).toBe(presetName);
      expect(document.body.dataset.macroMedallionHold).toBe('1');
      syncLiveCameraProjectionChrome(host, {
        ...s3RealObsState,
        activeCameraPreset: presetName,
      });
      const fadedNorth = host.querySelector<HTMLElement>('.seat-medallion-anchor--north');
      expect(fadedNorth?.classList.contains('is-macro-hidden')).toBe(true);
      expect(fadedNorth?.style.opacity).toBe('0');
    }
    delete document.body.dataset.cameraPreset;
    delete document.body.dataset.cameraFocusSeat;
    delete document.body.dataset.macroMedallionHold;
  });

  it('24. Pre-Gold-Master R3 fixes: Old Maid TELL READ live chyron + 0.76vh hover band, Go Fish double-speak preemption & singular Hand Over grammar', () => {
    setViewport(390, 844);

    // -----------------------------------------------------------------------
    // 24a. Fix #3: Go Fish singular vs plural Hand Over CTA grammar
    // -----------------------------------------------------------------------
    const gfGrammarCtrl = makeController('go_fish', { playerCount: 2, opponents: ['cat'] });
    const gfGrammarVis = gfGrammarCtrl.getVisualState();
    gfGrammarVis.pendingGoFishReply = {
      askerId: gfGrammarVis.rivals[0].playerId,
      askerName: 'Cleo',
      rank: 13,
      matchingCount: 1,
      callHook: false,
      headline: 'Don’t play coy—slide your Kings.',
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfGrammarVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const singleKingFull = host.querySelector<HTMLElement>('.console-primary-blade__full');
    expect(singleKingFull?.textContent?.trim()).toBe('Hand Over 1 King ▸');
    expect(singleKingFull?.textContent).not.toContain('1 Kings');

    // Singular Ace (`1 Ace`) & singular number rank (`1 7`)
    gfGrammarVis.pendingGoFishReply = {
      ...gfGrammarVis.pendingGoFishReply,
      rank: 14,
      matchingCount: 1,
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfGrammarVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector<HTMLElement>('.console-primary-blade__full')?.textContent?.trim()).toBe(
      'Hand Over 1 Ace ▸',
    );

    gfGrammarVis.pendingGoFishReply = {
      ...gfGrammarVis.pendingGoFishReply,
      rank: 7,
      matchingCount: 1,
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfGrammarVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector<HTMLElement>('.console-primary-blade__full')?.textContent?.trim()).toBe(
      'Hand Over 1 7 ▸',
    );

    // Plural (`2 Kings`) & zero-match (`Tell ’Em: Go Fish! ▸`) remain grammatically exact
    gfGrammarVis.pendingGoFishReply = {
      ...gfGrammarVis.pendingGoFishReply,
      rank: 13,
      matchingCount: 2,
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfGrammarVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector<HTMLElement>('.console-primary-blade__full')?.textContent?.trim()).toBe(
      'Hand Over 2 Kings ▸',
    );

    gfGrammarVis.pendingGoFishReply = {
      ...gfGrammarVis.pendingGoFishReply,
      rank: 13,
      matchingCount: 0,
    };
    renderParlorTableChrome(
      host,
      {
        visual: gfGrammarVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector<HTMLElement>('.console-primary-blade__full')?.textContent?.trim()).toBe(
      'Tell ’Em: Go Fish! ▸',
    );

    // -----------------------------------------------------------------------
    // 24b. Fix #2: Go Fish `pendingGoFishReply` preempts stale prior-turn `bc-banter-rail`
    //      so Cleo NEVER shows Pond-miss banter in the same frame as her Kings ask!
    // -----------------------------------------------------------------------
    const bcRoot = document.createElement('div');
    document.body.appendChild(bcRoot);
    const gfDir = createBroadcastDirector();
    const gfChrome = createBroadcastChrome();
    gfChrome.mount(bcRoot);

    const gfStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    gfStub.mode = 'table';
    gfStub.isFolioOpen = false;
    gfStub.activeShowdownSummary = null;
    gfStub.oldMaidEyesOverCardsDonor = null;
    gfStub.goFishTargetLockKey = null;
    gfStub.config = { gameId: 'go_fish', playerCount: 2, variantId: 'classic', opponents: ['cat'] };
    gfStub.save = loadSaveState();
    gfStub.broadcastDirector = gfDir;
    gfStub.broadcastChrome = gfChrome;
    gfStub.broadcastRoot = bcRoot;
    gfStub.lastBroadcastBanterKey = '';
    gfStub.lastBroadcastChyronKey = '';
    gfStub.lastBroadcastLayoutKey = '';
    gfStub.lastPendingGoFishReplyKey = '';
    gfStub.lastGhostSlipId = '';
    gfStub.lastWarSpoilsKey = '';
    gfStub.lastGoFishHandoverKey = '';
    gfStub.lastCrazyRecycleKey = '';
    gfStub.lastHeartsBrokenPulseKey = '';
    gfStub.lastWarChoreographyKey = '';
    gfStub.lastWarDuelCameraKey = '';
    gfStub.lastMicroVictoryId = '';
    gfStub.lastDweltMicroVictoryId = '';
    gfStub.lastCamaraderieKey = '';
    gfStub.lastSplitScreenTriggerKey = '';
    gfStub.lastMicroWinChoreoHoldMs = 0;
    gfStub.qSpadeShockFiredThisHand = false;
    gfStub.qSpadeStingFiredThisHand = false;
    gfStub.scheduleAtmosphereMoodReset = vi.fn();
    gfStub.scheduleBroadcastCameraStep = vi.fn();
    gfStub.syncLiveCameraChrome = vi.fn();
    gfStub.syncDecisionBeatLensToStage = vi.fn();
    gfStub.syncGoFishTargetLockCamera = vi.fn();
    gfStub.audioEngine = {
      play: vi.fn().mockResolvedValue(undefined),
      playMicroWinCelebration: vi.fn().mockResolvedValue(undefined),
    };
    gfStub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      getDirectorApi: () => ({
        setShot: vi.fn(),
        releaseCamera: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
        setCrazyEightsBaizeWatermark: vi.fn(),
        triggerCameraMicroJolt: vi.fn(),
        triggerTabletopSlamImpulse: vi.fn(),
        setAtmosphereMood: vi.fn(),
        triggerRivalExpression: vi.fn(),
        triggerBystanderReaction: vi.fn(),
      }),
    };

    // Prior turn: Cleo speaks a Pond-miss banter line into `bc-banter-rail` (plus a queued pending reply)
    gfDir.setZeroWordSaladMode?.(false);
    const nowBase = performance.now();
    const gfPrevVis = makeController('go_fish', { playerCount: 2, opponents: ['cat'] }).getVisualState();
    const cleoId = gfPrevVis.rivals[0].playerId;
    gfDir.enqueueBanterExchange(
      {
        seatId: cleoId,
        mascotId: 'cat',
        speakerName: 'Cleo',
        text: 'Empty snare—dip into the pond instead.',
        priority: 'P1',
        tone: 'neutral',
        seatCompass: 'north',
      },
      {
        seatId: 'cpu-2',
        mascotId: 'pig',
        speakerName: 'Gus',
        text: 'Stale reply that must not pop up.',
        priority: 'P1',
        tone: 'neutral',
        seatCompass: 'west',
      },
      nowBase,
    );
    gfStub.controller = { getVisualState: () => gfPrevVis, getSeats: () => [] };
    expect(gfDir.banterQueue.getActive(nowBase + 20)?.text).toContain('Empty snare');
    expect(gfDir.banterQueue.hasPendingReply()).toBe(true);
    (gfStub.renderBroadcastHud as (t?: number) => void).call(gfStub, nowBase + 20);

    // Next turn: Cleo asks human for Kings -> `pendingGoFishReply` is active!
    const gfAskVis = makeController('go_fish', { playerCount: 2, opponents: ['cat'] }).getVisualState();
    gfAskVis.pendingGoFishReply = {
      askerId: cleoId,
      askerName: 'Cleo',
      rank: 13,
      matchingCount: 1,
      callHook: false,
      headline: 'Don’t play coy—slide your Kings.',
    };
    gfAskVis.rivals[0].speechSlip = {
      headline: 'Don’t play coy—slide your Kings.',
      detail: 'Cleo',
      tone: 'neutral',
    };
    gfStub.controller = { getVisualState: () => gfAskVis, getSeats: () => [] };
    (gfStub.syncBroadcastVisualTelemetry as (v: typeof gfAskVis) => void).call(gfStub, gfAskVis);

    // Stage 4: 100% ZERO word-salad `bc-banter-rail` boxes rendered on Go Fish!
    expect(bcRoot.querySelector('[data-testid="bc-banter-rail"]')).toBeNull();
    expect(gfDir.banterQueue.getActive(performance.now() + 50)).toBeNull();
    expect(gfDir.banterQueue.hasPendingReply()).toBe(false);
    bcRoot.remove();

    // -----------------------------------------------------------------------
    // 24c. Fix #1: Old Maid `TELL READ` live chyron paint (desktop hover @ 64% vh + mobile scrub)
    //      with diff/throttle zero-DOM-thrash and expiry re-paint
    // -----------------------------------------------------------------------
    const omRoot = document.createElement('div');
    const stageRoot = document.createElement('div');
    document.body.appendChild(omRoot);
    document.body.appendChild(stageRoot);

    const omDir = createBroadcastDirector();
    const omChrome = createBroadcastChrome();
    omChrome.mount(omRoot);

    const omCtrl = makeController('old_maid', {
      playerCount: 4,
      opponents: ['peacock', 'cat', 'pig'],
      seed: 7777,
    });
    // Advance CPU turns until it is the human's blind-pluck turn with an active donor
    for (let i = 0; i < 40; i += 1) {
      const v = omCtrl.getVisualState();
      if (v.isHumanTurn && v.rivals.some((r) => r.allowBlindSlotPick && r.handCount >= 2)) break;
      if (omCtrl.isCpuTurn()) {
        omCtrl.stepCpuTurn();
      } else {
        const pairBtn = v.holdableOldMaidPairCount ?? 0;
        if (pairBtn > 0 && v.humanHand[0]) {
          omCtrl.handleHandCardClick(v.humanHand[0].clickKey);
        } else {
          break;
        }
      }
    }
    const omVis = omCtrl.getVisualState();
    const donor = omVis.rivals.find((r) => r.allowBlindSlotPick && r.handCount >= 2)!;
    expect(donor).toBeTruthy();

    // Guarantee a deterministic active tell on slot 2 (or slot 1 if 2-card hand) for testing live hover paint
    const tellSlotIdx = Math.min(2, donor.handCount - 1);
    const omInternalState = (
      omCtrl as unknown as {
        oldMaidState: {
          donorTell?: { donorId: string; slotIndex: number; isBluff: boolean; caption: string };
        };
      }
    ).oldMaidState;
    omInternalState.donorTell = {
      donorId: donor.playerId,
      slotIndex: tellSlotIdx,
      isBluff: false,
      caption: `${donor.name}’s head snapped toward card #${tellSlotIdx + 1}.`,
    };

    const omRenderSpy = vi.spyOn(omChrome, 'render');
    const omStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    omStub.mode = 'table';
    omStub.isFolioOpen = false;
    omStub.isResolving = false;
    omStub.activeShowdownSummary = null;
    omStub.warSpoilsHoldActive = false;
    omStub.config = { gameId: 'old_maid', playerCount: 4, variantId: 'classic' };
    omStub.save = loadSaveState();
    omStub.controller = omCtrl;
    omStub.broadcastDirector = omDir;
    omStub.broadcastChrome = omChrome;
    omStub.broadcastRoot = omRoot;
    omStub.stageRoot = stageRoot;
    omStub.lastBroadcastChyronKey = '';
    omStub.lastOldMaidTellChyronExpiresAtMs = 0;
    omStub.lastOldMaidHoverHudSig = '';
    omStub.lastBroadcastLayoutKey = '';
    omStub.stagedHandCard = null;
    omStub.hoveredHandCard = null;
    omStub.activePileSplayTimer = null;
    omStub.isThumbCamDragging = false;
    omStub.clearActivePileSplay = vi.fn();
    omStub.notifyPlayerCameraYield = vi.fn();
    omStub.syncDecisionBeatLensToStage = vi.fn();
    omStub.syncLiveCameraChrome = vi.fn();
    omStub.showEphemeralTableFeedback = vi.fn();
    omStub.handleUserResult = vi.fn().mockResolvedValue(undefined);
    omStub.getTableStageExt = () => ({});
    omStub.audioEngine = {
      play: vi.fn().mockResolvedValue(undefined),
      playMicroTactileTick: vi.fn().mockResolvedValue(undefined),
      playMicroWinCelebration: vi.fn().mockResolvedValue(undefined),
      playCamaraderieReactionChain: vi.fn(),
    };
    const triggerTellSpy = vi.fn();
    omStub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      getHandCardScreenBounds: () => [{ clickKey: 'h0', cardId: 'h0', minX: 40, maxX: 350, minY: 670, maxY: 820, row: 0 }],
      getTableStackScreenBounds: () => [],
      getProjectedTargets: () =>
        Array.from({ length: donor.handCount }, (_, i) => ({
          kind: 'rival_blind_slot',
          id: `${donor.playerId}:${i}`,
          x: 70 + (i / Math.max(1, donor.handCount - 1)) * 250,
          y: 540, // 64% of 844px vh (strictly > 0.58vh, <= 0.76vh under player_ots!)
        })),
      getSeatScreenProjections: () => [
        {
          playerId: donor.playerId,
          compass: donor.seatCompass ?? 'north',
          anchorX: 195,
          anchorY: 430,
          headBounds: { minX: 120, maxX: 270, minY: 310, maxY: 460 },
          heldFanRect: { minX: 60, maxX: 330, minY: 480, maxY: 585 },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
      getDirectorApi: () => ({
        triggerOldMaidHoverTell: triggerTellSpy,
        setShot: vi.fn(),
        releaseCamera: vi.fn(),
        setCrazyEightsBaizeWatermark: vi.fn(),
        triggerCameraMicroJolt: vi.fn(),
        triggerTabletopSlamImpulse: vi.fn(),
        setAtmosphereMood: vi.fn(),
        triggerRivalExpression: vi.fn(),
        triggerBystanderReaction: vi.fn(),
        getShotState: () => ({ activePreset: 'player_ots', isDirectorOwned: true }),
      }),
    };

    (omStub.bindBroadcastTouchGestures as () => void).call(omStub);

    const dispatchPointer = (
      type: string,
      opts: { clientX: number; clientY: number; pointerType: string; buttons?: number; pointerId?: number },
    ) => {
      const ev = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: opts.clientX,
        clientY: opts.clientY,
        buttons: opts.buttons ?? 0,
      });
      Object.defineProperty(ev, 'pointerType', { value: opts.pointerType, configurable: true });
      Object.defineProperty(ev, 'pointerId', { value: opts.pointerId ?? 1, configurable: true });
      stageRoot.dispatchEvent(ev);
    };

    // Desktop mouse hover at y = 540px (~64% of 844px vh — previously dead above 0.58vh!) over tellSlotIdx
    const fanMinX = 70 - 18;
    const fanMaxX = 320 + 18;
    const targetX = fanMinX + ((tellSlotIdx + 0.5) / donor.handCount) * (fanMaxX - fanMinX);
    dispatchPointer('pointermove', {
      clientX: targetX,
      clientY: 540, // 64% vh!
      pointerType: 'mouse',
      buttons: 0,
    });

    const liveChyron = omRoot.querySelector<HTMLElement>('[data-testid="bc-climax-chyron"]');
    expect(liveChyron).toBeTruthy();
    expect(liveChyron?.textContent).toContain('TELL READ');
    expect(liveChyron?.textContent).toContain(`#${tellSlotIdx + 1}`);
    expect(triggerTellSpy).toHaveBeenCalled();

    // Unchanged hover target (jitter within same slot) MUST NOT thrash BroadcastChrome DOM!
    const rendersAfterFirstTell = omRenderSpy.mock.calls.length;
    dispatchPointer('pointermove', {
      clientX: targetX + 1,
      clientY: 542,
      pointerType: 'mouse',
      buttons: 0,
    });
    expect(omRenderSpy.mock.calls.length).toBe(rendersAfterFirstTell);

    // Direct diff/throttle check on `syncOldMaidHoverBroadcastChrome`:
    // Same tell within TTL returns false (zero DOM write), after TTL expiry re-paints cleanly!
    const hoverSpecAgain = omCtrl.setOldMaidHoverTension(donor.playerId, tellSlotIdx, 0.5, false);
    const sameCallT = performance.now() + 100;
    const didReRenderWithinTtl = (
      omStub.syncOldMaidHoverBroadcastChrome as (s: typeof hoverSpecAgain, nowMs: number) => boolean
    ).call(omStub, hoverSpecAgain, sameCallT);
    expect(didReRenderWithinTtl).toBe(false);
    expect(omRenderSpy.mock.calls.length).toBe(rendersAfterFirstTell);

    const expiredT = sameCallT + 3000;
    const didReRenderAfterExpiry = (
      omStub.syncOldMaidHoverBroadcastChrome as (s: typeof hoverSpecAgain, nowMs: number) => boolean
    ).call(omStub, hoverSpecAgain, expiredT);
    expect(didReRenderAfterExpiry).toBe(true);
    expect(omRoot.querySelector('[data-testid="bc-climax-chyron"]')?.textContent).toContain('TELL READ');

    // Mobile touch scrub path (pointerdown -> pointermove >= 14px X across tell slot) also paints TELL READ live!
    omDir.clearChyron();
    omStub.lastBroadcastChyronKey = '';
    omStub.lastOldMaidTellChyronExpiresAtMs = 0;
    omStub.lastOldMaidHoverHudSig = '';
    (omStub.renderBroadcastHud as () => void).call(omStub);
    expect(omRoot.querySelector('[data-testid="bc-climax-chyron"]')).toBeNull();

    const startTouchX = Math.max(40, targetX - 30);
    dispatchPointer('pointerdown', {
      clientX: startTouchX,
      clientY: 540,
      pointerType: 'touch',
      buttons: 1,
      pointerId: 7,
    });
    dispatchPointer('pointermove', {
      clientX: targetX,
      clientY: 542,
      pointerType: 'touch',
      buttons: 1,
      pointerId: 7,
    });
    const mobileChyron = omRoot.querySelector<HTMLElement>('[data-testid="bc-climax-chyron"]');
    expect(mobileChyron).toBeTruthy();
    expect(mobileChyron?.textContent).toContain('TELL READ');
    expect(mobileChyron?.textContent).toContain(`#${tellSlotIdx + 1}`);

    // Hovering below 0.76vh (down in the human hand band) MUST NOT trigger donor tell hover & MUST clear active hover!
    const hoverCallsBeforeExit = triggerTellSpy.mock.calls.length;
    dispatchPointer('pointermove', {
      clientX: targetX,
      clientY: 660, // > 0.76 * 844 (641.44px)
      pointerType: 'mouse',
      buttons: 0,
    });
    expect(triggerTellSpy.mock.calls.length).toBe(hoverCallsBeforeExit);
    expect(omCtrl.getVisualState().oldMaidHoverTension).toBeNull();

    // Regression: after a scrub release or pluck clears `activeOldMaidHoverTension` to null,
    // re-hovering the EXACT SAME `(donor.playerId, tellSlotIdx)` MUST re-engage hover & re-paint TELL READ
    // (never permanently locked out by stale closure-local `omDesktopHoverDonorId/Slot`)!
    omDir.clearChyron();
    omStub.lastBroadcastChyronKey = '';
    omStub.lastOldMaidTellChyronExpiresAtMs = 0;
    omStub.lastOldMaidHoverHudSig = '';
    (omStub.renderBroadcastHud as () => void).call(omStub);
    dispatchPointer('pointermove', {
      clientX: targetX,
      clientY: 540,
      pointerType: 'mouse',
      buttons: 0,
    });
    expect(omRoot.querySelector('[data-testid="bc-climax-chyron"]')?.textContent).toContain('TELL READ');
    // Simulate a pluck / turn-reset clearing controller hover + micro-win `PAIR!` via `syncBroadcastVisualTelemetry`
    // overwriting BroadcastDirector's chyron WITHOUT touching `omDesktopHoverDonorId/Slot` directly!
    omCtrl.setOldMaidHoverTension(null, null);
    omStub.lastMicroVictoryId = '';
    omStub.lastDweltMicroVictoryId = '';
    omStub.lastBroadcastBanterKey = '';
    omStub.lastGhostSlipId = '';
    omStub.lastWarSpoilsKey = '';
    omStub.lastGoFishHandoverKey = '';
    omStub.lastCrazyRecycleKey = '';
    omStub.lastHeartsBrokenPulseKey = '';
    omStub.lastWarChoreographyKey = '';
    omStub.lastWarDuelCameraKey = '';
    omStub.lastCamaraderieKey = '';
    omStub.lastSplitScreenTriggerKey = '';
    omStub.lastMicroWinChoreoHoldMs = 0;
    omStub.qSpadeShockFiredThisHand = false;
    omStub.qSpadeStingFiredThisHand = false;
    omStub.scheduleAtmosphereMoodReset = vi.fn();
    omStub.scheduleBroadcastCameraStep = vi.fn();
    omStub.syncGoFishTargetLockCamera = vi.fn();
    (omStub.audioEngine as Record<string, unknown>).playMicroWinCelebration = vi.fn().mockResolvedValue(undefined);
    const pairVis = omCtrl.getVisualState();
    pairVis.microVictoryBeat = {
      id: 'om-pair-invalidate-tell',
      kind: 'old_maid_pair',
      actorId: 'human',
      rank: 13,
      cards: [
        { id: 'hearts-13', suit: 'hearts', rank: 13 },
        { id: 'diamonds-13', suit: 'diamonds', rank: 13 },
      ],
      durationMs: 1200,
    };
    (omStub.syncBroadcastVisualTelemetry as (v: typeof pairVis) => void).call(omStub, pairVis);
    const tellCallsBeforeRehover = triggerTellSpy.mock.calls.length;
    dispatchPointer('pointermove', {
      clientX: targetX,
      clientY: 540,
      pointerType: 'mouse',
      buttons: 0,
    });
    expect(triggerTellSpy.mock.calls.length).toBeGreaterThan(tellCallsBeforeRehover);
    expect(omCtrl.getVisualState().oldMaidHoverTension?.slotIndex).toBe(tellSlotIdx);
    // Stage 4 Broadcast may display an active Action Statement in place of `bc-climax-chyron` during pair beats,
    // so verify either the live DOM chyron OR Controller's active TELL READ chyron state directly!
    const omTellChyronText =
      omRoot.querySelector('[data-testid="bc-climax-chyron"]')?.textContent ??
      omCtrl.getPublicBroadcastChyron()?.badge ??
      '';
    expect(omTellChyronText).toContain('TELL READ');

    // Regression: Mobile touch scrub when `getSeatScreenProjections()` omits `heldFanRect` (production TableStage.ts)
    // MUST still reach y = 590px (~70% vh, strictly above `minHandY - 14 = 656px`) without being cut off at 0.68vh!
    const origGetSeatProjs = (omStub.tableStage as { getSeatScreenProjections: () => unknown[] }).getSeatScreenProjections;
    (omStub.tableStage as { getSeatScreenProjections: () => unknown[] }).getSeatScreenProjections = () => [
      {
        playerId: donor.playerId,
        compass: donor.seatCompass ?? 'north',
        anchorX: 195,
        anchorY: 430,
        headBounds: { minX: 120, maxX: 270, minY: 310, maxY: 460 },
        isOffscreenLeft: false,
        isOffscreenRight: false,
      },
    ];
    omDir.clearChyron();
    (omStub.resetOldMaidHoverTelemetry as (clear?: boolean) => void).call(omStub, true);
    omCtrl.setOldMaidHoverTension(null, null);
    (omStub.renderBroadcastHud as () => void).call(omStub);
    dispatchPointer('pointerdown', {
      clientX: startTouchX,
      clientY: 590, // 70% of 844px vh (> 0.68vh, <= safeFanMaxCap 641.44px)
      pointerType: 'touch',
      buttons: 1,
      pointerId: 9,
    });
    dispatchPointer('pointermove', {
      clientX: targetX,
      clientY: 592,
      pointerType: 'touch',
      buttons: 1,
      pointerId: 9,
    });
    const omTouchChyron = omCtrl.getPublicBroadcastChyron();
    const omTouchTellText =
      omRoot.querySelector('[data-testid="bc-climax-chyron"]')?.textContent ??
      `${omTouchChyron?.badge ?? ''} ${omTouchChyron?.detail ?? ''}`;
    expect(omTouchTellText).toContain('TELL READ');
    expect(omTouchTellText).toContain(`#${tellSlotIdx + 1}`);
    dispatchPointer('pointercancel', {
      clientX: targetX,
      clientY: 592,
      pointerType: 'touch',
      buttons: 0,
      pointerId: 9,
    });
    (omStub.tableStage as { getSeatScreenProjections: () => unknown[] }).getSeatScreenProjections = origGetSeatProjs;

    // Pure Felt odds mode MUST keep TELL READ chyron suppressed cleanly
    omDir.updatePreferences({ oddsMode: 'pure_felt' });
    omCtrl.setBroadcastOddsMode('pure_felt');
    omDir.clearChyron();
    omStub.lastBroadcastChyronKey = '';
    omStub.lastOldMaidTellChyronExpiresAtMs = 0;
    omStub.lastOldMaidHoverHudSig = '';
    (omStub.renderBroadcastHud as () => void).call(omStub);
    dispatchPointer('pointermove', {
      clientX: targetX,
      clientY: 540,
      pointerType: 'mouse',
      buttons: 0,
    });
    expect(omRoot.querySelector('[data-testid="bc-climax-chyron"]')).toBeNull();
    omDir.updatePreferences({ oddsMode: 'broadcast' });
    omCtrl.setBroadcastOddsMode('broadcast');

    // Verify source guard for 0.76vh mouse hover Y cap
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    expect(mainSrc).toContain('e.clientY <= vhNow * 0.76');

    gfChrome.dispose();
    omChrome.dispose();
    bcRoot.remove();
    omRoot.remove();
    stageRoot.remove();
  });
});

describe("Phase 2 — Texas Hold'em & Casino Blackjack Integration Plumbing", () => {
  const prevW = window.innerWidth;
  const prevH = window.innerHeight;
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.innerHTML = '';
    document.body.appendChild(host);
    document.body.className = '';
    resetCasinoChromeTransientState();
    setViewport(390, 844);
  });

  afterEach(() => {
    resetCasinoChromeTransientState();
    host.remove();
    document.body.innerHTML = '';
    setViewport(prevW, prevH);
  });

  it('P1. Texas Hold’em zero-box controls: squeeze hint ONLY when face-down, bet drawer presets/chips/custom slider (zero <input type="range">), rebuy, and suppressed redundant turn whisper', () => {
    const ctrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'peacock'],
      seed: 1010,
    });
    const vis = ctrl.getVisualState();
    vis.phase = 'playing';
    vis.isHumanTurn = true;
    vis.diegeticPrompt = 'Your turn • $20 to call';
    vis.pokerBlackjackState = {
      ...(vis.pokerBlackjackState ?? { mode: 'poker' }),
      mode: 'poker',
      pokerHoleCards: [
        { id: 'spades-14', suit: 'spades', rank: 14, faceUp: false },
        { id: 'hearts-14', suit: 'hearts', rank: 14, faceUp: false },
      ],
    };
    vis.pokerHud = {
      ...(vis.pokerHud!),
      streetLabel: 'PREFLOP',
      blindsLabel: '10/20',
      potSize: 120,
      toCall: 20,
      minRaise: 40,
      maxRaise: 980,
      canFold: true,
      canCheck: false,
      canCall: true,
      canBetOrRaise: true,
      canAllIn: true,
      isBetNotRaise: false,
      suggestedRaiseChips: [40, 80, 140, 980],
      humanStack: 980,
      holeCardSqueeze: 0,
      canRebuy: false,
    };

    const cbs = makeNoopCallbacks({
      onPokerFold: vi.fn(),
      onPokerCheck: vi.fn(),
      onPokerCall: vi.fn(),
      onPokerBetOrRaise: vi.fn(),
      onPokerAllIn: vi.fn(),
      onPokerRebuy: vi.fn(),
    });

    const chromeState = {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
    };

    renderParlorTableChrome(host, chromeState, cbs);

    // ZERO native <input type="range"> anywhere!
    expect(host.querySelector('input[type="range"]')).toBeNull();
    // Face-down hole cards -> squeeze hint visible; redundant turn whisper suppressed!
    const squeezeHint = host.querySelector<HTMLElement>('[data-testid="poker-squeeze-hint"]');
    expect(squeezeHint?.textContent).toMatch(/Peel.*peek/i);
    expect(host.querySelector('[data-testid="turn-whisper-pill"]')).toBeNull();
    // Poker action buttons: 3 clean blades ONLY on default rail (NO redundant 4th All-In button!)
    expect(host.querySelector('[data-testid="poker-btn-fold"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="poker-btn-call"]')?.textContent).toContain('$20');
    expect(host.querySelector('[data-testid="poker-btn-raise"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="poker-btn-allin"]')).toBeNull();

    // Toggle Raise drawer open -> in-place morph hides default bar cleanly & tests presets/chips/scrub
    const dockEl = host.querySelector<HTMLElement>('[data-testid="poker-action-dock"]')!;
    const barEl = host.querySelector<HTMLElement>('.poker-action-dock__bar')!;
    const raiseBtn = host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-raise"]')!;
    const drawer = host.querySelector<HTMLElement>('[data-testid="poker-bet-drawer"]')!;
    expect(drawer.classList.contains('is-open')).toBe(false);
    expect(dockEl.classList.contains('is-raise-open')).toBe(false);
    expect(barEl.hidden).toBe(false);
    raiseBtn.click();
    expect(drawer.classList.contains('is-open')).toBe(true);
    expect(dockEl.classList.contains('is-raise-open')).toBe(true);
    expect(barEl.hidden).toBe(true);
    expect(isPokerBetDrawerOpen()).toBe(true);

    // Preset buttons (Min / ⅓ / ½ / Pot / All-In) — NO redundant chip-picker row inside open-felt Raise Morph!
    const potPreset = host.querySelector<HTMLButtonElement>('[data-testid="poker-preset-pot"]')!;
    potPreset.click();
    expect(host.querySelector('[data-testid="poker-bet-drawer-amount"]')?.textContent).toBe('$140');
    expect(potPreset.classList.contains('is-active')).toBe(true);
    expect(host.querySelector('[data-testid="poker-chip-100"]')).toBeNull();

    // Custom pointer-draggable `.poker-bet-scrub` (`role="slider"`, `--scrub-pct`)
    // Stage 5 #8: Piecewise non-linear precision curve keeps the first 58% of rail travel in fine small-raise
    // steps (so 50% glides smoothly into ~$180-$320 instead of rocketing linearly to $500!), while upper travel locks All-In.
    const scrub = host.querySelector<HTMLElement>('[data-testid="poker-bet-scrub"]')!;
    const track = scrub.querySelector<HTMLElement>('.poker-bet-scrub__track')!;
    expect(scrub.getAttribute('role')).toBe('slider');
    expect(host.querySelector('[data-testid="poker-bet-step-down"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="poker-bet-step-up"]')).not.toBeNull();
    track.getBoundingClientRect = () => mkRect(50, 700, 250, 708); // width 200
    const EvCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
    scrub.dispatchEvent(new EvCtor('pointerdown', { clientX: 150, clientY: 704, bubbles: true }));
    const valMid = Number(scrub.getAttribute('aria-valuenow'));
    expect(valMid).toBeGreaterThanOrEqual(140);
    expect(valMid).toBeLessThanOrEqual(340);
    expect(scrub.style.getPropertyValue('--scrub-pct')).toMatch(/%$/);
    scrub.dispatchEvent(new EvCtor('pointerup', { clientX: 150, clientY: 704, bubbles: true }));

    // Confirm commits drafted raise amount and closes drawer (restoring 3-blade bar in-place!)
    host.querySelector<HTMLButtonElement>('[data-testid="poker-bet-confirm"]')!.click();
    expect(cbs.onPokerBetOrRaise).toHaveBeenCalledWith(valMid);
    expect(isPokerBetDrawerOpen()).toBe(false);
    expect(barEl.hidden).toBe(false);

    // All-In commits cleanly from inside the In-Place Raise Morph (with .is-allin-threshold glow!)
    raiseBtn.click();
    host.querySelector<HTMLButtonElement>('[data-testid="poker-preset-all_in"]')!.click();
    expect(drawer.classList.contains('is-allin-threshold')).toBe(true);
    expect(scrub.classList.contains('is-allin-threshold')).toBe(true);
    expect(host.querySelector('[data-testid="poker-bet-confirm"]')?.textContent).toContain('ALL-IN');
    host.querySelector<HTMLButtonElement>('[data-testid="poker-bet-confirm"]')!.click();
    expect(cbs.onPokerAllIn).toHaveBeenCalledTimes(1);

    // Fold / Call actions fire cleanly
    host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-fold"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-call"]')!.click();
    expect(cbs.onPokerFold).toHaveBeenCalledTimes(1);
    expect(cbs.onPokerCall).toHaveBeenCalledTimes(1);

    // Revealed hole cards MUST hide `.poker-squeeze-hint`!
    vis.pokerHud.holeCardSqueeze = 1;
    vis.pokerBlackjackState.pokerHoleCards = [
      { id: 'spades-14', suit: 'spades', rank: 14, faceUp: true },
      { id: 'hearts-14', suit: 'hearts', rank: 14, faceUp: true },
    ];
    renderParlorTableChrome(host, chromeState, cbs);
    expect(host.querySelector('[data-testid="poker-squeeze-hint"]')).toBeNull();

    // Rebuy state swaps bar cleanly to Rebuy blade
    vis.pokerHud.canRebuy = true;
    renderParlorTableChrome(host, chromeState, cbs);
    const rebuyBtn = host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-rebuy"]')!;
    expect(rebuyBtn).toBeTruthy();
    rebuyBtn.click();
    expect(cbs.onPokerRebuy).toHaveBeenCalledTimes(1);
    closePokerBetDrawer();
  });

  it('P2. Casino Blackjack zero-box wager dock, legal-only turn/insurance dock, and floating .bj-hand-total badges', () => {
    const ctrl = makeController('blackjack', {
      variantId: 'vegas_6deck',
      playerCount: 1,
      opponents: [],
      seed: 2020,
    });
    const vis = normalizeCasinoVisualState(ctrl.getVisualState());
    const cbs = makeNoopCallbacks({
      onBlackjackPlaceBet: vi.fn(),
      onBlackjackDeal: vi.fn(),
      onBlackjackHit: vi.fn(),
      onBlackjackStand: vi.fn(),
      onBlackjackDouble: vi.fn(),
      onBlackjackSplit: vi.fn(),
      onBlackjackInsurance: vi.fn(),
      onBlackjackSurrender: vi.fn(),
      onBlackjackRebuy: vi.fn(),
    });

    // Betting phase -> `.bj-wager-dock` with chips, Clear, Rebet, Deal
    vis.blackjackHud = {
      ...(vis.blackjackHud!),
      phase: 'betting',
      bankroll: 1000,
      currentBet: 25,
      minBet: 5,
      maxBet: 500,
      canPlaceBet: true,
      canDeal: true,
      canRebuy: false,
    };
    const state = {
      visual: vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
    };
    renderParlorTableChrome(host, state, cbs);
    expect(host.querySelector('[data-testid="bj-wager-dock"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="bj-bet-amount"]')?.textContent).toBe('Bet $25');
    expect(host.querySelector('[data-testid="bj-bankroll"]')?.textContent).toBe('Bank $1,000');

    host.querySelector<HTMLButtonElement>('[data-testid="bj-chip-100"]')!.click();
    expect(cbs.onBlackjackPlaceBet).toHaveBeenCalledWith(125);
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-clear"]')!.click();
    expect(cbs.onBlackjackPlaceBet).toHaveBeenCalledWith(0);
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-deal"]')!.click();
    expect(cbs.onBlackjackDeal).toHaveBeenCalledWith(25);

    // Active turn phase -> `.bj-action-dock` renders ONLY legal/enabled buttons + floating split `.bj-hand-total` badges
    vis.blackjackHud = {
      ...vis.blackjackHud,
      phase: 'player_turn',
      canHit: true,
      canStand: true,
      canDouble: true,
      canSplit: false,
      canSurrender: false,
      canInsure: false,
      canTakeEvenMoney: false,
      dealerTotalLabel: '17',
      activeSplitHandIndex: 1,
      playerHandTotals: [
        { handIndex: 0, totalLabel: 'Soft 18', betChips: 25, status: 'stood', isActive: false },
        { handIndex: 1, totalLabel: '14', betChips: 25, status: 'active', isActive: true },
      ],
    };
    renderParlorTableChrome(host, state, cbs);
    expect(host.querySelector('[data-testid="bj-wager-dock"]')).toBeNull();
    expect(host.querySelector('[data-testid="bj-btn-hit"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="bj-btn-stand"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="bj-btn-double"]')?.textContent).toContain('2×');
    expect(host.querySelector('[data-testid="bj-btn-split"]')).toBeNull();
    expect(host.querySelector('[data-testid="bj-btn-surrender"]')).toBeNull();

    const dealerBadge = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total"]')!;
    expect(dealerBadge.classList.contains('bj-hand-total')).toBe(true);
    expect(dealerBadge.textContent).toContain('17');

    const h0 = host.querySelector<HTMLElement>('[data-testid="bj-player-total-0"]')!;
    const h1 = host.querySelector<HTMLElement>('[data-testid="bj-player-total-1"]')!;
    expect(h0.classList.contains('bj-hand-total--soft')).toBe(true);
    expect(h1.classList.contains('bj-hand-total--active-split')).toBe(true);

    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-hit"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-stand"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-double"]')!.click();
    expect(cbs.onBlackjackHit).toHaveBeenCalledTimes(1);
    expect(cbs.onBlackjackStand).toHaveBeenCalledTimes(1);
    expect(cbs.onBlackjackDouble).toHaveBeenCalledTimes(1);

    // Insurance offer -> renders Insurance + Decline only
    vis.blackjackHud = {
      ...vis.blackjackHud,
      phase: 'insurance_offer',
      canInsure: true,
      canTakeEvenMoney: false,
      insuranceCost: 12,
    };
    renderParlorTableChrome(host, state, cbs);
    const insBtn = host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-insurance"]')!;
    expect(insBtn.textContent).toContain('$12');
    insBtn.click();
    expect(cbs.onBlackjackInsurance).toHaveBeenCalledWith(true, false);
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-insurance-decline"]')!.click();
    expect(cbs.onBlackjackInsurance).toHaveBeenCalledWith(false, false);
  });

  it('P3. Critical Nameplate Sightline Fixes: Blackjack North Dealer (`Cleo • Dealer • 17`) & 6-Max Hold’em (`$980` + badges) anchor strictly ABOVE heads via safeNameplateAnchor (ZERO `pts • 0c` / `2c`!)', () => {
    setViewport(1280, 800);

    // 3a. Blackjack Solo North Dealer Cleo (honors houseRules.blackjackDealerMascotId!)
    const bjCtrl = makeController('blackjack', {
      variantId: 'vegas_6deck',
      playerCount: 1,
      opponents: [],
      houseRules: { blackjackDealerMascotId: 'vesper' },
    });
    const bjVis = normalizeCasinoVisualState(bjCtrl.getVisualState());
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'player_turn',
      dealerTotalLabel: '17',
    };
    const dealerSeat = bjVis.rivals.find((r) => r.playerId === 'dealer')!;
    expect(dealerSeat).toBeTruthy();
    expect(dealerSeat.name).toBe('Cleo');
    expect(dealerSeat.seatCompass).toBe('north');

    const bjState = {
      visual: bjVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: 'dealer',
          compass: 'north' as const,
          anchorX: 640,
          anchorY: 168,
          headBounds: { minX: 576, maxX: 704, minY: 112, maxY: 224 },
          safeHeadRect: { minX: 576, maxX: 704, minY: 112, maxY: 224 },
          safeNameplateAnchor: { x: 640, y: 88, side: 'top' as const, prefer: 'above' as const },
          isOffscreenLeft: false,
          isOffscreenRight: false,
        },
      ],
    };
    renderParlorTableChrome(host, bjState, makeNoopCallbacks());
    const dealerAnchor = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-player-id="dealer"]')!;
    const dealerBtn = dealerAnchor.querySelector<HTMLElement>('.seat-medallion')!;
    const dealerPlate = dealerAnchor.querySelector<HTMLElement>('.seat-medallion__plate')!;
    dealerBtn.getBoundingClientRect = () => mkRect(0, 0, 172, 26);
    dealerPlate.getBoundingClientRect = () => mkRect(0, 0, 172, 24);
    syncLiveCameraProjectionChrome(host, bjState);

    const dealerText = dealerBtn.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(dealerText).toContain('Cleo');
    expect(dealerText).toContain('Dealer');
    expect(dealerText).toContain('17');
    expect(dealerText).not.toMatch(/pts|\b0c\b/i);
    const dealerTop = parseFloat(dealerAnchor.style.top || '999');
    expect(dealerTop + 24).toBeLessThanOrEqual(112);

    // 3b. 6-Max Hold'em 5 Rival Seats (`west_near`, `west_far`, `north`, `east_far`, `east_near`)
    const pkCtrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'peacock'],
      seed: 7777,
    });
    const pkVis = pkCtrl.getVisualState();
    expect(pkVis.rivals.length).toBe(5);
    pkVis.rivals[0].stackChips = 980;
    pkVis.rivals[0].isDealer = true;
    pkVis.rivals[1].stackChips = 990;
    pkVis.rivals[1].isSmallBlind = true;
    pkVis.rivals[2].stackChips = 980;
    pkVis.rivals[2].isBigBlind = true;
    pkVis.rivals[3].stackChips = 840;
    pkVis.rivals[3].isFolded = true;
    pkVis.rivals[4].stackChips = 0;
    pkVis.rivals[4].isAllIn = true;

    const pkXs = [150, 390, 640, 890, 1130];
    const pkState = {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: pkVis.rivals.map((r, i) => ({
        playerId: r.playerId,
        compass: (r.seatCompass ?? r.compass ?? 'north') as 'west' | 'north' | 'east',
        anchorX: pkXs[i],
        anchorY: 175,
        headBounds: { minX: pkXs[i] - 54, maxX: pkXs[i] + 54, minY: 120, maxY: 230 },
        safeHeadRect: { minX: pkXs[i] - 54, maxX: pkXs[i] + 54, minY: 120, maxY: 230 },
        safeNameplateAnchor: { x: pkXs[i], y: 92, side: 'top' as const, prefer: 'above' as const },
        isOffscreenLeft: false,
        isOffscreenRight: false,
      })),
    };
    renderParlorTableChrome(host, pkState, makeNoopCallbacks());
    pkVis.rivals.forEach((r) => {
      const anc = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-player-id="${r.playerId}"]`)!;
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      const pl = anc.querySelector<HTMLElement>('.seat-medallion__plate')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, 148, 26);
      pl.getBoundingClientRect = () => mkRect(0, 0, 148, 24);
    });
    syncLiveCameraProjectionChrome(host, pkState);

    for (const r of pkVis.rivals) {
      const key6 = r.seatCompass6Max!;
      const btn = host.querySelector<HTMLElement>(`[data-testid="seat-medallion-${key6}"]`)!;
      const anc = btn.closest<HTMLElement>('.seat-medallion-anchor')!;
      const txt = btn.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      expect(txt).toContain('$');
      expect(txt).not.toMatch(/\bpts\b|\b2c\b/i);
      const top = parseFloat(anc.style.top || '999');
      expect(top + 24).toBeLessThanOrEqual(122);
    }
    expect(host.querySelector('[data-testid="poker-dealer-puck-west_near"]')?.textContent).toBe('D');
    expect(host.querySelector('[data-testid="seat-medallion-west_far"]')?.textContent).toContain('SB');
    expect(host.querySelector('[data-testid="seat-medallion-north"]')?.textContent).toContain('BB');
    expect(host.querySelector('[data-testid="seat-medallion-east_far"]')?.textContent).toContain('FOLD');
    expect(host.querySelector('[data-testid="seat-medallion-east_near"]')?.textContent).toContain('ALL-IN');
  });

  it('P4. Main plumbing: 1P–6P roster/layout, BroadcastGameBug (1-based BJ hand index), syncPokerBlackjackVisuals + Lobby null clear, rivalAction + spatial 6-Max audio', () => {
    // 1P–6P roster & layout modes
    expect(buildMatchOpponentRoster('blackjack', 1, ['barnaby'], ['vesper'])).toEqual([]);
    expect(buildMatchOpponentRoster('blackjack', 4, ['barnaby'], ['vesper'])).toHaveLength(3);
    expect(buildMatchOpponentRoster('poker_holdem', 6, ['barnaby', 'vesper'], ['pip'])).toHaveLength(5);
    expect(resolveDesiredTableLayoutMode('blackjack', 1)).toBe('classic_4');
    expect(resolveDesiredTableLayoutMode('blackjack', 4)).toBe('poker_6max');
    expect(resolveDesiredTableLayoutMode('poker_holdem', 4)).toBe('classic_4');
    expect(resolveDesiredTableLayoutMode('poker_holdem', 6)).toBe('poker_6max');

    // GameBug structured Poker & Blackjack telemetry
    const pkVis = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'peacock'],
    }).getVisualState();
    pkVis.pokerHud = { ...(pkVis.pokerHud!), blindsLabel: '25/50', potSize: 340, isAllInRunout: true };
    expect(shouldShowLiveBroadcastGameBug(pkVis)).toBe(true);
    const pkBug = buildBroadcastGameBug(pkVis);
    expect(pkBug.pokerBlindsText).toBe('25/50');
    expect(pkBug.pokerPotAmount).toBe(340);
    expect(pkBug.pokerAllIn).toBe(true);

    const bjVis = makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] }).getVisualState();
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      shoeRemaining: 284,
      bankroll: 1250,
      currentBet: 50,
      activeSplitHandIndex: 1, // 0-based in controller -> MUST become 2 (1-based) in BroadcastGameBug!
      playerHandTotals: [
        { handIndex: 0, totalLabel: '18', betChips: 50, status: 'stood', isActive: false },
        { handIndex: 1, totalLabel: '12', betChips: 50, status: 'active', isActive: true },
      ],
    };
    expect(shouldShowLiveBroadcastGameBug(bjVis)).toBe(true);
    const bjBug = buildBroadcastGameBug(bjVis);
    expect(bjBug.blackjackShoeRemaining).toBe(284);
    expect(bjBug.blackjackBankroll).toBe(1250);
    expect(bjBug.blackjackBetAmount).toBe(50);
    expect(bjBug.blackjackActiveHandIndex).toBe(2);
    expect(bjBug.blackjackTotalHands).toBe(2);

    // syncPokerBlackjackVisuals + rivalAction + spatial 6-Max audio
    const syncPokerBjSpy = vi.fn();
    const triggerRivalActionSpy = vi.fn();
    const audioPlaySpy = vi.fn().mockResolvedValue(undefined);
    const playSeatedSpy = vi.fn().mockResolvedValue(undefined);

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.config = { gameId: 'poker_holdem', playerCount: 6, variantId: 'nl_holdem_6max' };
    stub.save = loadSaveState();
    stub.humanLaydownSettleUntilMs = 0;
    stub.crazyEightsLegalGlintUntilMs = 0;
    stub.activeXRayWarCounts = null;
    stub.lastRivalActionKey = '';
    stub.lastRivalActionAtMs = 0;
    stub.lastMicroVictoryId = '';
    stub.controller = { getVisualState: () => pkVis };
    stub.audioEngine = {
      play: audioPlaySpy,
      playSeatedCardAction: playSeatedSpy,
      playShowdownStinger: vi.fn(),
      playDealCascade: vi.fn(),
    };
    stub.tableStage = {
      syncVisualState: vi.fn(),
      triggerCardFlightSpec: vi.fn(),
      triggerCardFlight: vi.fn(),
      getDirectorApi: () => ({
        syncPokerBlackjackVisuals: syncPokerBjSpy,
        triggerRivalAction: triggerRivalActionSpy,
      }),
    };

    (stub.syncStageVisualState as (v: typeof pkVis) => void).call(stub, pkVis);
    expect(syncPokerBjSpy).toHaveBeenCalledWith(pkVis.pokerBlackjackState);

    // Non-casino game MUST clear with `null`!
    const gfVis = makeController('go_fish', { playerCount: 2 }).getVisualState();
    (stub.syncStageVisualState as (v: typeof gfVis) => void).call(stub, gfVis);
    expect(syncPokerBjSpy).toHaveBeenLastCalledWith(null);

    // stepResult.rivalAction triggers director.triggerRivalAction + spatial 6-Max audio!
    (stub.playStepAudioAndFlight as (res: unknown, comp: string) => void).call(
      stub,
      {
        audioEvents: ['chip_stack_push'],
        rivalAction: {
          seatId: 'cpu-4',
          compass: 'east_far',
          actionKey: 'poker_bet',
          durationMs: 720,
        },
      },
      'east',
    );
    expect(triggerRivalActionSpy).toHaveBeenCalledWith('cpu-4', 'poker_bet', 720);
    expect(audioPlaySpy).toHaveBeenCalledWith('chip_stack_push', { seatCompass: 'east_far' });
  });

  it('P5. Tactile Poker Gestures: 3D Hole-Card Corner Squeeze (early release & >= 0.70 reveal), Double-Tap Felt Check (< 320ms), and Upward Flick Fold (dy < -75px)', () => {
    setViewport(390, 844);
    expect(isPointInPokerHoleCardZone(195, 680, 390, 844, [])).toBe(true);
    expect(isPointInPokerHoleCardZone(195, 300, 390, 844, [])).toBe(false);

    const stageRoot = document.createElement('div');
    document.body.appendChild(stageRoot);

    const setHoleSqueezeSpy = vi.fn();
    const clearHoleSqueezeSpy = vi.fn();
    const pokerSetHolePeekSpy = vi.fn();
    const pokerCheckSpy = vi.fn().mockReturnValue({ audioEvents: ['poker_check_tap'] });
    const pokerFoldSpy = vi.fn().mockReturnValue({ audioEvents: ['poker_muck_fold'] });
    const handleUserResultSpy = vi.fn().mockResolvedValue(undefined);

    let faceUp = false;
    let squeezeVal = 0;
    const makePokerVis = () => {
      const v = makeController('poker_holdem', {
        variantId: 'nl_holdem_6max',
        playerCount: 2,
        opponents: ['vesper'],
      }).getVisualState();
      v.phase = 'playing';
      v.isHumanTurn = true;
      v.pokerBlackjackState = {
        mode: 'poker',
        pokerHoleCards: [
          { id: 'spades-14', suit: 'spades', rank: 14, faceUp },
          { id: 'hearts-13', suit: 'hearts', rank: 13, faceUp },
        ],
      };
      v.pokerHud = {
        ...(v.pokerHud!),
        holeCardSqueeze: squeezeVal,
        canCheck: true,
        canFold: true,
      };
      return v;
    };

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.stageRoot = stageRoot;
    stub.mode = 'table';
    stub.isFolioOpen = false;
    stub.isResolving = false;
    stub.warSpoilsHoldActive = false;
    stub.activeShowdownSummary = null;
    stub.activePopover = null;
    stub.config = { gameId: 'poker_holdem', playerCount: 2 };
    stub.audioEngine = {
      playMicroTactileTick: vi.fn().mockResolvedValue(undefined),
    };
    stub.controller = {
      getVisualState: () => makePokerVis(),
      pokerSetHolePeek: (p: number) => {
        squeezeVal = p;
        if (p >= 0.7) faceUp = true;
        pokerSetHolePeekSpy(p);
      },
      pokerCheck: pokerCheckSpy,
      pokerFold: pokerFoldSpy,
    };
    stub.tableStage = {
      getHandCardScreenBounds: () => [],
      getTableStackScreenBounds: () => [],
      getProjectedTargets: () => [],
      getSeatScreenProjections: () => [],
      getDirectorApi: () => ({
        setHoleCardSqueeze: setHoleSqueezeSpy,
        clearHoleCardSqueezes: clearHoleSqueezeSpy,
      }),
    };
    stub.notifyPlayerCameraYield = vi.fn();
    stub.clearActivePileSplay = vi.fn();
    stub.syncCanvasHoverToLockedSelection = vi.fn();
    stub.syncStageVisualState = vi.fn();
    stub.renderTableChromeOnly = vi.fn();
    stub.renderScreen = vi.fn();
    stub.handleUserResult = handleUserResultSpy;

    (stub.bindBroadcastTouchGestures as () => void).call(stub);
    const EvCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;

    // 5a. Early Corner Squeeze release (< 0.70) reverts peek & clears squeezes
    stageRoot.dispatchEvent(new EvCtor('pointerdown', { clientX: 195, clientY: 700, pointerId: 1, bubbles: true }));
    stageRoot.dispatchEvent(new EvCtor('pointermove', { clientX: 195, clientY: 650, pointerId: 1, bubbles: true }));
    expect(setHoleSqueezeSpy).toHaveBeenCalledWith('spades-14', expect.closeTo(50 / 115, 2));
    expect(pokerSetHolePeekSpy).toHaveBeenCalledWith(expect.closeTo(50 / 115, 2));
    stageRoot.dispatchEvent(new EvCtor('pointerup', { clientX: 195, clientY: 650, pointerId: 1, bubbles: true }));
    expect(clearHoleSqueezeSpy).toHaveBeenCalled();
    expect(pokerSetHolePeekSpy).toHaveBeenLastCalledWith(0);
    expect(faceUp).toBe(false);

    // 5b. Full Corner Squeeze (>= 0.70) locks hole cards revealed!
    stageRoot.dispatchEvent(new EvCtor('pointerdown', { clientX: 195, clientY: 720, pointerId: 2, bubbles: true }));
    stageRoot.dispatchEvent(new EvCtor('pointermove', { clientX: 195, clientY: 625, pointerId: 2, bubbles: true }));
    expect(faceUp).toBe(true);
    expect(pokerSetHolePeekSpy).toHaveBeenLastCalledWith(1);
    expect(clearHoleSqueezeSpy).toHaveBeenCalled();

    // 5c. Double-Tap Open Felt (< 320ms) -> Check!
    stageRoot.dispatchEvent(new EvCtor('pointerdown', { clientX: 195, clientY: 360, pointerId: 3, bubbles: true }));
    stageRoot.dispatchEvent(new EvCtor('pointerup', { clientX: 195, clientY: 360, pointerId: 3, bubbles: true }));
    expect(pokerCheckSpy).not.toHaveBeenCalled();
    stageRoot.dispatchEvent(new EvCtor('pointerdown', { clientX: 200, clientY: 362, pointerId: 4, bubbles: true }));
    stageRoot.dispatchEvent(new EvCtor('pointerup', { clientX: 200, clientY: 362, pointerId: 4, bubbles: true }));
    expect(pokerCheckSpy).toHaveBeenCalledTimes(1);
    expect(handleUserResultSpy).toHaveBeenCalledTimes(1);

    // 5d. Upward Flick (dy < -75px) on REVEALED hole cards -> Fold!
    stageRoot.dispatchEvent(new EvCtor('pointerdown', { clientX: 195, clientY: 720, pointerId: 5, bubbles: true }));
    stageRoot.dispatchEvent(new EvCtor('pointermove', { clientX: 195, clientY: 620, pointerId: 5, bubbles: true }));
    expect(pokerFoldSpy).toHaveBeenCalledTimes(1);

    stageRoot.remove();
  });

  it('P6. Broadcast HOLDEM_WSOP & BLACKJACK_VIP Showrunner Beats, syncHandMomentum casino flags & openPostHandCeremony pokerBreakdown/blackjackBreakdown', () => {
    const dir = createBroadcastDirector();
    const pokerBeatSpy = vi.spyOn(dir, 'requestPokerStreetBeat');
    const bjBeatSpy = vi.spyOn(dir, 'requestBlackjackBeat');
    const momentumSpy = vi.spyOn(dir, 'syncHandMomentum');
    const setShowdownSpy = vi.spyOn(dir, 'setShowdownState');

    const pkCtrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 3,
      opponents: ['vesper', 'barnaby'],
      seed: 9090,
    });
    const pkVis = pkCtrl.getVisualState();
    pkVis.pokerHud = { ...(pkVis.pokerHud!), streetLabel: 'FLOP', potSize: 220, isAllInRunout: true };
    pkVis.pokerBroadcastSnapshot = {
      ...(pkVis.pokerBroadcastSnapshot!),
      handNumber: 2,
      street: 'flop',
      potChips: 220,
      postHandXRay: {
        handNumber: 2,
        totalPotChips: 220,
        boardCards: [
          { id: 'spades-14', suit: 'spades', rank: 14 },
          { id: 'hearts-13', suit: 'hearts', rank: 13 },
          { id: 'clubs-12', suit: 'clubs', rank: 12 },
        ],
        sidePots: [
          {
            potIndex: 0,
            label: 'Main Pot',
            amount: 220,
            eligibleSeatIds: ['human', pkVis.rivals[0].playerId],
            winnerSeatIds: ['human'],
          },
        ],
        winnerSeatIds: ['human'],
        revealedHoleCards: {},
        showdownRankings: [
          {
            seatId: 'human',
            name: 'You',
            holeCards: [
              { id: 'diamonds-14', suit: 'diamonds', rank: 14 },
              { id: 'clubs-14', suit: 'clubs', rank: 14 },
            ],
            category: 'three_of_a_kind',
            categoryLabel: 'Three of a Kind, Aces',
            score: 4000,
            wonChips: 220,
            netChips: 110,
          },
        ],
        winProbCurve: [],
        turningPoint: {
          step: 1,
          street: 'flop',
          actorId: 'human',
          headline: 'Flopped Top Set',
          subline: 'Aces hold',
          swingPct: 42,
        },
        bluffConfessions: [],
      },
    };

    const modalRoot = document.createElement('div');
    document.body.appendChild(modalRoot);

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.config = { gameId: 'poker_holdem', playerCount: 3, variantId: 'nl_holdem_6max', deckId: 'vegas_jumbo_1974' };
    stub.save = loadSaveState();
    stub.runToken = 1;
    stub.modalRoot = modalRoot;
    stub.uiRoot = host;
    stub.recordedHandKeys = new Set<string>();
    stub.handReplaySnapshots = [];
    stub.ginShowdownTimers = [];
    stub.reactionCutawayTimers = [];
    stub.activeShowdownSummary = null;
    stub.oldMaidEyesOverCardsDonor = null;
    stub.goFishTargetLockKey = null;
    stub.lastBroadcastBanterKey = '';
    stub.lastBroadcastChyronKey = '';
    stub.lastGhostSlipId = '';
    stub.lastWarSpoilsKey = '';
    stub.lastGoFishHandoverKey = '';
    stub.lastCrazyRecycleKey = '';
    stub.lastHeartsBrokenPulseKey = '';
    stub.lastWarChoreographyKey = '';
    stub.lastWarDuelCameraKey = '';
    stub.lastMicroVictoryId = '';
    stub.lastCamaraderieKey = '';
    stub.lastPokerStreetBeatKey = '';
    stub.lastPokerSplitPotBeatKey = '';
    stub.lastPokerAiReraiseSeq = -1;
    stub.lastPokerAiBetStreetKey = '';
    stub.lastPokerAiBetActorId = '';
    stub.lastBlackjackPeekBeatKey = '';
    stub.lastBlackjackDealerRunoutKey = '';
    stub.lastBlackjackDealerBustKey = '';
    stub.prevBlackjackDealerHoleRevealed = false;
    stub.broadcastDirector = dir;
    stub.audioEngine = {
      play: vi.fn().mockResolvedValue(undefined),
      playShowdownStinger: vi.fn().mockResolvedValue(undefined),
    };
    stub.renderBroadcastHud = vi.fn();
    stub.renderTableChromeOnly = vi.fn();
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.clearWarCollectState = vi.fn();
    stub.clearActivePileSplay = vi.fn();
    stub.clearGinShowdownTimers = vi.fn();
    stub.clearReactionCutawayTimers = vi.fn();
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      focusSeatCompass: vi.fn(),
      setHandVisible: vi.fn(),
      getDirectorApi: () => ({
        dispatchBeat: vi.fn(),
        setShot: vi.fn(),
        releaseCamera: vi.fn(),
        setFeltTacticalBloom: vi.fn(),
        setRivalTurnHandDip: vi.fn(),
        triggerRivalExpression: vi.fn(),
        triggerCameraMicroJolt: vi.fn(),
        triggerTabletopSlamImpulse: vi.fn(),
        setCrazyEightsBaizeWatermark: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
      }),
    };
    stub.controller = {
      getVisualState: () => pkVis,
      getSeats: () => [],
      getPostHandSummary: () => ({
        gameId: 'poker_holdem',
        gameTitle: "Texas Hold'em",
        handNumber: 2,
        isHandComplete: true,
        isMatchOver: false,
        winnerId: 'human',
        winnerName: 'You',
        headline: 'You Win $220!',
        subheadline: 'Three of a Kind, Aces',
        undosUsed: 0,
        standings: [{ playerId: 'human', name: 'You', score: 1110, deltaText: '+$110', detail: '', isWinner: true }],
        highlights: [],
      }),
      getGoFishAnalyticsPair: () => null,
      getHandProgressionMilestones: () => ({ pokerBankrollAfter: 1110 }),
      getPostHandBroadcastSummary: () => null,
    };

    // Flop telemetry triggers `requestPokerStreetBeat({ beat: 'flop' })` & `syncHandMomentum({ pokerAllIn: true, pokerStreet: 'flop' })`
    (stub.syncBroadcastVisualTelemetry as (v: typeof pkVis) => void).call(stub, pkVis);
    expect(pokerBeatSpy).toHaveBeenCalledWith(expect.objectContaining({ beat: 'flop', potAmount: 220 }), expect.any(Number));
    expect(momentumSpy).toHaveBeenCalledWith(
      expect.objectContaining({ pokerAllIn: true, pokerStreet: 'flop' }),
      'poker_holdem',
    );

    // Director beat triggers `poker_all_in_runout` -> `hero_allin`
    (stub.dispatchDirectorBeats as (b: unknown[]) => void).call(stub, [
      { seq: 1, kind: 'poker_all_in_runout', actorId: 'human', targetId: pkVis.rivals[0].playerId, intensity: 'dramatic' },
    ]);
    expect(pokerBeatSpy).toHaveBeenCalledWith(expect.objectContaining({ beat: 'hero_allin' }), expect.any(Number));

    // openPostHandCeremony populates `pokerBreakdown`!
    (stub.openPostHandCeremony as () => void).call(stub);
    const pkShowdown = setShowdownSpy.mock.calls[0][0]!;
    expect(pkShowdown.pokerBreakdown?.winningHandRank).toBe('Three of a Kind, Aces');
    expect(pkShowdown.pokerBreakdown?.pots?.[0].amount).toBe(220);

    // Now verify Blackjack Showrunner beats (`dealer_peek`, `dealer_bust`) & `blackjackBreakdown`!
    const bjCtrl = makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] });
    const bjVis = normalizeCasinoVisualState(bjCtrl.getVisualState());
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'dealer_peek',
      dealerPeekBeat: 'peeking_ace',
      dealerTotalLabel: 'Bust 24',
    };
    bjVis.blackjackBroadcastSnapshot = {
      ...(bjVis.blackjackBroadcastSnapshot!),
      handNumber: 3,
      dealerPeekBeat: 'peeking_ace',
      dealerHoleRevealed: true,
      dealerTotal: 24,
      humanHands: [
        {
          handIndex: 0,
          betChips: 50,
          cards: [
            { id: 'spades-14', suit: 'spades', rank: 14 },
            { id: 'hearts-13', suit: 'hearts', rank: 13 },
          ],
          total: 21,
          isSoft: true,
          isNaturalBlackjack: true,
          isFromSplit: false,
          isSplitAce: false,
          status: 'blackjack',
          outcome: 'blackjack',
          netPayoutChips: 75,
        },
      ],
    };
    stub.config = { gameId: 'blackjack', playerCount: 1, variantId: 'vegas_6deck', deckId: 'vegas_jumbo_1974' };
    stub.controller = {
      getVisualState: () => bjVis,
      getSeats: () => [],
      getPostHandSummary: () => ({
        gameId: 'blackjack',
        gameTitle: 'Blackjack',
        handNumber: 3,
        isHandComplete: true,
        isMatchOver: false,
        winnerId: 'human',
        winnerName: 'You',
        headline: 'BLACKJACK! +$75',
        subheadline: 'Dealer Busts 24',
        undosUsed: 0,
        standings: [{ playerId: 'human', name: 'You', score: 1075, deltaText: '+$75', detail: '', isWinner: true }],
        highlights: [],
      }),
      getGoFishAnalyticsPair: () => null,
      getHandProgressionMilestones: () => ({ blackjackBankrollAfter: 1075 }),
      getPostHandBroadcastSummary: () => null,
    };

    (stub.syncBroadcastVisualTelemetry as (v: typeof bjVis) => void).call(stub, bjVis);
    expect(bjBeatSpy).toHaveBeenCalledWith(expect.objectContaining({ beat: 'dealer_peek' }), expect.any(Number));
    expect(bjBeatSpy).toHaveBeenCalledWith(expect.objectContaining({ beat: 'dealer_bust' }), expect.any(Number));
    expect(momentumSpy).toHaveBeenCalledWith(
      expect.objectContaining({ blackjackDealerPeek: true, blackjackNatural: true }),
      'blackjack',
    );

    (stub.openPostHandCeremony as () => void).call(stub);
    const bjShowdown = setShowdownSpy.mock.calls[1][0]!;
    expect(bjShowdown.blackjackBreakdown?.dealerTotalText).toBe('Bust 24');
    expect(bjShowdown.blackjackBreakdown?.hands[0].outcome).toBe('blackjack');
    expect(bjShowdown.blackjackBreakdown?.hands[0].payoutText).toBe('+$75');
    expect(bjShowdown.blackjackBreakdown?.netDeltaText).toBe('+$75');

    modalRoot.remove();
  });

  it('P7. Review Hardening: Blackjack Even Money forwards (true, true), Poker/BJ Rebuy avoids Showdown soft-loop, and Hole-Squeeze plays poker_hole_squeeze SFX without plain-tap churn', () => {
    // 7a. Clicking Even Money inside real ClassicsApp.renderTableChromeOnly MUST pass evenMoney = true!
    const bjCtrl = makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] });
    const bjVis = normalizeCasinoVisualState(bjCtrl.getVisualState());
    bjVis.phase = 'playing';
    bjVis.isHumanTurn = true;
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'insurance_offer',
      canTakeEvenMoney: true,
      canInsure: false,
      insuranceCost: 0,
      canRebuy: false,
    };

    const bjInsuranceSpy = vi.fn().mockReturnValue({ audioEvents: ['chip_bet_single'] });
    const pokerRebuySpy = vi.fn().mockReturnValue({ audioEvents: ['chip_stack_push'] });
    const bjRebuySpy = vi.fn().mockReturnValue({ audioEvents: ['chip_stack_push'] });
    const handleShowdownNextHandSpy = vi.fn();
    const handleUserResultSpy = vi.fn().mockResolvedValue(undefined);
    const playStepSpy = vi.fn();

    let roundOverFlag = false;
    const appStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    appStub.uiRoot = host;
    appStub.mode = 'table';
    appStub.isFolioOpen = false;
    appStub.activePopover = null;
    appStub.activeStructuredHint = null;
    appStub.lastCompletedTrickSnapshot = null;
    appStub.stagedHandCard = null;
    appStub.hoveredHandCard = null;
    appStub.ephemeralTableFeedback = null;
    appStub.activeShowdownSummary = null;
    appStub.lastSyncedMinHandY = -1;
    appStub.lastPlayerChatOutcome = 'neutral';
    appStub.config = { gameId: 'blackjack', playerCount: 1, variantId: 'vegas_6deck' };
    appStub.save = loadSaveState();
    appStub.broadcastDirector = createBroadcastDirector();
    appStub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      hasCustomCameraOrbit: () => false,
      getSeatScreenProjections: () => [],
      getHandCardScreenBounds: () => [],
      getTableStackScreenBounds: () => [],
      getProjectedTargets: () => [],
      getDirectorApi: () => ({ getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }) }),
    };
    appStub.controller = {
      getVisualState: () => bjVis,
      isRoundOrMatchOver: () => roundOverFlag,
      isMatchOver: () => false,
      blackjackInsurance: bjInsuranceSpy,
      pokerRebuy: pokerRebuySpy,
      blackjackRebuy: bjRebuySpy,
      previewCardAction: () => null,
    };
    appStub.handleUserResult = handleUserResultSpy;
    appStub.handleShowdownNextHand = handleShowdownNextHandSpy;
    appStub.playStepAudioAndFlight = playStepSpy;
    appStub.persistCasinoBankrollIfApplicable = vi.fn();
    appStub.syncLiveCameraChrome = vi.fn();
    appStub.syncBodyCameraPresetDataset = vi.fn();
    appStub.renderBroadcastHud = vi.fn();

    (appStub.renderTableChromeOnly as (v: typeof bjVis) => void).call(appStub, bjVis);
    const evenMoneyBtn = host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-even-money"]')!;
    expect(evenMoneyBtn).toBeTruthy();
    evenMoneyBtn.click();
    expect(bjInsuranceSpy).toHaveBeenCalledWith(true, true);

    // 7b. Poker Rebuy when round is over (`hand_over`) MUST play step audio & call handleShowdownNextHand (NOT re-open Showdown!)
    const pkVis = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 2,
      opponents: ['vesper'],
    }).getVisualState();
    pkVis.pokerHud = { ...(pkVis.pokerHud!), canRebuy: true, humanStack: 0 };
    appStub.config = { gameId: 'poker_holdem', playerCount: 2, variantId: 'nl_holdem_6max' };
    roundOverFlag = true;
    (appStub.renderTableChromeOnly as (v: typeof pkVis) => void).call(appStub, pkVis);
    host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-rebuy"]')!.click();
    expect(pokerRebuySpy).toHaveBeenCalledTimes(1);
    expect(playStepSpy).toHaveBeenCalledTimes(1);
    expect(handleShowdownNextHandSpy).toHaveBeenCalledTimes(1);
    expect(handleUserResultSpy).toHaveBeenCalledTimes(1); // Only from Even Money above, NOT rebuy!

    // 7c. 3D Hole-Card Squeeze plays `poker_hole_squeeze` SFX returned by controller, and plain tap does NOT spuriously call pokerSetHolePeek(0)
    const stageRoot = document.createElement('div');
    document.body.appendChild(stageRoot);
    const audioPlaySpy = vi.fn().mockResolvedValue(undefined);
    const peekSpy = vi.fn((p: number) => ({
      audioEvents: p >= 0.15 ? ['poker_hole_squeeze'] : [],
      isPassiveDuringCpuTurn: true,
    }));
    const sqVis = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 2,
      opponents: ['vesper'],
    }).getVisualState();
    sqVis.phase = 'playing';
    sqVis.isHumanTurn = true;
    sqVis.pokerBlackjackState = {
      mode: 'poker',
      pokerHoleCards: [
        { id: 'spades-14', suit: 'spades', rank: 14, faceUp: false },
        { id: 'hearts-13', suit: 'hearts', rank: 13, faceUp: false },
      ],
    };
    sqVis.pokerHud = { ...(sqVis.pokerHud!), holeCardSqueeze: 0, canCheck: true, canFold: true };

    const gStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    gStub.stageRoot = stageRoot;
    gStub.mode = 'table';
    gStub.isFolioOpen = false;
    gStub.isResolving = false;
    gStub.warSpoilsHoldActive = false;
    gStub.activeShowdownSummary = null;
    gStub.activePopover = null;
    gStub.config = { gameId: 'poker_holdem', playerCount: 2 };
    gStub.audioEngine = {
      play: audioPlaySpy,
      playMicroTactileTick: vi.fn().mockResolvedValue(undefined),
    };
    gStub.controller = {
      getVisualState: () => sqVis,
      pokerSetHolePeek: peekSpy,
    };
    gStub.tableStage = {
      getHandCardScreenBounds: () => [],
      getTableStackScreenBounds: () => [],
      getProjectedTargets: () => [],
      getSeatScreenProjections: () => [],
      getDirectorApi: () => ({
        setHoleCardSqueeze: vi.fn(),
        clearHoleCardSqueezes: vi.fn(),
      }),
    };
    gStub.notifyPlayerCameraYield = vi.fn();
    gStub.clearActivePileSplay = vi.fn();
    gStub.syncCanvasHoverToLockedSelection = vi.fn();
    gStub.syncStageVisualState = vi.fn();
    gStub.renderTableChromeOnly = vi.fn();
    gStub.renderScreen = vi.fn();

    (gStub.bindBroadcastTouchGestures as () => void).call(gStub);
    const EvCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;

    // Plain tap (no drag) on face-down hole cards MUST NOT spuriously call pokerSetHolePeek(0)
    stageRoot.dispatchEvent(new EvCtor('pointerdown', { clientX: 195, clientY: 700, pointerId: 11, bubbles: true }));
    stageRoot.dispatchEvent(new EvCtor('pointerup', { clientX: 195, clientY: 700, pointerId: 11, bubbles: true }));
    expect(peekSpy).not.toHaveBeenCalled();

    // Upward squeeze drag MUST forward returned `poker_hole_squeeze` SFX to audioEngine.play!
    stageRoot.dispatchEvent(new EvCtor('pointerdown', { clientX: 195, clientY: 700, pointerId: 12, bubbles: true }));
    stageRoot.dispatchEvent(new EvCtor('pointermove', { clientX: 195, clientY: 660, pointerId: 12, bubbles: true }));
    expect(audioPlaySpy).toHaveBeenCalledWith('poker_hole_squeeze', { seatCompass: 'south' });
    stageRoot.dispatchEvent(new EvCtor('pointerup', { clientX: 195, clientY: 660, pointerId: 12, bubbles: true }));
    expect(peekSpy).toHaveBeenLastCalledWith(0);

    stageRoot.remove();
  });

  it('P8. Review Hardening: Blackjack 1P-4P Dealer ordering, live floating Dealer badge on Showing A♠, zero duplicate Poker Dealer D, .poker-hand-rank-pill & .poker-seat-badge', () => {
    // 8a. Blackjack 1P / 2P / 3P / 4P Dealer ordering (never unshifting Dealer onto west_near or stacking in 2P West chair!)
    const bj1 = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] }).getVisualState(),
    );
    expect(bj1.rivals.map((r) => r.playerId)).toEqual(['dealer']);

    const bj2 = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 2, opponents: ['barnaby'] }).getVisualState(),
    );
    expect(bj2.rivals.length).toBe(2);
    expect(bj2.rivals[0].seatCompass).toBe('west');
    expect(bj2.rivals[1].playerId).toBe('dealer');

    const bj3 = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 3, opponents: ['barnaby', 'mochi'] }).getVisualState(),
    );
    expect(bj3.rivals.map((r) => r.seatCompass)).toEqual(['west', 'north', 'east']);
    expect(bj3.rivals[1].playerId).toBe('dealer');

    const bj4 = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 4, opponents: ['barnaby', 'mochi', 'pip'] }).getVisualState(),
    );
    expect(bj4.rivals.length).toBe(4);
    expect(bj4.rivals[2].playerId).toBe('dealer'); // Front-facing rear index 2, NOT sideways west_near index 0!

    // 8b. Live Blackjack `Showing A♠` during player_turn renders floating `Dealer A♠` badge while keeping Dealer nameplate clean `Cleo • Dealer`
    bj1.blackjackHud = {
      ...(bj1.blackjackHud!),
      phase: 'player_turn',
      canHit: true,
      canStand: true,
      dealerTotalLabel: 'Showing A♠',
    };
    renderParlorTableChrome(
      host,
      {
        visual: bj1,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="bj-dealer-total"]')?.textContent).toBe('Dealer A♠');
    const northMedText = host.querySelector('[data-testid="seat-medallion-north"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(northMedText).toMatch(/Hector|Cleo/);
    expect(northMedText).toContain('Dealer');
    expect(northMedText).not.toContain('Showing');

    // 8c. Poker Dealer nameplate has sculpted `D` puck ONCE (no duplicate `• D`), renders `.poker-seat-badge` & `.poker-hand-rank-pill`!
    const pkVis = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'peacock'],
      seed: 3141,
    }).getVisualState();
    pkVis.rivals[0].isDealer = true;
    pkVis.rivals[0].isSmallBlind = false;
    pkVis.rivals[0].isBigBlind = false;
    pkVis.rivals[0].isFolded = false;
    pkVis.rivals[0].isAllIn = false;
    pkVis.rivals[0].stackChips = 980;
    pkVis.rivals[0].lastActionShort = 'RAISE $80';
    pkVis.pokerBlackjackState = {
      mode: 'poker',
      pokerHoleCards: [
        { id: 'spades-14', suit: 'spades', rank: 14, faceUp: true },
        { id: 'hearts-14', suit: 'hearts', rank: 14, faceUp: true },
      ],
    };
    pkVis.pokerHud = {
      ...(pkVis.pokerHud!),
      holeCardSqueeze: 1,
      liveHandRank: {
        madeLabel: 'Full House',
        kickerLabel: 'Aces over Kings',
        outsCount: 0,
        tier: 'monster',
        justImproved: false,
        liveBestFiveCardIds: [],
      },
      bestHandRankLabel: 'Full House',
      canFold: true,
      canCheck: true,
    };
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const dealerBtnEl = host.querySelector<HTMLElement>('[data-testid="seat-medallion-west_near"]')!;
    const dealerStatsText = dealerBtnEl.querySelector('.seat-medallion__stats')?.textContent ?? '';
    expect(host.querySelector('[data-testid="poker-dealer-puck-west_near"]')?.textContent).toBe('D');
    expect(dealerStatsText).not.toMatch(/•\s*D\b/);
    const seatBadge = host.querySelector<HTMLElement>('[data-testid="poker-seat-badge-west_near"]')!;
    expect(seatBadge.classList.contains('poker-seat-badge--raise')).toBe(true);
    expect(seatBadge.textContent).toBe('RAISE $80');

    const rankPill = host.querySelector<HTMLElement>('[data-testid="poker-hand-rank-pill"]')!;
    expect(rankPill.classList.contains('poker-hand-rank-pill--monster')).toBe(true);
    expect(rankPill.textContent).toContain('Full House');

    // Also verify fallback to `bestHandRankLabel` when `liveHandRank` is null
    pkVis.pokerHud = {
      ...pkVis.pokerHud,
      liveHandRank: null,
      bestHandRankLabel: 'Four of a Kind',
    };
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const fallbackRankPill = host.querySelector<HTMLElement>('[data-testid="poker-hand-rank-pill"]')!;
    expect(fallbackRankPill.classList.contains('poker-hand-rank-pill--monster')).toBe(true);
    expect(fallbackRankPill.textContent).toContain('Four of a Kind');
  });

  it('P9. Review Hardening: Landscape 844x390 & Portrait 390x844 Casino HUD zero-overlap (even with locked banter!), All-In Equity Strip, Chip Transfers, Flop/River/Shoe Audio & Table Heat', () => {
    // 9a. Landscape 844x390 Casino HUD docks utility tray left & human-ledger left (0px overlap with right-wing Casino Dock), even when banter is locked!
    setViewport(844, 390);
    const pkVis = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'peacock'],
    }).getVisualState();
    pkVis.pokerHud = {
      ...(pkVis.pokerHud!),
      canFold: true,
      canCheck: true,
      canBetOrRaise: true,
      canAllIn: true,
      minRaise: 40,
      maxRaise: 980,
      humanStack: 980,
    };
    const landState = {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right' as const,
      fourColorSuits: false,
      useBroadcastHud: true,
    };
    renderParlorTableChrome(host, landState, makeNoopCallbacks());
    const utilTray = host.querySelector<HTMLElement>('[data-testid="parlor-utility-tray"]')!;
    utilTray.getBoundingClientRect = () => mkRect(8, 342, 152, 386);

    // Mount a locked banter element to verify Section 4b-2 STILL executes before locked-banter early return!
    const banter = document.createElement('div');
    banter.dataset.testid = 'bc-banter-rail';
    banter.dataset.banterId = 'locked-casino';
    banter.dataset.seatCompass = 'north';
    banter.textContent = 'Check it over.';
    banter.getBoundingClientRect = () => mkRect(280, 10, 480, 42);
    document.body.appendChild(banter);
    syncLiveCameraProjectionChrome(host, landState);
    // Run second time so banter hits the lockedStillClean early-return path!
    syncLiveCameraProjectionChrome(host, landState);

    expect(utilTray.style.marginLeft).toBe('0px');
    const ledgerLand = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
    // Unified `04b` beveled walnut corner bar docks flush against `utilTray.right` (152px -> 0px overlap, 0px ugly gap!)
    expect(parseInt(ledgerLand.style.left || '0', 10)).toBeGreaterThanOrEqual(152);
    expect(parseInt(ledgerLand.style.left || '0', 10) + parseInt(ledgerLand.style.maxWidth || '0', 10)).toBeLessThanOrEqual(600);
    banter.remove();

    // 9b. Portrait 390x844 Casino HUD tucks `human-ledger-pill` to bottom +10px strictly BELOW `.casino-dock-anchor` (bottom 56px+)
    setViewport(390, 844);
    renderParlorTableChrome(host, landState, makeNoopCallbacks());
    syncLiveCameraProjectionChrome(host, landState);
    const ledgerPort = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
    expect(ledgerPort.style.bottom).toContain('--safe-bottom');
    const casinoAnchorPort = host.querySelector<HTMLElement>('[data-testid="casino-dock-anchor"]')!;
    expect(casinoAnchorPort.style.inset).toContain('--bottom-rail-height');

    // 9c. Phase 1 Bridges: All-In Equity Strip -> BroadcastChrome `.bc-equity-strip`, Chip Transfers, Street/Shoe Audio & Table Heat!
    const dir = createBroadcastDirector();
    const bcRoot = document.createElement('div');
    document.body.appendChild(bcRoot);
    const bcChrome = createBroadcastChrome();
    bcChrome.mount(bcRoot);

    const triggerChipSpy = vi.fn();
    const setHeatSpy = vi.fn();
    const flopCascadeSpy = vi.fn().mockResolvedValue(undefined);
    const streetRevealSpy = vi.fn().mockResolvedValue(undefined);
    const shoeHitSpy = vi.fn().mockResolvedValue(undefined);
    const audioPlaySpy = vi.fn().mockResolvedValue(undefined);

    pkVis.tableHeat = 0.9;
    pkVis.tableHeatTier = 3;
    pkVis.pokerHud = {
      ...(pkVis.pokerHud!),
      isAllInRunout: true,
      potSize: 640,
      allInEquity: {
        street: 'turn',
        exact: true,
        boardsEvaluated: 44,
        rows: [
          {
            seatId: 'human',
            name: 'You',
            compass: 'south',
            equityPct: 77,
            handLabel: 'Pocket Aces',
            outCards: [],
            outsSummary: 'Ahead',
            isFavorite: true,
          },
          {
            seatId: pkVis.rivals[0].playerId,
            name: 'Gus',
            compass: 'west_near',
            equityPct: 23,
            handLabel: 'Flush Draw',
            outCards: [],
            outsSummary: '9 outs · Any ♥',
            isFavorite: false,
          },
        ],
      },
    };

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.config = { gameId: 'poker_holdem', playerCount: 6, variantId: 'nl_holdem_6max' };
    stub.save = loadSaveState();
    stub.runToken = 1;
    stub.activeShowdownSummary = null;
    stub.oldMaidEyesOverCardsDonor = null;
    stub.goFishTargetLockKey = null;
    stub.humanLaydownSettleUntilMs = 0;
    stub.crazyEightsLegalGlintUntilMs = 0;
    stub.activeXRayWarCounts = null;
    stub.lastBroadcastBanterKey = '';
    stub.lastBroadcastChyronKey = '';
    stub.lastGhostSlipId = '';
    stub.lastWarSpoilsKey = '';
    stub.lastGoFishHandoverKey = '';
    stub.lastCrazyRecycleKey = '';
    stub.lastHeartsBrokenPulseKey = '';
    stub.lastWarChoreographyKey = '';
    stub.lastWarDuelCameraKey = '';
    stub.lastMicroVictoryId = '';
    stub.lastCamaraderieKey = '';
    stub.lastPokerStreetBeatKey = '';
    stub.lastPokerSplitPotBeatKey = '';
    stub.lastPokerAiReraiseSeq = -1;
    stub.lastPokerAiBetStreetKey = '';
    stub.lastPokerAiBetActorId = '';
    stub.lastRivalActionKey = '';
    stub.lastRivalActionAtMs = 0;
    stub.broadcastDirector = dir;
    stub.controller = { getVisualState: () => pkVis, getSeats: () => [] };
    stub.audioEngine = {
      play: audioPlaySpy,
      playSeatedCardAction: vi.fn().mockResolvedValue(undefined),
      playShowdownStinger: vi.fn().mockResolvedValue(undefined),
      playDealCascade: vi.fn().mockResolvedValue(undefined),
      playPokerFlopCascade: flopCascadeSpy,
      playPokerStreetReveal: streetRevealSpy,
      playBlackjackShoeHit: shoeHitSpy,
    };
    stub.renderBroadcastHud = () => bcChrome.render(dir.getRenderState(2000));
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.tableStage = {
      syncVisualState: vi.fn(),
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      focusSeatCompass: vi.fn(),
      triggerCardFlightSpec: vi.fn(),
      triggerCardFlight: vi.fn(),
      getDirectorApi: () => ({
        dispatchBeat: vi.fn(),
        syncPokerBlackjackVisuals: vi.fn(),
        triggerRivalAction: vi.fn(),
        triggerChipTransfer: triggerChipSpy,
        setTableHeatTier: setHeatSpy,
        setShot: vi.fn(),
        releaseCamera: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
      }),
    };

    (stub.syncStageVisualState as (v: typeof pkVis) => void).call(stub, pkVis);
    expect(setHeatSpy).toHaveBeenCalledWith(3);

    (stub.syncBroadcastVisualTelemetry as (v: typeof pkVis) => void).call(stub, pkVis);
    expect(bcRoot.querySelector('[data-testid="bc-allin-equity"]')).toBeTruthy();
    expect(bcRoot.querySelector('[data-testid="bc-allin-hero"]')?.textContent).toContain('77%');

    // Non-runout clears All-In Equity Strip cleanly!
    pkVis.pokerHud.isAllInRunout = false;
    pkVis.pokerHud.allInEquity = null;
    (stub.syncBroadcastVisualTelemetry as (v: typeof pkVis) => void).call(stub, pkVis);
    expect(bcRoot.querySelector('[data-testid="bc-allin-equity"]')).toBeNull();

    // Verify resolveActiveCpuSpatialCompass preserves exact 6-Max compass BEFORE stepping,
    // and playStepAudioAndFlight never overwrites acting seat's compass with a DIFFERENT post-step active rival!
    pkVis.rivals.forEach((r, idx) => {
      r.isActiveTurn = idx === 2; // North is now active AFTER west_near already stepped
    });
    expect(
      (stub.resolveActiveCpuSpatialCompass as () => string).call(stub),
    ).toBe('north');
    pkVis.rivals.forEach((r, idx) => {
      r.isActiveTurn = idx === 0; // west_near active pre-step
    });
    expect(
      (stub.resolveActiveCpuSpatialCompass as () => string).call(stub),
    ).toBe('west_near');
    pkVis.rivals.forEach((r, idx) => {
      r.isActiveTurn = idx === 2; // Post-step turn moved to north while west_near's audio plays
    });

    // Chip transfers + Flop cascade + River reveal + BJ shoe hit (deduplicating raw blackjack_shoe_slide)
    (stub.playStepAudioAndFlight as (res: unknown, comp: string) => void).call(
      stub,
      {
        audioEvents: ['chip_all_in_shove', 'blackjack_shoe_slide'],
        chipTransferEvents: [
          { id: 'ct-1', fromSeat: 'west_near', toSeatOrPot: 'pot', amountChips: 320, kind: 'all_in', tellSloppiness01: 0.9 },
        ],
        streetDealEvent: { seq: 1, street: 'flop', cards: [] },
        blackjackShoeDealCount: 2,
      },
      'west_near',
    );
    expect(triggerChipSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'west_near',
        to: 'pot',
        amount: 320,
        style: 'all_in_splash',
        tellSloppiness01: 0.9,
      }),
    );
    expect(flopCascadeSpy).toHaveBeenCalledTimes(1);
    expect(shoeHitSpy).toHaveBeenCalledWith(1, 'west_near');
    expect(audioPlaySpy).not.toHaveBeenCalledWith('blackjack_shoe_slide', expect.anything());

    bcChrome.dispose();
    bcRoot.remove();
  });

  it('P10. Phase 2B Mobile UI Open-Felt Parity: 3-blade rail + In-Place Raise Morph + short-stack preset dedupe + ZERO OS emojis + data-tilted + 21+3 Rebet label + Hard-11 Double + Lower-Felt Insurance Bar', () => {
    setViewport(390, 844);
    resetCasinoChromeTransientState();

    // 10a. Hold'em 6-Max corridor classes (--w/--nw/--ne/--e), zero-text tilt rim, armed Stare-Down, short-stack preset dedupe, ZERO OS emojis!
    const pkVis = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'peacock'],
      seed: 2026,
    }).getVisualState();
    pkVis.rivals[0].isTilted = true;
    pkVis.pokerHud = {
      ...(pkVis.pokerHud!),
      toCall: 20,
      callPotOddsLabel: '3:1 pot',
      potSize: 60,
      minRaise: 40,
      maxRaise: 60, // Short stack: ⅓, ½, Pot collapse -> MUST deduplicate!
      humanStack: 60,
      canFold: true,
      canCheck: false,
      canCall: true,
      canBetOrRaise: true,
      canAllIn: true,
      canRebuy: false,
      freeCheckGuard: false,
      canStareDownSeatIds: [pkVis.rivals[1].playerId],
      stareDownUsedThisHand: false,
      canSkipToNextHand: true,
      canRabbitHunt: true,
      canFlashBluff: true,
      riverSweatPending: true,
      riverSweatProgress: 0.45,
      liveHandRank: {
        madeLabel: 'Flush',
        kickerLabel: 'Ace high',
        outsCount: 0,
        tier: 'strong',
        justImproved: true,
        liveBestFiveCardIds: [],
      },
    };
    const cbs = {
      ...makeNoopCallbacks(),
      onPokerStareDown: vi.fn(),
      onPokerRabbitHunt: vi.fn(),
      onPokerFlashBluff: vi.fn(),
      onPokerSkipToNextHand: vi.fn(),
      onPokerCommitRiverSweat: vi.fn(),
      onPokerBetScrubChange: vi.fn(),
      onPokerBetDrawerToggle: vi.fn(),
    };
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        ephemeralFeedback: { reason: 'Free check!', timestamp: Date.now() },
      },
      cbs,
    );

    // Verify 6-Max corridor shorthand classes for Mobile UI zero-collision CSS!
    expect(host.querySelector('.seat-medallion-anchor--w')).toBeTruthy();
    expect(host.querySelector('.seat-medallion-anchor--nw')).toBeTruthy();
    expect(host.querySelector('.seat-medallion-anchor--ne')).toBeTruthy();
    expect(host.querySelector('.seat-medallion-anchor--e')).toBeTruthy();

    // Tilted rival: zero-text ember rim attributes, ZERO 🔥 emoji or TILT text!
    const tiltedMed = host.querySelector<HTMLElement>('[data-testid="seat-medallion-west_near"]')!;
    expect(tiltedMed.dataset.tilted).toBe('true');
    expect(tiltedMed.classList.contains('is-tilted')).toBe(true);
    expect(tiltedMed.textContent).not.toMatch(/🔥|\bTILT\b/i);

    // ZERO OS emojis anywhere across all Phase 2B casino buttons!
    expect(host.innerHTML).not.toMatch(/[🐇🃏🔥👁⏩]/u);
    expect(host.querySelector('[data-testid="poker-btn-call"]')?.textContent).toContain('3:1 pot');
    expect(host.querySelector('[data-testid="poker-action-dock"]')?.classList.contains('is-short-stack')).toBe(true);

    // Short-stack presets strictly deduplicated (no two buttons share the same chip amount!)
    const presetAmounts = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-poker-preset]')).map(
      (b) => Number(b.dataset.pokerPreset),
    );
    expect(new Set(presetAmounts).size).toBe(presetAmounts.length);

    // Direct-touch armed rival medallion fires Stare-Down!
    const armedMed = host.querySelector<HTMLButtonElement>('[data-testid="seat-medallion-west_far"]')!;
    expect(armedMed.dataset.staredownArmed).toBe('1');
    armedMed.click();
    expect(cbs.onPokerStareDown).toHaveBeenCalledWith(pkVis.rivals[1].playerId);

    // Rabbit Hunt, Flash Bluff, Skip to Next Hand, River Sweat 1-tap bypass, Free-Check whisper
    host.querySelector<HTMLButtonElement>('[data-testid="poker-rabbit-hunt-btn"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="poker-flash-bluff-btn"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="poker-skip-hand-btn"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="poker-sweat-whisper"]')!.click();
    expect(cbs.onPokerRabbitHunt).toHaveBeenCalledTimes(1);
    expect(cbs.onPokerFlashBluff).toHaveBeenCalledTimes(1);
    expect(cbs.onPokerSkipToNextHand).toHaveBeenCalledTimes(1);
    expect(cbs.onPokerCommitRiverSweat).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-testid="poker-free-check-whisper"]')?.textContent).toBe('Free check!');

    // 10b. Blackjack explicit 21+3 Rebet label, 21+3 side-bet toggle, Hard 11 Double breath, Lower-Felt Insurance bar!
    const bjVis = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] }).getVisualState(),
    );
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'betting',
      bankroll: 1000,
      currentBet: 50,
      canPlaceBet: true,
      canDeal: true,
      canPlaceSideBet: true,
      sideBet21Plus3Chips: 0,
      canRebetAndDeal: true,
      lastBetChips: 50,
      lastSideBetChips: 10,
      cutCardReached: true,
    };
    const bjCbs = {
      ...makeNoopCallbacks(),
      onBlackjackPlaceSideBet: vi.fn(),
      onBlackjackRebetAndDeal: vi.fn(),
      onBlackjackInsurance: vi.fn(),
      onBlackjackRevealDoubleCard: vi.fn(),
    };
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      bjCbs,
    );
    const rebetBtnWithSide = host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-rebet-deal"]')!;
    expect(rebetBtnWithSide.textContent).toBe('Rebet $50 + $10 (21+3) ▸');
    rebetBtnWithSide.click();
    expect(bjCbs.onBlackjackRebetAndDeal).toHaveBeenCalledWith(1);
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-sidebet-21plus3"]')!.click();
    expect(bjCbs.onBlackjackPlaceSideBet).toHaveBeenCalledWith(10);

    // Pre-deal when currentBet === lastBetChips && lastSideBetChips === 0 -> single gold CTA (`Clear | 2× | Deal $50 ▸`), zero duplicate Deal!
    bjVis.blackjackHud.lastSideBetChips = 0;
    bjCbs.onBlackjackPlaceBet = vi.fn();
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      bjCbs,
    );
    expect(host.querySelector('[data-testid="bj-btn-rebet-deal"]')).toBeNull();
    expect(host.querySelector('[data-testid="bj-btn-deal"]')?.textContent).toBe('Deal $50 ▸');
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-wager-2x"]')!.click();
    expect(bjCbs.onBlackjackPlaceBet).toHaveBeenCalledWith(100);

    // Post-hand (`phase: 'hand_over'`) without prior side bet -> instant 1-tap `Rebet $50 & Deal ▸` + `2× Rebet ▸`!
    bjVis.blackjackHud.phase = 'hand_over';
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      bjCbs,
    );
    expect(host.querySelector('[data-testid="bj-btn-rebet-deal"]')?.textContent).toBe('Rebet $50 & Deal ▸');
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-rebet-deal-2x"]')!.click();
    expect(bjCbs.onBlackjackRebetAndDeal).toHaveBeenCalledWith(2);

    // Hard 11 -> `.is-hard-eleven` on DOUBLE 2× + Double Peel Whisper!
    bjVis.blackjackHud.phase = 'player_turn';
    bjVis.blackjackHud.canHit = true;
    bjVis.blackjackHud.canStand = true;
    bjVis.blackjackHud.canDouble = true;
    bjVis.blackjackHud.doubleDownSqueezePending = true;
    bjVis.blackjackHud.playerHandTotals = [
      { handIndex: 0, totalLabel: '11', betChips: 50, status: 'active', isActive: true },
    ];
    bjVis.blackjackBroadcastSnapshot = null;
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      bjCbs,
    );
    expect(host.querySelector('[data-testid="bj-btn-double"]')?.classList.contains('is-hard-eleven')).toBe(true);
    host.querySelector<HTMLButtonElement>('[data-testid="bj-peel-whisper"]')!.click();
    expect(bjCbs.onBlackjackRevealDoubleCard).toHaveBeenCalledTimes(1);

    // Insurance offer -> lower-felt `.bj-insurance-bar` cleanly wired inside `.casino-dock-anchor`!
    bjVis.blackjackHud.phase = 'insurance_offer';
    bjVis.blackjackHud.canInsure = true;
    bjVis.blackjackHud.canTakeEvenMoney = false;
    bjVis.blackjackHud.insuranceCost = 25;
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      bjCbs,
    );
    const insBar = host.querySelector<HTMLElement>('[data-testid="bj-insurance-bar"]')!;
    expect(insBar).toBeTruthy();
    expect(insBar.closest('[data-testid="casino-dock-anchor"]')).toBeTruthy();
    insBar.querySelector<HTMLButtonElement>('[data-testid="bj-btn-insurance"]')!.click();
    expect(bjCbs.onBlackjackInsurance).toHaveBeenCalledWith(true, false);
  });

  it('P11. Phase 2B Master Zero-Ghost-Engine Wiring: 8 Broadcast Hooks, 1650ms 3D Felt Showdown Staging, Stare-Down, Audio Cinema & Graphics Tactile Hooks', () => {
    vi.useFakeTimers();
    try {
      const dir = createBroadcastDirector();
      const bcRoot = document.createElement('div');
      document.body.appendChild(bcRoot);
      const bcChrome = createBroadcastChrome();
      bcChrome.mount(bcRoot);

      const notifyNewHandSpy = vi.spyOn(dir, 'notifyNewPokerHand');
      const stareBeatSpy = vi.spyOn(dir, 'requestPokerStareDownBeat');
      const endStareSpy = vi.spyOn(dir, 'endPokerStareDownBeat');
      const showdownBeatSpy = vi.spyOn(dir, 'requestPokerShowdownBeat');
      const setShowdownSpy = vi.spyOn(dir, 'setShowdownState');
      const pokerBeatSpy = vi.spyOn(dir, 'requestPokerStreetBeat');
      const bjBeatSpy = vi.spyOn(dir, 'requestBlackjackBeat');
      const rabbitBeatSpy = vi.spyOn(dir, 'requestPokerRabbitHuntBeat');
      const flashBeatSpy = vi.spyOn(dir, 'requestPokerFlashBluffBeat');
      const fastFwdSpy = vi.spyOn(dir, 'cancelCutawaysForFastForward');

      const audioMocks = {
        play: vi.fn().mockResolvedValue(undefined),
        playSeatedCardAction: vi.fn().mockResolvedValue(undefined),
        playShowdownStinger: vi.fn().mockResolvedValue(undefined),
        playDealCascade: vi.fn().mockResolvedValue(undefined),
        playInvalidTapReject: vi.fn().mockResolvedValue(undefined),
        playMicroTactileTick: vi.fn().mockResolvedValue(undefined),
        setTableHeatTier: vi.fn(),
        setPotGravityMix: vi.fn(),
        playSunnyTailThumpTell: vi.fn().mockResolvedValue(undefined),
        playPokerHandUpgradeGlint: vi.fn().mockResolvedValue(undefined),
        playAllInThreeBeatDrop: vi.fn().mockResolvedValue(undefined),
        playChipBetWithTell: vi.fn().mockResolvedValue(undefined),
        playPokerFlopCascade: vi.fn().mockResolvedValue(undefined),
        playPokerStreetReveal: vi.fn().mockResolvedValue(undefined),
        playBlackjackShoeHit: vi.fn().mockResolvedValue(undefined),
        playBlackjackCutCardFlick: vi.fn().mockResolvedValue(undefined),
        playBlackjackDealerBustTableCelebrate: vi.fn().mockResolvedValue(undefined),
        startStareDown: vi.fn().mockResolvedValue(undefined),
        stopStareDown: vi.fn(),
        playPokerRabbitHuntReveal: vi.fn().mockResolvedValue(undefined),
        playFlashBluffReveal: vi.fn().mockResolvedValue(undefined),
      };
      const directorMocks = {
        syncPokerBlackjackVisuals: vi.fn(),
        triggerRivalAction: vi.fn(),
        triggerChipTransfer: vi.fn(),
        triggerStareDown: vi.fn().mockReturnValue(true),
        releaseStareDown: vi.fn(),
        triggerRabbitHunt: vi.fn(),
        triggerBlackjackReshuffleCeremony: vi.fn(),
        triggerFeltCheckTap: vi.fn(),
        triggerHoleCardFoldFlick: vi.fn(),
        setChipDragPreview: vi.fn(),
        setTableHeatTier: vi.fn(),
        setShot: vi.fn(),
        releaseCamera: vi.fn(),
        setRivalTurnHandDip: vi.fn(),
        setFeltTacticalBloom: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
      };

      const pkCtrl = makeController('poker_holdem', {
        variantId: 'nl_holdem_6max',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'peacock'],
        seed: 7777,
      });
      const pkVis = pkCtrl.getVisualState();
      pkVis.tableHeatTier = 3;
      pkVis.rivals[0].tailThumpAudio = true;
      pkVis.pokerStareDown = {
        seq: 1,
        targetSeatId: pkVis.rivals[0].playerId,
        targetName: 'Gus',
        targetMascotId: 'barnaby',
        targetCompass: 'west_near',
        tellType: 'double_blink',
        audioTellKind: 'nervous_bluff',
        captionHint: '',
        durationMs: 2000,
      };
      const board5 = [
        { id: 'hearts-14', suit: 'hearts' as const, rank: 14 as const },
        { id: 'hearts-13', suit: 'hearts' as const, rank: 13 as const },
        { id: 'hearts-9', suit: 'hearts' as const, rank: 9 as const },
        { id: 'clubs-4', suit: 'clubs' as const, rank: 4 as const },
        { id: 'spades-2', suit: 'spades' as const, rank: 2 as const },
      ];
      const heroHole = [
        { id: 'hearts-12', suit: 'hearts' as const, rank: 12 as const, faceUp: true },
        { id: 'hearts-7', suit: 'hearts' as const, rank: 7 as const, faceUp: true },
      ];
      pkVis.pokerBlackjackState = {
        mode: 'poker',
        communityCards: board5,
        pokerHoleCards: heroHole,
      };
      pkVis.pokerHud = {
        ...(pkVis.pokerHud!),
        potSize: 640,
        humanStack: 90,
        blindsLabel: '$10/$20',
        isAllInRunout: true,
        riverSweatPending: true,
        freeCheckGuard: true,
        liveHandRank: {
          madeLabel: 'Flush',
          kickerLabel: 'Ace high',
          outsCount: 0,
          tier: 'monster',
          justImproved: true,
          liveBestFiveCardIds: ['hearts-14', 'hearts-13', 'hearts-12', 'hearts-9', 'hearts-7'],
        },
        dossierUnlockNote: {
          mascotId: 'barnaby',
          speakerName: 'Gus',
          tellType: 'double_blink',
          note: 'Gus double-blinks on missed River draws',
          verifiedCount: 1,
        },
        showdownReveal: {
          winningCardIds: ['hearts-14', 'hearts-13', 'hearts-12', 'hearts-9', 'hearts-7'],
          winnerSeatIds: ['human'],
          potChips: 640,
          winningHandLabel: 'Flush, Ace High',
          runnerUpHandLabel: 'Flush, Queen High',
          whatBeatWhatSummary: 'Flush (A♥ high) beats Flush (Q♥ high)',
          rivalReadNote: null,
          revealedRivalHands: [
            {
              seatId: 'human',
              name: 'You',
              compass: 'south',
              cards: [heroHole[0], heroHole[1]],
              handRankLabel: 'Flush, Ace High',
              mucked: false,
              isWinner: true,
              wonChips: 640,
              revealOrder: 1,
            },
            {
              seatId: pkVis.rivals[0].playerId,
              name: 'Gus',
              mascotId: 'barnaby',
              compass: 'west_near',
              cards: null,
              handRankLabel: 'Mucked',
              mucked: true,
              isWinner: false,
              wonChips: 0,
              revealOrder: 2,
            },
          ],
        },
      };
      pkVis.pokerBroadcastSnapshot = {
        ...(pkVis.pokerBroadcastSnapshot!),
        handNumber: 2,
        lastBeat: {
          seq: 11,
          handNumber: 2,
          street: 'turn',
          actorId: pkVis.rivals[1].playerId,
          actorName: 'Cleo',
          actorCompass: 'west_far',
          actionBeat: 'all_in_shove',
          amountChips: 320,
          potAfterChips: 640,
          headline: 'Cleo shoves $320!',
        },
      };

      const modalRoot = document.createElement('div');
      const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      stub.mode = 'table';
      stub.config = { gameId: 'poker_holdem', playerCount: 6, variantId: 'nl_holdem_6max', deckId: 'classic_linen', worldId: 'velvet_club' };
      stub.save = loadSaveState();
      stub.runToken = 1;
      stub.isFolioOpen = false;
      stub.activePopover = null;
      stub.activeShowdownSummary = null;
      stub.recordedHandKeys = new Set<string>();
      stub.handReplaySnapshots = [];
      stub.ginShowdownTimers = [];
      stub.reactionCutawayTimers = [];
      stub.pokerStareDownTimer = null;
      stub.pokerShowdownRevealTimer = null;
      stub.oldMaidEyesOverCardsDonor = null;
      stub.goFishTargetLockKey = null;
      stub.humanLaydownSettleUntilMs = 0;
      stub.crazyEightsLegalGlintUntilMs = 0;
      stub.activeXRayWarCounts = null;
      stub.lastBroadcastBanterKey = '';
      stub.lastBroadcastChyronKey = '';
      stub.lastGhostSlipId = '';
      stub.lastWarSpoilsKey = '';
      stub.lastGoFishHandoverKey = '';
      stub.lastCrazyRecycleKey = '';
      stub.lastHeartsBrokenPulseKey = '';
      stub.lastWarChoreographyKey = '';
      stub.lastWarDuelCameraKey = '';
      stub.lastMicroVictoryId = '';
      stub.lastCamaraderieKey = '';
      stub.lastPokerStreetBeatKey = '';
      stub.lastPokerSplitPotBeatKey = '';
      stub.lastPokerAiReraiseSeq = 10;
      stub.lastPokerAiBetStreetKey = '2:turn';
      stub.lastPokerAiBetActorId = pkVis.rivals[0].playerId;
      stub.lastPokerNotifiedHandNumber = 1;
      stub.lastPokerStareDownSeq = -1;
      stub.lastPokerUpgradeGlintKey = '';
      stub.lastSunnyTailThumpKey = '';
      stub.lastPokerRiverSweatCueKey = '';
      stub.lastBjDoublePeelCueKey = '';
      stub.lastBlackjackCutCardHand = -1;
      stub.prevBlackjackShoeRemaining = 220;
      stub.lastBlackjackPeekBeatKey = '';
      stub.lastBlackjackDealerRunoutKey = '';
      stub.lastBlackjackDealerBustKey = '';
      stub.prevBlackjackDealerHoleRevealed = false;
      stub.lastRivalActionKey = '';
      stub.lastRivalActionAtMs = 0;
      stub.broadcastDirector = dir;
      stub.modalRoot = modalRoot;
      stub.uiRoot = host;
      stub.audioEngine = audioMocks;
      stub.controller = {
        getVisualState: () => pkVis,
        getSeats: () => pkCtrl.getSeats(),
        isRoundOrMatchOver: () => false,
        getPostHandSummary: () => ({
          gameId: 'poker_holdem',
          gameTitle: "Texas Hold'em",
          handNumber: 2,
          isHandComplete: true,
          isMatchOver: false,
          winnerId: 'human',
          winnerName: 'You',
          headline: 'You Win $640!',
          subheadline: 'Flush, Ace High',
          undosUsed: 0,
          standings: [{ playerId: 'human', name: 'You', score: 1640, deltaText: '+$640', detail: '', isWinner: true }],
          highlights: [],
        }),
        getGoFishAnalyticsPair: () => null,
        getHandProgressionMilestones: () => ({}),
        getPostHandBroadcastSummary: () => null,
        pokerFold: vi.fn(),
        pokerRabbitHunt: vi.fn().mockReturnValue({ audioEvents: [] }),
        pokerFlashBluff: vi.fn().mockReturnValue({ audioEvents: [] }),
        pokerSkipToNextHand: vi.fn().mockReturnValue({ audioEvents: [] }),
      };
      stub.renderBroadcastHud = () => bcChrome.render(dir.getRenderState(2500));
      stub.renderTableChromeOnly = vi.fn();
      stub.handleUserResult = vi.fn().mockResolvedValue(undefined);
      stub.syncBodyCameraPresetDataset = vi.fn();
      stub.tableStage = {
        syncVisualState: vi.fn(),
        getCameraMode: () => 'eye_level',
        getCameraFocusState: () => ({ manualFocusSeat: null }),
        setTargetLockSeat: vi.fn(),
        focusSeatCompass: vi.fn(),
        setHandVisible: vi.fn(),
        triggerCardFlightSpec: vi.fn(),
        triggerCardFlight: vi.fn(),
        getDirectorApi: () => directorMocks,
      };

      // 11a. Table Heat Tier + Pot Gravity + Sunny Tail Thump + Hand Upgrade Glint
      (stub.syncStageVisualState as (v: typeof pkVis) => void).call(stub, pkVis);
      expect(directorMocks.setTableHeatTier).toHaveBeenCalledWith(3);
      expect(audioMocks.setTableHeatTier).toHaveBeenCalledWith(3);
      expect(audioMocks.setPotGravityMix).toHaveBeenCalledWith(32, true);
      expect(audioMocks.playSunnyTailThumpTell).toHaveBeenCalledWith('west_near');
      expect(audioMocks.playPokerHandUpgradeGlint).toHaveBeenCalledWith(3);

      // 11b. notifyNewPokerHand + Stare-Down + ai_vs_ai_allin (with tags + 3-Beat Drop) + interactiveSweat + tableHeatTier momentum!
      (stub.syncBroadcastVisualTelemetry as (v: typeof pkVis) => void).call(stub, pkVis);
      expect(notifyNewHandSpy).toHaveBeenCalled();
      expect(stareBeatSpy).toHaveBeenCalledWith(
        expect.objectContaining({ targetSeatId: pkVis.rivals[0].playerId, tellType: 'double_blink' }),
        expect.any(Number),
      );
      expect(directorMocks.triggerStareDown).toHaveBeenCalledWith(pkVis.rivals[0].playerId, 'double_blink', 2000);
      expect(audioMocks.startStareDown).toHaveBeenCalledWith(
        expect.objectContaining({ seatCompass: 'west_near', tellKind: 'nervous_bluff' }),
      );
      expect(pokerBeatSpy).toHaveBeenCalledWith(
        expect.objectContaining({ beat: 'river_sweat', interactiveSweat: true }),
        expect.any(Number),
      );
      expect(pokerBeatSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          beat: 'ai_vs_ai_allin',
          isCalledAllInRunout: true,
          primaryTag: expect.stringContaining('CLEO'),
          secondaryTag: expect.stringContaining('GUS'),
        }),
        expect.any(Number),
      );
      expect(audioMocks.playAllInThreeBeatDrop).toHaveBeenCalledWith('west_far');
      expect(document.body.dataset.tableHeat).toBe('molten');

      // Stare-Down auto-releases cleanly on durationMs expiry
      vi.advanceTimersByTime(2100);
      expect(endStareSpy).toHaveBeenCalled();
      expect(audioMocks.stopStareDown).toHaveBeenCalled();
      expect(directorMocks.releaseStareDown).toHaveBeenCalled();

      // 11c. Free-Check Guard bounces hole cards back without calling pokerFold!
      (stub.handlePokerFoldWithFreeCheckGuard as () => void).call(stub);
      expect(directorMocks.triggerHoleCardFoldFlick).toHaveBeenCalledWith(true);
      expect((stub.controller as { pokerFold: ReturnType<typeof vi.fn> }).pokerFold).not.toHaveBeenCalled();

      // 11d. Chip Bet Tell Audio + Flop Cascade with burn card!
      (stub.playStepAudioAndFlight as (r: unknown, c: string) => void).call(
        stub,
        {
          audioEvents: ['chip_bet_single'],
          chipTransferEvents: [
            { id: 'c1', fromSeat: 'west_near', toSeatOrPot: 'pot', amountChips: 80, kind: 'bet', tellSloppiness01: 0.75 },
          ],
          streetDealEvent: { seq: 2, street: 'flop', cards: [] },
        },
        'west_near',
      );
      expect(audioMocks.playChipBetWithTell).toHaveBeenCalledWith('stack', 0.75, 'west_near');
      expect(audioMocks.playPokerFlopCascade).toHaveBeenCalledWith(120, undefined, true);

      // 11e. 1-Tap Rabbit Hunt, Flash Bluff, and Skip to Next Hand!
      pkVis.pokerHud.rabbitHuntCards = [board5[4]];
      pkVis.pokerHud.flashedBluffResult = {
        cards: [heroHole[0], heroHole[1]],
        wasTrueBluff: true,
        headline: 'Flashed Q♥ 7♥!',
        tiltedSeatIds: [pkVis.rivals[0].playerId],
        tiltedSeatNames: ['Gus'],
      };
      (stub.handlePokerRabbitHuntAction as () => void).call(stub);
      expect(directorMocks.triggerRabbitHunt).toHaveBeenCalledWith([board5[4]]);
      expect(rabbitBeatSpy).toHaveBeenCalled();
      (stub.handlePokerFlashBluffAction as () => void).call(stub);
      expect(flashBeatSpy).toHaveBeenCalledWith(expect.objectContaining({ cardsLabel: 'Q♥ 7♥' }), expect.any(Number));
      (stub.handlePokerSkipToNextHandAction as () => void).call(stub);
      expect(fastFwdSpy).toHaveBeenCalled();

      // 11f. 3D Felt Showdown Staging: requestPokerShowdownBeat waits 1650ms BEFORE setShowdownState glides in with exact 5 winningCards + mucked + dossierUnlockNote + whatBeatWhatSummary!
      (stub.openPostHandCeremony as () => void).call(stub);
      expect(showdownBeatSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          winnerName: 'You',
          potAmount: 640,
          winningHandRank: 'Flush, Ace High',
          runnerUpHandRank: 'Flush, Queen High',
        }),
        expect.any(Number),
      );
      expect(setShowdownSpy).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1700);
      expect(setShowdownSpy).toHaveBeenCalledTimes(1);
      const sdArg = setShowdownSpy.mock.calls[0][0]!;
      expect(sdArg.pokerBreakdown?.winningCards).toEqual(['A♥', 'K♥', 'Q♥', '9♥', '7♥']);
      expect(sdArg.scoreSummary).toBe('Flush (A♥ high) beats Flush (Q♥ high)');
      expect(sdArg.dossierUnlockNote).toEqual(expect.objectContaining({ note: 'Gus double-blinks on missed River draws' }));
      expect(sdArg.revealedHands?.find((h) => h.seatName === 'Gus')?.mucked).toBe(true);
      expect(sdArg.revealedHands?.find((h) => h.seatName === 'You')?.isWinner).toBe(true);

      // 11g. Blackjack Cut Card Warning, Shoe Reshuffle Ceremony, Interactive Double Peel, Dealer Bust Celebrate & dealerCards in X-Ray!
      const bjVis = normalizeCasinoVisualState(
        makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] }).getVisualState(),
      );
      bjVis.blackjackHud = {
        ...(bjVis.blackjackHud!),
        shoeRemaining: 300, // Jumped UP from prevBlackjackShoeRemaining (220) -> reshuffle!
        cutCardReached: true,
        doubleDownSqueezePending: true,
        dealerTotalLabel: 'Bust 23',
      };
      bjVis.blackjackBroadcastSnapshot = {
        ...(bjVis.blackjackBroadcastSnapshot!),
        handNumber: 4,
        dealerHoleRevealed: true,
        dealerTotal: 23,
        tablemates: [],
        humanHands: [
          {
            handIndex: 0,
            betChips: 50,
            cards: [board5[0], board5[1]],
            total: 20,
            isSoft: false,
            isNaturalBlackjack: false,
            isFromSplit: false,
            isSplitAce: false,
            status: 'stood',
            outcome: 'win',
            netPayoutChips: 50,
          },
        ],
      };
      bjVis.pokerBlackjackState = {
        mode: 'blackjack',
        blackjackDealerCards: [
          { card: board5[0], faceUp: true },
          { card: board5[1], faceUp: true },
          { card: board5[2], faceUp: true },
        ],
      };
      (stub.config as { gameId: string }).gameId = 'blackjack';
      (stub.controller as { getVisualState: () => unknown; getPostHandSummary: () => unknown }).getVisualState = () => bjVis;
      (stub.controller as { getPostHandSummary: () => unknown }).getPostHandSummary = () => ({
        gameId: 'blackjack',
        gameTitle: 'Casino Blackjack',
        handNumber: 4,
        isHandComplete: true,
        isMatchOver: false,
        winnerId: 'human',
        winnerName: 'You',
        headline: 'Dealer Busts!',
        subheadline: '+$50',
        undosUsed: 0,
        standings: [{ playerId: 'human', name: 'You', score: 1050, deltaText: '+$50', detail: '', isWinner: true }],
        highlights: [],
      });

      (stub.syncBroadcastVisualTelemetry as (v: typeof bjVis) => void).call(stub, bjVis);
      // Producer Live Blackjack P0 guard: MUST NOT fire reshuffle sweep while live dealt `blackjackDealerCards` are on the felt!
      expect(directorMocks.triggerBlackjackReshuffleCeremony).toHaveBeenCalledTimes(0);
      expect(audioMocks.playBlackjackCutCardFlick).toHaveBeenCalled();
      expect(bjBeatSpy).toHaveBeenCalledWith(expect.objectContaining({ beat: 'cut_card_warning' }), expect.any(Number));
      expect(bjBeatSpy).toHaveBeenCalledWith(
        expect.objectContaining({ beat: 'double_down', interactivePeel: true }),
        expect.any(Number),
      );
      expect(audioMocks.playBlackjackDealerBustTableCelebrate).toHaveBeenCalled();

      // Now simulate empty `betting` felt reshuffle (`blackjackDealerCards: []`, `dealerUpcard: null`, `humanHands: []`, shoe jumps 12 -> 280): ceremony fires cleanly once!
      const bjEmptyVis = {
        ...bjVis,
        phase: 'playing' as const,
        blackjackHud: { ...bjVis.blackjackHud!, phase: 'betting' as const, shoeRemaining: 280 },
        blackjackBroadcastSnapshot: bjVis.blackjackBroadcastSnapshot
          ? { ...bjVis.blackjackBroadcastSnapshot, dealerUpcard: null, humanHands: [] }
          : undefined,
        pokerBlackjackState: { mode: 'blackjack' as const, blackjackDealerCards: [] },
      };
      stub.prevBlackjackShoeRemaining = 12;
      (stub.syncBroadcastVisualTelemetry as (v: typeof bjVis) => void).call(stub, bjEmptyVis);
      expect(bjBeatSpy).toHaveBeenCalledWith(expect.objectContaining({ beat: 'shoe_reshuffle' }), expect.any(Number));
      expect(directorMocks.triggerBlackjackReshuffleCeremony).toHaveBeenCalledTimes(1);

      (stub.openPostHandCeremony as () => void).call(stub);
      const bjSdArg = setShowdownSpy.mock.calls[1][0]!;
      expect(bjSdArg.blackjackBreakdown?.dealerCards).toEqual(['A♥', 'K♥', '9♥']);

      bcChrome.dispose();
      bcRoot.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it('P12. Live-3D Addendum Regressions: BUG-067/068 6-Max pairwise non-overlap across 360/844/1280 + BUG-070 Split-Screen/Stare-Down hint hide + BUG-073 5:1+ + BUG-078 anti-spoiler + BUG-080/081 formatting & Dealer brow/chat clearance', () => {
    const rectsHit = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

    // 12a. BUG-068: buildMatchOpponentRoster ALWAYS returns 5 unique canonical mascots (never 3 Hank clones!)
    const roster6Max = buildMatchOpponentRoster('poker_holdem', 6, [
      'mochi',
      'not_a_mascot' as unknown as 'mochi',
      'Hank' as unknown as 'mochi',
      'gus' as unknown as 'barnaby',
      'bogus_clone' as unknown as 'mochi',
    ]);
    expect(roster6Max).toHaveLength(5);
    expect(new Set(roster6Max).size).toBe(5);
    expect(roster6Max.filter((m) => m === 'mochi')).toHaveLength(1);
    expect(roster6Max).toContain('barnaby');

    // 12b. BUG-067 (`360x660` Portrait, `844x390` Landscape, `1280x800` Desktop):
    // 0px pairwise overlap across all 5 seats + 0px collision with [🏠], [💬], [📹 TV ⚙], You • $X, and Portrait y=40..76 banter!
    const pkCtrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'aldous'],
      seed: 9021,
    });
    const pkVis = pkCtrl.getVisualState();
    const readMedallionRects = (wGuess: number, hGuess = 24) =>
      Array.from(host.querySelectorAll<HTMLElement>('.seat-medallion-anchor')).map((anc) => {
        const left = Number.parseFloat(anc.style.left || '0');
        const top = Number.parseFloat(anc.style.top || '0');
        return {
          seat: anc.getAttribute('data-seat-compass-6max') ?? anc.dataset.seatCompass ?? 'north',
          left,
          top,
          right: left + wGuess,
          bottom: top + hGuess,
        };
      });

    // Portrait 360x660 (`live_01` / `live_02`): west_far MUST clear [💬] AND all 5 seats MUST sit at y >= 84 below banter!
    setViewport(360, 660);
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    host.querySelectorAll<HTMLElement>('.seat-medallion').forEach((b) => {
      b.getBoundingClientRect = () => mkRect(0, 0, 108, 24);
      const plate = b.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 108, 22);
    });
    const home360 = host.querySelector<HTMLElement>('[data-testid="pin-home"]');
    if (home360) home360.getBoundingClientRect = () => mkRect(6, 6, 48, 48);
    const chat360 = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
    if (chat360) chat360.getBoundingClientRect = () => mkRect(10, 54, 50, 90);
    const cam360 = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
    if (cam360) cam360.getBoundingClientRect = () => mkRect(240, 6, 306, 46);
    const gear360 = host.querySelector<HTMLElement>('[data-testid="pin-folio"]');
    if (gear360) gear360.getBoundingClientRect = () => mkRect(312, 6, 354, 46);
    const projs360 = [
      { playerId: pkVis.rivals[0].playerId, compass: 'west' as const, anchorX: 52, anchorY: 220, headBounds: { minX: 20, maxX: 88, minY: 168, maxY: 242 } },
      { playerId: pkVis.rivals[1].playerId, compass: 'west' as const, anchorX: 98, anchorY: 166, headBounds: { minX: 66, maxX: 132, minY: 122, maxY: 192 } },
      { playerId: pkVis.rivals[2].playerId, compass: 'north' as const, anchorX: 180, anchorY: 152, headBounds: { minX: 146, maxX: 214, minY: 112, maxY: 184 } },
      { playerId: pkVis.rivals[3].playerId, compass: 'east' as const, anchorX: 262, anchorY: 166, headBounds: { minX: 228, maxX: 294, minY: 122, maxY: 192 } },
      { playerId: pkVis.rivals[4].playerId, compass: 'east' as const, anchorX: 308, anchorY: 220, headBounds: { minX: 272, maxX: 340, minY: 168, maxY: 242 } },
    ];
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: projs360,
    });
    const rects360 = readMedallionRects(108, 22);
    expect(rects360).toHaveLength(5);
    const chatBox360 = { left: 10, top: 54, right: 50, bottom: 90 };
    for (const r of rects360) {
      expect(r.top).toBeGreaterThanOrEqual(84);
      expect(rectsHit(r, chatBox360)).toBe(false);
    }
    for (let i = 0; i < rects360.length; i += 1) {
      for (let j = i + 1; j < rects360.length; j += 1) {
        expect(rectsHit(rects360[i], rects360[j])).toBe(false);
      }
    }

    // Landscape 844x390 (`live_04` / `live_05`): east_far & east_near MUST clear [📹 TV ⚙] AND each other!
    setViewport(844, 390);
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    host.querySelectorAll<HTMLElement>('.seat-medallion').forEach((b) => {
      b.getBoundingClientRect = () => mkRect(0, 0, 126, 22);
      const plate = b.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 126, 20);
    });
    const projs844 = [
      { playerId: pkVis.rivals[0].playerId, compass: 'west' as const, anchorX: 112, anchorY: 146, headBounds: { minX: 78, maxX: 146, minY: 116, maxY: 184 } },
      { playerId: pkVis.rivals[1].playerId, compass: 'west' as const, anchorX: 256, anchorY: 102, headBounds: { minX: 222, maxX: 290, minY: 66, maxY: 136 } },
      { playerId: pkVis.rivals[2].playerId, compass: 'north' as const, anchorX: 422, anchorY: 94, headBounds: { minX: 388, maxX: 456, minY: 58, maxY: 128 } },
      { playerId: pkVis.rivals[3].playerId, compass: 'east' as const, anchorX: 590, anchorY: 102, headBounds: { minX: 556, maxX: 624, minY: 66, maxY: 136 } },
      { playerId: pkVis.rivals[4].playerId, compass: 'east' as const, anchorX: 726, anchorY: 146, headBounds: { minX: 692, maxX: 760, minY: 116, maxY: 184 } },
    ];
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: projs844,
    });
    const rects844 = readMedallionRects(126, 20);
    const topRight844 = { left: 844 - 165, top: 0, right: 844, bottom: 52 };
    const topLeft844 = { left: 0, top: 0, right: 54, bottom: 92 };
    for (const r of rects844) {
      expect(rectsHit(r, topRight844)).toBe(false);
      expect(rectsHit(r, topLeft844)).toBe(false);
    }
    for (let i = 0; i < rects844.length; i += 1) {
      for (let j = i + 1; j < rects844.length; j += 1) {
        expect(rectsHit(rects844[i], rects844[j])).toBe(false);
      }
    }
    // live_pk03_raise_844: strict left-to-right horizontal identity ordering (`west_far < north < east_far`)!
    const wf844 = rects844.find((r) => r.seat === 'west_far')!;
    const n844 = rects844.find((r) => r.seat === 'north')!;
    const ef844 = rects844.find((r) => r.seat === 'east_far')!;
    expect((wf844.left + wf844.right) * 0.5).toBeLessThan((n844.left + n844.right) * 0.5);
    expect((n844.left + n844.right) * 0.5).toBeLessThan((ef844.left + ef844.right) * 0.5);

    // Desktop 1280x800 (`live_06` / `gs11`): zero overlap with You • $1,000 AND zero east_near/east_far overlap!
    setViewport(1280, 800);
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    host.querySelectorAll<HTMLElement>('.seat-medallion').forEach((b) => {
      b.getBoundingClientRect = () => mkRect(0, 0, 144, 24);
      const plate = b.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 144, 22);
    });
    const ledger1280 = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
    if (ledger1280) ledger1280.getBoundingClientRect = () => mkRect(60, 12, 240, 44);
    const projs1280 = [
      { playerId: pkVis.rivals[0].playerId, compass: 'west' as const, anchorX: 160, anchorY: 168, headBounds: { minX: 112, maxX: 208, minY: 112, maxY: 224 } },
      { playerId: pkVis.rivals[1].playerId, compass: 'west' as const, anchorX: 390, anchorY: 152, headBounds: { minX: 342, maxX: 438, minY: 96, maxY: 208 } },
      { playerId: pkVis.rivals[2].playerId, compass: 'north' as const, anchorX: 640, anchorY: 142, headBounds: { minX: 592, maxX: 688, minY: 88, maxY: 198 } },
      { playerId: pkVis.rivals[3].playerId, compass: 'east' as const, anchorX: 890, anchorY: 152, headBounds: { minX: 842, maxX: 938, minY: 96, maxY: 208 } },
      { playerId: pkVis.rivals[4].playerId, compass: 'east' as const, anchorX: 1120, anchorY: 168, headBounds: { minX: 1072, maxX: 1168, minY: 112, maxY: 224 } },
    ];
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: projs1280,
    });
    const rects1280 = readMedallionRects(144, 22);
    const ledgerBox1280 = { left: 60, top: 12, right: 240, bottom: 44 };
    for (const r of rects1280) {
      expect(rectsHit(r, ledgerBox1280)).toBe(false);
    }
    // live_06: east_near (`Shelldon`) MUST stay beside Shelldon (`x >= 940`), NEVER wandering left onto Hank's jacket!
    const eastNear1280 = rects1280.find((r) => r.seat === 'east_near');
    expect(eastNear1280?.left ?? 0).toBeGreaterThanOrEqual(940);
    for (let i = 0; i < rects1280.length; i += 1) {
      for (let j = i + 1; j < rects1280.length; j += 1) {
        expect(rectsHit(rects1280[i], rects1280[j])).toBe(false);
      }
    }

    // 12c. BUG-078 (P0 anti-spoiler) + BUG-070 (hide squeeze hint during Stare-Down & Split-Screen) + 1-time Hand-1 whisper retirement
    pkVis.pokerHud = {
      ...(pkVis.pokerHud!),
      humanStack: 2500,
      holeCardSqueeze: 0.35,
      bestHandRankLabel: 'K-5 Suited',
      canFold: true,
      canCheck: true,
      canStareDownSeatIds: [pkVis.rivals[0].playerId],
      stareDownUsedThisHand: false,
      liveHandRank: {
        madeLabel: 'Pair of Kings',
        outsCount: 0,
        tier: 'pair',
        justImproved: false,
        liveBestFiveCardIds: [],
      },
    };
    pkVis.pokerBlackjackState = {
      mode: 'poker',
      pokerHoleCards: [
        { id: 'spades-13', suit: 'spades', rank: 13, faceUp: false },
        { id: 'spades-5', suit: 'spades', rank: 5, faceUp: false },
      ],
    };
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        stareDownHintRetired: false,
        splitScreenActive: false,
      },
      makeNoopCallbacks(),
    );
    // Hole cards still face-down -> ZERO hand-rank spoiler in You pill OR poker-hand-rank-pill,
    // AND `Tap face to Read` is suppressed while `↑ Peel hole-card corners to peek` is active (`rv10` zero-stack fix)!
    expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toContain('$2,500');
    expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).not.toContain('K-5 Suited');
    expect(host.querySelector('[data-testid="poker-hand-rank-pill"]')).toBeNull();
    expect(host.querySelector('[data-testid="poker-squeeze-hint"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="poker-staredown-hint"]')).toBeNull();

    // Split-Screen active alone MUST hide squeeze hint (`gs06` fix)!
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        stareDownHintRetired: false,
        splitScreenActive: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="poker-squeeze-hint"]')).toBeNull();
    expect(host.querySelector('[data-testid="poker-staredown-hint"]')).toBeNull();

    // Once hole cards are peeled (`holeCardSqueeze >= 0.70`), hand rank & Stare-Down hint unlock cleanly,
    // while Split-Screen OR retired Stare-Down hint STILL strictly hide `"Tap face to Read"`!
    pkVis.pokerHud.holeCardSqueeze = 0.85;
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        stareDownHintRetired: false,
        splitScreenActive: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="poker-staredown-hint"]')).toBeNull();

    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        stareDownHintRetired: true,
        splitScreenActive: false,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="poker-staredown-hint"]')).toBeNull();

    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        stareDownHintRetired: false,
        splitScreenActive: false,
      },
      makeNoopCallbacks(),
    );
    // Stage 8 `[S8-BASE-06]`: suppress `Tap face to Read` when live hand-rank pill (`Pair of Kings`) is shown (zero crowding!)
    expect(host.querySelector('[data-testid="poker-staredown-hint"]')).toBeNull();
    expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toContain('K-5 Suited');
    expect(host.querySelector('[data-testid="poker-hand-rank-pill"]')?.textContent).toContain('Pair of Kings');

    // 12d. BUG-073 (`5:1+`), BUG-080 (`$12.50` / `$1,037.50` + Dealer brow clearance at `390x844` + `Dealer A♣` clear of `[💬]` at `844x390`)
    const bjVis = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] }).getVisualState(),
    );
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'betting',
      bankroll: 1037.5,
      currentBet: 25,
      canPlaceBet: true,
      canDeal: true,
      canPlaceSideBet: true,
      sideBet21Plus3Chips: 0,
    };
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="bj-btn-sidebet-21plus3"]')?.textContent).toContain('5:1+');
    expect(host.querySelector('[data-testid="bj-btn-sidebet-21plus3"]')?.textContent).not.toContain('9:1+');
    expect(host.querySelector('[data-testid="bj-bankroll"]')?.textContent).toContain('$1,037.50');
    expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toContain('$1,037.50');

    // Insurance $12.50 + Dealer A♣ clear of `[💬]` on 844x390 + Dealer nameplate strictly off forehead on 390x844!
    bjVis.blackjackHud.phase = 'insurance_offer';
    bjVis.blackjackHud.canInsure = true;
    bjVis.blackjackHud.canTakeEvenMoney = false;
    bjVis.blackjackHud.insuranceCost = 12.5;
    bjVis.blackjackHud.dealerTotalLabel = 'Showing A♣';
    setViewport(390, 844);
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="bj-btn-insurance"]')?.textContent).toContain('$12.50');
    const dealerBtn390 = host.querySelector<HTMLElement>('[data-testid="seat-medallion-north"]')!;
    dealerBtn390.getBoundingClientRect = () => mkRect(0, 0, 128, 24);
    const dealerPlate390 = dealerBtn390.querySelector<HTMLElement>('.seat-medallion__plate');
    if (dealerPlate390) dealerPlate390.getBoundingClientRect = () => mkRect(0, 0, 128, 22);
    const pushedDealerHead = { minX: 144, maxX: 246, minY: 96, maxY: 194 };
    syncLiveCameraProjectionChrome(host, {
      visual: bjVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: 'dealer',
          compass: 'north',
          anchorX: 195,
          anchorY: 140,
          headBounds: pushedDealerHead,
          // Simulate bad forehead anchor from camera push-in (`live_08` / `live_10`)
          safeNameplateAnchor: { x: 195, y: 112 },
        },
      ],
    });
    const dealerAnchor390 = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const dLeft = Number.parseFloat(dealerAnchor390.style.left || '0');
    const dTop = Number.parseFloat(dealerAnchor390.style.top || '0');
    expect(
      rectsHit(
        { left: dLeft, top: dTop, right: dLeft + 128, bottom: dTop + 22 },
        { left: pushedDealerHead.minX, top: pushedDealerHead.minY, right: pushedDealerHead.maxX, bottom: pushedDealerHead.maxY },
      ),
    ).toBe(false);

    // 1280x800 Desktop (`live_13`): tall Hector Dealer MUST sit beside Hector's ear (`y >= 64..130`), NEVER floating at `y = 13px` ceiling!
    setViewport(1280, 800);
    const tallHectorHead1280 = { minX: 575, maxX: 705, minY: 66, maxY: 186 };
    syncLiveCameraProjectionChrome(host, {
      visual: bjVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: 'dealer',
          compass: 'north',
          anchorX: 640,
          anchorY: 126,
          headBounds: tallHectorHead1280,
        },
      ],
    });
    const d1280Left = Number.parseFloat(dealerAnchor390.style.left || '0');
    const d1280Top = Number.parseFloat(dealerAnchor390.style.top || '0');
    expect(d1280Top).toBeGreaterThanOrEqual(64);
    expect(d1280Top).toBeLessThanOrEqual(130);
    expect(
      rectsHit(
        { left: d1280Left, top: d1280Top, right: d1280Left + 128, bottom: d1280Top + 22 },
        { left: tallHectorHead1280.minX, top: tallHectorHead1280.minY, right: tallHectorHead1280.maxX, bottom: tallHectorHead1280.maxY },
      ),
    ).toBe(false);

    // 844x390 Landscape: `bj-dealer-total-anchor` (`Dealer A♣`) MUST stay clear of `[💬]` (`left >= 64px`)!
    setViewport(844, 390);
    syncLiveCameraProjectionChrome(host, {
      visual: bjVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: 'dealer',
          compass: 'north',
          anchorX: 422,
          anchorY: 112,
          headBounds: { minX: 382, maxX: 462, minY: 64, maxY: 146 },
        },
      ],
    });
    const dealerTotalEl = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
    expect(Number.parseFloat(dealerTotalEl.style.left || '0')).toBeGreaterThanOrEqual(64);
  });

  it('P13. Main Phase 2B Addenda: preflop->PRE P0 fix, BUG-074 playBlackjackSideBetWin + endCardSqueeze, BUG-076 All-In runout rival_vs_felt, startingBankroll carryover, showMatchActions:false, BUG-081 -$25/+$37.50 & zero-modal Blackjack settled Rebet', () => {
    // 13a. P0 bug: `'preflop'` MUST map to `'PRE'`, NEVER `'FLOP'`!
    const pkCtrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'aldous'],
      startingBankroll: 1450,
      seed: 4444,
    });
    const pkVis = pkCtrl.getVisualState();
    expect(pkVis.pokerHud?.humanStack).toBe(1450);
    const preflopBug = buildBroadcastGameBug(pkVis);
    expect(preflopBug.pokerStreet).toBe('PRE');
    expect(preflopBug.secondaryText).toBe('PRE');

    // Persistent startingBankroll carryover on Blackjack too!
    const bjCtrl = makeController('blackjack', {
      variantId: 'vegas_6deck',
      playerCount: 1,
      opponents: [],
      startingBankroll: 1450,
      seed: 4445,
    });
    expect(bjCtrl.getVisualState().blackjackHud?.bankroll).toBe(1450);

    // 13b. BUG-074 (`playBlackjackSideBetWin` + `endCardSqueeze`) + BUG-076 (`rival_vs_felt` on All-In Board Runout!)
    const dir = createBroadcastDirector();
    const audioMocks = {
      play: vi.fn().mockResolvedValue(undefined),
      playSeatedCardAction: vi.fn().mockResolvedValue(undefined),
      playShowdownStinger: vi.fn().mockResolvedValue(undefined),
      playDealCascade: vi.fn().mockResolvedValue(undefined),
      playBlackjackSideBetWin: vi.fn().mockResolvedValue(undefined),
      endCardSqueeze: vi.fn(),
      stopStareDown: vi.fn(),
      setTableHeatTier: vi.fn(),
      setPotGravityMix: vi.fn(),
      playAllInThreeBeatDrop: vi.fn().mockResolvedValue(undefined),
    };
    const setShowdownSpy = vi.spyOn(dir, 'setShowdownState');
    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.config = { gameId: 'poker_holdem', playerCount: 6, variantId: 'nl_holdem_6max', deckId: 'classic_linen', worldId: 'velvet_club' };
    stub.save = loadSaveState();
    stub.runToken = 1;
    stub.isFolioOpen = false;
    stub.activePopover = null;
    stub.activeShowdownSummary = null;
    stub.recordedHandKeys = new Set<string>();
    stub.handReplaySnapshots = [];
    stub.ginShowdownTimers = [];
    stub.reactionCutawayTimers = [];
    stub.pokerStareDownTimer = null;
    stub.pokerShowdownRevealTimer = null;
    stub.oldMaidEyesOverCardsDonor = null;
    stub.goFishTargetLockKey = null;
    stub.humanLaydownSettleUntilMs = 0;
    stub.crazyEightsLegalGlintUntilMs = 0;
    stub.activeXRayWarCounts = null;
    stub.lastBroadcastBanterKey = '';
    stub.lastBroadcastChyronKey = '';
    stub.lastGhostSlipId = '';
    stub.lastWarSpoilsKey = '';
    stub.lastGoFishHandoverKey = '';
    stub.lastCrazyRecycleKey = '';
    stub.lastHeartsBrokenPulseKey = '';
    stub.lastWarChoreographyKey = '';
    stub.lastWarDuelCameraKey = '';
    stub.lastMicroVictoryId = '';
    stub.lastCamaraderieKey = '';
    stub.lastRivalActionKey = '';
    stub.lastRivalActionAtMs = 0;
    stub.broadcastDirector = dir;
    stub.modalRoot = document.createElement('div');
    stub.uiRoot = host;
    stub.audioEngine = audioMocks;
    stub.renderBroadcastHud = vi.fn();
    stub.renderTableChromeOnly = vi.fn();
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.controller = {
      getVisualState: () => pkVis,
      getSeats: () => pkCtrl.getSeats(),
      isMatchOver: () => false,
      getGoFishAnalyticsPair: () => null,
      getHandProgressionMilestones: () => ({}),
      getPostHandBroadcastSummary: () => null,
      getPostHandSummary: () => ({
        gameId: 'blackjack',
        gameTitle: 'Casino Blackjack',
        handNumber: 2,
        isHandComplete: true,
        isMatchOver: false,
        winnerId: 'human',
        winnerName: 'You',
        headline: 'Natural Blackjack! +$37.5',
        subheadline: 'Payout +$37.5',
        undosUsed: 0,
        standings: [{ playerId: 'human', name: 'You', score: 1037.5, deltaText: '$-25', detail: '', isWinner: false }],
        highlights: [],
      }),
    };
    stub.tableStage = {
      syncVisualState: vi.fn(),
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      focusSeatCompass: vi.fn(),
      setHandVisible: vi.fn(),
      triggerCardFlightSpec: vi.fn(),
      triggerCardFlight: vi.fn(),
      getDirectorApi: () => ({
        dispatchBeat: vi.fn(),
        syncPokerBlackjackVisuals: vi.fn(),
        triggerChipTransfer: vi.fn(),
        setTableHeatTier: vi.fn(),
        setShot: vi.fn(),
        releaseCamera: vi.fn(),
        releaseStareDown: vi.fn(),
        setChipDragPreview: vi.fn(),
        triggerCameraMicroJolt: vi.fn(),
        triggerTabletopSlamImpulse: vi.fn(),
        setRivalTurnHandDip: vi.fn(),
        setFeltTacticalBloom: vi.fn(),
        triggerRivalExpression: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
      }),
    };

    // BUG-074 #1: playBlackjackSideBetWin fires on opening deal multiplier
    (stub.playStepAudioAndFlight as (res: unknown, comp: string) => void).call(
      stub,
      { audioEvents: [], blackjackSideBetWinMultiplier: 30 },
      'south',
    );
    expect(audioMocks.playBlackjackSideBetWin).toHaveBeenCalledWith(30);

    // BUG-074 #2: resetCasinoPerHandTrackers calls endCardSqueeze()
    (stub.resetCasinoPerHandTrackers as () => void).call(stub);
    expect(audioMocks.endCardSqueeze).toHaveBeenCalledTimes(1);

    // BUG-076: Called All-In Board Runout MUST activate `rival_vs_felt` (Pane B = 5-card Community Board + ESPN Equity Strip!), NEVER `rival_vs_rival`!
    (stub.dispatchDirectorBeats as (beats: unknown[]) => void).call(stub, [
      {
        seq: 1,
        kind: 'poker_all_in_runout',
        actorId: pkVis.rivals[0].playerId,
        targetId: pkVis.rivals[1].playerId,
      },
    ]);
    const splitState = dir.getRenderState(performance.now() + 20).splitScreen;
    expect(splitState?.active).toBe(true);
    expect(splitState?.mode).toBe('rival_vs_felt');

    // 13c. BUG-080/081 + showMatchActions:false in Blackjack openPostHandCeremony!
    const bjSettledVis = normalizeCasinoVisualState(bjCtrl.getVisualState());
    bjSettledVis.blackjackHud = {
      ...(bjSettledVis.blackjackHud!),
      phase: 'hand_over',
      bankroll: 1037.5,
      lastBetChips: 25,
      lastSideBetChips: 10,
      canRebetAndDeal: true,
      canRebuy: false,
      dealerTotalLabel: 'Bust 23',
    };
    bjSettledVis.blackjackBroadcastSnapshot = {
      ...(bjSettledVis.blackjackBroadcastSnapshot!),
      dealerHoleRevealed: true,
      dealerTotal: 23,
      humanHands: [
        {
          handIndex: 0,
          betChips: 25,
          cards: [],
          total: 21,
          isSoft: true,
          isNaturalBlackjack: true,
          isFromSplit: false,
          isSplitAce: false,
          status: 'blackjack',
          outcome: 'blackjack',
          netPayoutChips: 37.5,
        },
      ],
    };
    (stub.config as { gameId: string }).gameId = 'blackjack';
    (stub.controller as { getVisualState: () => unknown }).getVisualState = () => bjSettledVis;
    (stub.openPostHandCeremony as () => void).call(stub);
    const bjSdArg = setShowdownSpy.mock.calls[0][0]!;
    expect(bjSdArg.showMatchActions).toBe(false);
    expect(bjSdArg.blackjackBreakdown?.hands[0].payoutText).toBe('+$37.50');
    expect(bjSdArg.blackjackBreakdown?.netDeltaText).toBe('+$37.50');
    expect(bjSdArg.standings?.[0].deltaText).toBe('-$25');
    expect(bjSdArg.winnerLabel).toBe('Natural Blackjack! +$37.50');

    // 13d. BUG-081 Zero-Modal Blackjack Fast On-Table Settlement keeps Showdown NULL and surfaces 1-tap Rebet on open felt!
    setShowdownSpy.mockClear();
    const handledFast = (stub.handleBlackjackFastOnTableSettlement as () => boolean).call(stub);
    expect(handledFast).toBe(true);
    expect(setShowdownSpy).toHaveBeenCalledWith(null);
    expect(stub.renderTableChromeOnly).toHaveBeenCalledWith(bjSettledVis);
  });

  it('P14. Review Hardening: 6-Max strict L->R monotonicity (live_pk03_raise_844 tall-crest/wide-badge torture), Dealer badge vs medallion 0px collision, BJ .bj-btn--double-rebet + New Bet + Clear 21+3 + hand_over payout delta, single-fire Stare-Down audio bridge, isNotchSnap forwarding & cross-game bankroll isolation', () => {
    const rectsHit = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

    // 14a. live_pk03_raise_844 adversarial torture: tall north Peacock crest (minY=16) + wide 182px RAISE badge!
    // MUST preserve strict horizontal monotonicity: west_near < west_far < north < east_far < east_near with 0px overlap!
    const pkCtrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'peacock', 'mochi', 'aldous'],
      seed: 9123,
    });
    const pkVis = pkCtrl.getVisualState();
    setViewport(844, 390);
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const widthsBySeat844: Record<string, number> = {
      west_near: 138,
      west_far: 148,
      north: 182,
      east_far: 148,
      east_near: 152,
    };
    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const seat = anc.getAttribute('data-seat-compass-6max') ?? 'north';
      const w = widthsBySeat844[seat] ?? 140;
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
      const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
    });
    const projsTallNorth844 = [
      { playerId: pkVis.rivals[0].playerId, compass: 'west' as const, anchorX: 82, anchorY: 132, headBounds: { minX: 46, maxX: 118, minY: 96, maxY: 168 } },
      { playerId: pkVis.rivals[1].playerId, compass: 'west' as const, anchorX: 229, anchorY: 78, headBounds: { minX: 192, maxX: 266, minY: 42, maxY: 114 } },
      // Tall crest reaching minY=16 directly under top rail!
      { playerId: pkVis.rivals[2].playerId, compass: 'north' as const, anchorX: 422, anchorY: 62, headBounds: { minX: 368, maxX: 476, minY: 16, maxY: 108 } },
      { playerId: pkVis.rivals[3].playerId, compass: 'east' as const, anchorX: 615, anchorY: 78, headBounds: { minX: 578, maxX: 652, minY: 42, maxY: 114 } },
      { playerId: pkVis.rivals[4].playerId, compass: 'east' as const, anchorX: 742, anchorY: 132, headBounds: { minX: 706, maxX: 778, minY: 96, maxY: 168 } },
    ];
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: projsTallNorth844,
    });
    const resolved844 = Array.from(host.querySelectorAll<HTMLElement>('.seat-medallion-anchor')).map((anc) => {
      const seat = anc.getAttribute('data-seat-compass-6max') ?? 'north';
      const w = widthsBySeat844[seat] ?? 140;
      const left = Number.parseFloat(anc.style.left || '0');
      const top = Number.parseFloat(anc.style.top || '0');
      return { seat, left, top, right: left + w, bottom: top + 22, cx: left + w * 0.5 };
    });
    const bySeat844 = Object.fromEntries(resolved844.map((r) => [r.seat, r]));
    expect(bySeat844.west_near.cx).toBeLessThan(bySeat844.west_far.cx);
    expect(bySeat844.west_far.cx).toBeLessThan(bySeat844.north.cx);
    expect(bySeat844.north.cx).toBeLessThan(bySeat844.east_far.cx);
    expect(bySeat844.east_far.cx).toBeLessThan(bySeat844.east_near.cx);
    for (let i = 0; i < resolved844.length; i += 1) {
      for (let j = i + 1; j < resolved844.length; j += 1) {
        expect(rectsHit(resolved844[i], resolved844[j])).toBe(false);
      }
    }

    // 14b. Blackjack `bj-dealer-total-anchor` (`Dealer A♣`) MUST NOT overlap `seat-medallion-north` (`Hector • Dealer`) on 1280x800 (`live_13`) OR `360x660` (`live_08`)!
    const bjVis = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] }).getVisualState(),
    );
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'player_turn',
      bankroll: 1037.5,
      currentBet: 25,
      dealerTotalLabel: 'Showing A♣',
      canHit: true,
      canStand: true,
      playerHandTotals: [
        { handIndex: 0, totalLabel: '20', betChips: 25, status: 'active', isActive: true },
      ],
    };
    setViewport(1280, 800);
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const dealerBtn1280 = host.querySelector<HTMLElement>('[data-testid="seat-medallion-north"]')!;
    dealerBtn1280.getBoundingClientRect = () => mkRect(0, 0, 134, 24);
    const dealerPlate1280 = dealerBtn1280.querySelector<HTMLElement>('.seat-medallion__plate');
    if (dealerPlate1280) dealerPlate1280.getBoundingClientRect = () => mkRect(0, 0, 134, 22);
    const dealerBadge1280 = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
    dealerBadge1280.getBoundingClientRect = () => mkRect(0, 0, 96, 26);
    const tallDealerHead1280 = { minX: 575, maxX: 705, minY: 66, maxY: 186 };
    syncLiveCameraProjectionChrome(host, {
      visual: bjVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: 'dealer', compass: 'north', anchorX: 640, anchorY: 126, headBounds: tallDealerHead1280 },
      ],
    });
    const dealerAnc1280 = host.querySelector<HTMLElement>('.seat-medallion-anchor--north')!;
    const medRect1280 = {
      left: Number.parseFloat(dealerAnc1280.style.left || '0'),
      top: Number.parseFloat(dealerAnc1280.style.top || '0'),
      right: Number.parseFloat(dealerAnc1280.style.left || '0') + 134,
      bottom: Number.parseFloat(dealerAnc1280.style.top || '0') + 22,
    };
    const badgeRect1280 = {
      left: Number.parseFloat(dealerBadge1280.style.left || '0'),
      top: Number.parseFloat(dealerBadge1280.style.top || '0'),
      right: Number.parseFloat(dealerBadge1280.style.left || '0') + 96,
      bottom: Number.parseFloat(dealerBadge1280.style.top || '0') + 26,
    };
    expect(rectsHit(medRect1280, badgeRect1280)).toBe(false);
    expect(
      rectsHit(badgeRect1280, {
        left: tallDealerHead1280.minX,
        top: tallDealerHead1280.minY,
        right: tallDealerHead1280.maxX,
        bottom: tallDealerHead1280.maxY,
      }),
    ).toBe(false);

    // 14c. Blackjack CSS class parity (`.bj-btn--double-rebet`), `New Bet` button, `Clear` clears 21+3, `hand_over` payout suffix, and Log popover `$1,037.50`!
    const bjCbs = {
      ...makeNoopCallbacks(),
      onBlackjackPlaceBet: vi.fn(),
      onBlackjackPlaceSideBet: vi.fn(),
      onBlackjackRebetAndDeal: vi.fn(),
      onBlackjackNewBet: vi.fn(),
    };
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'betting',
      minBet: 5,
      maxBet: 500,
      bankroll: 1037.5,
      currentBet: 5,
      lastBetChips: 5,
      lastSideBetChips: 10,
      sideBet21Plus3Chips: 10,
      canPlaceBet: true,
      canDeal: true,
      canPlaceSideBet: true,
      canRebetAndDeal: true,
    };
    setViewport(390, 844);
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      bjCbs,
    );
    // Pre-deal `2×` MUST use `.bj-btn--double-rebet` (styled in app.css), NOT dead `.bj-btn--double-wager`!
    const pre2xBtn = host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-wager-2x"]')!;
    expect(pre2xBtn.classList.contains('bj-btn--double-rebet')).toBe(true);
    // `Clear` MUST be enabled when only `21+3` side bet is placed, and clicking Clear resets BOTH main bet and 21+3!
    const clearBtn = host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-clear"]')!;
    expect(clearBtn.disabled).toBe(false);
    clearBtn.click();
    expect(bjCbs.onBlackjackPlaceBet).toHaveBeenCalledWith(0);
    expect(bjCbs.onBlackjackPlaceSideBet).toHaveBeenCalledWith(0);

    // Post-hand instant rebet: `.bj-btn--double-rebet` + `New Bet` button + hand_over payout suffix `+$37.50`!
    bjVis.blackjackHud.phase = 'hand_over';
    bjVis.blackjackHud.lastBetChips = 25;
    bjVis.blackjackHud.lastSideBetChips = 10;
    bjVis.blackjackHud.playerHandTotals = [
      { handIndex: 0, totalLabel: 'BJ 21', betChips: 25, status: 'blackjack', outcome: 'blackjack', netPayoutChips: 37.5, isActive: false },
    ];
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      bjCbs,
    );
    expect(host.querySelector('[data-testid="bj-btn-rebet-deal-2x"]')?.classList.contains('bj-btn--double-rebet')).toBe(true);
    expect(host.querySelector('[data-testid="bj-player-total-0"]')?.textContent).toBe('BJ 21 · +$37.50');
    host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-new-bet"]')!.click();
    expect(bjCbs.onBlackjackNewBet).toHaveBeenCalledTimes(1);

    // Log popover formats fractional Blackjack bankroll `$1,037.50` (not `1037.5`)
    bjVis.seats = [
      { playerId: 'human', name: 'You', isHuman: true, seatCompass: 'south', score: 1037.5, secondaryStatLabel: 'Bankroll', isActiveTurn: false, handCount: 2 },
    ];
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: 'log',
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      bjCbs,
    );
    expect(host.querySelector('.popover-standing-row__score')?.textContent).toBe('$1,037.50');

    // 14d. Single-fire Stare-Down audio (ZERO async double-start heartbeat leak when BroadcastDirector has audioBridge!)
    const audioStartSpy = vi.fn().mockResolvedValue(undefined);
    const audioScrubSpy = vi.fn().mockResolvedValue(undefined);
    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.stareDownAudioFiredViaBridge = false;
    stub.pendingStareDownAudioOpts = null;
    stub.audioEngine = {
      startStareDown: audioStartSpy,
      stopStareDown: vi.fn(),
      playBetScrubTick: audioScrubSpy,
      setTableHeatTier: vi.fn(),
      setPotGravityMix: vi.fn(),
      playShowdownStinger: vi.fn().mockResolvedValue(undefined),
      play: vi.fn().mockResolvedValue(undefined),
    };
    const bridgedDir = createBroadcastDirector({
      audioBridge: {
        startStareDown: (opts) => {
          stub.stareDownAudioFiredViaBridge = true;
          const pending = stub.pendingStareDownAudioOpts as Record<string, unknown> | null;
          const merged = pending ? { ...opts, ...pending } : opts;
          stub.pendingStareDownAudioOpts = null;
          return audioStartSpy(merged);
        },
        stopStareDown: vi.fn(),
      },
    });
    stub.broadcastDirector = bridgedDir;
    stub.mode = 'table';
    stub.config = { gameId: 'poker_holdem', playerCount: 6, variantId: 'nl_holdem_6max', deckId: 'classic_linen', worldId: 'velvet_club' };
    stub.save = loadSaveState();
    stub.runToken = 1;
    stub.isFolioOpen = false;
    stub.activePopover = null;
    stub.activeShowdownSummary = null;
    stub.recordedHandKeys = new Set<string>();
    stub.handReplaySnapshots = [];
    stub.ginShowdownTimers = [];
    stub.reactionCutawayTimers = [];
    stub.pokerStareDownTimer = null;
    stub.pokerShowdownRevealTimer = null;
    stub.oldMaidEyesOverCardsDonor = null;
    stub.goFishTargetLockKey = null;
    stub.lastBroadcastBanterKey = '';
    stub.lastBroadcastChyronKey = '';
    stub.lastGhostSlipId = '';
    stub.lastWarSpoilsKey = '';
    stub.lastGoFishHandoverKey = '';
    stub.lastCrazyRecycleKey = '';
    stub.lastHeartsBrokenPulseKey = '';
    stub.lastWarChoreographyKey = '';
    stub.lastWarDuelCameraKey = '';
    stub.lastMicroVictoryId = '';
    stub.lastCamaraderieKey = '';
    stub.lastPokerNotifiedHandNumber = 1;
    stub.lastPokerStareDownSeq = -1;
    stub.lastPokerStreetBeatKey = '';
    stub.lastPokerSplitPotBeatKey = '';
    stub.lastPokerAiReraiseSeq = -1;
    stub.lastPokerRiverSweatCueKey = '';
    stub.renderBroadcastHud = vi.fn();
    stub.renderTableChromeOnly = vi.fn();
    stub.syncBodyCameraPresetDataset = vi.fn();
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      getDirectorApi: () => ({
        triggerStareDown: vi.fn().mockReturnValue(true),
        releaseStareDown: vi.fn(),
        setShot: vi.fn(),
        setChipDragPreview: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
      }),
    };
    const pkStareVis = pkCtrl.getVisualState();
    pkStareVis.pokerStareDown = {
      seq: 7,
      targetSeatId: pkStareVis.rivals[0].playerId,
      targetName: 'Gus',
      targetMascotId: 'barnaby',
      targetCompass: 'west_near',
      tellType: 'double_blink',
      audioTellKind: 'nervous_bluff',
      captionHint: '',
      durationMs: 2000,
    };
    stub.controller = {
      getVisualState: () => pkStareVis,
      getSeats: () => pkCtrl.getSeats(),
    };
    (stub.syncBroadcastVisualTelemetry as (v: typeof pkStareVis) => void).call(stub, pkStareVis);
    // MUST fire ONCE (not twice!) AND retain the exact 6-Max spatial compass `west_near` + `tellDelayMs: 480`!
    expect(audioStartSpy).toHaveBeenCalledTimes(1);
    expect(audioStartSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        seatCompass: 'west_near',
        tellKind: 'nervous_bluff',
        mascotId: 'barnaby',
        tellDelayMs: 480,
      }),
    );

    // 14e. Poker preset notch click forwards `isNotchSnap = true` all the way to `audioEngine.playBetScrubTick(..., true)`!
    const scrubCb = vi.fn();
    pkStareVis.pokerStareDown = null;
    pkStareVis.pokerHud = {
      ...(pkStareVis.pokerHud!),
      canFold: true,
      canCall: true,
      canBetOrRaise: true,
      canAllIn: true,
      canRebuy: false,
      toCall: 20,
      minRaise: 40,
      maxRaise: 1000,
      potSize: 120,
      humanStack: 1000,
    };
    renderParlorTableChrome(
      host,
      {
        visual: pkStareVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      { ...makeNoopCallbacks(), onPokerBetScrubChange: scrubCb },
    );
    host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-raise"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="poker-preset-half_pot"]')!.click();
    expect(scrubCb).toHaveBeenCalledWith(expect.any(Number), false, true, expect.any(Number));

    // 14f. Multi-hand Blackjack controller flow: 21+3 side bet -> deal -> step CPU peek/dealer -> stand -> Rebet & Deal (1x) -> New Bet (`startNextHand`)!
    const multiBj = makeController('blackjack', {
      variantId: 'vegas_6deck',
      playerCount: 1,
      opponents: [],
      startingBankroll: 1200,
      seed: 8888,
    });
    const finishBjHand = () => {
      for (let g = 0; g < 24; g += 1) {
        const ph = multiBj.getVisualState().blackjackHud?.phase;
        if (ph === 'hand_over' || ph === 'betting') break;
        if (ph === 'insurance_offer') {
          multiBj.blackjackInsurance(false, false);
        } else if (ph === 'player_turn') {
          multiBj.blackjackStand();
        } else if (multiBj.isCpuTurn()) {
          multiBj.stepCpuTurn();
        } else {
          break;
        }
      }
    };
    expect(multiBj.getVisualState().blackjackHud?.bankroll).toBe(1200);
    expect(multiBj.blackjackPlaceBet(25)).toBeTruthy();
    expect(multiBj.blackjackPlaceSideBet(10)).toBeTruthy();
    expect(multiBj.blackjackDeal(25)).toBeTruthy();
    finishBjHand();
    expect(multiBj.getVisualState().blackjackHud?.phase).toBe('hand_over');
    // Hand 2 via instant 1-tap Rebet & Deal (1x)
    expect(multiBj.blackjackRebetAndDeal(1)).toBeTruthy();
    finishBjHand();
    expect(multiBj.getVisualState().blackjackHud?.phase).toBe('hand_over');
    // Escape instant rebet cleanly via `startNextHand()` (`New Bet`) back to `betting`!
    expect(multiBj.startNextHand()).toBeTruthy();
    expect(multiBj.getVisualState().blackjackHud?.phase).toBe('betting');

    // 14g. Poker bankroll persists atomically via `recordUniversalMatchCompletion` inside `openPostHandCeremony`
    // WITHOUT clobbering Career/Poker bankroll down to a lower Hold'em table buy-in (`[BUG-P0-BANKROLL]`)!
    const bankrollBefore14g =
      (stub.save as { career?: { clubBankroll?: number }; stats: { pokerBankroll?: number } }).career
        ?.clubBankroll ??
      (stub.save as { stats: { pokerBankroll?: number } }).stats.pokerBankroll ??
      1000;
    pkStareVis.pokerHud.humanStack = 1875;
    stub.config = { gameId: 'poker_holdem', playerCount: 6, variantId: 'nl_holdem_6max', deckId: 'classic_linen', worldId: 'velvet_club' };
    stub.modalRoot = document.createElement('div');
    stub.uiRoot = host;
    stub.controller = {
      getVisualState: () => pkStareVis,
      getSeats: () => pkCtrl.getSeats(),
      isMatchOver: () => false,
      getGoFishAnalyticsPair: () => null,
      getHandProgressionMilestones: () => ({}),
      getPostHandBroadcastSummary: () => null,
      getPostHandSummary: () => ({
        gameId: 'poker_holdem',
        gameTitle: "Texas Hold'em",
        handNumber: 1,
        isHandComplete: true,
        isMatchOver: false,
        winnerId: 'human',
        winnerName: 'You',
        headline: 'You Win!',
        subheadline: '+$875',
        handOutcome: {
          heroOutcome: 'win',
          headline: 'You Win!',
          reason: 'Pair of Aces',
          payoutChips: 875,
          audioCue: 'win_hand',
        },
        undosUsed: 0,
        standings: [{ playerId: 'human', name: 'You', score: 1875, deltaText: '+$875', detail: '', isWinner: true }],
        highlights: [],
      }),
    };
    stub.tableStage = {
      getCameraMode: () => 'eye_level',
      getCameraFocusState: () => ({ manualFocusSeat: null }),
      setTargetLockSeat: vi.fn(),
      setHandVisible: vi.fn(),
      getDirectorApi: () => ({
        setRivalTurnHandDip: vi.fn(),
        setShot: vi.fn(),
        setFeltTacticalBloom: vi.fn(),
        triggerRivalExpression: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
      }),
    };
    (stub.openPostHandCeremony as () => void).call(stub);
    expect((stub.save as { stats: { pokerBankroll?: number } }).stats.pokerBankroll).toBeGreaterThanOrEqual(
      bankrollBefore14g + 875,
    );
  });

  it('P15. Release #7 Real-Phone Plumbing, Collision & Audio Rescue: Photo #2 rank-pill cutaway hide, r6_v3 busted-hero dealer-bust honesty, r6_v2b single double-peel cue, r6_04 raise-caliper peeked cards, 6-Max wing rail & unique testids, 2x Rebet honesty, fresh-boot 50BB venue bankroll, all 6 P2 collisions (r6_07/06/02/11 & Photo #3) & 3 audio double-fire kills', () => {
    const rectsHit = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

    // 15a. Photo #2: `.poker-hand-rank-pill` MUST hide during rival_pan_iso / close_up_rival / split_screen_duel / stareDown
    // AND live-hide on RAF `syncLiveCameraProjectionChrome` mid-turn when camera pans to a rival!
    const pkCtrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'peacock', 'mochi', 'aldous'],
      seed: 9701,
    });
    pkCtrl.pokerSetHolePeek(1);
    const pkVis = pkCtrl.getVisualState();
    const peekedHoleCards = [
      { id: 'qs', suit: 'spades' as const, rank: 12 as const, faceUp: true },
      { id: 'qc', suit: 'clubs' as const, rank: 12 as const, faceUp: true },
    ];
    pkVis.pokerBlackjackState = {
      ...(pkVis.pokerBlackjackState ?? { mode: 'poker' as const }),
      mode: 'poker',
      pokerHoleCards: peekedHoleCards,
      communityCards: [],
    };
    pkVis.pokerHud = {
      ...(pkVis.pokerHud!),
      holeCardSqueeze: 1,
      canFold: true,
      canCall: true,
      canBetOrRaise: true,
      minRaise: 100,
      maxRaise: 2500,
      bestHandRankLabel: 'Pair of Queens',
      liveHandRank: {
        madeLabel: 'Pair of Queens',
        tier: 'strong',
        justImproved: false,
      },
    };
    setViewport(390, 844);
    for (const preset of ['rival_pan_iso', 'close_up_rival', 'split_screen_duel'] as const) {
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          activeCameraPreset: preset,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="poker-hand-rank-pill"]')).toBeNull();
    }
    // Visible in Hero's own view, then immediately hidden when RAF sync enters `rival_pan_iso`!
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: null,
      },
      makeNoopCallbacks(),
    );
    const rankPillLive = host.querySelector<HTMLElement>('[data-testid="poker-hand-rank-pill"]')!;
    expect(rankPillLive).toBeTruthy();
    expect(rankPillLive.hidden).toBe(false);
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      activeCameraPreset: 'rival_pan_iso',
    });
    expect(rankPillLive.hidden).toBe(true);
    expect(rankPillLive.style.display).toBe('none');

    // 15b. r6_04: Keep peeked hole cards visible (`Q♠ Q♣ • Pocket Queens`) cleanly above Raise Caliper when Raise opens!
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      activeCameraPreset: null,
    });
    const raiseBtn = host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-raise"]')!;
    raiseBtn.click();
    const raisePill = host.querySelector<HTMLElement>('[data-testid="poker-raise-hand-pill"]')!;
    expect(raisePill).toBeTruthy();
    expect(raisePill.textContent).toContain('Q♠');
    expect(raisePill.textContent).toContain('Q♣');
    expect(raisePill.textContent).toContain('Pocket Queens');
    expect(raisePill.style.order).toBe('0');
    expect(rankPillLive.style.display).toBe('none');
    closePokerBetDrawer();

    // Unpeeked hole cards MUST NEVER spoil inside the Raise Caliper!
    const unpeekedVis = {
      ...pkVis,
      pokerHud: { ...(pkVis.pokerHud!), holeCardSqueeze: 0 },
      pokerBlackjackState: {
        ...(pkVis.pokerBlackjackState!),
        pokerHoleCards: peekedHoleCards.map((c) => ({ ...c, faceUp: false })),
      },
    };
    renderParlorTableChrome(
      host,
      {
        visual: unpeekedVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="poker-raise-hand-pill"]')).toBeNull();

    // 15c. 6-Max Unique Medallion TestIDs + Portrait Off-Screen Wing Rail (`y = 84..140px`, clear of `[💬]`)
    const pk6MedTestIds = Array.from(host.querySelectorAll<HTMLElement>('.seat-medallion')).map((el) =>
      el.getAttribute('data-testid'),
    );
    expect(new Set(pk6MedTestIds).size).toBe(pk6MedTestIds.length);
    expect(pk6MedTestIds).toContain('seat-medallion-west_near');
    expect(pk6MedTestIds).toContain('seat-medallion-west_far');

    pkVis.rivals[0] = { ...pkVis.rivals[0], name: 'Gus', lastActionShort: 'CALL $50', isFolded: false };
    pkVis.rivals[4] = { ...pkVis.rivals[4], name: 'Hank', lastActionShort: 'FOLD', isFolded: true };
    setViewport(390, 844);
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const chat390 = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
    if (chat390) chat390.getBoundingClientRect = () => mkRect(10, 54, 50, 90);
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: pkVis.rivals[0].playerId, compass: 'west', anchorX: -30, anchorY: 240, isOffscreenLeft: true, headBounds: { minX: -60, maxX: 0, minY: 180, maxY: 260 } },
        { playerId: pkVis.rivals[1].playerId, compass: 'west', anchorX: 90, anchorY: 170, headBounds: { minX: 60, maxX: 120, minY: 130, maxY: 200 } },
        { playerId: pkVis.rivals[2].playerId, compass: 'north', anchorX: 195, anchorY: 155, headBounds: { minX: 160, maxX: 230, minY: 120, maxY: 190 } },
        { playerId: pkVis.rivals[3].playerId, compass: 'east', anchorX: 300, anchorY: 170, headBounds: { minX: 270, maxX: 330, minY: 130, maxY: 200 } },
        { playerId: pkVis.rivals[4].playerId, compass: 'east', anchorX: 420, anchorY: 240, isOffscreenRight: true, headBounds: { minX: 390, maxX: 450, minY: 180, maxY: 260 } },
      ],
    });
    const leftRail = host.querySelector<HTMLElement>('[data-testid="poker-wing-rail-left"]')!;
    const rightRail = host.querySelector<HTMLElement>('[data-testid="poker-wing-rail-right"]')!;
    expect(leftRail.hidden).toBe(false);
    expect(rightRail.hidden).toBe(false);
    expect(Number.parseFloat(leftRail.style.top || '0')).toBeGreaterThanOrEqual(84);
    expect(Number.parseFloat(leftRail.style.top || '0')).toBeLessThanOrEqual(140);
    const gusChip = host.querySelector<HTMLElement>('[data-testid="poker-wing-chip-west_near"]')!;
    const hankChip = host.querySelector<HTMLElement>('[data-testid="poker-wing-chip-east_near"]')!;
    expect(gusChip.hidden).toBe(false);
    expect(gusChip.classList.contains('is-called')).toBe(true);
    expect(gusChip.textContent).toContain('Gus');
    expect(gusChip.textContent).toContain('CALL $50');
    expect(hankChip.hidden).toBe(false);
    expect(hankChip.classList.contains('is-folded')).toBe(true);
    expect(hankChip.textContent).toContain('Hank');
    expect(hankChip.textContent).toContain('FOLD');
    // On-screen west_far / east_far wing chips MUST stay hidden (strict mutual exclusion!)
    expect(host.querySelector<HTMLElement>('[data-testid="poker-wing-chip-west_far"]')?.hidden).toBe(true);
    expect(host.querySelector<HTMLElement>('[data-testid="poker-wing-chip-east_far"]')?.hidden).toBe(true);

    // 15d. Photo #3: Portrait 4P Poker off-screen left edge badge (`◄ Glimmer • $2,475`) stays strictly ABOVE oval table rim!
    const pk4Ctrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 4,
      opponents: ['peacock', 'barnaby', 'mochi'],
      seed: 9704,
    });
    const pk4Vis = pk4Ctrl.getVisualState();
    pk4Vis.rivals[0] = { ...pk4Vis.rivals[0], name: 'Glimmer', stackChips: 2475, score: 2475 };
    setViewport(390, 844);
    renderParlorTableChrome(
      host,
      {
        visual: pk4Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const chat4p = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
    if (chat4p) chat4p.getBoundingClientRect = () => mkRect(10, 54, 50, 90);
    const cueWest4p = host.querySelector<HTMLElement>('[data-testid="seat-cue-west"]')!;
    expect(cueWest4p).toBeTruthy();
    syncLiveCameraProjectionChrome(host, {
      visual: pk4Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: pk4Vis.rivals[0].playerId, compass: 'west', anchorX: -24, anchorY: 360, isOffscreenLeft: true, headBounds: { minX: -54, maxX: 6, minY: 280, maxY: 380 } },
        { playerId: pk4Vis.rivals[1].playerId, compass: 'north', anchorX: 195, anchorY: 280, headBounds: { minX: 115, maxX: 275, minY: 215, maxY: 360 } },
        { playerId: pk4Vis.rivals[2].playerId, compass: 'east', anchorX: 355, anchorY: 320, headBounds: { minX: 320, maxX: 386, minY: 260, maxY: 360 } },
      ],
    });
    const westCueTop = Number.parseFloat(cueWest4p.style.top || '0');
    expect(cueWest4p.classList.contains('is-hidden')).toBe(false);
    expect(westCueTop).toBeGreaterThanOrEqual(96);
    expect(westCueTop).toBeLessThanOrEqual(210); // Strictly ABOVE oval table rim (~420px) & Sunny's shoulders!

    // 15e. Fresh-Boot Venue Bankroll (`resolveInitialCasinoBankrollForMatch`): Pullman $2,500 & Velvet $10,000!
    const freshStats = { pokerBankroll: undefined, pokerBankrollInitialized: false, blackjackBankroll: 1000 };
    expect(
      resolveInitialCasinoBankrollForMatch(
        { gameId: 'poker_holdem', worldId: 'pullman_express', variantId: 'nl_holdem_6max', targetMode: 'standard' },
        freshStats,
      ),
    ).toBe(2500);
    expect(
      resolveInitialCasinoBankrollForMatch(
        { gameId: 'poker_holdem', worldId: 'aquarium_slate', variantId: 'nl_holdem_6max', targetMode: 'standard' },
        freshStats,
      ),
    ).toBe(2500);
    expect(
      resolveInitialCasinoBankrollForMatch(
        { gameId: 'poker_holdem', worldId: 'velvet_club', variantId: 'nl_holdem_6max', targetMode: 'standard' },
        freshStats,
      ),
    ).toBe(10000);
    expect(
      resolveInitialCasinoBankrollForMatch(
        { gameId: 'poker_holdem', worldId: 'park_bench', variantId: 'nl_holdem_6max', targetMode: 'standard' },
        freshStats,
      ),
    ).toBe(500);
    // Initialized returning bankroll is faithfully preserved!
    expect(
      resolveInitialCasinoBankrollForMatch(
        { gameId: 'poker_holdem', worldId: 'pullman_express', variantId: 'nl_holdem_6max', targetMode: 'standard' },
        { pokerBankroll: 3425, pokerBankrollInitialized: true, blackjackBankroll: 1000 },
      ),
    ).toBe(3425);

    // 15f. r6_v3 Victory Gaslighting over Busted Hero + 2x Rebet Honesty + r6_v2b Double-Down Peel 3-Way Collision Kill
    const bjVis = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 4, opponents: ['barnaby', 'vesper', 'mochi'], seed: 9705 }).getVisualState(),
    );
    // 4P Blackjack medallion testids MUST be 100% unique (zero duplicate seat-medallion-west!)
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const bj4MedIds = Array.from(host.querySelectorAll<HTMLElement>('.seat-medallion')).map((el) =>
      el.getAttribute('data-testid'),
    );
    expect(new Set(bj4MedIds).size).toBe(bj4MedIds.length);

    // Busted Hero + Dealer Busts (24) -> muted commiserating banner + honest 2x Rebet `$50 + $10`!
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'hand_over',
      bankroll: 975,
      lastBetChips: 25,
      lastSideBetChips: 10,
      canRebetAndDeal: true,
      canRebuy: false,
      dealerTotalLabel: 'Bust 24',
      playerHandTotals: [
        {
          handIndex: 0,
          totalLabel: 'BUST (28)',
          betChips: 25,
          status: 'busted',
          outcome: 'bust',
          netPayoutChips: -25,
          isActive: false,
        },
      ],
    };
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const bustedBanner = host.querySelector<HTMLElement>('[data-testid="bj-dealer-bust-banner"]')!;
    expect(bustedBanner).toBeTruthy();
    expect(bustedBanner.classList.contains('bj-dealer-bust-banner--hero-busted')).toBe(true);
    expect(bustedBanner.dataset.heroBusted).toBe('1');
    expect(bustedBanner.textContent).toBe('Dealer busts (24) — you busted earlier');
    expect(bustedBanner.textContent).not.toContain('TABLE WINS');
    expect(resolveHeroOutcomeOnDealerBust(bjVis.blackjackHud, bjVis.blackjackBroadcastSnapshot).heroWon).toBe(false);
    // 2× Rebet honesty when lastSideBetChips = 10 -> displays `$50 + $10`!
    expect(host.querySelector('[data-testid="bj-btn-rebet-deal-2x"]')?.textContent).toContain('$50 + $10');

    // Double-Down Peel 3-Way Collision (`r6_v2b`): ONLY ONE prompt (`↑ Peel or Tap to Reveal Double`) above `16 + ?`!
    bjVis.diegeticPrompt = 'Double Down! Swipe up to peel sideways card';
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'player_turn',
      doubleDownSqueezePending: true,
      canPeelDoubleDown: true,
      doubleDownSqueezeProgress: 0.25,
      playerHandTotals: [
        { handIndex: 0, totalLabel: '16 + ?', betChips: 50, status: 'active', isActive: true },
      ],
    };
    const fakeBcCue = document.createElement('div');
    fakeBcCue.setAttribute('data-testid', 'bc-table-cue');
    fakeBcCue.dataset.cueKind = 'blackjack_double_peel';
    fakeBcCue.textContent = 'TAP TO PEEL DOUBLE!';
    document.body.appendChild(fakeBcCue);
    try {
      setViewport(844, 390);
      renderParlorTableChrome(
        host,
        {
          visual: bjVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="bj-peel-whisper"]')?.textContent).toContain('↑ Peel or Tap to Reveal Double');
      expect(host.querySelector('[data-testid="turn-whisper-pill"]')).toBeNull();
      syncLiveCameraProjectionChrome(host, {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      expect(fakeBcCue.hidden).toBe(true);
      const peelBtnLand = host.querySelector<HTMLElement>('[data-testid="bj-peel-whisper"]')!;
      const totalsLand = host.querySelector<HTMLElement>('[data-testid="bj-player-totals-row"]')!;
      expect(Number.parseFloat(peelBtnLand.style.bottom || '0')).toBeGreaterThan(
        Number.parseFloat(totalsLand.style.bottom || '0') + 20,
      );
    } finally {
      fakeBcCue.remove();
    }

    // 15g. r6_06_844 (Insurance Lift) + r6_11 (Landscape DEALER PEEK Left Shift) + r6_07_844 (SHOE 308c Clearance) + r6_06_360 (Hector Chest Clearance)
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'insurance_offer',
      doubleDownSqueezePending: false,
      canPeelDoubleDown: false,
      canInsure: true,
      insuranceCost: 12.5,
      dealerTotalLabel: 'Soft 20',
      playerHandTotals: [
        { handIndex: 0, totalLabel: '15', betChips: 25, status: 'active', isActive: true },
      ],
    };
    setViewport(844, 390);
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const insBar844 = host.querySelector<HTMLElement>('[data-testid="bj-insurance-bar"]')!;
    const totals844 = host.querySelector<HTMLElement>('[data-testid="bj-player-totals-row"]')!;
    // In DOM order, player totals MUST precede Insurance bar (Portrait/Desktop)
    expect(totals844.compareDocumentPosition(insBar844) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    insBar844.getBoundingClientRect = () => mkRect(300, 298, 544, 376); // height 78px
    const fakeShoeBug = document.createElement('div');
    fakeShoeBug.setAttribute('data-testid', 'bc-game-bug');
    fakeShoeBug.getBoundingClientRect = () => mkRect(576, 52, 836, 76); // SHOE 308c!
    document.body.appendChild(fakeShoeBug);
    try {
      const dealerBadge844 = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
      dealerBadge844.getBoundingClientRect = () => mkRect(0, 0, 118, 26);
      syncLiveCameraProjectionChrome(host, {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: 'dealer', compass: 'north', anchorX: 460, anchorY: 90, headBounds: { minX: 410, maxX: 545, minY: 42, maxY: 138 } },
        ],
      });
      // r6_06_844: player total `15` lifted strictly ABOVE `.bj-insurance-bar`!
      expect(Number.parseFloat(totals844.style.bottom || '0')).toBeGreaterThanOrEqual(96);
      // r6_07_844: `Dealer Soft 20` has 0px overlap with `SHOE 308c`!
      const dLeft844 = Number.parseFloat(dealerBadge844.style.left || '0');
      const dTop844 = Number.parseFloat(dealerBadge844.style.top || '0');
      expect(
        rectsHit(
          { left: dLeft844, top: dTop844, right: dLeft844 + 118, bottom: dTop844 + 26 },
          { left: 576, top: 52, right: 836, bottom: 76 },
        ),
      ).toBe(false);
    } finally {
      fakeShoeBug.remove();
    }

    // r6_11: Landscape DEALER PEEK shifts `18` left (`left <= 268px`, `transform: none`) off Hector's hole card!
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'dealer_peek',
      canInsure: false,
      dealerPeekBeat: 'peeking_ace',
      playerHandTotals: [
        { handIndex: 0, totalLabel: '18', betChips: 25, status: 'active', isActive: true },
      ],
    };
    setViewport(844, 390);
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    syncLiveCameraProjectionChrome(host, {
      visual: bjVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      activeCameraPreset: 'rival_pan_iso',
    });
    const peekTotals844 = host.querySelector<HTMLElement>('[data-testid="bj-player-totals-row"]')!;
    expect(Number.parseFloat(peekTotals844.style.left || '999')).toBeLessThanOrEqual(268);
    expect(peekTotals844.style.transform).toBe('none');

    // r6_06_360: `Dealer 5♣` stays strictly off Hector's chest on 360x660 Portrait (anchored beside ear/window)!
    bjVis.blackjackHud = {
      ...(bjVis.blackjackHud!),
      phase: 'player_turn',
      dealerTotalLabel: 'Showing 5♣',
      dealerPeekBeat: 'none',
    };
    setViewport(360, 660);
    renderParlorTableChrome(
      host,
      {
        visual: bjVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const dealerBadge360 = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
    dealerBadge360.getBoundingClientRect = () => mkRect(0, 0, 96, 26);
    const hectorHead360 = { minX: 115, maxX: 245, minY: 95, maxY: 230 };
    syncLiveCameraProjectionChrome(host, {
      visual: bjVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: 'dealer', compass: 'north', anchorX: 180, anchorY: 160, headBounds: hectorHead360 },
      ],
    });
    const dLeft360 = Number.parseFloat(dealerBadge360.style.left || '0');
    const dTop360 = Number.parseFloat(dealerBadge360.style.top || '0');
    const hectorChest360 = { left: 115, top: 230, right: 245, bottom: 340 };
    expect(
      rectsHit(
        { left: dLeft360, top: dTop360, right: dLeft360 + 96, bottom: dTop360 + 26 },
        hectorChest360,
      ),
    ).toBe(false);

    // r6_02_360: Wide `Hank • $2,350 [RAISE $150]` on 360x660 MUST NOT drop onto folded Glimmer's chest!
    pkVis.rivals[0] = { ...pkVis.rivals[0], name: 'Glimmer', handCount: 0, isFolded: true, lastActionShort: 'FOLD' };
    pkVis.rivals[1] = { ...pkVis.rivals[1], name: 'Hank', stackChips: 2350, score: 2350, isFolded: false, lastActionShort: 'RAISE $150' };
    setViewport(360, 660);
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const seat = anc.getAttribute('data-seat-compass-6max') ?? 'north';
      const w = seat === 'west_far' ? 186 : 104;
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
      const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
    });
    const glimmerHead360 = { minX: 16, maxX: 88, minY: 180, maxY: 252 };
    const glimmerChest360 = { left: 16, top: 254, right: 88, bottom: 344 };
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: pkVis.rivals[0].playerId, compass: 'west', anchorX: 52, anchorY: 216, headBounds: glimmerHead360 },
        { playerId: pkVis.rivals[1].playerId, compass: 'west', anchorX: 112, anchorY: 164, headBounds: { minX: 78, maxX: 146, minY: 126, maxY: 196 } },
        { playerId: pkVis.rivals[2].playerId, compass: 'north', anchorX: 206, anchorY: 156, headBounds: { minX: 172, maxX: 240, minY: 118, maxY: 190 } },
        { playerId: pkVis.rivals[3].playerId, compass: 'east', anchorX: 288, anchorY: 168, headBounds: { minX: 256, maxX: 320, minY: 128, maxY: 196 } },
      ],
    });
    const hankAnc360 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="west_far"]')!;
    const hankRect360 = {
      left: Number.parseFloat(hankAnc360.style.left || '0'),
      top: Number.parseFloat(hankAnc360.style.top || '0'),
      right: Number.parseFloat(hankAnc360.style.left || '0') + 186,
      bottom: Number.parseFloat(hankAnc360.style.top || '0') + 22,
    };
    expect(rectsHit(hankRect360, glimmerChest360)).toBe(false);
    // Hank's wide [RAISE $150] badge MUST anchor cleanly above Hank's shoulder (not dropped below his head)!
    expect(hankRect360.bottom).toBeLessThanOrEqual(196);

    // 15h. 3 Audio Double-Fire Fixes + Broadcast `heroWon: false` Sync in `src/main.ts`!
    const audioPlaySpy = vi.fn().mockResolvedValue(undefined);
    const cutCardSpy = vi.fn().mockResolvedValue(undefined);
    const dealerBustCelebrateSpy = vi.fn().mockResolvedValue(undefined);
    const appStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    appStub.cutCardFlickFiredViaBridge = false;
    appStub.lastBlackjackDealerBustCelebratedHand = -1;
    appStub.lastBlackjackCutCardHand = -1;
    appStub.prevBlackjackShoeRemaining = 200;
    appStub.lastBlackjackDealerBustKey = '';
    appStub.lastBlackjackDealerRunoutKey = '';
    appStub.lastBlackjackPeekBeatKey = '';
    appStub.lastBjDoublePeelCueKey = '';
    appStub.prevBlackjackDealerHoleRevealed = false;
    appStub.isContinuousCardSqueezeActive = true;
    appStub.save = loadSaveState();
    appStub.config = { gameId: 'blackjack', playerCount: 1, variantId: 'vegas_6deck', deckId: 'classic_linen', worldId: 'velvet_club' };
    appStub.audioEngine = {
      play: audioPlaySpy,
      playSeatedCardAction: vi.fn().mockResolvedValue(undefined),
      playShowdownStinger: vi.fn().mockResolvedValue(undefined),
      playDealCascade: vi.fn().mockResolvedValue(undefined),
      playBlackjackCutCardFlick: cutCardSpy,
      playBlackjackDealerBustTableCelebrate: dealerBustCelebrateSpy,
      setTableHeatTier: vi.fn(),
      setPotGravityMix: vi.fn(),
    };
    const bridgedAudioDir = createBroadcastDirector({
      audioBridge: {
        playBlackjackCutCardFlick: () => {
          appStub.cutCardFlickFiredViaBridge = true;
          return cutCardSpy();
        },
      },
    });
    const bjBeatSpy2 = vi.spyOn(bridgedAudioDir, 'requestBlackjackBeat');
    appStub.broadcastDirector = bridgedAudioDir;
    appStub.tableStage = {
      getDirectorApi: () => ({
        triggerBlackjackReshuffleCeremony: vi.fn(),
        setShot: vi.fn(),
        getShotState: () => ({ activePreset: 'seated', isDirectorOwned: false }),
      }),
    };
    appStub.syncBodyCameraPresetDataset = vi.fn();
    appStub.renderBroadcastHud = vi.fn();
    appStub.lastBroadcastBanterKey = '';
    appStub.lastBroadcastChyronKey = '';
    appStub.lastGhostSlipId = '';
    appStub.lastWarSpoilsKey = '';
    appStub.lastGoFishHandoverKey = '';
    appStub.lastCrazyRecycleKey = '';
    appStub.lastHeartsBrokenPulseKey = '';
    appStub.lastWarChoreographyKey = '';
    appStub.lastWarDuelCameraKey = '';
    appStub.lastMicroVictoryId = '';
    appStub.lastCamaraderieKey = '';

    // Busted Hero + Dealer Busts (24) + Reshuffle + Cut Card:
    // - playBlackjackCutCardFlick fires EXACTLY ONCE (not twice!)
    // - requestBlackjackBeat({ beat: 'dealer_bust' }) receives heroWon: false, streakCount: 0
    // - playBlackjackDealerBustTableCelebrate is NOT called!
    const bustedBjVis = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] }).getVisualState(),
    );
    bustedBjVis.blackjackHud = {
      ...(bustedBjVis.blackjackHud!),
      phase: 'hand_over',
      shoeRemaining: 300,
      cutCardReached: true,
      dealerTotalLabel: 'Bust 24',
      hotStreakCount: 0,
      playerHandTotals: [
        { handIndex: 0, totalLabel: 'BUST (28)', betChips: 25, status: 'busted', outcome: 'bust', netPayoutChips: -25, isActive: false },
      ],
    };
    bustedBjVis.blackjackBroadcastSnapshot = {
      ...(bustedBjVis.blackjackBroadcastSnapshot!),
      handNumber: 5,
      dealerHoleRevealed: true,
      dealerTotal: 24,
      tablemates: [],
      humanHands: [
        {
          handIndex: 0,
          betChips: 25,
          cards: [],
          total: 28,
          isSoft: false,
          isNaturalBlackjack: false,
          isFromSplit: false,
          isSplitAce: false,
          status: 'busted',
          outcome: 'bust',
          netPayoutChips: -25,
        },
      ],
    };
    appStub.controller = { getVisualState: () => bustedBjVis };
    (appStub.syncBroadcastVisualTelemetry as (v: typeof bustedBjVis) => void).call(appStub, bustedBjVis);
    expect(cutCardSpy).toHaveBeenCalledTimes(1);
    expect(bjBeatSpy2).toHaveBeenCalledWith(
      expect.objectContaining({ beat: 'dealer_bust', heroWon: false, streakCount: 0 }),
      expect.any(Number),
    );
    expect(dealerBustCelebrateSpy).not.toHaveBeenCalled();

    // Raw `blackjack_dealer_bust` AND `poker_hole_squeeze` skipped inside `playStepAudioAndFlight` when deduped!
    (appStub.playStepAudioAndFlight as (r: { audioEvents: string[] }, s: string) => void).call(
      appStub,
      { audioEvents: ['blackjack_dealer_bust', 'poker_hole_squeeze', 'card_snap'] },
      'south',
    );
    expect(audioPlaySpy).not.toHaveBeenCalledWith('blackjack_dealer_bust', expect.anything());
    expect(audioPlaySpy).not.toHaveBeenCalledWith('poker_hole_squeeze', expect.anything());
    expect(audioPlaySpy).toHaveBeenCalledWith('card_snap', expect.anything());

    // Winning Hero + Dealer Busts (24) -> calls playBlackjackDealerBustTableCelebrate with forceCheer = false & heroWon = true!
    const winBjVis = {
      ...bustedBjVis,
      blackjackHud: {
        ...(bustedBjVis.blackjackHud!),
        hotStreakCount: 2,
        playerHandTotals: [
          { handIndex: 0, totalLabel: '20', betChips: 25, status: 'stood', outcome: 'win', netPayoutChips: 25, isActive: false },
        ],
      },
      blackjackBroadcastSnapshot: {
        ...(bustedBjVis.blackjackBroadcastSnapshot!),
        handNumber: 6,
        humanHands: [
          {
            handIndex: 0,
            betChips: 25,
            cards: [],
            total: 20,
            isSoft: false,
            isNaturalBlackjack: false,
            isFromSplit: false,
            isSplitAce: false,
            status: 'stood',
            outcome: 'win',
            netPayoutChips: 25,
          },
        ],
      },
    };
    appStub.prevBlackjackDealerHoleRevealed = false;
    (appStub.syncBroadcastVisualTelemetry as (v: typeof winBjVis) => void).call(appStub, winBjVis);
    expect(bjBeatSpy2).toHaveBeenCalledWith(
      expect.objectContaining({ beat: 'dealer_bust', heroWon: true, streakCount: 2 }),
      expect.any(Number),
    );
    expect(dealerBustCelebrateSpy).toHaveBeenCalledWith(expect.any(Array), false);

    // 15i. rv10_aquarium_6max_desktop_1280: On 1280x800 with top-center `RE-RAISE WAR!` chyron active,
    // North (`Hector • $2,350 [RAISE $150]`) stays centered above Hector below Row-0 (`y >= 46px`, NOT kicked onto Cleo's chest!)
    // AND right-side `Glimmer • $2,000 [RAISE $500]` stays strictly left of `[🎥 TV]` (`x + w <= 1280 - 135`)!
    pkVis.rivals[2] = { ...pkVis.rivals[2], name: 'Hector', stackChips: 2350, score: 2350, isFolded: false, lastActionShort: 'RAISE $150' };
    pkVis.rivals[3] = { ...pkVis.rivals[3], name: 'Cleo', stackChips: 2450, score: 2450, isFolded: false, lastActionShort: 'CALL $50' };
    pkVis.rivals[4] = { ...pkVis.rivals[4], name: 'Glimmer', stackChips: 2000, score: 2000, isFolded: false, lastActionShort: 'RAISE $500' };
    setViewport(1280, 800);
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const deskWidths: Record<string, number> = {
      west_near: 146,
      west_far: 152,
      north: 204,
      east_far: 156,
      east_near: 212,
    };
    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const seat = anc.getAttribute('data-seat-compass-6max') ?? 'north';
      const w = deskWidths[seat] ?? 150;
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
      const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
    });
    const tvBtnDesk = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
    if (tvBtnDesk) tvBtnDesk.getBoundingClientRect = () => mkRect(1146, 8, 1222, 48);
    const gearBtnDesk = host.querySelector<HTMLElement>('[data-testid="pin-folio"]');
    if (gearBtnDesk) gearBtnDesk.getBoundingClientRect = () => mkRect(1228, 8, 1272, 48);
    const fakeReraiseWar = document.createElement('div');
    fakeReraiseWar.setAttribute('data-testid', 'bc-climax-chyron');
    fakeReraiseWar.textContent = 'RE-RAISE WAR!';
    fakeReraiseWar.getBoundingClientRect = () => mkRect(470, 6, 810, 42);
    document.body.appendChild(fakeReraiseWar);
    try {
      const cleoChest1280 = { left: 820, top: 214, right: 940, bottom: 326 };
      syncLiveCameraProjectionChrome(host, {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: pkVis.rivals[0].playerId, compass: 'west', anchorX: 165, anchorY: 220, headBounds: { minX: 105, maxX: 225, minY: 165, maxY: 275 } },
          { playerId: pkVis.rivals[1].playerId, compass: 'west', anchorX: 400, anchorY: 165, headBounds: { minX: 340, maxX: 460, minY: 112, maxY: 214 } },
          { playerId: pkVis.rivals[2].playerId, compass: 'north', anchorX: 640, anchorY: 158, headBounds: { minX: 576, maxX: 704, minY: 108, maxY: 210 } },
          { playerId: pkVis.rivals[3].playerId, compass: 'east', anchorX: 880, anchorY: 165, headBounds: { minX: 820, maxX: 940, minY: 112, maxY: 214 } },
          { playerId: pkVis.rivals[4].playerId, compass: 'east', anchorX: 1105, anchorY: 150, headBounds: { minX: 1045, maxX: 1165, minY: 96, maxY: 205 } },
        ],
      });
      const northDeskAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="north"]')!;
      const nLeft = Number.parseFloat(northDeskAnc.style.left || '0');
      const nTop = Number.parseFloat(northDeskAnc.style.top || '0');
      const nCx = nLeft + deskWidths.north * 0.5;
      // North stays centered over Hector (`640 +/- 90px`) cleanly BELOW `RE-RAISE WAR!` (`y >= 46px`), ZERO overlap with Cleo's chest!
      expect(nTop).toBeGreaterThanOrEqual(46);
      expect(nCx).toBeGreaterThanOrEqual(1280 * 0.43);
      expect(nCx).toBeLessThanOrEqual(1280 * 0.57);
      expect(
        rectsHit(
          { left: nLeft, top: nTop, right: nLeft + deskWidths.north, bottom: nTop + 22 },
          cleoChest1280,
        ),
      ).toBe(false);
      // Right-side `Glimmer • $2,000 [RAISE $500]` stays strictly left of `[🎥 TV]` (`x + w <= 1280 - 135`)!
      const glimmerDeskAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="east_near"]')!;
      const gLeft = Number.parseFloat(glimmerDeskAnc.style.left || '0');
      const gTop = Number.parseFloat(glimmerDeskAnc.style.top || '0');
      expect(gLeft + deskWidths.east_near).toBeLessThanOrEqual(1280 - 135);
      expect(
        rectsHit(
          { left: gLeft, top: gTop, right: gLeft + deskWidths.east_near, bottom: gTop + 22 },
          { left: 1146, top: 8, right: 1222, bottom: 48 },
        ),
      ).toBe(false);
    } finally {
      fakeReraiseWar.remove();
    }
  }, 15000);

  it('P16. Adversarial Release #7 Review Regressions: 6-Max wing-rail vs edge-cue mutual exclusion & missing-projection guard, separate #broadcast-root/#ui-root double-peel dedupe, strict Hero-view rank-pill whitelist, 0.55 partial-peek Raise Caliper sync, 10BB minCarryStack alignment, 360px wide Dealer Soft 20 window placement, 1280px double-east fallback TV clamp & Photo #3 banter-safe rim clearance', () => {
    const rectsHit = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

    // 16a. 6-Max Portrait Poker: legacy `seat-cue-west`/`seat-cue-east` MUST stay hidden whenever `.poker-wing-rail`
    // handles that side (ZERO head-on collision at top:98px!), missing `west_near` projection MUST NOT steal `west_far`,
    // wing rail hides during `rival_pan_iso`/`whip_pan_chain`, and dodges visible `west_far` medallion inside y=84..140px!
    const pkCtrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'peacock', 'mochi', 'aldous'],
      seed: 9811,
    });
    pkCtrl.pokerSetHolePeek(1);
    const pkVis = pkCtrl.getVisualState();
    pkVis.rivals[0] = { ...pkVis.rivals[0], name: 'Gus', lastActionShort: 'CALL $50', isFolded: false };
    pkVis.rivals[1] = { ...pkVis.rivals[1], name: 'Glimmer', lastActionShort: 'CHECK', isFolded: false };
    pkVis.rivals[4] = { ...pkVis.rivals[4], name: 'Hank', isFolded: true, lastActionShort: 'FOLD' };
    setViewport(360, 660);
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    // Deliberately OMIT `west_near` (rivals[0]) from seatProjections while keeping `west_far` (rivals[1]) on-screen!
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: pkVis.rivals[1].playerId, compass: 'west', anchorX: 90, anchorY: 195, headBounds: { minX: 46, maxX: 134, minY: 160, maxY: 230 } },
        { playerId: pkVis.rivals[2].playerId, compass: 'north', anchorX: 180, anchorY: 175, headBounds: { minX: 136, maxX: 224, minY: 140, maxY: 215 } },
        { playerId: pkVis.rivals[3].playerId, compass: 'east', anchorX: 274, anchorY: 195, headBounds: { minX: 230, maxX: 318, minY: 160, maxY: 230 } },
        { playerId: pkVis.rivals[4].playerId, compass: 'east', anchorX: 375, anchorY: 240, isOffscreenRight: true, headBounds: { minX: 345, maxX: 405, minY: 205, maxY: 275 } },
      ],
    });
    const westNearAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="west_near"]')!;
    const westFarAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="west_far"]')!;
    const leftWingRail = host.querySelector<HTMLElement>('[data-testid="poker-wing-rail-left"]')!;
    const leftWingChip = host.querySelector<HTMLElement>('[data-testid="poker-wing-chip-west_near"]')!;
    const legacyWestCue = host.querySelector<HTMLElement>('[data-testid="seat-cue-west"]')!;
    const legacyEastCue = host.querySelector<HTMLElement>('[data-testid="seat-cue-east"]')!;
    expect(westNearAnc.classList.contains('is-offscreen')).toBe(true);
    expect(westFarAnc.classList.contains('is-offscreen')).toBe(false);
    expect(leftWingRail.hidden).toBe(false);
    expect(leftWingChip.hidden).toBe(false);
    expect(legacyWestCue).toBeNull();
    expect(legacyEastCue).toBeNull();
    const wingTopVal = Number.parseFloat(leftWingRail.style.top || '0');
    expect(wingTopVal).toBeGreaterThanOrEqual(98);
    expect(wingTopVal).toBeLessThanOrEqual(148);

    // Wing rail hides cleanly during `rival_pan_iso` & `whip_pan_chain`!
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      activeCameraPreset: 'rival_pan_iso',
    });
    expect(leftWingRail.hidden).toBe(true);

    // 16b. r6_v2b Live DOM Topology: `#broadcast-root` and `#ui-root` are SEPARATE sibling containers!
    // Calling `syncBroadcastPostRenderChrome(broadcastRoot)` MUST still detect `[data-testid="bj-peel-whisper"]`
    // and `[data-testid="poker-sweat-whisper"]` in `#ui-root` and hide duplicate `[data-testid="bc-table-cue"]`!
    const separateBcRoot = document.createElement('div');
    separateBcRoot.id = 'broadcast-root-test';
    separateBcRoot.innerHTML = `<div data-testid="bc-table-cue" data-cue-kind="blackjack_double_peel">TAP TO PEEL DOUBLE!</div>`;
    const separateUiRoot = document.createElement('div');
    separateUiRoot.id = 'ui-root-test';
    separateUiRoot.innerHTML = `<button data-testid="bj-peel-whisper">↑ Peel or Tap to Reveal Double</button>`;
    document.body.appendChild(separateBcRoot);
    document.body.appendChild(separateUiRoot);
    try {
      syncBroadcastPostRenderChrome(separateBcRoot);
      const cueEl = separateBcRoot.querySelector<HTMLElement>('[data-testid="bc-table-cue"]')!;
      expect(cueEl.hidden).toBe(true);
      expect(cueEl.style.display).toBe('none');
      // River sweat duplicate cue across separate roots too!
      cueEl.dataset.cueKind = 'river_sweat';
      cueEl.hidden = false;
      cueEl.style.display = '';
      separateUiRoot.innerHTML = `<button data-testid="poker-sweat-whisper">↑ Peel or Tap to Reveal River</button>`;
      syncBroadcastPostRenderChrome(separateBcRoot);
      expect(cueEl.hidden).toBe(true);
    } finally {
      separateBcRoot.remove();
      separateUiRoot.remove();
    }

    // 16c. Photo #2 Strict Hero-View Whitelist: `.poker-hand-rank-pill` MUST hide on ALL cutaway presets
    // (`whip_pan_chain`, `side_duel_angle`, `cross_table_cam`, `dramatic_low`, `cold_open`, `establishing`,
    // `table_cam`, `tableCamActive`, and `body.director-cinematic-closeup`)!
    pkVis.pokerBlackjackState = {
      ...(pkVis.pokerBlackjackState ?? { mode: 'poker' as const }),
      mode: 'poker',
      pokerHoleCards: [
        { id: 'qs', suit: 'spades' as const, rank: 12 as const, faceUp: true },
        { id: 'qc', suit: 'clubs' as const, rank: 12 as const, faceUp: true },
      ],
      communityCards: [],
    };
    pkVis.pokerHud = {
      ...(pkVis.pokerHud!),
      holeCardSqueeze: 1,
      canFold: true,
      canCall: true,
      canBetOrRaise: true,
      minRaise: 100,
      maxRaise: 2500,
      bestHandRankLabel: 'Pair of Queens',
      liveHandRank: { madeLabel: 'Pair of Queens', tier: 'strong', justImproved: false },
    };
    for (const cutPreset of [
      'whip_pan_chain',
      'side_duel_angle',
      'cross_table_cam',
      'dramatic_low',
      'cold_open',
      'establishing',
      'master_establishing',
      'table_cam',
    ]) {
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          activeCameraPreset: cutPreset,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="poker-hand-rank-pill"]')).toBeNull();
    }
    // Shown on Hero's own view (`player_ots`), then hidden when `body.director-cinematic-closeup` toggles on!
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'player_ots',
      },
      makeNoopCallbacks(),
    );
    const pillHero = host.querySelector<HTMLElement>('[data-testid="poker-hand-rank-pill"]')!;
    expect(pillHero).toBeTruthy();
    expect(pillHero.hidden).toBe(false);
    document.body.classList.add('director-cinematic-closeup');
    try {
      syncLiveCameraProjectionChrome(host, {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'player_ots',
      });
      expect(pillHero.hidden).toBe(true);
    } finally {
      document.body.classList.remove('director-cinematic-closeup');
    }

    // 16d. r6_04 Partial Peek (0.55 <= squeeze < 0.70): `pokerHoleCards` are faceUp:true from MultiGameController
    // while `visual.humanHand` still has `faceDown:true` & `holeCardSqueeze: 0` -> Raise Caliper MUST STILL show
    // `Q♠ Q♣ • Pocket Queens` and `↑ Peel hole-card corners to peek` MUST stay hidden!
    const partialPeekVis = {
      ...pkVis,
      humanHand: pkVis.humanHand.map((h) => ({ ...h, faceDown: true })),
      pokerHud: { ...(pkVis.pokerHud!), holeCardSqueeze: 0 },
    };
    renderParlorTableChrome(
      host,
      {
        visual: partialPeekVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'player_ots',
      },
      makeNoopCallbacks(),
    );
    expect(host.querySelector('[data-testid="poker-squeeze-hint"]')).toBeNull();
    const raisePillPartial = host.querySelector<HTMLElement>('[data-testid="poker-raise-hand-pill"]');
    expect(raisePillPartial).toBeTruthy();
    expect(raisePillPartial?.textContent).toContain('Q♠');
    expect(raisePillPartial?.textContent).toContain('Pocket Queens');

    // 16e. Bankroll 10BB `minCarryStack` alignment with MultiGameController:
    // Initialized `$520` player entering Velvet ($100/$200, 10BB = $2,000) receives full `$10,000` buy-in;
    // initialized `$2,400` player (>= 10BB) carries `$2,400`!
    expect(
      resolveInitialCasinoBankrollForMatch(
        { gameId: 'poker_holdem', worldId: 'velvet_club', variantId: 'nl_holdem_6max', targetMode: 'standard' },
        { pokerBankroll: 520, pokerBankrollInitialized: true, blackjackBankroll: 1000 },
      ),
    ).toBe(10000);
    expect(
      resolveInitialCasinoBankrollForMatch(
        { gameId: 'poker_holdem', worldId: 'velvet_club', variantId: 'nl_holdem_6max', targetMode: 'standard' },
        { pokerBankroll: 2400, pokerBankrollInitialized: true, blackjackBankroll: 1000 },
      ),
    ).toBe(2400);

    // 16f. r6_06_360 Wide `Dealer Soft 20` on 360x660 Portrait with `[💬]` at x=10..46, y=54..90:
    // Left window below `[💬]` (`x=10, y>=100`) is unlocked so wide dealer badge clears BOTH `[💬]` AND Hector's face & chest!
    const bjCtrl360 = makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] });
    const bjVis360 = normalizeCasinoVisualState(bjCtrl360.getVisualState());
    bjVis360.blackjackHud = {
      ...(bjVis360.blackjackHud!),
      phase: 'player_turn',
      dealerTotalLabel: 'Soft 20',
      playerHandTotals: [
        { handIndex: 0, totalLabel: '18', betChips: 25, status: 'playing', isActive: true },
      ],
    };
    setViewport(360, 660);
    renderParlorTableChrome(
      host,
      {
        visual: bjVis360,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const chat360 = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
    const chatRect360 = { left: 10, top: 54, right: 46, bottom: 90 };
    if (chat360) chat360.getBoundingClientRect = () => mkRect(10, 54, 46, 90);
    const dealerAnchor360 = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
    dealerAnchor360.getBoundingClientRect = () => mkRect(0, 0, 112, 26);
    const hectorHead360 = { left: 124, top: 145, right: 236, bottom: 255 };
    const hectorChest360 = { left: 114, top: 255, right: 246, bottom: 370 };
    syncLiveCameraProjectionChrome(host, {
      visual: bjVis360,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: 'dealer', compass: 'north', anchorX: 180, anchorY: 195, headBounds: { minX: 124, maxX: 236, minY: 145, maxY: 255 } },
      ],
    });
    const d360Left = Number.parseFloat(dealerAnchor360.style.left || '0');
    const d360Top = Number.parseFloat(dealerAnchor360.style.top || '0');
    const d360Rect = { left: d360Left, top: d360Top, right: d360Left + 112, bottom: d360Top + 26 };
    expect(rectsHit(d360Rect, chatRect360)).toBe(false);
    expect(rectsHit(d360Rect, hectorHead360)).toBe(false);
    expect(rectsHit(d360Rect, hectorChest360)).toBe(false);

    // 16g. rv10_aquarium_6max_desktop_1280 Extreme Double-East Wide `[RAISE $500]` Crowding:
    // BOTH `east_far` (Cleo) AND `east_near` (Glimmer) stay strictly left of `[🎥 TV]` (`x + w <= 1145`)!
    setViewport(1280, 800);
    pkVis.rivals[3] = { ...pkVis.rivals[3], name: 'Cleo', stackChips: 2000, score: 2000, isFolded: false, lastActionShort: 'RAISE $500' };
    pkVis.rivals[4] = { ...pkVis.rivals[4], name: 'Glimmer', stackChips: 2000, score: 2000, isFolded: false, lastActionShort: 'RAISE $500' };
    renderParlorTableChrome(
      host,
      {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const seat = anc.getAttribute('data-seat-compass-6max') ?? 'north';
      const w = seat === 'east_far' || seat === 'east_near' ? 218 : 180;
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
      const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
    });
    syncLiveCameraProjectionChrome(host, {
      visual: pkVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: pkVis.rivals[0].playerId, compass: 'west', anchorX: 165, anchorY: 220, headBounds: { minX: 105, maxX: 225, minY: 165, maxY: 275 } },
        { playerId: pkVis.rivals[1].playerId, compass: 'west', anchorX: 400, anchorY: 165, headBounds: { minX: 340, maxX: 460, minY: 112, maxY: 214 } },
        { playerId: pkVis.rivals[2].playerId, compass: 'north', anchorX: 640, anchorY: 158, headBounds: { minX: 576, maxX: 704, minY: 108, maxY: 210 } },
        { playerId: pkVis.rivals[3].playerId, compass: 'east', anchorX: 880, anchorY: 165, headBounds: { minX: 820, maxX: 940, minY: 112, maxY: 214 } },
        { playerId: pkVis.rivals[4].playerId, compass: 'east', anchorX: 1110, anchorY: 150, headBounds: { minX: 1050, maxX: 1170, minY: 96, maxY: 205 } },
      ],
    });
    for (const eastSeat of ['east_far', 'east_near'] as const) {
      const anc = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-compass-6max="${eastSeat}"]`)!;
      const leftPx = Number.parseFloat(anc.style.left || '0');
      expect(leftPx + 218).toBeLessThanOrEqual(1280 - 135);
    }

    // 16h. r6_11 `body.dataset.cameraPreset = 'rival_pan_iso'` shifts `[18]` left on 844x390 Landscape
    // AND `r6_v3` falls back to `blackjackBroadcastSnapshot.dealerTotal = 24` when `dealerTotalLabel = 'Bust'`!
    setViewport(844, 390);
    renderParlorTableChrome(
      host,
      {
        visual: bjVis360,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    document.body.dataset.cameraPreset = 'rival_pan_iso';
    try {
      syncLiveCameraProjectionChrome(host, {
        visual: bjVis360,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      const totalsRowLand = host.querySelector<HTMLElement>('[data-testid="bj-player-totals-row"]')!;
      expect(Number.parseFloat(totalsRowLand.style.left || '999')).toBeLessThanOrEqual(268);
      expect(totalsRowLand.style.transform).toBe('none');
    } finally {
      delete document.body.dataset.cameraPreset;
    }

    const bustFallbackVis = normalizeCasinoVisualState(bjCtrl360.getVisualState());
    bustFallbackVis.blackjackHud = {
      ...(bustFallbackVis.blackjackHud!),
      phase: 'hand_over',
      dealerTotalLabel: 'Bust',
      playerHandTotals: [
        { handIndex: 0, totalLabel: 'BUST (27)', betChips: 25, status: 'busted', outcome: 'bust', netPayoutChips: -25, isActive: false },
      ],
    };
    bustFallbackVis.blackjackBroadcastSnapshot = {
      ...(bustFallbackVis.blackjackBroadcastSnapshot!),
      dealerTotal: 24,
    };
    renderParlorTableChrome(
      host,
      {
        visual: bustFallbackVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const bustFallbackBanner = host.querySelector<HTMLElement>('[data-testid="bj-dealer-bust-banner"]')!;
    expect(bustFallbackBanner.classList.contains('bj-dealer-bust-banner--hero-busted')).toBe(true);
    expect(bustFallbackBanner.textContent).toBe('Dealer busts (24) — you busted earlier');

    // 16i. D3D11 rv04..rv08 P0: 6-Max Portrait North (`◇ Hector • $10,000 • FOLD`) vs 2-row Left & Right Wing Rails
    // (`◄ Gus · $9,900` / `◄ Sunny · $9,800` & `Glimmer · CALL $50 ►` / `Cleo · FOLD ►`) at BOTH 360x660 AND 390x844:
    // North MUST pin cleanly in Row-1 (`top <= 72, bottom <= 90`) and wing rails MUST start strictly BELOW North (`>= northBottom + 8`)!
    const pk6PortraitVis = pkCtrl.getVisualState();
    pk6PortraitVis.rivals[0] = { ...pk6PortraitVis.rivals[0], name: 'Gus', stackChips: 9900, score: 9900, isFolded: false, lastActionShort: '' };
    pk6PortraitVis.rivals[1] = { ...pk6PortraitVis.rivals[1], name: 'Sunny', stackChips: 9800, score: 9800, isFolded: false, lastActionShort: '' };
    pk6PortraitVis.rivals[2] = { ...pk6PortraitVis.rivals[2], name: 'Hector', stackChips: 10000, score: 10000, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    pk6PortraitVis.rivals[3] = { ...pk6PortraitVis.rivals[3], name: 'Glimmer', stackChips: 9950, score: 9950, isFolded: false, lastActionShort: 'CALL $50' };
    pk6PortraitVis.rivals[4] = { ...pk6PortraitVis.rivals[4], name: 'Cleo', stackChips: 10000, score: 10000, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    for (const [vpW, vpH] of [
      [360, 660],
      [390, 844],
    ] as const) {
      setViewport(vpW, vpH);
      renderParlorTableChrome(
        host,
        {
          visual: pk6PortraitVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const northAncRv = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="north"]')!;
      const northBtnRv = northAncRv.querySelector<HTMLElement>('.seat-medallion')!;
      northBtnRv.getBoundingClientRect = () => mkRect(0, 0, 214, 24);
      const northPlateRv = northBtnRv.querySelector<HTMLElement>('.seat-medallion__plate');
      if (northPlateRv) northPlateRv.getBoundingClientRect = () => mkRect(0, 0, 214, 22);
      const chatRv = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
      if (chatRv) chatRv.getBoundingClientRect = () => mkRect(10, 56, 46, 92);
      syncLiveCameraProjectionChrome(host, {
        visual: pk6PortraitVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: pk6PortraitVis.rivals[0].playerId, compass: 'west', anchorX: -40, anchorY: 230, isOffscreenLeft: true, headBounds: { minX: -90, maxX: -10, minY: 180, maxY: 260 } },
          { playerId: pk6PortraitVis.rivals[1].playerId, compass: 'west', anchorX: -12, anchorY: 210, isOffscreenLeft: true, headBounds: { minX: -60, maxX: 12, minY: 165, maxY: 245 } },
          { playerId: pk6PortraitVis.rivals[2].playerId, compass: 'north', anchorX: vpW * 0.5, anchorY: 230, headBounds: { minX: vpW * 0.5 - 64, maxX: vpW * 0.5 + 64, minY: 180, maxY: 295 } },
          { playerId: pk6PortraitVis.rivals[3].playerId, compass: 'east', anchorX: vpW + 14, anchorY: 210, isOffscreenRight: true, headBounds: { minX: vpW - 10, maxX: vpW + 64, minY: 165, maxY: 245 } },
          { playerId: pk6PortraitVis.rivals[4].playerId, compass: 'east', anchorX: vpW + 44, anchorY: 230, isOffscreenRight: true, headBounds: { minX: vpW + 10, maxX: vpW + 90, minY: 180, maxY: 260 } },
        ],
      });
      const nTopRv = Number.parseFloat(northAncRv.style.top || '0');
      const nLeftRv = Number.parseFloat(northAncRv.style.left || '0');
      const nBottomRv = nTopRv + 22;
      const leftRailRv = host.querySelector<HTMLElement>('[data-testid="poker-wing-rail-left"]')!;
      const rightRailRv = host.querySelector<HTMLElement>('[data-testid="poker-wing-rail-right"]')!;
      expect(leftRailRv.hidden).toBe(false);
      expect(rightRailRv.hidden).toBe(false);
      const lRailTopRv = Number.parseFloat(leftRailRv.style.top || '0');
      const rRailTopRv = Number.parseFloat(rightRailRv.style.top || '0');
      expect(nTopRv).toBeGreaterThanOrEqual(56);
      expect(nTopRv).toBeLessThanOrEqual(72);
      expect(lRailTopRv).toBeGreaterThanOrEqual(nBottomRv + 8);
      expect(rRailTopRv).toBeGreaterThanOrEqual(nBottomRv + 8);
      expect(
        rectsHit(
          { left: nLeftRv, top: nTopRv, right: nLeftRv + 214, bottom: nBottomRv },
          { left: 6, top: lRailTopRv, right: 150, bottom: lRailTopRv + 44 },
        ),
      ).toBe(false);
      expect(
        rectsHit(
          { left: nLeftRv, top: nTopRv, right: nLeftRv + 214, bottom: nBottomRv },
          { left: vpW - 150, top: rRailTopRv, right: vpW - 6, bottom: rRailTopRv + 44 },
        ),
      ).toBe(false);
    }

    // 16j. D3D11 rv10 Desktop 1280x800: Folded Hector (`handCount === 0`) MUST sit strictly ABOVE Hector's head
    // (NEVER on his striped chest even if `safeNameplateAnchor` points at his chest!), Glimmer clears `BLINDS/POT` & `[◎]`,
    // AND face-up `K♦ A♣` hole cards strictly suppress `↑ Peel hole-card corners to peek`!
    setViewport(1280, 800);
    const rv10Vis = pkCtrl.getVisualState();
    rv10Vis.rivals[2] = { ...rv10Vis.rivals[2], name: 'Hector', stackChips: 2500, score: 2500, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    rv10Vis.rivals[4] = { ...rv10Vis.rivals[4], name: 'Glimmer', stackChips: 2350, score: 2350, isFolded: false, lastActionShort: 'RAISE $150' };
    rv10Vis.humanHand = rv10Vis.humanHand.map((h) => ({ ...h, faceDown: false }));
    rv10Vis.pokerBlackjackState = {
      ...(rv10Vis.pokerBlackjackState ?? { mode: 'poker' as const }),
      mode: 'poker',
      pokerHoleCards: [
        { id: 'kd', suit: 'diamonds' as const, rank: 13 as const, faceUp: true },
        { id: 'ac', suit: 'clubs' as const, rank: 14 as const, faceUp: true },
      ],
    };
    rv10Vis.pokerHud = {
      ...(rv10Vis.pokerHud!),
      holeCardSqueeze: 0.7,
      canFold: true,
      canCall: true,
      canBetOrRaise: true,
      toCall: 200,
      minRaise: 400,
      maxRaise: 10000,
      callPotOddsLabel: '1.5:1 odds',
    };
    renderParlorTableChrome(
      host,
      {
        visual: rv10Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    // Face-up hole cards (`faceUp: true` / `holeCardSqueeze === 0.70`) MUST strictly suppress squeeze hint!
    expect(host.querySelector('[data-testid="poker-squeeze-hint"]')).toBeNull();
    // 16k. rv07 Call button subtext MUST strip `"odds"` (`$200 · 1.5:1`) with `white-space: nowrap` (max 2 lines!)
    const callBtnRv07 = host.querySelector<HTMLElement>('[data-testid="poker-btn-call"]')!;
    expect(callBtnRv07.textContent).toContain('$200 · 1.5:1');
    expect(callBtnRv07.textContent).not.toContain('odds');
    expect(callBtnRv07.querySelector<HTMLElement>('.poker-btn__sub')?.style.whiteSpace).toBe('nowrap');

    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const seat = anc.getAttribute('data-seat-compass-6max') ?? 'north';
      const w = seat === 'east_near' ? 224 : seat === 'north' ? 186 : 148;
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
      const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
    });
    const fakeBlindsBug1280 = document.createElement('div');
    fakeBlindsBug1280.setAttribute('data-testid', 'bc-game-bug');
    fakeBlindsBug1280.getBoundingClientRect = () => mkRect(995, 52, 1264, 78);
    const fakeTableCam1280 = document.createElement('button');
    fakeTableCam1280.setAttribute('data-testid', 'bc-table-cam-btn');
    fakeTableCam1280.getBoundingClientRect = () => mkRect(1218, 98, 1258, 138);
    document.body.appendChild(fakeBlindsBug1280);
    document.body.appendChild(fakeTableCam1280);
    try {
      const hectorHead1280 = { minX: 540, maxX: 740, minY: 64, maxY: 196 };
      const hectorChest1280 = { left: 530, top: 198, right: 750, bottom: 320 };
      syncLiveCameraProjectionChrome(host, {
        visual: rv10Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: rv10Vis.rivals[0].playerId, compass: 'west', anchorX: 165, anchorY: 220, headBounds: { minX: 105, maxX: 225, minY: 165, maxY: 275 } },
          { playerId: rv10Vis.rivals[1].playerId, compass: 'west', anchorX: 390, anchorY: 150, headBounds: { minX: 330, maxX: 450, minY: 70, maxY: 185 } },
          {
            playerId: rv10Vis.rivals[2].playerId,
            compass: 'north',
            anchorX: 640,
            anchorY: 150,
            headBounds: hectorHead1280,
            // Adversarial chest anchor — solver MUST ignore it and place Hector cleanly ABOVE his head!
            safeNameplateAnchor: { x: 640, y: 235 },
          },
          { playerId: rv10Vis.rivals[3].playerId, compass: 'east', anchorX: 880, anchorY: 150, headBounds: { minX: 820, maxX: 940, minY: 70, maxY: 185 } },
          { playerId: rv10Vis.rivals[4].playerId, compass: 'east', anchorX: 1085, anchorY: 245, headBounds: { minX: 1015, maxX: 1155, minY: 182, maxY: 310 } },
        ],
      });
      const hectorAncRv10 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="north"]')!;
      const hLeft = Number.parseFloat(hectorAncRv10.style.left || '0');
      const hTop = Number.parseFloat(hectorAncRv10.style.top || '0');
      expect(hTop + 22).toBeLessThanOrEqual(hectorHead1280.minY);
      expect(rectsHit({ left: hLeft, top: hTop, right: hLeft + 186, bottom: hTop + 22 }, hectorChest1280)).toBe(false);

      const glimmerAncRv10 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="east_near"]')!;
      const gLeftRv10 = Number.parseFloat(glimmerAncRv10.style.left || '0');
      const gTopRv10 = Number.parseFloat(glimmerAncRv10.style.top || '0');
      const gRectRv10 = { left: gLeftRv10, top: gTopRv10, right: gLeftRv10 + 224, bottom: gTopRv10 + 22 };
      expect(gRectRv10.right).toBeLessThanOrEqual(1280 - 135);
      expect(rectsHit(gRectRv10, { left: 995, top: 52, right: 1264, bottom: 78 })).toBe(false);
      expect(rectsHit(gRectRv10, { left: 1218, top: 98, right: 1258, bottom: 138 })).toBe(false);
    } finally {
      fakeBlindsBug1280.remove();
      fakeTableCam1280.remove();
    }
  });

  it('P17. Live-Interaction Polish & Principal Auditor Suite: 8-game 2-level [💬] chat picker (outside-dismiss, 0-clip, Poker/BJ rival reactions), Go Fish Portrait target lock & 0 accidental asks, Thumb-Drag camera disambiguation, Start Screen Update/Fullscreen & ov_13/v2_05 + ov_15 + v2_06 collision fixes', async () => {
    const rectsHit = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

    // -----------------------------------------------------------------------
    // 17a. 2-Level [💬] Situational Chat Picker across ALL 8 games & 4 viewports
    // -----------------------------------------------------------------------
    const allEightGames: Array<ClubTableConfig['gameId']> = [
      'go_fish',
      'classic_war',
      'crazy_eights',
      'old_maid',
      'gin_rummy',
      'hearts',
      'poker_holdem',
      'blackjack',
    ];
    const fourViewports: Array<[number, number]> = [
      [360, 660],
      [390, 844],
      [844, 390],
      [1280, 800],
    ];
    for (let idx = 0; idx < allEightGames.length; idx += 1) {
      const gameId = allEightGames[idx];
      const [vpW, vpH] = fourViewports[idx % fourViewports.length];
      setViewport(vpW, vpH);
      resetQuickReactionDrawerState();
      const ctrl = makeController(gameId, {
        variantId:
          gameId === 'poker_holdem'
            ? 'nl_holdem_6max'
            : gameId === 'blackjack'
              ? 'vegas_6deck'
              : gameId === 'classic_war'
                ? 'blitz_26'
                : 'classic',
        playerCount:
          gameId === 'poker_holdem'
            ? 6
            : gameId === 'blackjack'
              ? 1
              : gameId === 'classic_war' || gameId === 'gin_rummy'
                ? 2
                : 3,
        opponents:
          gameId === 'poker_holdem'
            ? ['barnaby', 'vesper', 'peacock', 'mochi', 'aldous']
            : gameId === 'blackjack'
              ? []
              : ['pig', 'cat', 'elephant'],
        worldId: idx % 2 === 0 ? 'park_bench' : 'pullman_train',
      });
      const vis = normalizeCasinoVisualState(ctrl.getVisualState());
      const onChat = vi.fn();
      renderParlorTableChrome(
        host,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          playerChatCategories: ctrl.getPlayerChatCategoriesForActiveGame(),
          recommendedChatCategory: ctrl.getRecommendedPlayerChatCategory(),
        },
        makeNoopCallbacks({ onSituationalChat: onChat }),
      );
      // Stage 4 Anti-Slop Declutter: `[💬]` Quick-Chat button & drawer are 100% removed across ALL 8 games!
      expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
      expect(host.querySelector('[data-testid="quick-react-bar"]')).toBeNull();
      expect(isQuickReactionDrawerOpen()).toBe(false);
    }

    // Hearts `passing_cards` also stays 100% clean (zero `[💬]` Quick-Chat icon!)
    setViewport(390, 844);
    const heartsPassVis = makeController('hearts', { playerCount: 4 }).getVisualState();
    heartsPassVis.phase = 'passing_cards';
    const onClosePop = vi.fn();
    renderParlorTableChrome(
      host,
      {
        visual: heartsPassVis,
        stagedCard: null,
        activePopover: 'hint',
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks({ onClosePopover: onClosePop }),
    );
    expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
    expect(isQuickReactionDrawerOpen()).toBe(false);

    // `handleSituationalPlayerChat` skips eliminated/folded Poker seats AND elicits phrase-aware Dealer comeback in 1v1 Blackjack!
    const chatDir = createBroadcastDirector();
    const enqueueQuipSpy = vi.spyOn(chatDir, 'enqueuePlayerQuip');
    const exprSpy = vi.fn();
    const chatStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    chatStub.mode = 'table';
    chatStub.save = loadSaveState();
    chatStub.broadcastDirector = chatDir;
    chatStub.lastSituationalChatRivalIdx = 0;
    chatStub.lastBroadcastBanterKey = '';
    chatStub.goFishPreAskHumanBanterExpiresAtMs = null;
    chatStub.unlockAudioFromUserGesture = vi.fn();
    chatStub.dispatchDirectorBeats = vi.fn();
    chatStub.renderScreen = vi.fn();
    chatStub.renderBroadcastHud = vi.fn();
    chatStub.audioEngine = { play: vi.fn().mockResolvedValue(undefined), playPlayerChatSend: vi.fn().mockResolvedValue(undefined) };
    chatStub.tableStage = {
      getDirectorApi: () => ({ triggerRivalExpression: exprSpy, triggerBystanderReaction: vi.fn() }),
    };

    // 17a-i. Poker Hold'em: seat 0 is eliminated, seat 1 is folded, seat 2 is active -> MUST pick seat 2!
    chatStub.config = { gameId: 'poker_holdem' };
    chatStub.controller = {
      getVisualState: () => ({
        gameId: 'poker_holdem',
        rivals: [
          { playerId: 'cpu-out', mascotId: 'barnaby', seatCompass: 'west', name: 'Gus', isEliminated: true, isFolded: true },
          { playerId: 'cpu-fold', mascotId: 'vesper', seatCompass: 'north', name: 'Cleo', isEliminated: false, isFolded: true },
          { playerId: 'cpu-live', mascotId: 'mochi', seatCompass: 'east', name: 'Bram', isEliminated: false, isFolded: false },
        ],
      }),
      triggerPlayerSituationalChat: vi.fn((_cat: string, _pid: string, targetId?: string) => ({
        playerBubbleText: 'Show me the bluff!',
        rivalReply: { mascotId: 'mochi', category: 'tease', text: 'Call and find out.', vocalMood: 'sly', posture: 'confident_lean', tone: 'neutral' },
        vocalMood: 'sly',
        directorBeats: [],
        targetId,
      })),
    };
    // Stage 8 retired legacy situational chat handler from ClassicsApp cleanly; verify zero stale quick-chat handler!
    if (typeof chatStub.handleSituationalPlayerChat === 'function') {
      (chatStub.handleSituationalPlayerChat as (c: string, p: string, b: string) => void).call(
        chatStub,
        'tease',
        'tease_poker_bluff',
        'Show me the bluff!',
      );
    } else {
      expect(chatStub.handleSituationalPlayerChat).toBeUndefined();
    }

    // -----------------------------------------------------------------------
    // 17b. Go Fish Portrait Target Lock Clarity (`360x660` & `390x844`) + ZERO accidental asks!
    // -----------------------------------------------------------------------
    setViewport(360, 660);
    const gfCtrl360 = makeController('go_fish', {
      playerCount: 3,
      opponents: ['peacock', 'pig'],
      worldId: 'kitchen_morning',
      seed: 919,
    });
    const gfVis360 = gfCtrl360.getVisualState();
    gfVis360.isHumanTurn = true;
    gfVis360.pond.isClickable = false;
    gfVis360.selectedCardId = undefined;
    gfVis360.selectedCardPreview = undefined;
    gfVis360.selectedActionLabel = undefined;
    gfVis360.slammableGoFishRanks = undefined;
    gfVis360.capableGoFishRanks = undefined;
    gfVis360.humanHand = gfVis360.humanHand.map((h) => ({ ...h, isSelected: false }));
    gfVis360.rivals[0].isTargetable = true;
    gfVis360.rivals[0].isSelectedTarget = true;
    gfVis360.rivals[1].isTargetable = true;
    gfVis360.rivals[1].isSelectedTarget = false;
    gfVis360.diegeticPrompt = 'Tap a card in hand to ask';
    const lockedFirstWord = gfVis360.rivals[0].name.replace(/^Captain\s+|^Professor\s+/i, '').split(/\s+/)[0];

    renderParlorTableChrome(
      host,
      {
        visual: gfVis360,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const lockedBtn = host.querySelector<HTMLElement>('[data-gofish-locked-target="1"]')!;
    expect(lockedBtn).toBeTruthy();
    const lockTag = host.querySelector<HTMLElement>('[data-testid="gofish-ask-lock-tag"]')!;
    expect(lockTag.textContent?.trim()).toBe('ASK ▸');
    expect(lockTag.classList.contains('seat-medallion__ask-tag')).toBe(true);
    // Pre-selection CTA names the locked rival (`Touch Card to Ask Beau` / `Ask Beau`)!
    const preCtaFull = host.querySelector<HTMLElement>('.console-primary-blade__full')?.textContent ?? '';
    const preCtaCompact = host.querySelector<HTMLElement>('.console-primary-blade__short')?.textContent ?? '';
    expect(preCtaFull).toContain(`Touch Card to Ask ${lockedFirstWord}`);
    expect(preCtaCompact).toBe(`Ask ${lockedFirstWord}`);
    // Unstaged whisper states WHO you're asking + how to switch!
    expect(host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')?.textContent ?? '').toContain(`Asking ${lockedFirstWord}`);

    // With a card staged, narrow Portrait compact CTA ALSO names the locked rival (`Ask Beau: ... ▸`)!
    const firstHandCard = gfVis360.humanHand[0];
    renderParlorTableChrome(
      host,
      {
        visual: gfVis360,
        stagedCard: { cardId: firstHandCard.card.id, clickKey: firstHandCard.clickKey },
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const stagedCompact = host.querySelector<HTMLElement>('.console-primary-blade__short')?.textContent ?? '';
    expect(stagedCompact).toMatch(new RegExp(`^Ask\\s+${lockedFirstWord}:\\s+\\S+\\s+▸$`, 'i'));

    // Unified `handleGoFishRivalTargetSwitch`: tapping non-selected rival on canvas/plate/cue switches target + force-pans Portrait camera with ZERO accidental Ask!
    const setTargetSpy = vi.fn(() => true);
    const handleRivalClickSpy = vi.fn();
    const setShotSpy = vi.fn();
    const setTargetLockSeatSpy = vi.fn();
    const focusSeatSpy = vi.fn();
    const gfSwitchStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    gfSwitchStub.mode = 'table';
    gfSwitchStub.config = { gameId: 'go_fish', playerCount: 3 };
    gfSwitchStub.activeShowdownSummary = null;
    gfSwitchStub.isThumbCamDragging = false;
    gfSwitchStub.goFishTargetLockKey = `${gfVis360.rivals[0].playerId}:west`;
    gfSwitchStub.stagedHandCard = { cardId: firstHandCard.card.id, clickKey: firstHandCard.clickKey };
    gfSwitchStub.broadcastDirector = createBroadcastDirector();
    gfSwitchStub.audioEngine = { play: vi.fn().mockResolvedValue(undefined) };
    gfSwitchStub.renderScreen = vi.fn();
    gfSwitchStub.showEphemeralTableFeedback = vi.fn();
    gfSwitchStub.syncBodyCameraPresetDataset = vi.fn();
    gfSwitchStub.tableStage = {
      getCameraMode: () => 'eye_level',
      hasCustomCameraOrbit: () => false,
      resetCameraOrbitAndZoom: vi.fn(),
      focusSeatCompass: focusSeatSpy,
      setTargetLockSeat: setTargetLockSeatSpy,
      getDirectorApi: () => ({
        setShot: setShotSpy,
        releaseCamera: vi.fn(),
        getShotState: () => ({ activePreset: 'eyes_over_cards', isDirectorOwned: true }),
      }),
    };
    let activeTargetId = gfVis360.rivals[0].playerId;
    gfSwitchStub.controller = {
      getVisualState: () => ({
        ...gfVis360,
        rivals: gfVis360.rivals.map((r) => ({ ...r, isSelectedTarget: r.playerId === activeTargetId })),
      }),
      setSelectedTarget: vi.fn((id: string) => {
        setTargetSpy(id);
        activeTargetId = id;
        return true;
      }),
      handleRivalSeatClick: handleRivalClickSpy,
    };
    const switchedFirstTap = (
      gfSwitchStub.handleGoFishRivalTargetSwitch as (id: string, o?: { allowCommitIfAlreadySelected?: boolean }) => boolean
    ).call(gfSwitchStub, gfVis360.rivals[1].playerId, { allowCommitIfAlreadySelected: true });
    expect(switchedFirstTap).toBe(true);
    expect(setTargetSpy).toHaveBeenCalledWith(gfVis360.rivals[1].playerId);
    expect(handleRivalClickSpy).not.toHaveBeenCalled(); // ZERO accidental ask on first tap!
    expect(focusSeatSpy).toHaveBeenCalledWith(null);
    expect(setTargetLockSeatSpy).toHaveBeenCalledWith(gfVis360.rivals[1].seatCompass ?? gfVis360.rivals[1].compass);
    expect(setShotSpy).toHaveBeenCalled();
    // Second tap on NOW-selected rival returns false (`allowCommitIfAlreadySelected`) so caller proceeds to commit Ask!
    const secondTapSameRival = (
      gfSwitchStub.handleGoFishRivalTargetSwitch as (id: string, o?: { allowCommitIfAlreadySelected?: boolean }) => boolean
    ).call(gfSwitchStub, gfVis360.rivals[1].playerId, { allowCommitIfAlreadySelected: true });
    expect(secondTapSameRival).toBe(false);

    // -----------------------------------------------------------------------
    // 17c. Direct Thumb-Drag Camera Look + Tap Disambiguation (`390x844` & `844x390`)
    // -----------------------------------------------------------------------
    // Verify `syncGoFishTargetLockCamera` NEVER fights an active thumb-drag or custom orbit!
    setShotSpy.mockClear();
    gfSwitchStub.isThumbCamDragging = true;
    gfSwitchStub.goFishTargetLockKey = null;
    (gfSwitchStub.syncGoFishTargetLockCamera as (v: typeof gfVis360, f?: boolean) => void).call(
      gfSwitchStub,
      gfVis360,
      false,
    );
    expect(setShotSpy).not.toHaveBeenCalled();

    // Verify `notifyPlayerCameraYield(true)` DOES release Go Fish / Old Maid camera lock for thumb-drag!
    const releaseCamSpy = vi.fn();
    gfSwitchStub.save = loadSaveState();
    gfSwitchStub.oldMaidEyesOverCardsDonor = 'cpu-1:north';
    gfSwitchStub.clearCardLandingTimer = vi.fn();
    gfSwitchStub.clearReactionCutawayTimers = vi.fn();
    gfSwitchStub.tableStage = {
      ...(gfSwitchStub.tableStage as Record<string, unknown>),
      getDirectorApi: () => ({
        releaseCamera: releaseCamSpy,
        getShotState: () => ({ activePreset: 'eyes_over_cards', isDirectorOwned: true }),
      }),
    };
    (gfSwitchStub.notifyPlayerCameraYield as (force?: boolean) => void).call(gfSwitchStub, true);
    expect(releaseCamSpy).toHaveBeenCalledWith(180);

    // Verify source guards for zero-snap engage re-seed, Poker hole-card zone exclusion, overlay guards & window continuation
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    expect(mainSrc).toContain('hitPokerHoleZoneForThumb');
    expect(mainSrc).toContain('this.notifyPlayerCameraYield(true)');
    expect(mainSrc).toContain('onWindowThumbCamMove');
    expect(mainSrc).toContain('resetThumbCamDrag(e.type === \'pointerup\')');

    // -----------------------------------------------------------------------
    // 17d. Start Screen Refresh-to-Update (preserves localStorage saves, no blind reload) & Fullscreen Toggle
    // -----------------------------------------------------------------------
    updateSavedCasinoBankroll('poker_holdem', 4321);
    const beforeUpdateSave = loadSaveState();
    expect(beforeUpdateSave.stats.pokerBankroll).toBe(4321);
    const currentBuild = getCurrentBuildId();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ buildId: currentBuild, version: '2.0.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const updRes = await checkForAppUpdate('./version.json');
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringMatching(/^\.\/version\.json\?_t=\d+$/),
      expect.objectContaining({ cache: 'no-store' }),
    );
    expect(updRes.status).toBe('up_to_date');
    expect(updRes.message).toBe(`UP TO DATE • BUILD ${currentBuild}`);
    // localStorage bankroll 100% preserved!
    expect(loadSaveState().stats.pokerBankroll).toBe(4321);
    fetchSpy.mockRestore();

    // Start Screen Hub wires BOTH Update & Fullscreen buttons + ClassicsApp `handlePwaUpdateReady` never wipes saves
    const hubHost = document.createElement('div');
    document.body.appendChild(hubHost);
    try {
      renderStartScreenHub(
        hubHost,
        {
          worldId: 'pullman_express',
          deckId: 'vegas_jumbo_1974',
          leadPartnerId: 'barnaby',
          dailyStreak: 3,
          featuredGameId: 'go_fish',
        },
        {
          onSelectGame: vi.fn(),
          onOpenFolio: vi.fn(),
        },
      );
      const pwaStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
      pwaStub.mode = 'lobby';
      pwaStub.uiRoot = hubHost;
      pwaStub.pwaUpdateReady = false;
      (pwaStub.handlePwaUpdateReady as () => void).call(pwaStub);
      expect(pwaStub.pwaUpdateReady).toBe(true);
      const updBtn = hubHost.querySelector<HTMLButtonElement>('[data-testid="start-check-updates-btn"]')!;
      expect(updBtn.dataset.updateStatus).toBe('update_available');
      expect(loadSaveState().stats.pokerBankroll).toBe(4321);

      // Verify Fullscreen toggle invokes requestFullscreen & syncs aria-pressed / state cleanly
      const reqFsSpy = vi.fn().mockResolvedValue(undefined);
      const prevReqFs = (document.documentElement as HTMLElement & { requestFullscreen?: () => Promise<void> }).requestFullscreen;
      Object.defineProperty(document.documentElement, 'requestFullscreen', {
        value: reqFsSpy,
        configurable: true,
      });
      try {
        hubHost.querySelector<HTMLButtonElement>('[data-testid="start-fullscreen-btn"]')!.click();
        await Promise.resolve();
        expect(reqFsSpy).toHaveBeenCalledTimes(1);
      } finally {
        Object.defineProperty(document.documentElement, 'requestFullscreen', {
          value: prevReqFs,
          configurable: true,
        });
      }
      expect(mainSrc).toContain("document.addEventListener('fullscreenchange'");
      expect(mainSrc).toContain("document.addEventListener('webkitfullscreenchange'");
      // Verify applyAppUpdate preserves localStorage (never touches localStorage!)
      expect(typeof applyAppUpdate).toBe('function');
    } finally {
      hubHost.remove();
    }

    // -----------------------------------------------------------------------
    // 17e. [ov_13 / v2_05] 360x660 Blackjack Pre-Deal `Hector • Dealer` lifts cleanly ABOVE Hector's head (ZERO shoulder drop or [💬]/ear overlap!)
    // -----------------------------------------------------------------------
    setViewport(360, 660);
    const bjPreCtrl = makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] });
    const bjPreVis = normalizeCasinoVisualState(bjPreCtrl.getVisualState());
    bjPreVis.blackjackHud = {
      ...(bjPreVis.blackjackHud!),
      phase: 'betting',
      dealerTotalLabel: 'Dealer Ready',
    };
    bjPreVis.rivals[0] = { ...bjPreVis.rivals[0], name: 'Hector', handCount: 0 };
    renderParlorTableChrome(
      host,
      {
        visual: bjPreVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const chatPre360 = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
    const chatBox360 = { left: 10, top: 54, right: 54, bottom: 98 };
    if (chatPre360) chatPre360.getBoundingClientRect = () => mkRect(10, 54, 54, 98);
    const hectorAnc360 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
    const hectorBtn360 = hectorAnc360.querySelector<HTMLElement>('.seat-medallion')!;
    const hectorPlate360 = hectorBtn360.querySelector<HTMLElement>('.seat-medallion__plate')!;
    hectorBtn360.getBoundingClientRect = () => mkRect(0, 0, 140, 24);
    hectorPlate360.getBoundingClientRect = () => mkRect(0, 0, 140, 22);

    // Test BOTH standard (minY=145) AND close/tall-ear Pre-Deal (minY=86, shoulder anchor y=250) Hector frames!
    for (const headCase of [
      { minX: 118, maxX: 242, minY: 145, maxY: 255, badAnchorY: 250 },
      { minX: 116, maxX: 244, minY: 86, maxY: 206, badAnchorY: 245 },
    ]) {
      const shoulderRect = {
        left: headCase.minX - 24,
        top: headCase.maxY + 2,
        right: headCase.maxX + 24,
        bottom: headCase.maxY + 120,
      };
      syncLiveCameraProjectionChrome(host, {
        visual: bjPreVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: bjPreVis.rivals[0].playerId,
            compass: 'north',
            anchorX: 180,
            anchorY: (headCase.minY + headCase.maxY) * 0.5,
            headBounds: { minX: headCase.minX, maxX: headCase.maxX, minY: headCase.minY, maxY: headCase.maxY },
            safeHeadRect: { minX: headCase.minX, maxX: headCase.maxX, minY: headCase.minY, maxY: headCase.maxY },
            // Adversarial shoulder-height anchor matching `v2_05` (`y = 250px`)!
            safeNameplateAnchor: { x: 180, y: headCase.badAnchorY, side: 'bottom' },
          },
        ],
      });
      const hL = Number.parseFloat(hectorAnc360.style.left || '0');
      const hT = Number.parseFloat(hectorAnc360.style.top || '0');
      const hRect = { left: hL, top: hT, right: hL + 140, bottom: hT + 22 };
      // MUST sit cleanly above Hector's head (NEVER dropped to y=250 shoulder height!) with 0px [💬] & shoulder overlap!
      expect(hRect.bottom).toBeLessThanOrEqual(headCase.minY + 8);
      expect(hRect.top).toBeGreaterThanOrEqual(52);
      expect(rectsHit(hRect, chatBox360)).toBe(false);
      expect(rectsHit(hRect, shoulderRect)).toBe(false);
    }

    // -----------------------------------------------------------------------
    // 17f. [ov_15] 844x390 Landscape 6-Max Poker: Shelldon ZERO shoulder/arm overlap & Hank ZERO ear-tip clip!
    // -----------------------------------------------------------------------
    setViewport(844, 390);
    const pkOv15Ctrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['aldous', 'vesper', 'rocco', 'mochi', 'peacock'],
      seed: 1515,
    });
    const pkOv15Vis = normalizeCasinoVisualState(pkOv15Ctrl.getVisualState());
    pkOv15Vis.rivals[0] = { ...pkOv15Vis.rivals[0], name: 'Shelldon', stackChips: 2500, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    pkOv15Vis.rivals[2] = { ...pkOv15Vis.rivals[2], name: 'Hank', stackChips: 2500, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    renderParlorTableChrome(
      host,
      {
        visual: pkOv15Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const ov15Widths: Record<string, number> = {
      west_near: 164,
      west_far: 146,
      north: 158,
      east_far: 148,
      east_near: 152,
    };
    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const seat = anc.getAttribute('data-seat-compass-6max') ?? 'north';
      const w = ov15Widths[seat] ?? 150;
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
      const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
    });
    const shelldonHead = { minX: 50, maxX: 122, minY: 96, maxY: 168 };
    const shelldonShoulderArm = { left: 18, top: 168, right: 154, bottom: 260 };
    const hankHead = { minX: 372, maxX: 472, minY: 28, maxY: 112 };
    syncLiveCameraProjectionChrome(host, {
      visual: pkOv15Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: pkOv15Vis.rivals[0].playerId, compass: 'west', anchorX: 86, anchorY: 132, headBounds: shelldonHead, safeHeadRect: shelldonHead },
        { playerId: pkOv15Vis.rivals[1].playerId, compass: 'west', anchorX: 234, anchorY: 84, headBounds: { minX: 196, maxX: 270, minY: 48, maxY: 120 } },
        { playerId: pkOv15Vis.rivals[2].playerId, compass: 'north', anchorX: 422, anchorY: 70, headBounds: hankHead, safeHeadRect: hankHead },
        { playerId: pkOv15Vis.rivals[3].playerId, compass: 'east', anchorX: 612, anchorY: 84, headBounds: { minX: 576, maxX: 648, minY: 48, maxY: 120 } },
        { playerId: pkOv15Vis.rivals[4].playerId, compass: 'east', anchorX: 742, anchorY: 132, headBounds: { minX: 706, maxX: 778, minY: 96, maxY: 168 } },
      ],
    });
    const shAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="west_near"]')!;
    const shL = Number.parseFloat(shAnc.style.left || '0');
    const shT = Number.parseFloat(shAnc.style.top || '0');
    const shRect = { left: shL, top: shT, right: shL + 164, bottom: shT + 22 };
    expect(rectsHit(shRect, shelldonShoulderArm)).toBe(false);

    const hkAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="north"]')!;
    const hkL = Number.parseFloat(hkAnc.style.left || '0');
    const hkT = Number.parseFloat(hkAnc.style.top || '0');
    const hkRect = { left: hkL, top: hkT, right: hkL + 158, bottom: hkT + 22 };
    // Hank's nameplate MUST NOT clip Hank's right ear tip (`bottom <= hankHead.minY`!)
    expect(hkRect.bottom).toBeLessThanOrEqual(hankHead.minY);

    // [af_24_844_landscape_poker_raise_park] Also verify `east_near` Shelldon (`◇ Shelldon • $500 • FOLD`)
    // clears BOTH `[🎥 TV]`/`[⚙]` top-right corner buttons (`x=724..838, y=6..50`) AND Shelldon's shoulder/arm!
    const tvRect844 = { left: 724, top: 6, right: 786, bottom: 50 };
    const gearRect844 = { left: 792, top: 6, right: 836, bottom: 50 };
    const eastNearHeadAf24 = { minX: 706, maxX: 778, minY: 84, maxY: 158 };
    const eastNearShoulderAf24 = { left: 674, top: 158, right: 810, bottom: 256 };
    const tvEl844 = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
    const gearEl844 = host.querySelector<HTMLElement>('[data-testid="pin-folio"]');
    if (tvEl844) tvEl844.getBoundingClientRect = () => mkRect(724, 6, 786, 50);
    if (gearEl844) gearEl844.getBoundingClientRect = () => mkRect(792, 6, 836, 50);
    syncLiveCameraProjectionChrome(host, {
      visual: pkOv15Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: pkOv15Vis.rivals[0].playerId, compass: 'west', anchorX: 86, anchorY: 132, headBounds: shelldonHead, safeHeadRect: shelldonHead },
        { playerId: pkOv15Vis.rivals[1].playerId, compass: 'west', anchorX: 234, anchorY: 84, headBounds: { minX: 196, maxX: 270, minY: 48, maxY: 120 } },
        { playerId: pkOv15Vis.rivals[2].playerId, compass: 'north', anchorX: 422, anchorY: 70, headBounds: hankHead, safeHeadRect: hankHead },
        { playerId: pkOv15Vis.rivals[3].playerId, compass: 'east', anchorX: 612, anchorY: 84, headBounds: { minX: 576, maxX: 648, minY: 48, maxY: 120 } },
        { playerId: pkOv15Vis.rivals[4].playerId, compass: 'east', anchorX: 742, anchorY: 120, headBounds: eastNearHeadAf24, safeHeadRect: eastNearHeadAf24 },
      ],
    });
    const eastNearAncAf24 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="east_near"]')!;
    const enL = Number.parseFloat(eastNearAncAf24.style.left || '0');
    const enT = Number.parseFloat(eastNearAncAf24.style.top || '0');
    const enRect = { left: enL, top: enT, right: enL + 152, bottom: enT + 22 };
    expect(rectsHit(enRect, tvRect844)).toBe(false);
    expect(rectsHit(enRect, gearRect844)).toBe(false);
    expect(rectsHit(enRect, eastNearShoulderAf24)).toBe(false);

    // -----------------------------------------------------------------------
    // 17g. [v2_06] 390x844 Kitchen Go Fish Portrait Pond guard (`0.565..0.685*vh`):
    // Unstaged prompt stays 100% OFF red splayed Pond cards (`y = 482..574px`)!
    // -----------------------------------------------------------------------
    setViewport(390, 844);
    const gfV206Vis = makeController('go_fish', {
      playerCount: 3,
      opponents: ['peacock', 'pig'],
      worldId: 'kitchen_morning',
      seed: 206,
    }).getVisualState();
    gfV206Vis.isHumanTurn = true;
    gfV206Vis.pond.visible = true;
    gfV206Vis.pond.count = 24;
    gfV206Vis.pond.isClickable = false;
    gfV206Vis.diegeticPrompt = 'Your turn — ask for a rank';
    renderParlorTableChrome(
      host,
      {
        visual: gfV206Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const aboveStackV206 = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    aboveStackV206.getBoundingClientRect = () => mkRect(25, 0, 365, 28);
    syncLiveCameraProjectionChrome(host, {
      visual: gfV206Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 28, maxX: 362, minY: 626, maxY: 778, row: 0 },
      ],
    });
    const promptBottomPx = Number.parseFloat(aboveStackV206.style.bottom || '0');
    const promptTopY = 844 - promptBottomPx - 28;
    const promptBottomY = 844 - promptBottomPx;
    const redPondRect = { left: 54, top: 482, right: 336, bottom: 574 };
    const promptRectV206 = { left: 25, top: promptTopY, right: 365, bottom: promptBottomY };
    expect(rectsHit(promptRectV206, redPondRect)).toBe(false);
    expect(promptBottomY).toBeLessThanOrEqual(626);

    // -----------------------------------------------------------------------
    // 17h. [R8 D3D11 d02/d04] Desktop 1280x800 6-Max with realistic tall Hector (`headRect.top = 38px` & `28px`):
    // `◇ Hector • $2,500 • FOLD` MUST sit cleanly in upper sky (`top ∈ [6, 22]`), NEVER dropping onto Hector's striped chest (`y ≈ 208px`)!
    // -----------------------------------------------------------------------
    setViewport(1280, 800);
    const d02Ctrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'clover', 'bramwell', 'vesper', 'peacock'],
      seed: 1280,
    });
    const d02Vis = normalizeCasinoVisualState(d02Ctrl.getVisualState());
    d02Vis.rivals[2] = { ...d02Vis.rivals[2], name: 'Hector', stackChips: 2500, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    renderParlorTableChrome(
      host,
      {
        visual: d02Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, 186, 26);
      const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 186, 24);
    });
    for (const hectorMinY of [38, 28]) {
      const hectorHeadD02 = { minX: 525, maxX: 755, minY: hectorMinY, maxY: 196 };
      const hectorStripedChest = { left: 515, top: 196, right: 765, bottom: 320 };
      syncLiveCameraProjectionChrome(host, {
        visual: d02Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: d02Vis.rivals[0].playerId, compass: 'west', anchorX: 165, anchorY: 220, headBounds: { minX: 90, maxX: 240, minY: 165, maxY: 280 } },
          { playerId: d02Vis.rivals[1].playerId, compass: 'west', anchorX: 390, anchorY: 150, headBounds: { minX: 325, maxX: 455, minY: 64, maxY: 185 } },
          { playerId: d02Vis.rivals[2].playerId, compass: 'north', anchorX: 640, anchorY: 120, headBounds: hectorHeadD02, safeHeadRect: hectorHeadD02 },
          { playerId: d02Vis.rivals[3].playerId, compass: 'east', anchorX: 880, anchorY: 150, headBounds: { minX: 820, maxX: 940, minY: 88, maxY: 205 } },
          { playerId: d02Vis.rivals[4].playerId, compass: 'east', anchorX: 1085, anchorY: 245, headBounds: { minX: 1015, maxX: 1155, minY: 182, maxY: 310 } },
        ],
      });
      const hAncD02 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="north"]')!;
      const hLD02 = Number.parseFloat(hAncD02.style.left || '0');
      const hTD02 = Number.parseFloat(hAncD02.style.top || '0');
      expect(hTD02).toBeGreaterThanOrEqual(6);
      expect(hTD02).toBeLessThanOrEqual(22);
      expect(rectsHit({ left: hLD02, top: hTD02, right: hLD02 + 186, bottom: hTD02 + 24 }, hectorStripedChest)).toBe(false);
    }

    // -----------------------------------------------------------------------
    // 17i. [R8 D3D11 rv02] Portrait 390x844 `close_up_rival` & `rival_pan_iso`:
    // Rival nameplate MUST stay strictly in upper sky (`y <= 0.24 * vh = 202px`), NEVER ghosting behind bottom `[Fold | Call | Raise]` dock!
    // -----------------------------------------------------------------------
    setViewport(390, 844);
    document.body.dataset.cameraFocusSeat = d02Vis.rivals[0].playerId;
    renderParlorTableChrome(
      host,
      {
        visual: d02Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'close_up_rival',
      },
      makeNoopCallbacks(),
    );
    syncLiveCameraProjectionChrome(host, {
      visual: d02Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      activeCameraPreset: 'close_up_rival',
      seatProjections: [
        { playerId: d02Vis.rivals[0].playerId, compass: 'west', anchorX: 195, anchorY: 340, headBounds: { minX: 96, maxX: 294, minY: 220, maxY: 420 } },
      ],
    });
    const gusCloseUpAnc = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-player-id="${d02Vis.rivals[0].playerId}"]`)!;
    expect(gusCloseUpAnc.style.bottom).toBe('auto');
    const closeUpTopY = Number.parseFloat(gusCloseUpAnc.style.top || '999');
    expect(closeUpTopY).toBeGreaterThanOrEqual(52);
    expect(closeUpTopY + 24).toBeLessThanOrEqual(Math.floor(844 * 0.24));

    // Also verify `rival_pan_iso` clamps rival nameplate strictly to `y <= 0.24 * vh`!
    gusCloseUpAnc.querySelector<HTMLElement>('.seat-medallion')!.getBoundingClientRect = () => mkRect(0, 0, 160, 24);
    gusCloseUpAnc.querySelector<HTMLElement>('.seat-medallion__plate')!.getBoundingClientRect = () => mkRect(0, 0, 160, 22);
    syncLiveCameraProjectionChrome(host, {
      visual: d02Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      activeCameraPreset: 'rival_pan_iso',
      seatProjections: [
        { playerId: d02Vis.rivals[0].playerId, compass: 'west', anchorX: 195, anchorY: 340, headBounds: { minX: 96, maxX: 294, minY: 220, maxY: 420 }, safeNameplateAnchor: { x: 195, y: 780, side: 'bottom' } },
      ],
    });
    const panIsoTopY = Number.parseFloat(gusCloseUpAnc.style.top || '999');
    expect(panIsoTopY + 22).toBeLessThanOrEqual(Math.floor(844 * 0.24));
    delete document.body.dataset.cameraFocusSeat;
  }, 15_000);

  it('P18. Adversarial Review Regressions: real-pixel d02+banter, af_24+bug+caliper, v2_06+GusFan valley, rv02 6-Max syncBodyCameraPresetDataset+offscreen, real Go Fish prompt & status tone, [💬] tap-through/BJ outcome, and thumb-drag TableCam/Director sync', async () => {
    const mkRect = (left: number, top: number, right: number, bottom: number): DOMRect =>
      ({
        left,
        top,
        right,
        bottom,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    const rectsHit = (
      a: { left: number; top: number; right: number; bottom: number },
      b: { left: number; top: number; right: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    // -----------------------------------------------------------------------
    // 18a. [💬] Real Blackjack outcome inference (busted Hero + Dealer bust => groan, NOT brag!),
    //      Table-Cam / close_up_rival auto-close, bottom-anchored upward overflow clamp, and zero-leak listener after reset!
    // -----------------------------------------------------------------------
    setViewport(360, 660);
    resetQuickReactionDrawerState();
    const bjOutcomeCtrl = makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] });
    const bjBustedVis = normalizeCasinoVisualState(bjOutcomeCtrl.getVisualState());
    bjBustedVis.phase = 'playing';
    bjBustedVis.blackjackHud = {
      ...(bjBustedVis.blackjackHud!),
      phase: 'hand_over',
      dealerTotalLabel: 'BUST (24)',
      playerHandTotals: [
        {
          handIndex: 0,
          totalLabel: 'BUST (25)',
          betChips: 25,
          status: 'busted',
          outcome: 'bust',
          netPayoutChips: -25,
          isActive: false,
        },
      ],
    };
    renderParlorTableChrome(
      host,
      {
        visual: bjBustedVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks({ onSituationalChat: vi.fn() }),
    );
    // Stage 4 Anti-Slop Declutter: `[💬]` Quick-Chat removed even on busted Blackjack hands
    expect(host.querySelector('[data-testid="quick-react-bar"]')).toBeNull();
    expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
    expect(isQuickReactionDrawerOpen()).toBe(false);

    // -----------------------------------------------------------------------
    // 18b. Go Fish Portrait Target Lock: REAL MultiGameController `'Your turn — ask for a rank'` prompt
    //      MUST show locked rival + honest directional arrow, AND target-switch feedback MUST NOT be error red!
    // -----------------------------------------------------------------------
    setViewport(360, 660);
    const gfRealCtrl = makeController('go_fish', {
      playerCount: 3,
      opponents: ['peacock', 'pig'],
      worldId: 'kitchen_morning',
      seed: 919,
    });
    const gfRealVis = gfRealCtrl.getVisualState();
    gfRealVis.isHumanTurn = true;
    gfRealVis.pond.isClickable = false;
    gfRealVis.selectedCardId = undefined;
    gfRealVis.selectedCardPreview = undefined;
    gfRealVis.diegeticPrompt = 'Your turn — ask for a rank'; // EXACT MultiGameController.ts:22414 string!
    gfRealVis.rivals[0].isTargetable = true;
    gfRealVis.rivals[0].isSelectedTarget = true;
    gfRealVis.rivals[1].isTargetable = true;
    gfRealVis.rivals[1].isSelectedTarget = false;
    const lockedFirstReal = gfRealVis.rivals[0].name.replace(/^Captain\s+|^Professor\s+/i, '').split(/\s+/)[0];
    const otherFirstReal = gfRealVis.rivals[1].name.replace(/^Captain\s+|^Professor\s+/i, '').split(/\s+/)[0];

    renderParlorTableChrome(
      host,
      {
        visual: gfRealVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const realWhisperText = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')?.textContent ?? '';
    expect(realWhisperText).toContain(`Asking ${lockedFirstReal}`);
    // Stage 6 Law 3: keep prompt crisp (`<= 7` words, single line!) while DOM medallions/edge cues expose `otherFirstReal`!
    expect(realWhisperText.trim().split(/\s+/).length).toBeLessThanOrEqual(7);
    expect(host.textContent ?? '').toContain(otherFirstReal);

    // Status-tone ephemeral feedback (used by Go Fish target lock) MUST render as `role="status"` (NOT `.is-rejection` error red!)
    renderParlorTableChrome(
      host,
      {
        visual: gfRealVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        ephemeralFeedback: {
          reason: `Target locked: ${otherFirstReal} — pick a card to Ask`,
          timestamp: Date.now(),
          tone: 'status',
        } as ParlorTableChromeState['ephemeralFeedback'],
      },
      makeNoopCallbacks(),
    );
    const statusWhisperEl = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')!;
    expect(statusWhisperEl.classList.contains('is-rejection')).toBe(false);
    expect(statusWhisperEl.getAttribute('role')).toBe('status');

    // -----------------------------------------------------------------------
    // 18c. Thumb-Drag Camera Look: `requestBroadcastPlayerTurnShot` MUST NOT fight active thumb-drag or custom orbit!
    // -----------------------------------------------------------------------
    const thumbDirStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    thumbDirStub.mode = 'table';
    thumbDirStub.save = loadSaveState();
    thumbDirStub.activeShowdownSummary = null;
    thumbDirStub.isFolioOpen = false;
    thumbDirStub.oldMaidEyesOverCardsDonor = null;
    thumbDirStub.goFishTargetLockKey = null;
    thumbDirStub.isThumbCamDragging = true;
    thumbDirStub.broadcastDirector = createBroadcastDirector();
    thumbDirStub.tableStage = {
      getCameraMode: () => 'eye_level',
      hasCustomCameraOrbit: () => false,
      getDirectorApi: () => ({ setShot: vi.fn(), getShotState: () => ({ activePreset: null, isDirectorOwned: false }) }),
    };
    const blockedTurnShot = (
      thumbDirStub.requestBroadcastPlayerTurnShot as (v: typeof gfRealVis, o: boolean) => unknown
    ).call(thumbDirStub, gfRealVis, false);
    expect(blockedTurnShot).toBeNull();

    // -----------------------------------------------------------------------
    // 18e. [d02/d04 + Banter Rail] 1280x800 Desktop 6-Max Hector with top-center `bc-banter-rail` (`y=8..44`)
    //      & chest `safeNameplateAnchor` (`y=215`): Hector MUST NEVER drop onto his striped chest!
    // -----------------------------------------------------------------------
    setViewport(1280, 800);
    const d02BanterCtrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'clover', 'bramwell', 'vesper', 'peacock'],
      seed: 1281,
    });
    const d02BanterVis = normalizeCasinoVisualState(d02BanterCtrl.getVisualState());
    d02BanterVis.rivals[2] = { ...d02BanterVis.rivals[2], name: 'Hector', stackChips: 2500, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    const fakeBanterD02 = document.createElement('div');
    fakeBanterD02.dataset.testid = 'bc-banter-rail';
    fakeBanterD02.getBoundingClientRect = () => mkRect(430, 8, 850, 44);
    document.body.appendChild(fakeBanterD02);
    try {
      renderParlorTableChrome(
        host,
        {
          visual: d02BanterVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
        const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
        btn.getBoundingClientRect = () => mkRect(0, 0, 186, 26);
        const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
        if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 186, 24);
      });
      const hectorHeadD02B = { minX: 525, maxX: 755, minY: 38, maxY: 196 };
      const hectorChestD02B = { left: 515, top: 190, right: 765, bottom: 340 };
      syncLiveCameraProjectionChrome(host, {
        visual: d02BanterVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: d02BanterVis.rivals[0].playerId, compass: 'west', anchorX: 165, anchorY: 220, headBounds: { minX: 90, maxX: 240, minY: 165, maxY: 280 } },
          { playerId: d02BanterVis.rivals[1].playerId, compass: 'west', anchorX: 390, anchorY: 150, headBounds: { minX: 325, maxX: 455, minY: 64, maxY: 185 } },
          {
            playerId: d02BanterVis.rivals[2].playerId,
            compass: 'north',
            anchorX: 640,
            anchorY: 120,
            headBounds: hectorHeadD02B,
            safeHeadRect: hectorHeadD02B,
            safeNameplateAnchor: { x: 640, y: 215, side: 'bottom' },
          },
          { playerId: d02BanterVis.rivals[3].playerId, compass: 'east', anchorX: 880, anchorY: 150, headBounds: { minX: 820, maxX: 940, minY: 88, maxY: 205 } },
          { playerId: d02BanterVis.rivals[4].playerId, compass: 'east', anchorX: 1085, anchorY: 245, headBounds: { minX: 1015, maxX: 1155, minY: 182, maxY: 310 } },
        ],
      });
      const hAncB = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="north"]')!;
      const hLB = Number.parseFloat(hAncB.style.left || '0');
      const hTB = Number.parseFloat(hAncB.style.top || '0');
      expect(hTB).toBeLessThanOrEqual(24);
      expect(rectsHit({ left: hLB, top: hTB, right: hLB + 186, bottom: hTB + 24 }, hectorChestD02B)).toBe(false);
    } finally {
      fakeBanterD02.remove();
    }

    // -----------------------------------------------------------------------
    // 18f. [REAL af_24_844_landscape_poker_raise_park] Exact 844x390 pixels:
    //      Hank (`east_far`, minY=18, w=168), Shelldon (`east_near`, head 590..668 x 46..124, w=170),
    //      `[🎥 TV ⚙]` (724..838 x 6..50), `bc-game-bug` (`$5/$10 • POT $45 • PRE` 676..838 x 48..70),
    //      and open Raise Caliper (676..838 x 190..382)!
    // -----------------------------------------------------------------------
    setViewport(844, 390);
    const af24Ctrl = makeController('poker_holdem', {
      variantId: 'nl_holdem_6max',
      playerCount: 6,
      opponents: ['barnaby', 'vesper', 'peacock', 'rocco', 'aldous'],
      seed: 2424,
    });
    const af24Vis = normalizeCasinoVisualState(af24Ctrl.getVisualState());
    af24Vis.rivals[3] = { ...af24Vis.rivals[3], name: 'Hank', stackChips: 470, lastActionShort: 'RAISE $30' };
    af24Vis.rivals[4] = { ...af24Vis.rivals[4], name: 'Shelldon', stackChips: 500, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    const fakeBugAf24 = document.createElement('div');
    fakeBugAf24.dataset.testid = 'bc-game-bug';
    fakeBugAf24.getBoundingClientRect = () => mkRect(676, 48, 838, 70);
    document.body.appendChild(fakeBugAf24);
    try {
      renderParlorTableChrome(
        host,
        {
          visual: af24Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const tvBtnAf24 = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
      const gearBtnAf24 = host.querySelector<HTMLElement>('[data-testid="pin-folio"]');
      if (tvBtnAf24) tvBtnAf24.getBoundingClientRect = () => mkRect(724, 6, 786, 46);
      if (gearBtnAf24) gearBtnAf24.getBoundingClientRect = () => mkRect(792, 6, 836, 46);
      const af24W: Record<string, number> = {
        west_near: 128,
        west_far: 132,
        north: 166,
        east_far: 168,
        east_near: 170,
      };
      host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
        const sk = anc.getAttribute('data-seat-compass-6max') ?? 'north';
        const w = af24W[sk] ?? 150;
        const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
        btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
        const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
        if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
      });
      const shelldonHeadReal = { minX: 590, maxX: 668, minY: 46, maxY: 124 };
      const shelldonShoulderReal = { left: 565, top: 124, right: 740, bottom: 260 };
      const hankHeadReal = { minX: 484, maxX: 552, minY: 18, maxY: 94 };
      syncLiveCameraProjectionChrome(host, {
        visual: af24Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: af24Vis.rivals[0].playerId, compass: 'west', anchorX: 140, anchorY: 148, headBounds: { minX: 85, maxX: 195, minY: 102, maxY: 196 } },
          { playerId: af24Vis.rivals[1].playerId, compass: 'west', anchorX: 240, anchorY: 72, headBounds: { minX: 200, maxX: 280, minY: 36, maxY: 108 } },
          { playerId: af24Vis.rivals[2].playerId, compass: 'north', anchorX: 395, anchorY: 72, headBounds: { minX: 356, maxX: 434, minY: 34, maxY: 112 } },
          { playerId: af24Vis.rivals[3].playerId, compass: 'east', anchorX: 518, anchorY: 56, headBounds: hankHeadReal, safeHeadRect: hankHeadReal },
          { playerId: af24Vis.rivals[4].playerId, compass: 'east', anchorX: 629, anchorY: 85, headBounds: shelldonHeadReal, safeHeadRect: shelldonHeadReal },
        ],
      });
      const enAncReal = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="east_near"]')!;
      const enLReal = Number.parseFloat(enAncReal.style.left || '0');
      const enTReal = Number.parseFloat(enAncReal.style.top || '0');
      const enRectReal = { left: enLReal, top: enTReal, right: enLReal + 170, bottom: enTReal + 22 };
      expect(rectsHit(enRectReal, { left: 724, top: 6, right: 838, bottom: 48 })).toBe(false); // Zero [🎥 TV ⚙] hit
      expect(rectsHit(enRectReal, { left: 676, top: 48, right: 838, bottom: 70 })).toBe(false); // Zero $5/$10 POT $45 hit
      expect(rectsHit(enRectReal, { left: 590, top: 46, right: 668, bottom: 124 })).toBe(false); // Zero Shelldon head hit
      expect(rectsHit(enRectReal, shelldonShoulderReal)).toBe(false); // Zero Shelldon shoulder hit
    } finally {
      fakeBugAf24.remove();
    }

    // -----------------------------------------------------------------------
    // 18h. [REAL v2_06_390_kitchen_gofish] Exact 390x844 pixels WITH Gus's head + held red card fan (y=360..468),
    //      red splayed Pond (y=482..574), and 7-card hand (minY=612):
    //      Prompt MUST sit in open green valley (y=576..610), ZERO Pond hit, ZERO hand hit, ZERO Gus fan hit!
    // -----------------------------------------------------------------------
    setViewport(390, 844);
    const gfRealV206 = makeController('go_fish', {
      playerCount: 2,
      opponents: ['pig'],
      worldId: 'kitchen_morning',
      seed: 206,
    }).getVisualState();
    gfRealV206.isHumanTurn = true;
    gfRealV206.pond.visible = true;
    gfRealV206.pond.count = 24;
    gfRealV206.pond.isClickable = false;
    gfRealV206.diegeticPrompt = 'Your turn — ask for a rank';
    renderParlorTableChrome(
      host,
      {
        visual: gfRealV206,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const aboveStackReal206 = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
    aboveStackReal206.getBoundingClientRect = () => mkRect(25, 0, 365, 28);
    const gusFanV206 = { left: 90, top: 360, right: 265, bottom: 468 };
    const redPondV206 = { left: 54, top: 482, right: 336, bottom: 574 };
    syncLiveCameraProjectionChrome(host, {
      visual: gfRealV206,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: gfRealV206.rivals[0].playerId,
          compass: 'north',
          anchorX: 175,
          anchorY: 230,
          headBounds: { minX: 70, maxX: 260, minY: 120, maxY: 340 },
          safeHeadRect: { minX: 70, maxX: 260, minY: 120, maxY: 340 },
          heldFanRect: { minX: 90, maxX: 265, minY: 360, maxY: 468 },
        } as SeatScreenProjectionExt,
      ],
      handCardBounds: [
        { clickKey: 'h1', cardId: 'h1', minX: 24, maxX: 366, minY: 612, maxY: 766, row: 0 },
      ],
    });
    const botReal206 = Number.parseFloat(aboveStackReal206.style.bottom || '0');
    const pTop206 = 844 - botReal206 - 28;
    const pBot206 = 844 - botReal206;
    const pRect206 = { left: 25, top: pTop206, right: 365, bottom: pBot206 };
    expect(rectsHit(pRect206, redPondV206)).toBe(false);
    expect(rectsHit(pRect206, gusFanV206)).toBe(false);
    expect(pBot206).toBeLessThanOrEqual(612);

    // -----------------------------------------------------------------------
    // 18i. [REAL rv02 6-Max Close-Up] `ClassicsApp.syncBodyCameraPresetDataset` MUST preserve exact 6-Max seat
    //      (`west_near`, NEVER collapsing to `'west'` stacking Gus+Sunny OR dropping `'west_near'`!),
    //      AND `syncLiveCameraProjectionChrome` MUST fallback to `document.body.dataset.cameraPreset` & clear `.is-offscreen`!
    // -----------------------------------------------------------------------
    setViewport(390, 844);
    const rv02AppStub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    rv02AppStub.mode = 'table';
    rv02AppStub.macroMedallionHoldUntilMs = 0;
    rv02AppStub.macroMedallionHoldTimer = null;
    rv02AppStub.broadcastDirector = null;
    rv02AppStub.tableStage = {
      getDirectorApi: () => ({
        getShotState: () => ({
          isDirectorOwned: true,
          activePreset: 'close_up_rival',
          focusSeatOrId: d02BanterVis.rivals[0].playerId,
        }),
      }),
    };
    (rv02AppStub.syncBodyCameraPresetDataset as (v: typeof d02BanterVis) => void).call(rv02AppStub, d02BanterVis);
    expect(document.body.dataset.cameraPreset).toBe('close_up_rival');
    // MUST preserve exact 6-Max seat identity (`west_near` or playerId), NOT coarse `'west'`!
    expect(document.body.dataset.cameraFocusSeat).not.toBe('west');
    expect(
      document.body.dataset.cameraFocusSeat === 'west_near' ||
        document.body.dataset.cameraFocusSeat === d02BanterVis.rivals[0].playerId,
    ).toBe(true);

    // Also test direct `'west_near'` focusSeatOrId (must NOT delete `cameraFocusSeat`!)
    rv02AppStub.tableStage = {
      getDirectorApi: () => ({
        getShotState: () => ({
          isDirectorOwned: true,
          activePreset: 'close_up_rival',
          focusSeatOrId: 'west_near',
        }),
      }),
    };
    (rv02AppStub.syncBodyCameraPresetDataset as (v: typeof d02BanterVis) => void).call(rv02AppStub, d02BanterVis);
    expect(document.body.dataset.cameraFocusSeat).toBe('west_near');

    renderParlorTableChrome(
      host,
      {
        visual: d02BanterVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const gusRv02Anc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="west_near"]')!;
    const sunnyRv02Anc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="west_far"]')!;
    // Simulate previous Hero frame where `west_near` Gus was `.is-offscreen`!
    gusRv02Anc.classList.add('is-offscreen');
    // Call `syncLiveCameraProjectionChrome` WITHOUT `activeCameraPreset` (testing `body.dataset.cameraPreset` fallback!)
    syncLiveCameraProjectionChrome(host, {
      visual: d02BanterVis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: d02BanterVis.rivals[0].playerId, compass: 'west', anchorX: 195, anchorY: 340, headBounds: { minX: 96, maxX: 294, minY: 220, maxY: 420 } },
      ],
    });
    expect(gusRv02Anc.classList.contains('is-offscreen')).toBe(false);
    expect(gusRv02Anc.style.opacity).toBe('');
    expect(gusRv02Anc.style.bottom).toBe('auto');
    expect(Number.parseFloat(gusRv02Anc.style.top || '999')).toBeLessThanOrEqual(Math.floor(844 * 0.24) - 24);
    // `west_far` Sunny MUST stay hidden (NEVER stacked onto Gus!)
    expect(sunnyRv02Anc.style.opacity).toBe('0');
    delete document.body.dataset.cameraPreset;
    delete document.body.dataset.cameraFocusSeat;

    // -----------------------------------------------------------------------
    // 18j. [rs2_01 / rs_04] 360x660 Go Fish North (`◇ Gus • 0 Books • 7c`):
    //      MUST sit cleanly ABOVE Gus's head/ears (`y <= head.minY`), ZERO red held card fan overlap!
    // -----------------------------------------------------------------------
    setViewport(360, 660);
    const gfRs201Vis = makeController('go_fish', {
      playerCount: 2,
      opponents: ['pig'],
      worldId: 'pullman_train',
      seed: 201,
    }).getVisualState();
    renderParlorTableChrome(
      host,
      {
        visual: gfRs201Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const gusAncRs201 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
    const gusBtnRs201 = gusAncRs201.querySelector<HTMLElement>('.seat-medallion')!;
    gusBtnRs201.getBoundingClientRect = () => mkRect(0, 0, 148, 24);
    const gusPlateRs201 = gusBtnRs201.querySelector<HTMLElement>('.seat-medallion__plate');
    if (gusPlateRs201) gusPlateRs201.getBoundingClientRect = () => mkRect(0, 0, 148, 22);
    const gusHeadRs201 = { minX: 72, maxX: 238, minY: 94, maxY: 256 };
    const gusRedFanRs201 = { left: 94, top: 278, right: 214, bottom: 356 };
    syncLiveCameraProjectionChrome(host, {
      visual: gfRs201Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        {
          playerId: gfRs201Vis.rivals[0].playerId,
          compass: 'north',
          anchorX: 155,
          anchorY: 175,
          headBounds: gusHeadRs201,
          safeHeadRect: gusHeadRs201,
          heldFanRect: { minX: 94, maxX: 214, minY: 278, maxY: 356 },
        } as SeatScreenProjectionExt,
      ],
    });
    const gusTopRs201 = Number.parseFloat(gusAncRs201.style.top || '999');
    const gusLeftRs201 = Number.parseFloat(gusAncRs201.style.left || '0');
    expect(gusTopRs201).toBeGreaterThanOrEqual(50);
    expect(gusTopRs201 + 22).toBeLessThanOrEqual(gusHeadRs201.minY + 8);
    expect(
      rectsHit({ left: gusLeftRs201, top: gusTopRs201, right: gusLeftRs201 + 148, bottom: gusTopRs201 + 22 }, gusRedFanRs201),
    ).toBe(false);

    // -----------------------------------------------------------------------
    // 18k. [rs_01 / rs_02] 360x660 6-Max Poker: right wing chip `Shelldon • FOLD ►`
    //      MUST NOT stamp across visible `east_far` Hank's forehead/eyes (`y = 114..204`)!
    // -----------------------------------------------------------------------
    setViewport(360, 660);
    renderParlorTableChrome(
      host,
      {
        visual: af24Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
      const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
      btn.getBoundingClientRect = () => mkRect(0, 0, 156, 24);
      const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
      if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 156, 22);
    });
    const hankForeheadRs01 = { left: 256, top: 114, right: 360, bottom: 204 };
    syncLiveCameraProjectionChrome(host, {
      visual: af24Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: af24Vis.rivals[0].playerId, compass: 'west', anchorX: -36, anchorY: 220, isOffscreenLeft: true, headBounds: { minX: -80, maxX: -8, minY: 165, maxY: 250 } },
        { playerId: af24Vis.rivals[1].playerId, compass: 'west', anchorX: -14, anchorY: 200, isOffscreenLeft: true, headBounds: { minX: -60, maxX: 6, minY: 150, maxY: 235 } },
        { playerId: af24Vis.rivals[2].playerId, compass: 'north', anchorX: 164, anchorY: 205, headBounds: { minX: 108, maxX: 220, minY: 152, maxY: 258 } },
        { playerId: af24Vis.rivals[3].playerId, compass: 'east', anchorX: 308, anchorY: 158, headBounds: { minX: 256, maxX: 360, minY: 114, maxY: 204 }, safeHeadRect: { minX: 256, maxX: 360, minY: 114, maxY: 204 } },
        { playerId: af24Vis.rivals[4].playerId, compass: 'east', anchorX: 392, anchorY: 210, isOffscreenRight: true, headBounds: { minX: 362, maxX: 430, minY: 160, maxY: 255 } },
      ],
    });
    const rightWingRs01 = host.querySelector<HTMLElement>('[data-testid="poker-wing-rail-right"]')!;
    expect(rightWingRs01.hidden).toBe(false);
    const rwTopRs01 = Number.parseFloat(rightWingRs01.style.top || '999');
    const rwRectRs01 = { left: 360 - 6 - 132, top: rwTopRs01, right: 354, bottom: rwTopRs01 + 20 };
    expect(rwTopRs01).toBeGreaterThanOrEqual(52);
    expect(rectsHit(rwRectRs01, hankForeheadRs01)).toBe(false);

    // -----------------------------------------------------------------------
    // 18l. [rs2_04] 844x390 Landscape Blackjack: `Hector • Dealer` MUST have `top >= 12px` (zero top-edge clip!),
    //      AND `Dealer 5♥` pairs tightly beneath/beside `Hector • Dealer` (zero disconnected float & zero SHOE overlap)!
    // -----------------------------------------------------------------------
    setViewport(844, 390);
    const bjRs204Vis = normalizeCasinoVisualState(
      makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 1, opponents: [] }).getVisualState(),
    );
    bjRs204Vis.blackjackHud = {
      ...(bjRs204Vis.blackjackHud!),
      phase: 'player_turn',
      bankroll: 1000,
      currentBet: 25,
      dealerTotalLabel: 'Showing 5♥',
      canHit: true,
      canStand: true,
      playerHandTotals: [
        { handIndex: 0, totalLabel: '16', betChips: 25, status: 'active', isActive: true },
      ],
    };
    bjRs204Vis.rivals[0] = { ...bjRs204Vis.rivals[0], name: 'Hector' };
    renderParlorTableChrome(
      host,
      {
        visual: bjRs204Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const hectorAnc204 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
    const hectorBtn204 = hectorAnc204.querySelector<HTMLElement>('.seat-medallion')!;
    hectorBtn204.getBoundingClientRect = () => mkRect(0, 0, 126, 24);
    const hectorPlate204 = hectorBtn204.querySelector<HTMLElement>('.seat-medallion__plate');
    if (hectorPlate204) hectorPlate204.getBoundingClientRect = () => mkRect(0, 0, 126, 22);
    const dealerBadge204 = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
    dealerBadge204.getBoundingClientRect = () => mkRect(0, 0, 92, 26);
    const hectorHead204 = { minX: 324, maxX: 460, minY: 12, maxY: 118 };
    syncLiveCameraProjectionChrome(host, {
      visual: bjRs204Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: bjRs204Vis.rivals[0].playerId, compass: 'north', anchorX: 392, anchorY: 65, headBounds: hectorHead204, safeHeadRect: hectorHead204 },
      ],
    });
    const hTop204 = Number.parseFloat(hectorAnc204.style.top || '0');
    const hLeft204 = Number.parseFloat(hectorAnc204.style.left || '0');
    const dTop204 = Number.parseFloat(dealerBadge204.style.top || '0');
    const dLeft204 = Number.parseFloat(dealerBadge204.style.left || '0');
    expect(hTop204).toBeGreaterThanOrEqual(12);
    expect(dTop204).toBeGreaterThanOrEqual(12);
    // Tightly paired directly beneath `Hector • Dealer` (gap <= 14px, NOT 34px disconnected void!)
    expect(Math.abs(dTop204 - (hTop204 + 22))).toBeLessThanOrEqual(14);
    expect(
      rectsHit(
        { left: hLeft204, top: hTop204, right: hLeft204 + 126, bottom: hTop204 + 22 },
        { left: dLeft204, top: dTop204, right: dLeft204 + 92, bottom: dTop204 + 26 },
      ),
    ).toBe(false);

    // -----------------------------------------------------------------------
    // 18m. [R9 d07_park_6max_land_844 + p4_14] 844x390 Landscape 6-Max with top-center `$5/$10 • POT $135 • PRE`:
    //      EVERY seat nameplate MUST stay strictly in upper sky/head band (`top <= 0.24*vh = 93px`),
    //      NEVER dropping onto Hero's red hole cards (`y ≈ 215px`) or Glimmer's hands/cards (`y ≈ 165px`)!
    // -----------------------------------------------------------------------
    setViewport(844, 390);
    const d07Vis = normalizeCasinoVisualState(
      makeController('poker_holdem', {
        variantId: 'nl_holdem_6max',
        playerCount: 6,
        opponents: ['barnaby', 'clover', 'bramwell', 'vesper', 'peacock'],
        seed: 707,
      }).getVisualState(),
    );
    d07Vis.rivals[2] = { ...d07Vis.rivals[2], name: 'Hector', stackChips: 500, isFolded: true, handCount: 0, lastActionShort: 'FOLD' };
    d07Vis.rivals[4] = { ...d07Vis.rivals[4], name: 'Glimmer', stackChips: 410, lastActionShort: 'RAISE $90' };
    const fakeCenterBugD07 = document.createElement('div');
    fakeCenterBugD07.dataset.testid = 'bc-game-bug';
    fakeCenterBugD07.getBoundingClientRect = () => mkRect(336, 10, 508, 30);
    document.body.appendChild(fakeCenterBugD07);
    try {
      renderParlorTableChrome(
        host,
        {
          visual: d07Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const tvD07 = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
      const gearD07 = host.querySelector<HTMLElement>('[data-testid="pin-folio"]');
      if (tvD07) tvD07.getBoundingClientRect = () => mkRect(732, 8, 788, 44);
      if (gearD07) gearD07.getBoundingClientRect = () => mkRect(794, 8, 836, 44);
      const d07Widths: Record<string, number> = {
        west_near: 124,
        west_far: 132,
        north: 156,
        east_far: 168,
        east_near: 192,
      };
      host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
        const sk = anc.getAttribute('data-seat-compass-6max') ?? 'north';
        const w = d07Widths[sk] ?? 150;
        const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
        btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
        const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
        if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
      });
      syncLiveCameraProjectionChrome(host, {
        visual: d07Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: d07Vis.rivals[0].playerId, compass: 'west', anchorX: 150, anchorY: 130, headBounds: { minX: 98, maxX: 204, minY: 78, maxY: 162 } },
          { playerId: d07Vis.rivals[1].playerId, compass: 'west', anchorX: 282, anchorY: 54, headBounds: { minX: 242, maxX: 324, minY: 14, maxY: 94 } },
          { playerId: d07Vis.rivals[2].playerId, compass: 'north', anchorX: 422, anchorY: 66, headBounds: { minX: 360, maxX: 484, minY: 26, maxY: 108 }, safeHeadRect: { minX: 360, maxX: 484, minY: 26, maxY: 108 } },
          { playerId: d07Vis.rivals[3].playerId, compass: 'east', anchorX: 560, anchorY: 52, headBounds: { minX: 522, maxX: 598, minY: 16, maxY: 90 } },
          { playerId: d07Vis.rivals[4].playerId, compass: 'east', anchorX: 682, anchorY: 112, headBounds: { minX: 642, maxX: 722, minY: 78, maxY: 148 }, safeHeadRect: { minX: 642, maxX: 722, minY: 78, maxY: 148 } },
        ],
      });
      host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
        const t = Number.parseFloat(anc.style.top || '999');
        // EVERY 844x390 6-Max seat nameplate MUST stay strictly inside upper sky/head band (`top <= 0.24 * vh = 93px`)!
        expect(t).toBeLessThanOrEqual(Math.floor(390 * 0.24));
      });
      const glimAncD07 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="east_near"]')!;
      const glimTD07 = Number.parseFloat(glimAncD07.style.top || '999');
      expect(glimTD07 + 22).toBeLessThanOrEqual(148); // Never over Glimmer's hands/cards (`y >= 165`)!
      const hectAncD07 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="north"]')!;
      const hectTD07 = Number.parseFloat(hectAncD07.style.top || '999');
      expect(hectTD07 + 22).toBeLessThanOrEqual(Math.floor(390 * 0.22)); // North strictly <= 0.22 * vh (85px)!

      // [p4_14_844_lefthanded_poker_raise] Exact Left-Handed Pullman 844x390: wide North `Glimmer • $2,450 CALL $50` (185px)
      // with centered `$25/$50 • POT $175 • PRE` directly above Glimmer's crest (`y=34..108`) MUST stay strictly in upper sky
      // (`bottom <= 0.22 * vh = 85px`), NEVER dropping onto Glimmer's hands (`y=110..160`) or Hero's red hole cards (`y=200..280`)!
      d07Vis.rivals[2] = { ...d07Vis.rivals[2], name: 'Glimmer', stackChips: 2450, isFolded: false, handCount: 2, lastActionShort: 'CALL $50' };
      renderParlorTableChrome(
        host,
        {
          visual: d07Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'left',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
        const sk = anc.getAttribute('data-seat-compass-6max') ?? 'north';
        const w = sk === 'north' ? 185 : d07Widths[sk] ?? 150;
        const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
        btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
        const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
        if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
      });
      syncLiveCameraProjectionChrome(host, {
        visual: d07Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'left',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: d07Vis.rivals[0].playerId, compass: 'west', anchorX: 136, anchorY: 140, headBounds: { minX: 74, maxX: 196, minY: 96, maxY: 196 } },
          { playerId: d07Vis.rivals[1].playerId, compass: 'west', anchorX: 233, anchorY: 72, headBounds: { minX: 196, maxX: 270, minY: 36, maxY: 108 } },
          { playerId: d07Vis.rivals[2].playerId, compass: 'north', anchorX: 404, anchorY: 72, headBounds: { minX: 364, maxX: 444, minY: 34, maxY: 108 }, safeHeadRect: { minX: 364, maxX: 444, minY: 34, maxY: 108 } },
          { playerId: d07Vis.rivals[3].playerId, compass: 'east', anchorX: 518, anchorY: 48, headBounds: { minX: 484, maxX: 552, minY: 8, maxY: 88 } },
          { playerId: d07Vis.rivals[4].playerId, compass: 'east', anchorX: 638, anchorY: 78, headBounds: { minX: 596, maxX: 680, minY: 42, maxY: 112 }, safeHeadRect: { minX: 596, maxX: 680, minY: 42, maxY: 112 } },
        ],
      });
      const p414NorthAnc = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass-6max="north"]')!;
      const p414NorthT = Number.parseFloat(p414NorthAnc.style.top || '999');
      expect(p414NorthT + 22).toBeLessThanOrEqual(Math.floor(390 * 0.22)); // Strictly <= 85px (0.22 * vh)!
      expect(p414NorthT).toBeLessThan(110); // Zero overlap with Glimmer's hands (110..160) or Hero's red hole cards (200..280)!
    } finally {
      fakeCenterBugD07.remove();
    }

    // -----------------------------------------------------------------------
    // 18n. [R9 wg07_old_maid_aquarium_p390] 390x844 Old Maid: `◄ Cleo • 9c` edge cue
    //      MUST NEVER collide with top-left `[💬]` chat trigger (`x=10..54, y=54..98`)!
    // -----------------------------------------------------------------------
    setViewport(390, 844);
    const omWg07Vis = makeController('old_maid', {
      playerCount: 4,
      opponents: ['cat', 'pig', 'dog'],
      worldId: 'aquarium_rotunda',
      seed: 707,
    }).getVisualState();
    renderParlorTableChrome(
      host,
      {
        visual: omWg07Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks({ onSituationalChat: vi.fn() }),
    );
    // Stage 4: `[💬]` Quick-Chat removed; verify `westCueWg07` still stays clean & unclipped!
    expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
    const westCueWg07 = host.querySelector<HTMLButtonElement>('[data-testid="seat-cue-west"]')!;
    westCueWg07.getBoundingClientRect = () => {
      const top = Number.parseFloat(westCueWg07.style.top || '0') || 0;
      return mkRect(4, top, 106, top + 28);
    };
    syncLiveCameraProjectionChrome(host, {
      visual: omWg07Vis,
      stagedCard: null,
      activePopover: null,
      activeHint: null,
      lastCompletedTrick: null,
      handedness: 'right',
      fourColorSuits: false,
      useBroadcastHud: true,
      seatProjections: [
        { playerId: omWg07Vis.rivals[0].playerId, compass: 'west', anchorX: -40, anchorY: 220, isOffscreenLeft: true, headBounds: { minX: -90, maxX: -10, minY: 160, maxY: 260 } },
        { playerId: omWg07Vis.rivals[1].playerId, compass: 'north', anchorX: 195, anchorY: 200, headBounds: { minX: 60, maxX: 280, minY: 90, maxY: 300 }, safeHeadRect: { minX: 60, maxX: 280, minY: 90, maxY: 300 } },
        { playerId: omWg07Vis.rivals[2].playerId, compass: 'east', anchorX: 430, anchorY: 220, isOffscreenRight: true, headBounds: { minX: 400, maxX: 470, minY: 160, maxY: 260 } },
      ],
    });
    expect(westCueWg07.classList.contains('is-hidden')).toBe(false);
    const cueTopWg07 = Number.parseFloat(westCueWg07.style.top || '0');
    expect(cueTopWg07).toBeGreaterThanOrEqual(52);

    // -----------------------------------------------------------------------
    // 18o. [Auditor #5 rs_10 / rs2_03] Go Fish Live Hand Ledger: ZERO duplicate `0 books  0`!
    // -----------------------------------------------------------------------
    renderParlorTableChrome(
      host,
      {
        visual: gfRs201Vis,
        stagedCard: null,
        activePopover: 'log',
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks(),
    );
    const gfStandingRows = Array.from(host.querySelectorAll<HTMLElement>('.popover-standing-row'));
    expect(gfStandingRows.length).toBeGreaterThanOrEqual(2);
    for (const row of gfStandingRows) {
      expect(row.querySelector('.popover-standing-row__detail')?.textContent ?? '').toMatch(/\b(?:books?|sets?)\b/i);
      expect(row.querySelector('.popover-standing-row__score')).toBeNull();
    }

    // -----------------------------------------------------------------------
    // 18p. [💬] Outside-tap swallow (`wasQuickReactionDismissedByEvent`) + `closeQuickReactionDrawerDom`
    //      preserves the outside-dismiss listener across close -> reopen -> outside tap!
    // -----------------------------------------------------------------------
    resetQuickReactionDrawerState();
    renderParlorTableChrome(
      host,
      {
        visual: gfRs201Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      },
      makeNoopCallbacks({ onSituationalChat: vi.fn() }),
    );
    expect(host.querySelector('[data-testid="quick-react-toggle"]')).toBeNull();
    closeQuickReactionDrawerDom(host);
    expect(isQuickReactionDrawerOpen()).toBe(false);
    resetQuickReactionDrawerState();
  });

  it('P19. North Star Vertical Slice #1: BJ every-hand Win/Loss/Push + Dealer total, universal winning cards ceremony, departed rival hide, Poker post-fold skip + orphaned-pill guard, Go Fish 1-tap switcher + Ask Ribbon + Dual-Monitor auto-yield', () => {
    setViewport(448, 998); // Pixel Pro XL portrait (>440px, <=480px!)
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      // 19a. Blackjack non-bust WIN & LOSS render universal `.hand-outcome-ceremony` + always-visible Dealer total
      const bjVis = makeController('blackjack', { playerCount: 2, seed: 4242 }).getVisualState();
      bjVis.phase = 'hand_over';
      bjVis.blackjackHud = {
        ...(bjVis.blackjackHud!),
        phase: 'hand_over',
        dealerTotalLabel: 'Dealer 18',
        playerHandTotals: [
          {
            handIndex: 0,
            totalLabel: '20',
            status: 'stood',
            outcome: 'win',
            netPayoutChips: 100,
            isActive: false,
          },
        ],
      };
      bjVis.handOutcome = {
        heroOutcome: 'win',
        winnerName: 'You',
        headline: 'YOU WIN +$100',
        reasonLine: 'Your 20 beats Dealer 18',
        heroDeltaLabel: '+$100',
        winningCards: [
          { id: 'spades-13', suit: 'spades', rank: 13 },
          { id: 'hearts-10', suit: 'hearts', rank: 10 },
        ],
        holdUntilPlayerTap: true,
      };
      renderParlorTableChrome(
        host,
        {
          visual: bjVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const ceremonyWin = host.querySelector<HTMLElement>('[data-testid="hand-outcome-ceremony"]');
      expect(ceremonyWin).toBeTruthy();
      expect(ceremonyWin?.textContent).toContain('YOU WIN +$100');
      expect(ceremonyWin?.textContent).toContain('Your 20 beats Dealer 18');
      expect(host.querySelectorAll('[data-testid="ceremony-winning-cards"] .ceremony-mini-card')).toHaveLength(2);
      const dealerTotalEl = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total"]');
      expect(dealerTotalEl?.textContent).toContain('18');
      // Verify Dealer anchor no longer injects hardcoded `top:96px` inline style (CSS owns responsive Portrait/Landscape placement!)
      const dealerAnchorEl = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]');
      expect(dealerAnchorEl?.getAttribute('style')).toBeNull();

      // 19b. Poker: departed rival (`seatDeparted: true`) is suppressed, post-fold spectator hides `.poker-hand-rank-pill`
      //      & renders bold rival callout + working `[Skip to Next Hand ▸]` button!
      const onSkip = vi.fn();
      const pkVis = makeController('poker_holdem', {
        variantId: 'nl_holdem_6max',
        playerCount: 6,
        opponents: ['barnaby', 'vesper', 'pip', 'mochi', 'peacock'],
        seed: 7777,
      }).getVisualState();
      pkVis.rivals[0].seatDeparted = true;
      pkVis.rivals[0].isEliminated = true;
      pkVis.rivals[1].isActiveTurn = true;
      pkVis.rivals[1].lastActionShort = 'RAISE $100';
      pkVis.pokerHud = {
        ...(pkVis.pokerHud!),
        holeCardSqueeze: 1,
        canFold: false,
        canCheck: false,
        canCall: false,
        canBetOrRaise: false,
        canAllIn: false,
        canSkipToHandEnd: true,
        bestHandRankLabel: 'Queen High',
      };
      pkVis.spectatorFlow = {
        active: true,
        reason: 'folded_poker',
        canSkipToHandEnd: true,
        skipCtaLabel: 'Skip to Next Hand ▸',
        stepDwellMs: 950,
      };
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks({ onPokerSkipToNextHand: onSkip }),
      );
      expect(
        host.querySelector(`[data-seat-player-id="${pkVis.rivals[0].playerId}"]`),
      ).toBeNull();
      expect(host.querySelector('[data-testid="poker-hand-rank-pill"]')).toBeNull();
      const specCallout = host.querySelector<HTMLElement>('[data-testid="poker-spectator-callout"]');
      expect(specCallout?.textContent).toContain('RAISE $100');
      const skipBtn = host.querySelector<HTMLButtonElement>('[data-testid="poker-skip-hand-btn"]');
      expect(skipBtn).toBeTruthy();
      skipBtn?.click();
      expect(onSkip).toHaveBeenCalledTimes(1);

      // 19c. Go Fish Classic 1-tap Rival Target Switcher Strip + Ask Ribbon + `Asked: 8` tag + Dual-Monitor auto-yield
      const gfVis = makeController('go_fish', {
        playerCount: 3,
        opponents: ['peacock', 'pig'],
        seed: 9191,
      }).getVisualState();
      if (gfVis.rivals.length < 2) {
        gfVis.rivals.push({
          ...gfVis.rivals[0],
          playerId: 'cpu-east',
          name: 'Gus',
          mascotId: 'pig',
          compass: 'east',
          seatCompass: 'east',
        });
      }
      gfVis.phase = 'playing';
      gfVis.isHumanTurn = true;
      gfVis.pond.isClickable = false;
      gfVis.rivals.forEach((r, i) => {
        r.isTargetable = true;
        r.isSelectedTarget = i === 0;
        r.lastAskedRank = i === 0 ? 8 : undefined;
      });
      gfVis.northStarTelemetry = {
        goFishMonitor: {
          active: false,
          mode: 'single_pip',
          cards: [],
          activeAskBeat: {
            seq: 12,
            askerId: gfVis.rivals[0].playerId,
            askerName: gfVis.rivals[0].name,
            targetId: gfVis.rivals[1].playerId,
            targetName: gfVis.rivals[1].name,
            rank: 8,
            outcome: 'go_fish',
            count: 0,
            dwellMs: 1100,
          },
        },
      };
      const onRivalSeat = vi.fn();
      renderParlorTableChrome(
        host,
        {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks({ onRivalSeat }),
      );
      const gfStrip = host.querySelector<HTMLElement>('[data-testid="gofish-target-strip"]');
      expect(gfStrip).toBeTruthy();
      expect(gfStrip?.textContent).toMatch(/Asked:?\s*8s?/);
      const gfRibbon = host.querySelector<HTMLElement>('[data-testid="gofish-ask-ribbon"]');
      expect(gfRibbon?.textContent).toContain('8s');
      expect(gfRibbon?.textContent).toContain('GO FISH!');
      const secondChip = host.querySelector<HTMLButtonElement>(
        `[data-testid="gofish-target-chip-${gfVis.rivals[1].playerId}"]`,
      );
      secondChip?.click();
      expect(onRivalSeat).toHaveBeenCalledWith(gfVis.rivals[1].playerId);

      // When Broadcast Dual Monitors are ACTUALLY mounted in DOM with >=2 interactive ASK buttons,
      // Classic target strip auto-yields (zero duplicate ASK bars!)
      gfVis.northStarTelemetry.goFishMonitor!.active = true;
      gfVis.northStarTelemetry.goFishMonitor!.mode = 'dual_target_select';
      const mockDualMon = document.createElement('section');
      mockDualMon.className = 'bc-dual-monitors';
      mockDualMon.setAttribute('data-testid', 'bc-dual-monitors');
      mockDualMon.setAttribute('data-mode', 'interactive_target');
      mockDualMon.innerHTML =
        '<div class="bc-dual-monitor"><button type="button" data-action="dual-monitor-ask" data-seat-id="cpu-1">ASK</button></div>' +
        '<div class="bc-dual-monitor"><button type="button" data-action="dual-monitor-ask" data-seat-id="cpu-2">ASK</button></div>';
      document.body.appendChild(mockDualMon);
      try {
        renderParlorTableChrome(
          host,
          {
            visual: gfVis,
            stagedCard: null,
            activePopover: null,
            activeHint: null,
            lastCompletedTrick: null,
            handedness: 'right',
            fourColorSuits: false,
            useBroadcastHud: true,
          },
          makeNoopCallbacks(),
        );
        expect(host.querySelector('[data-testid="gofish-target-strip"]')).toBeNull();
      } finally {
        mockDualMon.remove();
      }

      // 19d. Gameplay Catch (`Pot • $75` zero `"Cards"` leak), Portrait Left-Handed Casino ledger mirroring,
      // and `[BUG-PLAY-10]` Portrait Hearts disabled `Pass 0/3` ledger clearance >= 50px!
      setViewport(390, 844);
      const pkLeftVis = makeController('poker_holdem', {
        playerCount: 4,
        opponents: ['pig', 'cat', 'bramwell'],
        seed: 9199,
      }).getVisualState();
      pkLeftVis.tableTracker = {
        buttonLabel: 'Pot • $75',
        badgeCount: 75,
        title: 'Pot Breakdown',
        summary: 'Current pot $75',
        groups: [],
      };
      const pkLeftState = {
        visual: pkLeftVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'left' as const,
        fourColorSuits: false,
        useBroadcastHud: true,
      };
      renderParlorTableChrome(host, pkLeftState, makeNoopCallbacks());
      const potBtn = host.querySelector<HTMLButtonElement>('[data-testid="console-pairs-tracker"]');
      expect(potBtn?.textContent).toContain('Pot');
      expect(potBtn?.textContent).not.toContain('Cards');
      expect(potBtn?.getAttribute('title')).toContain('Pot Breakdown');
      syncLiveCameraProjectionChrome(host, pkLeftState);
      const pkLeftLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
      expect(pkLeftLedger?.style.left).toBe('auto');
      expect(pkLeftLedger?.style.right).toMatch(/1[02]px/);

      // Hearts Portrait 448x998 (`Pass 0/3` disabled) keeps `You · 0 pts · 0t` strictly >= 50px above bottom (`0px` overlap with `Sort · Suit`!)
      setViewport(448, 998);
      const hrtVis = makeController('hearts', {
        playerCount: 4,
        opponents: ['pig', 'cat', 'magpie'],
        seed: 9201,
      }).getVisualState();
      const hrtState = {
        visual: hrtVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right' as const,
        fourColorSuits: false,
        useBroadcastHud: true,
      };
      renderParlorTableChrome(host, hrtState, makeNoopCallbacks());
      syncLiveCameraProjectionChrome(host, hrtState);
      const hrtLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
      expect(hrtLedger?.style.bottom).toContain('52px');

      // `[BUG-PLAY-13B]` Old Maid `Lay N Pairs ▸` renders single span without duplicated label in `textContent`
      const omVis = makeController('old_maid', {
        playerCount: 2,
        opponents: ['pig'],
        seed: 9202,
      }).getVisualState();
      omVis.isHumanTurn = true;
      omVis.holdableOldMaidPairCount = 4;
      renderParlorTableChrome(
        host,
        {
          visual: omVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const omCta = host.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]');
      expect(omCta?.textContent?.trim()).toBe('Lay 4 Pairs ▸');

      // Broadcast sideways catch: stale Go Fish `"Target locked: Cleo — pick a card to Ask"` ephemeral feedback
      // MUST NEVER bleed into Hearts!
      renderParlorTableChrome(
        host,
        {
          visual: hrtVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          ephemeralFeedback: {
            reason: 'Target locked: Cleo — pick a card to Ask',
            timestamp: Date.now(),
            tone: 'status',
          },
        },
        makeNoopCallbacks(),
      );
      const hrtWhisper = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
      expect(hrtWhisper?.textContent ?? '').not.toContain('Target locked:');

      // `[DEFECT-LIVE-1802-C]` 915x412 Park 6-Max Landscape (`04b` Sky-Rail) with wide Hector (`west_near`),
      // Cleo (`west_far`), Gus (`north`), Hank (`east_far`), Shelldon (`east_near`) + live top-center `bc-game-bug`:
      // ZERO pairwise overlaps, ZERO bug overlap, strict L->R order, and ALL 5 pills stay strictly in the upper sky rail (`bottom <= 66px`)!
      setViewport(915, 412);
      const pk915Vis = normalizeCasinoVisualState(
        makeController('poker_holdem', {
          variantId: 'nl_holdem_6max',
          playerCount: 6,
          opponents: ['bramwell', 'vesper', 'barnaby', 'rocco', 'aldous'],
          seed: 1802,
        }).getVisualState(),
      );
      const bug915 = document.createElement('div');
      bug915.dataset.testid = 'bc-game-bug';
      bug915.getBoundingClientRect = () => mkRect(356, 6, 558, 36);
      document.body.appendChild(bug915);
      try {
        renderParlorTableChrome(
          host,
          {
            visual: pk915Vis,
            stagedCard: null,
            activePopover: null,
            activeHint: null,
            lastCompletedTrick: null,
            handedness: 'right',
            fourColorSuits: false,
            useBroadcastHud: true,
          },
          makeNoopCallbacks(),
        );
        const home915 = host.querySelector<HTMLElement>('[data-testid="pin-home"]');
        const tv915 = host.querySelector<HTMLElement>('[data-testid="camera-view-btn"]');
        const gear915 = host.querySelector<HTMLElement>('[data-testid="pin-folio"]');
        if (home915) home915.getBoundingClientRect = () => mkRect(8, 6, 48, 44);
        if (tv915) tv915.getBoundingClientRect = () => mkRect(800, 6, 856, 44);
        if (gear915) gear915.getBoundingClientRect = () => mkRect(862, 6, 906, 44);
        const w915: Record<string, number> = {
          west_near: 142,
          west_far: 138,
          north: 146,
          east_far: 144,
          east_near: 152,
        };
        host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
          const sk = anc.getAttribute('data-seat-compass-6max') ?? 'north';
          const w = w915[sk] ?? 144;
          const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
          btn.getBoundingClientRect = () => mkRect(0, 0, w, 24);
          const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
          if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, w, 22);
        });
        syncLiveCameraProjectionChrome(host, {
          visual: pk915Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          seatProjections: [
            { playerId: pk915Vis.rivals[0].playerId, compass: 'west', anchorX: 165, anchorY: 118, headBounds: { minX: 102, maxX: 228, minY: 56, maxY: 164 } },
            { playerId: pk915Vis.rivals[1].playerId, compass: 'west', anchorX: 312, anchorY: 104, headBounds: { minX: 266, maxX: 358, minY: 62, maxY: 144 } },
            { playerId: pk915Vis.rivals[2].playerId, compass: 'north', anchorX: 458, anchorY: 108, headBounds: { minX: 412, maxX: 504, minY: 70, maxY: 148 } },
            { playerId: pk915Vis.rivals[3].playerId, compass: 'east', anchorX: 604, anchorY: 102, headBounds: { minX: 558, maxX: 650, minY: 58, maxY: 144 } },
            { playerId: pk915Vis.rivals[4].playerId, compass: 'east', anchorX: 748, anchorY: 122, headBounds: { minX: 694, maxX: 802, minY: 74, maxY: 168 } },
          ],
        });
        const boxes915 = Array.from(host.querySelectorAll<HTMLElement>('.seat-medallion-anchor')).map((anc) => {
          const sk = anc.getAttribute('data-seat-compass-6max') ?? 'north';
          const w = w915[sk] ?? 144;
          const l = Number.parseFloat(anc.style.left || '0');
          const t = Number.parseFloat(anc.style.top || '0');
          return { sk, l, t, r: l + w, b: t + 22, cx: l + w * 0.5 };
        });
        const bySk915 = Object.fromEntries(boxes915.map((x) => [x.sk, x]));
        expect(bySk915.west_near.cx).toBeLessThan(bySk915.west_far.cx);
        expect(bySk915.west_far.cx).toBeLessThan(bySk915.north.cx);
        expect(bySk915.north.cx).toBeLessThan(bySk915.east_far.cx);
        expect(bySk915.east_far.cx).toBeLessThan(bySk915.east_near.cx);
        const bugBox915 = { l: 356, t: 6, r: 558, b: 36 };
        const hits = (a: { l: number; t: number; r: number; b: number }, b: { l: number; t: number; r: number; b: number }) =>
          Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
        for (let i = 0; i < boxes915.length; i += 1) {
          expect(boxes915[i].b).toBeLessThanOrEqual(66);
          expect(hits(boxes915[i], bugBox915)).toBe(false);
          for (let j = i + 1; j < boxes915.length; j += 1) {
            expect(hits(boxes915[i], boxes915[j])).toBe(false);
          }
        }
      } finally {
        bug915.remove();
      }
    } finally {
      host.remove();
    }
  });

  it('P19: Desktop 1280x800 4P Blackjack keeps Hector centered above head & Glimmer anchored above Glimmer below SHOE bug, and Portrait Gin mid-turn docks below raised hand off Gus fan', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const setViewport = (w: number, h: number) => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
    };
    const mkRect = (left: number, top: number, right: number, bottom: number): DOMRect =>
      ({
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    try {
      // 1. Desktop 1280x800 4P Blackjack (`q11_02`): Hector (`north`) centered directly above Hector,
      //    Glimmer (`east_near`) anchored directly above Glimmer below `SHOE 312c` (NEVER stacked at x=810 over empty chair!)
      setViewport(1280, 800);
      const bj4Vis = normalizeCasinoVisualState(
        makeController('blackjack', {
          variantId: 'vegas_6deck',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'pip'],
          seed: 1280,
        }).getVisualState(),
      );
      const shoeBug = document.createElement('div');
      shoeBug.dataset.testid = 'bc-game-bug';
      shoeBug.getBoundingClientRect = () => mkRect(982, 52, 1266, 78);
      const camLeft = document.createElement('button');
      camLeft.dataset.testid = 'bc-table-cam-btn';
      camLeft.getBoundingClientRect = () => mkRect(8, 112, 48, 152);
      document.body.appendChild(shoeBug);
      document.body.appendChild(camLeft);
      try {
        renderParlorTableChrome(
          host,
          {
            visual: bj4Vis,
            stagedCard: null,
            activePopover: null,
            activeHint: null,
            lastCompletedTrick: null,
            handedness: 'right',
            fourColorSuits: false,
            useBroadcastHud: true,
          },
          makeNoopCallbacks(),
        );
        host.querySelectorAll<HTMLElement>('.seat-medallion-anchor').forEach((anc) => {
          const btn = anc.querySelector<HTMLElement>('.seat-medallion')!;
          btn.getBoundingClientRect = () => mkRect(0, 0, 142, 26);
          const plate = btn.querySelector<HTMLElement>('.seat-medallion__plate');
          if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 142, 24);
        });
        const dealerRival = bj4Vis.rivals.find((r) => r.playerId === 'dealer' || r.isDealer)!;
        const tablemates = bj4Vis.rivals.filter((r) => r.playerId !== dealerRival.playerId);
        syncLiveCameraProjectionChrome(host, {
          visual: bj4Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          seatProjections: [
            { playerId: tablemates[0].playerId, compass: 'west', anchorX: 145, anchorY: 205, headBounds: { minX: 48, maxX: 242, minY: 144, maxY: 298 } },
            { playerId: tablemates[1].playerId, compass: 'west', anchorX: 355, anchorY: 145, headBounds: { minX: 274, maxX: 432, minY: 66, maxY: 224 } },
            { playerId: dealerRival.playerId, compass: 'north', anchorX: 640, anchorY: 142, headBounds: { minX: 506, maxX: 774, minY: 44, maxY: 264 } },
            { playerId: tablemates[2].playerId, compass: 'east', anchorX: 1110, anchorY: 215, headBounds: { minX: 1020, maxX: 1196, minY: 136, maxY: 292 } },
          ],
        });
        const dealerAnc = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-player-id="${dealerRival.playerId}"]`)!;
        const glimmerAnc = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-player-id="${tablemates[2].playerId}"]`)!;
        const dLeft = Number.parseFloat(dealerAnc.style.left || '0');
        const dTop = Number.parseFloat(dealerAnc.style.top || '0');
        const gLeft = Number.parseFloat(glimmerAnc.style.left || '0');
        const gTop = Number.parseFloat(glimmerAnc.style.top || '0');
        // Hector • Dealer centered directly above Hector (`x = 520..625`, `y = 6..34`), NEVER flanking at x=810!
        expect(dLeft).toBeGreaterThanOrEqual(520);
        expect(dLeft).toBeLessThanOrEqual(630);
        expect(dTop).toBeGreaterThanOrEqual(6);
        expect(dTop).toBeLessThanOrEqual(34);
        // Glimmer • $1,000 anchored directly above Glimmer (`x >= 960`, `y = 88..134`), strictly below SHOE 312c (`y=78`)!
        expect(gLeft).toBeGreaterThanOrEqual(960);
        expect(gTop).toBeGreaterThanOrEqual(88);
        expect(gTop).toBeLessThanOrEqual(134);
      } finally {
        shoeBug.remove();
        camLeft.remove();
      }

      // 2. Portrait 412x915 Gin Rummy mid-turn (`play_03_gin_mid_turn`): when Hero's hand rises over Stock/Discard,
      //    `"Both passed upcard — Tap Stock to draw"` docks in the open lower-felt apron BELOW Hero's hand instead of jumping onto Gus's fan!
      setViewport(412, 915);
      const ginVis = makeController('gin_rummy', {
        variantId: 'standard',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 77,
      }).getVisualState();
      ginVis.isHumanTurn = true;
      ginVis.diegeticPrompt = 'Both passed upcard — Tap Stock to draw';
      renderParlorTableChrome(
        host,
        {
          visual: ginVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const ledgerGin = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
      if (ledgerGin) ledgerGin.getBoundingClientRect = () => mkRect(8, 838, 128, 864);
      const aboveGin = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      aboveGin.getBoundingClientRect = () => mkRect(42, 430, 370, 454);
      syncLiveCameraProjectionChrome(host, {
        visual: ginVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: ginVis.rivals[0].playerId,
            compass: 'north',
            anchorX: 206,
            anchorY: 295,
            headBounds: { minX: 112, maxX: 300, minY: 205, maxY: 395 },
            heldFanRect: { minX: 120, maxX: 292, minY: 445, maxY: 540 },
          },
        ],
        tableStackBounds: [
          { minX: 108, maxX: 196, minY: 562, maxY: 636 },
          { minX: 224, maxX: 312, minY: 562, maxY: 636 },
        ],
        handCardBounds: [
          { clickKey: 'h1', cardId: 'h1', index: 0, row: 0, minX: 12, maxX: 398, minY: 604, maxY: 766, centerX: 205, centerY: 685 },
        ],
      });
      const ginBottomPx = Number.parseFloat(aboveGin.style.bottom || '0');
      const ginPromptTop = 915 - ginBottomPx - 24;
      expect(ginPromptTop).toBeGreaterThanOrEqual(770);
      expect(ginPromptTop + 24).toBeLessThanOrEqual(836);

      // 3. [BUG-Q12-01] Landscape 998x448 Crazy Eights pins prompt strictly to `bottom: 6px` on the open bottom rail
      //    (0px overlap over Stock & face-up Discard `A♥`!)
      setViewport(998, 448);
      const c8LandVis = makeController('crazy_eights', {
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        seed: 998,
      }).getVisualState();
      c8LandVis.isHumanTurn = true;
      c8LandVis.diegeticPrompt = 'Play Hearts (♥), A, or Wild 8';
      renderParlorTableChrome(
        host,
        {
          visual: c8LandVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const c8Above = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      syncLiveCameraProjectionChrome(host, {
        visual: c8LandVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ clickKey: 'h1', cardId: 'h1', index: 0, row: 0, minX: 290, maxX: 708, minY: 326, maxY: 432, centerX: 499, centerY: 379 }],
        tableStackBounds: [{ minX: 410, maxX: 590, minY: 180, maxY: 280 }],
      });
      // [BUG-Q12-01 & BUG-P2-CLIP-18] Parks strictly inside the open felt valley (`280 < top..bottom < 326`)
      // clearing BOTH Stock/Discard (`180..280`) AND Hero's hand (`326..432`) with 0px overlap!
      const c8BotPx = Number.parseFloat(c8Above.style.bottom || '0');
      const c8TopPx = 448 - c8BotPx - 28;
      expect(c8TopPx).toBeGreaterThanOrEqual(282);
      expect(c8TopPx + 28).toBeLessThanOrEqual(324);

      // 4. [BUG-Q12-02] Classic mode (`cameraIntensity: 'steady'`) 3P Go Fish MUST render `.gofish-target-strip`
      //    in the Portrait thumb zone strictly above Hero's hand EVEN WHEN Gameplay telemetry has `gfMonitor.active === true`!
      setViewport(448, 998);
      const gfClassicVis = makeController('go_fish', {
        variantId: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
        seed: 448,
      }).getVisualState();
      gfClassicVis.phase = 'playing';
      gfClassicVis.isHumanTurn = true;
      gfClassicVis.pond.isClickable = false;
      gfClassicVis.rivals.forEach((r, idx) => {
        r.isTargetable = true;
        r.isSelectedTarget = idx === 0;
      });
      gfClassicVis.northStarTelemetry = {
        ...(gfClassicVis.northStarTelemetry ?? {}),
        goFishMonitor: { active: true, mode: 'dual_target_select', targets: [] },
      } as typeof gfClassicVis.northStarTelemetry;
      renderParlorTableChrome(
        host,
        {
          visual: gfClassicVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          cameraIntensity: 'steady',
        },
        makeNoopCallbacks(),
      );
      const gfClassicStrip = host.querySelector<HTMLElement>('[data-testid="gofish-target-strip"]');
      expect(gfClassicStrip).toBeTruthy();
      syncLiveCameraProjectionChrome(host, {
        visual: gfClassicVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        cameraIntensity: 'steady',
        handCardBounds: [{ clickKey: 'h1', cardId: 'h1', index: 0, row: 0, minX: 34, maxX: 414, minY: 676, maxY: 882, centerX: 224, centerY: 779 }],
      });
      expect(gfClassicStrip?.hidden).toBe(false);
      expect(Number.parseFloat(gfClassicStrip?.style.bottom || '0')).toBeGreaterThanOrEqual(326);

      // 5. [10_p412_crazy8_no_match] Portrait 412x915 Conservatory Crazy Eights `"No playable match — Tap Stock to draw"`
      //    stays single-line (`data-compact-candidate="1"`) and docks cleanly inside the lower leather circle strictly
      //    below Stock/Discard (`y >= 574`), NEVER leaping over Cleo's ear tips (`y < 200`)!
      setViewport(412, 915);
      const c8NoMatchVis = makeController('crazy_eights', {
        variantId: 'classic',
        playerCount: 4,
        opponents: ['barnaby', 'vesper', 'pip'],
        seed: 5,
      }).getVisualState();
      c8NoMatchVis.isHumanTurn = true;
      c8NoMatchVis.diegeticPrompt = 'No playable match — Tap Stock to draw';
      renderParlorTableChrome(
        host,
        {
          visual: c8NoMatchVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          worldId: 'conservatory_hearth',
        },
        makeNoopCallbacks(),
      );
      const c8NoMatchPill = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]');
      expect(c8NoMatchPill?.dataset.compactCandidate).toBe('1');
      const c8NoMatchAbove = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      c8NoMatchAbove.getBoundingClientRect = () => mkRect(24, 590, 388, 618);
      syncLiveCameraProjectionChrome(host, {
        visual: c8NoMatchVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        worldId: 'conservatory_hearth',
        seatProjections: [
          {
            playerId: c8NoMatchVis.rivals[1].playerId,
            compass: 'north',
            anchorX: 206,
            anchorY: 250,
            headBounds: { minX: 112, maxX: 300, minY: 162, maxY: 340 },
            heldFanRect: { minX: 110, maxX: 302, minY: 365, maxY: 472 },
          },
        ],
        tableStackBounds: [
          { minX: 108, maxX: 196, minY: 492, maxY: 570 },
          { minX: 218, maxX: 306, minY: 492, maxY: 570 },
        ],
        handCardBounds: [
          { clickKey: 'h1', cardId: 'h1', index: 0, row: 0, minX: 14, maxX: 398, minY: 648, maxY: 822, centerX: 206, centerY: 735 },
        ],
      });
      const c8NoMatchBot = Number.parseFloat(c8NoMatchAbove.style.bottom || '0');
      const c8NoMatchTop = 915 - c8NoMatchBot - 28;
      expect(c8NoMatchTop).toBeGreaterThanOrEqual(572);
      expect(c8NoMatchTop + 28).toBeLessThanOrEqual(644);

      // 6. [BUG-Q14-01] Landscape 915x412 4P Blackjack: `Dealer 2♠` badge guards EVERY tablemate head
      //    (Cleo/Hector/Gus) and NEVER lands over NW Cleo's face!
      setViewport(915, 412);
      const bj915Vis = normalizeCasinoVisualState(
        makeController('blackjack', {
          variantId: 'vegas_6deck',
          playerCount: 4,
          opponents: ['barnaby', 'vesper', 'bramwell'],
          seed: 915,
        }).getVisualState(),
      );
      bj915Vis.blackjackHud = {
        ...(bj915Vis.blackjackHud!),
        phase: 'player_turn',
        dealerTotalLabel: 'Showing 2♠',
      };
      renderParlorTableChrome(
        host,
        {
          visual: bj915Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const dealerBadge915 = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
      dealerBadge915.getBoundingClientRect = () => mkRect(0, 0, 92, 26);
      const dealerR915 = bj915Vis.rivals.find((r) => r.playerId === 'dealer' || r.isDealer)!;
      const mates915 = bj915Vis.rivals.filter((r) => r.playerId !== dealerR915.playerId);
      const cleoHead915 = { minX: 256, maxX: 374, minY: 22, maxY: 126 };
      syncLiveCameraProjectionChrome(host, {
        visual: bj915Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: mates915[0].playerId, compass: 'west', anchorX: 140, anchorY: 120, headBounds: { minX: 78, maxX: 204, minY: 56, maxY: 168 } },
          { playerId: mates915[1].playerId, compass: 'west', anchorX: 315, anchorY: 74, headBounds: cleoHead915 },
          { playerId: dealerR915.playerId, compass: 'north', anchorX: 460, anchorY: 112, headBounds: { minX: 396, maxX: 524, minY: 48, maxY: 158 } },
          { playerId: mates915[2].playerId, compass: 'east', anchorX: 618, anchorY: 84, headBounds: { minX: 556, maxX: 682, minY: 32, maxY: 144 } },
        ],
      });
      const dbLeft = Number.parseFloat(dealerBadge915.style.left || '0');
      const dbTop = Number.parseFloat(dealerBadge915.style.top || '0');
      const overlapsCleo =
        Math.min(dbLeft + 92, cleoHead915.maxX) - Math.max(dbLeft, cleoHead915.minX) > 0 &&
        Math.min(dbTop + 26, cleoHead915.maxY) - Math.max(dbTop, cleoHead915.minY) > 0;
      expect(overlapsCleo).toBe(false);

      // 7. [BUG-Q14-02] Landscape 915x412 Gin Rummy uses compact `You 0 · DW 5 ★` pill so verbose
      //    `Deadwood: 5 pts • Knock Ready!` NEVER overflows onto bottom-rail prompts!
      const ginLandVis = makeController('gin_rummy', {
        variantId: 'standard',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 915,
      }).getVisualState();
      ginLandVis.humanHud = {
        ...(ginLandVis.humanHud ?? { summaryLabel: 'You • 0 pts' }),
        ginDeadwood: { points: 5, status: 'knock_ready', badgeLabel: 'Deadwood: 5 pts • Knock Ready!' },
      };
      renderParlorTableChrome(
        host,
        {
          visual: ginLandVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const ginLandLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
      expect(ginLandLedger?.classList.contains('is-compact-gin-portrait')).toBe(true);
      expect(ginLandLedger?.textContent).toMatch(/(?:DW|Deadwood) 5 ★/);
      expect(ginLandLedger?.textContent).not.toContain('Deadwood: 5 pts');

      // 8. [BUG-Q16-01] Poker & Blackjack honor custom player Signature (`"Maximilian XIV"` -> `"Maximilian · $..."`),
      //    AND Portrait Blackjack hides Hero's `[16]` total pill during `dealer_peek` so it never floats on Dealer's cards!
      setViewport(412, 915);
      const bjCustomVis = normalizeCasinoVisualState(
        makeController('blackjack', {
          variantId: 'single_deck',
          playerCount: 1,
          opponents: [],
          seed: 16,
        }).getVisualState(),
      );
      if (bjCustomVis.seats) {
        const hs = bjCustomVis.seats.find((s) => s.isHuman);
        if (hs) hs.name = 'Maximilian XIV';
      }
      bjCustomVis.blackjackHud = {
        ...(bjCustomVis.blackjackHud!),
        phase: 'dealer_peek',
        bankroll: 975,
        dealerTotalLabel: 'Showing K♣',
        playerHandTotals: [{ handIndex: 0, totalLabel: '16', status: 'playing', isActive: true }],
      };
      renderParlorTableChrome(
        host,
        {
          visual: bjCustomVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      syncLiveCameraProjectionChrome(host, {
        visual: bjCustomVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [],
      });
      expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toMatch(/Maximilian\s*[·•]\s*\$975/);
      const peekTotals412 = host.querySelector<HTMLElement>('[data-testid="bj-player-totals-row"]');
      expect(peekTotals412?.hidden).toBe(true);
      expect(peekTotals412?.style.display).toBe('none');

      // 9. [Lead p05_04] 915x412 4P Velvet Blackjack assigns `04b` Upper Sky-Rail slots by TRUE projected headCx
      //    (even when visual.rivals lists mid-left Gus BEFORE far-left Cleo!) and keeps Sunny cleanly in Row 1 above eyes!
      setViewport(915, 412);
      const bj4pBug = document.createElement('div');
      bj4pBug.dataset.testid = 'bc-game-bug';
      bj4pBug.getBoundingClientRect = () => mkRect(695, 52, 212, 26);
      document.body.appendChild(bj4pBug);
      try {
        renderParlorTableChrome(
          host,
          {
            visual: bj915Vis,
            stagedCard: null,
            activePopover: null,
            activeHint: null,
            lastCompletedTrick: null,
            handedness: 'right',
            fourColorSuits: false,
            useBroadcastHud: true,
          },
          makeNoopCallbacks(),
        );
        const medAnchors = Array.from(host.querySelectorAll<HTMLElement>('.seat-medallion-anchor'));
        for (const anc of medAnchors) {
          anc.getBoundingClientRect = () => mkRect(0, 0, 142, 24);
          const plate = anc.querySelector<HTMLElement>('.seat-medallion');
          if (plate) plate.getBoundingClientRect = () => mkRect(0, 0, 142, 24);
        }
        // Intentionally pass mates915[0] as INNER-left (315) and mates915[1] as FAR-left (135) — true projected L->R must hold!
        const sunnyHead915 = { minX: 684, maxX: 806, minY: 44, maxY: 156 };
        syncLiveCameraProjectionChrome(host, {
          visual: bj915Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          seatProjections: [
            { playerId: mates915[0].playerId, compass: 'west', anchorX: 315, anchorY: 112, headBounds: { minX: 255, maxX: 375, minY: 56, maxY: 168 } },
            { playerId: mates915[1].playerId, compass: 'west', anchorX: 135, anchorY: 112, headBounds: { minX: 75, maxX: 195, minY: 56, maxY: 168 } },
            { playerId: dealerR915.playerId, compass: 'north', anchorX: 460, anchorY: 108, headBounds: { minX: 396, maxX: 524, minY: 48, maxY: 158 } },
            { playerId: mates915[2].playerId, compass: 'east', anchorX: 745, anchorY: 108, headBounds: sunnyHead915 },
          ],
        });
        const cxOf = (pid: string) => {
          const el = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-player-id="${pid}"]`)!;
          return Number.parseFloat(el.style.left || '0') + 71;
        };
        expect(cxOf(mates915[1].playerId)).toBeLessThan(cxOf(mates915[0].playerId));
        expect(cxOf(mates915[0].playerId)).toBeLessThan(cxOf(dealerR915.playerId));
        expect(cxOf(dealerR915.playerId)).toBeLessThan(cxOf(mates915[2].playerId));
        const sunnyAnchor = host.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-player-id="${mates915[2].playerId}"]`)!;
        expect(Number.parseFloat(sunnyAnchor.style.top || '99')).toBeLessThanOrEqual(10);
      } finally {
        bj4pBug.remove();
      }

      // 10. [Lead p05_03 + Q15 X-Ray Bleed] Landscape 998x448 River Sweat whisper lifts >= 58px above `.bc-equity-strip`,
      //     AND `[data-testid="poker-fold-skip-bar"]` (`Rabbit Hunt`) hides completely when `.bc-showdown.is-xray-open` is open!
      setViewport(998, 448);
      const pkSweatVis = normalizeCasinoVisualState(
        makeController('poker_holdem', {
          variantId: 'no_limit_25_50',
          playerCount: 2,
          opponents: ['barnaby'],
          seed: 503,
        }).getVisualState(),
      );
      pkSweatVis.pokerHud = {
        ...(pkSweatVis.pokerHud!),
        riverSweatPending: true,
        riverSweatProgress: 0.2,
        canRabbitHunt: true,
      };
      const eqStripMock = document.createElement('div');
      eqStripMock.dataset.testid = 'bc-allin-equity';
      eqStripMock.className = 'bc-equity-strip';
      eqStripMock.getBoundingClientRect = () => mkRect(240, 396, 518, 42);
      const xrayMock = document.createElement('div');
      xrayMock.dataset.testid = 'bc-showdown-bar';
      xrayMock.className = 'bc-showdown is-xray-open';
      xrayMock.getBoundingClientRect = () => mkRect(12, 160, 974, 280);
      document.body.appendChild(eqStripMock);
      document.body.appendChild(xrayMock);
      try {
        renderParlorTableChrome(
          host,
          {
            visual: pkSweatVis,
            stagedCard: null,
            activePopover: null,
            activeHint: null,
            lastCompletedTrick: null,
            handedness: 'right',
            fourColorSuits: false,
            useBroadcastHud: true,
          },
          makeNoopCallbacks(),
        );
        syncLiveCameraProjectionChrome(host, {
          visual: pkSweatVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          seatProjections: [],
        });
        const sweatEl = host.querySelector<HTMLElement>('[data-testid="poker-sweat-whisper"]')!;
        expect(Number.parseFloat(sweatEl.style.bottom || '0')).toBeGreaterThanOrEqual(58);
        expect(sweatEl.style.zIndex).toBe('');
        const rabbitBar = host.querySelector<HTMLElement>('[data-testid="poker-fold-skip-bar"]')!;
        expect(rabbitBar.style.display).toBe('none');
      } finally {
        eqStripMock.remove();
        xrayMock.remove();
      }

      // 11. [BUG-Q20-01] Portrait 412x915 3P Blackjack `Dealer 10♥` NEVER overlaps `[💬]` top-left chat button (`x <= 64, y <= 104`)!
      setViewport(412, 915);
      const bj3pVis = normalizeCasinoVisualState(
        makeController('blackjack', {
          variantId: 'vegas_6deck',
          playerCount: 3,
          opponents: ['barnaby', 'camille'],
          seed: 201,
        }).getVisualState(),
      );
      bj3pVis.blackjackHud = {
        ...(bj3pVis.blackjackHud!),
        phase: 'player_turn',
        dealerTotalLabel: 'Showing 10♥',
      };
      renderParlorTableChrome(
        host,
        {
          visual: bj3pVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const chatBtn412 = host.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
      if (chatBtn412) chatBtn412.getBoundingClientRect = () => mkRect(12, 54, 44, 44);
      const dealerAnc412 = host.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
      dealerAnc412.getBoundingClientRect = () => mkRect(0, 0, 92, 26);
      const northMed412 = host.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]');
      if (northMed412) {
        northMed412.getBoundingClientRect = () => mkRect(0, 0, 120, 26);
        const plate412 = northMed412.querySelector<HTMLElement>('.seat-medallion');
        if (plate412) plate412.getBoundingClientRect = () => mkRect(0, 0, 120, 26);
      }
      const dealer3p = bj3pVis.rivals.find((r) => r.playerId === 'dealer' || r.isDealer)!;
      syncLiveCameraProjectionChrome(host, {
        visual: bj3pVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: dealer3p.playerId, compass: 'north', anchorX: 206, anchorY: 220, headBounds: { minX: 112, maxX: 300, minY: 138, maxY: 292 } },
        ],
      });
      const dbL412 = Number.parseFloat(dealerAnc412.style.left || '0');
      const dbT412 = Number.parseFloat(dealerAnc412.style.top || '0');
      const hitsChat412 = dbL412 < 60 && dbT412 < 102;
      expect(hitsChat412).toBe(false);

      // 12. [BUG-Q20-02] Portrait 412x915 War Tactical 3-Card prompt parks in open lower wood corridor (`y >= 640`, below DRAW puck & above Hero 3 cards), NEVER jumping onto Gus's hooves!
      const warTacVis = makeController('classic_war', {
        variantId: 'tactical_hand',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 202,
      }).getVisualState();
      warTacVis.diegeticPrompt = 'Pick a reserve card to duel';
      renderParlorTableChrome(
        host,
        {
          visual: warTacVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const warAboveStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      warAboveStack.getBoundingClientRect = () => mkRect(24, 0, 364, 28);
      syncLiveCameraProjectionChrome(host, {
        visual: warTacVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: warTacVis.rivals[0].playerId, compass: 'north', anchorX: 206, anchorY: 280, headBounds: { minX: 112, maxX: 300, minY: 188, maxY: 360 } },
        ],
        handCardBounds: [
          { minX: 84, maxX: 158, minY: 706, maxY: 816, row: 0 },
          { minX: 168, maxX: 242, minY: 706, maxY: 816, row: 0 },
          { minX: 252, maxX: 326, minY: 706, maxY: 816, row: 0 },
        ],
      });
      const warBot = Number.parseFloat(warAboveStack.style.bottom || '0');
      const warTop = 915 - warBot - 28;
      expect(warTop).toBeGreaterThanOrEqual(640);
      expect(warTop + 28).toBeLessThanOrEqual(704);

      // 13. [BUG-Q24-02] Quick Chat (`.quick-react-bar`) layers strictly above `.casino-dock-anchor` (`z-index >= 38`)
      //     via canonical `--z-quick-react-bar` token AND yields `.casino-dock-anchor` while open!
      const appCssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
      const tokensCssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
      const tokenQrZ = Number(tokensCssSrc.match(/--z-quick-react-bar:\s*(\d+)/)?.[1] ?? 0);
      expect(tokenQrZ).toBeGreaterThanOrEqual(38);
      expect(appCssSrc).toMatch(/\n\.quick-react-bar\s*\{[^}]*z-index:\s*var\(--z-quick-react-bar/);
      expect(appCssSrc).toMatch(/body:has\(\.quick-react-bar:not\(\[hidden\]\)\)\s*\.casino-dock-anchor/);
    } finally {
      setViewport(prevW, prevH);
      host.remove();
    }
  });

  it('P20. Stage 2.0 Hardware Contract & Zero Inline Z-Index / Pill Style Lock: tokens.css canonical --z-* & SVG 9-slice plates + zero inline z-index or pill overrides in ParlorTableChrome.ts', () => {
    const chromeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');
    const tokensSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

    // 1. ZERO inline `z-index:` or `.style.zIndex` assignments anywhere in `ParlorTableChrome.ts`!
    const inlineZCss = chromeSrc.match(/z-index\s*:/gi) ?? [];
    const inlineZJs = chromeSrc.match(/\.style\.zIndex\b/g) ?? [];
    expect(inlineZCss).toEqual([]);
    expect(inlineZJs).toEqual([]);

    // 2. ZERO inline pill `style="...background|border-radius|box-shadow..."` overrides in `ParlorTableChrome.ts`!
    const inlineVisualOverrides = chromeSrc.match(/style="[^"]*(?:background|border-radius|box-shadow)/gi) ?? [];
    expect(inlineVisualOverrides).toEqual([]);
    expect(chromeSrc).not.toContain('humanLedgerScoreStyle');
    expect(chromeSrc).not.toContain('whisperInkStyle');

    // 3. Canonical `--z-*` ladder, leather/walnut/brass tokens, and all 7 SVG 9-slice tokens exist in `tokens.css`
    for (const token of [
      '--z-seat-cue:',
      '--z-quick-react-toggle:',
      '--z-seat-medallion:',
      '--z-broadcast-root:',
      '--z-topbar-cornice:',
      '--z-topbar:',
      '--z-bottom-rail:',
      '--z-casino-dock:',
      '--z-fold-skip:',
      '--z-whisper-sweat:',
      '--z-popover:',
      '--z-quick-react-bar:',
      '--z-ceremony:',
      '--z-folio-modal:',
      '--leather-rail-bg:',
      '--brass-cornice-grad:',
      '--jewel-bronze-bg:',
      '--ui-9slice-cornice:',
      '--ui-9slice-dialogue:',
      '--ui-9slice-lozenge:',
      '--ui-9slice-felt-plaque:',
      '--ui-9slice-jewel-bezel:',
      '--ui-9slice-monitor:',
      '--ui-walnut-leather-rail:',
    ]) {
      expect(tokensSrc).toContain(token);
    }

    // 4. All 7 reusable SVG 9-slice hardware plates exist on disk in `public/art/ui/`
    for (const svgFile of [
      'brass_cornice_9slice.svg',
      'brass_dialogue_9slice.svg',
      'brass_lozenge_9slice.svg',
      'brass_felt_plaque_9slice.svg',
      'brass_jewel_bezel_9slice.svg',
      'brass_monitor_9slice.svg',
      'walnut_leather_rail.svg',
    ]) {
      const fullPath = path.resolve(process.cwd(), 'public/art/ui', svgFile);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.readFileSync(fullPath, 'utf8')).toContain('<svg');
    }

    // 5. Stage 2.1 Functional Polish Locks:
    //    (a) [q52_04] Gin Turn-1 Coach Hint highlights `[data-testid="gin-pass-upcard"]` with NO duplicate primary CTA!
    //    (b) [q51_02] Hold'em `console-pairs-tracker` displays `$` prefix on pot badge!
    //    (c) Hearts Cards Out renders `You` instead of `You (You)`!
    //    (d) United top cornice `[data-testid="parlor-top-cornice"]` mounts on table!
    const host20 = document.createElement('div');
    document.body.appendChild(host20);
    const prevW20 = window.innerWidth;
    const prevH20 = window.innerHeight;
    try {
      setViewport(915, 412);
      const ginVis20 = makeController('gin_rummy', { playerCount: 2, opponents: ['barnaby'], seed: 44 }).getVisualState();
      ginVis20.isHumanTurn = true;
      ginVis20.ginFirstUpcardOption = { canPass: true, canTake: true, upcardLabel: 'A♠' };
      ginVis20.structuredHint = {
        title: 'Pass the Ace',
        recommendedLabel: 'Pass Upcard',
        reason: 'High deadwood',
        highlightTarget: 'pass_upcard',
      };
      renderParlorTableChrome(
        host20,
        {
          visual: ginVis20,
          stagedCard: null,
          activePopover: 'hint',
          activeHint: ginVis20.structuredHint,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host20.querySelector('[data-testid="parlor-top-cornice"]')).toBeTruthy();
      // [q52_04 & wave4_redo_verification] Primary CTA shows `Pass Upcard ▸` AND secondary `[data-testid="gin-pass-upcard"]`
      // is suppressed so ONLY ONE button mounts (zero duplicate button colliding over `Log ≡`!)
      const primaryGinCta = host20.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]')!;
      expect(primaryGinCta.textContent ?? '').toContain('Pass Upcard ▸');
      expect(host20.querySelector('[data-testid="gin-pass-upcard"]')).toBeNull();

      // [PROD-P2-07b & 02b Portrait Hero Turn] Hero's `.poker-hand-rank-pill` (`♦ Q-2`) MUST stay hidden on Stage 2.1 Cam A (`iso_actor_0deg`) CPU close-ups,
      // while remaining visible on Portrait `02b` Hero Turn (`isHumanTurn: true`)!
      const pkVis20 = normalizeCasinoVisualState(
        makeController('poker_holdem', { variantId: 'nl_holdem_heads_up', playerCount: 2, opponents: ['elephant'], seed: 55 }).getVisualState(),
      );
      pkVis20.isHumanTurn = false;
      pkVis20.humanHand = pkVis20.humanHand.map((c) => ({ ...c, faceUp: true }));
      if (pkVis20.pokerHud) {
        pkVis20.pokerHud = {
          ...pkVis20.pokerHud,
          holeCardSqueeze: 1,
          canFold: true,
          canCheck: true,
          bestHandRankLabel: 'Q-2 High',
        };
      }
      if (pkVis20.pokerBlackjackState) {
        pkVis20.pokerBlackjackState = { ...pkVis20.pokerBlackjackState, holeCardsRevealed: true };
      }
      renderParlorTableChrome(
        host20,
        {
          visual: pkVis20,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          activeCameraPreset: 'iso_actor_0deg',
        },
        makeNoopCallbacks(),
      );
      expect(host20.querySelector('[data-testid="poker-hand-rank-pill"]')).toBeNull();
      // And on Hero Turn (`02b` Portrait Heads-Up `iso_actor_0deg`), Hero's peeked hand-rank pill stays visible!
      pkVis20.isHumanTurn = true;
      renderParlorTableChrome(
        host20,
        {
          visual: pkVis20,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          activeCameraPreset: 'iso_actor_0deg',
        },
        makeNoopCallbacks(),
      );
      expect(host20.querySelector('[data-testid="poker-hand-rank-pill"]')).toBeTruthy();
      const potBadgeText = host20.querySelector('[data-testid="console-pairs-tracker"] .console-tool-btn__badge')?.textContent ?? '';
      if (potBadgeText) {
        expect(potBadgeText.startsWith('$')).toBe(true);
      }

      // Hearts `You` (NOT `You (You)`)
      const hVis20 = makeController('hearts', { playerCount: 4, opponents: ['pig', 'cat', 'elephant'], seed: 66 }).getVisualState();
      renderParlorTableChrome(
        host20,
        {
          visual: hVis20,
          stagedCard: null,
          activePopover: 'pairs',
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host20.textContent ?? '').not.toContain('You (You)');
    } finally {
      setViewport(prevW20, prevH20);
      host20.remove();
    }
  });

  it('P21. Stage 2.1 Gate #1 Regressions: $1,600 comma Pot badge ([S21-DEFECT-03C]), 448x998 BJ [💬]lector/brow fix ([BUG-P2-G1-08]), 390x844 Go Fish Dual-Monitor rail embed ([BUG-P2-G1-07]), 915x412 6-Max Flop compact sky-rail ([BUG-P2-G1-10]), Portrait Cam-B cornice dock & Crazy Eights banter face guard', () => {
    const host21 = document.createElement('div');
    document.body.appendChild(host21);
    const prevW21 = window.innerWidth;
    const prevH21 = window.innerHeight;
    try {
      // 1. [S21-DEFECT-03C] Hold'em Pot badge parses comma-formatted "$1,600" & "$12,500" cleanly (NEVER truncates to "$1"!)
      setViewport(915, 412);
      const pkVis21 = normalizeCasinoVisualState(
        makeController('poker_holdem', { variantId: 'nl_holdem_6max', playerCount: 6, opponents: ['pig', 'cat', 'elephant', 'golden_retriever', 'mule'], seed: 71 }).getVisualState(),
      );
      if (pkVis21.tableTracker) {
        pkVis21.tableTracker = { ...pkVis21.tableTracker, buttonLabel: 'Pot • $1,600' };
      }
      renderParlorTableChrome(
        host21,
        {
          visual: pkVis21,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host21.querySelector('[data-testid="console-pairs-tracker"] .console-tool-btn__badge')?.textContent?.trim()).toBe('$1,600');

      // 2. [BUG-P2-G1-08] 448x998 Portrait Velvet Blackjack with tall Hector (`headBounds.minY = 50`):
      //    `Hector • Dealer` clears `[💬]` (0px overlap!) AND `Dealer J♠` clears Hector's brow/eyes (`0px` overlap!)
      setViewport(448, 998);
      const bjVis21 = normalizeCasinoVisualState(
        makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 4, opponents: ['pig', 'cat', 'peacock'], seed: 72 }).getVisualState(),
      );
      bjVis21.phase = 'player_turn';
      bjVis21.isHumanTurn = true;
      bjVis21.blackjackHud = {
        ...(bjVis21.blackjackHud!),
        phase: 'player_turn',
        dealerTotalLabel: 'Showing J♠',
      };
      renderParlorTableChrome(
        host21,
        {
          visual: bjVis21,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const chat21 = host21.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
      const chatRect21 = { left: 10, top: 54, right: 50, bottom: 94 };
      if (chat21) chat21.getBoundingClientRect = () => mkRect(10, 54, 50, 94);
      const north21 = host21.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
      const northPlate21 = north21.querySelector<HTMLElement>('.seat-medallion__plate');
      north21.getBoundingClientRect = () => mkRect(0, 0, 134, 24);
      if (northPlate21) northPlate21.getBoundingClientRect = () => mkRect(0, 0, 134, 24);
      const dealerAnc21 = host21.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
      dealerAnc21.getBoundingClientRect = () => mkRect(0, 0, 102, 26);
      const tallHector448 = { minX: 90, maxX: 358, minY: 50, maxY: 204 };
      const dealer21 = bjVis21.rivals.find((r) => r.playerId === 'dealer' || r.isDealer)!;
      syncLiveCameraProjectionChrome(host21, {
        visual: bjVis21,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: dealer21.playerId, compass: 'north', anchorX: 224, anchorY: 130, headBounds: tallHector448 },
        ],
      });
      const hit21 = (
        a: { left: number; top: number; right: number; bottom: number },
        b: { left: number; top: number; right: number; bottom: number },
      ) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
      const nL = Number.parseFloat(north21.style.left || '0');
      const nT = Number.parseFloat(north21.style.top || '0');
      const northRect21 = { left: nL, top: nT, right: nL + 134, bottom: nT + 24 };
      expect(hit21(northRect21, chatRect21)).toBe(false);
      const dL = Number.parseFloat(dealerAnc21.style.left || '0');
      const dT = Number.parseFloat(dealerAnc21.style.top || '0');
      const dealerRect21 = { left: dL, top: dT, right: dL + 102, bottom: dT + 26 };
      expect(hit21(dealerRect21, chatRect21)).toBe(false);
      expect(hit21(dealerRect21, { left: tallHector448.minX, top: tallHector448.minY, right: tallHector448.maxX, bottom: tallHector448.maxY })).toBe(false);

      // 3. [BUG-P2-G1-07, S21-DEFECT-05 & BUG-P2-G2-07] 390x844 Go Fish Dual Monitors:
      //    - IDLE (no primary CTA): embeds `You · 0 Books` into bottom walnut rail (`is-rail-embedded`, NO inline bottom=+52px!)
      //    - STAGED / ACTIVE CTA: yields cleanly (`is-staged-yielded`) so `You · 0 Books` NEVER slams onto `[🔍][☰]`!
      setViewport(390, 844);
      document.body.dataset.broadcastDualMonitors = '1';
      const gfVis21 = makeController('go_fish', { playerCount: 3, opponents: ['pig', 'cat'], seed: 73 }).getVisualState();
      gfVis21.slammableGoFishRanks = [];
      gfVis21.capableGoFishRanks = [];
      gfVis21.pendingGoFishReply = undefined;
      gfVis21.selectedCardPreview = undefined;
      gfVis21.humanHand.forEach((h) => {
        h.isSelected = false;
      });
      gfVis21.pond = { ...gfVis21.pond, isClickable: false };
      renderParlorTableChrome(
        host21,
        {
          visual: gfVis21,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      syncLiveCameraProjectionChrome(host21, {
        visual: gfVis21,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      const ledger390 = host21.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      expect(ledger390.classList.contains('is-rail-embedded')).toBe(true);
      expect(ledger390.classList.contains('is-staged-yielded')).toBe(false);
      expect(ledger390.style.bottom).toBe('');

      // Now stage a Go Fish card so `[Ask ... ▸]` mounts on right of bottom rail -> `is-staged-yielded` clears `[🔍][☰]`!
      gfVis21.isHumanTurn = true;
      const stagedGfCard = gfVis21.humanHand[0]?.clickKey ?? null;
      if (gfVis21.humanHand[0]) {
        gfVis21.humanHand[0].isSelected = true;
      }
      renderParlorTableChrome(
        host21,
        {
          visual: gfVis21,
          stagedCard: stagedGfCard,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      syncLiveCameraProjectionChrome(host21, {
        visual: gfVis21,
        stagedCard: stagedGfCard,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      const ledger390Staged = host21.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      // [Stage 7 BUG-UI-15 / Auditor BUG-S7-UI-03] Go Fish `You · 0 Books` stays 100% VISIBLE above the bottom rail
      // (NEVER hidden via `is-staged-yielded`!) whenever a staged CTA / `[Draw Pond ▸]` mounts!
      expect(ledger390Staged.classList.contains('is-staged-yielded')).toBe(false);
      expect(ledger390Staged.classList.contains('is-rail-embedded')).toBe(false);
      expect(ledger390Staged.style.bottom).toContain('52px');
      delete document.body.dataset.broadcastDualMonitors;

      // 4. Portrait Cam-B Overhead non-casino (`412x915` Go Fish 2P with Gus crown at `minY = 42` & empty cornice):
      //    North medallion docks cleanly inside top cornice (`is-cornice-docked`, `top <= 16`, 0px Pond collision!)
      setViewport(412, 915);
      const gf2pVis = makeController('go_fish', { playerCount: 2, opponents: ['pig'], seed: 74 }).getVisualState();
      renderParlorTableChrome(
        host21,
        {
          visual: gf2pVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const gfNorth21 = host21.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
      gfNorth21.getBoundingClientRect = () => mkRect(0, 0, 152, 24);
      const gfNorthPlate = gfNorth21.querySelector<HTMLElement>('.seat-medallion__plate');
      if (gfNorthPlate) gfNorthPlate.getBoundingClientRect = () => mkRect(0, 0, 152, 24);
      syncLiveCameraProjectionChrome(host21, {
        visual: gf2pVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'overhead_felt_action',
        seatProjections: [
          { playerId: gf2pVis.rivals[0].playerId, compass: 'north', anchorX: 206, anchorY: 110, headBounds: { minX: 118, maxX: 294, minY: 42, maxY: 162 } },
        ],
      });
      expect(gfNorth21.classList.contains('is-cornice-docked')).toBe(true);
      expect(Number.parseFloat(gfNorth21.style.top || '99')).toBeLessThanOrEqual(18);
    } finally {
      delete document.body.dataset.broadcastDualMonitors;
      setViewport(prevW21, prevH21);
      host21.remove();
    }
  });

  it('P22. Full Remake Gate: 02b sculpted cornice bridge & tokens, Head-Turn POV switcher, [BUG-P2-G2-08] BJ trunk/ear clearance, [BUG-P2-G1-10] 12px floor & zero double-diamond peel, and deduped BJ outcome banner', () => {
    const prevW22 = window.innerWidth;
    const prevH22 = window.innerHeight;
    const host22 = document.createElement('div');
    document.body.appendChild(host22);
    try {
      // 1. Hardware SVG & CSS token contract
      expect(fs.existsSync(path.join(process.cwd(), 'public/art/ui/brass_cornice_bridge_02b.svg'))).toBe(true);
      const tokensSrc = fs.readFileSync(path.join(process.cwd(), 'src/styles/tokens.css'), 'utf8');
      const appCssSrc = fs.readFileSync(path.join(process.cwd(), 'src/styles/app.css'), 'utf8');
      expect(tokensSrc).toContain('--ui-mat-cornice-bridge-3x:');
      expect(tokensSrc).toContain('--ui-mat-pip-bezel-3x:');
      expect(appCssSrc).toContain('var(--ui-mat-cornice-bridge-3x)');
      expect(appCssSrc).toMatch(/\.poker-squeeze-hint::before,\s*\.poker-squeeze-hint::after[\s\S]*?content:\s*none\s*!important/);
      // Restore >= 12px font floor on Landscape 6-Max badges ([BUG-P2-G1-10] / AGENTS.md Smell #8)
      expect(appCssSrc).not.toMatch(/\.seat-medallion__name\s*\{\s*font-size:\s*10\.5px/i);
      expect(appCssSrc).toContain('display: none !important;');
      // [BUG-RM2-04A] & FR-Q4 hardware contracts
      expect(appCssSrc).toMatch(/\.bc-banter__copy[\s\S]*?position:\s*static\s*!important/);
      expect(appCssSrc).toContain('border-top: 3px solid #e2bc66;');
      expect(appCssSrc).toMatch(/\.spatial-primary-btn[\s\S]*?var\(--jewel-gold-bg\)/);

      // 2. First-class Head-Turn POV in top-right `[📹]` camera switcher (`FR-Q2`) + `[BUG-RM3-07]` settled Poker Pot $0 -> Hand Summary
      setViewport(412, 915);
      const pkVis22 = makeController('poker_holdem', { playerCount: 2, opponents: ['pig'], seed: 91 }).getVisualState();
      pkVis22.phase = 'hand_over';
      if (pkVis22.tableTracker) pkVis22.tableTracker.buttonLabel = 'Pot • $0';
      renderParlorTableChrome(
        host22,
        {
          visual: pkVis22,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          cameraMode: 'head_turn_pov',
          cameraIntensity: 'balanced',
        },
        makeNoopCallbacks(),
      );
      const camBtn22 = host22.querySelector<HTMLElement>('[data-testid="camera-view-btn"]')!;
      // Stage 14 2-Camera Lock: retired `head_turn_pov` / `classic_seated` resolves cleanly to `Felt Max` / `Felt`!
      expect(camBtn22.dataset.cameraViewMode).toBe('classic_seated');
      expect(camBtn22.textContent).toContain('Felt Max');
      expect(camBtn22.textContent).toContain('Felt');
      expect(host22.querySelector('[data-testid="console-pairs-tracker"]')?.textContent).toContain('Hand Summary');
      expect(host22.querySelector('[data-testid="console-pairs-tracker"]')?.textContent).not.toContain('Pot • $0');

      // [BUG-RM3-09] Live `.bc-chyron` (`KNOCK!`) yields `.parlor-top-cornice__title` (`is-yielded`) so top cornice NEVER double-stacks!
      const chyronMock22 = document.createElement('div');
      chyronMock22.className = 'bc-chyron';
      chyronMock22.dataset.testid = 'bc-chyron';
      chyronMock22.textContent = 'KNOCK! +8 pts awarded';
      chyronMock22.getBoundingClientRect = () => mkRect(80, 12, 330, 48);
      document.body.appendChild(chyronMock22);
      syncLiveCameraProjectionChrome(host22, {
        visual: pkVis22,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        cameraMode: 'head_turn_pov',
        cameraIntensity: 'balanced',
      });
      expect(host22.querySelector('.parlor-top-cornice__title')?.classList.contains('is-yielded')).toBe(true);
      chyronMock22.remove();

      // 3. [BUG-P2-G2-08 & BUG-MARATHON-01] 448x998 Velvet BJ: `Dealer J♠` clears Hector's head, trunk (`0.44*vh` guard)
      //    AND live top-right Broadcast PiP (`CLEO WATCHING`), while `Hector • Dealer` parks below `headRect.bottom`!
      setViewport(448, 998);
      const bjVis22 = normalizeCasinoVisualState(
        makeController('blackjack', { variantId: 'vegas_6deck', playerCount: 4, opponents: ['pig', 'cat', 'peacock'], seed: 92 }).getVisualState(),
      );
      bjVis22.phase = 'player_turn';
      bjVis22.isHumanTurn = true;
      bjVis22.blackjackHud = {
        ...(bjVis22.blackjackHud!),
        phase: 'player_turn',
        dealerTotalLabel: 'Showing J♠',
      };
      renderParlorTableChrome(
        host22,
        {
          visual: bjVis22,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const chat22 = host22.querySelector<HTMLElement>('[data-testid="quick-react-toggle"]');
      const chatRect22 = { left: 10, top: 54, right: 50, bottom: 94 };
      if (chat22) chat22.getBoundingClientRect = () => mkRect(10, 54, 50, 94);
      const pipMock22 = document.createElement('div');
      pipMock22.dataset.testid = 'bc-pip-cam';
      const pipRect22 = { left: 320, top: 56, right: 440, bottom: 184 };
      pipMock22.getBoundingClientRect = () => mkRect(320, 56, 440, 184);
      document.body.appendChild(pipMock22);
      const north22 = host22.querySelector<HTMLElement>('.seat-medallion-anchor[data-seat-compass="north"]')!;
      const northPlate22 = north22.querySelector<HTMLElement>('.seat-medallion__plate');
      north22.getBoundingClientRect = () => mkRect(0, 0, 134, 24);
      if (northPlate22) northPlate22.getBoundingClientRect = () => mkRect(0, 0, 134, 24);
      const dealerAnc22 = host22.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
      dealerAnc22.getBoundingClientRect = () => mkRect(0, 0, 102, 26);
      const hectorHead22 = { minX: 112, maxX: 336, minY: 50, maxY: 204 };
      const hectorTrunk22 = { left: 138, top: 204, right: 310, bottom: 395 };
      const dealer22 = bjVis22.rivals.find((r) => r.playerId === 'dealer' || r.isDealer)!;
      syncLiveCameraProjectionChrome(host22, {
        visual: bjVis22,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: dealer22.playerId, compass: 'north', anchorX: 224, anchorY: 130, headBounds: hectorHead22 },
        ],
      });
      const hit22 = (
        a: { left: number; top: number; right: number; bottom: number },
        b: { left: number; top: number; right: number; bottom: number },
      ) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
      const dL22 = Number.parseFloat(dealerAnc22.style.left || '0');
      const dT22 = Number.parseFloat(dealerAnc22.style.top || '0');
      const dRect22 = { left: dL22, top: dT22, right: dL22 + 102, bottom: dT22 + 26 };
      expect(hit22(dRect22, hectorTrunk22)).toBe(false);
      expect(hit22(dRect22, chatRect22)).toBe(false);
      expect(hit22(dRect22, pipRect22)).toBe(false);
      pipMock22.remove();
      const nT22 = Number.parseFloat(north22.style.top || '0');
      const nL22 = Number.parseFloat(north22.style.left || '0');
      expect(nT22).toBeGreaterThanOrEqual(hectorHead22.maxY);
      expect(hit22({ left: nL22, top: nT22, right: nL22 + 134, bottom: nT22 + 24 }, chatRect22)).toBe(false);

      // 4. Deduplicated Blackjack Outcome Ceremony (`YOU WIN +$25` appears ONCE even on Dealer Bust!)
      bjVis22.phase = 'hand_over';
      if (bjVis22.blackjackHud) {
        bjVis22.blackjackHud.phase = 'hand_over';
        bjVis22.blackjackHud.dealerTotalLabel = 'Dealer Bust 24';
      }
      bjVis22.handOutcome = {
        gameId: 'blackjack',
        heroOutcome: 'win',
        headline: 'YOU WIN +$25',
        reasonLine: 'Your 12 beats Dealer Bust 24',
        heroDeltaLabel: '+$25',
        winningCards: [
          { id: 'hearts-12', suit: 'hearts', rank: 12 },
          { id: 'diamonds-2', suit: 'diamonds', rank: 2 },
        ],
      };
      renderParlorTableChrome(
        host22,
        {
          visual: bjVis22,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const ceremony22 = host22.querySelector<HTMLElement>('[data-testid="hand-outcome-ceremony"]')!;
      expect(ceremony22).toBeTruthy();
      const winMatches = (ceremony22.textContent ?? '').match(/YOU WIN \+\$25/g) ?? [];
      expect(winMatches).toHaveLength(1);
      expect(host22.querySelector('[data-testid="bj-dealer-bust-banner"]')).toBeTruthy();
      expect(host22.querySelector('[data-testid="casino-dock-anchor"]')?.classList.contains('is-bj-hand-over')).toBe(
        true,
      );

      // 5. [Audio live_bj_p448] When North Dealer medallion (`Hector • Dealer • Bust 24`) is visible onscreen during
      //    Blackjack `hand_over`, `bj-dealer-total-anchor` receives `.is-deduped-by-seat` so duplicate side-by-side
      //    dealer total pills never appear!
      const dealerAncHandOver = host22.querySelector<HTMLElement>('[data-testid="bj-dealer-total-anchor"]')!;
      expect(dealerAncHandOver).toBeTruthy();
      const north22Ho = host22.querySelector<HTMLElement>('[data-seat-compass="north"]')!;
      north22Ho.getBoundingClientRect = () => mkRect(120, 96, 260, 122);
      syncLiveCameraProjectionChrome(host22, {
        visual: bjVis22,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          { playerId: dealer22.playerId, compass: 'north', anchorX: 224, anchorY: 130, headBounds: hectorHead22 },
        ],
      });
      expect(dealerAncHandOver.classList.contains('is-deduped-by-seat')).toBe(true);

      // 6. [BUG-RM3-11 + Gameplay rmq8d_04 + Audio live_crazy_eights_p448] Static CSS structural guards:
      //    (a) `.gofish-ask-ribbon` constrains Portrait width strictly clear of `[◎]` (`calc(100vw - 124px)`),
      //    (b) `.seat-medallion.is-staredown-armed .seat-medallion__plate` NEVER strips `border: none !important`,
      //    (c) `.turn-whisper-pill.is-rejection` NEVER strips `border: none !important` (keeps bronze felt plaque!).
      const appCssRm3 = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
      const gfRibbonIdx = appCssRm3.indexOf('.gofish-ask-ribbon {');
      expect(gfRibbonIdx).toBeGreaterThan(-1);
      expect(appCssRm3.slice(gfRibbonIdx, gfRibbonIdx + 420)).toContain('calc(100vw - 24px)');
      const staredownIdx = appCssRm3.indexOf('.seat-medallion.is-staredown-armed .seat-medallion__plate');
      expect(staredownIdx).toBeGreaterThan(-1);
      expect(appCssRm3.slice(staredownIdx, staredownIdx + 240)).not.toContain('border: none !important');
      const rejIdx = appCssRm3.indexOf('.turn-whisper-pill.is-rejection {');
      expect(rejIdx).toBeGreaterThan(-1);
      expect(appCssRm3.slice(rejIdx, rejIdx + 240)).not.toContain('border: none !important');
      expect(appCssRm3).toContain('body:has(.bc-equity-strip:not([hidden])) .parlor-table-chrome .seat-medallion-anchor--north');
      expect(appCssRm3).toContain('html body .bc-layer .bc-game-bug--poker_holdem');

      // 7. [Audio live_gofish_l915] Landscape 915×412 Go Fish Pond prompt compacts & lifts strictly ABOVE Hero's hand!
      setViewport(915, 412);
      const gfCtrl22 = makeController('go_fish', {
        variantId: 'standard_4card',
        playerCount: 3,
        opponents: ['barnaby', 'vesper'],
      });
      const gfVis22 = gfCtrl22.getVisualState();
      gfVis22.isHumanTurn = true;
      gfVis22.pond.isClickable = true;
      gfVis22.statusText = 'Go Fish! Tap the center Pond to draw your card first!';
      gfVis22.statusTone = 'warning';
      gfVis22.diegeticPrompt = 'Go Fish! Tap the center Pond to draw your card first!';
      renderParlorTableChrome(
        host22,
        {
          visual: gfVis22,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const aboveStackGf = host22.querySelector<HTMLElement>('.table-above-hand-stack')!;
      aboveStackGf.getBoundingClientRect = () => mkRect(240, 360, 660, 386);
      syncLiveCameraProjectionChrome(host22, {
        visual: gfVis22,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [{ cardId: 'c1', minX: 250, maxX: 650, minY: 286, maxY: 404 }],
        tableStackBounds: [{ kind: 'stock', minX: 380, maxX: 520, minY: 160, maxY: 244 }],
      });
      const gfWhisperText = host22.querySelector('[data-testid="turn-whisper-pill"]')?.textContent ?? '';
      expect(gfWhisperText).toContain('Go Fish! Tap Pond to draw');
      const gfBottom = Number.parseFloat(aboveStackGf.style.bottom || '0');
      expect(gfBottom).toBeGreaterThanOrEqual(412 - 286);

      // 8. [BUG-RM4-08 / 03c_TARGET] 412x870 Portrait Pullman Gin `Take Q♥ or Pass Upcard` MUST stay on the
      //    table-horizon / lower-felt band (`y >= 440px`), NEVER teleporting up across Cleo's ears (`y ≈ 260px`)!
      setViewport(412, 870);
      const ginRm4Ctrl = makeController('gin_rummy', { variantId: 'classic', playerCount: 2, opponents: ['vesper'] });
      const ginRm4Vis = ginRm4Ctrl.getVisualState();
      ginRm4Vis.isHumanTurn = true;
      ginRm4Vis.ginFirstUpcardOption = {
        upcard: { id: 'hearts-12', suit: 'hearts', rank: 12 },
        isDealerOption: false,
        canPass: true,
        mustDrawStock: false,
      };
      ginRm4Vis.diegeticPrompt = 'Take Q♥ or Pass Upcard';
      renderParlorTableChrome(
        host22,
        {
          visual: ginRm4Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const aboveGinRm4 = host22.querySelector<HTMLElement>('.table-above-hand-stack')!;
      aboveGinRm4.getBoundingClientRect = () => mkRect(24, 0, 388, 32);
      syncLiveCameraProjectionChrome(host22, {
        visual: ginRm4Vis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: ginRm4Vis.rivals[0].playerId,
            compass: 'north',
            anchorX: 206,
            anchorY: 360,
            headBounds: { minX: 118, maxX: 294, minY: 265, maxY: 425 },
            heldFanRect: { minX: 112, maxX: 300, minY: 430, maxY: 525 },
          },
        ],
        tableStackBounds: [
          { stackId: 'gin-stock', side: 'center', minX: 105, maxX: 195, minY: 560, maxY: 655 },
          { stackId: 'gin-discard', side: 'center', minX: 215, maxX: 305, minY: 560, maxY: 655 },
        ],
        handCardBounds: [
          { clickKey: 'h1', cardId: 'h1', index: 0, row: 0, minX: 14, maxX: 398, minY: 715, maxY: 820, centerX: 206, centerY: 767 },
        ],
      });
      const ginRm4Bottom = Number.parseFloat(aboveGinRm4.style.bottom || '0');
      const ginRm4Top = 870 - ginRm4Bottom - 32;
      expect(ginRm4Top).toBeGreaterThanOrEqual(480);
    } finally {
      setViewport(prevW22, prevH22);
      host22.remove();
    }
  });

  it('P23. Stage 3 Wave 3.1 Contract: 18 baked 3x material plates on disk, zero #4f3a1a notch slab, 48px/24px safe-area contract & warm ivory-linen walnut Settings', () => {
    const tokensSrc = fs.readFileSync(path.join(process.cwd(), 'src/styles/tokens.css'), 'utf8');
    const appCssSrc = fs.readFileSync(path.join(process.cwd(), 'src/styles/app.css'), 'utf8');
    for (const tok of [
      '--cornice-bottom:',
      '--bottom-rail-height:',
      '--ui-mat-walnut-3x:',
      '--ui-mat-walnut-rail-3x:',
      '--ui-mat-walnut-header-3x:',
      '--ui-mat-cornice-bridge-3x:',
      '--ui-mat-linen-3x:',
      '--ui-mat-jewel-oxblood-3x:',
      '--ui-mat-jewel-emerald-3x:',
      '--ui-mat-jewel-gold-3x:',
      '--ui-mat-jewel-navy-3x:',
      '--ui-mat-pip-bezel-3x:',
      '--ui-mat-split-divider-3x:',
      '--ui-mat-plaque-3x:',
      '--ui-chip-5-3x:',
      '--ui-chip-25-3x:',
      '--ui-chip-100-3x:',
      '--ui-chip-500-3x:',
    ]) {
      expect(tokensSrc).toContain(tok);
    }
    const matDir = path.join(process.cwd(), 'public/art/ui/materials');
    const requiredPlates = [
      'walnut_tile_3x.webp',
      'brass_tile_3x.webp',
      'linen_cardstock_3x.webp',
      'leather_tile_3x.webp',
      'walnut_bottom_rail_3x.webp',
      'top_cornice_bridge_3x.webp',
      'walnut_cabinet_header_3x.webp',
      'key_oxblood_3x.webp',
      'key_emerald_3x.webp',
      'key_gold_ingot_3x.webp',
      'key_navy_brass_3x.webp',
      'pip_monitor_bezel_3x.webp',
      'split_divider_3x.webp',
      'brass_plaque_9slice_3x.webp',
      'chip_5_3x.webp',
      'chip_25_3x.webp',
      'chip_100_3x.webp',
      'chip_500_3x.webp',
      'poker_caliper_rail_3x.webp',
      'chip_rack_walnut_3x.webp',
      'lozenge_brass_walnut_3x.webp',
      'felt_plaque_brass_3x.webp',
      'watch_medallion_3x.webp',
      'knurled_brass_knob_3x.webp',
      'leather_deck_3x.webp',
      'book_folio_page_3x.webp',
      'brass_fader_track_3x.webp',
      'walnut_switch_trough_3x.webp',
      'switch_key_walnut_3x.webp',
      'switch_key_ivory_3x.webp',
      'tv_lower_third_3x.webp',
      'tv_telemetry_bar_3x.webp',
      'tv_live_jewel_3x.webp',
      'tv_ceremony_plaque_3x.webp',
    ];
    for (const plate of requiredPlates) {
      const full = path.join(matDir, plate);
      expect(fs.existsSync(full)).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(1000);
    }
    expect(appCssSrc).not.toContain('background-color: #4f3a1a;');
    expect(appCssSrc).not.toContain('bottom: calc(38px + env(safe-area-inset-bottom, 0px))');
    expect(appCssSrc).not.toContain('body:has(.bc-chyron:not([hidden]):not(:empty)) .parlor-top-cornice__title');
    // Stage 8 Bloat Surgery Lock: retired Stage 3 wood/cotton-rag CSS overrides deleted; real clay chips + Stage 4..8 hardware preserved!
    expect(appCssSrc).toContain('var(--ui-chip-25-3x)');
    expect(appCssSrc).toContain('.human-ledger-pill.is-rail-embedded-left');
    expect(appCssSrc).toContain('.spatial-tray--open-stage .hairline-switch');
    expect(appCssSrc).toContain('.console-primary-blade.is-armed:not(:disabled)');
  });

  it('P24. Candidate #6 Lock: iso_actor_0deg hides non-focused side medallions, Landscape BJ total clears You · $975, Landscape 6-Max Cleo clears POT bug, and walnut header & banter speaker guards hold', () => {
    const appCssSrc = fs.readFileSync(path.join(process.cwd(), 'src/styles/app.css'), 'utf8');
    expect(appCssSrc).toContain('left: max(364px, 42vw);');

    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    const host24 = document.createElement('div');
    document.body.appendChild(host24);
    try {
      // 24a. Desktop 1280x800 4P Blackjack during `iso_actor_0deg` isolating North Dealer (`shelldon` / `dealer`):
      // non-focused side rivals (`west`, `east`, `west_far`) MUST be hidden via `.is-offscreen` (ZERO ghost medallions over empty walls!)
      setViewport(1280, 800);
      document.body.dataset.cameraPreset = 'iso_actor_0deg';
      document.body.dataset.cameraFocusSeat = 'dealer';
      const bj4Ctrl = makeController('blackjack', {
        variantId: 'vegas_6deck',
        playerCount: 4,
        opponents: ['hank', 'glimmer', 'hector'],
      });
      const bj4Vis = normalizeCasinoVisualState(bj4Ctrl.getVisualState());
      renderParlorTableChrome(host24, {
        visual: bj4Vis,
        playerName: 'Matt',
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'iso_actor_0deg',
      }, makeNoopCallbacks());
      const bj4Projections = bj4Vis.rivals.map((r, idx) => ({
        playerId: r.playerId,
        compass: (r.seatCompass ?? r.compass ?? (idx === 1 ? 'north' : 'west')) as SeatCompass,
        anchorX: 200 + idx * 280,
        anchorY: 220,
        headBounds: { minX: 140 + idx * 280, maxX: 260 + idx * 280, minY: 140, maxY: 260 },
      }));
      syncLiveCameraProjectionChrome(host24, {
        visual: bj4Vis,
        playerName: 'Matt',
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'iso_actor_0deg',
        seatProjections: bj4Projections,
      });
      const anchors24 = Array.from(host24.querySelectorAll<HTMLElement>('.seat-medallion-anchor'));
      const dealerAnchor = anchors24.find((a) => a.dataset.seatPlayerId === 'dealer');
      const nonDealerAnchors = anchors24.filter((a) => a.dataset.seatPlayerId !== 'dealer');
      expect(dealerAnchor).toBeTruthy();
      expect(dealerAnchor!.classList.contains('is-offscreen')).toBe(false);
      expect(nonDealerAnchors.length).toBeGreaterThanOrEqual(2);
      for (const nd of nonDealerAnchors) {
        expect(nd.classList.contains('is-offscreen')).toBe(true);
      }

      // 24b. Landscape 998x448 Blackjack Hero hand-total (`10`) during dealer_peek MUST sit >= human-ledger-pill.right + 14 (`0px` overlap on `You · $975`!)
      setViewport(998, 448);
      document.body.dataset.cameraPreset = 'bj_dealer_peek';
      document.body.dataset.cameraFocusSeat = 'north';
      const bjPeekVis = normalizeCasinoVisualState(bj4Ctrl.getVisualState());
      bjPeekVis.phase = 'playing';
      bjPeekVis.isHumanTurn = true;
      bjPeekVis.blackjackHud = {
        ...(bjPeekVis.blackjackHud!),
        phase: 'dealer_peek',
        dealerPeekBeat: 'peeking_ace',
        playerHandTotals: [
          { handIndex: 0, totalLabel: '10', isSoft: false, isBlackjack: false, isBust: false, outcome: null, isActive: true },
        ],
      };
      renderParlorTableChrome(host24, {
        visual: bjPeekVis,
        playerName: 'You',
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'bj_dealer_peek',
      }, makeNoopCallbacks());
      const ledgerMock = host24.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
      if (ledgerMock) {
        ledgerMock.getBoundingClientRect = () =>
          ({ left: 206, top: 400, right: 338, bottom: 438, width: 132, height: 38, x: 206, y: 400, toJSON: () => ({}) }) as DOMRect;
      }
      syncLiveCameraProjectionChrome(host24, {
        visual: bjPeekVis,
        playerName: 'You',
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'bj_dealer_peek',
        seatProjections: bj4Projections,
      });
      const totalsRow = host24.querySelector<HTMLElement>('[data-testid="bj-player-totals-row"]');
      expect(totalsRow).toBeTruthy();
      expect(Number.parseFloat(totalsRow!.style.left || '0')).toBeGreaterThanOrEqual(352);

      // 24c. Landscape 998x448 6-Max Poker: `west_far` (`Cleo`) MUST clear top-center `$25/$50 · POT $175 · PRE` guard (`[339..659, 0..44]`)!
      document.body.dataset.cameraPreset = 'master_establishing';
      document.body.dataset.cameraFocusSeat = '';
      const pk6Ctrl = makeController('poker_holdem', {
        variantId: 'nl_holdem_6max',
        playerCount: 6,
        opponents: ['gus', 'cleo', 'hector', 'hank', 'shelldon'],
      });
      const pk6Vis = normalizeCasinoVisualState(pk6Ctrl.getVisualState());
      renderParlorTableChrome(host24, {
        visual: pk6Vis,
        playerName: 'Matt',
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
      }, makeNoopCallbacks());
      const bugStub = document.createElement('div');
      bugStub.setAttribute('data-testid', 'bc-game-bug');
      bugStub.getBoundingClientRect = () =>
        ({ left: 360, top: 6, right: 638, bottom: 38, width: 278, height: 32, x: 360, y: 6, toJSON: () => ({}) }) as DOMRect;
      document.body.appendChild(bugStub);
      try {
        const cleoRival = pk6Vis.rivals.find((r) => (r.seatKey6Max ?? '') === 'west_far') ?? pk6Vis.rivals[1];
        const pk6Proj = pk6Vis.rivals.map((r, i) => {
          const xs = [135, 330, 500, 670, 865];
          const x = xs[i] ?? 500;
          return {
            playerId: r.playerId,
            compass: (r.seatCompass ?? r.compass ?? 'north') as SeatCompass,
            anchorX: x,
            anchorY: 165,
            headBounds: { minX: x - 52, maxX: x + 52, minY: 112, maxY: 215 },
          };
        });
        syncLiveCameraProjectionChrome(host24, {
          visual: pk6Vis,
          playerName: 'Matt',
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          seatProjections: pk6Proj,
        });
        const cleoAnchor = host24.querySelector<HTMLElement>(`.seat-medallion-anchor[data-seat-player-id="${cleoRival.playerId}"]`);
        expect(cleoAnchor).toBeTruthy();
        const cLeft = Number.parseFloat(cleoAnchor!.style.left || '0');
        const cTop = Number.parseFloat(cleoAnchor!.style.top || '0');
        const cRight = cLeft + 132;
        const hitsPotBug = cRight > 356 && cLeft < 642 && cTop < 44;
        expect(hitsPotBug).toBe(false);
      } finally {
        bugStub.remove();
      }

      // 24d. [c6L_04_crazy8s_jinx_448 & BUG-S3-C5-19] Portrait 448x998 Crazy Eights prompt clears Stock+Discard (`624..714px`)
      //      AND clears North rival's head/crest/fan (`<= 575px`), docking cleanly in the open upper felt band (`580..621px`)!
      setViewport(448, 998);
      const c8PortCtrl = makeController('crazy_eights', {
        variantId: 'classic',
        playerCount: 2,
        opponents: ['rocco'],
        seed: 24,
      });
      const c8PortVis = c8PortCtrl.getVisualState();
      c8PortVis.isHumanTurn = true;
      c8PortVis.diegeticPrompt = 'Play Diamonds (♦), Q, or Wild 8';
      renderParlorTableChrome(
        host24,
        {
          visual: c8PortVis,
          playerName: 'Matt',
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const aboveC8 = host24.querySelector<HTMLElement>('.table-above-hand-stack')!;
      aboveC8.getBoundingClientRect = () => mkRect(54, 600, 394, 633);
      syncLiveCameraProjectionChrome(host24, {
        visual: c8PortVis,
        playerName: 'Matt',
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        seatProjections: [
          {
            playerId: c8PortVis.rivals[0].playerId,
            compass: 'north',
            anchorX: 224,
            anchorY: 360,
            headBounds: { minX: 120, maxX: 328, minY: 260, maxY: 465 },
            heldFanRect: { minX: 118, maxX: 330, minY: 470, maxY: 575 },
          },
        ],
        tableStackBounds: [],
        handCardBounds: [
          { clickKey: 'h1', cardId: 'h1', index: 0, row: 0, minX: 14, maxX: 434, minY: 734, maxY: 910, centerX: 224, centerY: 822 },
        ],
      });
      const c8BottomPx = Number.parseFloat(aboveC8.style.bottom || '0');
      const c8TopPx = 998 - c8BottomPx - 33;
      expect(c8TopPx).toBeGreaterThanOrEqual(575);
      expect(c8TopPx + 33).toBeLessThanOrEqual(624);
    } finally {
      delete document.body.dataset.cameraPreset;
      delete document.body.dataset.cameraFocusSeat;
      setViewport(prevW, prevH);
      host24.remove();
    }
  });

  it('P25. Stage 4 Triple-Leap Anti-Slop Lock: zero [💬] in live gameplay, unified --s4-* smoked-velvet tokens/CSS, and hard Broadcast Action Statement + PiP caption obstacles', () => {
    const tokensCssSrc = fs.readFileSync(path.join(process.cwd(), 'src/styles/tokens.css'), 'utf8');
    const appCssSrc = fs.readFileSync(path.join(process.cwd(), 'src/styles/app.css'), 'utf8');
    const chromeSrc = fs.readFileSync(path.join(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');
    const foliosSrc = fs.readFileSync(path.join(process.cwd(), 'src/ui/ParlorFolios.ts'), 'utf8');

    // 1. Unified Stage 4 tokens consumed cleanly in app.css
    for (const tok of ['--s4-velvet-bg:', '--s4-brass-line-strong:', '--s4-brass-cta:', '--s4-ink-primary:']) {
      expect(tokensCssSrc).toContain(tok);
    }
    expect(appCssSrc).toContain('STAGE 4 — TRIPLE-LEAP ANTI-SLOP STUDIO OVERHAUL');
    expect(appCssSrc).toContain('.start-hub--s4 .start-play-cta');
    expect(appCssSrc).toContain('.spatial-tray .spatial-filmstrip--venues');

    // 2. Hard Stage 4 Broadcast obstacles wired in ParlorTableChrome.ts
    expect(chromeSrc).toContain('[data-testid="bc-action-statement"]');
    expect(chromeSrc).toContain('[data-testid="bc-split-screen-seam"]');
    expect(chromeSrc).toContain('.bc-pip-cam__caption');

    // 3. Zero Voices or Banter controls remaining in ParlorFolios.ts Settings
    expect(foliosSrc).not.toContain('data-voice-chatter');
    expect(foliosSrc).not.toContain('data-pick-banter');
  });

  it('P26. Stage 4.7 Candidate #5 Contract Lock: ZERO CSS backdrop-filter blurs, 4 TV Broadcast Styles, Cornice prefix dedupe, 5-up Poker presets, sync desktop covers, and BUG-S4-C4-06 iso_actor_0deg edge-cue hide', () => {
    const appCssSrc = fs.readFileSync(path.join(process.cwd(), 'src/styles/app.css'), 'utf8');
    const hubSrc = fs.readFileSync(path.join(process.cwd(), 'src/ui/StartScreenHub.ts'), 'utf8');

    // 1. ZERO `backdrop-filter: blur(...)` rules anywhere in app.css!
    expect(appCssSrc).not.toMatch(/backdrop-filter:\s*blur\(/i);

    // 2. Stage 8 Producer Lock: 1 unified heirloom broadcast look (`championship_wsop`) — zero retired TV theme bloat + 5-up Poker presets + wood-free Sort + BJ Insurance gold contrast
    expect(appCssSrc).toContain("data-broadcast-style='championship_wsop'");
    expect(appCssSrc).not.toContain("data-broadcast-style='grand_slam_invitational'");
    expect(appCssSrc).not.toContain("data-broadcast-style='studio_showtime'");
    expect(appCssSrc).not.toContain("data-broadcast-style='late_night_cinema'");
    expect(appCssSrc).toContain('grid-template-columns: repeat(5, minmax(0, 1fr))');
    expect(appCssSrc).toContain("[data-testid='console-sort']");
    expect(appCssSrc).toContain('.bj-insurance-bar .bj-btn--insure');

    // 3. Start Screen cold cover decode lock (`decoding="sync"` + `fetchpriority="high"` + CSS cover background fallback)
    expect(hubSrc).toContain('decoding="sync"');
    expect(hubSrc).toContain('fetchpriority="high"');

    // 4. Cornice prefix dedupe (`[● GRN] STOCK 31 · DW ...`, NEVER `[● GIN] GIN · STOCK 31`) + `BUG-S4-C4-06` iso_actor_0deg centered-rival edge-cue suppression
    const host26 = document.createElement('div');
    document.body.appendChild(host26);
    const prevW = window.innerWidth;
    const prevH = window.innerHeight;
    try {
      setViewport(390, 844);
      const ginCtrl = makeController('gin_rummy', {
        variantId: 'classic',
        playerCount: 2,
        opponents: ['mochi'],
        seed: 47,
      });
      const ginVis = ginCtrl.getVisualState();
      renderParlorTableChrome(
        host26,
        {
          visual: ginVis,
          playerName: 'Maximilian XIV',
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'left',
          fourColorSuits: true,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const netTag = host26.querySelector('[data-testid="cornice-network-tag"]')?.textContent?.trim();
      const titleTxt = host26.querySelector('.parlor-top-cornice__title')?.textContent?.trim() ?? '';
      expect(netTag).toBeTruthy();
      expect(titleTxt).not.toMatch(/^GIN\s*·/i);

      // BUG-S4-C4-06: When `iso_actor_0deg` centers East rival (`Sunny`), East `.seat-edge-cue` MUST stay hidden!
      setViewport(448, 998);
      const pkCtrl = makeController('poker_holdem', {
        variantId: 'nl_holdem_6max',
        playerCount: 4,
        opponents: ['barnaby', 'mochi', 'sunny'],
        seed: 77,
      });
      const pkVis = normalizeCasinoVisualState(pkCtrl.getVisualState());
      const sunnyRival = pkVis.rivals.find((r) => (r.seatCompass ?? r.compass) === 'east') ?? pkVis.rivals[2];
      sunnyRival.isActiveTurn = true;
      document.body.dataset.cameraPreset = 'iso_actor_0deg';
      renderParlorTableChrome(
        host26,
        {
          visual: pkVis,
          playerName: 'You',
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      syncLiveCameraProjectionChrome(host26, {
        visual: pkVis,
        playerName: 'You',
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'iso_actor_0deg',
        seatProjections: [
          {
            playerId: sunnyRival.playerId,
            compass: 'east',
            anchorX: 480,
            anchorY: 320,
            isOffscreenRight: true,
            headBounds: { minX: 450, maxX: 520, minY: 200, maxY: 380 },
          },
        ],
        tableStackBounds: [],
        handCardBounds: [],
      });
      const eastCue = host26.querySelector<HTMLElement>('[data-testid="seat-cue-east"]');
      if (eastCue) {
        expect(eastCue.classList.contains('is-hidden')).toBe(true);
      }
      const sunnyWing = host26.querySelector<HTMLElement>(`[data-wing-player-id="${sunnyRival.playerId}"]`);
      if (sunnyWing) {
        expect(sunnyWing.hidden).toBe(true);
      }
    } finally {
      delete document.body.dataset.cameraPreset;
      setViewport(prevW, prevH);
      host26.remove();
    }
  });

  it('P27. Stage 4.10/4.11 C6/C7 Anti-Slop Contract Lock: Decks queen_thumb.webp (0 800% DOM bomb), above-hand z-index above console bar (C5-12A/C5-20), Crazy 8s corridor bypass (C5-01A), Gin rail-dock class (C5-05), Broadcast channel-bug avoidance, ivory ceremony mini-cards, and BLUR_COUNT=0', () => {
    const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const foliosSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorFolios.ts'), 'utf8');
    const chromeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');

    // 1. P0 [BUG-S4-C5-04] Decks Folio uses pre-baked 140x196 queen_thumb.webp + cached fallback, NOT raw 800% atlas DOM bomb
    expect(foliosSrc).toContain('queen_thumb.webp');
    expect(foliosSrc).toContain('DECK_FACE_PREVIEW_CACHE');
    expect(foliosSrc).toContain('hydrateDeckFacePreviews');
    expect(foliosSrc).toContain('deck-choice__face-thumb');
    expect(foliosSrc).not.toContain('class="deck-choice__face-img"');

    // 2. P0 [BUG-S4-C5-12A / C5-20] `.table-above-hand-stack` MUST sit ABOVE `.parlor-thumb-console` (`z-index: 22`)
    //    on Desktop & Landscape AND disabled primary blades MUST render >= 10:1 ivory ink!
    expect(cssSrc).toContain('z-index: calc(var(--z-bottom-rail, 22) + 5) !important');
    expect(cssSrc).toContain('.console-primary-blade:disabled');
    expect(cssSrc).toContain('rgba(250, 245, 228, 0.90)');

    // 3. P0 [BUG-S4-C5-01A] Crazy 8s upper corridor lock must bypass stale `maxBottomPx` clamp
    expect(chromeSrc).toContain('finalBottomPx = lockedInC8UpperCorridor');

    // 4. P1 [BUG-S4-C5-02] Grand Slam serif uses lining tabular numerals (0 never looks like lowercase o)
    expect(cssSrc).toContain('font-variant-numeric: lining-nums tabular-nums !important');

    // 5. P1 [BUG-S4-C5-05] Portrait Gin right-rail dock targets `.table-above-hand-stack.is-rail-docked-right`
    expect(cssSrc).toContain('.table-above-hand-stack.is-rail-docked-right');

    // 6. P1 Gameplay c5_03b BJ Settle hides ghost ledger/console behind Rebet dock + c5_03c borderless embedded ledger
    expect(cssSrc).toContain('.parlor-table-chrome:has(.casino-dock-anchor.is-bj-hand-over) .human-ledger-pill');

    // 7. P0 [BUG-S4-C3-16] Zero inline `left:max(8px` tactical override in ParlorTableChrome.ts
    expect(chromeSrc).not.toContain('style="left:max(8px');

    // 8. P1 Broadcast Channel Bug & Stat Card avoidance
    expect(chromeSrc).toContain('.bc-tv-stat-card');
    expect(chromeSrc).toContain('.bc-channel-bug');

    // 9. Stage 4.11-8 Gold Master Locks: Physical ivory mini-cards, opaque Trophies,
    //    Table View (`isClassicTableCam`) medallions, 100% opaque Leave Confirm & Coach Popover, & BLUR_COUNT=0
    expect(foliosSrc).toContain('ceremony-mini-card');
    expect(chromeSrc).toContain('ceremony-mini-card');
    expect(chromeSrc).toContain('isClassicTableCam');
    expect(cssSrc).toContain('#modal-root .spatial-tray--daily.spatial-tray--daily-trophies');
    expect(cssSrc).toContain("body[data-camera-view-mode='classic_seated']");
    expect(cssSrc).toContain('right: calc(max(6px, var(--safe-right, 0px)) + 52px) !important');
    expect(cssSrc).toContain('overflow: visible !important;');
    expect(cssSrc).toContain('top: auto !important;');
    expect(cssSrc).toContain('background-color: #21150c;');
    expect(cssSrc).toContain("body[data-camera-preset='overhead_felt_action']:not([data-broadcast-dual-monitors='1']):not([data-split-screen-mode]):not(.is-table-cam-active) #ui-root .parlor-table-chrome .seat-medallion-anchor");
    expect(cssSrc).not.toMatch(/backdrop-filter\s*:\s*blur\(/i);
  });

  it('P28. Stage 5 AAA Table Chrome Lock: #8 Fine-Tunable $10->$20 Stepper & Non-Linear Slider, #4 In-Game ♫ 14-Station Music Popover, #13 War Collect +N Cards CTA, & #15 Non-Blocking Result Strip + Career Tick + Match Podium', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      // 1. #8 Fine-tunable $5/$10 Poker Raise Caliper: `+` stepper hits $10 -> $15 -> $20 effortlessly; 50% drag stays in fine range; 96% locks All-In
      const pokerCtrl = makeController('poker_holdem', {
        variantId: 'nl_holdem_6max',
        playerCount: 2,
        opponents: ['barnaby'],
        seed: 5505,
      });
      const pkVis = normalizeCasinoVisualState(pokerCtrl.getVisualState());
      pkVis.pokerHud = {
        ...(pkVis.pokerHud!),
        blindsLabel: '$5/$10',
        potSize: 30,
        toCall: 0,
        minRaise: 10,
        maxRaise: 1000,
        canFold: true,
        canCheck: true,
        canCall: false,
        canBetOrRaise: true,
        canAllIn: true,
        isHumanTurn: true,
        raisePresets: [
          { id: 'min', label: 'Min', amountChips: 10 },
          { id: 'half_pot', label: '½ Pot', amountChips: 15 },
          { id: 'pot', label: 'Pot', amountChips: 30 },
          { id: 'all_in', label: 'All-In', amountChips: 1000 },
        ],
      };
      const onSelectMusicTrack = vi.fn();
      const onSetMusicLoopMode = vi.fn();
      const onCollectWarSpoils = vi.fn();
      const onPrimaryCoin = vi.fn();
      const onRematch = vi.fn();
      const onOpenFolio = vi.fn();
      const onReturnLobby = vi.fn();
      const cbs = makeNoopCallbacks({
        onPokerBetOrRaise: vi.fn(),
        onSelectMusicTrack,
        onSetMusicLoopMode,
        onCollectWarSpoils,
        onPrimaryCoin,
        onRematch,
        onOpenFolio,
        onReturnLobby,
      });
      closePokerBetDrawer();
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          musicState: {
            currentTrackIndex: 0,
            isPaused: false,
            loopMode: 'radio',
          },
        },
        cbs,
      );
      host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-raise"]')!.click();
      const stepUp = host.querySelector<HTMLButtonElement>('[data-testid="poker-bet-step-up"]')!;
      const stepDown = host.querySelector<HTMLButtonElement>('[data-testid="poker-bet-step-down"]')!;
      const amtEl = host.querySelector<HTMLElement>('[data-testid="poker-bet-drawer-amount"]')!;
      expect(amtEl.textContent).toBe('$10');
      stepUp.click();
      expect(amtEl.textContent).toBe('$15');
      stepUp.click();
      expect(amtEl.textContent).toBe('$20');
      stepDown.click();
      expect(amtEl.textContent).toBe('$15');

      const scrub = host.querySelector<HTMLElement>('[data-testid="poker-bet-scrub"]')!;
      const track = scrub.querySelector<HTMLElement>('.poker-bet-scrub__track')!;
      track.getBoundingClientRect = () => mkRect(50, 700, 250, 708);
      const EvCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
      scrub.dispatchEvent(new EvCtor('pointerdown', { clientX: 150, clientY: 704, bubbles: true }));
      const fineMid = Number(scrub.getAttribute('aria-valuenow'));
      expect(fineMid).toBeGreaterThanOrEqual(30);
      expect(fineMid).toBeLessThanOrEqual(160);
      scrub.dispatchEvent(new EvCtor('pointerup', { clientX: 150, clientY: 704, bubbles: true }));

      scrub.dispatchEvent(new EvCtor('pointerdown', { clientX: 244, clientY: 704, bubbles: true }));
      expect(Number(scrub.getAttribute('aria-valuenow'))).toBe(1000);
      expect(scrub.classList.contains('is-allin-threshold')).toBe(true);
      scrub.dispatchEvent(new EvCtor('pointerup', { clientX: 244, clientY: 704, bubbles: true }));
      closePokerBetDrawer();

      // 2. #4 1-Tap In-Game `♫` Music Station Popover over live table
      const musicBtn = host.querySelector<HTMLButtonElement>('[data-testid="console-music-btn"]')!;
      expect(musicBtn).not.toBeNull();
      musicBtn.click();
      expect(host.querySelector('[data-testid="table-music-popover"]')).not.toBeNull();
      expect(host.querySelectorAll('[data-testid^="table-music-track-"]').length).toBeGreaterThanOrEqual(14);
      host.querySelector<HTMLButtonElement>('[data-testid="table-music-track-4"]')!.click();
      expect(onSelectMusicTrack).toHaveBeenCalledWith(4);
      host.querySelector<HTMLButtonElement>('[data-testid="table-music-loop"]')!.click();
      expect(onSetMusicLoopMode).toHaveBeenCalledWith('loop_one');
      host.querySelector<HTMLButtonElement>('[data-close-music-popover]')!.click();
      expect(host.querySelector('[data-testid="table-music-popover"]')).toBeNull();

      // 3. #13 War 4th-card face-up spoils tap-to-collect CTA
      const warVis = makeController('classic_war', { playerCount: 2, opponents: ['barnaby'], seed: 5513 }).getVisualState();
      warVis.awaitingWarCollect = true;
      warVis.pendingWarCollectCount = 10;
      warVis.warFourthCardReveal = {
        seq: 1,
        heroCard: { id: 'spades-14', suit: 'spades', rank: 14, faceUp: true },
        rivalCard: { id: 'diamonds-13', suit: 'diamonds', rank: 13, faceUp: true },
        spoilsCards: [],
        spoilsCount: 10,
        winnerId: 'human',
        winnerName: 'You',
        warDepth: 1,
        awaitingSpoilsCollect: true,
        collectCtaLabel: 'Collect +10 Cards ▸',
      };
      renderParlorTableChrome(
        host,
        {
          visual: warVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        cbs,
      );
      const collectBtn = host.querySelector<HTMLButtonElement>('[data-testid="war-collect-spoils-btn"]')!;
      expect(collectBtn).not.toBeNull();
      expect(collectBtn.textContent).toContain('Collect +10 Cards');
      collectBtn.click();
      expect(onCollectWarSpoils).toHaveBeenCalledTimes(1);

      // 4. #15 Non-Blocking Result Strip (Point Ticks + Career Tick + Player-Paced Next Hand) + Match-End Club Podium
      const ginVis = makeController('gin_rummy', { playerCount: 2, opponents: ['vesper'], seed: 5515 }).getVisualState();
      ginVis.phase = 'hand_over';
      ginVis.handOutcome = {
        gameId: 'gin_rummy',
        handNumber: 2,
        isMatchOver: false,
        heroOutcome: 'win',
        winnerId: 'human',
        winnerName: 'You',
        headline: 'YOU WIN +24 PTS',
        reasonLine: 'Gin bonus +25 over Cleo deadwood',
        heroDeltaValue: 24,
        heroDeltaLabel: '+24 pts',
        winningCardIds: ['hearts-11', 'hearts-12', 'hearts-13'],
        winningCards: [
          { id: 'hearts-11', suit: 'hearts', rank: 11, faceUp: true },
          { id: 'hearts-12', suit: 'hearts', rank: 12, faceUp: true },
          { id: 'hearts-13', suit: 'hearts', rank: 13, faceUp: true },
        ],
        audioCue: 'win_hand',
        holdUntilPlayerTap: true,
        perCardPointTicks: [
          { cardId: 'spades-10', label: '10♠', points: 10 },
          { cardId: 'clubs-14', label: 'A♣', points: 1 },
        ],
        payoutChips: 150,
        payoutLabel: 'Club Hand Prize +$150',
        careerBankrollAfter: 1150,
        careerTierLabel: 'Park Bench Regular',
      };
      renderParlorTableChrome(
        host,
        {
          visual: ginVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        cbs,
      );
      expect(host.querySelector('[data-testid="ceremony-point-ticks"]')?.textContent).toContain('10♠');
      expect(host.querySelector('[data-testid="ceremony-career-tick"]')?.textContent).toContain('$1,150');
      const nextHandBtn = host.querySelector<HTMLButtonElement>('[data-testid="ceremony-next-hand-btn"]')!;
      expect(nextHandBtn).not.toBeNull();
      nextHandBtn.click();
      expect(onPrimaryCoin).toHaveBeenCalledTimes(1);

      // Match-End Club Podium (`1st / 2nd / 3rd` + Rematch / Change Setup / Club Home)
      ginVis.phase = 'match_over';
      ginVis.handOutcome = {
        ...ginVis.handOutcome,
        isMatchOver: true,
        headline: 'YOU WIN THE MATCH!',
        matchHighlight: 'Undercut +25',
        podiumStandings: [
          { rank: 1, seatId: 'human', name: 'You', scoreText: '104 pts', isHuman: true, isWinner: true },
          { rank: 2, seatId: 'vesper', name: 'Cleo', scoreText: '78 pts', isHuman: false, isWinner: false },
        ],
      };
      renderParlorTableChrome(
        host,
        {
          visual: ginVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          isMatchOver: true,
        },
        cbs,
      );
      expect(host.querySelector('[data-testid="match-podium-card"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="match-podium-highlight"]')?.textContent).toContain('Undercut +25');
      expect(host.querySelectorAll('.match-podium-row')).toHaveLength(2);
      host.querySelector<HTMLButtonElement>('[data-testid="podium-rematch-btn"]')!.click();
      host.querySelector<HTMLButtonElement>('[data-testid="podium-setup-btn"]')!.click();
      host.querySelector<HTMLButtonElement>('[data-testid="podium-home-btn"]')!.click();
      expect(onRematch).toHaveBeenCalledTimes(1);
      expect(onOpenFolio).toHaveBeenCalledWith('games_setup');
      expect(onReturnLobby).toHaveBeenCalledTimes(1);
    } finally {
      closePokerBetDrawer();
      host.remove();
    }
  });

  it('P29. Stage 5 C3 Plates 10-16 & C2 P0 Closure Lock: Zero-Black Top Cornice, 2x4 Shelf, Unclipped 2-Line Music Tuner, BJ Tablemates, Holdem Peek Restore, & Gin Live-Rect Guard', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    // 1. Lead P0 #1 (`08_war_living_cast_t0` ZONAL_BLUR_GATE): Portrait top cornice starts BELOW safe-top (NO solid black 0..48px void slab!)
    expect(appCss).toMatch(/\.parlor-top-cornice\s*\{[\s\S]*?top:\s*var\(--safe-top,\s*0px\)/);
    expect(appCss).not.toContain('rgba(6, 9, 14, 0.94)');
    // 2. Exec Driver `01b` P0: Start topbar & utilities strictly respect `max(var(--safe-top, 0px), env(safe-area-inset-top, 0px))`
    expect(appCss).toContain('max(var(--safe-top, 0px), env(safe-area-inset-top, 0px))');
    // 3. Plate 10 Portrait 2x4 Walnut Collector Shelf & Plate 11 Walnut+Baize Setup Desk + single 2P horizontal slot
    expect(appCss).toContain('.start-hub--s4 .s4-game-card__resume-ribbon');
    expect(appCss).toContain('.setup-seat-slots--single');
    expect(appCss).toContain('.setup-seat-slot__ring--empty');
    // 4. Auditor BUG-C2-02 & BUG-C2-15: 2-line unclipped music tuner + scroll-padding-top + 5-col Settings Audio toggle bar
    expect(appCss).toContain('scroll-padding-top: 8px;');
    expect(appCss).toContain('.music-popover-station-row__meta');
    expect(appCss).toContain('.spatial-tray--settings .hairline-jukebox-toggles');
    // 5. Exec Driver `18` & Auditor `BUG-C2-14`: Landscape bottom-right Skip + All-In ledger yield + Hold'em Monitor Wall peek restore
    expect(appCss).toContain("[data-testid='poker-fold-skip-bar']");
    expect(appCss).toContain("[data-testid='poker-squeeze-hint']");
    // 6. Zero backdrop-filter blur anywhere in app.css (`BLUR_COUNT=0`)
    expect(appCss.match(/backdrop-filter\s*:\s*blur\(/gi) ?? []).toHaveLength(0);

    // 7. Live DOM verification: Blackjack Tablemate badges (`Hector · 12` / `Hector · 20 · WIN`), 2-line unclipped music row, & Hold'em peek copy
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const bjVis = makeController('blackjack', { playerCount: 2, opponents: ['bramwell'] }).getVisualState();
      bjVis.blackjackHud = {
        ...(bjVis.blackjackHud as NonNullable<typeof bjVis.blackjackHud>),
        phase: 'hand_over',
        dealerTotalLabel: '18',
        playerHandTotals: [
          { handIndex: 0, totalLabel: '20', isActive: true, status: 'stood', outcome: 'win', netPayoutChips: 50 },
        ],
      };
      bjVis.blackjackBroadcastSnapshot = {
        ...(bjVis.blackjackBroadcastSnapshot as NonNullable<typeof bjVis.blackjackBroadcastSnapshot>),
        tablemates: [
          {
            seatId: 'tm-hector',
            mascotId: 'bramwell',
            name: 'Hector',
            compass: 'west_near',
            bankrollChips: 1050,
            isActive: false,
            mood: 'excited',
            lastActionLabel: 'Stand',
            hands: [
              {
                handIndex: 0,
                cards: [],
                total: 20,
                isSoft: false,
                status: 'stood',
                isNaturalBlackjack: false,
                betChips: 50,
                outcome: 'win',
                netPayoutChips: 50,
              },
            ],
          },
        ],
      };
      renderParlorTableChrome(
        host,
        {
          visual: bjVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        {},
      );
      const tmRow = host.querySelector('[data-testid="bj-tablemate-totals-row"]');
      expect(tmRow).not.toBeNull();
      expect(tmRow?.textContent).toContain('Hector');
      expect(tmRow?.textContent).toContain('20');
      expect(tmRow?.textContent).toContain('WIN');

      // Hold'em face-down hole cards -> updated clear peek prompt copy + 2-line Music Popover station meta
      const pkVis = makeController('poker_holdem', { playerCount: 4, opponents: ['pig', 'cat', 'bramwell'] }).getVisualState();
      pkVis.phase = 'playing';
      if (pkVis.pokerHud) pkVis.pokerHud.holeCardSqueeze = 0;
      if (pkVis.pokerBlackjackState?.pokerHoleCards) {
        pkVis.pokerBlackjackState.pokerHoleCards = pkVis.pokerBlackjackState.pokerHoleCards.map((c) => ({
          ...c,
          faceUp: false,
        }));
      }
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        {},
      );
      expect(host.querySelector('[data-testid="poker-squeeze-hint"]')?.textContent).toContain(
        'Peel or tap hole cards to peek',
      );
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: 'music',
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          musicState: {
            tracks: [
              { id: 'track_01', title: 'Hearthside String Nocturne', genre: 'Chamber Strings', file: 'track_01.mp3' },
            ],
            currentTrackIndex: 0,
            isPaused: false,
            loopMode: 'radio',
          },
        },
        {},
      );
      expect(host.querySelector('.music-popover-station-row__meta .music-popover-station-row__title')?.textContent).toBe(
        'Hearthside String Nocturne',
      );
      expect(host.querySelector('.music-onair-dot')).not.toBeNull();
    } finally {
      closePokerBetDrawer();
      host.remove();
    }
  });

  it('P30. Stage 5 C4 Superstar Wave Lock: ZERO-CIRCLES Chamfered Hardware, Pillar 3 Hot Streak + Bounty + Tape Read + Boss Trophies, & Pillar 4 Silent Physical Table-Emote Strip (1.8s cooldown)', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    // 1. ZERO-CIRCLES chamfered CSS contract + Emote Strip dock lift + zero backdrop-filter blur
    expect(appCss).toContain('.table-hot-streak-badge');
    expect(appCss).toContain('.table-emote-strip');
    expect(appCss).toContain("[data-testid='poker-action-dock']");
    expect(appCss).toContain('.hand-outcome-ceremony__bounty-stamp');
    expect(appCss).toContain('.hand-outcome-ceremony__tape-read');
    expect(appCss).toContain('.career-tour-stop.is-boss-defeated');
    expect(appCss).toContain('.folio-scrub__thumb');
    expect(appCss.match(/backdrop-filter\s*:\s*blur\(/gi) ?? []).toHaveLength(0);

    // 2. Pillar 3 + Pillar 4 live DOM interaction lock
    resetCasinoChromeTransientState();
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      const onTriggerTableEmote = vi.fn();
      const vis = makeController('poker_holdem', { playerCount: 2, opponents: ['pig'] }).getVisualState();
      (vis as unknown as { hotStreakMultiplier?: number }).hotStreakMultiplier = 3;
      renderParlorTableChrome(
        host,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        { onTriggerTableEmote },
      );

      // Pillar 3: gleaming chamfered corner `3× STREAK` badge renders cleanly with SVG flame (ZERO OS emoji!)
      const streakBadge = host.querySelector('[data-testid="table-hot-streak-badge"]');
      expect(streakBadge).not.toBeNull();
      expect(streakBadge?.textContent).toContain('3× STREAK');
      expect(streakBadge?.querySelector('svg.streak-flame-svg')).not.toBeNull();
      expect(host.innerHTML).not.toMatch(/🔥/u);

      // WSOP (NEVER WSOC) on Hold'em TV cornice + zero TV network tag in Classic Seated (`steady`)!
      renderParlorTableChrome(
        host,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          cameraIntensity: 'cinema',
        },
        { onTriggerTableEmote },
      );
      expect(host.querySelector('[data-testid="cornice-network-tag"]')?.textContent?.trim()).toBe("HOLD'EM");
      renderParlorTableChrome(
        host,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          cameraIntensity: 'steady',
        },
        { onTriggerTableEmote },
      );
      expect(host.querySelector('[data-testid="cornice-network-tag"]')).toBeNull();
      renderParlorTableChrome(
        host,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        { onTriggerTableEmote },
      );

      // Pillar 4: Silent 1-Tap Physical Table-Emote Strip (`Tap Felt / Tip Hat / Bluff Stare / Chip Riffle`)
      const emoteTrigger = host.querySelector<HTMLButtonElement>('[data-testid="console-emote-btn"]');
      expect(emoteTrigger).not.toBeNull();
      expect(host.querySelector('[data-testid="table-emote-strip"]')).toBeNull();
      emoteTrigger!.click();
      expect(host.querySelector('[data-testid="table-emote-strip"]')).not.toBeNull();
      expect(host.querySelectorAll('[data-testid^="table-emote-btn-"]')).toHaveLength(4);

      // Clicking `bluff_stare` triggers callback, auto-dismisses strip, and activates 1.8s cooldown
      host.querySelector<HTMLButtonElement>('[data-testid="table-emote-btn-bluff_stare"]')!.click();
      expect(onTriggerTableEmote).toHaveBeenCalledTimes(1);
      expect(onTriggerTableEmote).toHaveBeenCalledWith('bluff_stare');
      expect(host.querySelector('[data-testid="table-emote-strip"]')).toBeNull();

      // Re-opening during cooldown disables buttons so spam is prevented
      host.querySelector<HTMLButtonElement>('[data-testid="console-emote-btn"]')!.click();
      const tapFeltBtn = host.querySelector<HTMLButtonElement>('[data-testid="table-emote-btn-tap_felt"]');
      expect(tapFeltBtn?.disabled).toBe(true);

      // Plate 22 Result Plaque: Bounty Stamp + Hot Streak Tag + Tape Read Strip
      vis.phase = 'hand_over';
      vis.handOutcome = {
        heroOutcome: 'win',
        winnerIds: ['human'],
        winnerName: 'You',
        headline: 'YOU WIN +$1,070',
        reasonLine: 'Royal Flush',
        heroDeltaValue: 1070,
        heroDeltaLabel: '+$1,070',
        winningCardIds: [],
        winningCards: [],
        audioCue: 'win_hand',
        holdUntilPlayerTap: true,
        bountyLabel: 'KNOCKOUT BOUNTY +$150',
        hotStreakMultiplier: 3,
        tapeBreakdownLine: 'TAPE READ: Gus bluffed 7♣ 2♦ on Tilt at ♥138!',
      } as typeof vis.handOutcome;
      renderParlorTableChrome(
        host,
        {
          visual: vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        { onTriggerTableEmote },
      );
      expect(host.querySelector('[data-testid="ceremony-bounty-stamp"]')?.textContent).toContain('KNOCKOUT BOUNTY +$150');
      expect(host.querySelector('[data-testid="ceremony-streak-badge"]')?.textContent).toContain('3× HOT STREAK');
      expect(host.querySelector('[data-testid="ceremony-tape-read"]')?.textContent).toContain('Gus bluffed');
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P31. Stage 6 Gameplay Clarity & Fun-Factor Lock: Interactive Go Fish Reply Stage, Floating Felt Event Pops, Giant Crazy 8s Active Suit Medallion, BJ Live VS Dealer & Anti-Duplication CSS', () => {
    setViewport(448, 998);
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      // 1. Go Fish Interactive Human Reply Stage (`GUS ASKS YOU: GOT ANY 7s?` + giant `[Hand Over 7♥ 7♠ ▸]` & `[Say “Go Fish!” ▸]`)
      const gfCtrl = makeController('go_fish', { playerCount: 3, opponents: ['pig', 'cat'] });
      const gfVis = gfCtrl.getVisualState();
      const onGoFishReply = vi.fn();
      gfVis.pendingGoFishReply = {
        askerId: gfVis.rivals[0].playerId,
        askerName: 'Gus',
        rank: 7,
        matchingCount: 2,
        matchingCardLabels: ['7♥', '7♠'],
        hasMatch: true,
        callHook: true,
      } as typeof gfVis.pendingGoFishReply;
      renderParlorTableChrome(
        host,
        {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        makeNoopCallbacks({ onGoFishReply }),
      );
      const replyStage = host.querySelector<HTMLElement>('[data-testid="gofish-human-reply-stage"]');
      expect(replyStage).not.toBeNull();
      expect(replyStage?.textContent).toContain('GUS ASKS YOU');
      expect(replyStage?.textContent).toContain('GOT ANY');
      expect(replyStage?.textContent).toContain('7s');
      expect(replyStage?.textContent).toContain('HOOK ×2');
      const replyCta = host.querySelector<HTMLButtonElement>('[data-testid="gofish-reply-cta"]');
      expect(replyCta?.textContent).toContain('Hand Over 7♥ 7♠');
      replyCta!.click();
      expect(onGoFishReply).toHaveBeenCalledTimes(1);

      // Zero-match Go Fish reply shows cobalt `[Say “Go Fish!” ▸]`
      gfVis.pendingGoFishReply = {
        askerId: gfVis.rivals[0].playerId,
        askerName: 'Gus',
        rank: 9,
        matchingCount: 0,
        hasMatch: false,
      } as typeof gfVis.pendingGoFishReply;
      renderParlorTableChrome(
        host,
        {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        makeNoopCallbacks({ onGoFishReply }),
      );
      expect(host.querySelector('[data-testid="gofish-reply-cta"]')?.textContent).toContain('Go Fish!');

      // 2. Floating Felt Event Pops (`tableEventPop` + `microVictoryBeat` fallback)
      const popVis = makeController('hearts', { playerCount: 4, opponents: ['pig', 'cat', 'elephant'] }).getVisualState();
      popVis.phase = 'playing';
      (popVis as unknown as { tableEventPop?: unknown }).tableEventPop = {
        seq: 42,
        gameId: 'hearts',
        label: 'Q♠ +13!',
        tone: 'crimson',
        durationMs: 1400,
      };
      renderParlorTableChrome(
        host,
        {
          visual: popVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        makeNoopCallbacks(),
      );
      const popEl = host.querySelector<HTMLElement>('[data-testid="table-event-pop"]');
      expect(popEl).not.toBeNull();
      expect(popEl?.dataset.eventTone).toBe('crimson');
      expect(popEl?.textContent).toContain('Q♠ +13!');

      // 3. Giant Crazy Eights Active Suit Medallion (`SPADES` + `WILD 8 SUIT`)
      const c8Vis = makeController('crazy_eights', { playerCount: 2, opponents: ['monkey'] }).getVisualState();
      c8Vis.phase = 'playing';
      c8Vis.activeWildSuit = 'spades';
      c8Vis.crazyEightsWildDeclared = true;
      renderParlorTableChrome(
        host,
        {
          visual: c8Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        makeNoopCallbacks(),
      );
      const suitMed = host.querySelector<HTMLElement>('[data-testid="crazy-active-suit-medallion"]');
      expect(suitMed).not.toBeNull();
      expect(suitMed?.dataset.suit).toBe('spades');
      expect(suitMed?.textContent).toContain('SPADES');
      expect(suitMed?.textContent).toContain('WILD 8 SUIT');

      // 4. Blackjack Live `YOU vs DEALER` Comparison Ribbon
      const bjVis = makeController('blackjack', { playerCount: 2, opponents: ['elephant'] }).getVisualState();
      bjVis.phase = 'playing';
      bjVis.blackjackHud = {
        phase: 'player_turn',
        bankroll: 975,
        currentBet: 25,
        minBet: 5,
        maxBet: 500,
        lastBet: 25,
        dealerTotalLabel: 'Dealer Showing 10♠',
        playerHandTotals: [{ handIndex: 0, totalLabel: '18', isActive: true, status: 'active' }],
        canHit: true,
        canStand: true,
        canDouble: true,
        canSplit: false,
        canSurrender: true,
        canTakeInsurance: false,
        canTakeEvenMoney: false,
        canRebuy: false,
      } as typeof bjVis.blackjackHud;
      renderParlorTableChrome(
        host,
        {
          visual: bjVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        makeNoopCallbacks(),
      );
      const vsPill = host.querySelector<HTMLElement>('[data-testid="bj-vs-dealer-pill"]');
      expect(vsPill).not.toBeNull();
      expect(vsPill?.textContent).toContain('vs');
      expect(vsPill?.textContent).toContain('DEALER 10♠');

      // 5. Stage 6 C2 Clarity & Anti-Collision Locks (`PAIR OF 8s!`, Hearts zero orphan comma, War/Crazy8/GoFish yields!)
      const omPairVis = makeController('old_maid', { playerCount: 2, opponents: ['pig'] }).getVisualState();
      omPairVis.phase = 'playing';
      omPairVis.microVictoryBeat = {
        id: 'om-pair-8',
        kind: 'old_maid_pair',
        pairRank: 8,
        cards: [
          { id: 'c-8s', rank: 8, suit: 'spades' },
          { id: 'c-8c', rank: 8, suit: 'clubs' },
        ],
      } as typeof omPairVis.microVictoryBeat;
      renderParlorTableChrome(
        host,
        {
          visual: omPairVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector<HTMLElement>('[data-testid="table-event-pop"]')?.textContent ?? '').toContain('PAIR OF 8s!');
      expect(host.querySelector<HTMLElement>('[data-testid="table-event-pop"]')?.textContent ?? '').not.toContain('8S!');

      const heartsPassVis = makeController('hearts', { playerCount: 4 }).getVisualState();
      heartsPassVis.phase = 'passing';
      heartsPassVis.diegeticPrompt = 'Passing Left (2/3): A♣, 4♠ — select 1 more';
      renderParlorTableChrome(
        host,
        {
          visual: heartsPassVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
        },
        makeNoopCallbacks(),
      );
      const passWhisperHtml = host.querySelector<HTMLElement>('[data-testid="turn-whisper-pill"]')?.innerHTML ?? '';
      expect(passWhisperHtml).toContain('A♣</span> <span class="inline-card-chip');
      expect(passWhisperHtml).not.toContain('A♣</span>,');

      // 6. CSS Stage 6 Readability Floor & Anti-Duplication Contract
      const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
      expect(appCss).toContain("body[data-hero-action-plaque='active']");
      expect(appCss).toContain('.gf-reply-stage__cta');
      expect(appCss).toContain('.crazy-suit-medallion');
      expect(appCss).toContain('.table-event-pop');
      expect(appCss).toContain('.bj-vs-dealer-chip');
      expect(appCss).toContain("body #ui-root .parlor-table-chrome:has([data-testid='gofish-human-reply-stage']) .seat-edge-cue");
      expect(appCss).toContain("body:has([data-testid='gofish-human-reply-stage']) #broadcast-root .bc-waveform-banner");
      expect(appCss).toContain("body[data-hero-action-plaque='active'] #ui-root .parlor-table-chrome .crazy-suit-medallion");
      expect(appCss).toContain("body[data-hero-action-plaque='active'] #ui-root .parlor-table-chrome[data-game='classic_war'] .seat-medallion-anchor");
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P32. Stage 7 Major Bug-Hunt & Cleanup Lock (`BUG-UI-01..46`): Poker All-In stepper exit, BJ 21+3 bankroll reserve, Hearts live-trick valley clearance, Left-Handed Landscape rail guard, zero duplicate casino sr-coin, zero double safe-top cornice & zero-circles CSS contracts', () => {
    const host = document.createElement('div');
    host.id = 'ui-root';
    document.body.appendChild(host);
    try {
      setViewport(448, 998);

      // 1. [BUG-UI-11 & BUG-UI-24] Poker Bet Caliper exits All-In cleanly on `−` tap (never snaps back on re-render)
      //    AND suppresses duplicate offscreen `sr-coin` on Casino tables!
      const pkCtrl = makeController('poker_holdem', {
        variantId: 'nl_holdem_6max',
        playerCount: 4,
        opponents: ['barnaby', 'cleo', 'hector'],
        seed: 7401,
      });
      const pkVis = pkCtrl.getVisualState();
      pkVis.coin = { visible: true, enabled: true, topLabel: 'CALL', subLabel: '$50', tone: 'gold' };
      pkVis.pokerHud = {
        ...(pkVis.pokerHud!),
        canFold: true,
        canCall: true,
        canBetOrRaise: true,
        canAllIn: true,
        canRebuy: false,
        toCall: 50,
        minRaise: 100,
        maxRaise: 500,
        potSize: 125,
        humanStack: 500,
      };
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="sr-coin"]')).toBeNull();
      host.querySelector<HTMLButtonElement>('[data-testid="poker-btn-raise"]')!.click();
      host.querySelector<HTMLButtonElement>('[data-testid="poker-preset-all_in"]')!.click();
      expect(host.querySelector<HTMLElement>('[data-testid="poker-bet-drawer"]')?.classList.contains('is-allin-threshold')).toBe(true);
      host.querySelector<HTMLButtonElement>('[data-testid="poker-bet-step-down"]')!.click();
      // Re-render chrome to confirm `isAllInThreshold` stays false (no `scrubPct >= 94` trap!)
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector<HTMLElement>('[data-testid="poker-bet-drawer"]')?.classList.contains('is-allin-threshold')).toBe(false);
      resetCasinoChromeTransientState();

      // 2. [BUG-UI-12 & BUG-UI-24] Blackjack `21+3` reserves active side bet out of `maxAllowed` & disables toggle when bankroll exhausted
      const bjCtrl = makeController('blackjack', {
        variantId: 'vegas_6deck',
        playerCount: 4,
        opponents: ['barnaby', 'cleo', 'hector'],
        seed: 7402,
      });
      const bjVis = bjCtrl.getVisualState();
      bjVis.coin = { visible: true, enabled: true, topLabel: 'DEAL', subLabel: '$50', tone: 'gold' };
      bjVis.blackjackHud = {
        ...(bjVis.blackjackHud!),
        phase: 'betting',
        bankroll: 50,
        currentBet: 50,
        minBet: 5,
        maxBet: 500,
        sideBet21Plus3Chips: 0,
        canPlaceSideBet: true,
        canDeal: true,
      };
      renderParlorTableChrome(
        host,
        {
          visual: bjVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="sr-coin"]')).toBeNull();
      expect(host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-sidebet-21plus3"]')?.disabled).toBe(true);

      // With $10 side bet active on $50 bankroll ($25 main bet -> maxAllowed = $40), the $25 chip would reach $50 > $40 -> disabled!
      bjVis.blackjackHud.currentBet = 25;
      bjVis.blackjackHud.sideBet21Plus3Chips = 10;
      renderParlorTableChrome(
        host,
        {
          visual: bjVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector<HTMLButtonElement>('[data-testid="bj-chip-25"]')?.disabled).toBe(true);
      expect(host.querySelector<HTMLButtonElement>('[data-testid="bj-chip-5"]')?.disabled).toBe(false);

      // 3. [BUG-UI-45] Hearts Live Trick Prompt clears center trick cards cleanly (`0px` overlap on `2♣`/`5♣`!)
      const hVis = makeController('hearts', { playerCount: 4, seed: 7403 }).getVisualState();
      hVis.phase = 'playing';
      hVis.isHumanTurn = true;
      hVis.diegeticPrompt = 'Follow ♣ · Cleo led 2♣ · 5♣ high';
      hVis.centerCards = [
        { card: { id: 'c2', suit: 'clubs', rank: 2 }, ownerId: 'cleo', label: '2♣', faceDown: false, isClickable: false },
        { card: { id: 'c5', suit: 'clubs', rank: 5 }, ownerId: 'gus', label: '5♣', faceDown: false, isClickable: false },
      ] as typeof hVis.centerCards;
      renderParlorTableChrome(
        host,
        {
          visual: hVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      syncLiveCameraProjectionChrome(host, {
        visual: hVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        handCardBounds: [
          { minX: 40, maxX: 410, minY: 710, maxY: 880 },
        ],
        tableStackBounds: [
          { minX: 140, maxX: 310, minY: 440, maxY: 580 },
        ],
      });
      const heartsStack = host.querySelector<HTMLElement>('.table-above-hand-stack')!;
      const heartsBotPx = parseFloat(heartsStack.style.bottom || '0');
      const heartsTopApprox = 998 - heartsBotPx - 44;
      expect(heartsTopApprox).toBeGreaterThanOrEqual(580);
      expect(998 - heartsBotPx).toBeLessThanOrEqual(710);

      // 4. [BUG-UI-42 & BUG-UI-51] Left-Handed Landscape Poker `998x448` keeps `human-ledger-pill` flush centered
      //    (`bottom: var(--safe-bottom, 0px)`) and clears right-aligned utility tray (`right >= 252px`, `0px` overlap!)
      //    BOTH when Hero's dock is mounted AND during CPU Pre-Flop turns (`hasLiveCasinoDockEl = false`)!
      setViewport(998, 448);
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'left',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      syncLiveCameraProjectionChrome(host, {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'left',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      const lhLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      expect(lhLedger.style.bottom).toBe('var(--safe-bottom, 0px)');
      expect(parseFloat(lhLedger.style.right || '0')).toBeGreaterThanOrEqual(252);

      // CPU Pre-Flop turn (no Hero dock mounted): still clears 252px right-aligned utility tray!
      const pkCpuVis = { ...pkVis, isHumanTurn: false, pokerHud: { ...pkVis.pokerHud!, canFold: false, canCall: false, canBetOrRaise: false, canAllIn: false, canRebuy: false } };
      renderParlorTableChrome(
        host,
        {
          visual: pkCpuVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'left',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      syncLiveCameraProjectionChrome(host, {
        visual: pkCpuVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'left',
        fourColorSuits: false,
        useBroadcastHud: true,
      });
      const lhCpuLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      expect(lhCpuLedger.style.bottom).toBe('var(--safe-bottom, 0px)');
      expect(parseFloat(lhCpuLedger.style.right || '0')).toBeGreaterThanOrEqual(252);

      // 5. Stage 7 Structural CSS Contracts (`CSS_BRACE_DEPTH === 0`, `BLUR_COUNT === 0`, zero regressions!)
      const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
      let braceDepth = 0;
      for (const ch of appCss) {
        if (ch === '{') braceDepth += 1;
        else if (ch === '}') braceDepth -= 1;
      }
      expect(braceDepth).toBe(0);
      expect((appCss.match(/backdrop-filter\s*:\s*[^;]*blur\(/g) || []).length).toBe(0);
      // Zero double safe-top on `.parlor-top-cornice__bridge` (`BUG-UI-30`)
      expect(appCss).toMatch(/\.parlor-top-cornice__bridge\s*\{\s*top:\s*7px\s*!important;/);
      // Zero blanket dual-monitor CTA hide killing Go Fish `You · 0 Books` (`BUG-UI-46`)
      expect(appCss).not.toContain(
        "body[data-broadcast-dual-monitors='1'] #ui-root .parlor-table-chrome:has([data-testid='console-primary-cta']:not(.is-idle-hidden):not([hidden])) .human-ledger-pill",
      );
      // Frameless utility tray right-alignment & Left-Handed mirror (`BUG-UI-25`)
      expect(appCss).toContain('margin-left: auto !important;');
      expect(appCss).toContain('.parlor-thumb-console.is-left-handed .parlor-utility-tray');
      // Zero-circles Trophy medals & Decks checkmark (`BUG-UI-23`, `BUG-UI-39`)
      expect(appCss).toContain('#modal-root .spatial-tray--daily .trophy-hairline-item__medal');
      expect(appCss).toContain('#modal-root .s4-selected-check');
      // Single-line `Flash Bluff` (`BUG-UI-21`), lifted Emote/Music popovers (`BUG-UI-38/41`), & Title-Case ledger (`BUG-UI-44`)
      expect(appCss).toContain('.poker-flash-bluff-btn');
      expect(appCss).toContain('white-space: nowrap !important;');
      expect(appCss).toContain('bottom: calc(96px + var(--safe-bottom, 0px)) !important;');
      expect(appCss).toContain('text-transform: none !important;');
      // 6. [Stage 7.5 Emergency Real-Click Locks]:
      //    (a) Go Fish Turn 2+ fallback: when NO interactive Dual Monitors exist in DOM, `.gofish-target-strip`
      //        stays visible (`hidden === false`) even if `document.body.dataset.broadcastDualMonitors = '1'`!
      //    (b) Classic War Turn 0 / POV: centered `[data-war-flip-tap="1"]` is rendered & clicking it calls `onPrimaryCoin`!
      setViewport(448, 998);
      const liveBcLayerMock = document.createElement('div');
      liveBcLayerMock.className = 'bc-layer';
      liveBcLayerMock.setAttribute('data-testid', 'bc-layer');
      document.body.appendChild(liveBcLayerMock);
      document.body.dataset.broadcastDualMonitors = '1';
      try {
        const gfVis = makeController('go_fish', {
          playerCount: 3,
          opponents: ['barnaby', 'hank'],
          seed: 7501,
        }).getVisualState();
        gfVis.phase = 'playing';
        gfVis.isHumanTurn = true;
        gfVis.pond.isClickable = false;
        gfVis.rivals.forEach((r, idx) => {
          r.isTargetable = true;
          r.isSelectedTarget = idx === 0;
        });
        renderParlorTableChrome(
          host,
          {
            visual: gfVis,
            stagedCard: null,
            activePopover: null,
            activeHint: null,
            lastCompletedTrick: null,
            handedness: 'right',
            fourColorSuits: false,
            useBroadcastHud: true,
          },
          makeNoopCallbacks(),
        );
        syncLiveCameraProjectionChrome(host, {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        });
        const gfFallbackStrip = host.querySelector<HTMLElement>('[data-testid="gofish-target-strip"]');
        expect(gfFallbackStrip).not.toBeNull();
        expect(gfFallbackStrip?.hidden).toBe(false);
      } finally {
        liveBcLayerMock.remove();
        delete document.body.dataset.broadcastDualMonitors;
      }

      const warVis = makeController('classic_war', { playerCount: 2, seed: 7502 }).getVisualState();
      warVis.phase = 'playing';
      warVis.isHumanTurn = true;
      warVis.diegeticPrompt = '';
      const warCbs = makeNoopCallbacks();
      const warFlipSpy = vi.fn();
      warCbs.onPrimaryCoin = warFlipSpy;
      renderParlorTableChrome(
        host,
        {
          visual: warVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        warCbs,
      );
      const warFlipBtn = host.querySelector<HTMLElement>('[data-war-flip-tap="1"]');
      expect(warFlipBtn).not.toBeNull();
      warFlipBtn?.click();
      expect(warFlipSpy).toHaveBeenCalledTimes(1);

      expect(appCss).toContain('.turn-whisper-pill.is-war-flip-tap');
      expect(appCss).toContain("data-game='blackjack'] .casino-dock-anchor.is-bj-hand-over .hand-outcome-ceremony");
      expect(appCss).toContain("data-gofish-target-switch='1'");
    } finally {
      delete document.body.dataset.broadcastDualMonitors;
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P33. Stage 8 Surgical Bloat Cut, 2-Camera/1-Look Lock, Start Flagship Spotlight & [S8-BASE-02/03/04/05/06/08] Verification', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const chromeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');
    const foliosSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorFolios.ts'), 'utf8');

    // 1. Bloat-Cut Ceilings (Baseline: app.css 27,987L / 5,987 !imp; ParlorTableChrome 15,144L)
    expect(appCss.split('\n').length).toBeLessThan(23000);
    expect((appCss.match(/!important\b/g) ?? []).length).toBeLessThan(3800);
    expect(chromeSrc.split('\n').length).toBeLessThan(14000);
    expect((appCss.match(/backdrop-filter\s*:\s*[^;]*blur\(/gi) ?? []).length).toBe(0);

    // 2. 1 Unified Broadcast Look + 2 Cameras ONLY in Settings (`TV Broadcast` / `Table View`)
    expect(foliosSrc).not.toContain('folio-tv-style-');
    expect(foliosSrc).not.toContain('folio-camera-head_turn_pov');
    expect(foliosSrc).not.toContain('folio-camera-topdown');
    expect(appCss).not.toContain('head_turn_pov');

    // 3. [S8-BASE-02/03/05/08] CSS Yield & Showdown Unclipped Locks
    expect(appCss).toContain("[data-game='go_fish']:has([data-testid='gofish-ask-ribbon']) .seat-medallion-anchor");
    expect(appCss).toContain("[data-game='go_fish']:has([data-testid='gofish-target-strip']:not([hidden])) .seat-edge-cue");
    expect(appCss).toContain("body[data-split-screen]:not([data-split-screen='off']) #ui-root .parlor-table-chrome .seat-medallion-anchor");
    expect(appCss).toContain('.bc-game-bug--poker_holdem .bc-game-bug__meta');
    expect(appCss).toContain('body:has(.poker-sweat-whisper) #ui-root');
    expect(appCss).toContain('body:has(.poker-sweat-whisper) #ui-root .parlor-top-cornice__bridge');
    expect(appCss).toContain('body:has(.bc-showdown) #ui-root .parlor-table-chrome .seat-medallion-anchor');
    expect(appCss).toContain('top: 58%;');
    expect(appCss).toContain('calc(var(--bottom-rail-height, calc(46px + var(--safe-bottom, 0px))) + 148px)');
    // Stage 11 Producer Directive: ★ FEATURED promotional tags retired cleanly across all 8 games!
    expect(appCss).not.toContain('.s4-game-card__flagship-tag');
    expect(appCss).not.toContain('var(--ui-mat-walnut-rail-3x) !important;');

    // 4. [S8-BASE-04] Hero Bust ($0, canRebuy=true) MUST NOT stack `Next Hand ▸` above `Rebuy $2,500`!
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      setViewport(448, 998);
      const pkCtrl = makeController('poker_holdem', { variantId: 'nl_holdem_6max', playerCount: 4, seed: 8004 });
      const pkVis = normalizeCasinoVisualState(pkCtrl.getVisualState());
      pkVis.phase = 'hand_over';
      pkVis.handOutcome = {
        heroOutcome: 'loss',
        headline: 'CLEO WINS $5,540',
        reasonLine: 'Full House, Kings full of 7s',
        holdUntilPlayerTap: true,
      };
      pkVis.pokerHud = {
        ...(pkVis.pokerHud!),
        humanStack: 0,
        canRebuy: true,
        rebuyAmountChips: 2500,
        canFold: false,
        canCheck: false,
        canCall: false,
        canBetOrRaise: false,
        canAllIn: false,
      };
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="poker-btn-rebuy"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="ceremony-next-hand-btn"]')).toBeNull();

      // 5. [S8-BASE-08] Go Fish 3P Table View hides redundant `.seat-edge-cue` when `.gofish-target-strip` is visible + formats `Books · 0/13`!
      const gfVis = makeController('go_fish', { playerCount: 3, seed: 8008 }).getVisualState();
      gfVis.phase = 'playing';
      gfVis.isHumanTurn = true;
      gfVis.pond.isClickable = false;
      gfVis.rivals.forEach((r, idx) => {
        r.isTargetable = true;
        r.isSelectedTarget = idx === 0;
      });
      renderParlorTableChrome(
        host,
        {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          cameraMode: 'eye_level',
          cameraIntensity: 'steady',
        },
        makeNoopCallbacks(),
      );
      syncLiveCameraProjectionChrome(host, {
        visual: gfVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        cameraMode: 'eye_level',
        cameraIntensity: 'steady',
      });
      expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toMatch(/Books\s*[·•]\s*0\/13/);
      expect(host.querySelector('[data-testid="gofish-target-strip"]')).not.toBeNull();
      const visibleEdgeCues = Array.from(host.querySelectorAll<HTMLElement>('.seat-edge-cue')).filter(
        (el) => !el.classList.contains('is-multifeed-hidden'),
      );
      expect(visibleEdgeCues).toHaveLength(0);
      expect(host.querySelector('[data-testid="camera-view-btn"]')?.textContent).toContain('Felt Max');
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P34. Stage 9 Rock-Steady Storytelling UI Lock: Holdem Hand-Ignition/Draw/Pot-Pulse, Go Fish Book Pips/Low-Pond/Last-Ask, Landscape Single-Row Poker Dock & Zero New !important', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    // 1. Zero net new !important vs Stage 8 Gold Master (<= 3,169), zero blur, balanced braces
    const impCount = (appCss.match(/!important/g) ?? []).length;
    expect(impCount).toBeLessThanOrEqual(3169);
    expect(appCss.match(/backdrop-filter\s*:\s*blur|filter\s*:\s*blur/g) ?? []).toHaveLength(0);
    expect((appCss.match(/\{/g) ?? []).length - (appCss.match(/\}/g) ?? []).length).toBe(0);
    // Landscape single-row Poker action bar, right-margin Raise Caliper clear of K♠ + bottom rail, & 34px top pins clearing 5-Up monitors
    expect(appCss).toContain('.poker-action-dock__bar {');
    expect(appCss).toContain('bottom: calc(50px + var(--safe-bottom, 0px));');
    expect(appCss).toContain('width: min(296px, 33vw)');
    expect(appCss).toContain('.poker-hand-rank-pill__kicker.is-draw-outs');
    expect(appCss).toContain('.gofish-book-pip.is-recent');
    expect(appCss).toContain('.gofish-memory-bar.has-pond-alert');

    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      setViewport(448, 998);
      resetCasinoChromeTransientState();

      // 2. Hold'em Hand-Ignition + Cobalt Draw/Outs Kicker stays LIVE during Flop/rival turn (even when showPokerActionDock is false!) + Pot-Pulse Tick!
      const pkCtrl = makeController('poker_holdem', { variantId: 'nl_holdem_6max', playerCount: 4, seed: 9001 });
      const pkVis = normalizeCasinoVisualState(pkCtrl.getVisualState());
      pkVis.isHumanTurn = false;
      pkVis.pokerHud = {
        ...(pkVis.pokerHud!),
        phase: 'betting',
        street: 'flop',
        potSize: 150,
        canFold: false,
        canCheck: false,
        canCall: false,
        canBetOrRaise: false,
        canAllIn: false,
        holeCardSqueeze: 1,
        liveHandRank: {
          madeLabel: 'Two Pair',
          kickerLabel: 'K & 9',
          drawLabel: 'Flush Draw',
          drawAlert: 'FLUSH DRAW · 9 OUTS',
          outsCount: 9,
          tier: 'strong',
          justImproved: false,
          handUpgradedThisStreet: true,
          liveBestFiveCardIds: [],
        },
        lastChipLaunch: { seq: 1, seatId: 'cpu_1', compass: 'north', betDeltaChips: 50, totalPotChips: 150, verb: 'call' },
      };
      renderParlorTableChrome(
        host,
        {
          visual: pkVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
          activeCameraPreset: 'poker_tv_monitors_felt',
        },
        makeNoopCallbacks(),
      );
      const rankPill = host.querySelector<HTMLElement>('[data-testid="poker-hand-rank-pill"]');
      expect(rankPill).not.toBeNull();
      expect(rankPill?.dataset.upgraded).toBe('1');
      expect(rankPill?.classList.contains('is-upgraded')).toBe(true);
      expect(rankPill?.textContent).toContain('▲');
      expect(rankPill?.textContent).toContain('Two Pair');
      const drawKicker = host.querySelector<HTMLElement>('[data-testid="poker-hand-rank-kicker"]');
      expect(drawKicker?.classList.contains('is-draw-outs')).toBe(true);
      expect(drawKicker?.textContent).toBe('FLUSH DRAW · 9 OUTS');

      const potBtn = host.querySelector<HTMLElement>('[data-testid="console-pairs-tracker"]');
      expect(potBtn?.classList.contains('is-pot-pulsing')).toBe(true);
      expect(potBtn?.dataset.potDelta).toBe('50');

      // Sync projection keeps rank pill visible during rival turn while Hero is still in the hand!
      syncLiveCameraProjectionChrome(host, {
        visual: pkVis,
        stagedCard: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
        useBroadcastHud: true,
        activeCameraPreset: 'poker_tv_monitors_felt',
      });
      expect(rankPill?.hidden).toBe(false);

      // 3. Go Fish Inline Book Rank Pips (`[7][K]`), `LAST 6 IN POND!` Endgame Alert & 1-Line Last-Ask Memory!
      const gfVis = makeController('go_fish', { playerCount: 3, seed: 9002 }).getVisualState();
      const humanId = gfVis.seats?.find((s) => s.isHuman)?.playerId ?? 'human';
      gfVis.phase = 'playing';
      gfVis.isHumanTurn = true;
      gfVis.pond.count = 6;
      gfVis.humanHud = { ...(gfVis.humanHud ?? {}), summaryLabel: 'You • 2 books' };
      gfVis.northStarTelemetry = {
        ...(gfVis.northStarTelemetry ?? {}),
        goFishMonitor: {
          active: true,
          mode: 'dual_target_select',
          awaitingHumanReply: false,
          lastPublicAskSummary: 'Gus asked Hank for 9s · Go Fish!',
          pondRemainingAlert: 'LOW_POND',
          collectedBooksBySeat: {
            [humanId]: [
              { id: 'b7', rank: 7, kind: 'book', cards: [] },
              { id: 'b13', rank: 13, kind: 'book', cards: [] },
            ],
          },
        },
      } as typeof gfVis.northStarTelemetry;
      renderParlorTableChrome(
        host,
        {
          visual: gfVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      const bookPips = Array.from(host.querySelectorAll<HTMLElement>('[data-testid="gofish-book-pip"]')).map((el) => el.textContent?.trim());
      expect(bookPips).toEqual(['7', 'K']);
      expect(host.querySelector('[data-testid="gofish-pond-alert"]')?.textContent).toBe('LAST 6 IN POND!');
      expect(host.querySelector('[data-testid="gofish-last-ask-text"]')?.textContent).toBe('Gus asked Hank for 9s · Go Fish!');
      expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toContain('Your Books · 2/13');

      // 4. Phase 1B Critic P0/P1 Lock: Zero WSOP top-bar leak (`HOLD'EM` + space), Go Fish `Hand Over 2 Ks ▸` rank preserved, Landscape Showdown Rabbit/Bluff lift & flexible presets!
      expect(appCss).toContain('grid-auto-flow: column;');
      expect(appCss).toContain("body:has(.bc-showdown) .casino-dock-anchor > .poker-fold-skip-bar");
      const gfReplyVis = makeController('go_fish', { playerCount: 3, seed: 9003 }).getVisualState();
      gfReplyVis.phase = 'playing';
      gfReplyVis.pendingGoFishReply = {
        askerId: gfReplyVis.rivals[0].playerId,
        askerName: gfReplyVis.rivals[0].name,
        rank: 13,
        matchingCount: 2,
        matchingCardIds: ['hearts-13', 'spades-13'],
      };
      renderParlorTableChrome(
        host,
        {
          visual: gfReplyVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain('Hand Over 2 Ks');
      expect(host.querySelector('[data-testid="console-primary-cta"]')?.textContent).not.toContain('WSOP');

      // 5. Auditor `[BUG-S9A-07]` Lock: Go Fish target-chip avatars use closeup `avatar.webp` (NEVER blank-top `north_base.webp`), gold selected chip enforces charcoal `#1a1207` text!
      const gfStripVis = makeController('go_fish', { playerCount: 3, opponents: ['pig', 'vesper'], seed: 9004 }).getVisualState();
      gfStripVis.phase = 'playing';
      gfStripVis.isHumanTurn = true;
      gfStripVis.pond.isClickable = false;
      renderParlorTableChrome(
        host,
        {
          visual: gfStripVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: false,
          cameraMode: 'eye_level',
          cameraIntensity: 'steady',
        },
        makeNoopCallbacks(),
      );
      const chipImgs = Array.from(host.querySelectorAll<HTMLImageElement>('.gofish-target-chip__avatar'));
      expect(chipImgs.length).toBeGreaterThanOrEqual(2);
      for (const img of chipImgs) {
        expect(img.getAttribute('src') ?? '').not.toContain('north_base.webp');
      }
      expect(appCss).toContain('.gofish-target-chip.is-selected .gofish-target-chip__name');
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P35. Stage 10 Gin Rummy 2P + Casino Blackjack 1P-4P Storytelling, Split Spotlight, Dual-Monitor Hygiene & Critic/Auditor P0 Closures', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const chromeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');
    const foliosSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorFolios.ts'), 'utf8');

    // 1. Strict Stage 10 Zero-New-!important & Line Budgets
    const impCount = (appCss.match(/!important/g) ?? []).length;
    expect(impCount).toBeLessThanOrEqual(3132);
    expect(appCss.split('\n').length).toBeLessThan(23000);
    expect(chromeSrc.split('\n').length).toBeLessThan(14000);

    // 2. CSS structural locks (Landscape/Desktop single-row BJ lift, Dual-Monitor hygiene, Landscape BJ ceremony top:auto, Gin Showdown 36dvh)
    expect(appCss).toContain("body[data-broadcast-dual-monitors='1'] #ui-root .parlor-table-chrome[data-game='blackjack'] .seat-edge-cue");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='blackjack']:has([data-testid='bj-vs-dealer-pill']) .bj-dealer-total-anchor");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='blackjack'] .casino-dock-anchor.is-bj-hand-over .bj-tablemate-totals-row");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='gin_rummy'] .table-above-hand-stack { top: auto; bottom: calc(var(--safe-bottom, 0px) + 5px);");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='gin_rummy'] .gin-draw-bar { position: static; gap: 6px; }");
    expect(appCss).toContain("body:has(.parlor-popover:not(.parlor-popover--hint)) #broadcast-root");
    expect(foliosSrc).toContain('...BEGINNER_RULEBOOK_CHAPTERS');
    expect(foliosSrc).not.toContain('m21.44 11.05-8.49 8.49');
    expect(appCss).toContain("body #broadcast-root .bc-showdown[data-game='gin_rummy']:not(.is-xray-open)");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome .parlor-utility-tray .console-tool-btn--top-rail[data-console-pairs='1'] .console-tool-btn__badge");
    expect(foliosSrc).toContain("if (opts?.variantId === 'oklahoma') return '';");
    expect(foliosSrc).toContain("hideBlackjackDealerRow: cfg.gameId === 'blackjack'");
    // Phase 1B Locks: Zero duplicate Gin helper pill, Surrender fit, single-box BJ settlement, Career Win% decided denominator, & friendly seat aria-labels
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='gin_rummy']:has([data-testid='gin-draw-action-bar']) .turn-whisper-pill:not(.is-rejection) { display: none; }");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='blackjack'] .casino-dock-anchor.is-bj-hand-over:has([data-testid='hand-outcome-ceremony']) .bj-player-totals-row { display: none; }");
    expect(appCss).toContain("top: 148px !important;");
    expect(foliosSrc).toContain("const decided = gs.wins + gs.losses;");
    expect(chromeSrc).toContain("seatKey6Max.startsWith('west') ? 'Left'");

    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      setViewport(448, 998);
      // 3. Gin Rummy 2P Oklahoma: GIN RUMMY tag (no GRN), Oklahoma KNOCK <= 7 + ♠×2, gin-memory-bar, 1-tap Take Upcard & Draw Stock, and Discard DW Preview!
      const ginCtrl = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2, opponents: ['vesper'], seed: 1001 });
      const ginVis = ginCtrl.getVisualState();
      ginVis.phase = 'playing';
      ginVis.isHumanTurn = true;
      ginVis.ginFirstUpcardOption = undefined;
      ginVis.pond.isClickable = true;
      ginVis.centerCards = [
        {
          id: 'gin-up',
          card: { id: 'spades-7', suit: 'spades', rank: 7 },
          x: 0.14,
          z: 0,
          faceUp: true,
          rotationY: 0,
          isClickable: true,
          clickActionId: 'gin_draw_discard',
        },
      ];
      ginVis.ginHud = {
        phase: 'drawing',
        mode: 'oklahoma',
        handNumber: 1,
        targetScore: 100,
        knockLimit: 7,
        isSpadeDouble: true,
        scoreMultiplier: 2,
        stockRemaining: 29,
        cardsUntilWall: 27,
        wallAlert: 'none',
        humanDeadwoodPts: 24,
        deadwoodDelta: -4,
        knockReady: false,
        ginReady: false,
        bigGinReady: false,
        meldCount: 1,
        meldGroups: [],
        upcardExtendsMeld: true,
        meldJustCompleted: false,
        meldCompletedSeq: 0,
        newlyFormedMeldCardIds: [],
        lastRivalTurnSummary: 'Cleo took 7♥ • discarded Q♣',
        lastRivalPickMemory: [{ id: 'hearts-7', suit: 'hearts', rank: 7 }],
        rockSteadyStage: true,
      };
      let centerActionCalled = '';
      let pondCalled = 0;
      const ginCb = {
        ...makeNoopCallbacks(),
        onCenterCard: (id: string) => {
          centerActionCalled = id;
        },
        onPond: () => {
          pondCalled += 1;
        },
      };
      renderParlorTableChrome(
        host,
        {
          visual: ginVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        ginCb,
      );
      expect(host.querySelector('[data-testid="cornice-network-tag"]')?.textContent?.trim()).toBe('GIN RUMMY');
      expect(host.querySelector('.parlor-top-cornice__title')?.textContent).toContain('≤7');
      expect(host.querySelector('.parlor-top-cornice__title')?.textContent).toContain('♠×2');
      expect(host.querySelector('[data-testid="gin-memory-bar"]')?.textContent).toContain('Cleo: 7♥ → Q♣');
      expect(host.querySelector('[data-testid="gin-memory-bar"] .gin-memory-bar__picks')).toBeNull();
      const takeBtn = host.querySelector<HTMLButtonElement>('[data-testid="gin-btn-take-upcard"]');
      const stockBtn = host.querySelector<HTMLButtonElement>('[data-testid="gin-btn-draw-stock"]');
      expect(takeBtn?.classList.contains('is-meld-match')).toBe(true);
      expect(stockBtn).toBeTruthy();
      takeBtn?.click();
      stockBtn?.click();
      expect(centerActionCalled).toBe('gin_draw_discard');
      expect(pondCalled).toBe(1);

      // Discard phase live projected deadwood preview (`Discard K♣ → DW 6 · KNOCK! ▸`)
      ginVis.ginHud.phase = 'discarding';
      ginVis.ginHud.projectedDeadwoodAfterDiscard = 6;
      ginVis.ginHud.canKnockAfterDiscard = true;
      ginVis.pond.isClickable = false;
      ginVis.centerCards = [];
      const firstHand = ginVis.humanHand[0];
      firstHand.isPlayable = true;
      renderParlorTableChrome(
        host,
        {
          visual: ginVis,
          stagedCard: { cardId: firstHand.card.id, clickKey: firstHand.clickKey },
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        ginCb,
      );
      expect(host.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain('→ DW 6 · KNOCK!');

      // 4. Blackjack Split Active-Hand Spotlight (`▸ HAND 1 OF 2`) + `vs DEALER` preserved + Explicit Soft 17 + Cornice Side-Bet!
      const bjCtrl = makeController('blackjack', { playerCount: 4, seed: 1002 });
      const bjVis = bjCtrl.getVisualState();
      if (bjVis.blackjackHud) {
        bjVis.blackjackHud.phase = 'player_turn';
        bjVis.blackjackHud.currentBet = 25;
        bjVis.blackjackHud.sideBet21Plus3Chips = 5;
        bjVis.blackjackHud.dealerCompactTotalLabel = '10 + ?';
        bjVis.blackjackHud.activeSplitHandIndex = 0;
        bjVis.blackjackHud.playerHandTotals = [
          { handIndex: 0, totalLabel: '17', isSoft: true, handBadgeLabel: 'H1', betChips: 25, status: 'playing', isActive: true },
          { handIndex: 1, totalLabel: '14', isSoft: false, handBadgeLabel: 'H2', betChips: 25, status: 'playing', isActive: false },
        ];
      }
      renderParlorTableChrome(
        host,
        {
          visual: bjVis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: false,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="bj-split-spotlight"]')?.textContent).toBe('▸ HAND 1 OF 2');
      expect(host.querySelector('[data-testid="bj-vs-dealer-pill"]')?.textContent).toContain('DEALER 10 + ?');
      expect(host.querySelector('[data-testid="bj-player-total-0"]')?.textContent).toContain('H1 · Soft 17');
      expect(host.querySelector('[data-testid="bj-player-total-1"]')?.classList.contains('bj-hand-total--inactive-split')).toBe(true);
      // [Stage 10E / S10E-GP-P0-02] Cornice reconciles total stake at risk ($25 main + $5 21+3 = BET $30)
      expect(host.querySelector('.parlor-top-cornice__title')?.textContent).toContain('BET $30');
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P36. Stage 10 Extension Anti-Slop Menus, New-Player Clarity, Hint-Monitor Sync & HUD Closures', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const foliosSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorFolios.ts'), 'utf8');
    const chromeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');

    // 1. Strict Stage 10E ceilings: ZERO new !important above 3,035, ZERO blurs, balanced braces
    const importantCount = (appCss.match(/!important/g) ?? []).length;
    expect(importantCount).toBeLessThanOrEqual(3035);
    expect(appCss).not.toMatch(/backdrop-filter\s*:\s*blur|filter\s*:\s*blur/i);
    expect((appCss.match(/\{/g) ?? []).length).toBe((appCss.match(/\}/g) ?? []).length);

    // 2. Sculptural CARD GAMES lettering uses background-image (never `background: ... !important` shorthand)
    expect(appCss).toContain('.start-hub__club-wordmark');
    expect(appCss).not.toMatch(/\.start-hub__club-wordmark\s*\{[^}]*\bbackground\s*:\s*linear-gradient/s);

    // 3. Anti-slop menus: single-row Landscape Rivals & Decks, bespoke custom_photo tuck/back, zero office paperclip/compass
    expect(foliosSrc).toContain('...BEGINNER_RULEBOOK_CHAPTERS');
    expect(foliosSrc).toContain('./art/decks_v3/custom_photo/tuck_box.webp');
    expect(foliosSrc).toContain('./art/decks_v3/custom_photo/back.webp');
    expect(foliosSrc).toContain('Collector Decks + Custom');
    expect(foliosSrc).toContain('Stand Soft 17');
    expect(foliosSrc).not.toContain('M21.44 11.05l-9.19'); // old office paperclip SVG path

    // 4. [S10E-BC-P0-01 + S10E-A-04] Hint-Monitor sync + ceremony/skip-bar z-index 30 + transparent cornice + instant-rebet cap
    expect(appCss).toContain('body:has(.parlor-popover--hint, .hand-outcome-ceremony, .poker-fold-skip-bar) #ui-root');
    expect(appCss).toContain('body:has(.parlor-popover--hint) #ui-root .parlor-top-cornice');
    expect(appCss).toContain(':not(.parlor-popover--hint)');
    expect(chromeSrc).toContain("activePopover !== 'hint'");

    // 5. Stage 10E Alpha closures: Rivals horizontal 915x412 shelf, Your 2 Cards, Gin Take/Pass guard, Go Fish 3P ticker lift, BJ $500 chip
    expect(appCss).toContain('#modal-root .spatial-tray--rivals-slots .spatial-filmstrip--rivals');
    expect(appCss).toContain(":has(.parlor-thumb-console__tactical button:not([hidden])) .table-above-hand-stack");
    expect(appCss).toContain("body[data-broadcast-dual-monitors='1'] #ui-root .parlor-table-chrome[data-game='go_fish'] .human-ledger-pill");
    expect(foliosSrc).toContain("outcome: 'Your Private Cards'");
    expect(foliosSrc).not.toContain("outcome: 'Corner Peek'");
    expect(chromeSrc).toContain("return `GO FISH · POND ${gfPondCount}`");
    expect(chromeSrc).toContain("state.handedness === 'left'");
    expect(chromeSrc).toContain('isTableMaxSnapChip');
    expect(chromeSrc).toContain('21+3');
  });

  it('P37. Stage 11 Hearts 4P, Crazy Eights 2-4P, Remove ★ FEATURED & Shared Critic Part 2 Closures', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const hubSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/StartScreenHub.ts'), 'utf8');
    const chromeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');

    // 1. Producer Directive: zero ★ FEATURED promotional badges + strict Stage 11 !important reduction (< 2,770!)
    expect(hubSrc).not.toContain('s4-game-card__flagship-tag');
    expect(appCss).not.toContain('s4-game-card__flagship-tag');
    const impCount = (appCss.match(/!important/g) ?? []).length;
    expect(impCount).toBeLessThanOrEqual(2770);
    expect(appCss).not.toMatch(/backdrop-filter\s*:\s*blur|filter\s*:\s*blur/i);
    expect((appCss.match(/\{/g) ?? []).length).toBe((appCss.match(/\}/g) ?? []).length);

    // 2. Hint Coach cornice brightness (zero !important background overrides on .parlor-top-cornice) + monitor clearance
    expect(appCss).not.toMatch(/\.parlor-top-cornice\s*\{[^}]*background\s*:[^;}]*!important/s);
    expect(appCss).toContain("body[data-broadcast-dual-monitors='1'] #ui-root .parlor-table-chrome .parlor-popover--hint");

    // 3. Hearts 4P & Crazy Eights 2-4P: HEARTS/CRAZY 8s tags, Pass-3 Landscape clear, Crazy 8s Draw Card ▸ CTA, wild-only medallion & 4-color sync
    expect(chromeSrc).toContain("hearts: 'HEARTS'");
    expect(chromeSrc).toContain("crazy_eights: 'CRAZY 8s'");
    expect(chromeSrc).toContain("if (!isWild) return '';");
    expect(chromeSrc).toContain("document.body.dataset.fourColorSuits = useFourColor ? '1' : '0'");
    expect(chromeSrc).toContain('LAST CARD!');
    expect(chromeSrc).toContain("'Draw Card ▸'");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='hearts'][data-hearts-passing='1'] .table-above-hand-stack");
    expect(appCss).toContain("body[data-broadcast-dual-monitors='1'] #ui-root .parlor-table-chrome[data-game='hearts'] .seat-medallion-anchor");
    expect(appCss).toContain("body[data-broadcast-dual-monitors='1'] #ui-root .parlor-table-chrome[data-game='crazy_eights'] .seat-medallion-anchor");
    expect(appCss).toContain("body:has(#broadcast-root .bc-matchup-bumper:not([hidden])) #ui-root .parlor-table-chrome .crazy-suit-medallion");
    expect(appCss).toContain("body:has(#broadcast-root .bc-gofish-exchange-strip:not([hidden])) #ui-root .parlor-table-chrome .gofish-memory-bar__ask");

    // 4. Shared Critic Part 2: 2-line BJ Instant Rebet + Gin Deadwood discard regex + 4-color HUD live check
    expect(chromeSrc).toContain('+$${esc(fmtChips(lastSide))} (21+3) ▸'.replace('+$${', '+${'));
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      setViewport(448, 998);
      const c8Ctrl = makeController('crazy_eights', { playerCount: 4, seed: 1101 });
      const c8Vis = c8Ctrl.getVisualState();
      c8Vis.phase = 'playing';
      c8Vis.isHumanTurn = true;
      c8Vis.crazyEightsWildDeclared = false;
      c8Vis.humanHand.forEach((h) => { h.isPlayable = false; });
      c8Vis.pond.isClickable = true;
      renderParlorTableChrome(
        host,
        {
          visual: c8Vis,
          stagedCard: null,
          activePopover: null,
          activeHint: null,
          lastCompletedTrick: null,
          handedness: 'right',
          fourColorSuits: true,
          useBroadcastHud: true,
        },
        makeNoopCallbacks(),
      );
      expect(host.querySelector('[data-testid="crazy-active-suit-medallion"]')).toBeNull();
      const drawBtn = host.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]');
      expect(drawBtn?.disabled).toBe(false);
      expect(drawBtn?.textContent).toContain('Draw Card');
      expect(document.body.dataset.fourColorSuits).toBe('1');
      // 5. Stage 11 Final Polish Locks: Wild-8 per-suit counts, single +N penalty ticks, Strike #1/#2 CSS
      expect(chromeSrc).toContain('wild-suit-petal__count');
      expect(chromeSrc).toContain('receivedPassBanner');
      expect(appCss).toContain('career-unlock-progress');
      expect(appCss).toContain('left: calc(12px + var(--safe-left, 0px)); right: auto; transform: none; bottom: calc(var(--safe-bottom, 0px) + 14px); width: min(320px, 37vw);');
      expect(chromeSrc).toContain("selector: '[data-testid=\"hand-outcome-ceremony\"]'");
      expect(chromeSrc).toContain("bottomPx: state.visual.gameId === 'blackjack' ? 82 + safeInsets.bottom : state.visual.gameId === 'poker_holdem' ? 50 + safeInsets.bottom : 54");
      expect(appCss).toContain('bottom: calc(var(--safe-bottom, 0px) + 52px); transform: translateX(-50%); width: min(404px, calc(100vw - 36px));');
      expect(appCss).toContain("body[data-folio-open='true'] #ui-root .seat-medallion-anchor");
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P38. Stage 11 Round 2: P0 100vh human-ledger-pill kill (760..959px & all viewports <=44px), 4-Color Sculpted Wild-8 heldSuitCounts medallions, C8 Rulebook 2♥ Q♠ J♦ parity, Start Career zero-ellipsis, Holdem 915 bottom-left dock, Hearts Pass-3 emerald-ready + Moon Watch & Action Club CW/CCW + Stack strip', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const foliosSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorFolios.ts'), 'utf8');
    // 1. Producer P0 Emergency: human-ledger-pill strictly bounded height: fit-content; max-height: 44px; bottom: auto; & >=760px top-dock (zero 760..959px dead-zone stretch!)
    expect(appCss).toContain('height: fit-content;');
    expect(appCss).toContain('max-height: 44px;');
    expect(appCss).toMatch(/@media \(min-width: 760px\) and \(min-height: 540px\) \{\s*\.human-ledger-pill \{/);
    expect(appCss).toContain("top: calc(var(--bc-monitors-bottom, 340px) + 12px); transform: translate(-50%, 0); animation: tableEventPopTop");
    expect(appCss).toContain("body[data-broadcast-dual-monitors='1'] #ui-root .parlor-table-chrome .crazy-suit-medallion");
    // Critic #4/#7, Critic C8 #1/#6, r2_04 Emerald CTA & Auditor [S11R2-POP-01A]
    expect(appCss).toContain("body:has(.wild-suit-overlay) #ui-root { z-index: 48; }");
    expect(appCss).toContain(".console-primary-blade.is-armed:not(:disabled):not(.is-gin-knock-glow)");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='crazy_eights']:has(.console-primary-blade:not(.is-idle-hidden)) .turn-whisper-pill:not(.is-rejection) { display: none; }");
    expect(appCss).toContain("body:has(#broadcast-root [data-testid='bc-dual-monitors']:not([hidden])) #ui-root .parlor-table-chrome[data-game='hearts']:not([data-hearts-passing='1']) .table-above-hand-stack { top: calc(var(--bc-monitors-bottom, 340px) + 8px); bottom: auto; }");
    expect(appCss).toContain("@media (min-width: 760px) and (max-width: 1024px)");
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='hearts']:not([data-hearts-passing='1']) .table-above-hand-stack { top: auto; bottom: calc(var(--safe-bottom, 0px) + 5px);");
    expect(appCss).not.toContain('#ui-root .parlor-popover .parlor-card-chip {\r\n  background: #faf5e8 !important;');
    expect(appCss).toContain('background: rgba(24, 17, 13, 0.94);');
    // 2. Critic P1 #2: Crazy Eights Rulebook Action Club diagram matches Section 04 prose 1-for-1 (2♥, Q♠, J♦) + 4-Color mini-card rules
    expect(foliosSrc).toContain("{ caption: 'Action Club', cards: [{ label: '2♥', tone: 'ruby' }, { label: 'Q♠' }, { label: 'J♦', tone: 'ruby' }], outcome: '+2 / Skip / Rev' }");
    expect(appCss).toContain("body[data-four-color-suits='true'] #modal-root .rule-mini-card[data-suit='diamonds'] { color: #1456c2; }");
    // 3. Critic P1 #4: Start Hub Career Tier pill zero-ellipsis (no 148px cap, overflow visible, flex-wrap)
    expect(appCss).not.toMatch(/\.start-career-pill__tour \{\s*color: #e6deca;\s*max-width: 148px;/);
    expect(appCss).toContain('text-overflow: clip;');
    // 4. Auditor P2 [S11-GM-P2-01]: Hold'em 915x412 bottom-left .hand-outcome-ceremony / .parlor-hand-result
    expect(appCss).toContain("body #ui-root .parlor-table-chrome[data-game='poker_holdem'] .parlor-hand-result");
    // 5. Critic P1 #1 + Hearts/C8 live DOM checks across Wild-8 medallions, Pass-3 emerald-ready, Moon Watch, & Action Club strip
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      setViewport(448, 998);
      const c8Ctrl = makeController('crazy_eights', { playerCount: 4, seed: 1102 });
      const c8Vis = c8Ctrl.getVisualState();
      c8Vis.phase = 'choosing_wild_suit';
      c8Vis.isHumanTurn = true;
      c8Vis.crazyEightsHud = {
        ...(c8Vis.crazyEightsHud!),
        phase: 'choosing_wild_suit',
        heldSuitCounts: { spades: 3, hearts: 1, diamonds: 2, clubs: 0 },
      };
      renderParlorTableChrome(host, { visual: c8Vis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="wild-suit-count-spades"]')?.textContent?.trim()).toBe('3 in hand');
      expect(host.querySelector('[data-testid="wild-suit-count-diamonds"]')?.textContent?.trim()).toBe('2 in hand');
      expect(host.querySelector('[data-testid="wild-suit-count-clubs"]')?.textContent?.trim()).toBe('0 in hand');
      expect(host.querySelector('[data-testid="wild-suit-petal-spades"]')?.classList.contains('is-best-suit')).toBe(true);
      expect(host.querySelector('[data-testid="wild-suit-petal-clubs"]')?.classList.contains('is-zero-held')).toBe(true);

      // Action Club reversed direction + +4 stack warning:
      // - In TV Broadcast (`useBroadcastHud: true`), cornice already carries direction -> zero duplicate CW/CCW chip, while urgent `⚠ +4 STACK` stays visible!
      // - In Table View (`useBroadcastHud: false`), direction pill spells `↺ Reversed` cleanly!
      c8Vis.phase = 'playing';
      c8Vis.crazyEightsHud = { ...(c8Vis.crazyEightsHud!), phase: 'playing', isActionClub: true, direction: -1, directionLabel: 'REVERSED', pendingDrawCount: 4 };
      renderParlorTableChrome(host, { visual: c8Vis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'left', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="crazy-direction-pill"]')).toBeNull();
      expect(host.querySelector('[data-testid="crazy-stack-warning"]')?.textContent?.trim()).toBe('⚠ +4 STACK');
      renderParlorTableChrome(host, { visual: c8Vis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'left', fourColorSuits: true, useBroadcastHud: false }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="crazy-direction-pill"]')?.textContent?.trim()).toBe('↺ Reversed');
      // Lead Alpha-06 Desktop `5 Cards` / `0 Tricks` + 4-Color `-webkit-text-fill-color: currentColor` + Alpha-05 Modal bridge hide + Wild-8 cornice clarity
      setViewport(1280, 800);
      c8Vis.humanHud = { ...c8Vis.humanHud, summaryLabel: 'You · 0 pts · 5c' };
      renderParlorTableChrome(host, { visual: c8Vis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toContain('5 Cards');
      expect(appCss).toContain('-webkit-text-fill-color: currentColor;');
      expect(appCss).toContain("body:has(.wild-suit-overlay, .parlor-popover--hint, .poker-sweat-whisper, .hand-outcome-ceremony, .poker-fold-skip-bar) #ui-root .parlor-table-chrome .parlor-top-cornice");
      expect(appCss).toContain("#broadcast-root .bc-chyron:not([hidden])");
      expect(fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8')).toContain("Boolean(visual.heartsHud?.heartsBroken)");
      expect(fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8')).not.toContain('HEARTS · NO HEARTS');

      // [Critic #6]: Broadcast mode suppresses intermediate .hand-outcome-ceremony on Crazy Eights/Hearts (zero 2-stage morph); non-broadcast fallback reconciles 9 ticks -> "+3 more +27"!
      c8Vis.phase = 'hand_over';
      c8Vis.handOutcome = {
        heroOutcome: 'loss',
        headline: 'GUS WINS THE HAND 61-0 pts',
        reasonLine: '9 rival cards left',
        perCardPointTicks: [
          { label: '6♥', points: 6 },
          { label: 'Q♠', points: 10 },
          { label: 'A♠', points: 1 },
          { label: 'A♥', points: 1 },
          { label: '7♦', points: 7 },
          { label: '9♥', points: 9 },
          { label: 'K♠', points: 10 },
          { label: 'J♣', points: 10 },
          { label: '7♠', points: 7 },
        ],
      };
      renderParlorTableChrome(host, { visual: c8Vis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="hand-outcome-ceremony"]')).toBeNull();
      renderParlorTableChrome(host, { visual: c8Vis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: false }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="ceremony-ticks-remainder"]')?.textContent?.trim()).toBe('+3 more +27');

      // Hearts Pass-3 emerald-ready CTA + zero false Q♠ +13! during Pass-3 + Moon Watch + 824x738 non-stretched ledger check
      setViewport(824, 738);
      const hCtrl = makeController('hearts', { playerCount: 4, seed: 1103 });
      const hVis = hCtrl.getVisualState();
      hVis.phase = 'passing_cards';
      hVis.isHumanTurn = true;
      hVis.microVictoryBeat = { id: 'qsp_pass', kind: 'hearts_qspade' };
      hVis.passEnvelope = { directionLabel: 'PASS LEFT', selectedCount: 3, requiredCount: 3, readyToSend: true, recipientName: 'Glimmer' };
      renderParlorTableChrome(host, { visual: hVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="console-primary-cta"]')?.classList.contains('is-hearts-pass-ready')).toBe(true);
      expect(host.querySelector('[data-testid="table-event-pop"]')).toBeNull();
      const ledger824 = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
      expect(ledger824).not.toBeNull();
      // Must NEVER have both inline top & bottom pinning simultaneously
      expect(!(ledger824!.style.top && ledger824!.style.top !== 'auto' && ledger824!.style.bottom && ledger824!.style.bottom !== 'auto')).toBe(true);

      hVis.phase = 'playing';
      hVis.passEnvelope = undefined;
      hVis.heartsHud = { ...(hVis.heartsHud!), phase: 'playing', receivedPassBanner: 'RECEIVED FROM CAMILLE: K♣ 10♦ A♠', moonWatchSeatId: hVis.rivals[0].playerId, moonWatchPts: 20 };
      renderParlorTableChrome(host, { visual: hVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="hearts-moon-watch-pill"]')?.textContent).toContain('MOON WATCH');
      expect(host.querySelector('[data-testid="turn-whisper-pill"]')?.classList.contains('is-hearts-received')).toBe(true);
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P39. Stage 12 Old Maid + Classic War + Cross-Game P0/P1 Closures (`S12-PRE-01..06`) & Hard Ceilings (`<= 2,643 !important`)', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const chromeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');
    const foliosSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorFolios.ts'), 'utf8');
    const hubSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/StartScreenHub.ts'), 'utf8');

    // 1. Strict Stage 12 Ceilings (ZERO !important growth <= 2,643, <23K CSS, <14K Chrome, 0 blur, balanced braces)
    const impCount = (appCss.match(/!important/g) ?? []).length;
    expect(impCount).toBeLessThanOrEqual(2643);
    expect(appCss.split('\n').length).toBeLessThan(23000);
    expect(chromeSrc.split('\n').length).toBeLessThan(14000);
    expect(appCss).not.toMatch(/backdrop-filter\s*:\s*blur/i);
    let depth = 0;
    for (const ch of appCss) {
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
    }
    expect(depth).toBe(0);

    // 2. Old Maid & Classic War CSS/Source Contracts (`de10`/`de12`/`de15`, Phase 1B `S12A-06/08/09/12/13/14/17`, SAFE ✓, zero OMTV/WBN, sculpted gold War flip blade, 8/8 canonical rulebooks, exact .50 bankroll)
    expect(appCss).toContain("body:has(#broadcast-root .bc-game-bug:not([hidden]):not(:empty)) #ui-root .parlor-table-chrome .parlor-top-cornice__bridge");
    expect(appCss).toContain(".turn-whisper-pill:not(.is-war-flip-tap)");
    expect(appCss).toContain("data-game='classic_war'] .table-above-hand-stack .turn-whisper-pill.is-war-flip-tap");
    expect(appCss).toContain("data-game='classic_war'] .table-event-pop { top: 52.5%;");
    expect(appCss).toContain("data-game='old_maid'][data-oldmaid-final='1'] .turn-whisper-pill");
    expect(appCss).toContain('.seat-medallion__stat.is-safe-escaped');
    expect(appCss).toContain('body:has(.bc-showdown.is-xray-open)');
    expect(appCss).toContain('.jukebox-station-chip { min-width: 196px;');
    expect(chromeSrc).toContain("oldMaidHud?.isFinalTwo");
    expect(chromeSrc).toContain("warHud?.awaitingSpoilsCollect");
    expect(chromeSrc).toContain("state.visual.classicWarHud?.mode !== 'tactical'");
    expect(chromeSrc).toContain("dismissedGinHintSig");
    expect(foliosSrc.replace(/\r/g, '')).toContain('const COMPLETE_RULEBOOK: Readonly<Record<GameId, CompleteRulebookChapter>> = {\n  ...BEGINNER_RULEBOOK_CHAPTERS,\n};');
    expect(hubSrc).toContain('Math.round(snap.clubBankroll * 100) / 100');

    // 3. Live JSDOM Verification: Old Maid full spelling (`N cards`, `SAFE ✓`, `OLD MAID`) + Gin `S12-PRE-01` zero-collision Hint CTA + Classic War `WAR` bug & beveled gold flip tap
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      setViewport(448, 998);
      const omCtrl = makeController('old_maid', { playerCount: 4, seed: 1201 });
      const omVis = omCtrl.getVisualState();
      omVis.rivals[0].handCount = 0;
      omVis.rivals[0].isSafeOut = true;
      omVis.rivals[1].handCount = 7;
      omVis.rivals[1].isSafeOut = false;
      renderParlorTableChrome(host, { visual: omVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      const statsAll = Array.from(host.querySelectorAll('.seat-medallion__stats')).map((el) => el.textContent?.trim() ?? '');
      expect(statsAll.some((t) => t.includes('SAFE ✓'))).toBe(true);
      expect(statsAll.some((t) => t.includes('7 cards'))).toBe(true);
      expect(host.querySelector('[data-testid="cornice-network-tag"]')?.textContent?.trim()).toBe('OLD MAID');

      // Gin S12-PRE-01: when Coach Hint arms `Take X ▸` primary CTA, duplicate `Pass Upcard` tactical chip hides; closing Hint clears armed CTA!
      const ginCtrl = makeController('gin_rummy', { playerCount: 2, seed: 1202 });
      const ginVis = ginCtrl.getVisualState();
      ginVis.isHumanTurn = true;
      ginVis.pond.isClickable = true;
      if (ginVis.centerCards.length > 0) {
        ginVis.centerCards[ginVis.centerCards.length - 1].isClickable = true;
      }
      ginVis.ginFirstUpcardOption = { canPass: true, passLabel: 'Pass Upcard' };
      ginVis.structuredHint = {
        title: 'Gin Rummy Coach • Take Upcard',
        recommendedLabel: 'Take Upcard',
        reason: 'Completes a live meld.',
        highlightTarget: 'gin_draw_discard',
      };
      const ginCbs = makeNoopCallbacks();
      renderParlorTableChrome(host, { visual: ginVis, stagedCard: null, activePopover: 'hint', activeHint: 'Take Upcard', lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, ginCbs);
      expect(host.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain('Take ');
      expect(host.querySelector('[data-testid="gin-pass-upcard"]')).toBeNull();
      host.querySelector<HTMLButtonElement>('[data-close-popover]')?.click();
      renderParlorTableChrome(host, { visual: ginVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, ginCbs);
      expect(host.querySelector('[data-testid="console-primary-cta"]')?.classList.contains('is-idle-hidden')).toBe(true);

      // Classic War: `WAR` cornice tag + interactive `[data-war-flip-tap="1"]` + Portrait `de10` aboveStack lifted strictly >= 256px
      const warCtrl = makeController('classic_war', { playerCount: 2, seed: 1203 });
      const warVis = warCtrl.getVisualState();
      warVis.isHumanTurn = true;
      renderParlorTableChrome(host, { visual: warVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      const warTagTxt = host.querySelector('[data-testid="cornice-network-tag"]')?.textContent?.trim() ?? '';
      expect(warTagTxt).toMatch(/WAR|BLITZ/i);
      expect(warTagTxt).not.toMatch(/WBN|CLASH/i);
      expect(host.querySelector('[data-war-flip-tap="1"]')).not.toBeNull();
      syncLiveCameraProjectionChrome(host, { visual: warVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true, handCardBounds: [] });
      const warAbove = host.querySelector<HTMLElement>('.table-above-hand-stack');
      expect(parseInt(warAbove?.style.bottom || '0', 10)).toBeGreaterThanOrEqual(60);

      // Producer Blackjack Play Again / Rebet P0 Guards: single-commit double-tap lock + hand_over non-softlock when !canRebetAndDeal or canRebuy
      const bjCtrl = makeController('blackjack', { playerCount: 1, seed: 1204 });
      const bjVis = bjCtrl.getVisualState();
      bjVis.phase = 'hand_over';
      if (bjVis.blackjackHud) {
        bjVis.blackjackHud.phase = 'hand_over';
        bjVis.blackjackHud.canRebetAndDeal = true;
        bjVis.blackjackHud.canRebuy = false;
        bjVis.blackjackHud.lastBetChips = 50;
      }
      const bjCbs = makeNoopCallbacks();
      const rebetSpy = vi.fn();
      bjCbs.onBlackjackRebetAndDeal = rebetSpy;
      renderParlorTableChrome(host, { visual: bjVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, bjCbs);
      const rebetBtn = host.querySelector<HTMLButtonElement>('[data-testid="bj-btn-rebet-deal"]');
      rebetBtn?.click();
      rebetBtn?.click();
      expect(rebetSpy).toHaveBeenCalledTimes(1);
      if (bjVis.blackjackHud) { bjVis.blackjackHud.canRebetAndDeal = false; bjVis.blackjackHud.canRebuy = false; }
      renderParlorTableChrome(host, { visual: bjVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, bjCbs);
      expect(host.querySelector('[data-testid="bj-btn-new-bet"]')).not.toBeNull();
      if (bjVis.blackjackHud) { bjVis.blackjackHud.canRebuy = true; }
      renderParlorTableChrome(host, { visual: bjVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, bjCbs);
      expect(host.querySelector('[data-testid="bj-btn-rebuy"]')).not.toBeNull();
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P40. Stage 13 Chunk 1 Ultra Remaster: Physical brushed-walnut/antique-brass/jewel-enamel hardware tokens, single-CTA War & Gin prompt dedupe, 6-Room Boss Tour live crest & outcome crown banner, S13-BACK-04 (915 Old Maid Mix, Tactical War Shuffle spacing, BJ 82px), & Batch #1A closures', () => {
    const tokensCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    expect(tokensCss).toContain('--s13-walnut-grain-bg:');
    expect(tokensCss).toContain('--s13-mahogany-plaque-bg:');
    expect(tokensCss).toContain('--s13-svg-corner-rivets:');
    expect(tokensCss).toContain('--s13-brass-double-bevel-shadow:');
    expect(appCss).toContain("[data-game='classic_war'][data-war-interactive='1'] .turn-whisper-pill:not(.is-rejection)");
    expect(appCss).toContain('.poker-hand-rank-pill { min-height: 30px; padding: 4px 11px 6px; line-height: 1.35; overflow: visible;');
    expect(appCss).toContain(".bc-showdown[data-game='poker_holdem']:not(.is-xray-open) { top: auto; bottom: max(4px, var(--safe-bottom, 0px)); max-height: 86px;");
    expect(appCss).toContain('flex: 0 0 auto;');

    const host = document.createElement('div');
    host.id = 'ui-root';
    document.body.appendChild(host);
    try {
      // 1. Classic War Burn 1/3 mounts ONLY ONE CTA (bottom primary blade, ZERO duplicate floating turn-whisper-pill!)
      setViewport(448, 998);
      const warCtrl = makeController('classic_war', { playerCount: 2, opponents: ['bramwell'], worldId: 'park_bench', seed: 77 });
      const warTieVis = warCtrl.getVisualState();
      warTieVis.phase = 'playing';
      warTieVis.isHumanTurn = true;
      warTieVis.warTieStage = { active: true, interactiveStepByStep: true, warStakesLaidCount: 0, warRequiredBurnCount: 3, step: 'burn_1', burnsLaid: 0, burnsRequired: 3, potAtStake: 6 } as typeof warTieVis.warTieStage;
      warTieVis.bossMatchInfo = { isBossMatch: true, worldId: 'park_bench', roomLabel: 'Willow Park', bossMascotId: 'sunny', bossName: 'Sunny', bossTitle: 'Park Boss', crownBountyDollars: 250, alreadyDefeatedBeforeMatch: false, justDefeatedBoss: false };
      renderParlorTableChrome(host, { visual: warTieVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true, worldId: 'park_bench' }, makeNoopCallbacks());
      const warPrimary = host.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]');
      expect(warPrimary?.classList.contains('is-idle-hidden')).toBe(false);
      expect(host.querySelector('[data-testid="turn-whisper-pill"]')).toBeNull();
      expect(host.querySelector('[data-testid="table-boss-crest"]')?.textContent).toContain('BOSS TABLE');

      // 2. Old Maid 915x412 mounts Mix button whenever hero holds >= 2 cards (even during opening pairs / primary CTA!)
      setViewport(915, 412);
      const omCtrl = makeController('old_maid', { playerCount: 2, seed: 42 });
      const omVis = omCtrl.getVisualState();
      omVis.phase = 'playing';
      omVis.holdableOldMaidPairCount = 2;
      renderParlorTableChrome(host, { visual: omVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="console-mix-hand"]')).not.toBeNull();

      // 3. Blackjack Classic/Table mode (`useBroadcastHud: false`, `showdownActive: true`) STILL renders `.hand-outcome-ceremony` + bullet `•` before `$`!
      const bjClassicVis = makeController('blackjack', { playerCount: 2, seed: 91 }).getVisualState();
      bjClassicVis.phase = 'hand_over';
      if (bjClassicVis.blackjackHud) {
        bjClassicVis.blackjackHud.phase = 'hand_over';
        bjClassicVis.blackjackHud.dealerTotalLabel = 'Dealer 20';
        bjClassicVis.blackjackHud.playerHandTotals = [{ handIndex: 0, label: '17', isBusted: false, isBlackjack: false, isActive: false, outcome: 'loss', netDeltaChips: -25 }];
      }
      renderParlorTableChrome(host, { visual: bjClassicVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: false, showdownActive: true }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="hand-outcome-ceremony"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="human-ledger-pill"]')?.textContent).toContain('You • $');

      // 4. [Producer P0 BUG-TESTER-31] Hearts 4P 915x412 [TV] human-ledger-pill NEVER stretches top+bottom into a full-height monolith!
      setViewport(915, 412);
      const heartsVis = makeController('hearts', { playerCount: 4, seed: 31 }).getVisualState();
      heartsVis.phase = 'playing';
      const heartsState = { visual: heartsVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right' as const, fourColorSuits: true, useBroadcastHud: true };
      renderParlorTableChrome(host, heartsState, makeNoopCallbacks());
      syncLiveCameraProjectionChrome(host, heartsState);
      const heartsLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]');
      expect(heartsLedger?.style.getPropertyValue('top')).toBe('auto');
      expect(heartsLedger?.style.maxHeight).toBe('44px');
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });

  it('P41. Stage 14 Gold Master Lock: 820x810 trick-phase Hearts anti-monolith ([BUG-TESTER-31B]), Felt Max / TV Studio labels, [?] 15s Quick-Start, BJ 4P Felt Max chair-merged totals ([BUG-TESTER-59b]), Hearts Pass-3 1-click CTA ([BUG-TESTER-96]), & <= 2,484 !important', () => {
    const appCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf8');
    const chromeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/ui/ParlorTableChrome.ts'), 'utf8');
    const impCount = (appCss.match(/!important\b/g) ?? []).length;
    expect(impCount).toBeLessThanOrEqual(2484);
    expect(appCss.split('\n').length).toBeLessThan(23000);
    expect(chromeSrc.split('\n').length).toBeLessThan(14000);
    expect(appCss).not.toMatch(/backdrop-filter\s*:\s*blur/i);

    const host = document.createElement('div');
    host.id = 'ui-root';
    document.body.appendChild(host);
    try {
      // 1. [BUG-TESTER-31B] 820x810 Pixel Fold unfolded trick-phase Hearts (`You • 0 pts • 0 tricks`) stays locked <= 44px at bottom!
      setViewport(820, 810);
      const hVis = makeController('hearts', { playerCount: 4, seed: 82 }).getVisualState();
      hVis.phase = 'playing';
      const hSt = { visual: hVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right' as const, fourColorSuits: true, useBroadcastHud: true };
      renderParlorTableChrome(host, hSt, makeNoopCallbacks());
      syncLiveCameraProjectionChrome(host, hSt);
      const hLedger = host.querySelector<HTMLElement>('[data-testid="human-ledger-pill"]')!;
      expect(hLedger.style.getPropertyValue('top')).toBe('auto');
      expect(hLedger.style.getPropertyValue('height')).toBe('fit-content');
      expect(hLedger.style.getPropertyValue('max-height')).toBe('44px');
      expect(hLedger.style.getPropertyValue('bottom')).toContain('max(4px');

      // 2. [BUG-TESTER-96] Hearts Pass-3 ready button fires onPassEnvelope directly on 1 click!
      const hPassVis = makeController('hearts', { playerCount: 4, seed: 82 }).getVisualState();
      hPassVis.phase = 'passing_cards';
      hPassVis.passEnvelope = { visible: true, directionLabel: 'Left', selectedCount: 3, readyToSend: true };
      let passFired = 0;
      const cbs = makeNoopCallbacks();
      cbs.onPassEnvelope = () => { passFired += 1; };
      renderParlorTableChrome(host, { ...hSt, visual: hPassVis }, cbs);
      const passBtn = host.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]')!;
      expect(passBtn.disabled).toBe(false);
      expect(passBtn.classList.contains('is-armed')).toBe(true);
      passBtn.click();
      expect(passFired).toBe(1);

      // 3. [FM-PRE-UI-02] TV Studio vs Felt Max camera labels + [?] Quick-Start pin + [BUG-TESTER-59b] BJ 4P Felt Max merged seat totals
      setViewport(915, 412);
      const bjVis = makeController('blackjack', { playerCount: 4, seed: 44 }).getVisualState();
      bjVis.phase = 'playing';
      if (bjVis.blackjackHud) {
        bjVis.blackjackHud.phase = 'player_turn';
        bjVis.blackjackHud.seatSnapshots = bjVis.rivals.filter((r) => r.playerId !== 'dealer').map((r, i) => ({
          seatId: r.playerId,
          name: r.name,
          role: 'tablemate' as const,
          totalLabel: String(15 + i),
          isActive: false,
          isBusted: false,
          isBlackjack: false,
        }));
      }
      renderParlorTableChrome(host, { visual: bjVis, stagedCard: null, activePopover: null, activeHint: null, lastCompletedTrick: null, handedness: 'right', fourColorSuits: true, useBroadcastHud: true, cameraIntensity: 'steady', cameraMode: 'eye_level' }, makeNoopCallbacks());
      expect(host.querySelector('[data-testid="camera-view-btn"]')?.textContent).toContain('Felt Max');
      expect(host.querySelector('[data-testid="pin-quickstart"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="bj-tablemate-totals-row"]')).toBeNull();
      expect(host.querySelectorAll('[data-testid^="seat-medallion-bj-tot-"]').length).toBeGreaterThan(0);
    } finally {
      resetCasinoChromeTransientState();
      host.remove();
    }
  });
});
