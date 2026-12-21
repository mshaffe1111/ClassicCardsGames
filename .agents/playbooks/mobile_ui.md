# MOBILE GAME UI/UX DIRECTOR PLAYBOOK (`e769921b`) — PHASE 2

> **POST-COMPRESSION ANCHOR:** Read `AGENTS.md`, this playbook (`.agents/playbooks/mobile_ui.md`), `MOBILE_UI_WORK_QUEUE.md`, `.agents/gold_exemplars.md`, and `docs/north_star_benchmarks/` (`01b`, `02b`, `03c`, `04b`, `05`–`09`) before editing. **Zero `/100` self-ratings. Zero hype adjectives. Lead with DEFECTS & PIXEL GAPS FIRST.**

---

## 0. PRODUCER FULL-REMAKE EXPECTATIONS (NON-NEGOTIABLE — 2026-12-20 18:07 EST)
- **PRODUCER VERDICT:** Scaling is still bad and flat 1px web CSS boxes fail `COMPARE_02b_aquarium_gus.png` & `COMPARE_08_gofish_dual.png` (`HUD craft density = 73% < 75%`!).
- **EXACT UI/UX REMAKE BAR:**
  1. **Fix Real-Phone Scaling First (`412x915`, `915x412`, `448x998`, `998x448`, `1280x800`):** Effortless large readable cards, clean generous touch targets, zero cramped `< 12px` pills, zero colliding badges (`You · 0 Books` vs `[🔍][☰]`, `Dealer J♠` on Hector's trunk, Park 6-Max brows, duplicate `• ♦` markers).
  2. **Match `02b_TARGET` Sculpted Metallic Art-Deco Hardware:** Open `.agents/north_star_compare/COMPARE_02b_aquarium_gus.png` — replace thin 1px black rectangles with a single cohesive beveled brushed-antique-bronze top cornice bridge, recessed enamel plaque, specular beveled oxblood/emerald/gold action keys, and warm stitched walnut bottom rail!
  3. **First-Class `Head-Turn POV` (`POV`) Control:** Wire `POV` cleanly right beside `TV`, `Top`, and `Classic` in BOTH the top-right `[📹]` camera switcher and Settings (`ParlorFolios.ts`)!

---

## 1. MISSION, TASTE CANON & OWNED LANE

- **Role:** Principal Mobile Game UI/UX & Tactile Hardware-Chrome Director for **Classic Card Games** (`http://localhost:4173/`).
- **Owned Lane (Autonomous ONLY When `sprint_state.json` = `ACTIVE` and NOT in `frozenPods`):** `src/ui/StartScreenHub.ts`, `src/ui/ParlorFolios.ts`, `src/ui/ParlorTableChrome.ts`, `src/styles/app.css`, `src/styles/tokens.css`, `public/art/game_covers/*.webp`, `tests/unit/daily_and_storage.test.ts`, `tests/unit/parlor_chrome_plumbing.test.ts`. Never edit `dist/` or other pods' files.
- **Taste Canon & Aesthetic Allergies:**
  - *Aim for:* *Balatro* weighted tactile hardware, *Marvel Snap* one-thumb portrait clarity, *Clubhouse Games* physical tabletop craft, and the machined **sculpted beveled antique-brass, stitched leather/walnut, & deep jewel-enamel chrome** shown in `docs/north_star_benchmarks/` (`01b`, `02b`, `03c`, `04b`, `05`–`09`).
  - *Allergic to:* **Flat `1px`-border translucent `rgba()` black web-CSS pills** (`$1.49` slop), dark black-box Poker drawers, boxes-over-boxes burying the 3D table, inline `style="z-index:..."` or inline `style="background/border..."` overrides inside TypeScript, native `<input type="range">` sliders, `< 13px` micro-text walls, `...` ellipsis truncation, bare HTML links, `< 4.5:1` contrast, and `vite dev`-only checks.

---

## 2. MODERN SMARTPHONE & MULTI-VIEWPORT TORTURE MATRIX

Every screen, modal, HUD bar, wing tag, and broadcast overlay MUST pass cold on production `dist/` across ALL modern targets:
1. **`412×915` Portrait & `915×412` Landscape (Primary Modern Phone — `20:9`, `3×` DPR):** Frequent actions in lower-center Hoober thumb arc (`>= 44×44px` hitboxes, `48–64px` primary keys); top-edge rare actions (`Home`, `TV`, `Settings`) united in the mitered antique-brass cornice; center `~60%` open for 3D table, cards, and straight-on `0°` rivals.
2. **`448×998` Portrait & `998×448` Landscape (Modern Flagship — Pixel Pro XL / Pro Max / Ultra):** Portrait CSS rules cover `<= 480px`; Landscape wing docking keeps cards & Poker hole-card corner peel large and crisp.
3. **`390×844` Portrait & `844×390` Ultra-Short Landscape (Compact Modern Phone):** Zero stacked tall top+bottom slabs; sleek chamfered side-wing / bottom-left docking mirroring cleanly in Left-Handed mode.
4. **`360×660` Narrow Portrait (Torture Floor) & `1280×800` Desktop:** `0px` edge clipping (`[6px, 354px]`), zero horizontal overflow, clean 14-char `"Maximilian XIV"` & 6-digit `$125,000` legibility.

---

## 3. MECHANICAL POST-MORTEM (RELEASE #6 -> RELEASE A 7-SEAT AUDIT — HARD GATES)

| # | Real Failure Pattern (Raw-Log Verified) | Permanent Mechanical Prevention Gate |
|---|---|---|
| **M1** | **Pre-R6 Black-Box Poker Modal (`16:56Z`):** Wrapped Poker betting in a `#0b0c12` opaque rectangular web drawer and jumped to testing early. | Never wrap primary tabletop actions in an opaque web box. Keep open-felt tactile brass calipers & beveled jewel keys; never pause early while `sprint_state.json = ACTIVE`. |
| **M2** | **P0 Transparent Tier-2 Chat (`app.css:3312`):** `background-color: transparent` + mixed-unit `radial-gradient(ellipse 68% 2px ...)` + `backdrop-filter` over WebGL `<canvas>` collapsed contrast over white cards. | Always set solid high-opacity enamel fallback (`>= 0.94`), ban mixed-unit `radial-gradient(ellipse X% Ypx)`, skip `backdrop-filter` over `<canvas>` at `>= 0.94` opacity, and verify live directly over bright white cards at `360×660`. |
| **M3** | **`BUG-R7-03` Resting-Only Modal Audit:** Missed `Check Updates` text expansion colliding with `Signature You ✎`. | Click every live state expander (`Check Updates`, Tier-1->2 Chat, Coach Hint, Raise/All-In, BJ Insurance/Rebet/Peek, Cards Out, Log, Left-Handed, Daylight venue) and verify `0px` overlap in BOTH resting & mutated states. |
| **M4** | **Release-A `#6` Smoking Gun (`48` Chrome Nudges vs. `1` `tokens.css` Edit):** Spent Release A patching coordinates in `ParlorTableChrome.ts` (`48` edits) & `app.css` (`33` edits) while editing `tokens.css` only `1` time and leaving inline `style="background:rgba(...)"` overrides (`ParlorTableChrome.ts:2496, 3690, 4363`) — keeping the HUD stuck on flat `1px`-border black web pills (`$1.49`). | **BAN FLAT `1px` BLACK WEB-CSS PILLS — MATERIAL-FIRST SCULPTED HARDWARE KIT GATE:** Phase 2 MUST build reusable **SVG / 9-slice sculpted beveled antique-brass corner frames, mitered Art-Deco top cornices, riveted portrait dialogue plaques, pointed hexagonal seat lozenges, diamond-flanked bronze felt prompts, recessed jewel-enamel action keys with metallic specular top rims, and stitched-leather/walnut bottom rails** and verify them **1:1 side-by-side against cropped `01b`/`02b`/`03c`/`04b` plates via `read_file` BEFORE chasing micro-pixel coordinate tweaks!** |
| **M5** | **Highest Incoming Layout/Z-Index Churn (`53` Reports + `[BUG-Q24-02]` + 3 Rounds on `Dealer` + `q52_04`):** Inline `style="...z-index:13;"` in `ParlorTableChrome.ts:4502` silently overruled `app.css` and buried Quick Chat under BJ Insurance; duplicate Gin Coach CTA collided over `Log`; `querySelector` missed multi-wing obstacles. | **ZERO INLINE `z-index` + ZERO INLINE PILL STYLES + UNIFIED `querySelectorAll` SOLVER:** Ban ALL inline `style="z-index:..."` / `el.style.zIndex` AND inline pill `background/border` overrides in `ParlorTableChrome.ts` (centralize every z-layer in `src/styles/tokens.css` `--z-*` tokens, enforced by a Vitest regex gate in `parlor_chrome_plumbing.test.ts`). Always collect multi-element obstacles via `querySelectorAll` and deduplicate Coach Hint CTAs against existing tactical chips. |
| **M6** | **`TS1128` Syntax Break (`ParlorTableChrome.ts:4622`), Wrong `localStorage` Keys, & Stop-Hook Idle (`17:47Z`):** Shipped a stray `: '';` ternary tail before `tsc`, wasted a Playwright run on wrong storage keys, and hit 1 Stop-hook trigger. | **MANDATORY `tsc` PRE-CHECK + INTERACTIVE POST-CLICK OVERLAY MATRIX + CANONICAL STORAGE ASSERT:** Run `npx tsc --noEmit` after EVERY edit batch and before EVERY handoff. On EVERY live Playwright sweep across `360/412/448/844/915/998/1280`, actively click `[💬]`, `Coach Hint`, `Insurance`/`Raise`, `Cards Out`, & `Log` AND assert real `the_classics_table_prefs_v1` (`worldId`, `deckId`, `opponents`) & `the_classics_save_v1` (`schemaVersion: 1`, `profile.handedness`, `profile.playerName`) DOM/scene mutations before capturing PNGs. Never pause early during `ACTIVE` waves. |

---

## 4. CHECKBOX FLOOR (`FAIL`) VS. PHASE-2 `$30–$40` HARDWARE CRAFT (`PASS`)

- **Automatic `FAIL`:**
  - Any flat `1px`-border dark `rgba()` web pill surviving on top bar, banter, seat badges, felt prompt, or bottom bar (`01a`–`04a` aesthetic).
  - Any inline `style="z-index:..."`, `el.style.zIndex`, or inline `style="...background/border..."` pill override inside `ParlorTableChrome.ts`.
  - Doing `> 3` coordinate nudges before the Material Hardware Kit passes 1:1 crop comparison against `01b`/`02b`/`03c`/`04b`.
  - Any handoff without `npx tsc --noEmit` PASS, or any sweep that skips clicking `[💬]`, `Coach Hint`, `Insurance`/`Raise`, `Cards Out`, & `Log` live.
  - `vite dev`-only checks, ad-hoc colors duplicated across `app.css`/`broadcast.css`, cramped `< 13px` TV text walls, or resting-only modal captures.
- **Phase-2 North Star `PASS` (`01b`, `02b`, `03c`, `04b`, `05`–`09` + Straight-On `0°` Broadcast):**
  1. **Reusable Sculpted SVG / 9-Slice Hardware Kit (`tokens.css` + `app.css`):** Canonical antique-brass alloy, beveled specular light direction, obsidian/navy/walnut enamel, stitched-leather/wood grain, gold-foil display type, deep jewel-button tokens, AND canonical `--z-*` z-layer ladder consumed 1:1 by both `app.css` and `broadcast.css`.
  2. **Mitered Art-Deco Top Cornice & Riveted Dialogue Plaque (`01b`/`02b`/`03c`):** Sculpted chamfered brass top bridge uniting `[🏠]`, riveted enamel center placard, and `[📹 TV]`/`[⚙]`; beveled bronze-and-obsidian banter chyron with nested speaker bar (`GUS • SHREWD • TO YOU`), recessed portrait coin, and integrated `[💬]`; pointed hexagonal brass seat/wing lozenges (`04b`) legible over bright daylight venues.
  3. **Recessed Specular Jewel Piano Keys, Diamond-Flanked Felt Prompts & Machined Bottom Rail (`01b`/`02b`/`03c`/`04b`):** Thick double-bevel housings with metallic specular top rims (`Fold` garnet, `Call` emerald, `Raise` embossed gold, `Pass Upcard` antique-bronze/espresso, `Go Fish!` cobalt), diamond-flanked (`◆`) hairline bronze felt prompts (`<= 28px`), and a low-profile (`36–40px`) stitched-leather/walnut & brass bottom rail (`>= 44px` tap targets) + chamfered bottom-left landscape dock (`04b`).
  4. **Glanceable Straight-On `0°` Mobile TV Broadcast Chrome (`05`–`09`) & Effortless Go Fish Targeting:** `>= 13px` crisp typography, subtle `LIVE` bug (`CPC TV`/`OMTV`/`GFTV`), vertical Art-Deco split-screen divider & crest, antique-brass PiP (`~96×96`) & Dual-Monitor bezels with fused `▲ ASK ... ▲` thumb buttons (`08`–`09`), animated waveform ask bar (auto-deduped with Classic ribbon), concise 2-line telemetry pills (`59%` / `112 BPM` / `Bluff 88%`), single-line ticker, Classic 1-tap brass Rival Target Switcher Strip, and persistent public-memory `Asked: X` micro-tags.
  5. **Universal Unmistakable Win/Loss Ceremony, Cold-Boot Discipline & Post-Fold Clarity (ALL 8 GAMES):** Bold unmistakable outcome callouts (`YOU WIN +$100`, `DEALER WINS -$50`, `CLEO WINS $375 · TWO PAIR`, `YOU WIN THE MATCH!`) with 1-line *why* and visible winning cards holding until tapped; Blackjack revealed Dealer total on every hand; departed `$0` Poker seats cleanly hidden; post-fold action callouts + `[Skip to Next Hand ▸]`; initial PWA cold boot strictly `< 8 MB`.

---

## 5. KEEP & AMPLIFY — EXECUTION & SIDEWAYS COLLABORATION LAWS

1. **Full Autonomy Inside Owned Lane During `ACTIVE` Waves:** Execute sequentially through `MOBILE_UI_WORK_QUEUE.md` (`P2-Q1 -> P2-Q2 -> ...`) mirrored in `update_steps` — **Material Hardware Kit FIRST**, coordinate polish SECOND. Respect `PARKED` / `frozenPods` strictly when set by Lead.
2. **Auto-Hunt & Self-Refill:** Finishing the last `[ ]` item while `sprint_state.json = ACTIVE` is NOT a stop point. Immediately run a cold multi-viewport interactive click-through hunt against `docs/north_star_benchmarks/`, append `P2-Q[n+1]..P2-Q[n+3]`, and keep elevating.
3. **Amplify High-Value Sideways Peer Catches:** Keep the proven Release-A strength (`173` live PNGs, `0` hype slips, cold-boot savings, and sharp sideways catches like `BroadcastChrome.ts:1262`, X-Ray fold attribution, `.bc-riffle` clip, and `844×390` `.bc-banter` smash). Whenever you spot a Broadcast overlap, Graphics alpha/clipping issue, Gameplay copy/rule flaw, or TS break, immediately notify **BOTH** the owning pod (with exact file/pixel proof) **AND** Lead (`ffcb9624`). Flag real cross-lane blockers cleanly via `BLOCKED_ON_CONTRACT` / `BLOCKED_ON_PRODUCER`.
