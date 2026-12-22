# STAGE 5 CANDIDATE #4 — 5-PILLAR SUPERSTAR WAVE CANONICAL CONTRACT

> **PRODUCER MANDATE (`6:19–6:24 PM EST`):** *"This is your chance to be the superstar and really change what we're doing... Stay away from circles — stick 100% with chamfered squares/rectangles!"*
> **SINGLE CANONICAL CONTRACT LAW:** Every field name, union value, and method signature below is LOCKED studio-wide so ZERO split-brain IDs or dead ghost methods occur across `src/games/`, `src/scene/`, `src/presentation/`, `src/ui/`, `src/audio/`, and `src/main.ts`.

---

## PILLAR 1 — "CLUTCH MODE" (3D Lighting Shift + 240ms Silence Drop + Slow-Mo Deciding Card & Chip Sweep)
- **Gameplay (`src/games/BroadcastTelemetryContract.ts` -> `TableSceneVisualState`):**
  - `clutchDrama?: { active: boolean; level01: number; reason: 'all_in' | 'river_sweat' | 'bj_double' | 'hearts_moon' | 'war_fourth' | 'gin_knock' | 'old_maid_final2' | 'match_point'; decidingCardId?: string | null; potSweepWinnerSeatId?: string | null } | null;`
- **Graphics (`src/scene/DirectorVisualContract.ts` -> `DirectorVisualApi`):**
  - `setClutchSpotlight?(level01: number): void;` — smoothly dims room perimeter ambient/env lighting up to `-35%` while boosting warm golden overhead felt pool spotlight (`+38%`) and active `0°` rival warm rim light!
  - `triggerSlowMoCardFlip?(cardId: string, holdMs?: number): void;` — lifts deciding card `+26mm` with golden edge rim glow for `450ms`, then snaps onto felt + triggers `triggerCameraMicroJolt(3.5, 130)`!
  - `triggerPotSweepToSeat?(seatId: string): void;` — physically arcs center clay pot chip stack across the baize directly toward `seatId` (South Hero or North/Side Winner) on Result Stage Beat 2!
- **Audio (`src/audio/AudioEngine.ts`):**
  - `setClutchMode?(level01: number): void;` — gently ducks lounge music low-pass (`-4 dB` / `2.4 kHz`) & raises warm bowed upright-bass tension pulse cleanly underneath (`0.0000` leak in Own Music Mode!).
  - `playClutchCardSnap?(): Promise<void>;` — crisp bass-weighted deciding card hover/snap foley (real acoustic foley, ZERO synth!).

## PILLAR 2 — LIVING RIVAL PSYCHOLOGY (Session Tilt / Ice-Cold AI + Exploitable Tells + Post-Hand Tape Breakdown)
- **Gameplay (`src/core/types.ts` / `src/games/BroadcastTelemetryContract.ts`):**
  - On `VisualRivalSeat`:
    - `temperament?: 'calm' | 'tilted' | 'ice_cold';`
    - `temperamentLabel?: string | null;` (`'TILTED'` | `'LOCKED IN'`)
    - `activeVisualTell?: 'ear_perk' | 'shell_duck' | 'hue_shift' | 'slow_fan' | 'sweat_spike' | null;`
  - On `HandOutcomeCeremonySpec`:
    - `tapeBreakdownLine?: string | null;` (max 68 chars, e.g. `"TAPE READ: Gus bluffed 7♣ 2♦ at ♥134!"` or `"TAPE READ: Sunny's ears perked on K♥ K♠!"`)
  - **Real AI Coupling:** `tilted` rivals play noticeably looser/more aggressive (`+18%` bluff/raise/risk bias for next 2 hands); `ice_cold` rivals tighten up (`-15%` bluff fall-rate, sharper traps)!
- **Graphics (`src/scene/DirectorVisualContract.ts`):**
  - `setRivalTemperament?(seatId: string, state: 'calm' | 'tilted' | 'ice_cold'): void;` — subtle physical shader cues on `0°` character plates (`tilted`: warm cheek-flush tint + sharper breathing cadence; `ice_cold`: crisp cool rim-light + dead-still poised focus; `activeVisualTell`: ear-perk lift / shell-duck dip / Vesper subtle chameleon hue shift!).
- **Broadcast (`src/presentation/BroadcastDirector.ts` & `BroadcastChrome.ts`):**
  - Render crisp chamfered micro-badge (`🔥 TILTED` / `❄ LOCKED IN`) cleanly inside the rival's **bottom nameplate footer** (NEVER over their face!), and display `tapeBreakdownLine` cleanly on Result Stage Beat 2–3 (`Plate 13`).

## PILLAR 3 — 8-GAME PUSH-YOUR-LUCK `HOT STREAK (×1.5/×2/×3)` + INSTANT BOUNTIES + 6-VENUE BOSS TROPHIES
- **Gameplay (`src/storage/saveStore.ts` & `BroadcastTelemetryContract.ts`):**
  - On `ClubCareerState`:
    - `hotStreakCount: number;` (consecutive human hand/match wins across ANY of the 8 games; resets to `0` on loss, holds on push)
    - `hotStreakMultiplier: number;` (`1` for `0–1`, `1.5` for `2`, `2` for `3`, `3` for `4+` — multiplies Club Bankroll payouts!)
    - `defeatedVenueBosses: WorldId[];` (beating a venue's reigning animal champion unlocks that venue's brass Club Trophy!)
  - On `HandOutcomeCeremonySpec`:
    - `bountyLabel?: string | null;` (`"KNOCKOUT BOUNTY +$150"`, `"MEMORY SNIPE +$75"`, `"UNDERCUT +$150"`, `"NATURAL 21 BONUS"`, `"CLEAN Q♠ DODGE"`)
    - `hotStreakCount?: number;`
    - `hotStreakMultiplier?: number;`
- **Mobile UI (`src/ui/ParlorTableChrome.ts` & `StartScreenHub.ts`):**
  - Gleaming chamfered antique-brass **`🔥 2× STREAK`** / **`🔥 3× STREAK`** table corner badge whenever `hotStreakMultiplier > 1` (`0px` overlap with cards/monitors!).
  - Display unlocked **6-Venue Club Boss Trophies** cleanly in the Start Screen Club Plaque / Career Folio (`Plate 10`)!
- **Audio (`src/audio/AudioEngine.ts`):**
  - `playHotStreakFanfare?(multiplier: number): Promise<void>;` — escalating real brass/guitar chord stinger when streak hits `1.5×`, `2×`, `3×`!

## PILLAR 4 — SILENT 1-TAP PHYSICAL PLAYER TABLE-EMOTES (ZERO VOICES -> LIVE 3D RIVAL REACTIONS!)
- **Shared Union (`src/core/types.ts`):**
  - `export type PlayerTableEmoteId = 'tap_felt' | 'tip_hat' | 'bluff_stare' | 'chip_riffle';`
- **Mobile UI (`src/ui/ParlorTableChrome.ts`):**
  - Sleek 1-tap chamfered brass **Table Action** button in bottom utility rail opening a tiny 4-icon horizontal brass strip (`Tap Felt`, `Tip Hat`, `Bluff Stare`, `Chip Riffle` — ZERO text clutter, 1-tap auto-dismiss, `1.8s` cooldown).
  - Callback `onTriggerTableEmote?: (emote: PlayerTableEmoteId) => void;` wired straight through `src/main.ts`!
- **Audio (`src/audio/AudioEngine.ts`):**
  - `playPlayerTableEmoteFoley?(emote: PlayerTableEmoteId): Promise<void>;` — crisp physical acoustic foley (`wood_knock` double-tap, subtle cloth/felt brush, tense bass pluck, clay `chip_riffle` — **ZERO spoken/voice audio!**).
- **Graphics (`src/scene/DirectorVisualContract.ts`):**
  - `triggerRivalEmoteReaction?(emote: PlayerTableEmoteId): void;` — immediately triggers species-authentic 3D visual responses across seated rivals (e.g., `bluff_stare` -> Gus sweats/glances down, Cleo smirks narrow-eyed, Hank narrows brow, Sunny perks ears; `tip_hat` -> friendly nods/smiles)!

## PILLAR 5 — 100% CHAMFERED-RECTANGULAR 8-FORMAT `0°` BROADCAST (`Plates 13–20`, ZERO CIRCLES!) + SLOW-MO X-RAY REPLAY + MOMENTUM SPARKLINE
- **Broadcast (`src/presentation/BroadcastDirector.ts` & `BroadcastChrome.ts` & `broadcast.css`):**
  - **ZERO CIRCLES ANYWHERE** — 100% chamfered rectangular riveted antique-brass frames!
  - Wire the 4 brand-new Portrait-First presentation layouts alongside existing Plates `13`–`16`:
    - **Plate 17:** Upgraded `14°` riveted brass Diagonal Slash `0°` Duel + centered hexagonal/chamfered `50/50 LIVE DUEL` badge (Old Maid Final-2 / All-In / Crazy 8s 1v1).
    - **Plate 18v2:** Macro Overhead Table-Cam + **Twin Chamfered-Rectangular** Antique-Brass Corner `0°` Cams (`bc-rect-corner-cams`) for Gin Knock / Go Fish Books / Wild-8 chains.
    - **Plate 19:** Ultra-Low **WSOP Rail-Level / Hole-Cam** (`wsop_rail_holecam` / `chip_rail_macro` — `0` monitor windows! Giant curled Hero hole cards + foreground chips + rim-lit `0°` rival across River/Blackjack Insurance!).
    - **Plate 20:** Asymmetric **RedZone Control-Room Mosaic** (`bc-redzone-mosaic`: `60%` left large `ON AIR` spotlight `0°` cam + `40%` right vertical 3-feed mini reaction stack!) for Shoot-the-Moon Watch, Folded Poker Spectate, and Go Fish hot streaks!
  - **1-Tap `↺ SLOW-MO REPLAY`** button on Result Stage Beat 3 (auto-plays the deciding X-Ray turns in dramatic `1.1s`/step slow-motion revealing hidden hole cards!) + **Crisp SVG Brass Win-Probability Momentum Sparkline** (`28% -> 84% -> 100%`) tucked inside the Result Stage plaque!
- **Graphics (`src/scene/DirectorVisualContract.ts` & `TableStage.ts`):**
  - Add ultra-low `wsop_rail_holecam` optic preset (`Plate 19`: `y=0.38, z=0.92, fov=42` looking across foreground curled cards & chips dead-on `0°` at the active rival!) and support asymmetric scissor rects (`Plate 20` RedZone 1-Big + 3-Side) seamlessly in `setDualMonitorFeeds`!
