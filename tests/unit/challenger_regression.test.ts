// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAllAudioAssetUrls } from '../../src/audio/manifest';
import { mulberry32 } from '../../src/core/rng';
import type {
  Card,
  DifficultyTier,
  GameState,
  GoFishConfig,
  MascotId,
  Rank,
  RulePresetId,
  TargetScoreMode,
} from '../../src/core/types';
import {
  GoFishSession,
  applyGoFishAction,
  assertScoreReconciliation,
  chooseCpuAction,
  createCpuMemory,
  createInitialGameState,
  createStandardDeck,
  getAskableRanks,
  hasAnyLegalCapFourth,
  toCpuPublicView,
  updateCpuMemory,
} from '../../src/games/go-fish';
import { applyAppUpdate, checkForAppUpdate, getCurrentBuildId } from '../../src/pwa/updater';
import { SAVE_STORAGE_KEY, createDefaultSaveState, writeSaveState } from '../../src/storage/saveStore';

const ROOT = path.resolve(__dirname, '../..');

function assertCardConservation52(state: GameState): void {
  const seenIds = new Set<string>();
  let total = 0;

  for (const p of state.players) {
    for (const c of p.hand) {
      total += 1;
      if (seenIds.has(c.id)) {
        throw new Error(`Duplicate card ${c.id} in player ${p.id}`);
      }
      seenIds.add(c.id);
    }
  }
  for (const c of state.pond) {
    total += 1;
    if (seenIds.has(c.id)) {
      throw new Error(`Duplicate card ${c.id} in pond`);
    }
    seenIds.add(c.id);
  }
  for (const m of state.melds) {
    for (const c of m.cards) {
      total += 1;
      if (seenIds.has(c.id)) {
        throw new Error(`Duplicate card ${c.id} in meld ${m.id}`);
      }
      seenIds.add(c.id);
    }
  }

  if (total !== 52 || seenIds.size !== 52) {
    throw new Error(`Card conservation violated: total=${total}, unique=${seenIds.size}`);
  }
}

function assertValidStateInvariants(state: GameState): void {
  assertCardConservation52(state);
  assertScoreReconciliation(state.players);

  for (const p of state.players) {
    if (!Number.isFinite(p.score) || Number.isNaN(p.score) || !Number.isFinite(p.breakdown.total)) {
      throw new Error(`Invalid/NaN score for ${p.id}: ${p.score}`);
    }
    if (
      p.breakdown.triosOrBooks < 0 ||
      p.breakdown.cap4th < 0 ||
      p.breakdown.cleanOut < 0 ||
      p.breakdown.hookWagers < 0
    ) {
      throw new Error(`Negative breakdown component for ${p.id}`);
    }
  }

  if (state.phase === 'awaiting_ask' || state.phase === 'awaiting_pond_tap') {
    const active = state.players[state.activePlayerIndex];
    if (!active || active.hand.length <= 0) {
      throw new Error(`Active player ${active?.id} has 0 cards in phase ${state.phase}`);
    }
    if (state.pond.length === 0) {
      const playersWithCards = state.players.filter((p) => p.hand.length > 0);
      if (playersWithCards.length < 2 && !hasAnyLegalCapFourth(state)) {
        throw new Error(
          `Only ${playersWithCards.length} player(s) hold cards while pond is empty and no Cap-4th remains in active phase ${state.phase}`,
        );
      }
    }
  }
}

/**
 * Minimal self-contained PNG RGBA decoder for 8-bit PNGs (supports both colorType 6 direct RGBA
 * and colorType 3 indexed palette with PLTE + tRNS alpha; used to verify 4px alpha border === 0).
 */
function decodePngRgba(filePath: string): { width: number; height: number; rgba: Uint8Array } {
  const buf = fs.readFileSync(filePath);
  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(buf.subarray(0, 8).equals(PNG_SIG), `${filePath} is not a valid PNG`).toBe(true);

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let plte: Buffer | null = null;
  let trns: Buffer | null = null;
  const idatChunks: Buffer[] = [];

  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      plte = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  expect(bitDepth).toBe(8);
  expect(
    colorType === 6 || colorType === 3,
    `${filePath} must be RGBA (colorType 6) or indexed-alpha (colorType 3), got ${colorType}`,
  ).toBe(true);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = colorType === 6 ? 4 : 1;
  const stride = width * bpp;
  const recon = new Uint8Array(width * height * bpp);

  function paeth(a: number, b: number, c: number): number {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  }

  let inPos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[inPos++];
    const rowStart = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[inPos++];
      const a = x >= bpp ? recon[rowStart + x - bpp] : 0;
      const b = y > 0 ? recon[rowStart - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[rowStart - stride + x - bpp] : 0;
      let decoded = val;
      if (filter === 1) decoded = (val + a) & 0xff;
      else if (filter === 2) decoded = (val + b) & 0xff;
      else if (filter === 3) decoded = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) decoded = (val + paeth(a, b, c)) & 0xff;
      recon[rowStart + x] = decoded;
    }
  }

  if (colorType === 6) {
    return { width, height, rgba: recon };
  }

  expect(plte, `${filePath} indexed PNG missing PLTE chunk`).not.toBeNull();
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const idx = recon[i];
    const pOff = idx * 3;
    rgba[i * 4] = plte && pOff + 2 < plte.length ? plte[pOff] : 0;
    rgba[i * 4 + 1] = plte && pOff + 2 < plte.length ? plte[pOff + 1] : 0;
    rgba[i * 4 + 2] = plte && pOff + 2 < plte.length ? plte[pOff + 2] : 0;
    rgba[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255;
  }

  return { width, height, rgba };
}

describe('Gate 2 Empirical Challenger — Regression & Stress Suite', () => {
  it('1. 240-Game Monte Carlo Stress Fuzz: zero deadlocks, zero NaN/reconciliation bugs, zero 0-card active players, strict 52-card conservation', () => {
    const presets: RulePresetId[] = ['club', 'classic'];
    const difficulties: DifficultyTier[] = ['relaxed', 'club', 'master'];
    const targetModes: TargetScoreMode[] = ['quick', 'standard', 'grand'];
    const mascots: MascotId[] = ['mochi', 'barnaby', 'vesper', 'pip'];

    const TOTAL_GAMES = 240;
    let totalStepsExecuted = 0;
    let totalUndosExecuted = 0;
    let totalHandsPlayed = 0;
    const prematurePondEndings: Array<{ gameIdx: number; phase: string; pondRemaining: number }> = [];

    for (let gameIdx = 0; gameIdx < TOTAL_GAMES; gameIdx += 1) {
      const rng = mulberry32(10001 + gameIdx * 7919);
      const playerCount = (gameIdx % 2 === 0 ? 2 : 3) as 2 | 3;
      const rulePreset = presets[gameIdx % presets.length];
      const difficulty = difficulties[Math.floor(gameIdx / 2) % difficulties.length];
      const targetMode = targetModes[Math.floor(gameIdx / 6) % targetModes.length];
      const autoPond = gameIdx % 3 !== 0;

      const opp1 = mascots[gameIdx % mascots.length];
      const opp2 = mascots[(gameIdx + 1 + (gameIdx % 3)) % mascots.length];
      const opponents: MascotId[] = playerCount === 2 ? [opp1] : [opp1, opp2];

      const config: GoFishConfig = {
        rulePreset,
        playerCount,
        opponents,
        difficulty,
        targetMode,
        autoPond,
        worldId: 'reef',
        deckId: 'classic_crisp',
        jumboIndex: true,
        seed: 50000 + gameIdx * 131,
      };

      const session = new GoFishSession(config, 'Challenger');
      assertValidStateInvariants(session.getState());

      let steps = 0;
      const MAX_STEPS = 4500;
      let gameUndos = 0;

      while (session.getState().phase !== 'match_over' && steps < MAX_STEPS) {
        steps += 1;
        totalStepsExecuted += 1;
        const st = session.getState();
        assertValidStateInvariants(st);

        if (st.phase === 'hand_over') {
          if (st.pond.length > 0) {
            prematurePondEndings.push({ gameIdx, phase: st.phase, pondRemaining: st.pond.length });
          }
          totalHandsPlayed += 1;
          session.startNextHand();
          assertValidStateInvariants(session.getState());
          continue;
        }

        // Occasionally test Undo on human turn (capped per game so match still completes)
        if (session.isHumanTurn() && session.canUndo() && gameUndos < 3 && rng.next() < 0.08) {
          const ok = session.undo();
          expect(ok).toBe(true);
          gameUndos += 1;
          totalUndosExecuted += 1;
          assertValidStateInvariants(session.getState());
          continue;
        }

        if (session.isHumanTurn()) {
          if (st.phase === 'awaiting_pond_tap') {
            session.drawPond();
          } else {
            const capable = session.getCapableRanksForHuman();
            const human = st.players[0];
            const nonEmptyOpps = st.players.filter((p) => !p.isHuman && p.hand.length > 0);
            const askable = getAskableRanks(st, human.id);
            if (
              capable.length > 0 &&
              (nonEmptyOpps.length === 0 || askable.length === 0 || rng.next() < 0.8)
            ) {
              session.capFourth(capable[rng.nextInt(capable.length)]);
            } else {
              expect(nonEmptyOpps.length).toBeGreaterThan(0);
              expect(askable.length).toBeGreaterThan(0);
              const target = nonEmptyOpps[rng.nextInt(nonEmptyOpps.length)];
              const rank = askable[rng.nextInt(askable.length)];
              const callHook = rng.next() < 0.35;
              session.ask(target.id, rank, callHook);
            }
          }
        } else if (session.isCpuTurn()) {
          session.stepCpuTurn();
        } else {
          throw new Error(`Game ${gameIdx} stalled in phase=${st.phase}`);
        }

        assertValidStateInvariants(session.getState());
      }

      expect(
        session.getState().phase,
        `Game ${gameIdx} (${playerCount}P ${rulePreset} ${difficulty} ${targetMode}) hit max steps ${MAX_STEPS}`,
      ).toBe('match_over');
      const finalSt = session.getState();
      if (finalSt.pond.length > 0) {
        prematurePondEndings.push({
          gameIdx,
          phase: finalSt.phase,
          pondRemaining: finalSt.pond.length,
        });
      }
      totalHandsPlayed += 1;
    }

    expect(totalStepsExecuted).toBeGreaterThan(2000);
    expect(totalUndosExecuted).toBeGreaterThan(10);
    expect(totalHandsPlayed).toBeGreaterThanOrEqual(TOTAL_GAMES);
    expect(
      prematurePondEndings,
      `Premature hand/match endings with non-empty Pond detected in ${prematurePondEndings.length} hands`,
    ).toEqual([]);
  }, 15000);

  it('1b. Boundary Probe: simultaneous 0-card hands via Ask+Meld while Pond still has cards must refill from Pond, NOT prematurely end hand', () => {
    const state = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['mochi'],
      difficulty: 'club',
      targetMode: 'standard',
      autoPond: true,
      worldId: 'reef',
      deckId: 'classic_crisp',
      jumboIndex: true,
      seed: 909,
    });

    // Build valid 52-card conservation state where 10 ranks are already melded (30 cards + 10? Let's make 40 cards in melds, 9 in pond, 2 in human, 1 in cpu-1)
    const deck = createStandardDeck();
    const byRank = new Map<Rank, Card[]>();
    for (const c of deck) {
      const arr = byRank.get(c.rank) ?? [];
      arr.push(c);
      byRank.set(c.rank, arr);
    }

    // Ranks 2..11 capped (40 cards), rank 12 split (2 human, 1 cpu-1), rank 12 4th + 13 + 14 (9 cards) in pond
    state.melds = ([2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as Rank[]).map((r, i) => ({
      id: `m-${r}`,
      ownerId: i % 2 === 0 ? 'human' : 'cpu-1',
      rank: r,
      kind: 'trio',
      cards: byRank.get(r)!,
      cappedById: i % 2 === 0 ? 'human' : 'cpu-1',
      pointsAwarded: 40,
    }));
    const queens = byRank.get(12)!;
    state.players[0].hand = [queens[0], queens[1]];
    state.players[1].hand = [queens[2]];
    state.pond = [queens[3], ...byRank.get(13)!, ...byRank.get(14)!];
    state.activePlayerIndex = 0;
    state.phase = 'awaiting_ask';
    assertCardConservation52(state);

    // Human asks cpu-1 for Q -> steals cpu-1's last card & melds Trio of Qs -> BOTH players have 0 cards, while Pond STILL has 9 cards!
    const next = applyGoFishAction(state, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: 12,
    });
    assertCardConservation52(next);

    // Spec 5.1: while pond.length > 0, empty hands MUST trigger Recursive Refill instead of ending the hand with 9 cards in Pond!
    expect(next.pond.length).toBeLessThan(9);
    expect(next.phase).toBe('awaiting_ask');
  });

  it('2. Honest AI Information Isolation Probe: chooseCpuAction depends strictly on CpuPublicView + CpuMemory and never peeks at hidden hands/pond/isBluff', () => {
    const configs: GoFishConfig[] = [
      {
        rulePreset: 'club',
        playerCount: 2,
        opponents: ['vesper'],
        difficulty: 'master',
        targetMode: 'standard',
        autoPond: true,
        worldId: 'reef',
        deckId: 'classic_crisp',
        jumboIndex: true,
        seed: 7001,
      },
      {
        rulePreset: 'club',
        playerCount: 3,
        opponents: ['mochi', 'vesper'],
        difficulty: 'master',
        targetMode: 'standard',
        autoPond: true,
        worldId: 'catcafe',
        deckId: 'four_color_pro',
        jumboIndex: true,
        seed: 7002,
      },
      {
        rulePreset: 'classic',
        playerCount: 3,
        opponents: ['barnaby', 'pip'],
        difficulty: 'club',
        targetMode: 'standard',
        autoPond: true,
        worldId: 'diner',
        deckId: 'classic_crisp',
        jumboIndex: true,
        seed: 7003,
      },
    ];

    let probesChecked = 0;

    for (const cfg of configs) {
      const session = new GoFishSession(cfg, 'ProbeHuman');
      for (let step = 0; step < 30; step += 1) {
        const st = session.getState();
        if (st.phase === 'hand_over' || st.phase === 'match_over') break;

        if (session.isCpuTurn()) {
          const active = session.getActivePlayer();
          // Clone stateA and create stateB where ALL hidden opponent hands + pond cards are scrambled
          // while preserving exact hand counts, pond count, melds, scores, and public history.
          const stateA = structuredClone(st);
          const stateB = structuredClone(st);

          // Collect all hidden cards (every player except active CPU + pond)
          const hiddenPool: Card[] = [];
          for (const p of stateB.players) {
            if (p.id !== active.id) {
              hiddenPool.push(...p.hand);
            }
          }
          hiddenPool.push(...stateB.pond);

          // Reverse/rotate hidden pool so opponent hands change completely in stateB
          const rotated = [...hiddenPool.slice(1), ...hiddenPool.slice(0, 1)].reverse();
          let cursor = 0;
          for (const p of stateB.players) {
            if (p.id !== active.id) {
              const count = p.hand.length;
              p.hand = rotated.slice(cursor, cursor + count);
              cursor += count;
            }
          }
          stateB.pond = rotated.slice(cursor);

          // Flip activeTell.isBluff if present
          if (stateB.activeTell) {
            stateB.activeTell.isBluff = !stateB.activeTell.isBluff;
          }

          assertCardConservation52(stateB);

          const viewA = toCpuPublicView(stateA, active.id);
          const viewB = toCpuPublicView(stateB, active.id);

          // Verify CpuPublicView does not contain opponent Card[] or isBluff
          for (const vp of viewA.players) {
            expect('hand' in vp).toBe(false);
          }
          if (viewA.activeTell) {
            expect('isBluff' in viewA.activeTell).toBe(false);
          }
          expect(viewA.players).toEqual(viewB.players);
          expect(viewA.myHand).toEqual(viewB.myHand);
          expect(viewA.pondCount).toBe(viewB.pondCount);
          expect(viewA.activeTell).toEqual(viewB.activeTell);

          const memA = updateCpuMemory(
            createCpuMemory(active.id, cfg.difficulty, st.handNumber),
            viewA,
            mulberry32(42 + step),
          );
          const memB = updateCpuMemory(
            createCpuMemory(active.id, cfg.difficulty, st.handNumber),
            viewB,
            mulberry32(42 + step),
          );

          const actA = chooseCpuAction(viewA, memA, mulberry32(999 + step));
          const actB = chooseCpuAction(viewB, memB, mulberry32(999 + step));
          expect(actA).toEqual(actB);
          probesChecked += 1;

          session.stepCpuTurn();
        } else if (session.isHumanTurn()) {
          if (st.phase === 'awaiting_pond_tap') {
            session.drawPond();
          } else {
            const rank = st.players[0].hand[0].rank;
            session.ask(session.getDefaultTargetId()!, rank, false);
          }
        }
      }
    }

    expect(probesChecked).toBeGreaterThanOrEqual(15);
  });

  it('2b. PublicView Hygiene Probe: toCpuPublicView should not leak secret drawn card rank/cardsMoved on other players fish_draw/refill events', () => {
    const state = createInitialGameState({
      rulePreset: 'club',
      playerCount: 2,
      opponents: ['mochi'],
      difficulty: 'master',
      targetMode: 'standard',
      autoPond: true,
      worldId: 'reef',
      deckId: 'classic_crisp',
      jumboIndex: true,
      seed: 888,
    });
    // Force human miss -> fish_draw from pond
    const cpuRanks = new Set(state.players[1].hand.map((c) => c.rank));
    const missRank = state.players[0].hand.find((c) => !cpuRanks.has(c.rank))!.rank;
    const afterMiss = applyGoFishAction(state, {
      type: 'ASK',
      actorId: 'human',
      targetId: 'cpu-1',
      rank: missRank,
    });

    const fishEv = afterMiss.history.find((e) => e.kind === 'fish_draw' && e.actorId === 'human');
    if (fishEv) {
      const cpuView = toCpuPublicView(afterMiss, 'cpu-1');
      const cpuFishEv = cpuView.recentHistory.find((e) => e.seq === fishEv.seq)!;
      // If actorId !== myPlayerId and event is non-wish fish_draw, secret rank/cardsMoved must NOT be exposed in CpuPublicView!
      expect(cpuFishEv.cardsMoved).toBeUndefined();
      expect(cpuFishEv.rank).toBeUndefined();
    }
  });

  it('3a. Asset Invariants: all 9 live active .glb models are valid GLB v2 binaries and live V3 roster/deck manifests match schema', () => {
    const expectedModels = [
      'pullman_express_table.glb',
      'velvet_club_table.glb',
      'kitchen_morning_table.glb',
      'conservatory_hearth_table.glb',
      'aquarium_slate_table.glb',
      'park_bench_table.glb',
      'blackjack_shoe.glb',
      'lobby_oak_table.glb',
      'lobby_hearth_tray.glb',
    ];

    for (const file of expectedModels) {
      const fullPath = path.join(ROOT, 'public/models', file);
      expect(fs.existsSync(fullPath), `Missing model ${file}`).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.length).toBeGreaterThan(20);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(buf.readUInt32LE(4)).toBe(2);
      const chunk0Type = buf.subarray(16, 20).toString('ascii');
      expect(chunk0Type).toBe('JSON');
    }

    const rosterPath = path.join(ROOT, 'public/art/characters/roster_manifest.json');
    expect(fs.existsSync(rosterPath)).toBe(true);
    const roster = JSON.parse(fs.readFileSync(rosterPath, 'utf8')) as {
      schemaVersion: number;
      characters: Array<{ id: string; status: string }>;
    };
    expect(roster.schemaVersion).toBe(3);
    expect(roster.characters.length).toBe(10);

    const deckMetaPath = path.join(ROOT, 'public/art/decks_v3/vegas_jumbo_1974/meta.json');
    expect(fs.existsSync(deckMetaPath)).toBe(true);
    const deckMeta = JSON.parse(fs.readFileSync(deckMetaPath, 'utf8')) as {
      id: string;
      atlas: { cols: number; rows: number; hdWidth: number; hdHeight: number };
      qa: { backRot180Pct: number; outerCornerMaxAlpha: number; bottomPipsInverted180: boolean };
    };
    expect(deckMeta.id).toBe('vegas_jumbo_1974');
    expect(deckMeta.atlas.cols).toBe(8);
    expect(deckMeta.atlas.rows).toBe(7);
    expect(deckMeta.qa.backRot180Pct).toBe(0);
    expect(deckMeta.qa.outerCornerMaxAlpha).toBe(0);
    expect(deckMeta.qa.bottomPipsInverted180).toBe(true);
  });

  it('3b. Art & Audio Asset Invariants: crest-the-classics.png 4px outer border has all pixels alpha === 0, all live v2/v3 art assets & all audio WAVs exist', () => {
    const crestPath = path.join(ROOT, 'public/art/crest-the-classics.png');
    expect(fs.existsSync(crestPath)).toBe(true);
    const { width, height, rgba } = decodePngRgba(crestPath);
    expect(width).toBeGreaterThanOrEqual(1000);
    expect(height).toBeGreaterThanOrEqual(520);

    let nonZeroBorderPixels = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (x < 4 || x >= width - 4 || y < 4 || y >= height - 4) {
          const alpha = rgba[(y * width + x) * 4 + 3];
          if (alpha !== 0) {
            nonZeroBorderPixels += 1;
          }
        }
      }
    }
    expect(
      nonZeroBorderPixels,
      `crest-the-classics.png has ${nonZeroBorderPixels} non-transparent pixels in 4px outer border`,
    ).toBe(0);

    const liveCharacters = [
      'sly_cat',
      'sloppy_pig',
      'elephant',
      'golden_retriever',
      'mule',
      'peacock',
      'chameleon',
      'magpie',
      'monkey',
      'tortoise',
    ] as const;

    const requiredArt = [
      'public/art/crest-the-classics.png',
      'public/art/worlds_v2/pullman_express/vista_full.webp',
      'public/art/worlds_v2/velvet_club/vista_full.webp',
      'public/art/worlds_v2/kitchen_morning/vista_full.webp',
      'public/art/worlds_v2/conservatory_hearth/vista_full.webp',
      'public/art/worlds_v2/aquarium_slate/vista_full.webp',
      'public/art/worlds_v2/park_bench/overlook_full.webp',
      'public/art/decks_v3/vegas_jumbo_1974/atlas_52_hd.webp',
      'public/art/decks_v3/vegas_jumbo_1974/back.webp',
      'public/art/decks_v3/vegas_jumbo_1974/tuck_box.webp',
      ...liveCharacters.flatMap((c) => [
        `public/art/characters/${c}/north_base.webp`,
        `public/art/characters/${c}/west_3q.webp`,
        `public/art/characters/${c}/west_expr_2x2.webp`,
      ]),
    ];
    expect(requiredArt.length).toBe(40);
    for (const rel of requiredArt) {
      const full = path.join(ROOT, rel);
      expect(fs.existsSync(full), `Missing art asset ${rel}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(1024);
    }

    // Audio manifest WAV integrity
    for (const url of getAllAudioAssetUrls()) {
      const rel = url.replace(/^\.\//, 'public/');
      const full = path.join(ROOT, rel);
      expect(fs.existsSync(full), `Missing audio asset ${rel}`).toBe(true);
      const header = fs.readFileSync(full).subarray(0, 12);
      expect(header.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(header.subarray(8, 12).toString('ascii')).toBe('WAVE');
    }
  });

  describe('3c. PWA version.json exclusion & non-destructive updater.ts checks', () => {
    const backing = new Map<string, string>();
    const deletedCacheKeys: string[] = [];

    beforeEach(() => {
      backing.clear();
      deletedCacheKeys.length = 0;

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
        key(i: number) {
          return Array.from(backing.keys())[i] ?? null;
        },
        removeItem(key: string) {
          backing.delete(key);
        },
        setItem(key: string, val: string) {
          backing.set(key, String(val));
        },
      };
      vi.stubGlobal('localStorage', storage);

      const defSave = createDefaultSaveState();
      defSave.profile.playerName = 'ChallengerSave';
      defSave.stats.gamesWon = 7;
      writeSaveState(defSave);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('vite.config.ts and dist/sw.js exclude version.json from precache and route it NetworkOnly', () => {
      const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
      expect(viteCfg).toContain("globIgnores: ['**/version.json']");
      expect(viteCfg).toContain('navigateFallbackDenylist');
      expect(viteCfg).toContain("handler: 'NetworkOnly'");

      const swPath = path.join(ROOT, 'dist/sw.js');
      expect(fs.existsSync(swPath), 'dist/sw.js must exist').toBe(true);
      const swContent = fs.readFileSync(swPath, 'utf8');
      expect(swContent).not.toContain('url:"version.json"');
      expect(swContent).not.toContain('"version.json"');
      expect(swContent).toContain('NetworkOnly');
      expect(swContent).toContain('denylist:[/version\\.json/,/\\/audio\\//,/\\/(art|models|textures)\\//]');
    });

    it('updater.ts handles UP TO DATE, UPDATE READY, and OFFLINE while preserving all of localStorage', async () => {
      const currentId = getCurrentBuildId();
      const expectedSavedJson = localStorage.getItem(SAVE_STORAGE_KEY);
      expect(expectedSavedJson).toContain('ChallengerSave');

      // 1. UP TO DATE
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          json: async () => ({ buildId: currentId, version: '0.3.0-gate3', builtAt: '2026-12-06T00:00:00Z' }),
        })),
      );
      const upToDate = await checkForAppUpdate('./version.json');
      expect(upToDate.status).toBe('up_to_date');
      expect(upToDate.message).toBe(`UP TO DATE • BUILD ${currentId}`);
      expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBe(expectedSavedJson);

      // 2. UPDATE READY + applyAppUpdate preserves localStorage
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          json: async () => ({ buildId: '99999999-next', version: '0.3.1', builtAt: '2026-12-07T00:00:00Z' }),
        })),
      );
      const updateReady = await checkForAppUpdate('./version.json');
      expect(updateReady.status).toBe('update_available');
      expect(updateReady.message).toBe('UPDATE READY • BUILD 99999999-next');

      vi.stubGlobal('caches', {
        keys: async () => ['workbox-precache-v2-old', 'runtime-cache'],
        delete: async (k: string) => {
          deletedCacheKeys.push(k);
          return true;
        },
      });
      const reloadMock = vi.fn();
      const replaceMock = vi.fn();
      const unregisterMock = vi.fn(async () => true);
      vi.stubGlobal('location', {
        href: 'https://mshaffe1111.github.io/ClassicCardsGames/',
        replace: replaceMock,
        reload: reloadMock,
      });
      vi.stubGlobal('navigator', {
        onLine: true,
        serviceWorker: {
          getRegistrations: async () => [{ unregister: unregisterMock }],
        },
      });

      await applyAppUpdate();
      expect(deletedCacheKeys).toEqual(['workbox-precache-v2-old', 'runtime-cache']);
      expect(unregisterMock).toHaveBeenCalledTimes(1);
      expect(replaceMock).toHaveBeenCalledTimes(1);
      expect(String(replaceMock.mock.calls[0]?.[0] ?? '')).toMatch(/\?_upd=\d+/);
      expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBe(expectedSavedJson);

      // 3. OFFLINE (network error & non-ok HTTP)
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new Error('Network offline');
        }),
      );
      const offlineErr = await checkForAppUpdate('./version.json');
      expect(offlineErr.status).toBe('offline');
      expect(offlineErr.message).toBe(`OFFLINE MODE • CACHED BUILD ${currentId}`);
      expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBe(expectedSavedJson);

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({ ok: false, status: 503 })),
      );
      const offlineHttp = await checkForAppUpdate('./version.json');
      expect(offlineHttp.status).toBe('offline');
      expect(offlineHttp.message).toBe(`OFFLINE MODE • CACHED BUILD ${currentId}`);
      expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBe(expectedSavedJson);
    });
  });
});
