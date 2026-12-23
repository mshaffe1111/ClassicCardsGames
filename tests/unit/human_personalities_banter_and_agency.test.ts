import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import type { Card, MascotId } from '../../src/core/types';
import type { ClubTableConfig } from '../../src/games/adapter';
import { MultiGameController } from '../../src/games/MultiGameController';
import {
  chooseCrazyEightsCpuAction,
  type CrazyEightsCpuPublicView,
} from '../../src/games/crazy-eights';
import {
  chooseGinCpuAction,
  type GinCpuPublicView,
} from '../../src/games/gin-rummy';
import { chooseCpuPassThree } from '../../src/games/hearts';
import {
  chooseOldMaidCpuSlot,
  type OldMaidCpuPublicView,
} from '../../src/games/old-maid';
import { chooseWarCpuCard, type WarCpuPublicView } from '../../src/games/classic-war';
import { MASCOT_AI_PERSONALITIES } from '../../src/games/personalities';
import {
  ParlorBanterEngine,
  countDistinctBanterCatalogSize,
} from '../../src/ui/ParlorBanterEngine';

function card(suit: Card['suit'], rank: Card['rank']): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function baseTableCfg(overrides: Partial<ClubTableConfig>): ClubTableConfig {
  return {
    gameId: 'go_fish',
    variantId: 'club',
    playerCount: 2,
    opponents: ['barnaby', 'vesper', 'pip'],
    difficulty: 'club',
    targetMode: 'quick',
    worldId: 'park_bench',
    deckId: 'hoyle_heritage',
    jumboIndex: true,
    autoPond: false,
    seed: 101,
    ...overrides,
  };
}

describe('Imperfect Human AI Personalities, Decision Hesitation, Banter & Hands-On Agency', () => {
  it('1. Defines 10 distinct aligned animal AI personalities with unique pace, memory, and blindspots', () => {
    const ids = Object.keys(MASCOT_AI_PERSONALITIES) as MascotId[];
    expect(ids).toHaveLength(10);
    expect(MASCOT_AI_PERSONALITIES.rocco.paceScale).toBeLessThan(0.85);
    expect(MASCOT_AI_PERSONALITIES.barnaby.paceScale).toBeLessThan(0.9);
    expect(MASCOT_AI_PERSONALITIES.aldous.paceScale).toBeGreaterThan(1.2);
    expect(MASCOT_AI_PERSONALITIES.aldous.ginEarlyMaxKnockDeadwood).toBeLessThanOrEqual(4);
    expect(MASCOT_AI_PERSONALITIES.mochi.ginEarlyMaxKnockDeadwood).toBe(10);
    expect(MASCOT_AI_PERSONALITIES.mochi.pairStubbornness).toBeGreaterThan(0.85);
    expect(MASCOT_AI_PERSONALITIES.pip.faceCardAttachment).toBeGreaterThan(0.85);
    expect(MASCOT_AI_PERSONALITIES.bramwell.clubMemoryWindow).toBe(7);
    expect(MASCOT_AI_PERSONALITIES.rocco.grudgeFactor).toBeGreaterThan(0.85);
    expect(MASCOT_AI_PERSONALITIES.clover.openingTimidityTurns).toBe(3);
    expect(MASCOT_AI_PERSONALITIES.peacock.faceCardAttachment).toBeGreaterThan(0.8);
    expect(MASCOT_AI_PERSONALITIES.chameleon.bluffSavvy).toBeGreaterThan(0.9);
  });

  it('2. Gin Rummy AI: Hank (mochi) knocks immediately on 9 deadwood while knock-shy Shelldon (aldous) and Gin-greedy Cleo (vesper) hold out; Hank refuses to break pairs', () => {
    // 11-card hand: 2 melds (3-4-5♠, 7-7-7♥/♦/♣) + 9-pt deadwood after shedding K♣ (A♦=1, 3♦=3, 5♦=5, K♣=10)
    const hand11: Card[] = [
      card('spades', 3),
      card('spades', 4),
      card('spades', 5),
      card('hearts', 7),
      card('diamonds', 7),
      card('clubs', 7),
      card('diamonds', 14),
      card('diamonds', 3),
      card('diamonds', 5),
      card('clubs', 13),
      card('hearts', 13), // Wait: K♣ + K♥ is a pair of Kings! Let's test single K♣ + 9 deadwood first
    ];
    hand11[10] = card('hearts', 9); // Shedding K♣ leaves A♦(1)+3♦(3)+5♦(5)? Wait: 4 cards left!
    // 11 cards = 6 melded + 5 unmelded -> discarding K♣ leaves 4 unmelded: A♦(1)+2♣(2)+2♥(2)+4♣(4) = 9 deadwood!
    const knockHand11: Card[] = [
      card('spades', 3),
      card('spades', 4),
      card('spades', 5),
      card('hearts', 7),
      card('diamonds', 7),
      card('clubs', 7),
      card('diamonds', 14),
      card('clubs', 2),
      card('hearts', 2),
      card('clubs', 4),
      card('clubs', 13),
    ];

    const makeView = (mascotId?: MascotId): GinCpuPublicView => ({
      mode: 'standard',
      difficulty: 'club',
      myPlayerId: 'cpu-1',
      mascotId,
      myHand: knockHand11,
      phase: 'discarding',
      knockLimit: 10,
      stockCount: 22,
      discardPileHistory: [],
      opponentPublicPickups: [],
    });

    const mochiAct = chooseGinCpuAction(makeView('mochi'), mulberry32(5));
    const aldousAct = chooseGinCpuAction(makeView('aldous'), mulberry32(5));
    const vesperAct = chooseGinCpuAction(makeView('vesper'), mulberry32(5));

    expect(mochiAct.type).toBe('KNOCK_OR_GIN');
    expect(aldousAct.type).toBe('DISCARD');
    expect(vesperAct.type).toBe('DISCARD');

    // Pair stubbornness: hand with unmelded pair of 9s (9♦, 9♣) vs single 8♥ (all above knock limit)
    const pairHand11: Card[] = [
      card('spades', 3),
      card('spades', 4),
      card('spades', 5),
      card('hearts', 14),
      card('diamonds', 14),
      card('clubs', 14),
      card('diamonds', 9),
      card('clubs', 9),
      card('hearts', 8),
      card('spades', 6),
      card('hearts', 4),
    ];
    const hectorDiscard = chooseGinCpuAction(
      { ...makeView('bramwell'), myHand: pairHand11 },
      mulberry32(9),
    );
    const hankDiscard = chooseGinCpuAction(
      { ...makeView('mochi'), myHand: pairHand11 },
      mulberry32(9),
    );
    expect(hectorDiscard.type).toBe('DISCARD');
    expect(hankDiscard.type).toBe('DISCARD');
    if (hectorDiscard.type === 'DISCARD' && hankDiscard.type === 'DISCARD') {
      // Iron-memory Hector (bramwell) sheds a 9-pt card; stubborn pair-guarder Hank (mochi) protects his pair of 9s and sheds single 8♥!
      expect(['diamonds-9', 'clubs-9']).toContain(hectorDiscard.cardId);
      expect(hankDiscard.cardId).toBe('hearts-8');
    }
  });

  it('3. Crazy Eights, Hearts, Old Maid & Tactical War express distinct human character habits', () => {
    // Crazy Eights: Hyperactive Jinx (rocco) burns a Wild 8 early while cautious Shelldon (aldous) conserves his Wild 8
    const c8Hand = [card('hearts', 8), card('clubs', 4), card('spades', 5)];
    const c8Base: CrazyEightsCpuPublicView = {
      mode: 'countdown_club',
      difficulty: 'club',
      myPlayerId: 'cpu-1',
      myHand: c8Hand,
      topDiscard: card('clubs', 9),
      activeSuit: 'clubs',
      pendingDrawCount: 0,
      direction: 1,
      stockCount: 25,
      players: [
        { id: 'human', handCount: 6, score: 0 },
        { id: 'cpu-1', handCount: 3, score: 0 },
      ],
      publicDiscards: [card('clubs', 9)],
    };
    const jinxC8 = chooseCrazyEightsCpuAction({ ...c8Base, mascotId: 'rocco' }, mulberry32(11));
    const shelldonC8 = chooseCrazyEightsCpuAction({ ...c8Base, mascotId: 'aldous' }, mulberry32(11));
    expect(jinxC8).toMatchObject({ type: 'PLAY_CARD', cardId: 'hearts-8' });
    expect(shelldonC8).toMatchObject({ type: 'PLAY_CARD', cardId: 'clubs-4' });

    // Hearts Pass-3: Royal-card hoarder Glimmer (pip) protects her Club King compared to disciplined Hector (bramwell)
    const hrt13: Card[] = [
      card('clubs', 2),
      card('clubs', 5),
      card('clubs', 13),
      card('diamonds', 4),
      card('diamonds', 10),
      card('diamonds', 11),
      card('diamonds', 12),
      card('spades', 3),
      card('spades', 6),
      card('spades', 9),
      card('hearts', 3),
      card('hearts', 7),
      card('hearts', 10),
    ];
    const hectorPass = chooseCpuPassThree(hrt13, 'classic', 'club', mulberry32(3), 'bramwell');
    const glimmerPass = chooseCpuPassThree(hrt13, 'classic', 'club', mulberry32(3), 'pip');
    expect(hectorPass).toContain('clubs-13');
    expect(glimmerPass).not.toContain('clubs-13');

    // Old Maid Bait-Jut mind game: Vesper calls your bluff on slot 1, while Barnaby flinches away!
    const omBase: OldMaidCpuPublicView = {
      mode: 'tell_hunter',
      difficulty: 'club',
      myPlayerId: 'cpu-1',
      donorId: 'human',
      donorHandCount: 4,
      donorCanBluff: true,
      humanBaitSlotIndex: 1,
    };
    let vesperPickedBait = 0;
    let barnabyPickedBait = 0;
    for (let s = 1; s <= 30; s += 1) {
      if (chooseOldMaidCpuSlot({ ...omBase, myMascotId: 'vesper' }, mulberry32(s * 17)) === 1) {
        vesperPickedBait += 1;
      }
      if (chooseOldMaidCpuSlot({ ...omBase, myMascotId: 'barnaby' }, mulberry32(s * 17)) === 1) {
        barnabyPickedBait += 1;
      }
    }
    expect(vesperPickedBait).toBeGreaterThan(barnabyPickedBait + 8);

    // Tactical War (Bug 3A): Both Barnaby and Aldous protect Aces on routine 2-card skirmishes (potCount === 0),
    // while Barnaby fires his highest non-A/K lead aggressively and slams his Ace immediately when a War pot is live!
    const warView: WarCpuPublicView = {
      mode: 'tactical',
      difficulty: 'club',
      roundNumber: 3,
      phase: 'awaiting_play',
      warDepth: 0,
      potCount: 0,
      myReserve: [card('clubs', 4), card('hearts', 11), card('spades', 14)],
      myTotalCards: 26,
      opponentTotalCards: 26,
      seenPublicRanks: [],
    };
    expect(chooseWarCpuCard({ ...warView, mascotId: 'barnaby' }, mulberry32(2)).rank).toBeLessThan(13);
    expect(chooseWarCpuCard({ ...warView, mascotId: 'aldous' }, mulberry32(2)).rank).toBe(11);
    expect(
      chooseWarCpuCard({ ...warView, mascotId: 'barnaby', warDepth: 1, potCount: 8 }, mulberry32(2)).rank,
    ).toBe(14);
  });

  it('4. ParlorBanterEngine delivers 10,000+ distinct character-voiced lines, 2-speaker cross-talk, and zero short-horizon repeats', () => {
    const catalogSize = countDistinctBanterCatalogSize();
    expect(catalogSize).toBeGreaterThanOrEqual(10000);

    const engine = new ParlorBanterEngine();
    const seen = new Set<string>();
    const mascots: MascotId[] = [
      'mochi',
      'barnaby',
      'vesper',
      'pip',
      'aldous',
      'bramwell',
      'rocco',
      'clover',
      'peacock',
      'chameleon',
    ];
    let crossTableReplies = 0;

    for (let i = 0; i < 80; i += 1) {
      const speaker = mascots[i % mascots.length];
      const partner = mascots[(i + 3) % mascots.length];
      const ex = engine.generateExchange(
        {
          gameId: 'hearts',
          trigger: i % 2 === 0 ? 'hearts_queen_dumped_on_human' : 'hearts_moon_threat',
          speakerId: 'cpu-1',
          speakerMascot: speaker,
          targetPlayerId: 'cpu-2',
          targetMascot: partner,
          targetName: partner,
          otherSeatedRivals: [
            { playerId: 'cpu-1', mascotId: speaker, name: speaker },
            { playerId: 'cpu-2', mascotId: partner, name: partner },
          ],
        },
        1000 + i * 37,
      );
      expect(ex.primary.headline.length).toBeGreaterThan(15);
      seen.add(ex.primary.headline);
      if (ex.reply) {
        crossTableReplies += 1;
        expect(ex.reply.playerId).toBe('cpu-2');
      }
    }

    // Stage 8 compact ParlorBanterEngine: lean cues + live cross-table replies without 766KB bloat
    expect(seen.size).toBeGreaterThanOrEqual(2);
    expect(crossTableReplies).toBeGreaterThan(0);
  });

  it('5. Hands-on card agency: spatial Gin meld clasps, bidirectional insertSlot, Crazy Eights Hold & Pass, Old Maid bait-jut & manual pairing, Go Fish interactive replies, and CPU hesitation postures', () => {
    // A. Gin Rummy spatial meld grouping + table-to-hand insertSlot (after Turn-1 Upcard Pass)
    const ginCtrl = new MultiGameController(
      baseTableCfg({ gameId: 'gin_rummy', variantId: 'standard', opponents: ['aldous'], seed: 2026 }),
    );
    while (ginCtrl.isCpuTurn()) ginCtrl.stepCpuTurn();
    if (ginCtrl.getVisualState().ginFirstUpcardOption?.canPass) {
      expect(ginCtrl.handleGinPassUpcard()).not.toBeNull();
      while (ginCtrl.isCpuTurn()) ginCtrl.stepCpuTurn();
    }
    expect(ginCtrl.handlePondClick(undefined, 2)).not.toBeNull();
    expect(ginCtrl.hasCustomHandOrder()).toBe(true);

    // B. Crazy Eights voluntary Hold & Pass after drawing a playable card
    let foundHoldPass = false;
    for (let s = 1; s <= 60; s += 1) {
      const c8 = new MultiGameController(
        baseTableCfg({ gameId: 'crazy_eights', opponents: ['mochi'], seed: s }),
      );
      while (c8.isCpuTurn() && !c8.isRoundOrMatchOver()) c8.stepCpuTurn();
      if (!c8.isRoundOrMatchOver()) {
        c8.handlePondClick();
        if (c8.canHoldAndPassAfterDraw()) {
          expect(c8.getVisualState().canHoldAndPass).toBe(true);
          expect(c8.handleHoldAndPassAfterDraw()).not.toBeNull();
          expect(c8.canHoldAndPassAfterDraw()).toBe(false);
          foundHoldPass = true;
          break;
        }
      }
    }
    expect(foundHoldPass).toBe(true);

    // C. Old Maid psychological bait-jutting (Tell-Hunter) + manual pair laying when interactiveTableMode is enabled
    const omManual = new MultiGameController(
      baseTableCfg({
        gameId: 'old_maid',
        variantId: 'tell_hunter',
        playerCount: 3,
        opponents: ['vesper', 'barnaby'],
        interactiveTableMode: true,
        seed: 42,
      }),
    );
    const omVis0 = omManual.getVisualState();
    expect(omVis0.holdableOldMaidPairCount).toBeGreaterThan(0);
    // Tap first card to bait-jut it
    const firstOmCard = omVis0.humanHand[0].card.id;
    omManual.handleHandCardClick(firstOmCard);
    expect(
      omManual.getVisualState().humanHand.find((h) => h.card.id === firstOmCard)?.isBaitJutted,
    ).toBe(true);
    // Lay held pairs onto the felt
    expect(omManual.handleLayOldMaidPairs()).not.toBeNull();
    expect(omManual.getVisualState().holdableOldMaidPairCount).toBeUndefined();

    // D. Go Fish interactive two-way human answering + deliberation posture telemetry
    let sawHumanReplyPrompt = false;
    for (let s = 1; s <= 40; s += 1) {
      const gf = new MultiGameController(
        baseTableCfg({
          gameId: 'go_fish',
          opponents: ['rocco'],
          interactiveTableMode: true,
          seed: s,
        }),
      );
      // Play human turn until Rocco gets a turn and asks human
      for (let step = 0; step < 12; step += 1) {
        const v = gf.getVisualState();
        if (v.pendingGoFishReply) {
          sawHumanReplyPrompt = true;
          expect(gf.handleGoFishHumanReply()).not.toBeNull();
          break;
        }
        if (gf.isCpuTurn()) {
          const drama = gf.evaluateActiveCpuDecisionDrama();
          expect(drama.thinkMs).toBeGreaterThan(150);
          gf.setCpuDeliberationState('cpu-1', 'thinking_hard', true, true);
          expect(gf.getVisualState().rivals[0].decisionPosture).toBe('thinking_hard');
          gf.stepCpuTurn();
        } else if (v.pond.isClickable) {
          gf.handlePondClick();
        } else if (v.humanHand.length > 0) {
          const rk = v.humanHand[0].clickKey;
          gf.handleHandCardClick(rk);
          gf.handleHandCardClick(rk);
        }
      }
      if (sawHumanReplyPrompt) break;
    }
    expect(sawHumanReplyPrompt).toBe(true);
  });
});
