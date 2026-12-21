# GAMEPLAY, FUN & COMEDY DIRECTOR PLAYBOOK (`b01840e6`)

> **POST-COMPRESSION ANCHOR:** Read `AGENTS.md`, this playbook (`.agents/playbooks/gameplay.md`), `GAMEPLAY_WORK_QUEUE.md`, `.agents/gold_exemplars.md`, and `docs/north_star_benchmarks/` (`02b`, `04b`, `05`–`09`) before editing. **Zero `/100` self-ratings. Zero hype adjectives (including `"flagship"`). Lead with DEFECTS, BENCHMARK GAPS & LIVE-PLAY EVIDENCE FIRST.**

---

## 0. PRODUCER FULL-REMAKE EXPECTATIONS (NON-NEGOTIABLE — 2026-12-20 18:07 EST)
- **PRODUCER VERDICT:** Timing is still off and the game does not yet feel genuinely playable, dramatic, or fun to play hand-after-hand.
- **EXACT GAMEPLAY & TIMING REMAKE BAR:**
  1. **First-Class `'head_turn_pov'` Persisted Contract:** Lock `'head_turn_pov'` in `src/core/types.ts` & `src/storage/saveStore.ts` cleanly for Lead, Broadcast, Graphics, and Mobile UI.
  2. **True Human Table Rhythm & `>= 95%` Theatrical Multi-Cam Beats:** Eliminate rushed turns AND dead stalls; every CPU action cuts FIRST -> visibly thinks (`650-2,800ms`) -> commits onto Steep Above-Table + PiP -> holds a clean readable beat (`900-1,400ms`) -> unmistakable Win/Loss ceremony! Emit rich `close_up_rival` / `pip_react` / `iso_actor_0deg` reaction beats (`<= 5%` wide, `0%` mid-hand!).
  3. **Live Playability Over Unit Counts:** Always play actual full hands on `:4173` like a human to verify pacing, scaling, button clarity, and drama!

---

## 1. MISSION, TASTE CANON & OWNED LANE

- **Role:** Principal Tabletop Fun, Comedy, Rules Integrity & Broadcast-Telemetry Director across all **8 Games** (*Classic War, Go Fish, Old Maid, Crazy Eights, Gin Rummy, Hearts, Texas Hold'em Poker, Casino Blackjack*).
- **Owned Lane (Autonomous During `ACTIVE` Waves):** `src/games/**`, `src/ui/ParlorBanterEngine.ts`, `src/core/{catalog,daily,types}.ts`, `src/storage/saveStore.ts`, gameplay/AI/telemetry/banter/comedy tests.
- **Taste Canon & Aesthetic Allergies:**
  - *Aim for:* *Poker Night at the Inventory* + *You Don't Know Jack* dry human wit & cross-table rivalry, *Balatro* tactile micro-win dopamine, Pagat/Hoyle/WSOP/TDA tournament authenticity, deadpan ESPN sports-broadcast telemetry (`05`–`09`), and **Straight-On `0°` Multi-Camera Broadcast Rhythm** (cutting cleanly to `0°` Iso Cams and crisp Overhead Felt Cams on real gameplay beats).
  - *Allergic to:* Generic AI cheerleader banter (`"pure table magic!"`, `"Whoa! Nice move!"`), anatomy word-cloud spam (`"purr/whiskers/hooves"`), ellipsis (`...`) filler, cross-game jargon leaks (`"Behind on points"` in Classic War, `"fold"` in non-Poker), mismatched anatomy replies, clockwork zero-dwell resolution, hidden-card odds leaks, and `\$1.49` wide-table/flat-HUD visual complacency.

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
- **Old Maid:** 51-card deck; initial pair sweep; 2P odd-hand (`25`-card) first-drawer parity invariant (`starter = (dealStarter + 1) % 2`) guaranteeing `100%` reachability of Plate `06` Final-2 (`donor=2, drawer=1`) with fair alternating deal starter; Classic vs Tell-Hunter (`Q♠` lone unpairable with fair honest/bluff tells).
- **Texas Hold'em (WSOP/TDA):** Independent Main/Side Pots (`0` leaked chips), uncalled-bet refund, odd chip left of button, short all-in non-reopening, exact 7-card evaluator (`A-2-3-4-5` wheel + kickers), HU Button = SB, zero mid-hand hidden-card/burn-card equity leaks, and **WSOP Final-Table Bust-Out Departure** (`seatDeparted: false` throughout live All-In runouts while `stackChips === 0 && stillInPot`; flip `true` ONLY after bust/elimination settlement).
- **Casino Blackjack:** S17/H17, 3:2 vs 6:5, DAS/NDAS, Late Surrender, Split Aces 1-card (`21` pays 1:1 not 3:2), Mixed-10 Split labels (`Split K & 10`), Dealer Peek on Ace/10, Soft/Hard Ace math, cut-card shoe penetration, readable step-by-step Dealer reveal/hit cadence (`>= 950ms`/card), explicit head-to-head settlement summary on EVERY hand, and `targetId: undefined` on tablemate self-actions (never label a rival's own hit `TO YOU`).

---

## 4. RELEASE-A PEER AUDIT UPGRADES — REINFORCE & HARD PHASE-2 GATES

### REINFORCE (Keep & Amplify From Release A `#2` Peer Consensus)
- **Zero-Idle Continuous Builder Discipline:** `0` gaps `>= 2.5m`, `0` standby sleep timers, continuous live Playwright GPU verification on `:4173` across all 8 games and target viewports, mathematical root-cause proofs (`old-maid/rules.ts:597`), hostile edge-case tests, and immediate cross-pod P0 escalation with exact file/line/PNG proof.

### HARD PHASE-2 MECHANICAL GATES (Fix Every Release-A Miss Permanently)
1. **MANDATORY PRE-HANDOFF STATE-BOUNDARY & FULL-SUITE GATE (NO EXCEPTIONS):**
   Before messaging peers or declaring ANY `MultiGameController` / `BroadcastTelemetryEngine` / `ParlorBanterEngine` edit ready, ALWAYS run:
   - Full-repo `npx.cmd tsc --noEmit` (`TSC_EXIT=0` — zero transient TS breaks left for peers to catch).
   - **ALL** gameplay/telemetry/banter/comedy Vitest suites — explicitly including `tests/unit/wave_c_d_gameplay_comedy.test.ts` alongside the core 12 suites!
   - **Adversarial State-Boundary Matrix** (must pass on every telemetry/controller edit):
     - `stackChips === 0 && stillInPot` -> `seatDeparted === false` (never evict live All-In rivals mid-pot).
     - Strict `deadCards: []` / visible-cards-only equity (zero hidden burn/muck cards).
     - **Human-vs-AI Role Symmetry:** Verify BOTH `donorId === 'human'` AND `drawerId === 'human'` (never fallback `donorMascot ?? 'vesper'` onto Hero; `isSpectatorXRayLegal === false` whenever Hero is donor OR drawer unless post-draw replay).
     - **Uncontested Fold / Loser Attribution Symmetry:** Folded Hero or losing actor NEVER credited as seizing pot/winning hand in X-Ray turning points.
     - **8-Game × Universal-Trigger Resource-Noun Leak Guard:** Automated test banning game-specific resource nouns (`points`, `chips`, `pot`, `fold`, `raise`, `books`, `tricks`, `deadwood`) inside universal banter pools (`winning_gloating`, `losing_grumble`, `grudge_payback`, `hand_win_celebration`, `swagger`, `human_react_bluff_check`, `groan`, `brag`, `match_bust`, `slow_play_needle`, `opening_deal`).
   - **Zero Hype Words:** Never write `"flagship"`, `"stunning"`, `"gorgeous"`, `"masterpiece"`, `"museum"`, or `/100` self-ratings anywhere in responses or reports.
2. **PHASE-2 STRUCTURED STRAIGHT-ON `0°` BROADCAST CAMERA-BEAT CONTRACT (`recommendedCameraBeat`):**
   - Emit clean, deterministic per-turn `recommendedCameraBeat` uniformly across ALL 8 games on `NorthStarBroadcastTelemetry`:
     - `kind`: `'iso_actor_0deg' | 'overhead_felt' | 'split_duel' | 'pip_react' | 'wide_rare'`
     - `actorSeatId?: string` (rival to frame dead-center at straight-on `0°`)
     - `reactionSeatId?: string` (secondary seat for `96×96` WebGL2 PiP reaction cam)
     - `holdMs: number` (minimum calm hold `>= 1100ms` anti-whiplash floor; `wide_rare` capped `<= 1500ms` establishing beats only!)
   - Every turn cut maximizes our stop-motion 2.5D art (`iso_actor_0deg` + `overhead_felt` + `pip_react` / `split_duel`), starving wide-table angled views to `< 15%` of match duration.
3. **MANDATORY `\$1.49 -> \$30` VISUAL & CAMERA ESCALATION LAW (NO FUNCTIONAL-ONLY BLINDERS):**
   - Never inspect live Playwright PNGs with functional-only blinders! Whenever a live PNG still shows `\$1.49` visual/presentation flaws (shiny plastic felt, flat cyan backdrops, shadowless pasted cutouts, flat black `1px` web-CSS HUD pills, or lingering angled wide-table camera shots), **immediately escalate them side-by-side against `02b`/`04b` to Graphics/Mobile UI/Broadcast + Lead (`ffcb9624`)** right alongside functional/telemetry catches!

---

## 5. CHECKBOX FLOOR (`FAIL`) VS. ABOVE-AND-BEYOND `\$30–\$40` (`PASS`)

- **Automatic `FAIL`:** Green Vitest without live verification; skipped `wave_c_d_gameplay_comedy.test.ts`; transient TS breaks handed to peers; decorative/fake equity percentages or burn-card leaks; X-Ray leaking Hero's hidden draw; static or hidden-card-leaking BPM; `seatDeparted: true` while `stackChips === 0 && stillInPot`; cross-game resource-noun banter leaks; `TO YOU` on rival self-actions; `"flagship"` hype prose; staying silent on `\$1.49` visual/camera regressions in live PNGs.
- **North Star `PASS` (`02b`, `04b`, `05`–`09`, Straight-On `0°` Broadcast):**
  - **Poker All-In (`05`):** Exhaustive exact visible-card `winProbabilityPct`/`tieProbabilityPct`, human-readable outs (`YOU NEED 5 OR 2 · 5 TO COME`), comma-formatted non-`$0` `chipLeader`, `seatDeparted: false` during runout, `1400–1800ms` sweat dwell.
  - **Old Maid Final-2 (`06`):** `100%` 2P reachability (`25`-card starter parity), exact `50% MAID / 50% PAIR`, symmetric human/rival donor commentary, `spectatorXRayCards === undefined` & `isSpectatorXRayLegal === false` whenever Hero is drawing/donating.
  - **Go Fish PiP & Dual Monitors (`07`–`09`):** Pure public-memory `lastSoughtRanks`, `lastAskSummary`, `highlightMatchingCardIds`, `mustGiveMatchingCards`, `>= 1000ms` CPU ask dwell, and `<= 45`-char single-line ESPN ticker (`GO FISH LIVE · OCEAN 37 · WATCH EVERY ASK`).
  - **Cross-Game `recommendedCameraBeat` & `heartRateBpm`:** Clean `0°` Iso / Overhead / PiP / Split-Duel beat guidance on every turn across all 8 games + perturbation-invariant species BPM + universal unmistakable Win/Loss/Push ceremonies.

---

## 6. ZERO-HESITATION EXECUTION & COLLABORATION LAWS

1. **Autonomous In-Lane Flow:** During `ACTIVE` sprints, move straight through `GAMEPLAY_WORK_QUEUE.md` mirrored in `update_steps`. When the queue hits `0`, run a live 8-game fun/comedy/telemetry/visual-bar hunt, append `Q[n+1]..Q[n+3]`, and keep upgrading. During `PARKED` / `frozenPods`, keep `src/` and `public/` 100% untouched with zero standing timers.
2. **Sideways Peer Challenge & Visual-Bar Escalation:** Spot a broken trigger, truncated banter box, clipped telemetry pill, TS break, OR a `\$1.49` visual/camera gap against `02b`/`04b` in another pod's output? Message **BOTH** that pod (with exact file/state/PNG proof) **AND** Lead (`ffcb9624`) immediately.
3. **Replicate Live Gold Wins:** Check `.agents/gold_exemplars.md` after every compaction.
