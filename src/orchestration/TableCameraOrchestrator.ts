/**
 * Stage 2.0 Lead Architectural Extraction:
 * Pure, unit-tested camera-routing, multi-feed scissor payload, 4-beat pre-action think timing,
 * and compile-time-complete `Required<BroadcastAudioBridge>` orchestration extracted out of `src/main.ts`.
 *
 * Prevents `src/main.ts` integration regressions (q36_04 resize clobber, silent unhooked audio callbacks,
 * duplicate PiP/Dual-Monitor feeds, and accidental zero-ms CPU pre-action pacing collapse).
 */

import type { AudioEngine, AnySeatCompass } from '../audio';
import type {
  BroadcastAudioBridge,
  BroadcastDirector,
} from '../presentation';
import type { CameraIntensityMode, TablePaceSetting } from '../storage/saveStore';
import type { TableSceneVisualState } from '../games/adapter';

export interface TableCamStageActionInput {
  snapActive: boolean;
  snapLocked: boolean;
  isPlayableTopdown: boolean;
  activePreset: string | null | undefined;
  hasActiveShowdownSummary: boolean;
  oldMaidEyesOverCardsDonor: string | null;
  isActiveSplitDuel: boolean;
}

export type TableCamStageDirective =
  | { kind: 'preserve_showdown_overhead'; blendMs: number }
  | { kind: 'preserve_old_maid_eyes_over_cards'; compass: string; blendMs: number }
  | { kind: 'preserve_active_split_duel' }
  | { kind: 'apply_table_cam'; active: boolean; locked: boolean; blendMs: number; syncViewModeAfter: boolean };

export interface TableCamStageActionResult {
  bodyTableCamActive: boolean;
  bodyHandHiddenTableCam: boolean;
  directive: TableCamStageDirective;
}

/**
 * Pure transition resolver for `applyTableCamSnapshotToStage`.
 * Locks `q36_04` (never clobbering an active Plate 05/06 `split_screen_duel` on resize)
 * and keeps playable `topdown` Overhead from hiding `.parlor-thumb-console` / Sort controls.
 */
export function resolveTableCamStageAction(
  input: TableCamStageActionInput,
): TableCamStageActionResult {
  const bodyTableCamActive = input.snapActive && !input.isPlayableTopdown;
  const bodyHandHiddenTableCam =
    input.activePreset === 'macro_felt' || input.activePreset === 'showdown_overhead';

  if (!input.snapActive && input.hasActiveShowdownSummary) {
    return {
      bodyTableCamActive,
      bodyHandHiddenTableCam,
      directive: { kind: 'preserve_showdown_overhead', blendMs: 240 },
    };
  }
  if (!input.snapActive && input.oldMaidEyesOverCardsDonor && !input.isActiveSplitDuel) {
    const compass = input.oldMaidEyesOverCardsDonor.split(':')[1] || 'north';
    return {
      bodyTableCamActive,
      bodyHandHiddenTableCam,
      directive: { kind: 'preserve_old_maid_eyes_over_cards', compass, blendMs: 320 },
    };
  }
  if (!input.snapActive && input.isActiveSplitDuel) {
    return {
      bodyTableCamActive,
      bodyHandHiddenTableCam,
      directive: { kind: 'preserve_active_split_duel' },
    };
  }
  return {
    bodyTableCamActive,
    bodyHandHiddenTableCam,
    directive: {
      kind: 'apply_table_cam',
      active: input.snapActive,
      locked: input.snapLocked,
      blendMs: 240,
      syncViewModeAfter: !input.snapActive,
    },
  };
}

export interface StageRectNorm {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StagePipFeedPayload {
  seatOrId: string;
  rectNorm: StageRectNorm;
  label: string;
  shallowDofBokeh: boolean;
  framingMode?: 'headshot_telephoto' | 'bust';
}

export interface StageDualMonitorFeedPayload {
  seatOrId: string;
  rectNorm: StageRectNorm;
  label: string;
  isSelected: boolean;
  isTargetable: boolean;
}

export interface StageMultiFeedSyncPayloads {
  pipFeed: StagePipFeedPayload | null;
  dualMonitorFeeds: StageDualMonitorFeedPayload[] | null;
}

/**
 * Pure zero-duplicate scissor feed payload builder for WebGL2 PiP & Dual / 3-Up Straight-On Rival Monitors.
 * Guarantees all monitor `seatOrId` values are distinct (`2` or `3` feeds) AND structurally blocks
 * any PiP feed whose seat is already visible in the primary 3D main camera (`visibleMainPassSeatIds`)
 * so the same character (e.g. Dealer Hector in Portrait Blackjack) can NEVER render twice on screen!
 */
export function buildStageMultiFeedPayloads(
  bcRender: ReturnType<BroadcastDirector['getRenderState']>,
  isPortrait: boolean,
  visibleMainPassSeatIds?: readonly string[],
): StageMultiFeedSyncPayloads {
  const visibleSet = new Set(
    (visibleMainPassSeatIds ?? [])
      .map((id) => (id ?? '').trim().toLowerCase())
      .filter((id) => id.length > 0),
  );
  let pipFeed: StagePipFeedPayload | null = null;
  if (bcRender.pipFeed?.active && bcRender.pipFeed.seatId) {
    const normPipId = bcRender.pipFeed.seatId.trim().toLowerCase();
    const isDuplicateMainSeat =
      visibleSet.has(normPipId) ||
      (normPipId === 'dealer' && (visibleSet.has('north') || visibleSet.has('dealer')));
    if (!isDuplicateMainSeat) {
      const pipExt = bcRender.pipFeed as typeof bcRender.pipFeed & {
        rectNorm?: StageRectNorm;
        framingMode?: 'headshot_telephoto' | 'bust';
      };
      pipFeed = {
        seatOrId: bcRender.pipFeed.seatId,
        rectNorm:
          pipExt.rectNorm ??
          (isPortrait
            ? { x: 0.56, y: 0.13, w: 0.41, h: 0.18 }
            : { x: 0.74, y: 0.14, w: 0.24, h: 0.34 }),
        label: bcRender.pipFeed.name,
        // Producer 12:22 PM Zero-Blur Mandate: kill artificial shallow-DoF bokeh double-blur on live PiP feeds!
        shallowDofBokeh: false,
        framingMode: pipExt.framingMode ?? 'headshot_telephoto',
      };
    }
  }

  let dualMonitorFeeds: StageDualMonitorFeedPayload[] | null = null;
  if (bcRender.dualMonitors?.active && bcRender.dualMonitors.feeds.length >= 2) {
    const rawFeeds = bcRender.dualMonitors.feeds.slice(0, 5);
    const seenIds = new Set<string>();
    const uniqueFeeds = rawFeeds.filter((f) => {
      const id = (f.seatId ?? '').trim();
      if (!id || seenIds.has(id.toLowerCase())) return false;
      seenIds.add(id.toLowerCase());
      return true;
    });
    if (uniqueFeeds.length === rawFeeds.length && uniqueFeeds.length >= 2) {
      const count = uniqueFeeds.length;
      const computeUniformRow = (n: number, marginX: number, gap: number, y: number, h: number): StageRectNorm[] => {
        const w = (1 - marginX * 2 - gap * (n - 1)) / n;
        return Array.from({ length: n }, (_, i) => ({
          x: Number((marginX + i * (w + gap)).toFixed(4)),
          y,
          w: Number(w.toFixed(4)),
          h,
        }));
      };
      const defaultPortraitRects =
        count >= 3
          ? computeUniformRow(count, 0.025, 0.017, 0.13, 0.22)
          : [
              { x: 0.04, y: 0.15, w: 0.44, h: 0.24 },
              { x: 0.52, y: 0.15, w: 0.44, h: 0.24 },
            ];
      const defaultWideRects =
        count >= 4
          ? computeUniformRow(count, 0.025, 0.012, 0.10, 0.28)
          : count === 3
            ? computeUniformRow(3, 0.04, 0.018, 0.11, 0.34)
            : [
                { x: 0.08, y: 0.12, w: 0.40, h: 0.36 },
                { x: 0.52, y: 0.12, w: 0.40, h: 0.36 },
              ];
      dualMonitorFeeds = uniqueFeeds.map((feed, idx) => {
        const feedExt = feed as typeof feed & { rectNorm?: StageRectNorm };
        return {
          seatOrId: feed.seatId,
          rectNorm:
            feedExt.rectNorm ??
            (isPortrait ? defaultPortraitRects[idx] : defaultWideRects[idx]),
          label: feed.name,
          isSelected: feed.isSelected,
          isTargetable: feed.isTargetable,
        };
      });
    }
  }

  return { pipFeed, dualMonitorFeeds };
}

export interface PlayerTurnShotEligibilityInput {
  mode: string;
  hasDirector: boolean;
  hasVisual: boolean;
  hasActiveShowdownSummary: boolean;
  isFolioOpen: boolean;
  isThumbCamDragging: boolean;
  hasCustomCameraOrbit: boolean;
  tableCamActive: boolean;
  isTopdown: boolean;
  isHeadTurnPov?: boolean;
  cameraIntensity: CameraIntensityMode;
  oldMaidEyesOverCardsDonor: string | null;
  goFishTargetLockKey: string | null;
}

/**
 * Pure guard deciding whether Broadcast's player-turn / beat camera request is allowed to execute.
 */
export function isPlayerTurnShotEligible(input: PlayerTurnShotEligibilityInput): boolean {
  if (!input.hasDirector || !input.hasVisual || input.mode !== 'table') return false;
  if (input.hasActiveShowdownSummary || input.isFolioOpen) return false;
  if (input.isThumbCamDragging || input.hasCustomCameraOrbit) return false;
  if (input.tableCamActive || input.isTopdown || input.isHeadTurnPov) return false;
  if (input.cameraIntensity === 'steady') return false;
  if (input.oldMaidEyesOverCardsDonor || input.goFishTargetLockKey) return false;
  return true;
}

/**
 * Stage 5 Human-Readable TV Acting Rhythm pre-action think pause resolver:
 * Ensures CPUs NEVER act instantaneously on a camera cut (`0ms`) and players clearly see WHO is thinking
 * BEFORE any card or chip moves.
 * Routine default Broadcast plays hold `>= 1,550ms` after cutting to `0°` Iso Cam; tough tank decisions hold `2,750–4,200ms`.
 */
export function resolvePreActionThinkDelayMs(
  baseThinkMs: number,
  pacePreset: TablePaceSetting,
  isTankDecision = false,
  baseAlreadyScaled = false,
): number {
  const safeBase = Number.isFinite(baseThinkMs) ? Math.max(0, baseThinkMs) : isTankDecision ? 2900 : 1650;
  if (pacePreset === 'fast') {
    const fastFloor = isTankDecision ? 750 : 300;
    const scaled = baseAlreadyScaled ? safeBase : safeBase * 0.42;
    return Math.round(Math.max(fastFloor, Math.min(1250, scaled)));
  }
  if (pacePreset === 'relaxed') {
    const relaxedFloor = isTankDecision ? 3200 : 2100;
    const scaled = baseAlreadyScaled ? safeBase : safeBase * 1.25;
    return Math.round(Math.max(relaxedFloor, Math.min(5000, scaled)));
  }
  // Default `broadcast` pace: calm, unmistakable televised human arrival & think pause!
  const broadcastFloor = isTankDecision ? 2750 : 1550;
  return Math.round(Math.max(broadcastFloor, Math.min(4200, safeBase)));
}

/**
 * Stage 5 `#7` Active-Play vs. Spectate/Showdown Drama Gate (cross-game across all 8 games):
 * While Hero is actively playing in the hand, keep broadcast calm, clean, and predictable clockwise.
 * Unleash full rival-vs-rival split-screens, diagonal duels, and multi-cam back-and-forth when
 * Hero has folded/is spectating, is All-In, is in Showdown, or is in a true War/Old Maid climax!
 */
export function isHeroSpectatingOrShowdown(
  visual: TableSceneVisualState | null | undefined,
): boolean {
  if (!visual) return false;
  const part =
    visual.heroParticipationState ?? visual.northStarTelemetry?.heroParticipationState;
  if (
    part === 'spectating_folded' ||
    part === 'spectating_allin' ||
    part === 'spectating_cleared'
  ) {
    return true;
  }
  if (visual.phase === 'hand_over' || visual.phase === 'match_over') return true;
  if (visual.spectatorFlow?.active) return true;
  if (visual.pokerHud) {
    const humanSeat = visual.pokerHud.seatStacks?.find((s) => s.seatId === 'human');
    if (
      visual.pokerHud.phase === 'all_in_runout' ||
      visual.pokerHud.phase === 'hand_over' ||
      visual.pokerHud.phase === 'match_over' ||
      visual.pokerHud.isAllInRunout ||
      Boolean(visual.pokerHud.showdownReveal) ||
      Boolean(humanSeat?.folded) ||
      Boolean(humanSeat?.allIn)
    ) {
      return true;
    }
  }
  if (
    visual.northStarTelemetry?.pokerAllInSplit?.active ||
    visual.northStarTelemetry?.oldMaidFinalDraw?.active
  ) {
    return true;
  }
  if (
    visual.gameId === 'blackjack' &&
    (visual.blackjackHud?.phase === 'dealer_peek' || visual.blackjackHud?.phase === 'hand_over')
  ) {
    return true;
  }
  if (visual.gameId === 'classic_war') {
    if (visual.warFourthCardReveal || visual.northStarTelemetry?.warFourthCardReveal) {
      return true;
    }
    const warStage = (visual.warChoreography as { stage?: string } | null | undefined)?.stage ?? '';
    if (
      warStage === 'declare_buildup' ||
      warStage === 'war_tie_clash' ||
      warStage === 'war_4th_card_reveal' ||
      warStage === 'spoils_reveal'
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Stage 5 `#12` Physical Card-Laydown Overhead Reveal Detector:
 * Returns true only when an actual physical set/book/pair/meld/street/trick laydown occurs on the felt
 * that earns cutting to Above-Table Overhead — stopping frantic 650ms mid-turn ping-pong on routine moves!
 */
export function hasPhysicalCardLaydownBeat(
  visual: TableSceneVisualState | null | undefined,
  stepRes?: {
    directorBeats?: ReadonlyArray<{ kind: string }>;
    completedTrickHold?: unknown;
  } | null,
): boolean {
  if (!visual) return false;
  if (
    visual.laydownRevealBeat?.requestOverheadCam ||
    visual.northStarTelemetry?.laydownRevealBeat?.requestOverheadCam ||
    Boolean(visual.warFourthCardReveal || visual.northStarTelemetry?.warFourthCardReveal)
  ) {
    return true;
  }
  if (stepRes?.completedTrickHold) return true;
  if (visual.ginShowdownSequence) return true;
  const microKind = visual.microVictoryBeat?.kind ?? '';
  if (
    microKind === 'go_fish_book' ||
    microKind === 'old_maid_pair' ||
    microKind === 'gin_meld_formed' ||
    microKind === 'hearts_qspade' ||
    microKind === 'hearts_broken' ||
    microKind === 'wild_eight_slam' ||
    microKind === 'war_royal_clash'
  ) {
    return true;
  }
  const beats = stepRes?.directorBeats ?? [];
  for (const beat of beats) {
    const k = beat.kind;
    if (
      k === 'go_fish_book' ||
      k === 'old_maid_pair' ||
      k === 'gin_knock' ||
      k === 'undercut' ||
      k === 'gin_meld' ||
      k === 'poker_flop' ||
      k === 'poker_turn' ||
      k === 'poker_river' ||
      k === 'hand_showdown_start' ||
      k === 'hearts_queen_drop' ||
      k === 'shoot_the_moon' ||
      k === 'war_tie_clash' ||
      k === 'war_tie_buildup' ||
      k === 'war_spoils_reveal' ||
      k === 'wild_eight_slam'
    ) {
      return true;
    }
  }
  if (
    visual.gameId === 'blackjack' &&
    (visual.blackjackHud?.phase === 'dealer_peek' || visual.blackjackHud?.phase === 'hand_over')
  ) {
    return true;
  }
  return false;
}

/**
 * Resolves a human-readable broadcast PiP status label after a rival acts (eliminates `[BUG-P2-S20-05]` dev `"ACTED"` string).
 */
export function resolvePipReactionStatusLabel(
  spokenIntent?: string | null,
  rivalBadgeOrStatus?: string | null,
  beatFallback?: string | null,
): string {
  const cleanBadge = (rivalBadgeOrStatus ?? '').trim();
  if (cleanBadge && cleanBadge.length <= 18 && !/^\$?\d/.test(cleanBadge)) {
    return cleanBadge.toUpperCase();
  }
  switch (spokenIntent) {
    case 'all_in':
      return 'ALL-IN';
    case 'raise':
      return 'RAISE';
    case 'call':
      return 'CALL';
    case 'check':
      return 'CHECK';
    case 'fold':
      return 'FOLD';
    case 'hit':
      return 'HIT';
    case 'stand':
      return 'STAND';
    case 'bust':
      return 'BUST';
    case 'gofish_ask':
      return 'ASKING';
    case 'gofish_hit':
      return 'MATCHED';
    case 'gofish_fish':
      return 'GO FISH';
    case 'win':
    case 'cheer':
      return 'WINNING';
    case 'loss':
    case 'salty':
      return 'RATTLED';
    case 'bluff':
      return 'POKER FACE';
    case 'thinking':
      return 'THINKING';
    default: {
      const fb = (beatFallback ?? '').trim();
      return fb && fb.toUpperCase() !== 'ACTED' ? fb.toUpperCase() : 'WATCHING';
    }
  }
}

export interface BroadcastAudioBridgeDeps {
  audioEngine: AudioEngine;
  getVisualState: () => TableSceneVisualState | null;
  onStareDownFired: (opts?: Parameters<NonNullable<BroadcastAudioBridge['startStareDown']>>[0]) =>
    Parameters<NonNullable<AudioEngine['startStareDown']>>[0];
  onCutCardFlickFired: () => void;
}

/**
 * Compile-time COMPLETE `Required<BroadcastAudioBridge>` factory.
 * Adding any new method to `BroadcastAudioBridge` without wiring it here immediately fails `tsc --noEmit` —
 * permanently eliminating Release-A's silent unhooked bridge callback bug (`src/main.ts:1936-1984`).
 */
export function createCompleteBroadcastAudioBridge(
  deps: BroadcastAudioBridgeDeps,
): Required<BroadcastAudioBridge> & {
  playClutchAnticipationHush: (_gameId: string, intensity01?: number) => Promise<void> | undefined;
  playClutchDecidingCardImpact: (_gameId: string, heroWon: boolean) => Promise<void> | undefined;
  playReactionTellFoley: (mascotId: string, emotion: string) => Promise<void> | undefined;
  playBossCrownVictory: (_venueId?: string) => Promise<void> | undefined;
} {
  const { audioEngine } = deps;
  const isCasualLowTensionGame = (): boolean => {
    const gameId = deps.getVisualState()?.gameId;
    return gameId === 'go_fish' || gameId === 'classic_war' || gameId === 'crazy_eights';
  };
  return {
    // Stage 5 `#6`: Never swamp casual games (Go Fish / War / Crazy Eights) with muffled tension-drone lowpass!
    setBroadcastTensionMix: (t, ms) =>
      audioEngine.setBroadcastTensionMix(isCasualLowTensionGame() ? 0 : t, ms),
    triggerPreRevealSilenceDrop: (ms) => audioEngine.triggerPreRevealSilenceDrop(ms),
    setTableCamAudioMorph: (active) => audioEngine.setTableCamAudioMorph(active),
    // Stage 4 Producer Mandate: 100% ZERO talking/vocal animal audio anywhere in the game.
    playAnimalVocal: () => undefined,
    playMicroTactileTick: (kind) => audioEngine.playMicroTactileTick(kind),
    syncAtmosphereAmbience: (mood) => audioEngine.syncAtmosphereAmbience(mood),
    setCasinoSuspenseMode: (mode, ms) => audioEngine.setCasinoSuspenseMode(mode, ms),
    startStareDown: (opts) => {
      const merged = deps.onStareDownFired(opts);
      return audioEngine.startStareDown?.(merged);
    },
    stopStareDown: (ms) => audioEngine.stopStareDown?.(ms),
    playPokerFlopCascade: (ms) => audioEngine.playPokerFlopCascade?.(ms),
    playPokerStreetReveal: (street, isAllIn) =>
      audioEngine.playPokerStreetReveal?.(street, isAllIn),
    playPokerRabbitHuntReveal: () => audioEngine.playPokerRabbitHuntReveal?.(),
    playBlackjackShoeHit: (hitIndex, seatCompass) =>
      audioEngine.playBlackjackShoeHit?.(hitIndex, seatCompass),
    playEquitySwingTick: (favoredHuman) =>
      audioEngine.playEquitySwingTick?.(favoredHuman),
    setTableHeatTier: (tier) => audioEngine.setTableHeatTier?.(tier),
    setPotGravityMix: (potBigBlinds) => audioEngine.setPotGravityMix?.(potBigBlinds),
    // Stage 5 `#6`: Never fire rapid 2–3x/sec heartbeat ticks in casual Go Fish / War / Crazy Eights endgames!
    setTensionHeartbeatBpm: (bpm) =>
      audioEngine.setTensionHeartbeatBpm?.(isCasualLowTensionGame() ? null : bpm),
    playBroadcastSplitScreenStinger: (kind) =>
      audioEngine.playBroadcastSplitScreenStinger?.(kind),
    playBroadcastCrowdReaction: (kind, intensity01) =>
      audioEngine.playBroadcastCrowdReaction?.(kind, intensity01),
    setCameraPerspectiveMix: (perspective, opts) =>
      audioEngine.setCameraPerspectiveMix(perspective, opts),
    setBroadcastStyle: (style) =>
      audioEngine.setBroadcastStyle?.(style),
    playBroadcastChannelIdent: (styleOverride) =>
      audioEngine.playBroadcastChannelIdent?.(styleOverride),
    // Stage 5 `#1` Producer Mandate: Silence the annoying light-flash wipe sound completely!
    playBroadcastWipe: () => undefined,
    playBroadcastLowerThirdTick: () =>
      audioEngine.playBroadcastLowerThirdTick?.(),
    playBroadcastInstantReplaySting: () =>
      audioEngine.playBroadcastInstantReplaySting?.(),
    playBroadcastDramaticRiser: (intensityOrSilenceDropMs) =>
      audioEngine.playBroadcastDramaticRiser?.(intensityOrSilenceDropMs),
    playBroadcastDramaMoment: (kind) =>
      (
        audioEngine as AudioEngine & {
          playBroadcastDramaMoment?: (k: typeof kind) => Promise<void>;
        }
      ).playBroadcastDramaMoment?.(kind),
    playBlackjackCutCardFlick: () => {
      deps.onCutCardFlickFired();
      return audioEngine.playBlackjackCutCardFlick?.();
    },
    playFlashBluffReveal: (reactorCount) => {
      const vis = deps.getVisualState();
      const rivals = vis?.rivals ?? [];
      const tiltedIds = vis?.pokerHud?.flashedBluffResult?.tiltedSeatIds;
      const count = Math.max(1, Math.min(5, Math.round(reactorCount ?? (tiltedIds?.length || 2))));
      const selectedRivals =
        tiltedIds && tiltedIds.length > 0
          ? rivals.filter((r) => tiltedIds.includes(r.playerId)).slice(0, count)
          : rivals.slice(0, count);
      const reactors = selectedRivals.map((r) => ({
        mascotId: r.mascotId,
        seatCompass: (r.seatCompass6Max ?? r.seatCompass ?? r.compass ?? 'north') as AnySeatCompass,
      }));
      return audioEngine.playFlashBluffReveal?.(reactors.length > 0 ? reactors : undefined);
    },
    playClutchAnticipationHush: (_gameId, intensity01) =>
      (
        audioEngine as AudioEngine & {
          playClutchAnticipationHush?: (i?: number) => Promise<void>;
        }
      ).playClutchAnticipationHush?.(intensity01),
    playClutchDecidingCardImpact: (_gameId, heroWon) =>
      (
        audioEngine as AudioEngine & {
          playClutchDecidingCardImpact?: (outcome: 'win' | 'loss' | 'shock') => Promise<void>;
        }
      ).playClutchDecidingCardImpact?.(heroWon ? 'win' : 'loss'),
    playReactionTellFoley: (mascotId, emotion) => {
      const vis = deps.getVisualState();
      const rv = vis?.rivals?.find((r) => r.mascotId === mascotId);
      const compass = (rv?.seatCompass6Max ?? rv?.seatCompass ?? rv?.compass ?? 'north') as AnySeatCompass;
      return (
        audioEngine as AudioEngine & {
          playReactionTellFoley?: (reaction: string, seatCompass?: AnySeatCompass) => Promise<void>;
        }
      ).playReactionTellFoley?.(String(emotion ?? ''), compass);
    },
    playBossCrownVictory: (_venueId) =>
      (
        audioEngine as AudioEngine & {
          playBossCrownVictory?: () => Promise<void>;
        }
      ).playBossCrownVictory?.(),
  };
}
