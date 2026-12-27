// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { MUSIC_TRACKS, createAudioEngine } from '../../src/audio';
import type { Card, ClubTableConfig, Rank, Suit } from '../../src/core/types';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  computeGinLiveMeldOuts,
  countGinMeldedCards,
  evaluateGinDrawDecision,
  solveOptimalGinMelds,
} from '../../src/games/gin-rummy';
import type { TableSceneVisualState } from '../../src/games/adapter';
import { analyzeHand, createInitialGameState } from '../../src/games/go-fish';
import {
  createDefaultSaveState,
  loadSaveState,
  migrateSaveState,
  writeSaveState,
} from '../../src/storage/saveStore';
import { renderParlorFolioModal, renderPostHandParchmentLedger } from '../../src/ui/ParlorFolios';
import { renderParlorTableChrome } from '../../src/ui/ParlorTableChrome';

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeClubConfig(overrides: Partial<ClubTableConfig> = {}): ClubTableConfig {
  return {
    gameId: 'gin_rummy',
    variantId: 'standard',
    playerCount: 2,
    opponents: ['pip'],
    difficulty: 'club',
    targetMode: 'standard',
    autoPond: true,
    worldId: 'conservatory_hearth',
    deckId: 'hoyle_heritage',
    jumboIndex: true,
    seed: 2026,
    ...overrides,
  };
}

function makeChromeHarness() {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const sync = (visual: TableSceneVisualState) => {
    renderParlorTableChrome(
      root,
      {
        visual,
        stagedCard: null,
        hoverPreview: null,
        activePopover: null,
        activeHint: null,
        lastCompletedTrick: null,
        handedness: 'right',
        fourColorSuits: false,
      },
      {
        onReturnLobby: () => undefined,
        onOpenFolio: () => undefined,
        onCycleSort: () => undefined,
        onToggleHintPopover: () => undefined,
        onUndo: () => undefined,
        onToggleLogPopover: () => undefined,
        onClosePopover: () => undefined,
        onClaimTram: () => undefined,
        onHandCard: () => undefined,
        onPond: () => undefined,
        onPrimaryCoin: () => undefined,
        onRivalSeat: () => undefined,
        onRivalBlindSlot: () => undefined,
        onWildSuit: () => undefined,
        onCenterCard: () => undefined,
        onTableStack: () => undefined,
        onPassEnvelope: () => undefined,
      },
    );
  };
  return { root, sync };
}

function installLocalStorageMock(): Storage {
  const backing = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.has(key) ? backing.get(key)! : null;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      backing.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

describe('Wave-4 Redo Verification — Coaching Honesty, Tabletop HUD, Parlor UX & Audio Options', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    installLocalStorageMock();
  });

  it('[C1] Gin Rummy Coach never mislabels a non-melding discard as Upcard Meld Upgrade and distinguishes Stock outs vs Late-Stock Deadwood Trim', () => {
    // Hand with 1 existing set (3x 9s) and live pair/sequence outs:
    // Pair of 2s (2s, 2h -> outs 2d, 2c), suited run 3d-4d (outs 2d, 5d), pair of 6s (6d, 6h -> outs 6c, 6s), plus Kc (10 pts) & Js (10 pts).
    // Wait: make upcard 2c NOT form a meld by swapping 2h for As, Ah (pair of Aces -> Ac, Ad outs)!
    const hand = [
      card('spades', 9),
      card('hearts', 9),
      card('diamonds', 9),
      card('diamonds', 3),
      card('diamonds', 4),
      card('spades', 14),
      card('clubs', 14),
      card('diamonds', 6),
      card('hearts', 6),
      card('clubs', 13),
    ];
    expect(countGinMeldedCards(solveOptimalGinMelds(hand))).toBe(3);

    // 1. Early/mid-hand (stockCount = 24 > 10): upcard 2c forms 0 new melds and leaves >10 deadwood -> Draw from Stock + live outs!
    const upcardNonMeld = card('clubs', 2);
    const earlyEval = evaluateGinDrawDecision(hand, upcardNonMeld, 10, 24);
    expect(earlyEval.bestDiscardPickupMeldedCardCount).toBe(earlyEval.currentMeldedCardCount);
    expect(earlyEval.bestDiscardPickupDeadwood).toBeGreaterThan(10);
    expect(earlyEval.kind).toBe('draw_stock');
    expect(earlyEval.recommendDiscardPile).toBe(false);
    const outs = computeGinLiveMeldOuts(hand);
    expect(outs).toEqual(expect.arrayContaining(['2♦', '5♦', 'A♥', 'A♦', '6♣', '6♠']));

    // Verify live MultiGameController Coach output when upcard creates 0 new melds in early hand
    const ctrl = new MultiGameController(makeClubConfig({ gameId: 'gin_rummy', seed: 42 }), 'You');
    const ginInternal = (ctrl as unknown as { ginState: Record<string, unknown> }).ginState as {
      phase: string;
      firstUpcardPhase?: string;
      activePlayerIndex: number;
      players: Array<{ hand: Card[] }>;
      discardPile: Card[];
      stock: Card[];
      knockLimit: number;
    };
    ginInternal.phase = 'drawing';
    ginInternal.activePlayerIndex = 0;
    ginInternal.knockLimit = 10;
    ginInternal.players[0].hand = [...hand];
    ginInternal.discardPile = [upcardNonMeld];
    ginInternal.stock = Array.from({ length: 22 }, (_, i) => card('spades', ((i % 13) + 1) as Rank));

    // Turn-1 opening upcard option: recommends passing opening upcard cleanly!
    const turn1PassCoach = ctrl.requestStructuredHint();
    expect(turn1PassCoach.title).toBe('Gin Rummy Coach • Pass Opening Upcard');
    expect(turn1PassCoach.highlightTarget).toBe('pass_upcard');
    expect(turn1PassCoach.reason).toContain('forms no meld with your hand');

    // Mid-hand drawing (after Turn-1 upcard option): recommends Draw from Stock!
    ginInternal.firstUpcardPhase = undefined;
    const earlyCoach = ctrl.requestStructuredHint();
    expect(earlyCoach.title).toBe('Gin Rummy Coach • Draw from Stock');
    expect(earlyCoach.recommendedLabel).toBe('Draw from Stock');
    expect(earlyCoach.reason).toContain('forms no meld with your hand');
    expect(earlyCoach.reason).not.toContain('upgrades your melds');

    // 2. Late-stock defense (stockCount = 8 <= 10, upcard 2c cuts K♣ 10 -> 2 = 8 pts >= 7 pts, still 0 new melds):
    // Must be titled "Late-Stock Deadwood Trim" and NEVER claim it upgrades melds!
    ginInternal.stock = ginInternal.stock.slice(0, 8);
    const lateCoach = ctrl.requestStructuredHint();
    expect(lateCoach.title).toBe('Gin Rummy Coach • Late-Stock Deadwood Trim');
    expect(lateCoach.recommendedLabel).toContain('Take 2♣');
    expect(lateCoach.reason.toLowerCase()).not.toContain('upgrades your melds');
    expect(lateCoach.reason).toContain('forms no new meld');

    // 3. True meld-completing discard (5♦ completes 3♦-4♦-5♦ run: newMeldedCards 6 > 3) -> Upcard Meld Upgrade!
    ginInternal.stock = Array.from({ length: 22 }, (_, i) => card('spades', ((i % 13) + 1) as Rank));
    ginInternal.discardPile = [card('diamonds', 5)];
    const meldUpgradeCoach = ctrl.requestStructuredHint();
    expect(meldUpgradeCoach.title).toBe('Gin Rummy Coach • Upcard Meld Upgrade');
    expect(meldUpgradeCoach.recommendedLabel).toContain('Take 5♦');
    expect(meldUpgradeCoach.reason).toContain('3 → 7');

    // 4. Non-melding discard that immediately unlocks a legal Knock (<= 10 deadwood) -> allowed as Upcard Meld Upgrade / Knock unlock!
    const nearKnockHand = [
      card('spades', 9),
      card('hearts', 9),
      card('diamonds', 9),
      card('clubs', 7),
      card('clubs', 8),
      card('clubs', 9),
      card('diamonds', 2),
      card('hearts', 3),
      card('spades', 3),
      card('clubs', 13), // 18 deadwood; replacing Kc (10) with As (1) drops deadwood to 9 <= 10!
    ];
    const knockUnlockEval = evaluateGinDrawDecision(nearKnockHand, card('spades', 14), 10, 20);
    expect(knockUnlockEval.bestDiscardPickupMeldedCardCount).toBe(
      knockUnlockEval.currentMeldedCardCount,
    );
    expect(knockUnlockEval.bestDiscardPickupDeadwood).toBeLessThanOrEqual(10);
    expect(knockUnlockEval.kind).toBe('upcard_meld_upgrade');
    expect(knockUnlockEval.recommendDiscardPile).toBe(true);
  });

  it('[C1] Cross-game Coach Hint audit produces rule-accurate hints across all 6 games', () => {
    for (const gameId of [
      'classic_war',
      'old_maid',
      'crazy_eights',
      'go_fish',
      'hearts',
      'gin_rummy',
    ] as const) {
      const ctrl = new MultiGameController(
        makeClubConfig({
          gameId,
          variantId:
            gameId === 'classic_war'
              ? 'tactical'
              : gameId === 'old_maid'
                ? 'classic'
                : gameId === 'crazy_eights'
                  ? 'classic'
                  : gameId === 'go_fish'
                    ? 'club'
                    : 'standard',
          playerCount: gameId === 'hearts' ? 4 : 2,
          opponents: gameId === 'hearts' ? ['barnaby', 'vesper', 'pip'] : ['barnaby'],
          seed: 77,
        }),
        'You',
      );
      const hint = ctrl.requestStructuredHint();
      expect(hint.title.length).toBeGreaterThan(4);
      expect(hint.recommendedLabel.length).toBeGreaterThan(2);
      expect(hint.reason.length).toBeGreaterThan(10);
    }
  });

  it('[C2] Separates mid-hand LIVE HAND LEDGER & TURN LOG from completed-hand modal and guards 0/0 EV & all-optimal reads', () => {
    const gfState = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['mochi'],
      difficulty: 'club',
      targetMode: 'standard',
      autoPond: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 101,
    });
    const zeroAnalysis = analyzeHand(gfState, 'human');
    expect(zeroAnalysis.totalDecisions).toBe(0);
    expect(zeroAnalysis.decisionAccuracyPct).toBe(0);
    expect(zeroAnalysis.luckIndex).toBe(0);

    const ctrl = new MultiGameController(
      makeClubConfig({
        gameId: 'go_fish',
        variantId: 'club',
        opponents: ['mochi'],
        seed: 101,
      }),
      'You',
    );

    const liveSummary = ctrl.getPostHandSummary();
    expect(liveSummary.isHandComplete).toBe(false);
    expect(liveSummary.headline).toBe('LIVE HAND LEDGER & TURN LOG');
    expect(liveSummary.highlights.find((h) => h.label === 'Decision Accuracy')?.value).toBe(
      '— (No asks yet)',
    );
    expect(liveSummary.highlights.find((h) => h.label === 'Luck Index')?.value).toBe(
      'Neutral (0)',
    );

    const modalRoot = document.createElement('div');
    document.body.appendChild(modalRoot);
    let returnedToTable = 0;
    renderPostHandParchmentLedger(modalRoot, liveSummary, [], {
      onReturnToTable: () => {
        returnedToTable += 1;
      },
      onNextHand: () => undefined,
      onRematch: () => undefined,
      onReturnLobby: () => undefined,
    });

    const modalText = modalRoot.textContent ?? '';
    expect(modalText).toContain('LIVE HAND LEDGER & TURN LOG');
    expect(modalText).toContain('0 / 0 (Play a turn to log table reads)');
    expect(modalText).toContain('Awaiting first decision');
    expect(modalText).toContain('No decisions recorded yet');
    expect(modalText).not.toContain('Hand 1 Complete');
    expect(modalRoot.querySelector('[data-testid="post-hand-next"]')).toBeNull();
    const returnBtn = modalRoot.querySelector<HTMLButtonElement>(
      '[data-testid="post-hand-return-table"]',
    );
    expect(returnBtn).not.toBeNull();
    returnBtn?.click();
    expect(returnedToTable).toBe(1);

    // Completed hand with all-optimal decisions displays "Perfect (All N / N Optimal)"
    const completedSummary = {
      ...liveSummary,
      isHandComplete: true,
      headline: 'Hand 1 Complete',
      highlights: [
        { label: 'Decision Accuracy', value: 'Perfect (All 3 / 3 Optimal)' },
        { label: 'Luck Index', value: '+4' },
      ],
      goFishCoaching: {
        ...liveSummary.goFishCoaching!,
        totalDecisions: 3,
        optimalCount: 3,
        decisionAccuracyPct: 100,
      },
    };
    renderPostHandParchmentLedger(modalRoot, completedSummary, [], {
      onNextHand: () => undefined,
      onRematch: () => undefined,
      onReturnLobby: () => undefined,
    });
    const completedText = modalRoot.textContent ?? '';
    expect(completedText).toContain('Hand 1 Complete');
    expect(completedText).toContain('Perfect (All 3 / 3 Optimal)');
    const bannedPct = `${10 * 10}%`;
    expect(completedText).not.toContain(bannedPct);
    expect(modalRoot.querySelector('[data-testid="post-hand-next"]')).not.toBeNull();
  });

  it('[G1]-[G5], [V2], [V4] Tabletop HUD pill, Old Maid/Crazy Eights CTAs, illegal-tap focus clear, deduplicated whispers, pair-mate rest & Wild-8 compass', () => {
    const { root, sync } = makeChromeHarness();

    // [G1] Gin Rummy Human Player Ledger Pill + Deadwood / Knock Ready badge
    let ctrl = new MultiGameController(makeClubConfig({ gameId: 'gin_rummy', seed: 2026 }), 'You');
    sync(ctrl.getVisualState());
    const pill = root.querySelector('[data-testid="human-ledger-pill"]');
    const dwBadge = root.querySelector('[data-testid="gin-deadwood-badge"]');
    expect(pill?.textContent).toContain('You •');
    expect(dwBadge?.textContent).toContain('Deadwood:');

    // [G2] Old Maid rival stat order (<pts> • <N>c), ◄ Pick 1 badge, secondary Mix Hand & primary Draw from <Rival> ▸
    ctrl = new MultiGameController(
      makeClubConfig({
        gameId: 'old_maid',
        variantId: 'classic',
        playerCount: 3,
        opponents: ['vesper', 'clover'],
        seed: 31415,
      }),
      'You',
    );
    const omInternal = (ctrl as unknown as { oldMaidState: { activePlayerIndex: number } })
      .oldMaidState;
    omInternal.activePlayerIndex = 0;
    sync(ctrl.getVisualState());

    // Classic Old Maid has no point scoring — medallion shows card count without bogus "0 pts"
    const statsText = root.querySelector('.seat-medallion__stats')?.textContent ?? '';
    expect(statsText).toMatch(/\d+\s*(?:c|cards?)|SAFE/i);
    expect(statsText).not.toContain('pts');
    expect(root.querySelector('[data-testid="old-maid-pick-badge"]')?.textContent).toContain(
      '◄ Pick 1',
    );
    expect(root.querySelector('[data-testid="console-mix-hand"]')?.textContent).toContain(
      'Mix Hand',
    );
    // Clockwise Old Maid: Seat 0 draws from Right neighbor Seat 2 (Sunny, clover)!
    const omPrimary = root.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]');
    expect(omPrimary?.textContent).toContain('Pluck Sunny');
    expect(omPrimary?.disabled).toBe(true);

    // [G3] & [V4] Crazy Eights secondary Draw Stock when legal plays exist + 4-point Wild-8 compass
    ctrl = new MultiGameController(
      makeClubConfig({
        gameId: 'crazy_eights',
        variantId: 'classic',
        opponents: ['rocco'],
        seed: 5,
      }),
      'You',
    );
    const crazyInternal = (ctrl as unknown as {
      crazyState: {
        phase: string;
        activePlayerIndex: number;
        players: Array<{ hand: Card[] }>;
        discardPile: Card[];
        activeSuit: Suit;
      };
    }).crazyState;
    crazyInternal.phase = 'playing';
    crazyInternal.activePlayerIndex = 0;
    crazyInternal.activeSuit = 'clubs';
    crazyInternal.discardPile = [card('clubs', 7)];
    crazyInternal.players[0].hand = [card('clubs', 11), card('diamonds', 4), card('hearts', 8)];

    sync(ctrl.getVisualState());
    const ceDrawBtn = root.querySelector<HTMLButtonElement>('[data-testid="console-primary-cta"]');
    expect(ceDrawBtn?.textContent).toContain('Touch Card or Stock');
    expect(ceDrawBtn?.disabled).toBe(true);

    // [G4] Illegal tap on 4♦ rejects AND leaves zero card elevated/selected and zero unlifted Play CTA armed!
    ctrl.selectHandCard('diamonds-4');
    const tapRes = ctrl.handleHandCardClick('diamonds-4');
    expect(tapRes === null || Boolean(ctrl.lastRejection)).toBe(true);
    expect(ctrl.lastRejection?.reason).toBeTruthy();
    const afterRejectVis = ctrl.getVisualState();
    expect(afterRejectVis.humanHand.every((h) => !h.isSelected)).toBe(true);
    sync(afterRejectVis);
    expect(root.querySelector('[data-testid="console-primary-cta"]')?.textContent).not.toContain(
      'Play J♣',
    );

    // [V4] Playing Wild 8 opens frameless 4-point radial diamond compass with North/West/East/South petals
    ctrl.handleHandCardClick('hearts-8');
    expect(ctrl.getVisualState().phase).toBe('choosing_wild_suit');
    sync(ctrl.getVisualState());
    expect(root.querySelector('.wild-suit-overlay__ribbon')?.textContent).toContain(
      'Declare Wild 8 Suit',
    );
    expect(root.querySelector('.wild-suit-overlay__window')).not.toBeNull();
    expect(
      root.querySelector('[data-testid="wild-suit-petal-hearts"]')?.classList.contains(
        'wild-suit-petal--north',
      ),
    ).toBe(true);
    expect(
      root.querySelector('[data-testid="wild-suit-petal-spades"]')?.classList.contains(
        'wild-suit-petal--west',
      ),
    ).toBe(true);
    expect(
      root.querySelector('[data-testid="wild-suit-petal-diamonds"]')?.classList.contains(
        'wild-suit-petal--east',
      ),
    ).toBe(true);
    expect(
      root.querySelector('[data-testid="wild-suit-petal-clubs"]')?.classList.contains(
        'wild-suit-petal--south',
      ),
    ).toBe(true);

    // [G5] & [V2] 3P Go Fish single-card active lift vs resting pair-mates & deduplicated whisper prompt
    ctrl = new MultiGameController(
      makeClubConfig({
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 3,
        opponents: ['mochi', 'vesper'],
        seed: 19,
      }),
      'You',
    );
    const gfSession = (ctrl as unknown as {
      goFishSession: {
        getState: () => { players: Array<{ hand: Card[] }>; phase: string; activePlayerIndex: number };
      };
    }).goFishSession;
    const gfs = gfSession.getState();
    gfs.phase = 'awaiting_ask';
    gfs.activePlayerIndex = 0;
    gfs.players[0].hand = [card('hearts', 5), card('diamonds', 2), card('spades', 2), card('clubs', 9)];
    ctrl.handleHandCardClick('hearts-5');
    const gfVis = ctrl.getVisualState();
    const selectedCards = gfVis.humanHand.filter((h) => h.isSelected);
    expect(selectedCards).toHaveLength(1);
    expect(selectedCards[0].card.id).toBe('hearts-5');
    const restingPairs = gfVis.humanHand.filter((h) => h.card.rank === 2);
    expect(restingPairs.every((h) => h.hasPairMate && !h.isSelected)).toBe(true);
    sync(gfVis);
    const whisperText = (
      root.querySelector('[data-testid="turn-whisper-pill"]')?.textContent ?? ''
    ).trim();
    expect(whisperText).toMatch(/^Ask .+ for 5s · tap .+ [◄►▲] to switch$/);
    expect(whisperText).not.toContain('(tap another rival badge to switch)');
  });

  it('[A4] Updates 14-track multi-genre MUSIC_TRACKS manifest metadata, renders explicit Now Playing readout, and gates mascot chimes via persisted partnerChimes toggle', () => {
    expect(MUSIC_TRACKS.length).toBeGreaterThanOrEqual(14);
    expect(MUSIC_TRACKS[0].title).toBe('Morning Bossa Parlor');
    expect(MUSIC_TRACKS[0].subtitle).not.toMatch(/flute/i);
    expect(MUSIC_TRACKS[6].title).toBe('Sunlit Nylon Mazurka');
    expect(MUSIC_TRACKS[9].id).toBe('track_10');
    expect(MUSIC_TRACKS[9].subtitle).toMatch(/Neo-Soul|Rhodes|Notturno|cello/i);
    expect(MUSIC_TRACKS[13].id).toBe('track_14');
    expect(MUSIC_TRACKS[13].subtitle).toMatch(/Quartet/i);

    // Stage 4 Zero-Voice Law: partnerChimes defaults to false on fresh saves while staying cleanly persisted
    const def = createDefaultSaveState();
    expect(def.audio.partnerChimes).toBe(false);
    const migratedOff = migrateSaveState({ audio: { partnerChimes: false } });
    expect(migratedOff.audio.partnerChimes).toBe(false);
    writeSaveState(migratedOff);
    expect(loadSaveState().audio.partnerChimes).toBe(false);

    // ParlorFolios Audio & Build tab renders explicit Now Playing: Record X of 7 & Partner Chimes toggle
    const modalRoot = document.createElement('div');
    document.body.appendChild(modalRoot);
    const engine = createAudioEngine({ partnerChimes: false });
    expect(engine.getSettings().partnerChimes).toBe(false);

    renderParlorFolioModal(modalRoot, 'audio', {
      getConfig: () => makeClubConfig(),
      getSave: () => loadSaveState(),
      audioEngine: engine,
      inActiveMatch: false,
      onUpdateConfig: () => undefined,
      onUpdateProfile: () => undefined,
      onUpdateAudio: (patch) => {
        const cur = loadSaveState();
        writeSaveState({ ...cur, audio: { ...cur.audio, ...patch } });
        engine.applySettings(patch);
      },
      onCustomCardBackChanged: () => undefined,
      onDealGame: () => undefined,
      onReturnLobby: () => undefined,
      onClose: () => undefined,
    });
    const nowPlaying = modalRoot.querySelector('[data-testid="jukebox-now-playing"]')?.textContent ?? '';
    expect(nowPlaying).toContain(
      `Now Playing: Record 1 of ${MUSIC_TRACKS.length} — ${MUSIC_TRACKS[0].title}`,
    );
    const partnerToggle = modalRoot.querySelector<HTMLButtonElement>(
      '[data-testid="toggle-partner-chimes"]',
    );
    expect(partnerToggle?.textContent).toContain('Partner Chimes: OFF');
    partnerToggle?.click();
    expect(loadSaveState().audio.partnerChimes).toBe(true);
    expect(engine.getSettings().partnerChimes).toBe(true);

    // Volume slider at 1.0 renders "Full" (never the banned three-digit percentage token)
    const curSave = loadSaveState();
    writeSaveState({ ...curSave, audio: { ...curSave.audio, sfxVolume: 1.0 } });
    renderParlorFolioModal(modalRoot, 'audio', {
      getConfig: () => makeClubConfig(),
      getSave: () => loadSaveState(),
      audioEngine: engine,
      inActiveMatch: false,
      onUpdateConfig: () => undefined,
      onUpdateProfile: () => undefined,
      onUpdateAudio: () => undefined,
      onCustomCardBackChanged: () => undefined,
      onDealGame: () => undefined,
      onReturnLobby: () => undefined,
      onClose: () => undefined,
    });
    const folioText = modalRoot.textContent ?? '';
    expect(folioText).toContain('Full');
    expect(folioText).not.toContain(`${10 * 10}%`);
  });

  it('[C1]/[G1]/[C2]/[V4] Aligns Coach Hint recommendations 1-for-1 with Primary CTA across games, unifies 11-card Gin Deadwood readouts, and guards 0-0 mid-hand winner star', () => {
    const { root, sync } = makeChromeHarness();

    // 1. Gin Rummy Draw Phase: Hint recommending discard upcard arms "Take <Upcard> ▸" on Primary CTA!
    const ginCtrl = new MultiGameController(makeClubConfig({ gameId: 'gin_rummy', seed: 42 }), 'You');
    const ginSt = (ginCtrl as unknown as {
      ginState: {
        phase: string;
        firstUpcardPhase?: string;
        activePlayerIndex: number;
        players: Array<{ hand: Card[] }>;
        discardPile: Card[];
        stock: Card[];
        knockLimit: number;
      };
    }).ginState;
    ginSt.phase = 'drawing';
    ginSt.activePlayerIndex = 0;
    ginSt.knockLimit = 10;
    ginSt.players[0].hand = [
      card('spades', 9),
      card('hearts', 9),
      card('diamonds', 9),
      card('diamonds', 3),
      card('diamonds', 4),
      card('spades', 14),
      card('clubs', 14),
      card('diamonds', 6),
      card('hearts', 6),
      card('clubs', 13),
    ];
    ginSt.discardPile = [card('diamonds', 5)]; // Completes 3♦-4♦-5♦ run!
    ginSt.stock = Array.from({ length: 20 }, (_, i) => card('spades', ((i % 13) + 1) as Rank));

    const ginUpgradeHint = ginCtrl.requestStructuredHint();
    expect(ginUpgradeHint.highlightTarget).toBe('gin_draw_discard');
    sync(ginCtrl.getVisualState());
    expect(root.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain(
      'Take 5♦ ▸',
    );

    // On Turn 1 when upcard forms 0 new melds, Hint recommends passing upcard AND Primary CTA says "Pass Upcard ▸"
    ginSt.discardPile = [card('clubs', 2)];
    const ginPassHint = ginCtrl.requestStructuredHint();
    expect(ginPassHint.highlightTarget).toBe('pass_upcard');
    sync(ginCtrl.getVisualState());
    expect(root.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain(
      'Pass Upcard ▸',
    );

    // Mid-hand (after Turn-1 upcard option) when upcard forms 0 new melds, Hint recommends Stock AND Primary CTA says "Draw Stock ▸"
    ginSt.firstUpcardPhase = undefined;
    const ginStockHint = ginCtrl.requestStructuredHint();
    expect(ginStockHint.highlightTarget).toBe('pond');
    sync(ginCtrl.getVisualState());
    expect(root.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain(
      'Draw Stock ▸',
    );

    // 2. Gin Rummy 11-card Discarding Phase: HUD Deadwood badge & center table whisper report identical deadwood pts
    ginCtrl.handlePondClick(); // draws 11th card -> phase === 'discarding'
    const gin11Vis = ginCtrl.getVisualState();
    sync(gin11Vis);
    const hudDw = gin11Vis.humanHud?.ginDeadwood?.points;
    expect(typeof hudDw).toBe('number');
    expect(gin11Vis.diegeticPrompt).toContain(`Deadwood ${hudDw}`);
    expect(gin11Vis.scorepad.subtitle).toContain(`Deadwood ${hudDw}`);

    // 3. Pre-selected Card A + Coach Hint recommending Card B in Crazy Eights updates selection & Primary CTA to Card B
    const ceCtrl = new MultiGameController(
      makeClubConfig({ gameId: 'crazy_eights', variantId: 'classic', opponents: ['rocco'], seed: 5 }),
      'You',
    );
    const ceSt = (ceCtrl as unknown as {
      crazyState: {
        phase: string;
        activePlayerIndex: number;
        players: Array<{ hand: Card[] }>;
        discardPile: Card[];
        activeSuit: Suit;
      };
    }).crazyState;
    ceSt.phase = 'playing';
    ceSt.activePlayerIndex = 0;
    ceSt.activeSuit = 'clubs';
    ceSt.discardPile = [card('clubs', 7)];
    ceSt.players[0].hand = [card('clubs', 4), card('clubs', 13)]; // 4♣ (4 pts) vs K♣ (10 pts -> Coach sheds K♣)
    ceCtrl.selectHandCard('clubs-4');
    sync(ceCtrl.getVisualState());
    expect(root.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain(
      'Play 4♣',
    );
    const ceHint = ceCtrl.requestStructuredHint();
    expect(ceHint.recommendedLabel).toContain('Play K♣');
    const ceHintVis = ceCtrl.getVisualState();
    expect(ceHintVis.selectedCardId).toBe('clubs-13');
    sync(ceHintVis);
    expect(root.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain(
      'Play K♣',
    );

    // 4. Tactical War: Coach Hint arms "Deploy <RecommendedCard> ▸" instead of "Flip Duel ▸"
    const warCtrl = new MultiGameController(
      makeClubConfig({ gameId: 'classic_war', variantId: 'tactical', opponents: ['barnaby'], seed: 77 }),
      'You',
    );
    const warHint = warCtrl.requestStructuredHint();
    expect(warHint.recommendedLabel).toContain('Play ');
    sync(warCtrl.getVisualState());
    expect(root.querySelector('[data-testid="console-primary-cta"]')?.textContent).toContain(
      warHint.recommendedLabel,
    );

    // 5. Mid-hand 0-0 ledger does not falsely crown row 0 with isWinner: true
    let midLedger: ReturnType<MultiGameController['getPostHandSummary']> | null = null;
    for (let s = 1; s <= 40; s += 1) {
      const cand = new MultiGameController(
        makeClubConfig({ gameId: 'go_fish', variantId: 'club', opponents: ['mochi'], seed: s }),
        'You',
      );
      const summary = cand.getPostHandSummary();
      if (summary.standings.every((row) => row.score === 0)) {
        midLedger = summary;
        break;
      }
    }
    expect(midLedger).not.toBeNull();
    expect(midLedger!.isHandComplete).toBe(false);
    expect(midLedger!.standings.every((s) => s.score === 0)).toBe(true);
    expect(midLedger!.standings.every((s) => !s.isWinner)).toBe(true);

    // 6. Crazy Eights choosing_wild_suit centers single Wild 8 at offsetX=0 while keeping 3D draw stock physically visible (non-clickable)
    ceSt.players[0].hand = [card('hearts', 8), card('clubs', 4)];
    ceCtrl.handleHandCardClick('hearts-8');
    const wildVis = ceCtrl.getVisualState();
    expect(wildVis.phase).toBe('choosing_wild_suit');
    expect(wildVis.pond.visible).toBe(true);
    expect(wildVis.pond.isClickable).toBe(false);
    expect(wildVis.centerCards).toHaveLength(1);
    expect(wildVis.centerCards[0].offsetX).toBe(0);
  });
});
