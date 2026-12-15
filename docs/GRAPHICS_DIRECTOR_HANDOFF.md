# Classic Card Games — Graphics & Broadcast Director Handoff (`v2.0`)

This document is the canonical integration reference for the **Mobile-First TV Broadcast Presentation Director**, **Poker / Blackjack Expansion**, and **Live Card-Theater Stage Choreography** consuming the WebGL2/Three.js Graphics Engine (`src/scene/**`).

**Design Priority:** `#1` Mobile Portrait (`390×844` / `360×660`) → `#2` Mobile Landscape (`844×390`) → `#3` Desktop (`1280×800`+).

---

## 1. Entry Points, Imports & Locked Touch Constants

- **TypeScript Barrel:** Import all shared types, constants, and pure helpers from `src/scene/index.ts` (backed by `src/scene/DirectorVisualContract.ts`, `src/scene/TableStage.ts`, and `src/scene/props/PokerBlackjackPropsRig.ts`).
- **Live Runtime Handle (`version: '2.0'`):**
  - From code holding a `TableStage` / `ParlorTableStage` instance: `const director = tableStage.getDirectorApi();` (all 16 v2.0 methods are also exposed directly on the `TableStage` interface).
  - From browser automation / broadcast overlay scripts: `window.__CLASSICS_DIRECTOR__` (attached automatically during `ParlorTableStage.init()` and cleared cleanly on `dispose()`).

```ts
import {
  DIRECTOR_GAMEPLAY_BEAT_TYPES,
  DIRECTOR_SHOT_PRESETS,
  TABLE_CAM_HOLD_THRESHOLD_MS,
  WAR_PEEL_COMMIT_THRESHOLD,
  OLD_MAID_PULL_PLUCK_PX,
  PILE_SPLAY_HOLD_MS,
  MIN_TOUCH_TARGET_PX,
  type DirectorVisualApi,
  type DirectorGameplayBeat,
  type FeltGhostSlipSpec,
  type LobbySpatialAnchor,
  type LobbySpatialTargetKind,
  type PokerBlackjackVisualState,
} from '../scene';
```

### Locked Mobile-First Touch & Broadcast Ergonomics Constants
| Constant | Value | Meaning |
| --- | --- | --- |
| `TABLE_CAM_HOLD_THRESHOLD_MS` | `220 ms` | Hold duration distinguishing quick tap vs. spring-loaded `Table-Cam` peek |
| `WAR_PEEL_COMMIT_THRESHOLD` | `0.70` | `aCornerSqueeze` peel fraction committing the 4th deciding War flip |
| `OLD_MAID_PULL_PLUCK_PX` | `36 px` | Upward/outward pull threshold plucking a card out of a rival's fan |
| `PILE_SPLAY_HOLD_MS` | `180 ms` | Hold duration activating `setPileSplayInspect(stackId)` radial felt splay |
| `MIN_TOUCH_TARGET_PX` | `48 px` | Minimum mobile touch target size across all interactive controls |

---

## 2. Broadcast Camera Choreography (`setShot` / `releaseCamera` / `getShotState`)

`ParlorTableStage` runs critically damped camera interpolation across all 6 living worlds and 3 viewport classes:
- **Portrait:** `aspect < 0.85` (e.g., `390×844`, `360×660`)
- **Mobile Landscape:** `width > height && height <= 500` (e.g., `844×390`)
- **Desktop:** all other viewports (e.g., `1280×800`, `1440×900`)

### All 12 Supported `DirectorShotPreset` Values
| Preset | Class / Base | Default Framing & Broadcast Beat |
| --- | --- | --- |
| `'establishing'` | `eye_level` | `+0.04 rad` / `1.14×` — Match opening, venue reveal |
| `'seated'` | `seated` | `-0.06 rad` / `0.94×` — Standard human-eye parlor table framing |
| `'close_up_rival'` | `seated` | `-0.09 rad` / `≥ 0.78×` — Broadcast portrait reaction close-up on `focusSeatOrId` |
| `'showdown_overhead'` | `eye_level` | High-3/4 (`+0.12..0.21 rad` / `≥ 1.12×`) — Keeps North crest visible with full table |
| `'table_focus'` | `eye_level` | `+0.14 rad` / `0.84×` — Gin Knock, War tie cascade, center pot focus |
| `'dramatic_low'` | `seated` | `-0.15 rad` / `0.82×` — Queen of Spades drop, Shoot the Moon, All-In call |
| `'orbit'` | `eye_level` | `+0.02 rad` / `1.04×` — Continuous sinusoidal broadcast sweep (`±0.22 rad`) |
| `'eyes_over_cards'` | **v2.0 Direct Optics** | Sharp 1:1 rival eyes over live 3D card fan across Portrait / Landscape / Desktop |
| `'table_cam'` | **v2.0 Direct Optics** | `~68–69°` boom-crane overhead (`> 58°` upper torso feather + `-180px` hand dive + felt bloom) |
| `'macro_felt'` | **v2.0 Direct Optics** | Low `~10–14°` felt-skimmer macro for War slams, hole-card squeezes & chip splashes |
| `'cold_open'` | **v2.0 Direct Optics** | Skippable `2.2s` world-tailored vertical Portrait / Landscape establishing glide |
| `'whip_pan_chain'` | **v2.0 Direct Optics** | Safe lateral truck (`±0.28m`) + strict 2.5D yaw clamp (`≤ ±14°` W/E, `≤ ±16°` N) |

### v2.0 Viewport-Aware Optics Table (`solveDirectorPresetOptics`)
| Preset | Portrait (`aspect < 0.85`) | Mobile Landscape (`w > h && h <= 500`) | Desktop |
| --- | --- | --- | --- |
| **`eyes_over_cards`** | `vFOV 46°`, `dist 1.84m` from seat anchor, `targetY +0.18m`, `viewOffsetPx +26` | `vFOV 30°`, `dist 1.38m` from seat anchor, `targetY +0.16m`, `viewOffsetPx +6` | `vFOV 29°`, `zoomFactor 0.72` aimed across focus seat's card fan, `viewOffsetPx 0` |
| **`table_cam`** | `vFOV 54°`, `pos (0, 1.46, 0.56)`, `target (0, 0, 0.02)`, `viewOffsetPx 0` (~80%+ tabletop fill) | `vFOV 40°`, `pos (0, 1.12, 0.44)`, `target (0, 0, 0)`, `viewOffsetPx 0` | `vFOV 42°`, `pos (0, 1.48, 0.56)`, `target (0, 0, 0)`, `viewOffsetPx 0` |
| **`macro_felt`** | `vFOV 52°`, `pos (0, 0.16, 0.62)`, `target (0, 0.04, -0.02)`, `viewOffsetPx 0` | `vFOV 32°`, `pos (0, 0.14, 0.66)`, `target (0, 0.03, -0.02)`, `viewOffsetPx 0` | `vFOV 32°`, `pos (0, 0.14, 0.66)`, `target (0, 0.03, -0.02)`, `viewOffsetPx 0` |
| **`whip_pan_chain`** | Lateral truck `±0.28m` (W/E), yaw strictly clamped `≤ ±0.244 rad` (`±14°`) W/E & `≤ ±0.279 rad` (`±16°`) N | Same safe truck + strict 2.5D yaw cone | Same safe truck + strict 2.5D yaw cone |
| **`cold_open`** | `2.2s` vertical crane track tailored per canonical world (`park_bench`, `velvet_club`, `pullman_express`, `kitchen_morning`, `aquarium_slate`, `conservatory_hearth`) | `2.2s` sweeping venue establishing track | `2.2s` sweeping venue establishing track |

### v2.0 Camera, Rotation & Feel Methods
- **`setTableCamActive(active, locked?, blendMs?)` / `isTableCamActive()` / `isTableCamLocked()`:**
  - Blends into `table_cam`, smoothly dips player foreground hand `-180px` south (`cardPool.setForegroundHandDipPx(-180)`), activates subtle center-table `setFeltTacticalBloom(true)`, flattens card optical tilt, and triggers `partnerManager.setOverheadPitchFeather(0..1)` whenever live camera pitch exceeds `58°` — smoothly fading the entire bust plate cleanly down to `0.0` at `amount01 >= 0.85` (zero half-chopped side faces/ears poking into screen edges!) while keeping live 3D Layer-2 opponent card-fan arcs framing the tabletop cleanly!
  - When `locked === true`, casual canvas orbit drags will NOT override `table_cam` until unlocked via `setTableCamActive(false)` or `releaseCamera()`.
- **`triggerVenueColdOpen(worldId?, onComplete?)` / `cancelVenueColdOpen()`:**
  - Runs a `2.2s` cubic-eased world-tailored establishing camera track (`solveVenueColdOpenTrack`).
  - Cancels immediately on **any `pointerdown` or `touchstart`** on the canvas (or resize / `cancelVenueColdOpen()`) and invokes `onComplete` cleanly **once**.
- **`triggerCameraMicroJolt(px = 4, ms = 110)`:** Damped vertical + subtle horizontal camera-body micro-jolt for `Q♠` slams, War flips, and Gin Knocks.
- **`setRivalTurnHandDip(active)`:** Smoothly dips player foreground hand `-28px` (Portrait) / `-22px` (Landscape) during rival turns so default eye-level felt stays open without toggling `Table-Cam`.
- **`setFeltTacticalBloom(active)`:** Zero-draw-call warm/emerald center-baize highlight uniform (`uFeltTacticalBloom`) on `MasterPlayfieldPBR`.
- **`triggerTabletopSlamImpulse(intensity01)`:** `<= 1.5mm` damped vertical shiver (`0.24s`) on the tabletop root and props during big slams/knocks.
- **Zero-Glitch Mid-Hand `Portrait ↔ Landscape` Live Rotation:** On resize / orientation flip, `ParlorTableStage` immediately cancels any in-flight `cold_open`, `whip_pan_chain`, or `cameraMicroJolt`, preserves `tableCamActive` / `tableCamLocked`, snaps the recomputed `CameraPose` within 1 frame (`0ms` stale offset), refreshes Portrait/Landscape seat anchors & hand dip, and preserves `CardAtlasComposer` foreground hand slots intact!

---

## 3. Rival Acting, 8 Actions, Thinking Fidgets, Bystanders & Species Signatures

All 10 V3 stop-motion rivals (`mochi` Hank, `barnaby` Gus, `vesper` Cleo, `pip` Glimmer, `aldous` Shelldon, `bramwell` Hector, `rocco` Jinx, `clover` Sunny, `peacock` Beau, `chameleon` Camille) ship cohesive `2×2` atlases (`expr_core_2x2.webp`, `expr_react_2x2.webp`, `actions_core_2x2.webp`, AND `actions_drama_2x2.webp` across all `10/10` rivals with `status: 'game_ready'` in `roster_manifest.json` and automatic graceful fallback to `expr_react_2x2.webp` while loading/offline).

### Expression & All 8 Action Atlas Quadrant Maps
- **`triggerRivalExpression(seatOrId, expressionKey, durationMs?)`**
  - `expr_core_2x2.webp`: `'idle'` `(0,0)`, `'blink'` `(1,0)`, `'gaze_hand'` `(0,1)`, `'gaze_table'` `(1,1)`
  - `expr_react_2x2.webp`: `'tell_signature'` `(0,0)`, `'smug_win'` `(1,0)`, `'busted_groan'` `(0,1)`, `'shock_jolt'` `(1,1)`
- **`triggerRivalAction(seatOrId, actionKey, durationMs?)`** (ALL 8 `DirectorActionKey` values wired!)
  - `actions_core_2x2.webp`: `'reach_draw'` `(0,0)`, `'toss_play'` `(1,0)`, `'poker_peek'` `(0,1)`, `'poker_check'` `(1,1)`
  - `actions_drama_2x2.webp` (auto-falls back cleanly to `expr_react_2x2.webp` if unavailable): `'poker_bet'` `(0,0)`, `'poker_fold'` `(1,0)`, `'tense_clutch'` `(0,1)`, `'win_cheer'` `(1,1)`
- **`setRivalGaze(seatOrId, target)`** — `'player' | 'hand' | 'table' | 'pot' | null`.
- **`setRivalThinkingFidget(seatOrId, intensity01, falsePull?)`:**
  - Drives live per-card 3D fidget inside the rival's Layer-2 Paw Sandwich synced with subtle head/gaze micro-shifts: `+8mm` gentle card fidget (`falsePull = false`) or `+16mm` hold-and-tuck **False Pull** (`falsePull = true`).
- **`triggerBystanderReaction(seatOrId, expr, delayMs?, durationMs?)`:**
  - Schedules staggered multi-seat bystander reactions with tracked timers cleaned up automatically on `clearSlots()` and `dispose()`.
- **Species Signatures (Zero Extra Draw Calls):**
  - **Beau (`peacock`):** Wide showboat fan spread multiplier (`1.18×`) on confident / win beats (`smug_win`, `win_cheer`, `confident`).
  - **Gus (`barnaby`):** Crooked uneven fan sag (`shiftY -0.016m`, `spreadMult 1.08×`, `sagTiltRad 0.16`) on groan / bust beats.
  - **Shelldon (`aldous`):** Shell-tuck vertical sink (`y -0.015m`) on shock / groan / danger beats.
  - **Camille (`chameleon`):** Live `uChameleonMoodTint` shader hue modulation (scoped strictly to Camille's atlas slot) on pressure / tell / shock / smug beats.
  - **Hank (`mochi`):** Stubborn forward lean (`+0.020m` along facing normal) on confident / `poker_check` beats.
- **Mobile Portrait Micro-Polish:** Default Portrait 3P/4P camera pulls tighter & higher (`fov 65, pos (0, 1.34, 2.62), target (0, -0.22, -0.04), viewOffsetPx +62` -> ~16–18% top headroom) while `getSeatScreenProjections()` reserves North's center ear band `[0.31..0.69]` and separates West (`<= 0.14`) and East (`>= 0.865 + 3px`) nameplates squarely over their own heads with zero ear/cheek collisions.

---

## 4. Vertical-First Card Theater, War Domino Flip, Splays & Baize Watermark

- **Display Easels & Optical Lift (`CardInstancedPool`):**
  - Laid-down Go Fish books, Old Maid pairs, and Gin Rummy melds render with a **`7°` camera-facing Display-Easel tilt** and **`+24mm` horizontal rank-index stepping** (bounded strictly inside `TABLE_COMPARTMENT_BOUNDS`, flattening smoothly in `table_cam`).
  - Face-up center/discard/community tabletop cards carry a crisp **`12°` optical pitch lift** at eye-level, flattening cleanly in overhead `table_cam`.
  - On Mobile Portrait (`aspect < 0.85`), North & South bays arrange laid-down sets in **2-column vertical bays stepped North → South** (flanked by West/East vertical bays) so 8+ sets never squash horizontally on `390px`.
- **Classic War Hero Side-by-Side Duel + 3-Burn Chevron + `aCornerSqueeze` Peel + Domino Spoils Flip:**
  - Active 2-card Classic War duels separate cleanly side-by-side (`x = -0.135m` rival vs `x = +0.135m` player, lifted North to `z = -0.04m` clear of the center prompt line) at **bold `1.26×` hero scale** with `12°` optical lift & grounded contact shadows!
  - Burn cards arrange in a diagonal staggered chevron (`+20mm` Euclidean diagonal step: `16mm X`, `12mm Z`, strictly inside `centerWell`) with upward `aCornerSqueeze` corner-peel support on the player's deciding card.
  - **`triggerWarSpoilsDominoFlip(cards, stolenRoyalIds, durationMs?)`:** Flips burned War spoils in a `2×3` Portrait (or horizontal Landscape) domino cascade (`45ms` stagger per card) with a golden specular glow pulse (`[0.24, 0.18, 0.04]`) on any card whose ID is in `stolenRoyalIds` (`+0` extra draw calls).
- **Blackjack 3–4 Split Portrait `2×2` Grid + Twin Matching Double-Down Chip Stacks:**
  - When Portrait (`aspect < 0.85`) and `blackjackSplitHands.length >= 3`, split lanes arrange in a crisp **`2×2` Portrait grid** (`x = ±0.13m`, `z = +0.05m` & `+0.23m`).
  - Doubled split wagers (`doubleDownCardId` present) render as **twin side-by-side matched-denomination chip stacks** rather than a single mismatched stack.
- **Interactive Splay, Hero Pickup Peel, Ghost Slip & Baize Watermark (`+0` Extra Draw Calls):**
  - **`setPileSplayInspect(stackId | null)`:** Fans the targeted stack (or `'last_trick'` / `'elbow_last_trick'` / meld / book ID) radially `+28mm` directly on the felt; pass `null` to collapse cleanly.
  - **`triggerHeroPickupPeel(card, fromEndpoint, durationMs = 340)`:** `340ms`, `1.35×` tilted hero peel flying toward the camera lens before slotting cleanly into the player's hand.
  - **`triggerFeltGhostSlip(spec)`:** `1.4s` subtle fading felt wake cue inside the existing instanced card pool (`+0` draws, zero leaks).
  - **`setCrazyEightsBaizeWatermark(suit | null)`:** Blends an analytic SDF woven-chalk suit watermark (`'spades' | 'hearts' | 'diamonds' | 'clubs'`) directly into `MasterPlayfieldPBR` via `uBaizeWatermarkSuit` (`+0` draws).

---

## 5. Shared 13 Gameplay Beats (`dispatchBeat`) & Atmosphere Mood

`director.dispatchBeat(beat)` maps all 13 locked `DirectorGameplayBeatType` cues deterministically (via `resolveDirectorBeatPlan`) into synchronized card animations, rival expressions/actions, damped venue atmosphere swells, and optional camera cues (`allowCameraCue: true`).

`setAtmosphereMood({ hearthFlare, rainIntensity, causticPulse, spotlightFocus, sunbeamWarmth, tensionVignette, durationMs })` smoothly damps existing shader uniforms and Three.js lights (`+0` draw calls).

---

## 6. Turnkey 3D Poker & Blackjack Props (`syncPokerBlackjackVisuals`)

- **1-Draw Instanced 3D Clay Chips (`PokerBlackjackPropsRig`):** `MAX_CLAY_CHIP_INSTANCES = 256`, 5 denominations (`$1`, `$5`, `$25`, `$100`, `$500`), lazy-loaded `public/models/clay_chips.glb`, Portrait `2×2` split-bet placement, and twin matched Double-Down columns.
- **Physical Brass-and-Ivory Pucks:** `D`, `SB`, `BB` in 1 instanced draw call (`PokerPucksInstanced`).
- **Blackjack Shoe & Discard Tray (`public/models/blackjack_shoe.glb`, `46.1 KB`, lazy-loaded):** `shoe_body`, `shoe_card_wedge`, `discard_tray`, `discard_stack`, `cut_card_marker`, live dealer peek (`poker_peek` + negative upward `aCornerSqueeze`), and inlaid gold Insurance Arc rail.
- **3D Hole-Card Corner-Squeeze (`setHoleCardSqueeze`) & `0.55s` Riffle-Shuffle (`triggerRiffleShuffleCut`):** Both run inside the existing `CardInstancedPool` (`+0` extra draw calls).

---

## 7. Performance, Draw-Call & Shader Invariants

- **Strict Draw-Call Budgets:** Living Lobby `<= 16`, Classic `<= 19`, Poker `<= 19`, Blackjack `<= 20`; Mobile Portrait Lobby VRAM `<= 39 MB` (`<= 42 MB` ceiling).
- **Zero Multi-Pass Post-Processing:** No bloom/blur render-target passes.
- **SW Precache Discipline:** `public/models/blackjack_shoe.glb` and `public/models/clay_chips.glb` stay lazy-loaded (`CacheFirst`), and decks stream 52 print-grade cards from `atlas_52_hd.webp` (with `vegas_jumbo_1974/atlas_52.webp` precached offline), keeping SW precache strictly `<= 7.50 MB`.
- **GLSL Discipline:** Zero inverted `smoothstep(hi, lo, x)` anywhere in `src/scene/**/*.ts` (enforced by automated unit test in `tests/unit/living_world_director_and_props.test.ts`).

---

## 8. Phase 2 — Second-0 Living Lobby, Collector Tuck Box & Spatial Tap Targets

At Second 0 across Mobile Portrait (`390×844` / `360×660`), Mobile Landscape (`844×390`), and Desktop (`1280×800`+), booting Classic Card Games renders a **live inhabited parlor stage**:

- **Seated Breathing North Rival:** `ParlorTableStage` seats the active lead stop-motion rival (`lobbyPreviewMascotId`, default `'vesper'` Cleo, synced automatically via `applyTheme({ partnerPreviewId })` or `setLobbyPreviewRival(mascotId)`) in `SeatBack_Center` (`worldController.setActiveSeatCount(1)` — zero unoccupied side chairs!) holding a crisp **5-card fanned hand** inside their 3-Layer Paw Sandwich, breathing, blinking, glancing at the player, and subtly thumbing 1 card (`intensity = 0.35`).
- **1-Draw-Call Beveled 3D Collector Tuck Box (`DiegeticLobbyStage`):**
  - Custom 44-triangle beveled cardstock geometry (`0.072m W × 0.022m H × 0.098m D`) resting flush on the lit tabletop at `(0.21, 0.013, 0.05)` (`-0.24 rad` parlor angle) with a soft grounded tabletop contact shadow.
  - Dynamically textured from the active deck's `${deck.plateDir}/tuck_box.webp` via `setDeckPreview(deckId)` using offline-safe CacheStorage hydration (`loadOfflineSafeHtmlImage`) with an instant deck-themed procedural heirloom fallback.
  - Hidden cleanly (`root.visible = false`, `0` draw calls) whenever an active match starts (`setLobbyMode(false)`).
- **Spatial Tap Targets & Director API (`DirectorVisualApi` + `TableStage`):**
  - `setLobbyPreviewRival(mascotId: MascotId): void` — seats the rival in North Lobby seat with a 5-card Paw Sandwich fan and fires a `smug_win` + `gaze_player` welcome beat.
  - `getLobbySpatialAnchors(): LobbySpatialAnchor[]` — projects `'rival'` (`radiusPx >= 60`), `'window_venue'` (`normY` cleanly inside `[0.08..0.52]` above rival clearance), and `'deck_tuck_box'` (`radiusPx >= 48`) into viewport screen coordinates while `isLobbyView === true` (returns `[]` during active matches).
  - `onLobbySpatialTap(cb: ((kind: LobbySpatialTargetKind) => void) | null): void` — dispatches clean non-drag canvas taps (`travel <= 10px`, uncaptured by UI/modals) to `'rival'` (triggers `smug_win` + `gaze_player`), `'deck_tuck_box'` (triggers elastic 260ms tuck-box hop), or `'window_venue'` (triggers subtle warm atmosphere breath pulse).
  - `triggerLobbyDealTransition(gameId: GameId, onComplete?: () => void): void` — executes a silky **`580ms`** cubic-eased Lobby→Seated camera glide synchronized with `DiegeticLobbyStage.triggerDealOpenAnimation(gameId, 460)` + `triggerRiffleShuffleCut(480)` + North rival `reach_draw` lean, invoking `onComplete` cleanly **at most once** (and cancelling safely with zero callbacks on `dispose()`).
