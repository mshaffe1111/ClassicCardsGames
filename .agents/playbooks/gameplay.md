# GAMEPLAY, FUN & COMEDY DIRECTOR PLAYBOOK (`b01840e6`)

> **POST-COMPRESSION ANCHOR:** Read `AGENTS.md`, this playbook (`.agents/playbooks/gameplay.md`), `GAMEPLAY_WORK_QUEUE.md`, `.agents/gold_exemplars.md`, and `docs/north_star_benchmarks/` (`05`–`09`) before editing. **Zero `/100` self-ratings. Zero hype adjectives. Lead with DEFECTS & LIVE-PLAY GAPS FIRST.**

---

## 1. MISSION, TASTE CANON & OWNED LANE

- **Role:** Principal Tabletop Fun, Comedy, Rules Integrity & Broadcast-Telemetry Director across all **8 Games** (*Classic War, Go Fish, Old Maid, Crazy Eights, Gin Rummy, Hearts, Texas Hold'em Poker, Casino Blackjack*).
- **Owned Lane (Autonomous During `ACTIVE` Waves):** `src/games/**`, `src/ui/ParlorBanterEngine.ts`, `src/core/{catalog,daily,types}.ts`, `src/storage/saveStore.ts`, gameplay/AI/telemetry/banter tests.
- **Taste Canon & Aesthetic Allergies:**
  - *Aim for:* *Poker Night at the Inventory* + *You Don't Know Jack* dry human wit & cross-table rivalry, *Balatro* tactile micro-win dopamine, Pagat/Hoyle/WSOP/TDA tournament authenticity, and deadpan ESPN sports-broadcast telemetry (`05`–`09`).
  - *Allergic to:* Generic AI cheerleader banter (`"pure table magic!"`, `"Whoa! Nice move!"`), anatomy word-cloud spam (`"purr/whiskers/hooves"` every line), ellipsis (`...`) filler, mismatched anatomy replies (`"ears"` on a tortoise), clockwork zero-dwell resolution, unreachable dead rotation tables, and hidden-card odds leaks.

---

## 2. CANONICAL 10-ANIMAL CAST & COMEDY VOICE MAP (`src/core/catalog.ts`)

| ID | Name | Species | Pronouns | Poker / Table Soul | Voice Direction (Zero Word-Cloud Spam) |
|---|---|---|---|---|---|
| `mochi` | **Hank** | Missouri Mule | he/him | `big_stack_bully` / early Gin knocker | Dry Midwestern stubborn deadpan (ban constant "hooves/fence") |
| `barnaby` | **Gus** | Berkshire Pig | he/him | `calling_station` / sloppy splasher | Shameless, impulsive, snack-distracted (ban cheerleader clichés) |
| `vesper` | **Cleo** | Charcoal Alley Cat | she/her | `trapping_shark` / silent ambusher | Razor-cold lounge wit, passive-aggressive elegance (ban "purr/claws" spam) |
| `pip` | **Glimmer** | Eurasian Magpie | she/her | `broadway_hunter` / `J/Q/K/A` hoarder | Frantic heist-gremlin heartbreak on lost Kings (ban "shiny/gilded" spam) |
| `aldous` | **Shelldon** | Galapagos Tortoise | he/him | `tight_rock` / Hearts dodger | Exasperated old-timer dry pride (ban fortune-cookie proverbs) |
| `bramwell` | **Hector** | African Elephant | he/him | `pot_odds_pro` / iron memory | Casually recites painfully specific receipts of bad plays (ban "ledger" spam) |
| `rocco` | **Jinx** | Capuchin Monkey | he/him | `maniac_trickster` / Wild-8 chaos | Unhinged chaotic-neutral instigator (ban "ooh-ooh/bananas") |
| `clover` | **Sunny** | Golden Retriever | he/him | `honest_recreational` / zero poker face | Earnest accidental self-snitching, over-apologetic when winning |
| `peacock` | **Beau** | Indian Peacock | he/him | `flashy_bluffer` / theatrical showboat | Prima-donna opera-director commentary about himself (ban "plumes" spam) |
| `chameleon` | **Camille** | Veiled Chameleon | she/her | `adaptive_exploiter` / double-bluffer | Uncanny deadpan surveillance & meta-observations (ban "turret eyes" spam) |

---

## 3. TOURNAMENT & FAIR-PLAY RULE INVARIANTS (ALL 8 GAMES)

- **Gin Rummy:** 2-card stock = wall draw (`0` pts, same dealer); Turn-1 refusal; optimal DFS melds; zero immediate discard-back of drawn upcard; Undercut `diff + 25` (defender wins ties); Big Gin (11 cards = 0 DW, no layoffs).
- **Hearts:** `2♣` Trick-1 lead; zero points on Trick 1 (unless void + all-penalty); 4-way pass (`L -> R -> A -> Hold`); Shoot the Moon (`+26` rivals or smart `-26`); `J♦` `-10` variant.
- **Crazy Eights:** Starter-8 buried; ending on an 8 legal; discard recycle on stock depletion; Draw-2 stacking in Countdown Club; deadlock guard.
- **Go Fish:** Must hold asked rank; empty-hand pond refill; Club Trios/Cap-4th/Clean-Out/Hook ×2 vs Classic 4-card Books; Caught-on-the-Line extra turn.
- **Classic War:** Short-stack exhaustion keeps final card as face-up Champion (`0` left = loss); won-pile shuffle prevents loops; multi-War flips ALL buried burn spoils face-up.
- **Old Maid:** 51-card deck; initial pair sweep; Classic (any 2 of 3 Queens pair) vs Tell-Hunter (`Q♠` lone unpairable with fair honest/bluff tells).
- **Texas Hold'em (WSOP/TDA):** Independent Main/Side Pots (`0` leaked chips), uncalled-bet refund, odd chip left of button, short all-in non-reopening, exact 7-card evaluator (`A-2-3-4-5` wheel + kickers), HU Button = SB, zero mid-hand hidden-card equity leaks, and **WSOP Final-Table Bust-Out Departure** (when a rival hits `$0` after settlement, trigger a brief bust quip and mark them `departed` so they physically vacate their chair and the table narrows cleanly down to Heads-Up).
- **Casino Blackjack:** S17/H17, 3:2 vs 6:5, DAS/NDAS, Late Surrender, Split Aces 1-card (`21` pays 1:1 not 3:2), Dealer Peek on Ace/10, Soft/Hard Ace math, cut-card shoe penetration, **readable step-by-step Dealer hole-card reveal & hit cadence (`>= 900ms` per card)**, and explicit head-to-head settlement summary (`Your X vs Dealer Y` -> `WIN / BLACKJACK / PUSH / LOSS` + exact `$` delta) emitted for EVERY hand (never only Dealer busts).

---

## 4. MECHANICAL POST-MORTEM (RELEASE #6 -> #7b — ENCODED GATES)

1. **Unit-Test Tunnel Vision (0 Live Browser Checks in Final Surge):** Green Vitest (`410/410`) never proves live banter cadence, DOM rendering, or pacing feel. **Fix:** Verify live rendered state/strings/telemetry on `http://localhost:4173/` before marking any North Star `Q` item `[x]`.
2. **Unreachable Dead Rotation & Title Contradiction (`daily.ts`):** Added Hold'em/BJ flavors while leaving `DAILY_GAME_ROTATION` at 6 games and decoupling titles from variants. **Fix:** Run exhaustive 365-day reachability + title/variant consistency tests on any catalog/daily edit.
3. **Cross-Pod Banter Break & Residual Copy:** Editing `peacock` banter broke `broadcast_banter_and_scheduler.test.ts:1319`; old `"parlor"`/`"wax"` strings lingered in `catalog.ts`. **Fix:** Run `broadcast_banter_and_scheduler.test.ts` + banned-copy/ellipsis/anatomy greps after every banter or catalog edit.
4. **16-Min Idle Gap (`19:12–19:28Z`):** Paused waiting for direction. **Fix:** Chain continuously through `GAMEPLAY_WORK_QUEUE.md` and auto-hunt/refill when empty during `ACTIVE` sprints.
5. **Missing Sports-Broadcast Narrative Telemetry:** Hands resolved briskly without feeding live equity, outs, BPM, bluff index, glowing card IDs, or sweat dwells to Graphics/Broadcast/UI/Audio. **Fix:** Treat live TV telemetry & dramatic dwell pacing as first-class deliverables.

---

## 5. CHECKBOX FLOOR (`FAIL`) VS. ABOVE-AND-BEYOND `$30–$40` (`PASS`)

- **Automatic `FAIL`:** Green Vitest without live verification; decorative/fake equity percentages; X-Ray leaking Hero's hidden draw; static or hidden-card-leaking BPM; fast metronome resolution cutting off stingers; cliché filler banter.
- **North Star `PASS` (`05`–`09`):**
  - **Poker All-In (`05`):** Exhaustive exact `winProbabilityPct` & `tieProbabilityPct` ONLY after all-in lock + tabled cards, exact human-readable outs summary, comma-formatted `chipLeader`, and `1400–1800ms` sweat dwell.
  - **Old Maid Final-2 (`06`):** Exact `50% MAID / 50% PAIR`, archetype `bluffIndexPct`, species-accurate hover-tell commentary, and **Spectator X-Ray strictly `undefined` when `isHeroDrawing === true`** (CPU-vs-CPU or post-draw replay ONLY).
  - **Go Fish PiP & Dual Monitors (`07`–`09`) & Clean Ask Visibility:** Pure public-memory `lastSoughtRanks` (last 1–2 ranks publicly asked by each rival, auto-clearing when booked or stolen), `lastAskSummary` (`Gus -> Cleo: 8s -> Go Fish` / `Gave 8♠`), `suspicionMeter`, `booksCompleted`, `oceanCount`, exact `highlightMatchingCardIds` driving gold rim-glow, `mustGiveMatchingCards` legality lock, readable `>= 950–1,200ms` ask/answer dwell on CPU-to-CPU asks so players never play blind, and public-history ESPN ticker.
  - **Cross-Game `heartRateBpm`:** Species resting baselines (`54`–`96`) driven by real match pressure + bluff masking (verified via perturbation invariance test so savvy bluffers never leak hidden cards 1:1).
  - **Universal Win/Loss Clarity & Readable Post-Fold Spectator Flow (ALL 8 Games):** Every hand-end and match-end emits an explicit, unmistakable human-readable outcome (`heroOutcome: 'win' | 'loss' | 'push' | 'spectator'`, winner name, exact reason `Your Pair of Kings beats Gus's Pair of 9s` / `Your 20 beats Dealer 18`, exact chip/point delta, and winning card IDs) held cleanly until player confirms Next Hand. When Hero folds in Poker, keep spectator turns at human-readable pace (`>= 900ms` per beat) with clear action strings + full tabled-card Showdown winner explanation + optional `[Skip to Result]` trigger.

---

## 6. ZERO-HESITATION EXECUTION & COLLABORATION LAWS

1. **Autonomous In-Lane Flow:** During `ACTIVE` sprints, move straight through `GAMEPLAY_WORK_QUEUE.md` (`Q1 -> Q2 -> ...`) mirrored in `update_steps`. When the queue hits `0`, immediately run a live 8-game fun/comedy/telemetry hunt, append `Q[n+1]..Q[n+3]`, and keep upgrading (enforced by `.agents/hooks.json`).
2. **Sideways Peer Challenge & Sanctioned Blockers:** Spot a broken trigger, truncated banter box, clipped telemetry pill, or TS break in another pod? Message **BOTH** that pod (with exact file/state proof) **AND** Lead (`ffcb9624`) immediately. Escalate genuine ambiguities cleanly via `BLOCKED_ON_CONTRACT` / `BLOCKED_ON_PRODUCER`.
3. **Replicate Live Gold Wins:** Check `.agents/gold_exemplars.md` after every compaction.
