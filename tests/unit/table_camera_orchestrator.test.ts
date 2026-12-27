import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  buildStageMultiFeedPayloads,
  createCompleteBroadcastAudioBridge,
  hasPhysicalCardLaydownBeat,
  isHeroSpectatingOrShowdown,
  isPlayerTurnShotEligible,
  resolvePipReactionStatusLabel,
  resolvePreActionThinkDelayMs,
  resolveTableCamStageAction,
} from '../../src/orchestration/TableCameraOrchestrator';
import type { AudioEngine } from '../../src/audio';
import type { BroadcastDirector } from '../../src/presentation';

describe('Stage 2.0 — TableCameraOrchestrator & Compile-Time BroadcastAudioBridge Guards', () => {
  it('preserves active Plate 05/06 split_screen_duel across resizes (locks q36_04 permanently)', () => {
    const res = resolveTableCamStageAction({
      snapActive: false,
      snapLocked: false,
      isPlayableTopdown: false,
      activePreset: 'split_screen_duel',
      hasActiveShowdownSummary: false,
      oldMaidEyesOverCardsDonor: 'cpu-1:north',
      isActiveSplitDuel: true,
    });
    expect(res.directive.kind).toBe('preserve_active_split_duel');
    expect(res.bodyTableCamActive).toBe(false);
    expect(res.bodyHandHiddenTableCam).toBe(false);
  });

  it('never sets is-table-cam-active during playable topdown Overhead and preserves showdown overhead lock', () => {
    const topdown = resolveTableCamStageAction({
      snapActive: true,
      snapLocked: true,
      isPlayableTopdown: true,
      activePreset: 'table_cam',
      hasActiveShowdownSummary: false,
      oldMaidEyesOverCardsDonor: null,
      isActiveSplitDuel: false,
    });
    expect(topdown.bodyTableCamActive).toBe(false);
    expect(topdown.directive.kind).toBe('apply_table_cam');

    const showdown = resolveTableCamStageAction({
      snapActive: false,
      snapLocked: false,
      isPlayableTopdown: false,
      activePreset: 'showdown_overhead',
      hasActiveShowdownSummary: true,
      oldMaidEyesOverCardsDonor: null,
      isActiveSplitDuel: false,
    });
    expect(showdown.directive.kind).toBe('preserve_showdown_overhead');
    expect(showdown.bodyHandHiddenTableCam).toBe(true);
  });

  it('enforces zero-duplicate character invariant across Dual Monitor WebGL2 scissor feeds', () => {
    const dupState = {
      pipFeed: { active: true, seatId: 'cpu-1', name: 'Gus' },
      dualMonitors: {
        active: true,
        feeds: [
          { seatId: 'cpu-1', name: 'Gus', isSelected: true, isTargetable: true },
          { seatId: 'cpu-1', name: 'Gus', isSelected: false, isTargetable: true },
        ],
      },
    } as unknown as ReturnType<BroadcastDirector['getRenderState']>;

    const dupOut = buildStageMultiFeedPayloads(dupState, true);
    expect(dupOut.pipFeed?.seatOrId).toBe('cpu-1');
    expect(dupOut.dualMonitorFeeds).toBeNull();

    // Stage 3 Zero-Duplicate Main-Pass Guard: if Dealer Hector or cpu-1 is ALREADY visible in the
    // main camera (`visibleMainPassSeatIds`), PiP MUST be dropped (`null`) permanently!
    const dupMainOut = buildStageMultiFeedPayloads(dupState, true, ['cpu-1', 'north']);
    expect(dupMainOut.pipFeed).toBeNull();
    const dupDealerState = {
      pipFeed: { active: true, seatId: 'dealer', name: 'Hector' },
      dualMonitors: null,
    } as unknown as ReturnType<BroadcastDirector['getRenderState']>;
    expect(buildStageMultiFeedPayloads(dupDealerState, true, ['north']).pipFeed).toBeNull();
    expect(buildStageMultiFeedPayloads(dupDealerState, true, ['west']).pipFeed?.seatOrId).toBe('dealer');

    const validState = {
      pipFeed: null,
      dualMonitors: {
        active: true,
        feeds: [
          { seatId: 'cpu-1', name: 'Gus', isSelected: true, isTargetable: true },
          { seatId: 'cpu-2', name: 'Cleo', isSelected: false, isTargetable: true },
        ],
      },
    } as unknown as ReturnType<BroadcastDirector['getRenderState']>;
    const validOut = buildStageMultiFeedPayloads(validState, false);
    expect(validOut.dualMonitorFeeds).not.toBeNull();
    expect(validOut.dualMonitorFeeds?.[0].seatOrId).toBe('cpu-1');
    expect(validOut.dualMonitorFeeds?.[1].seatOrId).toBe('cpu-2');

    // Stage 4: 4P 3-Up Straight-On Studio Monitors pass all 3 unique feeds cleanly & reject duplicates!
    const tripleState = {
      pipFeed: null,
      dualMonitors: {
        active: true,
        feeds: [
          { seatId: 'cpu-1', name: 'Gus', isSelected: true, isTargetable: true },
          { seatId: 'cpu-2', name: 'Cleo', isSelected: false, isTargetable: true },
          { seatId: 'cpu-3', name: 'Hector', isSelected: false, isTargetable: true },
        ],
      },
    } as unknown as ReturnType<BroadcastDirector['getRenderState']>;
    const tripleOut = buildStageMultiFeedPayloads(tripleState, true);
    expect(tripleOut.dualMonitorFeeds).toHaveLength(3);
    expect(tripleOut.dualMonitorFeeds?.[2].seatOrId).toBe('cpu-3');
  });

  it('enforces Stage 5 Human-Readable TV Pre-Action Think Pause floors (calmer Broadcast arrival beat)', () => {
    // Routine default Broadcast turn MUST hold >= 1,550ms before play
    expect(resolvePreActionThinkDelayMs(0, 'broadcast', false)).toBeGreaterThanOrEqual(1550);
    expect(resolvePreActionThinkDelayMs(1700, 'broadcast', false)).toBe(1700);
    // Tough tank spot in default Broadcast MUST hold 2,750–4,200ms before play
    expect(resolvePreActionThinkDelayMs(500, 'broadcast', true)).toBe(2750);
    expect(resolvePreActionThinkDelayMs(2900, 'broadcast', true)).toBe(2900);
    expect(resolvePreActionThinkDelayMs(5500, 'broadcast', true)).toBe(4200);
    // Relaxed scales up cleanly; Fast stays opt-in crisp
    expect(resolvePreActionThinkDelayMs(2400, 'relaxed', true)).toBe(3200);
    expect(resolvePreActionThinkDelayMs(2000, 'fast', true)).toBe(840);
    // Already-scaled Gameplay preActionThinkMs clamps without double-multiplying!
    expect(resolvePreActionThinkDelayMs(1080, 'fast', true, true)).toBe(1080);
    expect(resolvePreActionThinkDelayMs(420, 'fast', false, true)).toBe(420);
    expect(resolvePreActionThinkDelayMs(3400, 'relaxed', true, true)).toBe(3400);
  });

  it('enforces Stage 5 #1 silent broadcast wipes, #6 casual Go Fish zero tension/heartbeat spam, #7 active-vs-spectate gate, and #12 laydown detection', () => {
    const wipeSpy = vi.fn();
    const tensionSpy = vi.fn();
    const bpmSpy = vi.fn();
    const fakeAudio = {
      setBroadcastTensionMix: tensionSpy,
      setTensionHeartbeatBpm: bpmSpy,
      playBroadcastWipe: wipeSpy,
      triggerPreRevealSilenceDrop: vi.fn(),
      setTableCamAudioMorph: vi.fn(),
      playAnimalVocal: vi.fn(),
      playMicroTactileTick: vi.fn(),
      syncAtmosphereAmbience: vi.fn(),
      setCasinoSuspenseMode: vi.fn(),
      setCameraPerspectiveMix: vi.fn(),
    } as unknown as AudioEngine;
    const goFishBridge = createCompleteBroadcastAudioBridge({
      audioEngine: fakeAudio,
      getVisualState: () => ({ gameId: 'go_fish' } as never),
      onStareDownFired: (opts) => opts,
      onCutCardFlickFired: vi.fn(),
    });
    // #1: Wipe sound MUST NEVER fire through bridge
    goFishBridge.playBroadcastWipe();
    expect(wipeSpy).not.toHaveBeenCalled();
    // #6: Casual Go Fish MUST NEVER receive muffled tension mix or rapid heartbeat BPM
    goFishBridge.setBroadcastTensionMix(0.85, 250);
    expect(tensionSpy).toHaveBeenCalledWith(0, 250);
    goFishBridge.setTensionHeartbeatBpm(140);
    expect(bpmSpy).toHaveBeenCalledWith(null);

    // #7: Active play vs Spectate/Showdown gate
    expect(isHeroSpectatingOrShowdown({ gameId: 'poker_holdem', phase: 'playing', heroParticipationState: 'active', pokerHud: { phase: 'betting', isAllInRunout: false, seatStacks: [{ seatId: 'human', folded: false, allIn: false }] } } as never)).toBe(false);
    expect(isHeroSpectatingOrShowdown({ gameId: 'poker_holdem', phase: 'playing', heroParticipationState: 'spectating_folded' } as never)).toBe(true);
    expect(isHeroSpectatingOrShowdown({ gameId: 'poker_holdem', phase: 'playing', pokerHud: { phase: 'betting', isAllInRunout: false, seatStacks: [{ seatId: 'human', folded: true, allIn: false }] } } as never)).toBe(true);
    expect(isHeroSpectatingOrShowdown({ gameId: 'poker_holdem', phase: 'playing', pokerHud: { phase: 'all_in_runout', isAllInRunout: true, seatStacks: [] } } as never)).toBe(true);
    expect(isHeroSpectatingOrShowdown({ gameId: 'go_fish', phase: 'playing' } as never)).toBe(false);
    expect(isHeroSpectatingOrShowdown({ gameId: 'go_fish', phase: 'hand_over' } as never)).toBe(true);
    expect(isHeroSpectatingOrShowdown({ gameId: 'classic_war', phase: 'playing', warFourthCardReveal: { seq: 1 } } as never)).toBe(true);

    // #12: Physical card-laydown overhead detector
    expect(hasPhysicalCardLaydownBeat({ gameId: 'poker_holdem', phase: 'playing' } as never, { directorBeats: [] })).toBe(false);
    expect(hasPhysicalCardLaydownBeat({ gameId: 'go_fish', phase: 'playing', laydownRevealBeat: { seq: 1, requestOverheadCam: true } } as never, { directorBeats: [] })).toBe(true);
    expect(hasPhysicalCardLaydownBeat({ gameId: 'go_fish', phase: 'playing' } as never, { directorBeats: [{ kind: 'go_fish_book' }] })).toBe(true);
    expect(hasPhysicalCardLaydownBeat({ gameId: 'old_maid', phase: 'playing' } as never, { directorBeats: [{ kind: 'old_maid_pair' }] })).toBe(true);
    expect(hasPhysicalCardLaydownBeat({ gameId: 'poker_holdem', phase: 'playing' } as never, { directorBeats: [{ kind: 'poker_flop' }] })).toBe(true);
  });

  it('blocks Broadcast player-turn shot overrides in Classic steady mode, Folio, Showdown, or Target Lock', () => {
    const base = {
      mode: 'table',
      hasDirector: true,
      hasVisual: true,
      hasActiveShowdownSummary: false,
      isFolioOpen: false,
      isThumbCamDragging: false,
      hasCustomCameraOrbit: false,
      tableCamActive: false,
      isTopdown: false,
      cameraIntensity: 'cinema' as const,
      oldMaidEyesOverCardsDonor: null,
      goFishTargetLockKey: null,
    };
    expect(isPlayerTurnShotEligible(base)).toBe(true);
    expect(isPlayerTurnShotEligible({ ...base, cameraIntensity: 'steady' })).toBe(false);
    expect(isPlayerTurnShotEligible({ ...base, isHeadTurnPov: true })).toBe(false);
    expect(isPlayerTurnShotEligible({ ...base, goFishTargetLockKey: 'cpu-1' })).toBe(false);
    expect(isPlayerTurnShotEligible({ ...base, hasActiveShowdownSummary: true })).toBe(false);
  });

  it('wires 100% of BroadcastAudioBridge callbacks (including playBroadcastCrowdReaction intensity01)', () => {
    const crowdSpy = vi.fn();
    const stingerSpy = vi.fn();
    const bpmSpy = vi.fn();
    const perspSpy = vi.fn();
    const fakeAudio = {
      setBroadcastTensionMix: vi.fn(),
      triggerPreRevealSilenceDrop: vi.fn(),
      setTableCamAudioMorph: vi.fn(),
      playAnimalVocal: vi.fn(),
      playMicroTactileTick: vi.fn(),
      syncAtmosphereAmbience: vi.fn(),
      setCasinoSuspenseMode: vi.fn(),
      startStareDown: vi.fn(),
      stopStareDown: vi.fn(),
      playPokerFlopCascade: vi.fn(),
      playPokerStreetReveal: vi.fn(),
      playPokerRabbitHuntReveal: vi.fn(),
      playBlackjackShoeHit: vi.fn(),
      playEquitySwingTick: vi.fn(),
      setTableHeatTier: vi.fn(),
      setPotGravityMix: vi.fn(),
      setTensionHeartbeatBpm: bpmSpy,
      playBroadcastSplitScreenStinger: stingerSpy,
      playBroadcastCrowdReaction: crowdSpy,
      setCameraPerspectiveMix: perspSpy,
      playBlackjackCutCardFlick: vi.fn(),
      playFlashBluffReveal: vi.fn(),
    } as unknown as AudioEngine;

    const bridge = createCompleteBroadcastAudioBridge({
      audioEngine: fakeAudio,
      getVisualState: () => null,
      onStareDownFired: (opts) => opts,
      onCutCardFlickFired: vi.fn(),
    });

    // Verify zero undefined callbacks on the bridge object
    for (const [key, fn] of Object.entries(bridge)) {
      expect(typeof fn, `Callback ${key} must be wired`).toBe('function');
    }
    bridge.playBroadcastCrowdReaction('gasp', 0.85);
    expect(crowdSpy).toHaveBeenCalledWith('gasp', 0.85);
    bridge.playBroadcastSplitScreenStinger('poker_allin');
    expect(stingerSpy).toHaveBeenCalledWith('poker_allin');
    bridge.setTensionHeartbeatBpm(132);
    expect(bpmSpy).toHaveBeenCalledWith(132);
    bridge.setCameraPerspectiveMix('iso_0deg', {
      seatOrId: 'cpu-1',
      mascotId: 'barnaby',
      thinkingTier: 'tank',
      preActionThinkMs: 2200,
    });
    expect(perspSpy).toHaveBeenCalledWith('iso_0deg', {
      seatOrId: 'cpu-1',
      mascotId: 'barnaby',
      thinkingTier: 'tank',
      preActionThinkMs: 2200,
    });
  });

  it('maps real broadcast PiP status labels without emitting dev ACTED strings (BUG-P2-S20-05)', () => {
    expect(resolvePipReactionStatusLabel('raise', 'RAISE $100', 'ACTED')).toBe('RAISE $100');
    expect(resolvePipReactionStatusLabel('all_in', null, null)).toBe('ALL-IN');
    expect(resolvePipReactionStatusLabel('gofish_fish', null, null)).toBe('GO FISH');
    expect(resolvePipReactionStatusLabel(undefined, null, 'ACTED')).toBe('WATCHING');
  });

  it('locks real-phone .parlor-top-cornice & env(safe-area-inset-top) PiP measurement, BJ Dealer duplicate lockout, and 10-cast signature lineups in src/main.ts', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    expect(mainSrc).toContain('parlor-safe-area-probe');
    expect(mainSrc).toContain('env(safe-area-inset-top, 0px)');
    expect(mainSrc).toContain('.parlor-top-cornice');
    expect(mainSrc).toContain('[data-testid="pin-folio"]');
    expect(mainSrc).toContain("this.config.gameId === 'blackjack'");
    expect(mainSrc).toContain('getSignatureOpponentsForGame(');
  });

  it('locks Stage 4-8 critical invariants in src/main.ts (0 voices, 2-camera mode collapse, unified broadcast style, zero Holdem diagonal_split, Showdown monitor retention, & Stage 6-8 Graphics/Audio hooks)', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    expect(mainSrc).not.toMatch(/\bplayAnimalVoice\b|\bplaySpokenCall\b/);
    expect(mainSrc).toContain('clearDualMonitorFeeds?.()');
    expect(mainSrc).toContain('isStickyMultiRivalPokerMonitorLock');
    expect(mainSrc).toContain('[BUG-S4-C5-13]');
    expect(mainSrc).toContain('dealerBustVisibleOnFelt');
    expect(mainSrc).toContain('shallowDofBokeh: false');
    expect(mainSrc).toContain('lastGoFishBonusResyncKey');
    expect(mainSrc).toContain('diagReactionSeatId');
    // Stage 8 Real Surgery & Flagship Hold'em/Go Fish invariants:
    expect(mainSrc).not.toContain('handleSituationalPlayerChat');
    expect(mainSrc).not.toContain("from './ui/ParlorBanterEngine'");
    expect(mainSrc).toContain("broadcastStyle = 'championship_wsop'");
    expect(mainSrc).toContain("visual.gameId !== 'poker_holdem'");
    expect(mainSrc).toContain('[S8-BASE-03]');
    expect(mainSrc).toContain('[S8-BASE-04]');
    expect(mainSrc).toContain('[S8-BASE-07]');
    expect(mainSrc).toContain('playPokerBetAction');
    // Stage 5 & 6 invariants: zero wipe audio in main.ts, Sticky Stage calm active play, setActiveGame wired
    expect(mainSrc).not.toContain('audioEngine.playBroadcastWipe');
    expect(mainSrc).toContain('keepCalmStickyAfterTurn');
    expect(mainSrc).toContain('setActiveGame');
    // Stage 5 C2 + Stage 6 Clarity/Tempo/Go-Fish locks:
    expect(mainSrc).toContain('staySteadyOnStudioMonitors');
    expect(mainSrc).toContain('isGoFishCpuAskCpu');
    expect(mainSrc).toContain('deferGoFishBeat2Audio');
    expect(mainSrc).toContain('isGoFishAwaitingHumanReplyNow');
    expect(mainSrc).toContain('holdBustedSeatsDuringPokerShowdown');
    expect(mainSrc).toContain('playRivalThinkFidget');
    expect(mainSrc).toContain('playGoFishBeat');
    expect(mainSrc).toContain('highlightRecentCardIds');
    expect(mainSrc).toContain('onRivalThinkingStart');
    expect(mainSrc).toContain('onRivalActionRelease');
    expect(mainSrc).toContain('triggerImpactMicroJuice');
    expect(mainSrc).toContain('handledPokerBetActionAudio');
    expect(mainSrc).toContain('isBlockedActiveDiagSplit');
    expect(mainSrc).toContain('isPushOutcomeNow');
    expect(mainSrc).toContain('freshBjVis');
    expect(mainSrc).toContain('hasDedicatedWarCollectDock');
    expect(mainSrc).toContain('phase: visual.phase');
    expect(mainSrc).toContain('collectWarSpoils?.()');
    expect(mainSrc).not.toContain("preset: 'establishing'");
    expect(mainSrc).not.toContain("resultStageBeat: 'result_strip'");
  });

  it('locks Stage 9 Rock-Steady Camera, Asymmetric Tempo & Physical Storytelling invariants in src/main.ts', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    // 1. Rock-steady 3P Go Fish & Hold'em (active + post-fold):
    expect(mainSrc).toContain('isRockSteadyMonitorFocusGame');
    expect(mainSrc).toContain('isRockSteadyPostTurn');
    expect(mainSrc).toContain('liveVisNow.rivals.length < 2');
    expect(mainSrc).not.toContain("reason: 'go_fish_1v1_steal'");
    // 2. 2P Hold'em Showdown non-decapitation (`pk2p_showdown.png`):
    expect(mainSrc).toContain("visual.rivals.length === 1");
    expect(mainSrc).toContain('preserveFeltContext: true');
    // 3. Physical storytelling + Climax theater + Asymmetric tempo hooks:
    expect(mainSrc).toContain('triggerHandUpgradePulse');
    expect(mainSrc).toContain('playHoldemHandUpgrade');
    expect(mainSrc).toContain('playShowdownCardFlip');
    expect(mainSrc).toContain('triggerPreClimaxSilenceDrop');
    expect(mainSrc).toContain('isHoldemQuietFoldOrCheck');
    expect(mainSrc).toContain('isGoFishBeat2Outcome');
    expect(mainSrc).not.toContain('DO YOU HAVE ANY');
  });

  it('locks Stage 10 Rock-Steady 0% Side-View Gin Rummy & Casino Blackjack invariants in src/main.ts', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    // 1. Multi-seat Blackjack (2P/3P/4P) locked on 0° Studio Monitors + 1P/2P Gin locked on iso_actor_0deg w/ preserveFeltContext:
    expect(mainSrc).toContain("this.config.gameId === 'blackjack'");
    expect(mainSrc).toContain('rivalCount >= 2');
    expect(mainSrc).toContain("this.config.gameId === 'gin_rummy'");
    expect(mainSrc).toContain('rivalCount <= 1');
    expect(mainSrc).not.toContain("reason: 'gin_knock_duel'");
    // 2. Zero t=0ms Gin Rummy Undercut/Gin audio spoilers + physical Layoff & Meld/Draw audio hooks:
    expect(mainSrc).toContain('ginSeqForDefer');
    expect(mainSrc).toContain('playGinMeldComplete');
    expect(mainSrc).toContain('playGinDrawAction');
    expect(mainSrc).toContain('playGinKnockRap');
    expect(mainSrc).toContain('playGinLayoffFlight');
    // 3. Blackjack Dealer peek/flip, Push tap-back, per-seat monitor snapshots & clean Rebet banner clear:
    expect(mainSrc).toContain('playBlackjackDealerPeek');
    expect(mainSrc).toContain('blackjackSeatSnapshots');
    expect(mainSrc).toContain('ginLastRivalMove');
    expect(mainSrc).toContain('blackjackPushSeq');
    expect(mainSrc).toContain('isDealerBust: dealerBusted');
    expect(mainSrc).toContain('isGinDiscardSnatch');
    // 4. Stage 10 Phase 1B Auditor & Audio catches locked (`[BUG-S10A-03/07]`, `[S10-AUD-ALPHA-01/02]`, `[S10-GIN-08]`):
    expect(mainSrc).toContain('isRockSteadyBroadcastGame');
    expect(mainSrc).toContain('bjMonMounted && bjMonMounted.feeds.length >= 2');
    expect(mainSrc).toContain('isGinRivalDrawAudioStep');
    expect(mainSrc).toContain("ev === 'chip_pot_sweep' && this.config.gameId === 'blackjack'");
    expect(mainSrc).toContain('careerDeferOffsetMs');
    expect(mainSrc).toContain('ginDockDelayMs');
  });

  it('locks Stage 10 Extension Lead invariants (PWA SW self-heal, Hint monitor preservation, Gin human draw acoustics, Flop cascade opts & Radio foley)', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    const updaterSrc = fs.readFileSync(path.resolve(__dirname, '../../src/pwa/updater.ts'), 'utf8');
    // 1. Stale SW boot self-heal preserving localStorage/IndexedDB:
    expect(updaterSrc).toContain('ccg_sw_auto_upd_target');
    // 2. Hint Coach (`activePopover === "hint"`) never wipes WebGL2 Studio Monitors:
    expect(mainSrc).toContain("this.activePopover !== null && this.activePopover !== 'hint'");
    // 3. Human Gin Draw acoustic discrimination + Hold'em Flop cascade opts + Radio foley:
    expect(mainSrc).toContain('ginHumanDrawKind');
    expect(mainSrc).toContain("playGinDrawAction?.(ginHumanDrawKind, 'south')");
    expect(mainSrc).toContain("isFlopCascade: pHud.street === 'flop'");
    expect(mainSrc).toContain("onClosePopover: () => {\n          void this.audioEngine.playMenuUiFoley('tray_close');");
    // 4. Blackjack 21+3 Side Bet + Main Hand showdown breakdown net parity (`-$510` vs `-$500` conflict kill):
    expect(mainSrc).toContain("handLabel: '21+3 Side Bet'");
    expect(mainSrc).toContain('handsNet + sideBetNet');
    // 5. Gin Rummy Take Discard never paints a duplicate phantom card over empty Discard (`step_70_shot_2`):
    expect(mainSrc).toContain("visual.feltGhostSlip.kind !== 'gin_upcard_take'");
    // 6. BJ top-pill bet includes 21+3 side bet & syncNorthStarTelemetry normalizes 2P BJ Dealer + Tablemates:
    expect(mainSrc).toContain('(hud?.currentBet ?? 0) + (hud?.sideBet21Plus3Chips ?? 0)');
    expect(mainSrc).toContain('const normRivalsForNs = normalizeCasinoVisualState(visual).rivals;');
  });

  it('locks Stage 11 Rock-Steady 0% Side-View Hearts & Crazy Eights + Shared Showdown/Oklahoma invariants in src/main.ts', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    // 1. Rock-steady Hearts (4P) & Crazy Eights (2-4P) zero-flip camera locks + cold-boot 915x412 ghost-room kill:
    expect(mainSrc).toContain("this.config.gameId === 'hearts' ||\n        this.config.gameId === 'crazy_eights'");
    expect(mainSrc).toContain("this.config?.gameId === 'hearts' ||\n        this.config?.gameId === 'crazy_eights'");
    expect(mainSrc).toContain('isRockSteadyColdOpenSkip');
    expect(mainSrc).not.toContain("reason: 'crazy_1v1_climax'");
    expect(mainSrc).toContain("mv.kind === 'hearts_broken' ||");
    expect(mainSrc).toContain("mv.kind === 'hearts_qspade' ||");
    // 2. Hearts Pass-3 monitor target highlight + plain-English top cornice + Stage 11 audio hooks:
    expect(mainSrc).toContain('turnMonitorActiveSeatId');
    expect(mainSrc).toContain("primaryText: heartsBroken ? '♥ BROKEN' : '♥ LOCKED'");
    expect(mainSrc).toContain("'Q♠ TAKEN'");
    expect(mainSrc).toContain("'Q♠ IN PLAY'");
    expect(mainSrc).toContain('playHeartsPassExchange');
    expect(mainSrc).toContain('playHeartsTrickSweep');
    expect(mainSrc).toContain('playCrazyEightsAction');
    expect(mainSrc).toContain('playLastCardAlert');
    // 3. Shared Critic Part 2 & Auditor closures (Oklahoma top pill, hollow Showdown monitors, CLUB $0 floor, Rulebook Z-hide, C8 Stock):
    expect(mainSrc).toContain('primaryText: `STOCK ${okStockCount}`');
    expect(mainSrc).toContain('keepRockSteadyShowdownMonitors');
    expect(mainSrc).toContain('isRockSteadyShowdownGame');
    expect(mainSrc).toContain('liveHoldemHeroStack');
    expect(mainSrc).toContain("activeStagePresetForPip === 'showdown_overhead'");
    expect(mainSrc).toContain('c8StockSecondary');
    expect(mainSrc).toContain('isRoundEndedC8');
    expect(mainSrc).toContain("document.body.dataset.fourColorSuits = effectiveFourColor ? '1' : '0'");
    expect(mainSrc).toContain("playCrazyEightsAction?.('stock_draw', 'south')");
    expect(mainSrc).toContain("playCrazyEightsAction?.('suit_declared', 'south')");
    expect(mainSrc).toContain('keepMonitorsOnRotate');
    expect(mainSrc).toContain('isMultiSeatRockSteadyShowdown');
    expect(mainSrc).toContain('heartsPassGlow');
    expect(mainSrc).toContain('heartsReceivedIds');
  });

  it('locks Stage 11 Round 2 Hearts/Crazy Eights choreography, audio dedupe & RC2 skip-monitor invariants in src/main.ts', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    // 1. Audio P2 Pass-3 4ms double card_slide & card_riffle collision kill + unified Wild-8 handler:
    expect(mainSrc).toContain('isRecentHeartsPassScrub');
    expect(mainSrc).toContain('playedSurfaceCardSlide');
    expect(mainSrc).toContain('isHeartsPassExchangeStep');
    expect(mainSrc).toContain('private handleWildSuitSelection(suit: Suit)');
    // 2. Hearts Pass-3 FROM arrival banner clears cleanly BEFORE Trick 1 leads:
    expect(mainSrc).toContain('if (isHeartsPassReveal) {\n          // Stage 11 R2 Critic Catch');
    // 3. Stage 11 R2 Action Club (`draw_stack`, `reverse_spin`, `skip_tap`) & Moon Watch wiring:
    expect(mainSrc).toContain("playCrazyEightsAction?.('draw_stack'");
    expect(mainSrc).toContain("playCrazyEightsAction?.('reverse_spin'");
    expect(mainSrc).toContain("playCrazyEightsAction?.('skip_tap'");
    expect(mainSrc).toContain('visual.crazyEightsHud?.lastActionClubBeat');
    expect(mainSrc).toContain('visual.heartsHud?.moonWatchSeatId');
    expect(mainSrc).toContain('MOON WATCH ·');
    // 4. RC2 `[RC1-P0-01]` Hold'em Skip-to-Next-Hand monitor lock + Stage 11 R2 `[S11R2-H-01/06/08]`:
    expect(mainSrc).toContain('keepMultiRivalOverheadOnSkip');
    expect(mainSrc).toContain('J♦ -10 · ♥ LOCKED');
    expect(mainSrc).toContain('passRevealDelayMs');
    expect(mainSrc).toContain('BREAKS ♥');
    expect(mainSrc).toContain('keepMultiSeatXRayOverhead');
    expect(mainSrc).toContain('keepRockSteadyOnNextHand');
    // 5. Critic C8 #4/#7: Keep STOCK visible during 1 CARD! alert & read Action Club CW/CCW directly from c8Hud + Clockwise/Counter-Clockwise:
    expect(mainSrc).toContain('const c8StockSecondary = !isRoundEndedC8 ? `STOCK ${c8StockCount}` : undefined;');
    expect(mainSrc).toContain('Counter-Clockwise|Clockwise|CCW|CW');
  });

  it('locks Stage 12 Rock-Steady Old Maid & Classic War tripod, 1-tap donor pluck, S12-PRE-01 clearHint & audio invariants in src/main.ts', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    // 1. Producer Live P0 Tripod Lock & Solo 0-deg Showdown / Next-Hand / X-Ray / S12A-04 CPU-loop monitor locks:
    expect(mainSrc).toContain('const isRoutineTripodLock = Boolean(');
    expect(mainSrc).toContain('const keepSoloZeroDegOnNextHand = Boolean(');
    expect(mainSrc).toContain('const isSoloZeroDegShowdown = Boolean(');
    expect(mainSrc).toContain('const keepSoloZeroDegXRay = Boolean(');
    expect(mainSrc).toContain('const shouldTrackDownToFelt = false;');
    // 2. [S12-OM-06] 3P/4P Old Maid 1-tap projected blind-slot hit-testing works even in overhead_felt_action:
    expect(mainSrc).toContain('hasProjectedSlots: true');
    expect(mainSrc).toContain('(bounds.hasProjectedSlots || !donorIsOffscreen) &&');
    // 3. Stage 12 Old Maid & Classic War live top cornice (zero OMTV/WBN broadcast jargon):
    expect(mainSrc).toContain("primaryText: 'FINAL TWO'");
    expect(mainSrc).toContain('primaryText: `⚔ WAR #${depth}`');
    expect(mainSrc).not.toContain('OMTV');
    expect(mainSrc).not.toContain('WBN');
    // 4. Stage 12 Old Maid & Classic War audio hooks:
    expect(mainSrc).toContain("playOldMaidBeat?.('donor_pluck'");
    expect(mainSrc).toContain("playOldMaidBeat?.('safe_exit'");
    expect(mainSrc).toContain("playOldMaidBeat?.('queen_caught'");
    expect(mainSrc).toContain("playOldMaidBeat?.('final_two_enter')");
    expect(mainSrc).toContain("playWarAction?.('war_tie_depth'");
    expect(mainSrc).toContain("playWarAction?.('war_near_miss'");
    // 5. [S12-PRE-01] Closing Hint Coach cleanly clears structured hint in controller + tableStage:
    expect(mainSrc).toContain('this.controller.clearHint?.();');
    expect(mainSrc).toContain('this.controller?.clearHint?.();');
    // 6. [PRODUCER LIVE P0] Blackjack Shoe-Reshuffle Empty-Table Killer & resetForNextBlackjackHand unhide:
    expect(mainSrc).toContain('const hasLiveBlackjackCardsOnTable = Boolean(');
    expect(mainSrc).toContain('if (!hasLiveBlackjackCardsOnTable) {\n          director?.triggerBlackjackReshuffleCeremony?.();');
    expect(mainSrc).toContain('this.getTableStageExt().setHandVisible?.(true);');
  });

  it('locks Stage 13 Ultra Chunk 1 Lead invariants (oldMaidHud donor sync, 6-state PiP reaction & BJ BUST hold, Radio monitor preservation, 6-Max empty-chair guard & Go Fish 3P TV monitor lock)', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    const orchSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/orchestration/TableCameraOrchestrator.ts'),
      'utf8',
    );
    // 1. S13-BACK-03: 4P Old Maid donor highlight telemetry forwarded to BroadcastDirector:
    expect(mainSrc).toContain('oldMaidHud: visual.oldMaidHud ?? null,');
    // 2. Stage 13 6-state persistent PiP reaction & anti-dead-stare thinking gaze + Clutch Spotlight & Boss Crown Victory:
    expect(mainSrc).toContain('getActiveClutchSpotlightLevel');
    expect(mainSrc).toContain('playClutchAnticipationHush');
    expect(mainSrc).toContain('playClutchDecidingCardImpact');
    expect(mainSrc).toContain('playReactionTellFoley');
    expect(mainSrc).toContain('playBossCrownVictory');
    expect(mainSrc).toContain("desiredRaw = 'busted_groan';");
    expect(mainSrc).toContain("desiredRaw = 'study_cards';");
    // 3. [U1-UI-04B] Opening bottom-half Club Radio (`activePopover === 'music'`) preserves top Studio Monitors:
    expect(mainSrc).toContain(
      "this.activePopover !== null && this.activePopover !== 'hint' && this.activePopover !== 'music'",
    );
    // 4. [BUG-TESTER-14] 6-Max Hold'em eliminated/departed North seat camera guard & [BUG-TESTER-27] Go Fish 3P TV monitor lock:
    expect(mainSrc).toContain('const survivingRivals = normVisual.rivals.filter(');
    expect(mainSrc).toContain('const fallbackLiveRival = activeRivals[0] ?? survivingRivals[0] ?? normVisual.rivals[0];');
    expect(mainSrc).toContain('this.broadcastDirector.clearPipReactionFeed?.();');
    // 5. Complete BroadcastAudioBridge hooks for Stage 13:
    expect(orchSrc).toContain('playClutchAnticipationHush:');
    expect(orchSrc).toContain('playClutchDecidingCardImpact:');
    expect(orchSrc).toContain('playReactionTellFoley:');
    expect(orchSrc).toContain('playBossCrownVictory:');
  });

  it('locks Stage 14 Final Gold Master Lead invariants (Felt Max replacing wide Table View, [BUG-TESTER-53] side-pot tie guard, 3-Tier Victory Celebrations & First-Time 15s Beginner Quick-Start)', () => {
    const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main.ts'), 'utf8');
    // 1. Felt Max routes `classic_seated` mode to pure `overhead_felt_action` (`steepTableOnlyOverhead: true`) with PiP/Dual Monitors cleared:
    expect(mainSrc).toContain("if (viewMode === 'classic_seated') {");
    expect(mainSrc).toContain("preset: 'overhead_felt_action',\n        steepTableOnlyOverhead: true,");
    // 2. [BUG-TESTER-53 P0]: Multi-pot side-pot net loss never flagged as `isSplitPot: true` (`[PUSH]`):
    expect(mainSrc).toContain('(pokerXRay.sidePots[0]?.winnerSeatIds?.length ?? 0) > 1');
    expect(mainSrc).toContain("summary.handOutcome?.heroOutcome !== 'loss'");
    // 3. 3-Tier Effort-Scaled Victory Celebrations (`resolveVictoryCelebrationPlan` -> `triggerVictorySpectacle` + `playVictoryCelebration`):
    expect(mainSrc).toContain('resolveVictoryCelebrationPlan({');
    expect(mainSrc).toContain('triggerVictorySpectacle?.(resolvedVictoryPlan)');
    expect(mainSrc).toContain('playVictoryCelebration(resolvedVictoryPlan)');
    // 4. First-Time Upfront 15-Second Beginner Quick-Start auto-popup before CPU loop runs:
    expect(mainSrc).toContain('!hasSeenGameQuickStart(this.config.gameId, this.save)');
    expect(mainSrc).toContain('mountBeginnerQuickStartOverlay(this.config.gameId, {');
  });
});
