# Classic Card Games — Graphics & Broadcast Director Handoff (`v1.0`)

This document is the canonical integration reference for the **TV Broadcast Game Director**, **Poker / Blackjack Expansion**, and **Live Stage Choreography** consuming the WebGL2/Three.js Graphics Engine (`src/scene/**`).

---

## 1. Entry Points & Imports

- **TypeScript Barrel:** Import all shared types, constants, and pure helpers from `src/scene/index.ts` (backed by `src/scene/DirectorVisualContract.ts` and `src/scene/props/PokerBlackjackPropsRig.ts`).
- **Live Runtime Handle:**
  - From code holding a `TableStage` / `ParlorTableStage` instance: `const director = tableStage.getDirectorApi();`
  - From browser automation / broadcast overlay scripts: `window.__CLASSICS_DIRECTOR__` (attached automatically during `ParlorTableStage.init()` and cleared cleanly on `dispose()`).

```ts
import {
  DIRECTOR_GAMEPLAY_BEAT_TYPES,
  DIRECTOR_SHOT_PRESETS,
  type DirectorVisualApi,
  type DirectorGameplayBeat,
  type PokerBlackjackVisualState,
} from '../scene';
```

---

## 2. Broadcast Camera Choreography (`setShot` / `releaseCamera` / `getShotState`)

`ParlorTableStage` runs critically damped camera interpolation across all 6 living worlds and 3 viewports (`1280×800`, `390×844` Portrait, `844×390` Landscape).

### Supported `DirectorShotPreset` Values
| Preset | Base Camera Mode | Default Pitch / Zoom | Typical Broadcast Beat |
| --- | --- | --- | --- |
| `'establishing'` | `eye_level` | `+0.04 rad` / `1.14×` | Match opening, venue reveal |
| `'seated'` | `seated` | `-0.06 rad` / `0.94×` | Standard human-eye parlor table framing |
| `'close_up_rival'` | `seated` | `-0.09 rad` / `0.72×` | Reaction close-up aimed at `focusSeatOrId` eye-level anchor |
| `'showdown_overhead'` | `topdown` | `+0.34 rad` / `0.92×` | End-of-hand overhead meld / poker board showdown |
| `'table_focus'` | `eye_level` | `+0.14 rad` / `0.84×` | Gin Knock, War tie cascade, center pot focus |
| `'dramatic_low'` | `seated` | `-0.15 rad` / `0.82×` | Queen of Spades drop, Shoot the Moon, All-In call |
| `'orbit'` | `eye_level` | `+0.02 rad` / `1.04×` | Slow continuous sinusoidal broadcast sweep (`±0.22 rad`) |

### Control & Safety Guarantees
- **Auto-Release:** Supply `holdMs` (e.g., `1600`) to automatically glide back to the player's camera after the beat finishes, or call `director.releaseCamera(blendMs)`.
- **Player Priority:** If the player initiates a manual canvas drag-orbit, `isDirectorOwned` immediately yields back to the player so controls never fight the human.
- **Seat Aiming:** Pass `focusSeatOrId` as a `playerId`, `mascotId`, classic compass (`'north' | 'west' | 'east'`), or 6-Max seat key (`'west_near' | 'west_far' | 'east_far' | 'east_near' | 'north_west' | 'north_east'`) — resolved live against `getSeatAnchors()`.

---

## 3. Rival Acting, Expressions, Actions, Gaze & Old Maid Hover Tells

All 10 V3 stop-motion rivals (`mochi` Hank, `barnaby` Gus, `vesper` Cleo, `pip` Glimmer, `aldous` Shelldon, `bramwell` Hector, `rocco` Jinx, `clover` Sunny, `peacock` Beau, `chameleon` Camille) ship complete un-stitched `2×2` atlases (`expr_core_2x2.webp`, `expr_react_2x2.webp`, `actions_core_2x2.webp`) plus dedicated `3/4` side-chair plates (`west_3q.webp`, `west_grip_cap.webp`, `west_3q_blink_eyes.webp`).

### Expression & Action Atlas Quadrant Map
- **`triggerRivalExpression(seatOrId, expressionKey, durationMs?)`**
  - `expr_core_2x2.webp`: `'idle'` `(0,0)`, `'blink'` `(1,0)`, `'gaze_hand'` `(0,1)`, `'gaze_table'` `(1,1)`
  - `expr_react_2x2.webp`: `'tell_signature'` `(0,0)`, `'smug_win'` `(1,0)`, `'busted_groan'` `(0,1)`, `'shock_jolt'` `(1,1)`
  - Automatically pairs atlas swaps on North/rear seats with synchronized anatomical head/torso acting so West/East `3/4` side seats react vividly too.
- **`triggerRivalAction(seatOrId, actionKey, durationMs?)`**
  - `actions_core_2x2.webp`: `'reach_draw'` `(0,0)`, `'toss_play'` `(1,0)`, `'poker_peek'` `(0,1)`, `'poker_check'` `(1,1)`
  - Automatically suppresses that slot's Layer-3 static grip cap during the stop-motion arm burst (zero severed-paw duplication) and restores the 3-Layer Paw Sandwich cleanly afterward.
- **`setRivalGaze(seatOrId, target)`** — `'player' | 'hand' | 'table' | 'pot' | null`.
- **`triggerOldMaidHoverTell(playerIdOrMascot, isQueenCard, intensity?, slotNormX?)`**
  - Honest rivals (`canBluffAtMaster === false`): sharp eye-dart directly onto `slotNormX`, shoulder/ear tension, and `'tell_signature'` when hovering `Q♠`.
  - Master bluffers (`vesper`, `rocco`, `peacock`, `chameleon`): cool decoy look-away / `'smug_win'` when hovering `Q♠`, and subtle decoy twitch on safe cards when `intensity >= 0.45`.
- **`getSeatAnchors()`** — returns live world-space `eyeWorldPos`, `cardFanWorldPos`, `mascotId`, `playerId`, `compass`, `seat6Max`, and `rotY` for every seated rival.

---

## 4. Shared 13 Gameplay Beats (`dispatchBeat`)

`director.dispatchBeat(beat)` maps the 13 locked `DirectorGameplayBeatType` cues deterministically (via `resolveDirectorBeatPlan`) into synchronized card animations, rival expressions/actions, damped venue atmosphere swells, and optional camera cues (`allowCameraCue: true`):

| Beat Type | Visual Choreography |
| --- | --- |
| `'rival_draw'` | `reach_draw` arm action burst + gaze `'table'` |
| `'rival_play'` | `toss_play` arm action burst + gaze `'table'` |
| `'old_maid_hover_tell'` | `triggerOldMaidHoverTell(...)` + subtle tension vignette when `isQueenCard` |
| `'big_score_or_book'` | `'smug_win'` + warm hearth/sunbeam/caustic glow swell |
| `'caught_old_maid'` | `'shock_jolt'` + dramatic vignette & rain swell (opt. `close_up_rival`) |
| `'hearts_queen_drop'` | `'shock_jolt'` + `'toss_play'` + heavy chiaroscuro spotlight & mood spike (opt. `dramatic_low`) |
| `'gin_knock'` | `'smug_win'` + `'poker_check'` knuckle-tap + warm spotlight focus (opt. `table_focus`) |
| `'undercut'` | `'busted_groan'` + dramatic spotlight & hearth flare (opt. `close_up_rival`) |
| `'shoot_the_moon'` | `'shock_jolt'` + max theatrical venue swell across all shaders (opt. `dramatic_low`) |
| `'hand_showdown_start'` | Gaze `'table'` + centered spotlight clarity (opt. `showdown_overhead`) |
| `'hand_deal_shuffle'` | Physical `0.55s` 3D riffle-shuffle & cut at center stock (0 extra draw calls) |
| `'match_win'` | Celebratory `'smug_win'` + warm venue glow bloom |
| `'match_bust'` | `'busted_groan'` + cool rain/vignette dramatic shadow |

---

## 5. Zero-Draw-Call Damped Atmosphere Mood (`setAtmosphereMood` / `resetAtmosphereMood`)

`setAtmosphereMood({ hearthFlare, rainIntensity, causticPulse, spotlightFocus, sunbeamWarmth, tensionVignette, durationMs })` smoothly damps existing shader uniforms and Three.js lights inside:
- `ParkBenchLivingWorld` (`uSunbeamWarmth`, `uTensionVignette`)
- `IndoorLivingWorld` (`uMoodA = (hearthFlare, rainIntensity, causticPulse, sunbeamWarmth)`, `uMoodB = (spotlightFocus, tensionVignette)`) across Kitchen, Aquarium, Conservatory Hearth, Pullman Express Rain, and Velvet Club
- `ParlorTableStage` existing lights (`hemiLight`, `keyDirLight`, `tablePoolSpotLight`, `venueAccentLight`)

**Draw-call impact:** strictly **`+0` draw calls**.

---

## 6. Turnkey 3D Poker & Blackjack Props, Card Shaders & Shoe (`syncPokerBlackjackVisuals`)

### 6-Max Seat Keys
Both canonical `SeatCompass6Max` (`'south' | 'west_near' | 'west_far' | 'north' | 'east_far' | 'east_near'`) and shorthand aliases (`'west' | 'north_west' | 'north_east' | 'east'`) are accepted everywhere via `normalizePokerSeatKey()`.

### Subsystems Wired to `syncPokerBlackjackVisuals(state)`
1. **1-Draw Instanced 3D Clay Chips (`PokerBlackjackPropsRig`):**
   - Single `InstancedMesh` (`MAX_CLAY_CHIP_INSTANCES = 256`), 5 Monte Carlo denominations (`$1` Ivory/Blue, `$5` Crimson/White, `$25` Emerald/Gold, `$100` Obsidian/Gold, `$500` Royal Violet/Silver) driven by per-instance `aChipDenom` in 1 draw call.
   - Lazy-loads `public/models/clay_chips.glb` (normalized to `r = 19.5mm, h = 3.4mm`) with instant beveled procedural cylinder fallback.
   - Deterministic `<= 1.15mm` organic stack micro-jitter across Main Pot, Side Pots, 6-seat stacks & bet splashes, and Blackjack South 1–4 split bet lanes.
2. **Physical Brass-and-Ivory Pucks:** `D`, `SB`, and `BB` discs with smooth damped travel between seats anchored to `TableRegistry`'s `dealerPuckPos`.
3. **Blackjack Multi-Deck Shoe & Discard Tray (`public/models/blackjack_shoe.glb`, `46.1 KB`, lazy-loaded):**
   - Named sub-meshes driven live from `blackjackShoe`:
     - `shoe_body` + `shoe_brass_roller`
     - `shoe_card_wedge` (scales along local `Z` with `remainingCards / totalCards`)
     - `discard_tray` + `discard_stack` (rises along local `Y` with `1 - remainingRatio`)
     - `cut_card_marker` (canary-yellow plastic card tracking `cutCardDepthCards / totalCards`)
   - When `dealerPeekingHoleCard === true`, triggers North dealer `'poker_peek'` stop-motion action, subtle brass roller glint, and live corner-squeeze bend on the dealer's face-down hole card!
4. **3D Hole-Card Corner-Squeeze Vertex Bend (`setHoleCardSqueeze(cardId, amount01)`):**
   - Per-instance `aCornerSqueeze` (`0..1`) curls the player's bottom-right corner smoothly up to `~78°` along a concentric-ring subdivided rounded card mesh, automatically handling both face-down table cards (`rotZ = π`) and face-up hand cards so the 4-corner mini-index peels cleanly into view.
5. **Blackjack 1–4 South Split Lanes, `90°` Double-Down Card & Insurance Rail:**
   - `blackjackSplitHands` fans 1–4 South hands cleanly across the felt, rotating any card matching `doubleDownCardId` (or `isDoubleDownCard: true`) by `90°` (`Math.PI * 0.5`).
   - `blackjackInsuranceActive: true` reveals the animated golden crescent Insurance rail marker (`0` draws when false).
6. **Physical `0.55s` 3D Riffle-Shuffle & Cut (`triggerRiffleShuffleCut(550)`):**
   - Runs 2-half split (`0..0.28`), alternating spring-arch riffle interleave (`0.28..0.68`), square-up (`0.68..0.82`), and crisp top-half cut (`0.82..1.0`) directly inside `CardInstancedPool` (`+0` extra draw calls).
7. **Go Fish Pond Draw Emphasis:**
   - `triggerCardFlight(..., from = 'pond')` / `triggerCardFlightSpec({ from: 'pond' })` executes a heightened `+62mm` arched upward peek & specular pitch tilt off the center Pond stock before sweeping to the drawing seat.

---

## 7. Performance & Shader Invariants

- **Standard 6 Classic Games (`mode: 'inactive'`):** `PokerBlackjackPropsRig.root.visible === false` -> strictly **`0` extra draw calls**, preserving the `<= 19` WebGL draw-call budget across all 6 living worlds.
- **SW Precache Discipline:** `public/models/blackjack_shoe.glb` and `public/models/clay_chips.glb` are lazy-loaded via runtime `CacheFirst` (NOT precached in `vite.config.ts`), keeping SW precache strictly `<= 7.50 MB`.
- **GLSL Discipline:** Zero inverted `smoothstep(hi, lo, x)` anywhere in `src/scene/**/*.ts` (enforced by automated unit test in `tests/unit/living_world_director_and_props.test.ts`).
