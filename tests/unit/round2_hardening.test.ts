// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine } from '../../src/audio';
import {
  ACHIEVEMENTS_CATALOG,
  conjugateSubject,
  formatPossessive,
  getMascotDef,
  getRankPluralLabel,
  getRankWithArticle,
  getWorldDef,
} from '../../src/core/catalog';
import { getDailyChallengeForDate, getLocalDateKey } from '../../src/core/daily';
import { mulberry32 } from '../../src/core/rng';
import type { Card } from '../../src/core/types';
import { MultiGameController } from '../../src/games/MultiGameController';
import { createInitialWarState, getTotalWarCards, playWarDuelStep } from '../../src/games/classic-war';
import { computeMoveHint } from '../../src/games/go-fish/ai';
import { createInitialGameState } from '../../src/games/go-fish/rules';
import {
  applyHeartsAction,
  chooseHeartsCpuCard,
  createInitialHeartsState,
  toHeartsCpuPublicView,
} from '../../src/games/hearts';
import { OLD_MAID_CARD_ID, applyOldMaidAction, createInitialOldMaidState } from '../../src/games/old-maid';
import { QualityGovernor } from '../../src/scene/QualityGovernor';
import {
  loadSaveState,
  recordUniversalMatchCompletion,
  updateSaveProfile,
  writeSaveState,
} from '../../src/storage/saveStore';

const ROOT = path.resolve(__dirname, '../..');

function card(suit: Card['suit'], rank: Card['rank']): Card {
  return { id: `${suit}-${rank}`, suit, rank };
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
  vi.stubGlobal('localStorage', storage);
  return storage;
}

describe('Round 2 Hardening — Grammar, EV, Zero-Peeking, Tiebreaks, Governor & Progression', () => {
  beforeEach(() => {
    installLocalStorageMock();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. Grammar & Conjugation: zero "You Wins", "You\'s", "for As", or "a Ace / a 8" across helpers & all 6 games', () => {
    expect(getRankPluralLabel(14)).toBe('Aces');
    expect(getRankPluralLabel(13)).toBe('Kings');
    expect(getRankPluralLabel(12)).toBe('Queens');
    expect(getRankPluralLabel(11)).toBe('Jacks');
    expect(getRankPluralLabel(10)).toBe('10s');
    expect(getRankPluralLabel(6)).toBe('6s');

    expect(getRankWithArticle(14)).toBe('an Ace');
    expect(getRankWithArticle(8)).toBe('an 8');
    expect(getRankWithArticle(13)).toBe('a King');
    expect(getRankWithArticle(6)).toBe('a 6');

    expect(conjugateSubject('You', 'Win', 'Wins')).toBe('You Win');
    expect(conjugateSubject('Captain Barnaby', 'Win', 'Wins')).toBe('Captain Barnaby Wins');
    expect(formatPossessive('You')).toBe('Your');
    expect(formatPossessive('Rocco')).toBe("Rocco's");
    expect(formatPossessive('Aldous')).toBe("Aldous's");

    const gameIds = ['go_fish', 'classic_war', 'crazy_eights', 'old_maid', 'gin_rummy', 'hearts'] as const;
    const bannedGrammar = /\b(You Wins|You's|You is|You leads|You passes|You draws|You holds|You deadwood|You Plays|You Draws|You Knocks|You Shoots|You Command|1 sets|1 Books|1 cards|1 pairs|1 tricks|1 hands|1 Wars|1 Gins|for As|a Ace|a 8)\b/;

    for (const gameId of gameIds) {
      const ctrl = new MultiGameController(
        {
          gameId,
          variantId: 'default',
          playerCount: gameId === 'hearts' ? 4 : 2,
          opponents: ['barnaby', 'vesper', 'pip'],
          difficulty: 'club',
          targetMode: 'quick',
          worldId: 'park_bench',
          deckId: 'hoyle_heritage',
          jumboIndex: true,
          autoPond: true,
          seed: 42,
        },
        'You',
      );
      const vis = ctrl.getVisualState();
      // D.1: At initial deal on human turn, ZERO rivals may display human instructions in speech bubbles!
      if (vis.isHumanTurn) {
        for (const r of vis.rivals) {
          expect(r.speechSlip, `${gameId}: unexpected rival speech bubble on human opening turn`).toBeUndefined();
        }
      }
      const hint = ctrl.requestHint() ?? '';
      expect(hint).not.toMatch(bannedGrammar);
      expect(vis.scorepad.footerPrompt).not.toMatch(bannedGrammar);
      expect(vis.diegeticPrompt ?? '').not.toMatch(bannedGrammar);
    }
  });

  it('2. Go Fish Loupe EV: holding a 2-card pair (3♠, 3♦) outranks blind fishing with a lone Ace', () => {
    const st = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['barnaby'],
      difficulty: 'club',
      targetMode: 'standard',
      autoPond: true,
      worldId: 'park_bench',
      deckId: 'hoyle_heritage',
      jumboIndex: true,
      seed: 101,
    });
    st.activePlayerIndex = 0;
    st.phase = 'awaiting_ask';
    st.players[0].hand = [card('spades', 3), card('diamonds', 3), card('clubs', 14)];
    st.players[1].hand = [card('hearts', 5), card('clubs', 7), card('diamonds', 9), card('spades', 11)];
    st.history = [];

    const hint = computeMoveHint(st);
    expect(hint.recommendedAction.rank).toBe(3);
    expect(hint.reason).toContain('3s');
    expect(hint.reason).not.toContain('for As');
  });

  it('3. Hearts: allows negative cumulative totalScore in Jack of Diamonds (-10) mode and enforces 2-arg zero-peeking CPU view', () => {
    let st = createInitialHeartsState(
      {
        mode: 'jack_diamonds',
        opponents: ['barnaby', 'vesper', 'pip'],
        difficulty: 'master',
        targetMode: 'standard',
        seed: 77,
      },
      'You',
    );
    st.phase = 'playing';
    st.trickNumber = 13;
    st.heartsBroken = true;
    // Give Human J♦ (-10) + safe clubs, and distribute the 26 penalty points across seats 1 & 2 (no moon shot)
    st.players[0].capturedCards = [card('diamonds', 11)];
    st.players[1].capturedCards = [
      card('spades', 12),
      card('hearts', 14),
      card('hearts', 13),
      card('hearts', 12),
    ];
    st.players[2].capturedCards = [
      card('hearts', 11),
      card('hearts', 10),
      card('hearts', 9),
      card('hearts', 8),
      card('hearts', 7),
      card('hearts', 6),
      card('hearts', 5),
      card('hearts', 4),
      card('hearts', 3),
    ];
    st.players[3].capturedCards = [];

    // Final trick (1 card each in clubs: human wins with A♣, 0 penalty in trick 13)
    st.leadPlayerIndex = 0;
    st.activePlayerIndex = 0;
    st.players[0].hand = [card('clubs', 14)];
    st.players[1].hand = [card('clubs', 3)];
    st.players[2].hand = [card('clubs', 4)];
    st.players[3].hand = [card('clubs', 5)];
    st.currentTrick = [];

    // Verify 2-arg compile-time zero-peeking CPU view exposes zero rival hands
    st = applyHeartsAction(st, { type: 'PLAY_CARD', actorId: 'human', cardId: 'clubs-14' });
    const view1 = toHeartsCpuPublicView(st, 1);
    expect('players' in (view1 as unknown as Record<string, unknown>)).toBe(false);
    expect(view1.legalCards).toHaveLength(1);
    const cpuPick1 = chooseHeartsCpuCard(view1, mulberry32(9));
    expect(cpuPick1.id).toBe('clubs-3');

    st = applyHeartsAction(st, { type: 'PLAY_CARD', actorId: st.players[1].id, cardId: cpuPick1.id });
    st = applyHeartsAction(st, { type: 'PLAY_CARD', actorId: st.players[2].id, cardId: 'clubs-4' });
    st = applyHeartsAction(st, { type: 'PLAY_CARD', actorId: st.players[3].id, cardId: 'clubs-5' });

    expect(st.phase).toBe('hand_over');
    expect(st.players[0].handPoints).toBe(-10);
    expect(st.players[0].totalScore).toBe(-10);
  });

  it('4. Sudden-Death Tiebreaks: Classic War 26-26 maxRounds tie and Old Maid target-score tie never award arbitrary wins', () => {
    // Classic War 26-26 at round 26 (Blitz maxRounds = 26)
    let war = createInitialWarState(
      {
        mode: 'blitz',
        opponent: 'barnaby',
        difficulty: 'club',
        seed: 55,
      },
      'You',
    );
    war.roundNumber = 26;
    war.maxRounds = 26;
    // Before round 26: Human has 25 cards, CPU has 27 cards; Human wins round 26 (+1 net) -> 26 vs 26 tie at roundNumber === 26!
    const deck52: Card[] = [];
    for (const s of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      for (let r = 2; r <= 14; r += 1) {
        deck52.push(card(s, r as Card['rank']));
      }
    }
    const hWinCard = card('spades', 14);
    const cLoseCard = card('clubs', 2);
    const remaining = deck52.filter((c) => c.id !== hWinCard.id && c.id !== cLoseCard.id);
    war.players[0].reserve = [hWinCard];
    war.players[0].drawDeck = remaining.slice(0, 24);
    war.players[0].spoils = [];
    war.players[1].reserve = [cLoseCard];
    war.players[1].drawDeck = remaining.slice(24, 50);
    war.players[1].spoils = [];

    war = playWarDuelStep(war, hWinCard.id);
    expect(getTotalWarCards(war.players[0])).toBe(26);
    expect(getTotalWarCards(war.players[1])).toBe(26);
    expect(war.phase).toBe('awaiting_play');
    expect(war.roundNumber).toBe(27);
    expect(war.headline).toContain('Sudden-Death');

    // Old Maid target-score tie at 60+ pts (Tell-Hunter scoring; Seat 0 draws from Right neighbor Seat 2!)
    let om = createInitialOldMaidState(
      {
        mode: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'clover'],
        difficulty: 'club',
        targetMode: 'standard', // 60 pts target
        seed: 91,
      },
      'You',
    );
    // Human (Seat 0, 48) picks 9♠ from Right neighbor Seat 2 (48) -> donor Seat 2 empties FIRST (+15 -> 63), Human pairs (+5) & 2nd safe (+10 -> 63), Seat 1 holds Q♠!
    om.players[0].score = 48;
    om.players[1].score = 10;
    om.players[2].score = 48;
    om.safeFinishCount = 0;
    om.players.forEach((p) => {
      p.isSafe = false;
      p.safeOrder = undefined;
    });
    om.activePlayerIndex = 0;
    om.players[0].hand = [card('hearts', 9)];
    om.players[1].hand = [{ id: OLD_MAID_CARD_ID, suit: 'spades', rank: 12 }];
    om.players[2].hand = [card('spades', 9)];

    om = applyOldMaidAction(om, { type: 'PICK_SLOT', actorId: 'human', slotIndex: 0 });
    expect(om.players[0].score).toBe(63);
    expect(om.players[2].score).toBe(63);
    // Tied at 63 >= 60 target -> must play tiebreak hand ('hand_over'), NOT 'match_over'!
    expect(om.phase).toBe('hand_over');

    // Also verify Classic Old Maid Safe-Hands tiebreak (both Seat 0 & Seat 2 reach 3 Safe Hands -> 'hand_over'!)
    let omClassic = createInitialOldMaidState(
      {
        mode: 'classic',
        playerCount: 3,
        opponents: ['vesper', 'clover'],
        difficulty: 'club',
        targetMode: 'standard', // 3 safe hands target
        seed: 92,
      },
      'You',
    );
    omClassic.players[0].score = 2;
    omClassic.players[0].safeWins = 2;
    omClassic.players[1].score = 0;
    omClassic.players[1].safeWins = 0;
    omClassic.players[2].score = 2;
    omClassic.players[2].safeWins = 2;
    omClassic.safeFinishCount = 0;
    omClassic.players.forEach((p) => {
      p.isSafe = false;
      p.safeOrder = undefined;
    });
    omClassic.activePlayerIndex = 0;
    omClassic.players[0].hand = [card('hearts', 9)];
    omClassic.players[1].hand = [{ id: OLD_MAID_CARD_ID, suit: 'spades', rank: 12 }];
    omClassic.players[2].hand = [card('spades', 9)];
    omClassic = applyOldMaidAction(omClassic, { type: 'PICK_SLOT', actorId: 'human', slotIndex: 0 });
    expect(omClassic.players[0].score).toBe(3);
    expect(omClassic.players[2].score).toBe(3);
    expect(omClassic.phase).toBe('hand_over');
  });

  it('5. Post-Hand Ceremonies: populates Go Fish EV Coaching + Replay Scrubber and Gin Rummy Showdown Card Spread', () => {
    const gfCtrl = new MultiGameController(
      {
        gameId: 'go_fish',
        variantId: 'club',
        playerCount: 2,
        opponents: ['barnaby'],
        difficulty: 'club',
        targetMode: 'quick',
        worldId: 'park_bench',
        deckId: 'hoyle_heritage',
        jumboIndex: true,
        autoPond: true,
        seed: 12,
      },
      'You',
    );
    // Play a couple asks/turns and inspect post-hand coaching payload
    const firstKey = gfCtrl.getVisualState().humanHand[0].clickKey;
    gfCtrl.handleHandCardClick(firstKey);
    gfCtrl.handleHandCardClick(firstKey);
    const gfSummary = gfCtrl.getPostHandSummary();
    expect(gfSummary.goFishCoaching).toBeDefined();
    expect(gfSummary.goFishCoaching!.replayFrames.length).toBeGreaterThan(0);

    // Gin Rummy match played to hand_over
    const ginCtrl = new MultiGameController(
      {
        gameId: 'gin_rummy',
        variantId: 'standard',
        playerCount: 2,
        opponents: ['pip'],
        difficulty: 'master',
        targetMode: 'quick',
        worldId: 'conservatory_hearth',
        deckId: 'hoyle_heritage',
        jumboIndex: true,
        autoPond: true,
        seed: 2026,
      },
      'You',
    );
    for (let guard = 0; guard < 240 && !ginCtrl.isRoundOrMatchOver(); guard += 1) {
      if (ginCtrl.isCpuTurn()) {
        ginCtrl.stepCpuTurn();
      } else {
        const vis = ginCtrl.getVisualState();
        if (vis.coin.enabled) {
          ginCtrl.handlePrimaryCoinClick();
        } else if (vis.pond.isClickable) {
          ginCtrl.handlePondClick();
        } else {
          const playable = vis.humanHand.filter((h) => h.isPlayable);
          const pick = playable[playable.length - 1];
          if (pick) ginCtrl.handleHandCardClick(pick.clickKey);
        }
      }
    }
    expect(ginCtrl.isRoundOrMatchOver()).toBe(true);
    const ginSummary = ginCtrl.getPostHandSummary();
    expect(ginSummary.ginShowdown).toBeDefined();
    expect(ginSummary.ginShowdown!.outcome.length).toBeGreaterThan(0);
  });

  it('6. Progression, Trim Lock Enforcement & Daily Titles: covers all 6 games, blocks locked trims, zero legacy Diner/Espresso titles', () => {
    const ids = new Set(ACHIEVEMENTS_CATALOG.map((a) => a.id));
    for (const req of ['war_commander', 'crazy_eight_spinner', 'old_maid_escape', 'gin_architect', 'hearts_strategist']) {
      expect(ids.has(req)).toBe(true);
    }

    // Attempting to equip locked trim_gilded_brass before unlocking must be rejected
    const blocked = updateSaveProfile({ equippedTrimId: 'trim_gilded_brass' });
    expect(blocked.profile.equippedTrimId).toBeUndefined();

    // Winning 3 distinct games unlocks their achievements + trim_emerald_club
    recordUniversalMatchCompletion('classic_war', true, 2);
    recordUniversalMatchCompletion('gin_rummy', true, 2);
    const third = recordUniversalMatchCompletion('hearts', true, 4);
    expect(third.save.unlockedAchievementIds).toEqual(
      expect.arrayContaining(['war_commander', 'gin_architect', 'hearts_strategist']),
    );
    expect(third.save.unlockedCollectorIds).toContain('trim_emerald_club');

    // Once unlocked, equipping trim_emerald_club succeeds
    const equipped = updateSaveProfile({ equippedTrimId: 'trim_emerald_club' });
    expect(equipped.profile.equippedTrimId).toBe('trim_emerald_club');
    expect(loadSaveState().profile.equippedTrimId).toBe('trim_emerald_club');

    // Corrupting localStorage with a locked trim sanitizes back to undefined on load/write
    const tampered = loadSaveState();
    tampered.profile.equippedTrimId = 'trim_ivory_inlay';
    const sanitized = writeSaveState(tampered);
    expect(sanitized.profile.equippedTrimId).toBeUndefined();

    // Daily titles across 30 days contain zero legacy Neon Diner / Espresso Table names
    for (let d = 1; d <= 30; d += 1) {
      const spec = getDailyChallengeForDate(getLocalDateKey(new Date(2026, 5, d)));
      expect(spec.title).not.toMatch(/Neon Diner|Espresso Table/i);
    }
  });

  it('7. QualityGovernor & AudioEngine Budgets: < 500px 120Hz phones stay capped at balanced; AudioEngine decoded PCM stays <= 14 MB', () => {
    const origInnerW = window.innerWidth;
    const origInnerH = window.innerHeight;
    try {
      Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
      const mobileGov = new QualityGovernor('auto');
      expect(mobileGov.getEffectiveTier()).toBe('balanced');
      // Feed 220 super-fast 120Hz frames (8.3ms) across > 4 seconds
      for (let i = 0; i < 220; i += 1) {
        mobileGov.recordFrame(8.3, i * 25);
      }
      expect(mobileGov.getEffectiveTier()).toBe('balanced');

      Object.defineProperty(window, 'innerWidth', { value: 844, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 390, configurable: true });
      const landscapeGov = new QualityGovernor('auto');
      for (let i = 0; i < 220; i += 1) {
        landscapeGov.recordFrame(8.3, i * 25);
      }
      expect(landscapeGov.getEffectiveTier()).toBe('balanced');
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: origInnerW, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: origInnerH, configurable: true });
    }

    const audio = createAudioEngine();
    expect(audio.getDecodedPcmBytes()).toBeLessThanOrEqual(14 * 1024 * 1024);
    audio.dispose();
  });

  it('8. Round 2 Studio Assets & Catalog Metadata: Glimmer (pip) is Eurasian Magpie, Pullman is leather_inlay, V3 non-stitched grip-caps & aquarium vista exist', () => {
    expect(getMascotDef('pip').species).toBe('Eurasian Magpie');
    expect(getWorldDef('pullman_express').audioSurfaceTag).toBe('leather_inlay');
    expect(getWorldDef('conservatory_hearth').rimHex).toBe('#302621');

    const cleanBackdrop = path.join(ROOT, 'public/art/backdrops_clean/aquarium_gallery.webp');
    expect(fs.existsSync(cleanBackdrop)).toBe(true);

    // Live V3 non-stitched 3-Layer Paw Sandwich character plates & grip caps
    for (const rel of [
      'public/art/characters/sly_cat/north_grip_cap.webp',
      'public/art/characters/sly_cat/north_base.webp',
      'public/art/characters/sloppy_pig/north_grip_cap.webp',
      'public/art/characters/sloppy_pig/north_base.webp',
      'public/art/characters/elephant/north_grip_cap.webp',
      'public/art/characters/elephant/north_base.webp',
      'public/art/characters/golden_retriever/north_grip_cap.webp',
      'public/art/characters/golden_retriever/north_base.webp',
    ]) {
      const fp = path.join(ROOT, rel);
      expect(fs.existsSync(fp), `Missing V3 character plate/grip-cap ${rel}`).toBe(true);
    }

    for (const sfx of [
      'leather_card_slap_01.wav',
      'leather_card_slap_02.wav',
      'leather_card_slide_01.wav',
      'leather_card_slide_02.wav',
      'cedar_book_thump.wav',
    ]) {
      expect(fs.existsSync(path.join(ROOT, 'public/audio/sfx', sfx)), `Missing SFX ${sfx}`).toBe(true);
    }
  });
});
