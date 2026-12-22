import { createGameRng, type CardPhysicsRng } from '../cardPhysicsRng';
import type {
  CpuMemory,
  GameState,
  GoFishAction,
  GoFishConfig,
  HandHistoryEvent,
  MoveHint,
  PostHandAnalysis,
  Rank,
} from '../../core/types';
import {
  chooseCpuAction,
  cloneCpuMemory,
  computeMoveHint,
  createCpuMemory,
  toCpuPublicView,
  updateCpuMemory,
} from './ai';
import { analyzeHand, gradeHumanAskDecision } from './analysis';
import {
  applyGoFishAction,
  cloneGameState,
  createInitialGameState,
  getCapableRanks,
  recoverGoFishStuckState,
} from './rules';

const MAX_GO_FISH_UNDO_DEPTH = 6;

interface UndoSnapshot {
  state: GameState;
  cpuMemories: Record<string, CpuMemory>;
}

export interface SessionStepResult {
  action: GoFishAction;
  newEvents: HandHistoryEvent[];
  state: GameState;
}

export type SessionListener = (state: GameState, newEvents: HandHistoryEvent[]) => void;

/**
 * Selects the default opponent target for a human turn:
 * non-empty opponent with the highest current score (tie-break clockwise seat order).
 */
export function getDefaultTargetId(state: GameState): string | undefined {
  const humanIndex = state.players.findIndex((p) => p.isHuman);
  const orderedOpponents: typeof state.players = [];
  for (let offset = 1; offset < state.players.length; offset += 1) {
    const idx = (Math.max(0, humanIndex) + offset) % state.players.length;
    const p = state.players[idx];
    if (!p.isHuman && p.hand.length > 0) {
      orderedOpponents.push(p);
    }
  }

  if (orderedOpponents.length === 0) return undefined;
  let best = orderedOpponents[0];
  for (let i = 1; i < orderedOpponents.length; i += 1) {
    if (orderedOpponents[i].score > best.score) {
      best = orderedOpponents[i];
    }
  }
  return best.id;
}

export class GoFishSession {
  private state: GameState;
  private cpuMemories: Record<string, CpuMemory>;
  private memRng: CardPhysicsRng;
  private undoStack: UndoSnapshot[] = [];
  private listeners: Set<SessionListener> = new Set();

  constructor(config: GoFishConfig, humanName: string = 'You') {
    this.state = createInitialGameState(config, humanName);
    this.memRng = createGameRng(config.seed, 0x4d454d);
    this.cpuMemories = {};
    this.initCpuMemories();
    this.syncCpuMemories();
  }

  private initCpuMemories(): void {
    this.cpuMemories = {};
    for (const p of this.state.players) {
      if (!p.isHuman) {
        this.cpuMemories[p.id] = createCpuMemory(
          p.id,
          this.state.config.difficulty,
          this.state.handNumber,
        );
      }
    }
  }

  private cloneAllCpuMemories(): Record<string, CpuMemory> {
    const out: Record<string, CpuMemory> = {};
    for (const [id, mem] of Object.entries(this.cpuMemories)) {
      out[id] = cloneCpuMemory(mem);
    }
    return out;
  }

  private syncCpuMemories(): void {
    for (const p of this.state.players) {
      if (p.isHuman) continue;
      const existing =
        this.cpuMemories[p.id] ??
        createCpuMemory(p.id, this.state.config.difficulty, this.state.handNumber);
      const minSeq =
        existing.handNumber === this.state.handNumber ? existing.lastSeenSeq : 0;
      const view = toCpuPublicView(this.state, p.id, minSeq);
      this.cpuMemories[p.id] = updateCpuMemory(existing, view, this.memRng);
    }
  }

  private notify(newEvents: HandHistoryEvent[]): void {
    for (const listener of this.listeners) {
      listener(this.state, newEvents);
    }
  }

  subscribe(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): GameState {
    return this.state;
  }

  getActivePlayer() {
    return this.state.players[this.state.activePlayerIndex];
  }

  isHumanTurn(): boolean {
    if (this.state.phase === 'awaiting_human_reply') {
      return true;
    }
    const active = this.getActivePlayer();
    return (
      Boolean(active?.isHuman) &&
      (this.state.phase === 'awaiting_ask' || this.state.phase === 'awaiting_pond_tap')
    );
  }

  isCpuTurn(): boolean {
    if (this.state.phase === 'awaiting_human_reply') {
      return false;
    }
    const active = this.getActivePlayer();
    return (
      Boolean(active && !active.isHuman) &&
      (this.state.phase === 'awaiting_ask' || this.state.phase === 'awaiting_pond_tap')
    );
  }

  getCapableRanksForHuman(): Rank[] {
    return getCapableRanks(this.state, 'human');
  }

  getDefaultTargetId(): string | undefined {
    return getDefaultTargetId(this.state);
  }

  resolveTargetId(preferredTargetId?: string): string | undefined {
    if (preferredTargetId) {
      const target = this.state.players.find(
        (p) => p.id === preferredTargetId && !p.isHuman && p.hand.length > 0,
      );
      if (target) return target.id;
    }
    return getDefaultTargetId(this.state);
  }

  canUndo(): boolean {
    if (this.state.phase === 'hand_over' || this.state.phase === 'match_over') {
      return false;
    }
    return (
      this.undoStack.length > 0 &&
      (this.state.phase === 'awaiting_ask' || this.state.phase === 'awaiting_pond_tap')
    );
  }

  private captureUndoSnapshot(): UndoSnapshot {
    return {
      state: cloneGameState(this.state),
      cpuMemories: this.cloneAllCpuMemories(),
    };
  }

  undo(): boolean {
    if (this.state.phase === 'awaiting_human_reply') return false;
    if (!this.canUndo()) return false;
    const snapshot = this.undoStack.pop();
    if (!snapshot) return false;

    const currentUndos = this.state.undosUsed;
    this.state = snapshot.state;
    this.state.undosUsed = currentUndos + 1;
    this.cpuMemories = snapshot.cpuMemories;
    this.state.bannerTone = 'neutral';
    this.state.bannerActor = 'Undo';
    this.state.bannerHeadline = 'Undid Last Move';
    this.state.bannerDetail = `Back to your turn (${this.state.undosUsed} used).`;
    this.notify([]);
    return true;
  }

  ask(targetId: string, rank: Rank, callHook: boolean = false): SessionStepResult {
    const active = this.getActivePlayer();
    if (!active?.isHuman || this.state.phase !== 'awaiting_ask') {
      throw new Error('Human ASK is only allowed during human awaiting_ask phase');
    }

    const snapshot = this.captureUndoSnapshot();

    const effectiveCallHook = this.state.config.rulePreset === 'club' ? callHook : false;
    const action: GoFishAction = {
      type: 'ASK',
      actorId: active.id,
      targetId,
      rank,
      callHook: effectiveCallHook,
    };

    const grade = gradeHumanAskDecision(this.state, action);
    const prevSeq = this.state.history.length;

    const rng = createGameRng(this.state.config.seed, this.state.seedState, 0x61736b);
    const nextState = applyGoFishAction(this.state, action, rng);
    nextState.decisionGrades.push(grade);

    // Anti-X-Ray Undo Lock: never allow undoing a Call-the-Hook wager or info-revealing Ask in Daily Challenge / Master!
    const locksUndo =
      effectiveCallHook ||
      Boolean(this.state.config.isDailyChallenge) ||
      this.state.config.difficulty === 'master' ||
      nextState.phase === 'hand_over' ||
      nextState.phase === 'match_over';
    if (locksUndo) {
      this.undoStack = [];
    } else {
      this.undoStack.push(snapshot);
      if (this.undoStack.length > MAX_GO_FISH_UNDO_DEPTH) {
        this.undoStack.shift();
      }
    }
    this.state = nextState;
    this.syncCpuMemories();

    const newEvents = this.state.history.slice(prevSeq);
    this.notify(newEvents);
    return { action, newEvents, state: this.state };
  }

  capFourth(rank: Rank): SessionStepResult {
    const active = this.getActivePlayer();
    if (!active?.isHuman || this.state.phase !== 'awaiting_ask') {
      throw new Error('Human CAP_FOURTH is only allowed during human awaiting_ask phase');
    }

    const snapshot = this.captureUndoSnapshot();

    const action: GoFishAction = {
      type: 'CAP_FOURTH',
      actorId: active.id,
      rank,
    };

    const prevSeq = this.state.history.length;
    const rng = createGameRng(this.state.config.seed, this.state.seedState, 0x636170);
    const nextState = applyGoFishAction(this.state, action, rng);
    const capEvents = nextState.history.slice(prevSeq);
    const revealedPondRefill = capEvents.some((ev) => ev.kind === 'refill');
    const locksUndo =
      nextState.phase === 'hand_over' ||
      nextState.phase === 'match_over' ||
      (revealedPondRefill &&
        (Boolean(this.state.config.isDailyChallenge) ||
          this.state.config.difficulty === 'master'));
    if (locksUndo) {
      this.undoStack = [];
    } else {
      this.undoStack.push(snapshot);
      if (this.undoStack.length > MAX_GO_FISH_UNDO_DEPTH) {
        this.undoStack.shift();
      }
    }
    this.state = nextState;
    this.syncCpuMemories();

    const newEvents = capEvents;
    this.notify(newEvents);
    return { action, newEvents, state: this.state };
  }

  replyToCpuAsk(): SessionStepResult {
    if (this.state.phase !== 'awaiting_human_reply') {
      throw new Error('replyToCpuAsk is only valid during awaiting_human_reply');
    }
    const action: GoFishAction = {
      type: 'HUMAN_REPLY_ASK',
      actorId: 'human',
    };
    const prevSeq = this.state.history.length;
    const rng = createGameRng(this.state.config.seed, this.state.seedState, 0x726570);
    this.state = applyGoFishAction(this.state, action, rng);
    if (this.state.phase === 'hand_over' || this.state.phase === 'match_over') {
      this.undoStack = [];
    }
    this.syncCpuMemories();
    const newEvents = this.state.history.slice(prevSeq);
    this.notify(newEvents);
    return { action, newEvents, state: this.state };
  }

  slamHumanMeld(rank?: Rank): SessionStepResult {
    const active = this.getActivePlayer();
    if (!active?.isHuman || this.state.phase !== 'awaiting_ask') {
      throw new Error('slamHumanMeld is only valid during human awaiting_ask');
    }
    const action: GoFishAction = {
      type: 'SLAM_MELD',
      actorId: active.id,
      rank,
    };
    const prevSeq = this.state.history.length;
    const prevMelds = this.state.melds.length;
    const snapshot = this.captureUndoSnapshot();
    const rng = createGameRng(this.state.config.seed, this.state.seedState, 0x736c616d);
    const nextState = applyGoFishAction(this.state, action, rng);
    const meldsFormed = nextState.melds.length - prevMelds;
    if (meldsFormed <= 0) {
      return { action, newEvents: [], state: this.state };
    }
    const slamEvents = nextState.history.slice(prevSeq);
    const revealedPondRefill = slamEvents.some((ev) => ev.kind === 'refill');
    const locksUndo =
      nextState.phase === 'hand_over' ||
      nextState.phase === 'match_over' ||
      (revealedPondRefill &&
        (Boolean(this.state.config.isDailyChallenge) ||
          this.state.config.difficulty === 'master'));
    if (locksUndo) {
      this.undoStack = [];
    } else {
      this.undoStack.push(snapshot);
      if (this.undoStack.length > MAX_GO_FISH_UNDO_DEPTH) {
        this.undoStack.shift();
      }
    }
    this.state = nextState;
    this.syncCpuMemories();
    const newEvents = slamEvents;
    this.notify(newEvents);
    return { action, newEvents, state: this.state };
  }

  drawPond(pondIndex?: number): SessionStepResult {
    const active = this.getActivePlayer();
    if (!active?.isHuman || this.state.phase !== 'awaiting_pond_tap') {
      throw new Error('Human DRAW_POND is only allowed during awaiting_pond_tap phase');
    }

    const action: GoFishAction = {
      type: 'DRAW_POND',
      actorId: active.id,
      pondIndex,
    };

    const prevSeq = this.state.history.length;
    const rng = createGameRng(this.state.config.seed, this.state.seedState, 0x64726177);
    this.state = applyGoFishAction(this.state, action, rng);
    if (
      Boolean(this.state.config.isDailyChallenge) ||
      this.state.config.difficulty === 'master' ||
      this.state.phase === 'hand_over' ||
      this.state.phase === 'match_over'
    ) {
      this.undoStack = [];
    }
    this.syncCpuMemories();

    const newEvents = this.state.history.slice(prevSeq);
    this.notify(newEvents);
    return { action, newEvents, state: this.state };
  }

  /**
   * Stage 4 Two-Beat Live Go Fish Helper: deterministically previews the active CPU's chosen action
   * without mutating state so live play can announce Beat 1 (`GUS → CLEO: "Do you have any 7s?"`)
   * before resolving Beat 2 (`CLEO: "Go Fish!"` / `CLEO gives two 7s!`).
   */
  previewCpuAction(temperament: 'calm' | 'tilted' | 'ice_cold' = 'calm'): GoFishAction | null {
    const active = this.getActivePlayer();
    if (
      !active ||
      active.isHuman ||
      (this.state.phase !== 'awaiting_ask' && this.state.phase !== 'awaiting_pond_tap')
    ) {
      return null;
    }
    this.syncCpuMemories();
    const view = toCpuPublicView(this.state, active.id, 0);
    const memory =
      this.cpuMemories[active.id] ??
      createCpuMemory(active.id, this.state.config.difficulty, this.state.handNumber);
    const rng = createGameRng(this.state.config.seed, this.state.seedState, 0x637075);
    return chooseCpuAction(view, memory, rng, temperament);
  }

  /**
   * Stage 4 Two-Beat Live Go Fish Helper: commits a previously previewed CPU action on Beat 2
   * with the exact deterministic RNG stream.
   */
  applyPlannedCpuAction(
    action: GoFishAction,
    options?: { pauseBeforeCpuPondDraw?: boolean },
  ): SessionStepResult {
    const active = this.getActivePlayer();
    if (
      !active ||
      active.isHuman ||
      (this.state.phase !== 'awaiting_ask' && this.state.phase !== 'awaiting_pond_tap')
    ) {
      throw new Error('applyPlannedCpuAction called when no CPU turn is active');
    }
    this.syncCpuMemories();
    const rng = createGameRng(this.state.config.seed, this.state.seedState, 0x637075);
    const prevSeq = this.state.history.length;
    this.state = applyGoFishAction(this.state, action, rng, options);
    if (this.state.phase === 'hand_over' || this.state.phase === 'match_over') {
      this.undoStack = [];
    }
    this.syncCpuMemories();

    const newEvents = this.state.history.slice(prevSeq);
    this.notify(newEvents);
    return { action, newEvents, state: this.state };
  }

  stepCpuTurn(options?: {
    pauseBeforeCpuPondDraw?: boolean;
    temperament?: 'calm' | 'tilted' | 'ice_cold';
  }): SessionStepResult {
    const active = this.getActivePlayer();
    if (
      !active ||
      active.isHuman ||
      (this.state.phase !== 'awaiting_ask' && this.state.phase !== 'awaiting_pond_tap')
    ) {
      throw new Error('stepCpuTurn called when no CPU turn is active');
    }

    this.syncCpuMemories();
    const view = toCpuPublicView(this.state, active.id, 0);
    const memory =
      this.cpuMemories[active.id] ??
      createCpuMemory(active.id, this.state.config.difficulty, this.state.handNumber);

    const rng = createGameRng(this.state.config.seed, this.state.seedState, 0x637075);
    const action = chooseCpuAction(view, memory, rng, options?.temperament ?? 'calm');

    const prevSeq = this.state.history.length;
    this.state = applyGoFishAction(this.state, action, rng, options);
    if (this.state.phase === 'hand_over' || this.state.phase === 'match_over') {
      this.undoStack = [];
    }
    this.syncCpuMemories();

    const newEvents = this.state.history.slice(prevSeq);
    this.notify(newEvents);
    return { action, newEvents, state: this.state };
  }

  recoverStuckCpuTurn(): SessionStepResult {
    const active = this.getActivePlayer();
    const prevSeq = this.state.history.length;
    this.state = recoverGoFishStuckState(this.state);
    this.syncCpuMemories();
    const newEvents = this.state.history.slice(prevSeq);
    this.notify(newEvents);
    return {
      action: { type: 'DRAW_POND', actorId: active?.id ?? 'cpu-1' },
      newEvents,
      state: this.state,
    };
  }

  startNextHand(): SessionStepResult {
    if (this.state.phase !== 'hand_over') {
      throw new Error(`Cannot startNextHand in phase ${this.state.phase}`);
    }

    const action: GoFishAction = {
      type: 'START_NEXT_HAND',
      actorId: 'dealer',
    };

    this.undoStack = [];
    this.state = applyGoFishAction(this.state, action);
    this.initCpuMemories();
    this.syncCpuMemories();

    const newEvents = [...this.state.history];
    this.notify(newEvents);
    return { action, newEvents, state: this.state };
  }

  getHint(): MoveHint {
    return computeMoveHint(this.state, 'human');
  }

  getAnalysis(): PostHandAnalysis {
    return analyzeHand(this.state, 'human');
  }

  updateLivePreferences(
    patch: Partial<Pick<GoFishConfig, 'autoPond' | 'jumboIndex' | 'worldId' | 'deckId' | 'difficulty'>>,
  ): void {
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        ...patch,
      },
    };
    if (patch.difficulty) {
      if (patch.difficulty === 'master') {
        this.undoStack = [];
      }
      for (const mem of Object.values(this.cpuMemories)) {
        mem.difficulty = patch.difficulty;
      }
    }
    this.notify([]);
  }
}
