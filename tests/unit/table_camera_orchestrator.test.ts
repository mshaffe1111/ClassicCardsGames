import { describe, expect, it, vi } from 'vitest';
import {
  buildStageMultiFeedPayloads,
  createCompleteBroadcastAudioBridge,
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
  });

  it('enforces 4-Beat TV Pre-Action Think Pause floors (never 0ms on camera cut, crisp ~22-32s hand cadence)', () => {
    // Routine default Broadcast turn MUST hold >= 500ms before play
    expect(resolvePreActionThinkDelayMs(0, 'broadcast', false)).toBeGreaterThanOrEqual(500);
    expect(resolvePreActionThinkDelayMs(720, 'broadcast', false)).toBe(720);
    // Tough tank spot in default Broadcast MUST hold 1,450–2,500ms before play
    expect(resolvePreActionThinkDelayMs(500, 'broadcast', true)).toBe(1450);
    expect(resolvePreActionThinkDelayMs(2200, 'broadcast', true)).toBe(2200);
    expect(resolvePreActionThinkDelayMs(5000, 'broadcast', true)).toBe(2500);
    // Relaxed scales up cleanly; Fast scales down while staying visible
    expect(resolvePreActionThinkDelayMs(2000, 'relaxed', true)).toBe(2500);
    expect(resolvePreActionThinkDelayMs(2000, 'fast', true)).toBe(900);
    // [BUG-P2-PACE-DOUBLE-SCALE] Already-scaled Gameplay preActionThinkMs clamps without double-multiplying!
    expect(resolvePreActionThinkDelayMs(1080, 'fast', true, true)).toBe(1080);
    expect(resolvePreActionThinkDelayMs(420, 'fast', false, true)).toBe(420);
    expect(resolvePreActionThinkDelayMs(2600, 'relaxed', true, true)).toBe(2600);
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
});
