// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiGameController, type ClubTableConfig } from '../../src/games/MultiGameController';
import { ClassicsApp } from '../../src/main';
import { createBroadcastDirector } from '../../src/presentation';
import { getFourColorSuitMode, loadSaveState, updateGameplayOptions } from '../../src/storage/saveStore';
import {
  renderParlorTableChrome,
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
});
