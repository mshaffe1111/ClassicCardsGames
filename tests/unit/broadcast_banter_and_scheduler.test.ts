import { describe, expect, it } from 'vitest';
import type { GameId, MascotId, Rank, Suit } from '../../src/core/types';
import {
  AIR_POCKET_REPLY_STAGGER_MS,
  BANTER_PRIORITY_DWELL_MS,
  BanterPriorityScheduler,
  MOBILE_ACTIVE_BANTER_MAX_CHARS,
  ParlorBanterEngine,
  classifyBanterPriority,
  formatTargetPossessive,
  getBystanderChimeInToPlayerChat,
  getPlayerChatCategories,
  getProtectedDwellMs,
  getRivalReplyToPlayerChat,
  type BanterContext,
  type PlayerChatCategoryId,
  type BanterPriorityTier,
  type BanterPriorityTrigger,
  type BanterTrigger,
} from '../../src/ui/ParlorBanterEngine';

const MASCOT_EXHAUSTIVE: Record<MascotId, true> = {
  mochi: true,
  barnaby: true,
  vesper: true,
  pip: true,
  aldous: true,
  bramwell: true,
  rocco: true,
  clover: true,
  peacock: true,
  chameleon: true,
};
const ALL_MASCOTS = Object.keys(MASCOT_EXHAUSTIVE) as MascotId[];

const ALL_GAMES: readonly GameId[] = [
  'go_fish',
  'classic_war',
  'crazy_eights',
  'old_maid',
  'gin_rummy',
  'hearts',
];

/** Compile-time exhaustive record of every BanterTrigger so new triggers cannot silently escape testing. */
const TRIGGER_PRIORITY_EXPECTATIONS: Readonly<Record<BanterTrigger, BanterPriorityTier>> = {
  opening_deal: 'P2',
  thinking_heavy: 'P2',
  self_insight: 'P2',
  human_slow_play: 'P2',
  slow_play_needle: 'P2',
  gofish_ask_hit_human: 'P2',
  gofish_robbed_by_human: 'P2',
  gofish_miss_pond: 'P2',
  gofish_hook_called: 'P1',
  go_fish_hook_hit: 'P1',
  go_fish_hook_miss: 'P1',
  gofish_book_slammed: 'P1',
  gofish_cap_fourth: 'P1',
  gofish_human_miss_go_fish: 'P2',
  gofish_human_wish: 'P1',
  gofish_caught_on_line: 'P1',
  gofish_refill_announce: 'P2',
  gofish_human_meld: 'P2',
  gin_discard_taunt: 'P2',
  gin_snatch_upcard: 'P2',
  gin_knock_or_gin: 'P1',
  gin_knock: 'P1',
  gin_undercut_shock: 'P0',
  gin_human_pickup: 'P2',
  gin_human_knock_or_gin: 'P1',
  gin_undercut: 'P0',
  hearts_pass_exchange: 'P2',
  hearts_queen_dumped_on_human: 'P1',
  hearts_queen_dumped: 'P1',
  hearts_ate_queen: 'P1',
  hearts_moon_threat: 'P1',
  hearts_moon_watch: 'P1',
  hearts_moon_shot: 'P0',
  hearts_broken: 'P1',
  hearts_jack_diamonds: 'P1',
  hearts_human_dumped_queen: 'P1',
  c8_wild_suit_shift: 'P1',
  c8_draw_two_attack: 'P1',
  c8_one_card_warning: 'P1',
  crazy_eights_one_card: 'P1',
  crazy_human_wild_eight: 'P2',
  crazy_human_draw_two: 'P1',
  crazy_human_one_card: 'P1',
  oldmaid_pluck_suspense: 'P2',
  oldmaid_pair_relief: 'P2',
  oldmaid_safe_escape: 'P1',
  oldmaid_human_paired: 'P2',
  old_maid_caught: 'P1',
  war_tie_clash: 'P1',
  war_pot_swept: 'P1',
  war_clash: 'P2',
  war_upset: 'P1',
  war_stolen_royal: 'P0',
  war_stolen_royal_won: 'P0',
  poker_slow_roll: 'P1',
  poker_bluff_reveal: 'P0',
  poker_all_in_sweat: 'P0',
  blackjack_dealer_bust: 'P1',
  blackjack_natural_21: 'P0',
  grudge_payback: 'P1',
  winning_gloating: 'P2',
  losing_grumble: 'P2',
  hand_win_celebration: 'P0',
  hand_loss_groan: 'P0',
  match_win: 'P0',
  match_bust: 'P0',
  human_react_nice_play: 'P0',
  human_react_no_way: 'P0',
  human_react_go_fish: 'P0',
  human_react_bluff_check: 'P0',
  human_react_good_game: 'P0',
  human_quick_react_nice_play: 'P0',
  human_quick_react_no_way: 'P0',
  human_quick_react_go_fish: 'P0',
  human_quick_react_bluff_check: 'P0',
  human_quick_react_good_game: 'P0',
};
const ALL_BANTER_TRIGGERS = Object.keys(TRIGGER_PRIORITY_EXPECTATIONS) as BanterTrigger[];

const NEW_BROADCAST_TRIGGERS: readonly BanterTrigger[] = [
  'war_stolen_royal',
  'war_stolen_royal_won',
  'hearts_moon_watch',
  'gin_undercut_shock',
  'gofish_caught_on_line',
  'poker_slow_roll',
  'poker_bluff_reveal',
  'poker_all_in_sweat',
  'blackjack_dealer_bust',
  'blackjack_natural_21',
];

const HUMAN_QUICK_REACT_TRIGGERS: readonly BanterTrigger[] = [
  'human_quick_react_nice_play',
  'human_quick_react_no_way',
  'human_quick_react_go_fish',
  'human_quick_react_bluff_check',
  'human_quick_react_good_game',
];

const AIR_POCKET_TRIGGERS: readonly BanterTrigger[] = [
  'opening_deal',
  'human_slow_play',
  'slow_play_needle',
  'war_tie_clash',
  'war_pot_swept',
  'war_stolen_royal',
  'war_stolen_royal_won',
  'gin_knock_or_gin',
  'gin_knock',
  'gin_undercut_shock',
  'gin_undercut',
  'hearts_moon_watch',
  'hearts_moon_shot',
  'hearts_moon_threat',
  'old_maid_caught',
  'oldmaid_safe_escape',
  'hand_win_celebration',
  'hand_loss_groan',
  'match_win',
  'match_bust',
  'poker_slow_roll',
  'poker_bluff_reveal',
  'poker_all_in_sweat',
  'blackjack_dealer_bust',
  'blackjack_natural_21',
  'gofish_caught_on_line',
];

const STOLEN_ROYALS_49_CHARS = 'Ace of Spades, King of Hearts, and Queen of Clubs';

const ELLIPSIS_RE = /(\.\.\.|…|\.{2,})/;
const BURIED_DUP_RE = /\bburied\s+buried\b/i;
const BURIED_TWICE_RE = /\bburied\b.*\bburied\b/i;
const YOUS_POSSESSIVE_RE = /\byou\.?['’]s\b/i;
const COMMA_YOU_VOCATIVE_RE = /,\s+you\b/i;
// NOTE: Suit symbols (♠♥♦♣) are non-word chars (\W), so \b must NOT follow A[♠♥♦♣]!
const BAD_ARTICLE_RE = /\ba\s+(?:(?:8|11|18|8\d|ace|eight)\b|A[♠♥♦♣])/i;
const VICTORIAN_GHOST_RE = /\b(?:monocle|waistcoat|wax\s+seal)\b/i;
const UNRESOLVED_PLACEHOLDER_RE = /\{[a-zA-Z0-9_]+\}/;
const BROKEN_DOT_PUNCT_RE = /\.(?:[!?]|['’]s\b)/;

function gameForTrigger(trigger: BanterTrigger): GameId {
  if (trigger.startsWith('gofish_') || trigger.startsWith('go_fish_')) return 'go_fish';
  if (trigger.startsWith('gin_')) return 'gin_rummy';
  if (trigger.startsWith('hearts_')) return 'hearts';
  if (trigger.startsWith('c8_') || trigger.startsWith('crazy_')) return 'crazy_eights';
  if (trigger.startsWith('oldmaid_') || trigger.startsWith('old_maid_')) return 'old_maid';
  if (trigger.startsWith('war_')) return 'classic_war';
  return 'hearts';
}

/** Fast non-allocating invariant checker for high-volume matrix sweeps (avoids 250k+ Chai allocations). */
function collectMobileActiveViolations(
  line: string,
  label: string,
  violations: string[],
  maxViolations = 25,
): void {
  if (violations.length >= maxViolations) return;
  if (line.length === 0) {
    violations.push(`${label} -> empty line`);
    return;
  }
  if (line.length > MOBILE_ACTIVE_BANTER_MAX_CHARS) {
    violations.push(
      `${label} -> exceeded ${MOBILE_ACTIVE_BANTER_MAX_CHARS} chars (${line.length}): "${line}"`,
    );
  }
  if (ELLIPSIS_RE.test(line)) {
    violations.push(`${label} -> ellipsis leak: "${line}"`);
  }
  if (BURIED_DUP_RE.test(line) || BURIED_TWICE_RE.test(line)) {
    violations.push(`${label} -> duplicated "buried": "${line}"`);
  }
  if (YOUS_POSSESSIVE_RE.test(line)) {
    violations.push(`${label} -> bad possessive "You's": "${line}"`);
  }
  if (COMMA_YOU_VOCATIVE_RE.test(line)) {
    violations.push(`${label} -> awkward ", you": "${line}"`);
  }
  if (BAD_ARTICLE_RE.test(line)) {
    violations.push(`${label} -> bad indefinite article: "${line}"`);
  }
  if (VICTORIAN_GHOST_RE.test(line)) {
    violations.push(`${label} -> Victorian ghost: "${line}"`);
  }
  if (UNRESOLVED_PLACEHOLDER_RE.test(line)) {
    violations.push(`${label} -> unresolved template placeholder: "${line}"`);
  }
  if (BROKEN_DOT_PUNCT_RE.test(line)) {
    violations.push(`${label} -> broken trailing-dot punctuation: "${line}"`);
  }
}

function assertMobileActiveLineInvariants(line: string, label: string): void {
  const violations: string[] = [];
  collectMobileActiveViolations(line, label, violations);
  expect(violations, label).toEqual([]);
}

function assertCleanDesktopOrAirPocketLine(
  line: string,
  label: string,
  options?: { forbidEllipsis?: boolean; forbidVocativeYou?: boolean },
): void {
  expect(line.length, `${label} -> empty`).toBeGreaterThan(0);
  expect(line, `${label} -> duplicated "Buried buried": "${line}"`).not.toMatch(BURIED_DUP_RE);
  expect(line, `${label} -> doubled "buried ... buried": "${line}"`).not.toMatch(BURIED_TWICE_RE);
  expect(line, `${label} -> bad possessive "You's": "${line}"`).not.toMatch(YOUS_POSSESSIVE_RE);
  expect(line, `${label} -> bad indefinite article: "${line}"`).not.toMatch(BAD_ARTICLE_RE);
  expect(line, `${label} -> Victorian ghost: "${line}"`).not.toMatch(VICTORIAN_GHOST_RE);
  expect(line, `${label} -> unresolved template placeholder: "${line}"`).not.toMatch(
    UNRESOLVED_PLACEHOLDER_RE,
  );
  expect(line, `${label} -> broken trailing-dot punctuation: "${line}"`).not.toMatch(
    BROKEN_DOT_PUNCT_RE,
  );
  if (options?.forbidEllipsis) {
    expect(line, `${label} -> ellipsis leak: "${line}"`).not.toMatch(ELLIPSIS_RE);
  }
  if (options?.forbidVocativeYou) {
    expect(line, `${label} -> broken ", You" vocative: "${line}"`).not.toMatch(/,\s+you[.!?—]/i);
  }
}

describe('Wave 2B — Mobile Banter Invariants, Air-Pocket Roasts, Broadcast Triggers & Priority Scheduler', () => {
  describe('1. mobile_active Exhaustive Invariant Matrix', () => {
    it('enforces <= 52 chars, single-line output, zero ellipsis, grammar hygiene, and zero Victorian ghosts across all 10 mascots x all 76 triggers x 9 adversarial contexts x 4 seeds', () => {
      expect(ALL_MASCOTS).toHaveLength(10);
      expect(ALL_BANTER_TRIGGERS).toHaveLength(76);
      expect(MOBILE_ACTIVE_BANTER_MAX_CHARS).toBe(52);
      expect(STOLEN_ROYALS_49_CHARS).toHaveLength(49);

      // Guard our own BAD_ARTICLE_RE against non-word suit symbol boundary regressions
      expect(BAD_ARTICLE_RE.test('Pulled a A♠!')).toBe(true);
      expect(BAD_ARTICLE_RE.test('Pulled a 8♠!')).toBe(true);
      expect(BAD_ARTICLE_RE.test('Pulled an A♠!')).toBe(false);
      expect(BAD_ARTICLE_RE.test('Pulled an 8♠!')).toBe(false);

      interface AdversarialCase {
        name: string;
        targetName?: string;
        targetPlayerId?: string;
        targetMascot?: MascotId;
        rank?: Rank;
        suit?: Suit;
        pointsDelta?: number;
        stolenRoyalsLabel?: string;
        withSeatedRivals?: boolean;
      }

      const adversarialCases: readonly AdversarialCase[] = [
        {
          name: '12-char custom name + 49-char stolenRoyals + rank 8 + delta 8',
          targetName: 'BartholomewX',
          targetPlayerId: 'human',
          rank: 8,
          suit: 'spades',
          pointsDelta: 8,
          stolenRoyalsLabel: STOLEN_ROYALS_49_CHARS,
          withSeatedRivals: true,
        },
        {
          name: 'targetName=You + rank Ace(14) + delta 11 + "buried Ace of Spades"',
          targetName: 'You',
          targetPlayerId: 'human',
          rank: 14,
          suit: 'hearts',
          pointsDelta: 11,
          stolenRoyalsLabel: 'buried Ace of Spades',
        },
        {
          name: 'ellipsis name "Sam..." + rank 13 + delta 18 + stolenRoyals undefined',
          targetName: 'Sam...',
          targetPlayerId: 'human',
          rank: 13,
          suit: 'diamonds',
          pointsDelta: 18,
          stolenRoyalsLabel: undefined,
        },
        {
          name: 'pure ellipsis name "..." + undefined rank/suit + stolenRoyals empty string',
          targetName: '...',
          targetPlayerId: 'human',
          rank: undefined,
          suit: undefined,
          pointsDelta: 2,
          stolenRoyalsLabel: '',
        },
        {
          name: 'rival CPU 12-char name + leading-ellipsis buried spoils',
          targetName: 'Maximilianus',
          targetPlayerId: 'cpu-2',
          rank: 8,
          suit: 'clubs',
          pointsDelta: 8,
          stolenRoyalsLabel: '...buried Ace of Spades...',
          withSeatedRivals: true,
        },
        {
          name: 'unicode ellipsis name "Alex…" + leading-space buried spoils',
          targetName: 'Alex…',
          targetPlayerId: 'human',
          rank: 14,
          suit: 'spades',
          pointsDelta: 80,
          stolenRoyalsLabel: '   buried Ace of Spades',
        },
        {
          name: 'special "the table" target + double-dot label + delta 88',
          targetName: 'the table',
          targetPlayerId: 'human',
          rank: 8,
          suit: 'hearts',
          pointsDelta: 88,
          stolenRoyalsLabel: '..King of Hearts..',
        },
        {
          name: 'trailing-period "You." + doubled buried spoils with trailing period',
          targetName: 'You.',
          targetPlayerId: 'human',
          rank: 12,
          suit: 'diamonds',
          pointsDelta: 14,
          stolenRoyalsLabel: 'buried buried Ace of Spades.',
        },
        {
          name: 'trailing-period "Sam." + bare "buried" spoils + rank Ace(14)',
          targetName: 'Sam.',
          targetPlayerId: 'human',
          rank: 14,
          suit: 'clubs',
          pointsDelta: 8,
          stolenRoyalsLabel: 'buried',
        },
      ];

      // 4 seeds cover every template in 2..4-entry pools across all 10 x 74 x 9 = 26,640 exchanges
      const seeds = [7, 17, 109, 433];
      const violations: string[] = [];
      let totalChecked = 0;

      for (let mIdx = 0; mIdx < ALL_MASCOTS.length; mIdx += 1) {
        const mascot = ALL_MASCOTS[mIdx];
        const partner1 = ALL_MASCOTS[(mIdx + 1) % ALL_MASCOTS.length];
        const partner2 = ALL_MASCOTS[(mIdx + 2) % ALL_MASCOTS.length];
        const seatedRivals = [
          { playerId: 'cpu-1', mascotId: mascot, name: mascot },
          { playerId: 'cpu-2', mascotId: partner1, name: partner1 },
          { playerId: 'cpu-3', mascotId: partner2, name: partner2 },
        ];
        const engine = new ParlorBanterEngine();

        for (let tIdx = 0; tIdx < ALL_BANTER_TRIGGERS.length; tIdx += 1) {
          const trigger = ALL_BANTER_TRIGGERS[tIdx];
          const gameId = gameForTrigger(trigger);

          for (let aIdx = 0; aIdx < adversarialCases.length; aIdx += 1) {
            const adv = adversarialCases[aIdx];

            for (let sIdx = 0; sIdx < seeds.length; sIdx += 1) {
              const seed = seeds[sIdx];
              const ctx: BanterContext = {
                gameId,
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetName: adv.targetName,
                targetPlayerId: adv.targetPlayerId,
                targetMascot: adv.targetMascot,
                rank: adv.rank,
                suit: adv.suit,
                pointsDelta: adv.pointsDelta,
                stolenRoyalsLabel: adv.stolenRoyalsLabel,
                maxLengthMode: 'mobile_active',
                otherSeatedRivals: adv.withSeatedRivals ? seatedRivals : undefined,
              };

              const ex = engine.generateExchange(ctx, seed);
              totalChecked += 1;

              if (
                ex.maxLengthMode !== 'mobile_active' ||
                ex.lines.length !== 1 ||
                ex.reply !== undefined ||
                ex.staggerMs !== undefined ||
                ex.primary.headline !== ex.headline ||
                ex.primary.text !== ex.headline ||
                ex.lines[0].text !== ex.headline ||
                ex.lines[0].staggerMs !== 0
              ) {
                if (violations.length < 25) {
                  violations.push(
                    `[${mascot} | ${trigger} | ${adv.name} | seed=${seed}] -> broken single-line mobile_active envelope (lines=${ex.lines.length}, reply=${String(ex.reply)}, staggerMs=${String(ex.staggerMs)})`,
                  );
                }
              }

              collectMobileActiveViolations(
                ex.headline,
                `[${mascot} | ${trigger} | ${adv.name} | seed=${seed}]`,
                violations,
              );
            }
          }
        }
      }

      expect(totalChecked).toBe(10 * 76 * adversarialCases.length * seeds.length);
      expect(violations).toEqual([]);
    }, 20_000);

    it('keeps direct generateThinkingMutter, generateSlowPlayNeedle, formatTargetPossessive, and trailing-period target names spotless across all 10 mascots', () => {
      const engine = new ParlorBanterEngine();
      const violations: string[] = [];

      for (const mascot of ALL_MASCOTS) {
        for (const gameId of ALL_GAMES) {
          for (let seed = 1; seed <= 16; seed += 1) {
            const mutter = engine.generateThinkingMutter(
              'cpu-1',
              mascot,
              gameId,
              seed * 31,
              'mobile_active',
            );
            if (mutter.text !== mutter.headline) {
              violations.push(`thinkingMutter[${mascot}|${gameId}|${seed}] text !== headline`);
            }
            collectMobileActiveViolations(
              mutter.headline,
              `thinkingMutter[${mascot}|${gameId}|seed=${seed}]`,
              violations,
            );
          }
        }

        for (let seed = 1; seed <= 16; seed += 1) {
          const needle = engine.generateSlowPlayNeedle(
            'cpu-1',
            mascot,
            seed * 47,
            'mobile_active',
          );
          if (needle.text !== needle.headline) {
            violations.push(`slowPlayNeedle[${mascot}|${seed}] text !== headline`);
          }
          collectMobileActiveViolations(
            needle.headline,
            `slowPlayNeedle[${mascot}|seed=${seed}]`,
            violations,
          );
        }
      }
      expect(violations).toEqual([]);

      // formatTargetPossessive adversarial grammar guarantees (including trailing/leading dots)
      expect(formatTargetPossessive('You')).toBe('your');
      expect(formatTargetPossessive('you')).toBe('your');
      expect(formatTargetPossessive('You.')).toBe('your');
      expect(formatTargetPossessive('.You.')).toBe('your');
      expect(formatTargetPossessive('You...')).toBe('your');
      expect(formatTargetPossessive('...')).toBe('your');
      expect(formatTargetPossessive('.')).toBe('your');
      expect(formatTargetPossessive('   ')).toBe('your');
      expect(formatTargetPossessive('')).toBe('your');
      expect(formatTargetPossessive(undefined)).toBe('your');
      expect(formatTargetPossessive('Sam...')).toBe('Sam’s');
      expect(formatTargetPossessive('Sam.')).toBe('Sam’s');
      expect(formatTargetPossessive('Dr. Jones')).toBe('Dr’s');
      expect(formatTargetPossessive('Alex…')).toBe('Alex’s');
      expect(formatTargetPossessive('..Pat..')).toBe('Pat’s');
      expect(formatTargetPossessive('BartholomewX')).toBe('BartholomewX’s');
      expect(formatTargetPossessive('You', 'mochi')).toBe('Hank’s');

      // Desktop & mobile targetName='You.' / 'Sam.' must NEVER leak ", You." or "Sam.." or "Sam.!"
      for (const mascot of ['vesper', 'rocco', 'chameleon', 'bramwell', 'mochi'] as const) {
        const cleanEngine = new ParlorBanterEngine();
        for (const targetName of ['You.', 'Sam.', 'You...', 'Sam...']) {
          for (const trigger of ['oldmaid_pluck_suspense', 'hearts_queen_dumped_on_human'] as const) {
            for (const seed of [1, 2, 3, 4]) {
              const dEx = cleanEngine.generateExchange(
                {
                  gameId: gameForTrigger(trigger),
                  trigger,
                  speakerId: 'cpu-1',
                  speakerMascot: mascot,
                  targetPlayerId: 'human',
                  targetName,
                  maxLengthMode: 'desktop',
                },
                seed,
              );
              assertCleanDesktopOrAirPocketLine(
                dEx.headline,
                `target-dot desktop[${mascot}|${trigger}|${targetName}|${seed}]`,
                { forbidVocativeYou: true },
              );
              expect(dEx.headline).not.toMatch(/Sam\.\.|You\.\.|Sam\.!|You\.!/);

              const mEx = cleanEngine.generateExchange(
                {
                  gameId: gameForTrigger(trigger),
                  trigger,
                  speakerId: 'cpu-1',
                  speakerMascot: mascot,
                  targetPlayerId: 'human',
                  targetName,
                  maxLengthMode: 'mobile_active',
                },
                seed,
              );
              assertMobileActiveLineInvariants(
                mEx.headline,
                `target-dot mobile[${mascot}|${trigger}|${targetName}|${seed}]`,
              );
            }
          }
        }
      }

      // Indefinite article hygiene on vowel-sound ranks (8, Ace) and numbers (8, 11, 18, 80, 88)
      let sawAn8OrAnAce = false;
      let sawAnDelta = false;
      for (const mascot of ALL_MASCOTS) {
        const artEngine = new ParlorBanterEngine();
        for (const rank of [8, 14] as const) {
          for (const seed of [19, 41, 83]) {
            const gf = artEngine.generateExchange(
              {
                gameId: 'go_fish',
                trigger: 'gofish_caught_on_line',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                rank,
                maxLengthMode: 'mobile_active',
              },
              seed,
            );
            assertMobileActiveLineInvariants(gf.headline, `article gofish[${mascot}|rank=${rank}]`);
            if (/\ban (?:8|Ace)\b/.test(gf.headline)) {
              sawAn8OrAnAce = true;
            }
          }
        }
        for (const delta of [8, 11, 18, 80, 88]) {
          for (const seed of [23, 59]) {
            const wp = artEngine.generateExchange(
              {
                gameId: 'classic_war',
                trigger: 'war_pot_swept',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                pointsDelta: delta,
                maxLengthMode: 'mobile_active',
              },
              seed,
            );
            assertMobileActiveLineInvariants(
              wp.headline,
              `article war_pot_swept[${mascot}|delta=${delta}]`,
            );
            if (/\b[aA]n (?:8|11|18|80|88)-card\b/.test(wp.headline)) {
              sawAnDelta = true;
            }
          }
        }
      }
      expect(sawAn8OrAnAce).toBe(true);
      expect(sawAnDelta).toBe(true);
    });

    it('sanitizes war_stolen_royal spoils labels cleanly across undefined, empty, leading-space/ellipsis/doubled "buried", trailing-dot, and 49-char inputs in mobile_active, desktop (including composed fallback), and air_pocket', () => {
      const stolenInputs: ReadonlyArray<string | undefined> = [
        undefined,
        '',
        '   ',
        'buried',
        'buried Ace of Spades',
        '   buried Ace of Spades',
        '...buried Ace of Spades',
        'buried buried Ace of Spades',
        'Buried King of Hearts.',
        'buried Ace of Spades...',
        'Ace of Spades.',
        '...',
        STOLEN_ROYALS_49_CHARS,
      ];

      for (const mascot of ALL_MASCOTS) {
        const engine = new ParlorBanterEngine();
        for (const stolenRoyalsLabel of stolenInputs) {
          // 6 seeds also exhaust the 2 bespoke desktop templates so buildSituationObservation composition runs!
          for (const seed of [3, 29, 71, 113, 197, 311]) {
            const mobileEx = engine.generateExchange(
              {
                gameId: 'classic_war',
                trigger: 'war_stolen_royal',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                stolenRoyalsLabel,
                maxLengthMode: 'mobile_active',
              },
              seed,
            );
            assertMobileActiveLineInvariants(
              mobileEx.headline,
              `war_stolen_royal mobile[${mascot}|label=${String(stolenRoyalsLabel)}|seed=${seed}]`,
            );
            if (stolenRoyalsLabel === STOLEN_ROYALS_49_CHARS) {
              expect(
                mobileEx.headline,
                `war_stolen_royal 49-char retry should stay on-topic [${mascot}]`,
              ).toMatch(/royalty|spoils|buried|burn|war|flip/i);
            }

            const desktopEx = engine.generateExchange(
              {
                gameId: 'classic_war',
                trigger: 'war_stolen_royal',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                stolenRoyalsLabel,
                maxLengthMode: 'desktop',
              },
              seed,
            );
            assertCleanDesktopOrAirPocketLine(
              desktopEx.headline,
              `war_stolen_royal desktop[${mascot}|label=${String(stolenRoyalsLabel)}|seed=${seed}]`,
              { forbidEllipsis: true },
            );
          }
        }
      }

      // Air-pocket cross-table war_stolen_royal (bespoke mochi->pip AND wildcard vesper->aldous)
      for (const [attacker, defender] of [
        ['mochi', 'pip'],
        ['vesper', 'aldous'],
      ] as const) {
        const apEngine = new ParlorBanterEngine();
        for (const stolenRoyalsLabel of stolenInputs) {
          const apEx = apEngine.generateExchange(
            {
              gameId: 'classic_war',
              trigger: 'war_stolen_royal',
              speakerId: 'cpu-1',
              speakerMascot: attacker,
              targetPlayerId: 'human',
              targetName: 'You',
              stolenRoyalsLabel,
              otherSeatedRivals: [
                { playerId: 'cpu-1', mascotId: attacker, name: attacker },
                { playerId: 'cpu-2', mascotId: defender, name: defender },
              ],
              maxLengthMode: 'air_pocket',
            },
            77,
          );
          expect(apEx.lines).toHaveLength(2);
          expect(apEx.staggerMs).toBe(850);
          assertCleanDesktopOrAirPocketLine(
            apEx.lines[0].text,
            `war_stolen_royal air_pocket[${attacker}->${defender}|${String(stolenRoyalsLabel)}]#0`,
            { forbidEllipsis: true },
          );
          assertCleanDesktopOrAirPocketLine(
            apEx.lines[1].text,
            `war_stolen_royal air_pocket[${attacker}->${defender}|${String(stolenRoyalsLabel)}]#1`,
            { forbidEllipsis: true },
          );
        }
      }
    });
  });

  describe('2. air_pocket 2-Beat Cross-Seat Roasts & Pre-Flip war_tie_clash', () => {
    it('emits 2-beat exchanges (lines.length === 2, staggerMs === 850) across seated CPU rivals for all air_pocket triggers & all 10 speaker mascots', () => {
      expect(AIR_POCKET_REPLY_STAGGER_MS).toBe(850);

      const engine = new ParlorBanterEngine();
      const targetDirectedEndTriggers = new Set<BanterTrigger>([
        'hand_win_celebration',
        'hand_loss_groan',
        'match_win',
        'match_bust',
      ]);

      for (let i = 0; i < AIR_POCKET_TRIGGERS.length; i += 1) {
        const trigger = AIR_POCKET_TRIGGERS[i];
        const speakerMascot = ALL_MASCOTS[i % ALL_MASCOTS.length];
        const rivalA = ALL_MASCOTS[(i + 1) % ALL_MASCOTS.length];
        const rivalB = ALL_MASCOTS[(i + 4) % ALL_MASCOTS.length];
        const seatedRivals: Array<{ playerId: string; mascotId: MascotId; name: string }> = [
          { playerId: 'cpu-1', mascotId: speakerMascot, name: speakerMascot },
          { playerId: 'cpu-2', mascotId: rivalA, name: rivalA },
          { playerId: 'cpu-3', mascotId: rivalB, name: rivalB },
        ];
        const useCpuTarget = targetDirectedEndTriggers.has(trigger);

        const ex = engine.generateExchange(
          {
            gameId: gameForTrigger(trigger),
            trigger,
            speakerId: 'cpu-1',
            speakerMascot,
            targetPlayerId: useCpuTarget ? 'cpu-2' : 'human',
            targetMascot: useCpuTarget ? rivalA : undefined,
            targetName: useCpuTarget ? rivalA : 'You',
            rank: 13,
            suit: 'spades',
            pointsDelta: 10,
            stolenRoyalsLabel: '   buried Ace of Spades',
            otherSeatedRivals: seatedRivals,
            maxLengthMode: 'air_pocket',
          },
          500 + i * 19,
        );

        const label = `air_pocket[${speakerMascot}|${trigger}]`;
        expect(ex.maxLengthMode, label).toBe('air_pocket');
        expect(ex.lines, `${label} -> expected 2-beat exchange`).toHaveLength(2);
        expect(ex.reply, `${label} -> reply should be defined`).toBeDefined();
        expect(ex.staggerMs, label).toBe(850);
        expect(ex.lines[0].staggerMs, label).toBe(0);
        expect(ex.lines[1].staggerMs, label).toBe(850);
        expect(ex.lines[0].playerId, label).toBe('cpu-1');
        expect(['cpu-2', 'cpu-3'], `${label} -> reply must come from another CPU seat`).toContain(
          ex.lines[1].playerId,
        );
        expect(ex.lines[1].playerId, label).not.toBe('human');
        expect(ex.lines[1].mascotId, label).not.toBe(speakerMascot);
        expect(ex.lines[0].text, label).not.toBe(ex.lines[1].text);

        assertCleanDesktopOrAirPocketLine(ex.lines[0].text, `${label}#0`, { forbidEllipsis: true });
        assertCleanDesktopOrAirPocketLine(ex.lines[1].text, `${label}#1`, { forbidEllipsis: true });
      }
    });

    it('rotates bespoke rival-pair roasts and preserves 2-beat air_pocket output even after recent-memory saturation', () => {
      const engine = new ParlorBanterEngine();
      const iconicPairs: ReadonlyArray<{
        attacker: MascotId;
        defender: MascotId;
        trigger: BanterTrigger;
        expectedCue: RegExp;
      }> = [
        {
          attacker: 'vesper',
          defender: 'barnaby',
          trigger: 'opening_deal',
          expectedCue: /slant|cat math|cards straight/i,
        },
        {
          attacker: 'rocco',
          defender: 'aldous',
          trigger: 'slow_play_needle',
          expectedCue: /glacier|rail|discards/i,
        },
        {
          attacker: 'mochi',
          defender: 'pip',
          trigger: 'war_stolen_royal',
          expectedCue: /heavy haul|face cards/i,
        },
        {
          attacker: 'bramwell',
          defender: 'rocco',
          trigger: 'hearts_moon_watch',
          expectedCue: /twenty-six|chaos/i,
        },
        {
          attacker: 'clover',
          defender: 'vesper',
          trigger: 'gin_undercut_shock',
          expectedCue: /undercut|wagging/i,
        },
        {
          attacker: 'barnaby',
          defender: 'mochi',
          trigger: 'poker_all_in_sweat',
          expectedCue: /donuts|hooves/i,
        },
        {
          attacker: 'peacock',
          defender: 'chameleon',
          trigger: 'match_win',
          expectedCue: /tail feathers|opening night/i,
        },
      ];

      for (const pair of iconicPairs) {
        const isCpuTargetedEndTrigger =
          pair.trigger === 'match_win' ||
          pair.trigger === 'match_bust' ||
          pair.trigger === 'hand_win_celebration' ||
          pair.trigger === 'hand_loss_groan';
        const ex = engine.generateExchange(
          {
            gameId: gameForTrigger(pair.trigger),
            trigger: pair.trigger,
            speakerId: 'cpu-1',
            speakerMascot: pair.attacker,
            targetPlayerId: isCpuTargetedEndTrigger ? 'cpu-2' : 'human',
            targetMascot: isCpuTargetedEndTrigger ? pair.defender : undefined,
            targetName: isCpuTargetedEndTrigger ? pair.defender : 'You',
            stolenRoyalsLabel: 'Ace of Spades',
            otherSeatedRivals: [
              { playerId: 'cpu-1', mascotId: pair.attacker, name: pair.attacker },
              { playerId: 'cpu-2', mascotId: pair.defender, name: pair.defender },
            ],
            maxLengthMode: 'air_pocket',
          },
          777,
        );
        expect(ex.lines).toHaveLength(2);
        expect(ex.staggerMs).toBe(850);
        expect(ex.lines[1].mascotId).toBe(pair.defender);
        expect(`${ex.lines[0].text} ${ex.lines[1].text}`).toMatch(pair.expectedCue);
      }

      // Repeated air_pocket calls after exhausting matching scripts must gracefully reuse 2-beat scripts
      for (let repeat = 0; repeat < 8; repeat += 1) {
        const ex = engine.generateExchange(
          {
            gameId: 'classic_war',
            trigger: 'war_tie_clash',
            speakerId: 'cpu-1',
            speakerMascot: 'mochi',
            targetPlayerId: 'human',
            targetName: 'You',
            otherSeatedRivals: [
              { playerId: 'cpu-1', mascotId: 'mochi', name: 'Hank' },
              { playerId: 'cpu-2', mascotId: 'pip', name: 'Glimmer' },
            ],
            maxLengthMode: 'air_pocket',
          },
          900 + repeat,
        );
        expect(ex.lines).toHaveLength(2);
        expect(ex.staggerMs).toBe(850);
      }
    });

    it('keeps human-directed triggers aimed at the human rather than hijacking into a CPU-to-CPU roast in air_pocket mode', () => {
      const engine = new ParlorBanterEngine();
      const humanDirected: readonly BanterTrigger[] = [
        'hearts_queen_dumped_on_human',
        'gofish_ask_hit_human',
        'human_quick_react_nice_play',
        'human_quick_react_bluff_check',
        'hand_win_celebration',
        'hand_loss_groan',
        'match_win',
        'match_bust',
      ];

      for (const trigger of humanDirected) {
        const ex = engine.generateExchange(
          {
            gameId: gameForTrigger(trigger),
            trigger,
            speakerId: 'cpu-1',
            speakerMascot: 'vesper',
            targetPlayerId: 'human',
            targetName: 'You',
            otherSeatedRivals: [
              { playerId: 'cpu-1', mascotId: 'vesper', name: 'Cleo' },
              { playerId: 'cpu-2', mascotId: 'clover', name: 'Sunny' },
            ],
            maxLengthMode: 'air_pocket',
          },
          2025,
        );
        expect(ex.lines, `human-directed ${trigger} must stay 1-beat`).toHaveLength(1);
        expect(ex.reply).toBeUndefined();
      }

      // Even when targetPlayerId is omitted and targetMascot is accidentally populated,
      // sanitized second-person targetName ("You..." / "You.") must block CPU-to-CPU hijacking!
      const secondPersonGuardEx = engine.generateExchange(
        {
          gameId: 'hearts',
          trigger: 'hearts_queen_dumped_on_human',
          speakerId: 'cpu-1',
          speakerMascot: 'vesper',
          targetName: 'You...',
          targetMascot: 'clover',
          otherSeatedRivals: [
            { playerId: 'cpu-1', mascotId: 'vesper', name: 'Cleo' },
            { playerId: 'cpu-2', mascotId: 'clover', name: 'Sunny' },
          ],
          maxLengthMode: 'air_pocket',
        },
        42,
      );
      expect(secondPersonGuardEx.lines).toHaveLength(1);
      expect(secondPersonGuardEx.reply).toBeUndefined();

      // Explicit CPU targetPlayerId selects that exact rival seat as the reply partner in air_pocket mode
      const targetedCpuEx = engine.generateExchange(
        {
          gameId: 'hearts',
          trigger: 'hearts_moon_watch',
          speakerId: 'cpu-1',
          speakerMascot: 'bramwell',
          targetPlayerId: 'cpu-3',
          targetMascot: 'rocco',
          targetName: 'Jinx',
          otherSeatedRivals: [
            { playerId: 'cpu-1', mascotId: 'bramwell', name: 'Hector' },
            { playerId: 'cpu-2', mascotId: 'clover', name: 'Sunny' },
            { playerId: 'cpu-3', mascotId: 'rocco', name: 'Jinx' },
          ],
          maxLengthMode: 'air_pocket',
        },
        314,
      );
      expect(targetedCpuEx.lines).toHaveLength(2);
      expect(targetedCpuEx.staggerMs).toBe(850);
      expect(targetedCpuEx.lines[1].playerId).toBe('cpu-3');
      expect(targetedCpuEx.lines[1].mascotId).toBe('rocco');

      // Missing or speaker-only otherSeatedRivals degrades gracefully to a clean 1-beat exchange
      const soloEx = engine.generateExchange(
        {
          gameId: 'classic_war',
          trigger: 'war_tie_clash',
          speakerId: 'cpu-1',
          speakerMascot: 'mochi',
          targetPlayerId: 'human',
          targetName: 'You',
          otherSeatedRivals: [{ playerId: 'cpu-1', mascotId: 'mochi', name: 'Hank' }],
          maxLengthMode: 'air_pocket',
        },
        271,
      );
      expect(soloEx.lines).toHaveLength(1);
      expect(soloEx.reply).toBeUndefined();
      expect(soloEx.staggerMs).toBeUndefined();
      assertCleanDesktopOrAirPocketLine(soloEx.headline, 'air_pocket solo fallback');
    });

    it('war_tie_clash emits pre-flip deadlock banter and NEVER leaks already-revealed spoils copy', () => {
      const revealedSpoilsLeakRe =
        /Ace of Spades|spoils|highway robbery|heavy haul|Give ’em back|uncovered|under the burn/i;
      const preFlipDeadlockRe =
        /deadlock|face-down|blind|flip|before we flip|three|war|tie|stack|line|pot/i;

      // 1. Air-pocket bespoke pair (mochi -> pip) AND wildcard pairs
      const airPocketPairs: ReadonlyArray<[MascotId, MascotId]> = [
        ['mochi', 'pip'],
        ['vesper', 'aldous'],
        ['barnaby', 'chameleon'],
        ['bramwell', 'clover'],
      ];

      for (const [attacker, defender] of airPocketPairs) {
        const engine = new ParlorBanterEngine();
        for (const seed of [11, 42, 99]) {
          const ex = engine.generateExchange(
            {
              gameId: 'classic_war',
              trigger: 'war_tie_clash',
              speakerId: 'cpu-1',
              speakerMascot: attacker,
              targetPlayerId: 'human',
              targetName: 'You',
              rank: 13,
              // Adversarially pass a stolenRoyalsLabel to prove war_tie_clash ignores revealed spoils!
              stolenRoyalsLabel: 'Ace of Spades',
              otherSeatedRivals: [
                { playerId: 'cpu-1', mascotId: attacker, name: attacker },
                { playerId: 'cpu-2', mascotId: defender, name: defender },
              ],
              maxLengthMode: 'air_pocket',
            },
            seed,
          );

          expect(ex.lines).toHaveLength(2);
          expect(ex.staggerMs).toBe(850);
          const combined = `${ex.lines[0].text} ${ex.lines[1].text}`;
          expect(combined, `air_pocket war_tie_clash[${attacker}->${defender}]`).toMatch(
            preFlipDeadlockRe,
          );
          expect(
            combined,
            `air_pocket war_tie_clash leaked spoils[${attacker}->${defender}]`,
          ).not.toMatch(revealedSpoilsLeakRe);
        }
      }

      // 2. Desktop & mobile_active across all 10 mascots
      for (const mascot of ALL_MASCOTS) {
        const engine = new ParlorBanterEngine();
        for (const mode of ['desktop', 'mobile_active'] as const) {
          for (const seed of [5, 37, 88]) {
            const ex = engine.generateExchange(
              {
                gameId: 'classic_war',
                trigger: 'war_tie_clash',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                rank: 12,
                stolenRoyalsLabel: 'Ace of Spades',
                maxLengthMode: mode,
              },
              seed,
            );
            expect(ex.headline, `${mode} war_tie_clash[${mascot}] leaked spoils`).not.toMatch(
              revealedSpoilsLeakRe,
            );
            expect(ex.headline, `${mode} war_tie_clash[${mascot}] should be pre-flip`).toMatch(
              preFlipDeadlockRe,
            );
            if (mode === 'mobile_active') {
              assertMobileActiveLineInvariants(ex.headline, `war_tie_clash mobile[${mascot}]`);
            }
          }
        }
      }
    });
  });

  describe('3. All 9 New Broadcast Triggers & 5 human_quick_react_* Triggers', () => {
    const mascotVoiceFingerprints: Readonly<Record<MascotId, RegExp>> = {
      mochi: /\b(mule|hooves|snout|post|wood|hmph|pal|fence)\b/i,
      barnaby: /\b(pig|donut|donuts|crumbs|gut|baby|splash)\b/i,
      vesper: /\b(cat|purrfect|alley-queen|nine-lives|emerald eyes|mouse|velvet|claws?|whisker)\b/i,
      pip: /\b(squawk|magpie|shiny|shiniest|glint|sparkl\w*|gleam\w*|wings|feathers|nest)\b/i,
      aldous: /\b(tortoise|shell|calm|patience|steady|rock|unhurried)\b/i,
      bramwell: /\b(trunk|memory|remember\w*|odds|count\w*|math|filed|ledger)\b/i,
      rocco: /\b(ooh-ooh|monkey|bananas|prank\w*|chaos|jinx|rail)\b/i,
      clover: /\b(golden retriever|floppy ears|ears|tail|wagging|woohoo|squirrel|pals)\b/i,
      peacock: /\b(feathers|plumes|spotlight|curtain|theater|beau|stage|opening-night|encore|ovations?)\b/i,
      chameleon: /\b(chameleon|both eyes|turret eyes|amber scales|scales|camouflage|camo|shadow|blended|shade)\b/i,
    };

    it('delivers distinct, in-character lines across all 10 animals for all 9 new broadcast triggers in both mobile_active and desktop modes with exact priority & dwell metadata', () => {
      const expectedTriggerMeta: Readonly<
        Record<
          (typeof NEW_BROADCAST_TRIGGERS)[number],
          { priority: BanterPriorityTier; dwellMs: number; topicCue: RegExp }
        >
      > = {
        war_stolen_royal: {
          priority: 'P0',
          dwellMs: 2500,
          topicCue: /Ace of Spades|royalty|buried|spoils|burn|war|flip/i,
        },
        war_stolen_royal_won: {
          priority: 'P0',
          dwellMs: 2500,
          topicCue: /Ace of Spades|royalty|buried|spoils|burn|war|flip|haul|nest|claws|deck|stack|stage/i,
        },
        hearts_moon_watch: {
          priority: 'P1',
          dwellMs: 1900,
          topicCue: /moon|heart|26|twenty-six|tricks?|stopper|sweep/i,
        },
        gin_undercut_shock: {
          priority: 'P0',
          dwellMs: 2500,
          topicCue: /undercut|knock|gin|trap|concealment|line|deadwood|heckler/i,
        },
        gofish_caught_on_line: {
          priority: 'P1',
          dwellMs: 1900,
          topicCue: /pond|fished|pulled|snagged|drew|ace|cue|script|wish/i,
        },
        poker_slow_roll: {
          priority: 'P1',
          dwellMs: 1900,
          topicCue: /slow[- ]roll|nuts|pause|flip|peeling|wait|winner|winning|dramatic|drama/i,
        },
        poker_bluff_reveal: {
          priority: 'P0',
          dwellMs: 2500,
          topicCue: /bluff|air|pot|fake-out|seven-high/i,
        },
        poker_all_in_sweat: {
          priority: 'P0',
          dwellMs: 2500,
          topicCue: /all-in|chips?|stack|river|hoard|pot odds|flip|line/i,
        },
        blackjack_dealer_bust: {
          priority: 'P1',
          dwellMs: 1900,
          topicCue: /dealer|house|bust\w*|broke|21|twenty-one|collapsed/i,
        },
        blackjack_natural_21: {
          priority: 'P0',
          dwellMs: 2500,
          topicCue: /21|twenty-one|blackjack/i,
        },
      };

      const mobileCorpus = new Map<MascotId, string[]>(ALL_MASCOTS.map((m) => [m, []]));
      const desktopCorpus = new Map<MascotId, string[]>(ALL_MASCOTS.map((m) => [m, []]));

      for (const trigger of NEW_BROADCAST_TRIGGERS) {
        const expected = expectedTriggerMeta[trigger];
        const mobileOwnerByLine = new Map<string, MascotId>();
        const desktopOwnerByLine = new Map<string, MascotId>();

        for (const mascot of ALL_MASCOTS) {
          const mobileEngine = new ParlorBanterEngine();
          const desktopEngine = new ParlorBanterEngine();
          const mascotMobileVariants = new Set<string>();
          const mascotDesktopVariants = new Set<string>();

          for (const seed of [101, 202, 303, 404, 505, 606]) {
            const baseCtx: BanterContext = {
              gameId: gameForTrigger(trigger),
              trigger,
              speakerId: 'cpu-1',
              speakerMascot: mascot,
              targetPlayerId: 'human',
              targetName: 'You',
              rank: 14,
              suit: 'spades',
              pointsDelta: 10,
              stolenRoyalsLabel: 'Ace of Spades',
            };

            const mEx = mobileEngine.generateExchange(
              { ...baseCtx, maxLengthMode: 'mobile_active' },
              seed,
            );
            expect(mEx.priority, `mobile priority ${trigger}`).toBe(expected.priority);
            expect(mEx.protectedDwellMs, `mobile dwell ${trigger}`).toBe(expected.dwellMs);
            assertMobileActiveLineInvariants(
              mEx.headline,
              `new-trigger mobile[${mascot}|${trigger}]`,
            );
            expect(
              mEx.headline,
              `on-topic mobile[${mascot}|${trigger}]: "${mEx.headline}"`,
            ).toMatch(expected.topicCue);
            mascotMobileVariants.add(mEx.headline);
            mobileCorpus.get(mascot)?.push(mEx.headline);

            const dEx = desktopEngine.generateExchange(
              { ...baseCtx, maxLengthMode: 'desktop' },
              seed,
            );
            expect(dEx.priority, `desktop priority ${trigger}`).toBe(expected.priority);
            expect(dEx.protectedDwellMs, `desktop dwell ${trigger}`).toBe(expected.dwellMs);
            assertCleanDesktopOrAirPocketLine(
              dEx.headline,
              `new-trigger desktop[${mascot}|${trigger}]`,
              { forbidEllipsis: true },
            );
            expect(
              dEx.headline,
              `on-topic desktop[${mascot}|${trigger}]: "${dEx.headline}"`,
            ).toMatch(expected.topicCue);
            mascotDesktopVariants.add(dEx.headline);
            desktopCorpus.get(mascot)?.push(dEx.headline);
          }

          // Every mascot must author >= 2 distinct lines per trigger in both mobile and desktop
          expect(
            mascotMobileVariants.size,
            `${mascot} mobile variants for ${trigger}`,
          ).toBeGreaterThanOrEqual(2);
          expect(
            mascotDesktopVariants.size,
            `${mascot} desktop variants for ${trigger}`,
          ).toBeGreaterThanOrEqual(2);

          // Full pairwise disjointness across all 10 mascots (ZERO cross-mascot line sharing!)
          for (const line of mascotMobileVariants) {
            const priorOwner = mobileOwnerByLine.get(line);
            expect(
              priorOwner === undefined || priorOwner === mascot,
              `cross-mascot mobile clone on ${trigger}: "${line}" shared by ${priorOwner} & ${mascot}`,
            ).toBe(true);
            mobileOwnerByLine.set(line, mascot);
          }
          for (const line of mascotDesktopVariants) {
            const priorOwner = desktopOwnerByLine.get(line);
            expect(
              priorOwner === undefined || priorOwner === mascot,
              `cross-mascot desktop clone on ${trigger}: "${line}" shared by ${priorOwner} & ${mascot}`,
            ).toBe(true);
            desktopOwnerByLine.set(line, mascot);
          }
        }

        // At least 20 unique mascot-owned lines per trigger (10 mascots x >= 2 variants)
        expect(mobileOwnerByLine.size, `distinct mobile pool for ${trigger}`).toBeGreaterThanOrEqual(
          20,
        );
        expect(
          desktopOwnerByLine.size,
          `distinct desktop pool for ${trigger}`,
        ).toBeGreaterThanOrEqual(20);
      }

      // Every mascot must exhibit its unique in-character voice in BOTH mobile_active AND desktop
      for (const mascot of ALL_MASCOTS) {
        expect(
          (mobileCorpus.get(mascot) ?? []).join(' | '),
          `mobile in-character voice fingerprint for ${mascot}`,
        ).toMatch(mascotVoiceFingerprints[mascot]);
        expect(
          (desktopCorpus.get(mascot) ?? []).join(' | '),
          `desktop in-character voice fingerprint for ${mascot}`,
        ).toMatch(mascotVoiceFingerprints[mascot]);
      }
    });

    it('delivers P0 (2500ms dwell), distinct, in-character lines across all 10 animals for all 5 human_quick_react_* triggers and honors priorityOverride', () => {
      const quickReactTopicCue: Readonly<
        Record<(typeof HUMAN_QUICK_REACT_TRIGGERS)[number], RegExp>
      > = {
        human_quick_react_nice_play:
          /thank|nod|clap|applau|taste|nicest|shimmer|kind|next|angle|flatter|obliged|remember|solid|answer|notice/i,
        human_quick_react_no_way:
          /way|believe|magic|eyes|saw|star|shock|surpris|blended|blink|glint|solid|real|count|filed|slow|steady|trail|gasp|work|right/i,
        human_quick_react_go_fish:
          /fish|pond|draw|splash|backstage|luck|catch|pair|pull|dive|swim|water|bait|treasure|pile/i,
        human_quick_react_bluff_check:
          /bluff|poker face|guess|call|air|tell|decoy|grin|scales|eyes|squirrel|pay|show|face|read|shell|hoof|snout|claw|shiny|nest|forgot|find out|gold|calm|odds|honest|feathers/i,
        human_quick_react_good_game:
          /good game|game|rematch|round|fun|table|night|co-star|chair|play|match|pals|tomorrow|angle|busy|again|respect|hand|cards|blast|felt/i,
      };

      const qrMobileCorpus = new Map<MascotId, string[]>(ALL_MASCOTS.map((m) => [m, []]));
      const qrDesktopCorpus = new Map<MascotId, string[]>(ALL_MASCOTS.map((m) => [m, []]));

      for (const trigger of HUMAN_QUICK_REACT_TRIGGERS) {
        expect(classifyBanterPriority(trigger)).toBe('P0');

        const mobileOwnerByLine = new Map<string, MascotId>();
        const desktopOwnerByLine = new Map<string, MascotId>();

        for (const mascot of ALL_MASCOTS) {
          const mobileVariants = new Set<string>();
          const desktopVariants = new Set<string>();
          const mEngine = new ParlorBanterEngine();
          const dEngine = new ParlorBanterEngine();

          for (const seed of [13, 29, 73, 199, 317]) {
            const mEx = mEngine.generateExchange(
              {
                gameId: 'go_fish',
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                maxLengthMode: 'mobile_active',
              },
              seed,
            );
            expect(mEx.priority).toBe('P0');
            expect(mEx.protectedDwellMs).toBe(2500);
            expect(mEx.lines).toHaveLength(1);
            assertMobileActiveLineInvariants(
              mEx.headline,
              `quick_react mobile[${mascot}|${trigger}]`,
            );
            expect(
              mEx.headline,
              `quick_react on-topic mobile[${mascot}|${trigger}]: "${mEx.headline}"`,
            ).toMatch(quickReactTopicCue[trigger]);
            mobileVariants.add(mEx.headline);
            qrMobileCorpus.get(mascot)?.push(mEx.headline);

            const dEx = dEngine.generateExchange(
              {
                gameId: 'go_fish',
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                maxLengthMode: 'desktop',
              },
              seed,
            );
            expect(dEx.priority).toBe('P0');
            expect(dEx.protectedDwellMs).toBe(2500);
            assertCleanDesktopOrAirPocketLine(
              dEx.headline,
              `quick_react desktop[${mascot}|${trigger}]`,
              { forbidEllipsis: true },
            );
            desktopVariants.add(dEx.headline);
            qrDesktopCorpus.get(mascot)?.push(dEx.headline);
          }

          expect(
            mobileVariants.size,
            `${mascot} mobile variants for ${trigger}`,
          ).toBeGreaterThanOrEqual(2);
          expect(
            desktopVariants.size,
            `${mascot} desktop variants for ${trigger}`,
          ).toBeGreaterThanOrEqual(2);

          for (const line of mobileVariants) {
            const priorOwner = mobileOwnerByLine.get(line);
            expect(
              priorOwner === undefined || priorOwner === mascot,
              `cross-mascot mobile clone on ${trigger}: "${line}"`,
            ).toBe(true);
            mobileOwnerByLine.set(line, mascot);
          }
          for (const line of desktopVariants) {
            const priorOwner = desktopOwnerByLine.get(line);
            expect(
              priorOwner === undefined || priorOwner === mascot,
              `cross-mascot desktop clone on ${trigger}: "${line}"`,
            ).toBe(true);
            desktopOwnerByLine.set(line, mascot);
          }
        }

        expect(mobileOwnerByLine.size, `distinct mobile pool for ${trigger}`).toBeGreaterThanOrEqual(
          20,
        );
        expect(
          desktopOwnerByLine.size,
          `distinct desktop pool for ${trigger}`,
        ).toBeGreaterThanOrEqual(20);
      }

      // Every mascot's quick-react lines retain its unique animal voice
      for (const mascot of ALL_MASCOTS) {
        expect(
          (qrMobileCorpus.get(mascot) ?? []).join(' | '),
          `quick_react mobile voice for ${mascot}`,
        ).toMatch(mascotVoiceFingerprints[mascot]);
        expect(
          (qrDesktopCorpus.get(mascot) ?? []).join(' | '),
          `quick_react desktop voice for ${mascot}`,
        ).toMatch(mascotVoiceFingerprints[mascot]);
      }

      // Explicit priorityOverride upgrades AND downgrades priority & protectedDwellMs cleanly
      const engine = new ParlorBanterEngine();
      const upgraded = engine.generateExchange(
        {
          gameId: 'go_fish',
          trigger: 'opening_deal',
          speakerId: 'cpu-1',
          speakerMascot: 'mochi',
          maxLengthMode: 'mobile_active',
          priorityOverride: 'P0',
        },
        7,
      );
      expect(upgraded.priority).toBe('P0');
      expect(upgraded.protectedDwellMs).toBe(2500);

      const downgraded = engine.generateExchange(
        {
          gameId: 'go_fish',
          trigger: 'human_quick_react_nice_play',
          speakerId: 'cpu-1',
          speakerMascot: 'mochi',
          maxLengthMode: 'mobile_active',
          priorityOverride: 'P2',
        },
        7,
      );
      expect(downgraded.priority).toBe('P2');
      expect(downgraded.protectedDwellMs).toBe(1400);
    });
  });

  describe('4. classifyBanterPriority & BanterPriorityScheduler Exhaustive State Machine', () => {
    it('classifies every BanterTrigger and arbitrary human_quick_react_* prefixes into exact P0/P1/P2 tiers and dwell durations', () => {
      expect(BANTER_PRIORITY_DWELL_MS).toEqual({
        P0: 2500,
        P1: 1900,
        P2: 1400,
      });
      expect(getProtectedDwellMs('P0')).toBe(2500);
      expect(getProtectedDwellMs('P1')).toBe(1900);
      expect(getProtectedDwellMs('P2')).toBe(1400);

      for (const trigger of ALL_BANTER_TRIGGERS) {
        const expectedTier = TRIGGER_PRIORITY_EXPECTATIONS[trigger];
        expect(classifyBanterPriority(trigger), `priority of ${trigger}`).toBe(expectedTier);
      }

      // Dynamic future human_quick_react_* strings must also classify as P0
      const customQuickReact: BanterPriorityTrigger = 'human_quick_react_custom_salute';
      expect(classifyBanterPriority(customQuickReact)).toBe('P0');
    });

    it('enforces the full P0 > P1 > P2 preemption matrix and exact dwell-window expiration boundaries', () => {
      // Case A: Active P0 protects against P0, P1, and P2 during dwell, then expires cleanly at exact untilMs
      const p0Sched = new BanterPriorityScheduler();
      expect(
        p0Sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P0', protectedDwellMs: 2500 },
          10_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(p0Sched.getActiveState()).toEqual({
        speakerId: 'cpu-1',
        priority: 'P0',
        untilMs: 12_500,
      });

      // Mutating returned getActiveState() snapshot must NOT affect internal state
      const snapshot = p0Sched.getActiveState();
      if (snapshot) snapshot.untilMs = 0;
      expect(p0Sched.getActiveState()?.untilMs).toBe(12_500);

      // Blocked through untilMs - 1 (12_499) for P0, P1, and P2
      expect(
        p0Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P0', protectedDwellMs: 2500 },
          11_000,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p0_protected' });
      expect(
        p0Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P1', protectedDwellMs: 1900 },
          12_000,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p0_protected' });
      expect(
        p0Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          12_499,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p0_protected' });

      // Accepted cleanly at exact untilMs (12_500) without preemption
      expect(
        p0Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          12_500,
          'chatty',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // Case B: Active P1 blocks P1 & P2, but P0 preempts active P1
      const p1Sched = new BanterPriorityScheduler();
      expect(
        p1Sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P1', protectedDwellMs: 1900 },
          20_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      expect(
        p1Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P1', protectedDwellMs: 1900 },
          21_000,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p1_protected' });
      expect(
        p1Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          21_899,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p1_protected' });

      // P0 preempts active P1
      expect(
        p1Sched.tryAccept(
          { speakerId: 'cpu-3', priority: 'P0', protectedDwellMs: 2500 },
          21_500,
          'quiet',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });
      expect(p1Sched.getActiveState()).toEqual({
        speakerId: 'cpu-3',
        priority: 'P0',
        untilMs: 24_000,
      });

      // Case C: Active P2 blocks P2, while both P1 and P0 preempt active P2
      const p2Sched = new BanterPriorityScheduler();
      expect(
        p2Sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          30_000,
          'chatty',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      expect(
        p2Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          30_500,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p2_protected' });

      // P1 preempts active P2
      expect(
        p2Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P1', protectedDwellMs: 1900 },
          30_600,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });
      expect(p2Sched.getActiveState()).toEqual({
        speakerId: 'cpu-2',
        priority: 'P1',
        untilMs: 32_500,
      });

      // Fresh P2 preempted directly by P0
      const p2ByP0Sched = new BanterPriorityScheduler();
      expect(
        p2ByP0Sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          40_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(
        p2ByP0Sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P0', protectedDwellMs: 2500 },
          40_200,
          'quiet',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });

      // Cascading double preemption in a single timeline: P2 -> P1 -> P0
      const cascadeSched = new BanterPriorityScheduler();
      expect(
        cascadeSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          50_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(
        cascadeSched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P1', protectedDwellMs: 1900 },
          50_300,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });
      expect(
        cascadeSched.tryAccept(
          { speakerId: 'cpu-3', priority: 'P0', protectedDwellMs: 2500 },
          50_600,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });
      expect(cascadeSched.getActiveState()).toEqual({
        speakerId: 'cpu-3',
        priority: 'P0',
        untilMs: 53_100,
      });
    });

    it('enforces per-seat >= 6000ms cooldown on P2 chatter without blocking other seats or P1/P0 utterances', () => {
      expect(BanterPriorityScheduler.SEAT_COOLDOWN_MS).toBe(6000);
      const sched = new BanterPriorityScheduler();

      // cpu-1 speaks P2 at t = 10_000
      expect(
        sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          10_000,
          'chatty',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // After dwell expires (11_400), cpu-1 is still on 6000ms seat cooldown through 15_999
      expect(
        sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          11_500,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'seat_cooldown' });
      expect(
        sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          15_999,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'seat_cooldown' });

      // Meanwhile cpu-2 (different seat) IS allowed immediately after dwell expiry
      expect(
        sched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          12_000,
          'chatty',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // At exact 6000ms boundary (16_000), cpu-1 P2 is accepted again
      expect(
        sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          16_000,
          'chatty',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // P1 and P0 are NEVER blocked by the 6000ms seat cooldown (even on same seat right after dwell)
      expect(
        sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P1', protectedDwellMs: 1900 },
          17_500,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(
        sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P0', protectedDwellMs: 2500 },
          19_500,
          'quiet',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // A P0 utterance DOES refresh that seat's lastSpokenBySeatMs, guarding follow-up P2 within 6000ms
      expect(
        sched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          22_500,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'seat_cooldown' });
    });

    it('enforces frequency density caps: quiet blocks P2, chatty <= 1/2 turns, lively <= 1/3 turns, balanced <= 1/4 turns', () => {
      // 1. quiet blocks ALL P2 chatter (routine or non-routine) while still allowing P1 and P0
      const quietSched = new BanterPriorityScheduler();
      expect(
        quietSched.tryAccept(
          {
            speakerId: 'cpu-1',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          10_000,
          'quiet',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'quiet_blocks_ambient' });
      expect(
        quietSched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          20_000,
          'quiet',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'quiet_blocks_ambient' });
      expect(
        quietSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P1', protectedDwellMs: 1900 },
          25_000,
          'quiet',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(
        quietSched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P0', protectedDwellMs: 2500 },
          25_500,
          'quiet',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });

      // 2. chatty (<= 1 per 2 turns), lively (<= 1 per 3 turns), balanced (<= 1 per 4 turns)
      const densityExpectations: ReadonlyArray<{
        freq: 'chatty' | 'lively' | 'balanced';
        stride: number;
        expectedAcceptedTurns: readonly number[];
      }> = [
        { freq: 'chatty', stride: 2, expectedAcceptedTurns: [1, 3, 5, 7, 9, 11] },
        { freq: 'lively', stride: 3, expectedAcceptedTurns: [1, 4, 7, 10] },
        { freq: 'balanced', stride: 4, expectedAcceptedTurns: [1, 5, 9] },
      ];

      for (const { freq, stride, expectedAcceptedTurns } of densityExpectations) {
        const sched = new BanterPriorityScheduler();
        const acceptedTurns: number[] = [];

        for (let turn = 1; turn <= 12; turn += 1) {
          // Rotate across 3 seats with 3000ms per turn (>1400ms dwell, and same seat repeats every 9000ms >6000ms)
          const speakerId = `cpu-${((turn - 1) % 3) + 1}`;
          const decision = sched.tryAccept(
            {
              speakerId,
              priority: 'P2',
              protectedDwellMs: 1400,
              isRoutineTurn: true,
              turnSeq: turn,
            },
            turn * 3000,
            freq,
          );
          if (decision.accepted) {
            acceptedTurns.push(turn);
          } else {
            expect(decision.reason, `${freq} turn ${turn}`).toBe('routine_turn_cap');
          }
        }

        expect(acceptedTurns, `${freq} (stride ${stride})`).toEqual(expectedAcceptedTurns);
        for (let i = 1; i < acceptedTurns.length; i += 1) {
          expect(acceptedTurns[i] - acceptedTurns[i - 1]).toBeGreaterThanOrEqual(stride);
        }
      }

      // 3. Explicit isRoutineTurn: false bypasses the routine turn cap even if turnSeq is supplied,
      //    while omitted isRoutineTurn WITH turnSeq still enforces the routine turn cap
      const nonRoutineSched = new BanterPriorityScheduler();
      expect(
        nonRoutineSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, turnSeq: 1 },
          10_000,
          'lively',
        ).accepted,
      ).toBe(true);
      expect(
        nonRoutineSched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, turnSeq: 2 },
          12_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });
      expect(
        nonRoutineSched.tryAccept(
          {
            speakerId: 'cpu-2',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: false,
            turnSeq: 2,
          },
          12_000,
          'lively',
        ).accepted,
      ).toBe(true);
    });

    it('tracks omitted turnSeq accurately across skipped attempts, handles hand-reset decreasing turnSeq (15 -> 1 AND short-hand 1 -> 2 -> 3 -> 1) while blocking same-turn duplicates, and supports forceExpire(), clear() & engine integration', () => {
      // A. Omitted turnSeq: skipped attempts (active dwell / seat cooldown / quiet) MUST still count toward turn stride
      const omittedLively = new BanterPriorityScheduler();
      // Attempt 1 (implicit turn 1) -> accepted
      expect(
        omittedLively.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: true },
          10_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      // Attempt 2 (implicit turn 2) -> rejected due to active P2 dwell protection
      expect(
        omittedLively.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: true },
          10_500,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p2_protected' });
      // Attempt 3 (implicit turn 3) -> rejected due to cpu-1 seat cooldown (still within 6000ms)
      expect(
        omittedLively.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: true },
          13_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'seat_cooldown' });
      // Attempt 4 (implicit turn 4, gap 4 - 1 = 3 >= lively stride 3) on ready seat cpu-2 -> ACCEPTED!
      expect(
        omittedLively.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: true },
          15_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // Same omitted turnSeq check for chatty (stride 2)
      const omittedChatty = new BanterPriorityScheduler();
      expect(
        omittedChatty.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: true },
          10_000,
          'chatty',
        ).accepted,
      ).toBe(true);
      // Attempt 2 skipped by active P1 preemption window
      expect(
        omittedChatty.tryAccept(
          { speakerId: 'cpu-3', priority: 'P1', protectedDwellMs: 1900 },
          10_200,
          'chatty',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });
      expect(
        omittedChatty.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: true },
          11_000,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p1_protected' });
      // Attempt 3 (implicit turn 3, gap 3 - 1 = 2 >= chatty stride 2) after P1 dwell expires -> ACCEPTED!
      expect(
        omittedChatty.tryAccept(
          { speakerId: 'cpu-2', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: true },
          12_500,
          'chatty',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // B. Hand-reset decreasing turnSeq (15 -> 1) resets cleanly while same-turn duplicates (===) stay blocked
      const resetSched = new BanterPriorityScheduler();
      expect(
        resetSched.tryAccept(
          {
            speakerId: 'cpu-1',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 15,
          },
          50_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // Same-turn duplicate (15 === 15) on another seat after dwell expiry MUST stay blocked
      expect(
        resetSched.tryAccept(
          {
            speakerId: 'cpu-2',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 15,
          },
          52_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });

      // Fractional duplicate (15.9 truncates to 15) also stays blocked
      expect(
        resetSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 15.9,
          },
          54_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });

      // Next turn 16 (< 15 + 3) stays blocked
      expect(
        resetSched.tryAccept(
          {
            speakerId: 'cpu-2',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 16,
          },
          56_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });

      // New hand starts: decreasing turnSeq 15 -> 1 resets cleanly and is ACCEPTED!
      expect(
        resetSched.tryAccept(
          {
            speakerId: 'cpu-2',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          58_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // Immediately after hand reset, same-turn duplicate (1 === 1) and turn 2 stay blocked, turn 4 is accepted
      expect(
        resetSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          60_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });
      expect(
        resetSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 2,
          },
          62_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });
      expect(
        resetSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 4,
          },
          64_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // B2. Short-hand decreasing turnSeq reset (1 -> 2 -> 3 -> 1) where turn 1 was the last accepted turn
      const shortHandSched = new BanterPriorityScheduler();
      expect(
        shortHandSched.tryAccept(
          {
            speakerId: 'cpu-1',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          10_000,
          'lively',
        ).accepted,
      ).toBe(true);
      expect(
        shortHandSched.tryAccept(
          {
            speakerId: 'cpu-2',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 2,
          },
          13_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });
      // Same-turn duplicate on capped turn 2 stays blocked
      expect(
        shortHandSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 2,
          },
          15_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });
      expect(
        shortHandSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 3,
          },
          18_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });
      // New hand begins at turnSeq 1 (3 -> 1 strictly decreasing!) -> resets cleanly and is ACCEPTED!
      expect(
        shortHandSched.tryAccept(
          {
            speakerId: 'cpu-2',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          21_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      // And duplicate turn 1 in the new hand stays blocked
      expect(
        shortHandSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          24_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'routine_turn_cap' });

      // Hand-reset decreasing turnSeq (15 -> 1) even when turn 1 is blocked by an active P0 still resets turn state
      const blockedResetSched = new BanterPriorityScheduler();
      expect(
        blockedResetSched.tryAccept(
          {
            speakerId: 'cpu-1',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 15,
          },
          70_000,
          'lively',
        ).accepted,
      ).toBe(true);
      expect(
        blockedResetSched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P0', protectedDwellMs: 2500 },
          71_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });
      // New hand starts at turnSeq 1 during active P0 dwell -> blocked by P0, but resets lastRoutineTurnSeq
      expect(
        blockedResetSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          72_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p0_protected' });
      // Turn 2 after P0 expires (73_500) is accepted cleanly for the new hand
      expect(
        blockedResetSched.tryAccept(
          {
            speakerId: 'cpu-3',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 2,
          },
          74_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // C. forceExpire() releases active P0 dwell immediately while preserving seat cooldowns
      const expireSched = new BanterPriorityScheduler();
      expect(
        expireSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P0', protectedDwellMs: 2500 },
          100_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(
        expireSched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P0', protectedDwellMs: 2500 },
          100_500,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p0_protected' });

      expireSched.forceExpire();
      expect(expireSched.getActiveState()).toBeNull();

      // Immediate subsequent P0 is accepted cleanly without preemption
      expect(
        expireSched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P0', protectedDwellMs: 2500 },
          100_500,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // forceExpire() again — cpu-1's 6000ms seat cooldown must STILL block routine P2 at 101_000
      expireSched.forceExpire();
      expect(
        expireSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P2', protectedDwellMs: 1400, isRoutineTurn: false },
          101_000,
          'chatty',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'seat_cooldown' });

      // D. clear() resets active P0 dwell, seat cooldowns, AND routine turn tracking
      const clearSched = new BanterPriorityScheduler();
      expect(
        clearSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P0', protectedDwellMs: 2500 },
          200_000,
          'lively',
        ).accepted,
      ).toBe(true);
      expect(
        clearSched.tryAccept(
          { speakerId: 'cpu-2', priority: 'P0', protectedDwellMs: 2500 },
          200_100,
          'lively',
        ).accepted,
      ).toBe(false);

      clearSched.clear();
      expect(clearSched.getActiveState()).toBeNull();

      // Immediate subsequent P0 accepted cleanly
      expect(
        clearSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P0', protectedDwellMs: 2500 },
          200_100,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // clear() also wipes seat cooldowns and routine turn cap so same seat / same turn P2 passes
      clearSched.clear();
      expect(
        clearSched.tryAccept(
          {
            speakerId: 'cpu-1',
            priority: 'P2',
            protectedDwellMs: 1400,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          200_100,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });

      // E. Defensive handling of non-finite timestamps and negative/NaN dwell windows
      const edgeSched = new BanterPriorityScheduler();
      expect(
        edgeSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P0', protectedDwellMs: Number.NaN },
          Number.NaN,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(edgeSched.getActiveState()).toEqual({
        speakerId: 'cpu-1',
        priority: 'P0',
        untilMs: 2500,
      });

      edgeSched.clear();
      expect(
        edgeSched.tryAccept(
          { speakerId: 'cpu-1', priority: 'P1', protectedDwellMs: -500 },
          5000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(edgeSched.getActiveState()?.untilMs).toBe(5000);

      // F. End-to-end integration between ParlorBanterEngine exchanges and BanterPriorityScheduler
      const liveEngine = new ParlorBanterEngine();
      const liveSched = new BanterPriorityScheduler();
      const p2Ex = liveEngine.generateExchange(
        {
          gameId: 'hearts',
          trigger: 'opening_deal',
          speakerId: 'cpu-1',
          speakerMascot: 'mochi',
          maxLengthMode: 'mobile_active',
        },
        10,
      );
      const p1Ex = liveEngine.generateExchange(
        {
          gameId: 'hearts',
          trigger: 'hearts_moon_watch',
          speakerId: 'cpu-2',
          speakerMascot: 'bramwell',
          maxLengthMode: 'mobile_active',
        },
        11,
      );
      const p0QuickReact = liveEngine.generateExchange(
        {
          gameId: 'hearts',
          trigger: 'human_quick_react_no_way',
          speakerId: 'cpu-3',
          speakerMascot: 'vesper',
          maxLengthMode: 'mobile_active',
        },
        12,
      );
      const p0WarRoyal = liveEngine.generateExchange(
        {
          gameId: 'classic_war',
          trigger: 'war_stolen_royal',
          speakerId: 'cpu-1',
          speakerMascot: 'mochi',
          stolenRoyalsLabel: 'Ace of Spades',
          maxLengthMode: 'mobile_active',
        },
        13,
      );

      expect(
        liveSched.tryAccept(
          {
            speakerId: p2Ex.speakerId,
            priority: p2Ex.priority,
            protectedDwellMs: p2Ex.protectedDwellMs,
            isRoutineTurn: true,
            turnSeq: 1,
          },
          10_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
      expect(
        liveSched.tryAccept(
          {
            speakerId: p1Ex.speakerId,
            priority: p1Ex.priority,
            protectedDwellMs: p1Ex.protectedDwellMs,
          },
          10_400,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });
      expect(
        liveSched.tryAccept(
          {
            speakerId: p0QuickReact.speakerId,
            priority: p0QuickReact.priority,
            protectedDwellMs: p0QuickReact.protectedDwellMs,
          },
          10_800,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: true });
      // Protected during 2500ms P0 dwell
      expect(
        liveSched.tryAccept(
          {
            speakerId: p0WarRoyal.speakerId,
            priority: p0WarRoyal.priority,
            protectedDwellMs: p0WarRoyal.protectedDwellMs,
          },
          12_000,
          'lively',
        ),
      ).toEqual({ accepted: false, preemptedActive: false, reason: 'active_p0_protected' });
      // Tap-advance forceExpire() immediately unlocks next P0
      liveSched.forceExpire();
      expect(
        liveSched.tryAccept(
          {
            speakerId: p0WarRoyal.speakerId,
            priority: p0WarRoyal.priority,
            protectedDwellMs: p0WarRoyal.protectedDwellMs,
          },
          12_000,
          'lively',
        ),
      ).toEqual({ accepted: true, preemptedActive: false });
    });

    it('P1-4 & P2-1 & P1-8: enforces war_stolen_royal_won celebratory winner-POV vs war_stolen_royal salty loser-POV, trick-agnostic hearts_moon_watch, and non-mutating checkFrequencyGate()', () => {
      // 1. P1-4: war_stolen_royal_won across all 10 mascots (P0 + tone celebration + mobile <= 52 chars + winner POV)
      for (const mascot of ALL_MASCOTS) {
        const engine = new ParlorBanterEngine();
        for (const mode of ['mobile_active', 'desktop', 'air_pocket'] as const) {
          for (const seed of [11, 29, 73, 199, 409, 701]) {
            const ex = engine.generateExchange(
              {
                gameId: 'classic_war',
                trigger: 'war_stolen_royal_won',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                stolenRoyalsLabel: 'Ace of Spades',
                otherSeatedRivals:
                  mode === 'air_pocket'
                    ? [
                        { playerId: 'cpu-1', mascotId: mascot, name: mascot },
                        { playerId: 'cpu-2', mascotId: mascot === 'pip' ? 'mochi' : 'pip', name: 'Rival' },
                      ]
                    : undefined,
                maxLengthMode: mode,
              },
              seed,
            );
            expect(ex.priority).toBe('P0');
            expect(ex.tone).toBe('celebration');
            expect(ex.primary.tone).toBe('celebration');
            if (mode === 'mobile_active') {
              assertMobileActiveLineInvariants(ex.headline, `war_stolen_royal_won mobile[${mascot}|${seed}]`);
            } else {
              assertCleanDesktopOrAirPocketLine(ex.headline, `war_stolen_royal_won ${mode}[${mascot}|${seed}]`, {
                forbidEllipsis: true,
              });
            }
          }
        }
      }

      // Vesper & all-mascot POV regression: winner-POV phrases live ONLY in war_stolen_royal_won, NEVER in war_stolen_royal!
      const forbiddenWinnerPovInLossRe =
        /into my claws|jackpot spoils|all mine|into my nest|into my deck|into my ledger|to my stack|to my stage/i;
      for (const mascot of ALL_MASCOTS) {
        const mEngine = new ParlorBanterEngine();
        for (const mode of ['mobile_active', 'desktop'] as const) {
          for (let s = 1; s <= 12; s += 1) {
            const lostEx = mEngine.generateExchange(
              {
                gameId: 'classic_war',
                trigger: 'war_stolen_royal',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                stolenRoyalsLabel: 'Ace of Spades',
                maxLengthMode: mode,
              },
              s * 17,
            );
            expect(lostEx.tone, `war_stolen_royal[${mascot}|${mode}]`).toBe('warning');
            expect(lostEx.headline, `war_stolen_royal[${mascot}|${mode}|${s}]`).not.toMatch(
              forbiddenWinnerPovInLossRe,
            );
          }
        }
      }
      const vesperEngine = new ParlorBanterEngine();
      let sawVesperClawsInWon = false;
      for (let s = 1; s <= 40; s += 1) {
        const wonEx = vesperEngine.generateExchange(
          {
            gameId: 'classic_war',
            trigger: 'war_stolen_royal_won',
            speakerId: 'cpu-1',
            speakerMascot: 'vesper',
            targetPlayerId: 'human',
            targetName: 'You',
            stolenRoyalsLabel: 'Ace of Spades',
            maxLengthMode: 'desktop',
          },
          s * 17,
        );
        expect(wonEx.tone).toBe('celebration');
        if (wonEx.headline.toLowerCase().includes('into my claws')) {
          sawVesperClawsInWon = true;
        }
      }
      expect(sawVesperClawsInWon).toBe(true);

      // 2. P2-1: ZERO hardcoded trick numbers/countdowns ("Trick Eight", "four tricks", "four wins", "late tricks") across ALL 10 mascots & all modes for hearts_moon_watch!
      const hardcodedTrickRe = /\btricks?\s*(?:eight|8)\b|\bfour\s+(?:more\s+)?(?:clean\s+)?(?:tricks|wins)\b|\blate[\s-]tricks?\b/i;
      for (const mascot of ALL_MASCOTS) {
        const engine = new ParlorBanterEngine();
        for (const mode of ['mobile_active', 'desktop', 'air_pocket'] as const) {
          for (let s = 1; s <= 12; s += 1) {
            const ex = engine.generateExchange(
              {
                gameId: 'hearts',
                trigger: 'hearts_moon_watch',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetName: 'You',
                otherSeatedRivals:
                  mode === 'air_pocket'
                    ? [
                        { playerId: 'cpu-1', mascotId: mascot, name: mascot },
                        { playerId: 'cpu-2', mascotId: mascot === 'rocco' ? 'bramwell' : 'rocco', name: 'Rival' },
                      ]
                    : undefined,
                maxLengthMode: mode,
              },
              s * 31,
            );
            for (const line of ex.lines) {
              expect(line.text, `hearts_moon_watch[${mascot}|${mode}|${s}]`).not.toMatch(hardcodedTrickRe);
            }
          }
        }
      }

      // 3. P1-8: checkFrequencyGate() MUST NOT mutate lastSpokenStep until markSpokenStep() is called!
      const freqEngine = new ParlorBanterEngine();
      const internal = freqEngine as unknown as { lastSpokenStep: number; turnStepCounter: number };
      const initialLastSpoken = internal.lastSpokenStep;
      const gated = freqEngine.checkFrequencyGate('lively', true, 42);
      expect(gated).toBe(true);
      expect(internal.lastSpokenStep).toBe(initialLastSpoken); // NOT mutated on check!
      freqEngine.markSpokenStep(false);
      expect(internal.lastSpokenStep).toBe(internal.turnStepCounter); // Mutated ONLY after markSpokenStep()!
    });
  });

  describe('5. Pre-Critic Hardcore Fix Wave — Bugs 7C, 7D, 4C, 5B, 7H & 7I', () => {
    it('Bug 7C: LRU rotation guarantees ZERO exact repeats within <= 5 turns in BOTH mobile_active and desktop across all expanded pools & all 10 mascots', () => {
      const targetPools: readonly BanterTrigger[] = [
        'war_clash',
        'war_upset',
        'hearts_moon_watch',
        'oldmaid_pluck_suspense',
        'thinking_heavy',
        'gofish_human_wish',
        'gofish_ask_hit_human',
        'gofish_ask_miss_human',
        'gofish_robbed_by_human',
        'hearts_queen_dumped_on_human',
        'hearts_jack_diamonds',
        'gin_knock_or_gin',
        'c8_wild_suit_shift',
        'gofish_cap_fourth',
        'self_insight',
      ];

      for (const trigger of targetPools) {
        const globalMobileOwners = new Map<string, MascotId>();
        for (const mascot of ALL_MASCOTS) {
          for (const mode of ['mobile_active', 'desktop'] as const) {
            const engine = new ParlorBanterEngine();
            const window5: string[] = [];
            const distinct = new Set<string>();
            for (let turn = 0; turn < 18; turn += 1) {
              // Deliberately repeat the same seed every 3 turns to prove LRU (not seed luck!) prevents repeats
              const seed = 400 + (turn % 3);
              const ex = engine.generateExchange(
                {
                  gameId: gameForTrigger(trigger),
                  trigger,
                  speakerId: 'cpu-1',
                  speakerMascot: mascot,
                  targetPlayerId: 'human',
                  targetName: 'You',
                  rank: 11,
                  suit: 'diamonds',
                  pointsDelta: 12,
                  isGin: false,
                  maxLengthMode: mode,
                },
                seed,
              );
              const text = ex.headline;
              if (mode === 'mobile_active') {
                assertMobileActiveLineInvariants(text, `7C[${mascot}|${trigger}|t${turn}]`);
                const owner = globalMobileOwners.get(text);
                expect(
                  owner === undefined || owner === mascot,
                  `7C cross-mascot duplicate on ${trigger}: "${text}" (${owner} vs ${mascot})`,
                ).toBe(true);
                globalMobileOwners.set(text, mascot);
              } else {
                assertCleanDesktopOrAirPocketLine(text, `7C-desk[${mascot}|${trigger}|t${turn}]`);
              }
              expect(
                window5.includes(text),
                `Bug 7C <=5-turn repeat in ${mode}[${mascot}|${trigger}|turn=${turn}]: "${text}" already in [${window5.join(' | ')}]`,
              ).toBe(false);
              window5.push(text);
              if (window5.length > 5) window5.shift();
              distinct.add(text);
            }
            if (mode === 'mobile_active') {
              expect(
                distinct.size,
                `Bug 7C mobile pool size for ${mascot}|${trigger} must be >= 6`,
              ).toBeGreaterThanOrEqual(6);
            }
          }
        }
      }
    });

    it('Bug 7D: self_insight & thinking_heavy NEVER leak Gin/Old Maid/Go Fish/Crazy Eights jargon into Hearts or Classic War', () => {
      const forbiddenInHeartsAndWar =
        /\b(?:pure\s+gin|deadwood|knock(?:s|ing|ed)?|meld(?:s|ed|ing)?|layoff|upcard|undercut|center\s+of\s+the\s+fan|fan\s+edge|old\s+maid|odd\s+queen|bait\s+slot|go\s+fish|wild\s+eight|draw-two|hook(?:s|ed)?|through\s+the\s+pond|from\s+the\s+pond|pond\s+draws?|pond\s+runs\s+dry)\b/i;

      for (const gameId of ['hearts', 'classic_war'] as const) {
        for (const mascot of ALL_MASCOTS) {
          for (const mode of ['mobile_active', 'desktop'] as const) {
            const engine = new ParlorBanterEngine();
            for (let i = 0; i < 20; i += 1) {
              for (const trigger of ['self_insight', 'thinking_heavy'] as const) {
                const ex = engine.generateExchange(
                  {
                    gameId,
                    trigger,
                    speakerId: 'cpu-1',
                    speakerMascot: mascot,
                    maxLengthMode: mode,
                  },
                  1000 + i * 17,
                );
                for (const line of ex.lines) {
                  expect(
                    line.text,
                    `Bug 7D leak in ${gameId} (${mode}) [${mascot}|${trigger}]: "${line.text}"`,
                  ).not.toMatch(forbiddenInHeartsAndWar);
                }
              }
              const mutter = engine.generateThinkingMutter(
                'cpu-1',
                mascot,
                gameId,
                2000 + i * 13,
                mode,
              );
              expect(
                mutter.headline,
                `Bug 7D thinking mutter leak in ${gameId} (${mode}) [${mascot}]: "${mutter.headline}"`,
              ).not.toMatch(forbiddenInHeartsAndWar);
            }
          }
        }
      }

      // Also verify desktop rocco salty composed lines NEVER leak Crazy Eights "Wild Eight" into other games
      for (const gameId of ['hearts', 'classic_war', 'go_fish', 'old_maid', 'gin_rummy'] as const) {
        const roccoEng = new ParlorBanterEngine();
        for (const trigger of ['losing_grumble', 'hand_loss_groan', 'match_bust'] as const) {
          for (let s = 0; s < 14; s += 1) {
            const ex = roccoEng.generateExchange(
              {
                gameId,
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: 'rocco',
                targetPlayerId: 'human',
                targetName: 'You',
                maxLengthMode: 'desktop',
              },
              1400 + s * 13,
            );
            for (const line of ex.lines) {
              expect(
                line.text,
                `Bug 7D rocco Wild Eight leak in ${gameId} [${trigger}]: "${line.text}"`,
              ).not.toMatch(/wild\s+eight/i);
            }
          }
        }
      }

      // Prove game-specific byGame selfInsights DO activate in their own games (not dead pools!)
      const ginEngine = new ParlorBanterEngine();
      const ginLines: string[] = [];
      for (let i = 0; i < 12; i += 1) {
        ginLines.push(
          ginEngine.generateExchange(
            {
              gameId: 'gin_rummy',
              trigger: 'self_insight',
              speakerId: 'cpu-1',
              speakerMascot: 'vesper',
              maxLengthMode: 'mobile_active',
            },
            300 + i,
          ).headline,
        );
      }
      expect(ginLines.some((l) => /pure Gin|discard/i.test(l))).toBe(true);

      const omEngine = new ParlorBanterEngine();
      const omLines: string[] = [];
      for (let i = 0; i < 12; i += 1) {
        omLines.push(
          omEngine.generateExchange(
            {
              gameId: 'old_maid',
              trigger: 'self_insight',
              speakerId: 'cpu-1',
              speakerMascot: 'mochi',
              maxLengthMode: 'mobile_active',
            },
            300 + i,
          ).headline,
        );
      }
      expect(omLines.some((l) => /Dead center of the fan/i.test(l))).toBe(true);
    });

    it('Bug 4C: Classic Old Maid (isClassicMode: true) NEVER mentions "Queen of Spades" or "Q♠", while Tell Hunter retains it', () => {
      const queenOfSpadesRe = /Queen of Spades|Q♠/i;
      for (const mascot of ALL_MASCOTS) {
        for (const mode of ['mobile_active', 'desktop', 'air_pocket'] as const) {
          const engine = new ParlorBanterEngine();
          for (const trigger of ['old_maid_caught', 'oldmaid_safe_escape'] as const) {
            for (let s = 0; s < 10; s += 1) {
              const ex = engine.generateExchange(
                {
                  gameId: 'old_maid',
                  trigger,
                  speakerId: 'cpu-1',
                  speakerMascot: mascot,
                  targetPlayerId: mode === 'air_pocket' ? 'cpu-2' : 'human',
                  targetMascot: mode === 'air_pocket' ? (mascot === 'vesper' ? 'barnaby' : 'vesper') : undefined,
                  targetName: mode === 'air_pocket' ? 'Rival' : 'You',
                  isClassicMode: true,
                  otherSeatedRivals:
                    mode === 'air_pocket'
                      ? [
                          { playerId: 'cpu-1', mascotId: mascot, name: mascot },
                          {
                            playerId: 'cpu-2',
                            mascotId: mascot === 'vesper' ? 'barnaby' : 'vesper',
                            name: 'Rival',
                          },
                        ]
                      : undefined,
                  maxLengthMode: mode,
                },
                700 + s * 29,
              );
              for (const line of ex.lines) {
                expect(
                  line.text,
                  `Bug 4C classic leak [${mascot}|${trigger}|${mode}]: "${line.text}"`,
                ).not.toMatch(queenOfSpadesRe);
              }
            }
          }
        }
      }

      // Tell Hunter (isClassicMode: false) keeps "lone Queen of Spades" on cross-table / composed copy
      const thEngine = new ParlorBanterEngine();
      let sawQueenOfSpades = false;
      for (let s = 0; s < 30; s += 1) {
        const ex = thEngine.generateExchange(
          {
            gameId: 'old_maid',
            trigger: 'old_maid_caught',
            speakerId: 'cpu-1',
            speakerMascot: 'mochi',
            targetPlayerId: 'cpu-2',
            targetMascot: 'vesper',
            targetName: 'Cleo',
            isClassicMode: false,
            otherSeatedRivals: [
              { playerId: 'cpu-1', mascotId: 'mochi', name: 'Hank' },
              { playerId: 'cpu-2', mascotId: 'vesper', name: 'Cleo' },
            ],
            maxLengthMode: 'desktop',
          },
          50 + s * 13,
        );
        if (ex.lines.some((l) => /Queen of Spades/i.test(l.text))) {
          sawQueenOfSpades = true;
          break;
        }
      }
      expect(sawQueenOfSpades).toBe(true);
    });

    it('Bug 5B: gofish_cap_fourth is P1 (1900ms dwell) with 6+ distinct <=52-char mobile lines and distinct desktop voices across all 10 mascots', () => {
      expect(classifyBanterPriority('gofish_cap_fourth')).toBe('P1');
      expect(getProtectedDwellMs('P1')).toBe(1900);

      const mobileOwner = new Map<string, MascotId>();
      const desktopOwner = new Map<string, MascotId>();
      for (const mascot of ALL_MASCOTS) {
        const mEng = new ParlorBanterEngine();
        const dEng = new ParlorBanterEngine();
        const mSet = new Set<string>();
        const dSet = new Set<string>();
        for (let i = 0; i < 8; i += 1) {
          const mEx = mEng.generateExchange(
            {
              gameId: 'go_fish',
              trigger: 'gofish_cap_fourth',
              speakerId: 'cpu-1',
              speakerMascot: mascot,
              rank: 13,
              pointsDelta: 20,
              maxLengthMode: 'mobile_active',
            },
            100 + i * 7,
          );
          expect(mEx.priority).toBe('P1');
          expect(mEx.protectedDwellMs).toBe(1900);
          assertMobileActiveLineInvariants(mEx.headline, `5B-mobile[${mascot}|${i}]`);
          expect(mEx.headline).not.toMatch(/Capped the 4th card/i);
          mSet.add(mEx.headline);
          const prevM = mobileOwner.get(mEx.headline);
          expect(prevM === undefined || prevM === mascot).toBe(true);
          mobileOwner.set(mEx.headline, mascot);

          const dEx = dEng.generateExchange(
            {
              gameId: 'go_fish',
              trigger: 'gofish_cap_fourth',
              speakerId: 'cpu-1',
              speakerMascot: mascot,
              rank: 13,
              pointsDelta: 20,
              maxLengthMode: 'desktop',
            },
            100 + i * 7,
          );
          expect(dEx.priority).toBe('P1');
          assertCleanDesktopOrAirPocketLine(dEx.headline, `5B-desk[${mascot}|${i}]`, {
            forbidEllipsis: true,
          });
          dSet.add(dEx.headline);
          const prevD = desktopOwner.get(dEx.headline);
          expect(prevD === undefined || prevD === mascot).toBe(true);
          desktopOwner.set(dEx.headline, mascot);
        }
        expect(mSet.size, `5B mobile variants for ${mascot}`).toBeGreaterThanOrEqual(6);
        expect(dSet.size, `5B desktop variants for ${mascot}`).toBeGreaterThanOrEqual(3);
      }
    });

    it('Bug 7H: end-of-hand/match triggers & desktop lines addressed to "You" are NEVER hijacked into CPU-to-CPU cross-table exchanges', () => {
      const endTriggers: readonly BanterTrigger[] = [
        'hand_win_celebration',
        'hand_loss_groan',
        'match_win',
        'match_bust',
      ];
      for (const mode of ['desktop', 'air_pocket'] as const) {
        for (const trigger of endTriggers) {
          const engine = new ParlorBanterEngine();
          for (let s = 0; s < 12; s += 1) {
            const ex = engine.generateExchange(
              {
                gameId: 'hearts',
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: 'peacock',
                targetPlayerId: 'human',
                targetName: 'You',
                otherSeatedRivals: [
                  { playerId: 'cpu-1', mascotId: 'peacock', name: 'Aurelius' },
                  { playerId: 'cpu-2', mascotId: 'chameleon', name: 'Slick' },
                ],
                maxLengthMode: mode,
              },
              10 + s * 11,
            );
            expect(ex.lines, `Bug 7H ${trigger}[${mode}|${s}] must stay 1-beat`).toHaveLength(1);
            expect(ex.reply).toBeUndefined();
          }
        }
      }

      // Desktop explicit targetName: 'You' AND custom player name ('Alex') with targetPlayerId: 'human'
      // must NEVER hijack into a CPU-to-CPU exchange!
      const deskEng = new ParlorBanterEngine();
      for (const targetName of ['You', 'Alex'] as const) {
        for (const trigger of [
          'war_pot_swept',
          'hearts_moon_watch',
          'go_fish_hook_hit',
          'old_maid_caught',
          'opening_deal',
        ] as const) {
          for (let s = 0; s < 10; s += 1) {
            const ex = deskEng.generateExchange(
              {
                gameId: gameForTrigger(trigger),
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: 'mochi',
                targetPlayerId: 'human',
                targetName,
                otherSeatedRivals: [
                  { playerId: 'cpu-1', mascotId: 'mochi', name: 'Hank' },
                  { playerId: 'cpu-2', mascotId: 'pip', name: 'Glimmer' },
                ],
                maxLengthMode: 'desktop',
              },
              500 + s * 17,
            );
            expect(
              ex.lines,
              `Bug 7H desktop human-targeted (${targetName}) ${trigger} must not hijack [${s}]`,
            ).toHaveLength(1);
            expect(ex.reply).toBeUndefined();
          }
        }
      }
    });

    it('Bug 5B (Human Hook defender POV) & Bug 7C (CPU-targeted mobile pools): accurate defender POV for Human Hook ×2 and 0 <=5-turn repeats on CPU-targeted mobile pools', () => {
      // 1. Human-called Hook ×2 (hookCallerIsHuman: true) flips POV cleanly across all 10 mascots x mobile & desktop
      for (const trigger of ['go_fish_hook_hit', 'go_fish_hook_miss'] as const) {
        const expectedTone = trigger === 'go_fish_hook_hit' ? 'warning' : 'positive';
        for (const mascot of ALL_MASCOTS) {
          const mEng = new ParlorBanterEngine();
          const dEng = new ParlorBanterEngine();
          const win5: string[] = [];
          const seen = new Set<string>();
          for (let i = 0; i < 12; i += 1) {
            const mEx = mEng.generateExchange(
              {
                gameId: 'go_fish',
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'Alex',
                rank: 9,
                hookCallerIsHuman: true,
                maxLengthMode: 'mobile_active',
              },
              200 + (i % 2),
            );
            expect(mEx.tone, `${trigger} mobile tone [${mascot}]`).toBe(expectedTone);
            assertMobileActiveLineInvariants(mEx.headline, `humanHook-mobile[${mascot}|${trigger}|${i}]`);
            expect(win5.includes(mEx.headline)).toBe(false);
            win5.push(mEx.headline);
            if (win5.length > 5) win5.shift();
            seen.add(mEx.headline);

            const dEx = dEng.generateExchange(
              {
                gameId: 'go_fish',
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'Alex',
                rank: 9,
                hookCallerIsHuman: true,
                otherSeatedRivals: [
                  { playerId: 'cpu-1', mascotId: mascot, name: mascot },
                  { playerId: 'cpu-2', mascotId: mascot === 'vesper' ? 'barnaby' : 'vesper', name: 'Rival' },
                ],
                maxLengthMode: 'desktop',
              },
              300 + i * 7,
            );
            expect(dEx.tone, `${trigger} desktop tone [${mascot}]`).toBe(expectedTone);
            expect(dEx.lines).toHaveLength(1);
            assertCleanDesktopOrAirPocketLine(dEx.headline, `humanHook-desk[${mascot}|${trigger}|${i}]`, {
              forbidEllipsis: true,
            });
          }
          expect(seen.size, `humanHook mobile variants for ${mascot}|${trigger}`).toBeGreaterThanOrEqual(6);
        }
      }

      // 2. CPU-targeted mobile pools (isCpuRivalTarget === true) retain >= 6 distinct lines and 0 <=5-turn repeats
      const cpuTargetPools: readonly BanterTrigger[] = [
        'match_bust',
        'hand_loss_groan',
        'hearts_moon_threat',
        'war_clash',
        'gin_snatch_upcard',
        'gin_discard_taunt',
      ];
      for (const trigger of cpuTargetPools) {
        for (const mascot of ALL_MASCOTS) {
          const eng = new ParlorBanterEngine();
          const win5: string[] = [];
          for (let t = 0; t < 12; t += 1) {
            const ex = eng.generateExchange(
              {
                gameId: gameForTrigger(trigger),
                trigger,
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'cpu-2',
                targetMascot: mascot === 'vesper' ? 'barnaby' : 'vesper',
                targetName: 'Rival',
                rank: 11,
                suit: 'spades',
                maxLengthMode: 'mobile_active',
              },
              400 + (t % 3),
            );
            assertMobileActiveLineInvariants(ex.headline, `cpuTarget7C[${mascot}|${trigger}|${t}]`);
            expect(
              win5.includes(ex.headline),
              `CPU-target mobile repeat <=5 turns [${mascot}|${trigger}]: "${ex.headline}"`,
            ).toBe(false);
            win5.push(ex.headline);
            if (win5.length > 5) win5.shift();
          }
        }
      }
    });

    it('Bug 7I: gin_knock_or_gin ONLY claims "clean Gin sweep / not a single scrap of deadwood" when isGin === true', () => {
      const falseGinClaimRe = /clean\s+Gin\s+sweep|not\s+a\s+single\s+scrap\s+of\s+deadwood|zero\s+deadwood|pure\s+Gin|every\s+scrap\s+of\s+deadwood\s+vanished/i;
      for (const mascot of ALL_MASCOTS) {
        for (const mode of ['desktop', 'mobile_active'] as const) {
          const engine = new ParlorBanterEngine();
          for (let s = 0; s < 16; s += 1) {
            const ex = engine.generateExchange(
              {
                gameId: 'gin_rummy',
                trigger: 'gin_knock_or_gin',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                pointsDelta: 30, // >= 25 pts from a big non-Gin Knock!
                isGin: false,
                maxLengthMode: mode,
              },
              800 + s * 23,
            );
            expect(
              ex.headline,
              `Bug 7I non-Gin knock falsely claimed Gin [${mascot}|${mode}|${s}]: "${ex.headline}"`,
            ).not.toMatch(falseGinClaimRe);
          }
        }
      }

      // With isGin === true, desktop composed fallback DOES produce the clean Gin sweep phrase
      // AND neither desktop nor mobile_active EVER emits non-Gin deadwood knock numbers ("nine points", "Nine-ish", "four points")!
      const nonGinDeadwoodRe = /nine[- ]ish|nine points|four points|ain['’]t waiting around for perfection/i;
      for (const mascot of ALL_MASCOTS) {
        for (const mode of ['desktop', 'mobile_active'] as const) {
          const eng = new ParlorBanterEngine();
          for (let s = 0; s < 12; s += 1) {
            const ex = eng.generateExchange(
              {
                gameId: 'gin_rummy',
                trigger: 'gin_knock_or_gin',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                pointsDelta: 35,
                isGin: true,
                maxLengthMode: mode,
              },
              900 + s * 13,
            );
            expect(
              ex.headline,
              `Bug 7I isGin=true emitted non-Gin deadwood line [${mascot}|${mode}|${s}]: "${ex.headline}"`,
            ).not.toMatch(nonGinDeadwoodRe);
          }
        }
      }

      const ginEngine = new ParlorBanterEngine();
      let sawGinSweep = false;
      for (let s = 0; s < 40; s += 1) {
        const ex = ginEngine.generateExchange(
          {
            gameId: 'gin_rummy',
            trigger: 'gin_knock_or_gin',
            speakerId: 'cpu-1',
            speakerMascot: 'mochi',
            pointsDelta: 30,
            isGin: true,
            maxLengthMode: 'desktop',
          },
          900 + s * 13,
        );
        if (/clean Gin sweep—not a single scrap of deadwood left standing/i.test(ex.headline)) {
          sawGinSweep = true;
          break;
        }
      }
      expect(sawGinSweep).toBe(true);
    });

    it('Quick Reaction & opening_deal game-scope filter: zero mismatched game jargon (wild/pull/book/fish/knock/war/trick/pocket pair/preflop/fold/blackjack) across all 10 mascots × 5 cross-game triggers × 8 games', () => {
      const quickReactTriggers: readonly BanterTrigger[] = [
        'opening_deal',
        'human_react_nice_play',
        'human_react_no_way',
        'human_react_bluff_check',
        'human_react_good_game',
      ];
      const allGames: readonly GameId[] = [
        'go_fish',
        'classic_war',
        'crazy_eights',
        'old_maid',
        'gin_rummy',
        'hearts',
        'poker_holdem',
        'blackjack',
      ];
      const gameLockedChecks: ReadonlyArray<{ allowedGame: GameId; re: RegExp }> = [
        { allowedGame: 'crazy_eights', re: /\b(wild|eights?)\b/i },
        { allowedGame: 'old_maid', re: /\b(pull|pulls|pluck|old\s+maid)\b/i },
        { allowedGame: 'go_fish', re: /\b(books?|go\s+fish|pond|fishing)\b/i },
        { allowedGame: 'gin_rummy', re: /\b(knock|knocks|gin|deadwood|melds?)\b/i },
        { allowedGame: 'classic_war', re: /\b(war|skirmish|spoils)\b/i },
        { allowedGame: 'hearts', re: /\b(tricks?|hearts?\s+broken|shoot\s+the\s+moon)\b/i },
        {
          allowedGame: 'poker_holdem',
          re: /\b(blinds?|flop|preflop|river|all[- ]in|side\s+pot|hole\s+cards?|pocket\s+pairs?|folds?|folding|raise\s+blind)\b/i,
        },
        {
          allowedGame: 'blackjack',
          re: /\b(blackjack|dealer\s+bust|double\s+down|split\s+aces?|insurance|surrender)\b/i,
        },
      ];

      for (const gameId of allGames) {
        for (const mascot of ALL_MASCOTS) {
          for (const mode of ['mobile_active', 'desktop'] as const) {
            const engine = new ParlorBanterEngine();
            for (const trigger of quickReactTriggers) {
              for (let s = 0; s < 12; s += 1) {
                const ex = engine.generateExchange(
                  {
                    gameId,
                    trigger,
                    speakerId: 'cpu-1',
                    speakerMascot: mascot,
                    maxLengthMode: mode,
                  },
                  1700 + s * 19,
                );
                if (mode === 'mobile_active') {
                  assertMobileActiveLineInvariants(
                    ex.headline,
                    `quick_react[${gameId}|${mascot}|${trigger}|${s}]`,
                  );
                }
                for (const check of gameLockedChecks) {
                  if (check.allowedGame !== gameId) {
                    expect(
                      ex.headline,
                      `Cross-game leak in ${gameId} [${mascot}|${trigger}|${mode}|${s}]: "${ex.headline}"`,
                    ).not.toMatch(check.re);
                  }
                }
              }
            }
          }
        }
      }
    }, 20_000);

    it('blocks "early" / "head start" / "slow start" losing_grumble lines in late War Blitz-26 rounds (Rounds 20–26) across all 10 mascots', () => {
      const engine = new ParlorBanterEngine();
      const forbiddenLateRe =
        /\b(early|head\s+start|slow\s+start|first\s+act|act\s+two|plenty\s+of\s+(?:road|trail)|long\s+road\s+left|many\s+miles)\b/i;
      const modes: Array<'mobile_active' | 'desktop'> = ['mobile_active', 'desktop'];

      for (const mascot of ALL_MASCOTS) {
        for (const mode of modes) {
          for (let round = 20; round <= 26; round += 1) {
            for (let s = 0; s < 15; s += 1) {
              const ex = engine.generateExchange(
                {
                  gameId: 'classic_war',
                  trigger: 'losing_grumble',
                  speakerId: 'cpu-1',
                  speakerMascot: mascot,
                  maxLengthMode: mode,
                  turnNumber: round,
                  matchProgress: round / 26,
                },
                3100 + round * 37 + s * 13,
              );
              expect(
                ex.headline,
                `Late-round Blitz-26 leak on Round ${round}/26 [${mascot}|${mode}|${s}]: "${ex.headline}"`,
              ).not.toMatch(forbiddenLateRe);
            }
          }
        }
      }
    });

    it('emits cross-table rival-to-rival camaraderie exchanges when a rival eats Q♠ or loses a War royal', () => {
      const engine = new ParlorBanterEngine();
      // Gus teasing Hank when Hank eats the Queen of Spades in 4P Hearts
      let sawCrossTableQueen = false;
      for (let s = 1; s <= 40; s += 1) {
        const ex = engine.generateExchange(
          {
            gameId: 'hearts',
            trigger: 'hearts_queen_dumped',
            speakerId: 'cpu-2',
            speakerMascot: 'barnaby',
            targetPlayerId: 'cpu-1',
            targetMascot: 'mochi',
            targetName: 'Hank',
            otherSeatedRivals: [
              { playerId: 'cpu-1', name: 'Hank', mascotId: 'mochi' },
              { playerId: 'cpu-2', name: 'Gus', mascotId: 'barnaby' },
              { playerId: 'cpu-3', name: 'Cleo', mascotId: 'vesper' },
            ],
            maxLengthMode: 'desktop',
          },
          5100 + s * 29,
        );
        if (ex.reply && ex.reply.mascotId === 'mochi' && /Hank/i.test(ex.headline)) {
          sawCrossTableQueen = true;
          break;
        }
      }
      expect(sawCrossTableQueen).toBe(true);

      // Hector reacting when losing a buried Ace in War with Gus seated
      let sawWarAceCrossTable = false;
      for (let s = 1; s <= 40; s += 1) {
        const ex = engine.generateExchange(
          {
            gameId: 'classic_war',
            trigger: 'war_stolen_royal',
            speakerId: 'cpu-1',
            speakerMascot: 'bramwell',
            targetPlayerId: 'cpu-2',
            targetMascot: 'barnaby',
            targetName: 'Gus',
            stolenRoyalsLabel: 'Ace of Spades',
            otherSeatedRivals: [
              { playerId: 'cpu-1', name: 'Hector', mascotId: 'bramwell' },
              { playerId: 'cpu-2', name: 'Gus', mascotId: 'barnaby' },
            ],
            maxLengthMode: 'desktop',
          },
          6200 + s * 31,
        );
        if (ex.reply && ex.reply.mascotId === 'barnaby' && /Ace of Spades/i.test(ex.headline)) {
          sawWarAceCrossTable = true;
          break;
        }
      }
      expect(sawWarAceCrossTable).toBe(true);
    });

    it('Q24: enforces zero cross-game jargon leaks & <= 52 chars across 2-Tier Player Chat replies (incl. Old Maid groan_queen & talk_gl) and Bystander Chime-Ins across all 10 mascots × 8 games', () => {
      const categories: readonly PlayerChatCategoryId[] = [
        'brag',
        'congratulate',
        'tease',
        'groan',
        'table_talk',
      ];
      const allEightGames: readonly GameId[] = [
        'go_fish',
        'classic_war',
        'crazy_eights',
        'old_maid',
        'gin_rummy',
        'hearts',
        'poker_holdem',
        'blackjack',
      ];
      for (const mascot of ALL_MASCOTS) {
        // 1) Old Maid groan_queen MUST NEVER leak Hearts "thirteen points" or "spades"!
        for (let s = 0; s < 6; s += 1) {
          const omReply = getRivalReplyToPlayerChat('groan', mascot, 'old_maid', 7100 + s, {
            phraseId: 'groan_queen',
          });
          expect(omReply.text.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
          expect(omReply.text).not.toMatch(/\.{2,}|…/);
          expect(omReply.text).not.toMatch(/\b(thirteen|spades?)\b/i);
        }
        // 2) Universal talk_gl MUST NEVER leak Go Fish "asks" into non-Go-Fish games!
        for (const g of allEightGames) {
          if (g === 'go_fish') continue;
          for (let s = 0; s < 4; s += 1) {
            const glReply = getRivalReplyToPlayerChat('table_talk', mascot, g, 7200 + s, {
              phraseId: 'talk_gl',
            });
            expect(glReply.text).not.toMatch(/\basks\b/i);
          }
        }
        // 3) Universal player chat replies & bystander chime-ins NEVER leak Poker-only "raising" / "push all the chips" / "bluff war" / "house fold"!
        for (const cat of categories) {
          for (let s = 0; s < 10; s += 1) {
            const rep = getRivalReplyToPlayerChat(cat, mascot, 'crazy_eights', 7300 + s);
            expect(rep.text.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
            expect(rep.text).not.toMatch(/\.{2,}|…/);
            expect(rep.text).not.toMatch(/\b(raising|push all the chips|house fold)\b/i);
          }
          for (let s = 0; s < 4; s += 1) {
            const ch = getBystanderChimeInToPlayerChat(cat, 'mochi', mascot, 7400 + s);
            expect(ch.text.length).toBeLessThanOrEqual(MOBILE_ACTIVE_BANTER_MAX_CHARS);
            expect(ch.text).not.toMatch(/\.{2,}|…/);
            expect(ch.text).not.toMatch(/\b(raise ’em|raise 'em|push all the chips|bluff war|cost stacks|my stack|wild flip)\b/i);
          }
        }
      }
      // 4) Non-mammal table hides "Your ears gave it away!"
      const reptileCats = getPlayerChatCategories('old_maid', {
        playerCount: 2,
        seatedMascots: ['aldous'],
      });
      const teaseIds = reptileCats.find((c) => c.id === 'tease')?.phrases.map((p) => p.id) ?? [];
      expect(teaseIds).not.toContain('tease_tell');
    });

    it('P2-Q6: enforces zero hardcoded fake card ranks in Phase-2 thinkingHeavy deliberation and zero Whoa/Ooh clichés across all 10 mascots', () => {
      const fakeRankRe = /\b(this Seven|a King|boring Four|dull little Four|my Queens|that Ace|this Queen)\b/i;
      const bannedOpenerRe = /\b(Whoa|Ooh—|Ooh,)\b/i;
      const engine = new ParlorBanterEngine();
      for (const mascot of ALL_MASCOTS) {
        for (const mode of ['mobile_active', 'desktop'] as const) {
          for (let s = 0; s < 14; s += 1) {
            const ex = engine.generateExchange(
              {
                gameId: 'poker_holdem',
                trigger: 'thinking_heavy',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                maxLengthMode: mode,
              },
              8100 + s * 17,
            );
            expect(ex.headline, `${mascot}/${mode} thinking_heavy leaked fake card rank`).not.toMatch(fakeRankRe);
            expect(ex.headline, `${mascot}/${mode} thinking_heavy used Whoa/Ooh cliché`).not.toMatch(bannedOpenerRe);
          }
        }
        for (const cat of ['brag', 'congratulate', 'tease', 'groan', 'table_talk'] as const) {
          for (let s = 0; s < 10; s += 1) {
            const rep = getRivalReplyToPlayerChat(cat, mascot, 'poker_holdem', 8300 + s);
            const ch = getBystanderChimeInToPlayerChat(cat, 'barnaby', mascot, 8400 + s);
            expect(rep.text, `${mascot}/${cat} chat reply used Whoa/Ooh cliché`).not.toMatch(bannedOpenerRe);
            expect(ch.text, `${mascot}/${cat} bystander chime used Whoa/Ooh cliché`).not.toMatch(bannedOpenerRe);
          }
        }
      }
    });

    it('RM-Q3 live playtest lock: bans absent-rival name leaks in solo opening/slow-play banter and blind-flip look/peek leaks in Classic War', () => {
      const engine = new ParlorBanterEngine();
      const mascotToName: Record<MascotId, string> = {
        mochi: 'Hank',
        barnaby: 'Gus',
        vesper: 'Cleo',
        pip: 'Glimmer',
        aldous: 'Shelldon',
        bramwell: 'Hector',
        rocco: 'Jinx',
        clover: 'Sunny',
        peacock: 'Beau',
        chameleon: 'Camille',
      };
      const allNames = Object.values(mascotToName);
      const warLookLeakRe = /\b(when I look|look at your cards|see my cards|sort their tells|peeks? before|haven’t looked|haven't looked)\b/i;

      for (const mascot of ALL_MASCOTS) {
        const ownName = mascotToName[mascot];
        const otherNames = allNames.filter((n) => n !== ownName);
        const otherRe = new RegExp(`\\b(${otherNames.join('|')})\\b`);
        for (const mode of ['mobile_active', 'desktop'] as const) {
          for (const trigger of ['opening_deal', 'slow_play_needle'] as const) {
            for (let s = 0; s < 16; s += 1) {
              const ex = engine.generateExchange(
                {
                  gameId: 'crazy_eights',
                  trigger,
                  speakerId: 'cpu-1',
                  speakerMascot: mascot,
                  targetPlayerId: 'human',
                  targetName: 'You',
                  maxLengthMode: mode,
                },
                9100 + s * 13,
              );
              expect(
                ex.headline,
                `${mascot}/${mode}/${trigger} named an absent rival`,
              ).not.toMatch(otherRe);
            }
          }
          for (let s = 0; s < 16; s += 1) {
            const warEx = engine.generateExchange(
              {
                gameId: 'classic_war',
                trigger: 'opening_deal',
                speakerId: 'cpu-1',
                speakerMascot: mascot,
                targetPlayerId: 'human',
                targetName: 'You',
                maxLengthMode: mode,
              },
              9500 + s * 11,
            );
            expect(
              warEx.headline,
              `${mascot}/${mode} Classic War opening_deal leaked hidden-hand peeking/looking`,
            ).not.toMatch(warLookLeakRe);
          }
        }
      }
    });
  });
});
