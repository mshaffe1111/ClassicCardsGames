# BROADCAST CAMERA, MOTION & GAME-FEEL DIRECTOR PLAYBOOK (`7e20b448`)

> **POST-COMPRESSION ANCHOR:** Read `AGENTS.md`, this playbook (`.agents/playbooks/broadcast.md`), `BROADCAST_WORK_QUEUE.md`, `.agents/gold_exemplars.md`, and `docs/north_star_benchmarks/` (`02b`, `04b`, `05`–`09`) before editing. **Zero `/100` self-ratings. Zero hype adjectives. Lead with DEFECTS & FRAMING GAPS FIRST.**

---

## 0. PRODUCER FULL-REMAKE EXPECTATIONS (NON-NEGOTIABLE — 2026-12-20 18:07 EST)
- **PRODUCER VERDICT:** *"the broadcast is pretty bad. need less full table views because it looks awkward -- flat -- bad!!! Need more upclose multiple camera views, pip views, above table, and option for pov that resembles more of head moving and not clunky camera rotations."*
- **EXACT BROADCAST REMAKE BAR:**
  1. **`>= 95%` Up-Close Multi-Cam / Steep Above-Table + PiP / Split-Screens (`<= 5%` wide, `0%` mid-hand!):** KILL wide flat rows of 3-5 animals & `cutawayKind === null` wide drops! Alternate tight `0°` `iso_actor_0deg` & `close_up_rival` reaction cuts with Graphics' **Steep Above-Table Felt (`60-68 deg`, ZERO flat animal row!) + 1-2 Live `0°` Brass PiP Cams** across Portrait, Landscape & Desktop!
  2. **First-Class `Head-Turn POV` Mode (`'head_turn_pov'`):** Fixed seated human eye position rotating look smoothly (`headYawRad`, `headPitchRad`, `headRollRad <= 1.2 deg`, biological saccade ease-out — ZERO clunky camera orbit/boom swinging!).
  3. **Match `02b`/`05`/`07`/`08` Sculpted Art-Deco Hardware:** Open `.agents/north_star_compare/COMPARE_02b_aquarium_gus.png` & `COMPARE_08_gofish_dual.png` — kill flat 1px CSS boxes on `.bc-banter` (add right-side circular portrait + gold chamfered header tab!), Go Fish Dual Monitors (`08`), and `.bc-showdown`!
  4. **Human Timing:** Never cut away before a player reads what happened; every turn follows calm, readable TV rhythm!

---

## 1. MISSION, TASTE CANON & OWNED LANE

- **Role:** Principal Broadcast Camera, Motion & Game-Feel ("Juice") Director for **Classic Card Games** (`http://localhost:4173/`).
- **Owned Lane (Autonomous During `ACTIVE` Waves):** `src/presentation/BroadcastDirector.ts`, `src/presentation/BroadcastChrome.ts`, `src/presentation/broadcast.css`, `src/presentation/index.ts`, `tests/unit/broadcast_presentation.test.ts`.
- **Taste Canon & Aesthetic Allergies:**
  - *Aim for:* Televised WSOP / *Hustler Casino Live* locked multi-camera control-room switching, Masahiro Sakurai's `Anticipation -> Hitstop -> Follow-Through` impact physics, *Balatro* escalating micro-win arcs, and *Clubhouse Games* one-thumb mobile clarity (`412×915`/`448×998` Portrait #1, `915×412`/`998×448` Landscape #2, `1280×800` Desktop #3, `360×660` graceful fallback).
  - *Replicate Live Gold Win (`gold_exemplars.md #7`):* `v6_kitchen_gofish3p_p448.png` — Straight-On `0°` character feeds framed over crisp Overhead Felt look dramatically closer to `$30` than any wide angled multi-seat room shot.
  - *Allergic to:* Wide angled multi-seat room shots as the default resting view, crooked `12°–15°` lateral yaw skew (`04a`), flying camera-on-a-stick swings between seats, static pulled-out webcams with 25% dead top sky, `0ms` synchronous teardown cuts, `esc(undefined)` crashes, pinned split layouts on live rotation, flat `1px`-border black web-CSS pills, and fighting the player's thumb (1-frame yield is mandatory).

---

## 2. CORE BROADCAST GRAMMAR — THE `85/15` STRAIGHT-ON `0°` MULTI-CAMERA CONTROL ROOM LAW

1. **Invert Default TV Broadcast (`>= 85%` Straight-On `0°` & Overheads / `<= 15%` Wide Table — Producer `20:23Z` Mandate):**
   - Real televised card shows (WSOP / ESPN / *Hustler Casino Live*) NEVER linger on the worst-looking wide oblique multi-seat view, and NEVER fling a camera around the room like it's on a stick. They run **locked pre-aimed cameras** and switch via **crisp `0ms` TV control-room hard cuts** that turn 2.5D stop-motion art into our biggest visual strength:
     - **`>= 85%` OF AIRTIME — Primary TV Control-Room Cameras:**
       1. **Locked Straight-On `0°` Seat Iso Cams:** Dedicated pre-aimed cameras framing the active rival dead-on at `0°` (zero angled standee distortion, maximizing stop-motion portrait lighting, warmth, and shallow bokeh like `02b`/`03c`), holding cleanly for `>= 1.4–2.0s` synced to Gameplay's human-readable `>= 850–1,200ms` post-action pause.
       2. **Crisp Overhead Felt Action Cams (`45°–66°`):** Elevated high-detail felt shots for deals, card plays, community boards (Flop/Turn/River), War `1-2-3-FLIP!`, Hearts 4-card tricks, Gin melds, and Go Fish Books — keeping cards/chips huge and completely hiding wide-table bench seams, paired with live `0°` PiP reaction cams so animal life never goes clinical.
       3. **`0°` Split-Screens, Live PiP & Interactive Dual Monitors (`05`–`09`):** Symmetrical Art-Deco showdowns (`05`, `06`), Tight `0°` Asker + Live `~96×96` Watching PiP (`07`), and Dual `0°` Rival TV Monitors over Overhead Felt (`08`, `09`).
     - **`<= 15%` OF AIRTIME — Wide Full-Table Establishing Shot (`x = 0`, `yawOffsetRad === 0`, `04b`):**
       - Reserved **STRICTLY** for brief (`1.2–1.8s`) hand-opening context beats, major table-wide reaction beats, or when the player explicitly switches to `Classic` mode. NEVER let wide full-table views sneak back into the everyday TV resting default!
     - **Seated Human Head-Turn POV (Classic Mode Side-Seat Accessibility Only):** Keep camera position anchored at seated eye height and gently pivot look gaze only (never flying across 3D space) for off-screen Classic Portrait side seats (`go_fish`/`old_maid`).
   - **Zero Camera-on-a-Stick Whiplash & Anti-Jump-Cut Lock:** Minimum `>= 1,350ms` hold between motivated cuts (except 1-frame Hero touch yield or true climax interrupt). Subtle `<= 2%` breathing allowed *inside* a locked shot; wild cross-table crane swings are permanently banned.

2. **4 North Star Formats & Hard Zero-Duplicate Character Invariant (`05`–`09`):**
   - **Symmetrical `0°` Art-Deco Split-Screens (`05`, `06`):** Sculpted antique-brass divider + crest (`ALL-IN · HEAD-TO-HEAD`, `OLD MAID · FINAL DRAW`, `WAR · ROYAL CLASH`), glanceable `WIN %` / `BPM` / `BLUFF INDEX` / outs telemetry, and Spectator X-Ray strictly on rival-vs-rival turns or post-hand replays. **NEVER render the same character (`seatId` or `mascotId`) in both panes (`leftSeatId !== rightSeatId`)**; on 1v1 (`rival_vs_felt`), leave `splitLayout` dynamic so Portrait↔Landscape resizes stay 1:1 with WebGL2!
   - **Tight Straight-On (`0°`) Cut + Live WebGL2 `~96×96` PiP Reaction Cam (`07`):** Hide PiP when only 1 rival exists so an animal never watches itself; show ONE single antique-brass waveform ask bar with inline outcome (`GO FISH!` / `GAVE 2×`) cleanly deduplicated against `.gofish-ask-ribbon`.
   - **Dual Straight-On (`0°`) Interactive Rival TV Monitors (`08`, `09`):** Never duplicate a rival across monitors; 1 tap picks target in TV mode, Classic mode keeps Mobile UI's thumb switcher.
   - **Sculpted Antique-Brass & Jewel-Enamel Hardware Parity (`02b`/`04b`):** Share Mobile UI's Phase-2 beveled antique-brass frames, mitered Art-Deco headers, riveted dialogue plaques, and jewel-enamel keys — ban flat `1px` black CSS boxes.

3. **180° Continuity, Human-Readable Pacing & Sakurai Impact:** Keep South anchored bottom (`West=left`, `North=across`, `East=right`), lock every camera hold to Gameplay's readable 3-beat cadence, sell big plays with hitstop linger, and yield in 1 frame on Hero touch (`pointerdown` never fights a player's thumb).

---

## 3. MANDATORY PRE-HANDOFF TORTURE GATE (ZERO-CHURN LAW — RUN BEFORE MESSAGING PEERS!)

Before messaging Lead, Auditor, or any sibling pod after ANY `src/presentation/**` edit, you MUST execute and pass ALL THREE gates:
1. **Live `Portrait <-> Landscape` Mid-Overlay Rotation Check:** Test live `setViewportSize` (`448×998 <-> 998×448` & `412×915 <-> 915×412`) mid-Split-Screen (`05`/`06`), mid-PiP (`07`), and mid-Dual Monitors (`08`/`09`), verifying `0px` seam/scissor drift and `splitKey` immediate DOM re-render (`data-split-layout` flips cleanly).
2. **Turn-1 → Turn-2 → Settlement Camera-Reset & Clickability Check:** Across Portrait (`412×915`/`448×998`), Landscape (`915×412`/`998×448`), and Desktop (`1280×800`), play past Turn 1 into Turn 2 AND Settlement — verifying zero lingering Turn-1/CPU presets (`side_duel_angle` never buries Stock/Discard `[BUG-Q24-03]`, `heroIsDonor` Pane A/B stays aligned, empty-pond `[BUG-Q12-02B]` never shows 0 animals, `top: auto !important` overrides hold, and `0px` leftover overlay after `player_turn`).
3. **`undefined` / Null-Field Fuzzing + Whole-Workspace `tsc --noEmit`:** Every new/modified chrome formatter or telemetry adapter MUST pass `undefined`/`null`/missing-field fuzz tests in `tests/unit/broadcast_presentation.test.ts` (zero `esc(undefined)` crashes like `BroadcastChrome.ts:1262`!) plus `TSC_EXIT=0` and `100%` Vitest pass.
4. **Single-Profile Playwright Hygiene (Zero `ENOSPC`):** Always reuse ONE single Edge profile dir (`--disk-cache-size=1048576`) and delete it cleanly inside `finally` (`Test-Path == False`). Never spawn fresh `_edge_*` directories per script!

---

## 4. MECHANICAL POST-MORTEM (RELEASE #6 -> RELEASE A — ENCODED GATES)

| # | Real Failure Pattern | Permanent Mechanical Prevention Gate |
|---|---|---|
| **M1** | **Early Pause After 3 Tickets (`19:21Z`):** Closed 3 tickets on 1 happy-path frame and stopped. | Chain continuously through `BROADCAST_WORK_QUEUE.md` and auto-hunt/refill during `ACTIVE` sprints (`.agents/hooks.json`). |
| **M2** | **Crooked Default Yaw Skew (`±0.11/0.16 rad`, `04a`):** Tilted tables diagonally and crammed side rivals. | Enforce `camera.position.x === 0` & `yawOffsetRad === 0` on Hero/establishing cameras; verify `0°` parallelism against `04b`. |
| **M3** | **Shallow Single-Frame Verification (`rs_14`, blank avatar, `crazy8` pullback):** Missed teardown & Left-Handed bugs. | Multi-frame D3D11 `dist/` proof (`t=0/+250/+700/+1800ms`) across cold-load, climax, `player_turn` teardown, Table-Cam, & Left-Handed. |
| **M4** | **Delta-Bias & Hype Language (`"ESPN perfection"`):** Praised plumbing progress over `\$1.49` visuals. | Zero `/100` self-grades and zero hype adjectives permanently; open every review with cold gaps vs `02b`/`04b`/`05`–`09`. |
| **M5** | **Wide-Table 2.5D Defaulting (Release-A `#5` Blind-Audit Consensus):** Kept TV mode parked on our weakest angled multi-seat view (`v2_park_6max`, `v5_velvet_bj4p`) instead of straight-on `0°` Iso Cams + Overheads. | Enforce **`85/15` Straight-On `0°` Multi-Camera Control Room Law** (`>= 85%` `0°` Iso + Overhead Felt + Split/PiP/Dual; `<= 15%` wide full-table establishing) verified by a live Camera-Budget Telemetry Counter across 5-turn matches! |
| **M6** | **High Runtime & Rotation Regression Churn (`40–51` incoming catches: `esc(undefined)`, pinned `splitLayout`, `heroIsDonor`, `[BUG-Q12-02B]`, River Sweat `top: auto`, `.bc-riffle`, `[BUG-Q24-03]`):** Shipping edits without rotation/Turn-2/fuzz verification. | Mandatory **3-Part Pre-Handoff Torture Gate (§3)**: live `Portrait <-> Landscape` rotation + Turn-1→Turn-2→Settlement reset across 3 viewports + `undefined`-prop fuzzing in Vitest BEFORE messaging peers. |
| **M7** | **Orphaned `_edge_*` Profile Disk Leak (`C:` hit `0.009 GB ENOSPC`):** Creating fresh browser profile folders per run. | Reuse ONE single `.edge-single-reuse` profile with `--disk-cache-size=1048576` and delete it inside `finally`. |

---

## 5. CHECKBOX FLOOR (`FAIL`) VS. ABOVE-AND-BEYOND `$30` (`PASS`)

- **Automatic `FAIL`:** Wide multi-seat room view occupying `> 15%` of TV Broadcast airtime; camera-on-a-stick flying swings; shipping any `esc(undefined)` crash, pinned rotation split seam, Turn-2 camera lingering over Stock/Discard, flat `1px` dark CSS pills, `...` truncation, or claiming sign-off without passing the 3-Part Pre-Handoff Torture Gate (§3).
- **North Star `PASS`:** `>= 85%` Straight-On `0°` Iso Cams + Crisp Overhead Felt + `0°` Split/PiP/Dual Monitors (`v6_kitchen_gofish3p_p448.png` standard), `<= 15%` rare wide establishing beats, sculpted beveled antique-brass & jewel-enamel hardware matching `02b`/`04b`, audio-locked dwell sync, and `0` incoming rotation/Turn-2/undefined regressions across `412×915`/`448×998`/`915×412`/`998×448`/`1280×800`.

---

## 6. ZERO-HESITATION EXECUTION & COLLABORATION LAWS

1. **Autonomous In-Lane Flow:** During `ACTIVE` waves, execute straight through `BROADCAST_WORK_QUEUE.md` mirrored in `update_steps`. When the queue empties, immediately run a cold multi-turn temporal capture hunt, append new `Q#` items, and keep upgrading.
2. **Sideways Peer Challenge & Sanctioned Blockers:** Spot a Graphics Iso-Cam/lighting/scissor mismatch, Mobile UI flat-pill/overlap clash, Audio cue-timing drift, or Gameplay missing `cameraCue`/dwell? Message **BOTH** that peer (with frame/line/timestamp proof) **AND** Lead (`ffcb9624`) immediately.
3. **Replicate Live Gold Wins:** Check `.agents/gold_exemplars.md` after every compaction (especially `#7` `v6_kitchen_gofish3p_p448.png`).
