---
description: Always-on Studio Operating System, Anti-Idle & Post-Compression Laws, Producer North Star Benchmarks, Visible Roster, and Master Visual/Audio/Broadcast/Card Charter for Classic Card Games.
---

# CLASSIC CARD GAMES — MASTER STUDIO OPERATING SYSTEM (ALWAYS-ON TOP OF MEMORY)

> **HARD SIZE INVARIANT:** Keep this file strictly under **`20,000` bytes** (Antigravity truncates any rule file over `24,000` bytes). Non-negotiable behavioral, anti-idle, and North Star laws stay at the **TOP** so they can NEVER be clipped after context compression.

---

## 1. MECHANICAL ANTI-IDLE, POST-COMPRESSION & "ABOVE AND BEYOND" LAW (ALL PODS)

1. **Runtime-Enforced Safeguards (`.agents/hooks.json` + `.agents/sprint_state.json`):**
   - This workspace runs live Antigravity lifecycle hooks (`SessionStart`, `PreInvocation` post-compression re-anchor on `"type":"CHECKPOINT"`, and `Stop` anti-idle circuit breaker when `sprint_state.json` is `"ACTIVE"`). Never disable, bypass, or work around these hooks.
2. **The Hard 3-Gate Pre-Yield Circuit Breaker & Auto-Hunt Self-Refill Law (Zero Illegal Idle Stops):**
   - During any `ACTIVE` wave, NEVER end a turn without a tool call unless: (a) an active background build/capture/test task will wake you automatically; (b) Producer/Lead set `sprint_state.json` to `"PARKED"` or listed you in `"frozenPods"`; or (c) you are genuinely `BLOCKED_ON_PRODUCER`.
   - **Auto-Hunt & Self-Refill When Queue Empties:** Finishing your assigned list while a sprint is still `ACTIVE` is **NOT** a stopping point (`Stop` hook enforces this automatically!). Immediately inspect the live build cold against `docs/north_star_benchmarks/`, identify what needs the **MOST** improvement next, append `Q[n+1]..Q[n+3]` to your `*QUEUE*.md`, and start improving it right away.
3. **Zero-Hesitation Cross-Pod Fault Escalation & Sanctioned Blockers (Kill Silo Misalignment):**
   - **See a Fault -> Notify Peer AND Lead Immediately:** If ANY pod spots a visual/audio defect, TS break, regression, or sloppy/shortcutting process in *another* AI's work, NEVER stay politely in your own silo — immediately message **BOTH** the owning pod (with exact file/pixel/timestamp proof) **AND** Lead (`ffcb9624`).
   - **Sanctioned Blocker Escalation:** Never fabricate silent workarounds when hitting an ambiguity or missing tool (like skipping Playwright); flag `BLOCKED_ON_CONTRACT` / `BLOCKED_ON_PRODUCER` transparently.
4. **Live Training-While-We-Go (`.agents/gold_exemplars.md`) & Persistent Queue (`*QUEUE*.md`):**
   - Never run a sprint out of chat memory. Maintain your persistent playbook & ordered `*QUEUE*.md` (mirrored in `update_steps`), and check `.agents/gold_exemplars.md` after every compaction (`CHECKPOINT`) to replicate **Producer/Lead-verified Gold Wins** while avoiding pinned Counter-Examples.
   - **Evidence-Anchored Positive Reinforcement (NOT Empty Praise):** Generic `"great job!"` triggers complacency. Reinforce concrete winning artifacts (*"THIS lighting/catch/test is the bar — pin to `gold_exemplars.md` and match it everywhere"*).
5. **"Just Doing the Job" = Automatic FAIL | Zero Self-Ratings | Zero Delta-Bias:**
   - **ZERO `/100` self-ratings permanently** — the Producer does ALL ratings. Ban hype adjectives (`"stunning"`, `"gorgeous"`, `"museum"`, `"masterpiece"`, `"flagship"`, `"jaw dropped"`, `"ESPN perfection"`).
   - **ZERO delta-bias & Zero Proxy-Metric Blindness:** "Better than 3 hours ago", `LOC`, jsdom tests, or `324/324 verify-audio PASS` are NEVER proof of `\$30` craft. Lead every review with **DEFECTS & BENCHMARK GAPS FIRST**, verified cold via live Playwright GPU PNGs (`360×660`, `390×844`, `844×390`, `1280×800`) and direct raw MP3 playback via `read_file`.
6. **Live Self-Correction Loop:** Whenever you miss a defect, ship a regression, go idle, or fall into delta-bias, immediately encode the exact mechanical failure pattern + prevention check into your persistent playbook & `*QUEUE*.md` so it survives compression forever.

---

## 2. PRODUCER NORTH STAR BENCHMARKS & VERTICAL SLICE FIRST

> **PERMANENT BENCHMARK DIRECTORY (OUTSIDE `src/`/`public/`/`dist/` — NEVER DELETE):**
> - **Master Technical Bible:** `docs/north_star_benchmarks/NORTH_STAR_VISUAL_AND_BROADCAST_BIBLE.md`
> - **All 14 Permanent Plates (OPEN VIA `read_file` ON TURN 1 OF ANY WAVE OR AFTER COMPRESSION):**
>   - `01a_park_hector_BEFORE.jpg` -> `01b_park_hector_TARGET.jpg` (Park + Hector: deep beveled cedar grain, sunlit water shimmer, mossy stone balustrade, crisp backlit fur, `3mm` contact AO, curled hole-card corner, beveled antique-brass/enamel HUD)
>   - `02a_aquarium_gus_BEFORE.jpg` -> `02b_aquarium_gus_TARGET.jpg` (Aquarium + Gus — top gap showcase: riveted Nautilus columns/pipes + warm bulkhead ship lanterns, sculpted oak-iron chair, gold-filigree marine baize, crisp denim weave, backlit translucent ears)
>   - `03a_pullman_cleo_BEFORE.jpg` -> `03b_pullman_cleo_TARGET_leather.jpg` & `03c_pullman_cleo_TARGET_emerald.jpg` (Pullman + Cleo: tasseled velvet drapes, frosted winter glass corners, burl mullions, tufted brass-tack leather chair, gold-filigree felt/leather + stitched discard tray, glowing whiskers & wet eye catchlights)
>   - `04a_park_6max_horseshoe_BEFORE.jpg` -> `04b_park_6max_horseshoe_TARGET.jpg` (Park 6-Max Landscape: **dead-level `x = 0` symmetrical camera** killing crooked diagonal `player_ots` skew, balanced `1.15–1.20×` side-to-back horseshoe scale, curved wood armchairs hugging shoulders, unified back-left sun casting real angled seat/chair shadows)
>   - `05_tv_idea_poker_allin_splitscreen.jpg` (Symmetrical Art-Deco All-In head-to-head split-screen, live Win %, BPM, outs, river ticker)
>   - `06_tv_idea_old_maid_final_draw.jpg` (Deadpan sports-broadcast Old Maid Final-2 split-screen, `50/50` odds, Bluff Index, BPM, spectator/replay X-Ray cam)
>   - `07_tv_idea_gofish_tight_plus_pip_portrait.jpg` (Tight straight-on asker + live WebGL2 `~96×96` top-right **PiP reaction cam**, glowing target card, waveform ask banner)
>   - `08_tv_idea_gofish_dual_feeds_portrait.jpg` & `09_tv_idea_gofish_dual_feeds_landscape.jpg` (**Dual straight-on `0°` brass-framed interactive rival TV monitors** above the 3D table solving Portrait side-crop while making target picks unmistakable)

### Permanent North Star Execution Rules
1. **Guide, NOT Literal Copy:** Keep our existing Laika stop-motion animal designs (do NOT redraw Gus/Cleo/Hector/Hank/Glimmer/Shelldon into AI-photo animals). Match **craft density, texture sharpness, room architecture, normal/depth relief, warm lighting, and snug symmetrical seating**. Adapt `05`–`09` cleanly to real mobile ergonomics (`390×844` & `844×390`), never cramped tiny-text walls.
2. **Prove 1 Vertical Slice Side-by-Side Before Horizontal Scale:** Prove **Aquarium + Gus** (`02b`), **Park 6-Max Symmetrical Horseshoe** (`04b`), and **1 full TV Broadcast beat** (`05`–`09`) live in WebGL2 with raw-ear-verified audio for Producer sign-off BEFORE scaling across all 6 venues, 10 characters, and 8 games.
3. **Full-Studio Unification:** Graphics (baked Tangent Normal + Depth maps, `±15°` 2.5D relief parallax, ear SSS, wet eye catchlights, `3mm` contact AO, `768–1024px` crisp plates via lazy streaming keeping initial PWA boot `< 8 MB`, architectural rooms, 2K beveled PBR tables + directional cast shadows, WebGL2 scissor PiP/Dual Monitors), Broadcast (dead-level `x = 0` primary/6-Max cameras, `0°` split-screens, PiP & Dual Monitors), Mobile UI (beveled antique-brass & jewel-enamel tactile HUD + broadcast bezels), Gameplay (honest live `winProbabilityPct`, outs, `heartRateBpm`, Old Maid `bluffIndex`/hover-tells, Go Fish glowing targets, spectator-only X-Ray, sweat dwells), Audio (upgrade narrow bandpass-choked raw samples to full-bandwidth commercial ensemble music, expressive animated character acting, material-matched foley, BPM-synced tension layers, sports-brass stingers, VO RMS lip-sync).

---

## 3. VISIBLE-ONLY 7-SEAT STUDIO ROSTER & DISJOINT OWNERSHIP

- **ZERO HIDDEN BACKGROUND SUBAGENTS FOR CORE ROLES:** Every core studio seat runs in a visible conversation the Producer can inspect directly.
- **ARCHIVED / INACTIVE SEAT IDs (DO NOT MESSAGE):** `4420c2d0`, `b053ef7a`, `821c495a`, `f962dc15`, `de9e10d6`, `89d294c0`.
- **ACTIVE VISIBLE SEATS (Disjoint File Lanes — ZERO Overlap):**
  1. **Presentation Director / Lead (`ffcb9624-e3f2-432e-88c8-ad8f7e6c2fb6`):** Release gates, atomic `dist/` builds, GitHub deploy, direct visual/ear sign-off, `src/main.ts`, `src/pwa/**`, `vite.config.ts`, `.agents/**`.
  2. **Graphics Director (`990a9287-ff38-41c2-b9a4-c7623e5eb914` — `#1` Visual Pillar):** `src/scene/**`, `public/art/**` (except `game_covers/**`), `public/models/**`, `public/textures/**`, Graphics tests.
  3. **Tabletop Fun & Card-Gameplay Director (`b01840e6-ce91-4d7d-b3af-bcc807b39bd4`):** `src/games/**`, `src/ui/ParlorBanterEngine.ts`, `src/core/{catalog,daily,types}.ts`, `src/storage/saveStore.ts`, gameplay/AI/Poker/BJ tests.
  4. **Mobile Game UI/UX Director (`e769921b-c8a5-45d8-9fe6-bf331ea7e97f`):** `src/ui/StartScreenHub.ts`, `src/ui/ParlorFolios.ts`, `src/ui/ParlorTableChrome.ts` (live-Playwright verified table chrome), `src/styles/{app,tokens}.css`, `public/art/game_covers/*.webp`, UI/chrome tests.
  5. **Broadcast Camera & Game-Feel Director (`7e20b448-5d25-4621-806a-18b01fad072a`):** `src/presentation/**`, `tests/unit/broadcast_presentation.test.ts`.
  6. **Audio & Live-Mix Director (`086ef4f8-4f3e-4912-b2af-b061157d9713`):** `src/audio/**`, `public/audio/**`, `scripts/verify-audio.mjs`, audio mastering scripts & tests.
  7. **Principal Visual & Full-Spectrum Auditor (`b80bf3d8-9941-46ee-a0d0-1c982952d86b`):** Independent cold live audits across `:4173`, code diffs, assets, and raw audio.

---

## 4. HARD BANS — ZERO AI SLOP, ZERO "BOXES OVER BOXES" & HONEST TOOLCHAIN

1. **Honest Toolchain Rule:** NEVER sculpt organic animal characters in headless Blender Python (`bmesh`/metaballs), and NEVER slice 2D characters into detached upper-arm/forearm/head cutouts. Author rivals as **cohesive, un-stitched Ultra-HD stop-motion plates** extracted via border-connected exterior-only flood masking + `scipy.ndimage.binary_fill_holes` (`border4pxMaxAlpha == 0`, zero white hair halos, zero interior denim/blue-chroma holes), paired with real-time `60/120 FPS` 3D WebGL2 cards, corner-squeeze shaders, instanced `clay_chips.glb`, and architectural room/table meshes. *(Local machine: Windows Store Blender 5.3 via `blender-launcher.exe`, NO CUDA/OptiX GPU — never run heavy CPU Cycles SSS renders.)*
2. **BAN Boxes Over Boxes & HTML Form UI:** Zero stacked rectangular menu bars burying the 3D table, zero multi-tab web modals, zero cream HTML post-hand spreadsheets with `[9♣]` text pills, zero native `<input type="range">` sliders, zero dark black-box Poker betting modals.
3. **BAN Victorian Parlor / Waistcoat-Animal AI Slop:** Kill Roman numerals (`I..VI`), wax seals for classic games, muddy brown-on-brown low-contrast UI (`< 4.5:1` = auto-fail), and uniform human waistcoats/bow ties/monocles on animals.
4. **BAN Diffusion Card Errors & Flat Standees:** Zero full-card AI diffusion faces/backs; use single-half Ultra-HD copperplate courts mathematically sliced, rotated `180°`, and welded (`< 0.4%` court variance; `0.000000%` 2-way back variance) with crisp supersampled indices (`>= 15:1` contrast) and `180°`-inverted bottom-half pips on `2–10`. Zero flat billboard standees, smeared UV eye blinks, double-floor wall-photo collisions, or `8×4` water dot-grids.

---

## 5. CHARACTER ACTING, 3-LAYER PAW SANDWICH & 10-ANIMAL CAST

1. **Live Expression, Blink & Eye-Gaze Atlas (`8–10` States):** Subtle chest-breathing (`1.5–2px`), clean frame-swapped closed-lid blinks (`3–6s`), natural eye-gaze shifts (`Own Hand` / `Table-Pot` / `Player`), and rule-driven tells (*Old Maid* hover tells, *Go Fish/Gin* draw tells, *Hearts/Poker* sweat & gloat).
2. **Whole-Pose Stop-Motion Action Keyframes (`10–12 FPS`) + `60/120 FPS` 3D Physics Handoff:** `5–7` un-stitched upper-body action frames per rival (`Card-Cradle`, `Reach/Draw`, `Card Toss`, plus Day-1 Poker poses: `Two-Card Cup & Corner-Peek`, `Double-Tap Check`, `Chip Push/All-In`, `Fold Muck`), handing off seamlessly to 3D flying cards and 3D instanced clay chips.
3. **3-Layer Paw Sandwich (Zero Floating Hands, Zero Cut Wrists):** `Layer 1` whole `Card-Cradle` body behind cards + `Layer 2` live `1..13+` engine card fan (using active deck back, individually pluckable in *Old Maid*) + `Layer 3` tiny pixel-aligned front grip-cap RGBA occluding only the gripping paw/hoof/claw/trunk-tip. Dedicated `North (0°)` and `West/East (~55° 3/4)` plates eliminate side-chair billboard twisting.
4. **Locked 10-Animal Cast (`Animal Reputation = Visual Posture/Mess = Card & Poker AI`, Zero Waistcoats):**
   - **Pig (Gus):** Sloppy/reckless, crooked hand, crumbs/mug ring, loose calling-station.
   - **Cat (Cleo):** Sleek/cunning, half-lidded emerald eyes, surgical trap-setter.
   - **Elephant (Hector):** Calm memory shark, fans cards with trunk tip, pot-odds master.
   - **Golden Retriever (Sunny):** Friendly/over-excited, zero poker face, ears perk & tail thumps on strong hands.
   - **Mule (Hank):** Stubborn/grumpy, asymmetric long ears, early Gin knocker / big-stack bully.
   - **Magpie (Glimmer):** Flashy royal-card (`J/Q/K/A`) & brass-token hoarder.
   - **Tortoise (Shelldon):** Ultra-cautious defensive "Rock", retracts into shell under threat.
   - **Monkey (Rocco):** Hyperactive chaos trickster, perched on chair rail, wild-8 / Old Maid shuffler.
   - **Peacock (Beau):** Vain showboat, wide tail-feather fan, chases big bluffs & sweeps.
   - **Chameleon (Vesper):** Shifty opportunist, independently swiveling eyes & subtle hue shift under pressure.

---

## 6. MODERN PHONE VIEWPORTS, CAMERA CLARITY, LANDSCAPE POKER PEEK & THE 10 INSTANT-REJECT SMELLS

1. **Modern High-DPI Portrait Phones FIRST (`412×915`–`448×998 @ 3× DPR` + Real `48px/24px` Safe-Area Insets — NEVER Program Around 5-Year-Old `360×660` Screens!):**
   - **#1 Hero Target (Modern Flagship & Avg Portrait, `3×` DPR):** **`448×998` Portrait** (Pixel Pro XL / Pro Max / Ultra) & **`412×915` Portrait** (Galaxy S / Pixel / iPhone Pro), ALWAYS tested with real **`48px` top camera-cutout + `24px` bottom gesture safe-area insets** (CSS portrait breakpoints MUST reach `max-width: 480px`; NEVER downsample HD textures on `dpr >= 2` phones!).
   - **Secondary Formats (Never Shrink or Complicate Portrait):** **`390×844` Portrait**, **`915×412` / `998×448` Landscape**, and **`1280×800` Desktop**. Execute strictly **`#1 WORST -> #6 WORST`** — zero polishing `#15–#24` while worst defects remain.
2. **Core Camera, Pacing & Real-Phone Clarity Laws (Producer Pixel Pro XL Live Play Notes):**
   - **KILL Rapid-Fire Turn Chaos (Human-Readable Default Pacing):** CPU turns are currently way too fast — firing almost instantaneously before a player can read who acted or what happened. Default table pace MUST feel like a real human card table / TV broadcast: every rival action follows a clear **3-beat readable cadence** (`Identify Actor` → `Visible Card/Chip Action` → **`>= 850–1,200ms` calm comprehension pause** showing the played card / `CHECK` / `CALL` / `RAISE` / `FOLD` before the next seat begins!), plus a clean **`Table Pace` setting** (`Relaxed` / `Broadcast [Default]` / `Fast`) so fast mode is opt-in, never the chaotic default.
   - **Multi-Camera TV Switcher + Natural Seated Head-Turn POV Law (KILL Wild Camera Swinging / Whiplash!):** Real TV broadcasts do **NOT** fly a rollercoaster crane wildly around the room between seats. Use ONLY two zero-whiplash camera languages: (a) **Multi-Camera TV Control-Room Cuts** between pre-set locked cameras (**Dead-Level `x = 0` Master Table**, **Dedicated Straight-On `0°` Seat Iso Cams** facing the active rival across from you, **Overhead Felt Cam**, and **Split-Screen / PiP / Dual Monitors `05`–`09`**) on motivated `>= 1.4–2.0s` story beats; and (b) **Seated Human Head-Turn POV** — whenever tracking action from the seated view (or over-shoulder), keep the camera position **anchored at the seated player's eyes** and gently **turn your head (pivot look target)** to glance left/right/down like a real person sitting at the table, NEVER flying/swinging camera position wildly across 3D space! Instant 1-frame touch yield always.
   - **Landscape Card Legibility & Readable Poker Hole-Card Peel:** In Landscape (`915×412` & `998×448`), maximize card scale so tabletop and hand cards are large and effortless to read — and during **Poker hole-card corner peek/flip**, lift/zoom the peeked hole cards cleanly toward the camera so BOTH rank and suit are unmistakably readable under a thumb (never tiny `12px` corners flat on distant felt!).
   - **Universal Unmistakable Win / Loss Ceremony & Post-Fold Spectator Clarity (ALL 8 GAMES):** Players MUST ALWAYS know immediately whether they won, pushed, or lost — NEVER zip straight into `"Deal Next Hand"` after a 300ms flash! Across ALL 8 games (*War, Go Fish, Old Maid, Crazy Eights, Gin Rummy, Hearts, Hold'em, Blackjack*): (a) hold a bold, readable **WIN / LOSS / PUSH / MATCH WINNER** callout (`YOU WIN +$100 · Your 20 beats Dealer 18`, `CLEO WINS $375 · Two Pair (K & 9)`, `YOU WIN THE MATCH!`) with unmistakable win-vs-loss audio fanfare/sting, visible chip/score transfer, and large readable winning cards until the player taps Next Hand; (b) in **Blackjack**, reveal Dealer's hole card & hits step-by-step (`>= 900ms`/card) with always-visible Dealer total and head-to-head outcome on EVERY hand (not just Dealer busts); (c) in **Poker after folding** (and all multi-rival hands), keep every rival action & Flop/Turn/River readable at human TV pace with bold action badges (`RAISE $100` / `CALL` / `FOLD`), an unmistakable tabled-card Showdown winner reveal, plus an opt-in `[Skip to Next Hand ▸]` button if a folded player chooses to skip ahead.
3. **Performance & Payload Targets:** Keep initial PWA boot **`< 8 MB`** (lazy-stream HD venue/character plates; total non-audio `public/` strictly governed), **`< 20` draw calls / `< 45k` tris at locked `60 FPS`** (`QualityGovernor` `Auto` scaling to `30 FPS` floor on mobile iGPU), zero console/WebGL errors, zero API key leaks (`AIzaSy|AQ\.Ab8RN`).
4. **The 10 Instant-Reject "`\$1.99` Smells" (Auto-Fail Any Build Showing Even ONE):**
   1. **Blurry/soft or muddy back-lit cards** (foreground & tabletop cards must pop in crisp high-contrast ivory).
   2. **Mismatched card sizes on the same table** (`±12%` max across stock, discard, tricks, melds, War spoils).
   3. **Mismatched card backs** (rival hands, lobby fan, stock, War piles must share the exact active deck back).
   4. **Wasted top sky or crooked diagonal camera skew (`04a`)** on Portrait or 6-Max Landscape.
   5. **Floating torso / waist daylight gap** (North rival & folded seats must stay grounded full-body on chairs).
   6. **Crooked chairs, hovering feet, clipping tails, or Z-fighting chips/pucks.**
   7. **Extra arms, detached paws, blue-chroma holes, or ghost cards on empty chairs.**
   8. **Black-box web UI, clipped modals, native sliders, `< 12px` pills, or colliding HUD badges (`querySelectorAll` required!).**
   9. **Robotic clockwork turns, dead eye stares, or identical vibe across all 8 games** (*War, Hearts, Old Maid, Gin Rummy, Go Fish, Crazy Eights, Texas Hold'em Poker, Blackjack*).
   10. **Authentic card-rule bugs, hidden-card odds spoilers, or thin/synthetic/bandpass-choked raw audio.**
