// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiGameController, type ClubTableConfig } from '../../src/games/MultiGameController';
import {
  buildBroadcastGameBug,
  ClassicsApp,
  shouldShowLiveBroadcastGameBug,
} from '../../src/main';
import { createBroadcastChrome, createBroadcastDirector } from '../../src/presentation';
import { getFourColorSuitMode, loadSaveState, updateGameplayOptions } from '../../src/storage/saveStore';
import {
  renderParlorTableChrome,
  syncBroadcastPostRenderChrome,
  syncLiveCameraProjectionChrome,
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

    // Disabled Pass 0/3 CTA carries sculpted dark-mahogany & brushed-brass styling (not bare Georgia serif!)
    const passBtn = host.querySelector<HTMLButtonElement>('.console-primary-blade');
    expect(passBtn).toBeTruthy();
    expect(passBtn?.disabled).toBe(true);
    expect(passBtn?.textContent ?? '').toContain('Pass');
    expect(passBtn?.getAttribute('style') ?? '').toContain('border-radius');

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
    // [BUG-022] Bright daytime venue (`park_bench`) strengthens CSS-cascade-proof `--bright-venue-scrim`
    // (driving `::before` in app.css without getting overridden by `background: transparent !important`!)
    // AND applies `!important` border+background on `[💬]` toggle coin!
    const chromeRoot = host.querySelector<HTMLElement>('.parlor-table-chrome');
    expect(chromeRoot?.getAttribute('style') ?? '').toContain('--bright-venue-scrim:');
    const reactCoin = host.querySelector<HTMLElement>('.quick-react-toggle__coin');
    expect(reactCoin?.getAttribute('style') ?? '').toContain('rgba(');
    expect(reactCoin?.getAttribute('style') ?? '').toContain('border:1px solid');
    expect(reactCoin?.getAttribute('style') ?? '').toContain('!important');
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

    // Audio Bug #2: Go Fish Caught on the Line dedupes within 1200ms
    (stub.playGoFishCaughtOnTheLineChimeOnce as (t: number) => void).call(stub, 8000);
    (stub.playGoFishCaughtOnTheLineChimeOnce as (t: number) => void).call(stub, 8050);
    expect(playSpy.mock.calls.filter((c) => c[0] === 'stolen_royal_chime')).toHaveLength(1);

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
    expect(showdownStingerSpy).toHaveBeenCalledWith('hand_loss');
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
    // 5 Phase 2 Broadcast Director hooks
    expect(mainSrc).toContain('requestMicroWinChoreography(');
    expect(mainSrc).toContain('selectMotivatedTurnAngle(');
    expect(mainSrc).toContain('requestTargetLockFocus?.(');
    expect(mainSrc).toContain('syncCameraViewMode?.(');
    expect(mainSrc).toContain('syncHandMomentum?.(');
    // Gameplay handoffs #1 & #2
    expect(mainSrc).toContain('getHandProgressionMilestones()');
    expect(mainSrc).toContain('getPlayerChatCategoriesForActiveGame?.()');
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

    expect(displayedLines.length).toBeGreaterThanOrEqual(2);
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

    // Once player resets view (`manualFocusSeat=null`), Section 9 cleanly frames North donor `eyes_over_cards`!
    manualSeat = null;
    (stub.syncBroadcastVisualTelemetry as (v: typeof vis) => void).call(stub, vis);
    expect(setShotSpy).toHaveBeenCalledTimes(1);
    expect(setShotSpy.mock.calls[0][0].preset).toBe('eyes_over_cards');
  });

  it('14. Go Fish 3P Portrait `syncGoFishTargetLockCamera` deduplicates repeated shots & releases `eyes_over_cards` cleanly on Pond draw', () => {
    setViewport(390, 844);
    const dir = createBroadcastDirector();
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

    const stub = Object.create(ClassicsApp.prototype) as Record<string, unknown>;
    stub.mode = 'table';
    stub.config = { gameId: 'go_fish', playerCount: 3 };
    stub.save = loadSaveState();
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

    // First sync locks target; second sync on same target is deduplicated (no blend restart!)
    (stub.syncGoFishTargetLockCamera as (v: typeof vis) => void).call(stub, vis);
    (stub.syncGoFishTargetLockCamera as (v: typeof vis) => void).call(stub, vis);
    expect(setShotSpy).toHaveBeenCalledTimes(1);
    expect(activePreset).toBe('eyes_over_cards');

    // Entering Pond Draw releases `eyes_over_cards` immediately so the center Pond is unobstructed!
    vis.pond.isClickable = true;
    (stub.syncGoFishTargetLockCamera as (v: typeof vis) => void).call(stub, vis);
    expect(releaseCameraSpy).toHaveBeenCalledWith(260);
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
    const passBtnStyle = passUpcardBtn.getAttribute('style') ?? '';
    expect(passBtnStyle).toContain('align-items:center');
    expect(passBtnStyle).toContain('height:44px');
    expect(passBtnStyle).toContain('padding:0 14px');
    const passSpanStyle = passUpcardBtn.querySelector('span')?.getAttribute('style') ?? '';
    expect(passSpanStyle).toContain('align-items:center');
    expect(passSpanStyle).toContain('background:transparent');

    // 18d. Portrait `seat-edge-cue` (`◄ Glimmer · 2c`) lifts z-index & preserves full width so `'c'` never clips!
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
    expect(westEdgeCue.style.zIndex).toBe('11');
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
    expect(mainSrc).toContain('Math.max(780, Math.min(1200, wvs.recommendedCollectHoldMs || 850))');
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
    expect(okBug.primaryText).toBe('Knock ≤ 6');
    expect(okBug.knockLimit).toBe(6);
    expect(okBug.doubleSpades).toBe(true);
    expect(okBug.secondaryText).toBeUndefined();

    // 20c. [BUG-057] Crazy Eights: Action Club 4P structured `turnDirection` (`cw`/`ccw`) & `reverseFlashSeq`
    const acVis = makeController('crazy_eights', { variantId: 'countdown_club', playerCount: 4 }).getVisualState();
    if (acVis.tableTracker) {
      acVis.tableTracker.sheetSubtitle = 'Active Suit: ♥ Hearts • Wild Eights Played: 0 / 4 • Turn Order: CCW';
    }
    expect(shouldShowLiveBroadcastGameBug(acVis)).toBe(true);
    const acRevBug = buildBroadcastGameBug(acVis);
    expect(acRevBug.turnDirection).toBe('ccw');
    expect(acRevBug.reverseFlashSeq).toBe(1);
    expect(acRevBug.secondaryText).toBeUndefined();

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
    expect(acCwBug.secondaryText).toBeUndefined();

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
    expect(tacEl.getAttribute('style') ?? '').toContain('left:max(8px');
    expect(tacEl.getAttribute('style') ?? '').toContain('right:auto');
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
    expect(okStraightBug.primaryText).toBe('Knock ≤ 0 (Gin)');
    expect(okStraightBug.knockLimit).toBe(0);
    expect(okStraightBug.doubleSpades).toBe(true);
    expect(okStraightBug.secondaryText).toBeUndefined();

    const acCompactVis = makeController('crazy_eights', { variantId: 'countdown_club', playerCount: 4 }).getVisualState();
    acCompactVis.activeWildSuit = 'hearts';
    (acCompactVis as typeof acCompactVis & { crazyEightsWildDeclared?: boolean }).crazyEightsWildDeclared = true;
    acCompactVis.oneCardDangerSeats = ['cpu-1'];
    if (acCompactVis.tableTracker) {
      acCompactVis.tableTracker.sheetSubtitle = 'Active Suit: ♥ Hearts • Wild Eights Played: 1 / 4 • Turn Order: CCW';
    }
    const acCompactBug = buildBroadcastGameBug(acCompactVis);
    expect(acCompactBug.primaryText).toBe('WILD ♥');
    expect(acCompactBug.turnDirection).toBe('ccw');
    expect(acCompactBug.reverseFlashSeq).toBe(1);
    expect(acCompactBug.secondaryText).toBeUndefined();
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
    expect(dirEl.textContent).toBe('↻ CW');
    expect(dirEl.dataset.reverseSeq).toBe('0');
    expect(dirEl.classList.contains('is-reversed')).toBe(false);

    // Jack Reverse -> CCW bumps reverseFlashSeq to 1 and triggers `.is-reversed`!
    if (acLiveVis.tableTracker) {
      acLiveVis.tableTracker.sheetSubtitle = 'Active Suit: ♥ Hearts • Wild Eights Played: 0 / 4 • Turn Order: CCW';
    }
    (stub.syncBroadcastVisualTelemetry as (v: typeof acLiveVis) => void).call(stub, acLiveVis);
    chrome.render(dir.getRenderState(1300));
    dirEl = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug-direction"]')!;
    expect(dirEl.textContent).toBe('↺ CCW');
    expect(dirEl.dataset.reverseSeq).toBe('1');
    expect(dirEl.classList.contains('is-reversed')).toBe(true);
    expect((bcHost.querySelector('[data-testid="bc-game-bug"]')?.textContent ?? '').match(/↺ CCW/g)).toHaveLength(1);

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
    (stub.syncBroadcastVisualTelemetry as (v: typeof acLiveVis) => void).call(stub, acLiveVis);
    chrome.render(dir.getRenderState(1350));
    syncBroadcastPostRenderChrome(bcHost);
    suitIcon = bcHost.querySelector<HTMLElement>('[data-testid="bc-game-bug-suit-icon"]')!;
    expect(suitIcon.textContent).toBe('♦');
    expect(suitIcon.classList.contains('is-red-suit')).toBe(true);
    expect(suitIcon.classList.contains('bc-game-bug__suit-red')).toBe(true);
    expect(suitIcon.getAttribute('style') ?? '').toContain('#ff6b78');

    acLiveVis.activeWildSuit = 'spades';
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

    dir.setOrientation('portrait', { width: 390, height: 844 });
    dir.enqueueBanter(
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
    chrome.render(dir.getRenderState(2010));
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
        { clickKey: 'g1', cardId: 'g1', minX: 24, maxX: 366, minY: 572, maxY: 790, row: 1 },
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
    const turnDec = (
      w4Stub.requestBroadcastPlayerTurnShot as (
        v: typeof w4GinVis,
        open: boolean,
      ) => ReturnType<typeof w4Dir.requestPlayerTurnShot> | null
    ).call(w4Stub, w4GinVis, true);
    expect(turnDec?.accepted).toBe(true);
    expect(['player_ots', 'side_duel_angle', 'master_establishing']).toContain(activePresetNow);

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

    // 1v1 Crazy Eights `1 CARD!` -> `rival_vs_felt` 3D Split-Screen!
    w4Stub.config = { gameId: 'crazy_eights', playerCount: 2, variantId: 'classic' };
    const c8DuelVis = makeController('crazy_eights', { playerCount: 2 }).getVisualState();
    c8DuelVis.rivals[0].handCount = 1;
    w4Stub.controller = { getVisualState: () => c8DuelVis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof c8DuelVis) => void).call(w4Stub, c8DuelVis);
    expect(splitShots.some((s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_felt')).toBe(true);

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

    // Gin Rummy Knock-Ready tense draw -> `rival_vs_felt` 3D Split-Screen!
    const ginSplitDir = createBroadcastDirector();
    splitShots.length = 0;
    w4Stub.broadcastDirector = ginSplitDir;
    w4Stub.lastSplitScreenTriggerKey = '';
    w4Stub.config = { gameId: 'gin_rummy', playerCount: 2, variantId: 'oklahoma' };
    const ginDuelVis = makeController('gin_rummy', { variantId: 'oklahoma', playerCount: 2 }).getVisualState();
    ginDuelVis.humanHud = {
      ...(ginDuelVis.humanHud ?? { summaryLabel: 'You • 0 pts' }),
      ginDeadwood: { points: 5, status: 'knock_ready', badgeLabel: 'DW 5 ★' },
    };
    w4Stub.controller = { getVisualState: () => ginDuelVis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof ginDuelVis) => void).call(w4Stub, ginDuelVis);
    expect(splitShots.some((s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_felt')).toBe(true);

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
    expect(splitShots.some((s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_felt')).toBe(true);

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
    expect(splitShots.some((s) => s.preset === 'overhead_set_showcase')).toBe(true);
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
    const banterSplitShot = splitShots.find(
      (s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_rival',
    );
    expect(banterSplitShot).toBeTruthy();
    expect(banterSplitShot?.focusSeatOrId).toBe(gfExchangeVis.rivals[0].playerId);
    expect(banterSplitShot?.secondaryFocusSeatOrId).toBe(gfExchangeVis.rivals[1].playerId);

    // 3P Go Fish rival-to-rival ask (`goFishHandoverBeat`) -> `rival_vs_rival` 3D Split-Screen with BOTH `focusSeatOrId` + `secondaryFocusSeatOrId`!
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
      caughtOnTheLine: false,
    };
    w4Stub.controller = { getVisualState: () => gf3Vis, getSeats: () => [] };
    (w4Stub.syncBroadcastVisualTelemetry as (v: typeof gf3Vis) => void).call(w4Stub, gf3Vis);
    const gfSplitShot = splitShots.find(
      (s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_rival',
    );
    expect(gfSplitShot).toBeTruthy();
    expect(gfSplitShot?.focusSeatOrId).toBe(gf3Vis.rivals[0].playerId);
    expect(gfSplitShot?.secondaryFocusSeatOrId).toBe(gf3Vis.rivals[1].playerId);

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
    const qSplitShot = splitShots.find(
      (s) => s.preset === 'split_screen_duel' && s.splitMode === 'rival_vs_rival',
    ) as (typeof splitShots)[number] & { fov?: number } | undefined;
    expect(qSplitShot).toBeTruthy();
    expect(qSplitShot?.focusSeatOrId).toBe(hrt4Vis.rivals[0].playerId);
    expect(qSplitShot?.secondaryFocusSeatOrId).toBe(hrt4Vis.rivals[1].playerId);
    expect(qSplitShot?.fov).toBeUndefined();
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
    (gfStub.renderBroadcastHud as (t?: number) => void).call(gfStub, nowBase + 20);
    expect(bcRoot.querySelector('[data-testid="bc-banter-rail"]')?.textContent).toContain(
      'Empty snare',
    );
    expect(gfDir.banterQueue.hasPendingReply()).toBe(true);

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

    // Stale Pond-miss banter AND stale pending reply MUST be completely cleared on the same frame!
    expect(bcRoot.querySelector('[data-testid="bc-banter-rail"]')).toBeNull();
    expect(gfDir.banterQueue.getActive(performance.now() + 50)).toBeNull();
    expect(gfDir.banterQueue.hasPendingReply()).toBe(false);

    // Explicit human `[💬]` player quip during `pendingGoFishReply` MUST still be preserved!
    gfDir.enqueuePlayerQuip(
      { speakerName: 'You', text: 'Not so fast, Cleo!', tone: 'positive', dwellMs: 4200 },
      undefined,
      performance.now(),
    );
    (gfStub.syncBroadcastVisualTelemetry as (v: typeof gfAskVis) => void).call(gfStub, gfAskVis);
    expect(bcRoot.querySelector('[data-testid="bc-banter-rail"]')?.textContent).toContain(
      'Not so fast, Cleo!',
    );

    // Pre-ask human `[💬]` quip with a queued Cleo comeback (`pendingReply`) stays visible while active,
    // AND when the human quip expires during `pendingGoFishReply`, Cleo's stale pre-ask comeback MUST
    // NOT drain into `bc-banter-rail` and contradict her live Kings ask!
    const preAskT = performance.now() + 10_000;
    gfDir.banterQueue.resetMatchState();
    gfStub.lastPendingGoFishReplyKey = '';
    gfStub.goFishPreAskHumanBanterExpiresAtMs = null;
    gfDir.enqueuePlayerQuip(
      { speakerName: 'You', text: 'Nice try earlier!', tone: 'positive', dwellMs: 3000 },
      {
        seatId: cleoId,
        mascotId: 'cat',
        speakerName: 'Cleo',
        text: 'Save the flattery for the pond.',
        priority: 'P1',
        tone: 'neutral',
        seatCompass: 'north',
      },
      preAskT,
    );
    expect(gfDir.banterQueue.hasPendingReply()).toBe(true);
    // Enter `pendingGoFishReply` while human quip is active
    const gfAsk2Vis = makeController('go_fish', { playerCount: 2, opponents: ['cat'] }).getVisualState();
    gfAsk2Vis.pendingGoFishReply = {
      askerId: cleoId,
      askerName: 'Cleo',
      rank: 13,
      matchingCount: 1,
      callHook: false,
      headline: 'Don’t play coy—slide your Kings.',
    };
    gfStub.controller = { getVisualState: () => gfAsk2Vis, getSeats: () => [] };
    (gfStub.syncBroadcastVisualTelemetry as (v: typeof gfAsk2Vis) => void).call(gfStub, gfAsk2Vis);
    (gfStub.renderBroadcastHud as (t?: number) => void).call(gfStub, preAskT + 500);
    expect(bcRoot.querySelector('[data-testid="bc-banter-rail"]')?.textContent).toContain(
      'Nice try earlier!',
    );
    // Advance past the 3000ms human quip expiry + 250ms comeback beat while `pendingGoFishReply` is STILL active
    (gfStub.renderBroadcastHud as (t?: number) => void).call(gfStub, preAskT + 3500);
    expect(bcRoot.querySelector('[data-testid="bc-banter-rail"]')).toBeNull();
    expect(gfDir.banterQueue.getActive(preAskT + 3600)).toBeNull();
    expect(gfDir.banterQueue.hasPendingReply()).toBe(false);

    // Also verify `handleSituationalPlayerChat` DURING `pendingGoFishReply` displays the player's own quip
    // WITHOUT scheduling a contradictory comeback from the asking rival (`Cleo`)!
    gfStub.lastSituationalChatRivalIdx = 0;
    gfStub.unlockAudioFromUserGesture = vi.fn();
    gfStub.renderScreen = vi.fn();
    gfStub.dispatchDirectorBeats = vi.fn();
    (gfStub.controller as Record<string, unknown>).triggerPlayerSituationalChat = () => ({
      playerBubbleText: 'Hold your horses!',
      rivalReply: {
        mascotId: 'cat',
        text: 'Patience is overrated.',
        tone: 'neutral',
        posture: 'speaking',
      },
    });
    (
      gfStub.handleSituationalPlayerChat as (
        cat: 'tease',
        phraseId: string,
        bubbleText: string,
      ) => void
    ).call(gfStub, 'tease', 'test_hold', 'Hold your horses!');
    expect(bcRoot.querySelector('[data-testid="bc-banter-rail"]')?.textContent).toContain(
      'Hold your horses!',
    );
    expect(gfDir.banterQueue.hasPendingReply()).toBe(false);

    // Once `pendingGoFishReply` clears, fresh rival banter resumes normally on the next turn
    const gfPostVis = makeController('go_fish', { playerCount: 2, opponents: ['cat'] }).getVisualState();
    gfPostVis.pendingGoFishReply = undefined;
    gfDir.banterQueue.resetMatchState();
    gfPostVis.rivals[0].speechSlip = {
      headline: 'Pleasure doing business.',
      detail: 'Cleo',
      tone: 'positive',
    };
    gfStub.controller = { getVisualState: () => gfPostVis, getSeats: () => [] };
    (gfStub.syncBroadcastVisualTelemetry as (v: typeof gfPostVis) => void).call(gfStub, gfPostVis);
    expect(bcRoot.querySelector('[data-testid="bc-banter-rail"]')?.textContent).toContain(
      'Pleasure doing business.',
    );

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
    expect(omRoot.querySelector('[data-testid="bc-climax-chyron"]')?.textContent).toContain('TELL READ');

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
    expect(omRoot.querySelector('[data-testid="bc-climax-chyron"]')?.textContent).toContain('TELL READ');
    expect(omRoot.querySelector('[data-testid="bc-climax-chyron"]')?.textContent).toContain(`#${tellSlotIdx + 1}`);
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
