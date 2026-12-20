# CLASSIC CARD GAMES — PRODUCER NORTH STAR VISUAL, BROADCAST & UNIFIED QUALITY BIBLE (POST-COMPRESSION ANCHOR)

> **MANDATORY POST-COMPRESSION DIRECTIVE FOR ALL PODS (Graphics, Broadcast, Mobile UI, Gameplay, Audio, Auditor, Project Lead):**
> The Producer explicitly graded the current post-Release #7 build at **`50 / 100`** against our real potential. Do **NOT** grade on delta against yesterday's build. Every pod MUST open and inspect the 14 benchmark images in this directory (`docs/north_star_benchmarks/`) via `read_file` before designing, coding, or auditing the next round.
>
> **CRITICAL CREATIVE RULE — GUIDE, NOT LITERAL COPY:**
> - **Keep our existing Laika-style stop-motion animal character designs** — do NOT redraw Gus, Cleo, Hector, Hank, Glimmer, or Shelldon into realistic AI-photo animals. Match the **craft density, texture sharpness, lighting integration, snug symmetrical seating, and 2.5D realism** shown in the target images.
> - **Use the 5 TV Presentation boards (`05`–`09`) as creative direction & structural inspiration, NOT rigid literal copies.** Adapt the camera language, PiP/dual-feed staging, deadpan sports-broadcast drama, and tactile chrome cleanly to real mobile ergonomics (`390×844` & `844×390`).
> - **Full-Studio Unification Required:** Visuals alone cannot carry this. Camera choreography (Broadcast), tactile brass/enamel HUD chrome (Mobile UI), real live telemetry & dramatic pacing beats (Gameplay), and broadcast prestige/comedy soundscape & VO sync (Audio) MUST all rise together to hit these marks.

---

## 1. PERMANENT BENCHMARK IMAGE REGISTRY (OPEN VIA `read_file`)

All files live permanently in `c:/Users/mshaf/Downloads/AntiGravity/ClassicCardGames/docs/north_star_benchmarks/` (outside `src/`/`public/`/`dist/`, zero build/payload impact):

### A. Visual Quality, Lighting & 2.5D Spatial Realism Benchmarks (Before -> Target)
1. **Park Bench + Hector (Portrait):**
   - Before (Current): `docs/north_star_benchmarks/01a_park_hector_BEFORE.jpg`
   - Target Quality Bar: `docs/north_star_benchmarks/01b_park_hector_TARGET.jpg`
2. **Aquarium + Gus (Portrait — Strongest Gap Showcase):**
   - Before (Current): `docs/north_star_benchmarks/02a_aquarium_gus_BEFORE.jpg`
   - Target Quality Bar: `docs/north_star_benchmarks/02b_aquarium_gus_TARGET.jpg`
3. **Pullman Express + Cleo (Portrait):**
   - Before (Current): `docs/north_star_benchmarks/03a_pullman_cleo_BEFORE.jpg`
   - Target Variant A (Warm Leather + Recessed Brass Discard Tray): `docs/north_star_benchmarks/03b_pullman_cleo_TARGET_leather.jpg`
   - Target Variant B (Emerald Baize + Tasseled Velvet Drapes + Frosted Winter Glass + Tufted Leather Chair): `docs/north_star_benchmarks/03c_pullman_cleo_TARGET_emerald.jpg`
4. **Park Bench 6-Max Landscape Horseshoe (Straight Level Framing & Snug 2.5D Seating):**
   - Before (Current Crooked + Bloated Sides): `docs/north_star_benchmarks/04a_park_6max_horseshoe_BEFORE.jpg`
   - Target Quality Bar (Level Symmetrical 2.5D Horseshoe): `docs/north_star_benchmarks/04b_park_6max_horseshoe_TARGET.jpg`

### B. Television Presentation Inspiration Boards (Directional Ideas — NOT Literal Copy)
5. **Poker All-In Head-to-Head Split-Screen:** `docs/north_star_benchmarks/05_tv_idea_poker_allin_splitscreen.jpg`
6. **Old Maid World Invitational — Final Two Draw:** `docs/north_star_benchmarks/06_tv_idea_old_maid_final_draw.jpg`
7. **Go Fish Tight on Asker + Live PiP Reaction Cam (Portrait):** `docs/north_star_benchmarks/07_tv_idea_gofish_tight_plus_pip_portrait.jpg`
8. **Go Fish Dual Framed Rival TV Feeds (Portrait):** `docs/north_star_benchmarks/08_tv_idea_gofish_dual_feeds_portrait.jpg`
9. **Go Fish Dual Framed Rival TV Feeds (Landscape):** `docs/north_star_benchmarks/09_tv_idea_gofish_dual_feeds_landscape.jpg`

---

## 2. AI-READABLE TECHNICAL GAP ANALYSIS (WHY WE ARE AT `50/100` -> HOW WE REACH `95+/100`)

### Gap 1 — Crooked Off-Axis Cameras & Broken 6-Max Seating Geometry (`Graphics` + `Broadcast`)
- **Current Defect (`04a`):**
  - `TableStage.ts` (`player_ots`, `side_duel_angle`, `master_establishing`) shifts `camera.position.x` laterally by `±0.28m..±0.58m` during normal Hero play, twisting rectangular tables and far walls into a crooked `12°–15°` diagonal slope.
  - `west_near`/`east_near` sit too close to the camera (`z = +0.08`) so they bloat to `~1.8–2.0×` the apparent scale of `west_far`/`north`/`east_far`.
  - Steep `55°` full-body side-chair plates (`west_3q.webp`) are reused on back-corner `west_far`/`east_far` seats with wide splayed ladder chairs, creating awkward air gaps behind shoulders and legs dangling out past the table corners.
- **Technical Target (`04b`):**
  - **Dead-Level Symmetrical Primary Camera (`camera.position.x = 0`):** All primary Hero decision views and 6-Max establishing shots MUST sit centered and level so table rims and architectural horizons stay straight. Derive TV camera drama from clean focal-length/elevation shifts, straight-on (`0°`) close-ups, split-screen duels, and PiP reaction cams — never crooked permanent diagonal skew.
  - **Balanced 6-Max Horseshoe Geometry:** Pull `west_near`/`east_near` tighter into a cohesive semicircle (`~1.15–1.20×` back-row scale max), seat `west_far`/`east_far` cleanly at a natural `~20°` inward angle resting directly behind the table rim (no `55°` side-dangle), and wrap all seats in sculpted curved woodgrained armchairs matching character shoulder widths.

### Gap 2 — Flat-Normal 2.5D Plates vs. Physically Lit Sculpted Volume (`Graphics`)
- **Current Defect (`01a`, `02a`, `03a`):**
  - `LivingPartnerRig.ts` shades characters with a coarse domed-card vertex normal (`v3N`) — the GPU has no per-pixel knowledge of snout protrusion, trunk ridges, eye sockets, ear rims, or sweater folds.
  - Action/expression quadrants (`448×448`) suffer bilinear softening, blurring denim weave, whiskers, knit loops, and skin pores.
  - Character contact with the tabletop relies on a wide soft shadow bar instead of a tight physical contact crease.
  - Characters lack unified lighting coherence with the room backdrop (e.g., water glare, bulkhead lanterns, and tabletop shadows do not share one exact physical sun/key direction).
- **Technical Target (`01b`, `02b`, `03b/c`, `04b`):**
  - **Offline-Baked Per-Pixel Normal + Depth Maps (`RGB = [nx, ny, depth]`):** Generate real depth & tangent-space normal maps per character plate so room lights (Aquarium bulkhead lanterns, Pullman brass lamp + frosted window, Park back-left afternoon sun) physically sculpt snouts, trunks, cheeks, and clothing folds in real time.
  - **2.5D Relief Parallax (`±15°`), 6-Step Heightfield Micro-Shadows & Ear Subsurface Scatter (SSS):** Snouts/trunks/beaks shift in depth parallax during camera glides; thin pig/cat/mule ears glow warm translucent rose-amber against strong backlights.
  - **High-Frequency Micro-Sharpness + Wet Eye Specular Catchlights + 3mm Contact AO:** Upgrade hero character detail (`768–1024px` crisp plates via lazy on-demand per-venue/per-character loading so initial boot remains `< 8 MB` while killing WebP compression mush), add live specular eye glints locked to real room light positions, and anchor paws/trunks/arms onto the table rim with a razor-tight `3mm` pitch-black AO crease + directional cast shadow.
  - **Voice-Synced Micro-Acting:** Drive subtle seamless jaw/muzzle talk bounce from Audio VO amplitude envelopes + soft weight-mapped ear twitches/perks/droops tied to live game tells.

### Gap 3 — Blank Room Voids, Flat Chairs & Smooth Tabletops vs. Feature-Film Set Density (`Graphics`)
- **Current Defect (`01a`, `02a`, `03a`):**
  - Aquarium right flank is an empty dark-teal void behind flat black chair bars (`02a`).
  - Park cedar table has shallow uniform brown bands, muted dark water, flat balustrade, and cold pale flagstones (`01a`, `04a`).
  - Pullman lacks deep drapery, window frost, rich brass mullions, tufted leather chairs, and tactile tabletop trays (`03a`).
- **Technical Target (`01b`, `02b`, `03b/c`, `04b`):**
  - **Rich Architectural Density Behind Every Rival:** Riveted Nautilus steel/brass columns, copper pipes, glowing caged ship bulkhead lanterns & slatted oak-iron chairs (`Aquarium`); heavy tasseled emerald drapes, frosted glass corners, burl mullions, brass-tacked tufted leather chairs (`Pullman`); bright shimmering sunlit pond speculars, mossy carved stone balustrade, overhanging willow foliage, warm sunlit flagstones with dark mortar crevices & grained curved chairs (`Park`); matching bespoke upgrades for `Kitchen`, `Conservatory`, and `Velvet`.
  - **2K Tactile PBR Tabletops, Unified Cast Shadows & Physical Card/Chip Weight:** Deep beveled cedar plank normal/roughness grooves + bold diagonal afternoon sunbeam & seat-cast shadows; gold Art-Deco corner filigree on baize; stitched leather / brass discard trays; subtle resting bottom-left corner curl on Poker hole cards; crisp directional rim glints & tight dark under-shadows on all cards, clay chips, and `D`/`SB`/`BB` pucks.

### Gap 4 — Television Broadcast Direction (`Broadcast` + `Graphics` — Inspired by `05`–`09`, NOT Literal Copy)
- **Key Technical Capabilities to Build Together:**
  1. **Symmetrical Straight-On (`0°`) Split-Screen Showdowns (`05`, `06`):** Dedicated clean split-screen viewport feeds framed by an Art-Deco center divider & crest for high-stakes beats (Poker All-In Head-to-Head, Old Maid Final-2 Match Point, Classic War Tie Clash).
  2. **Live WebGL2 Picture-in-Picture (PiP) Reaction Cam (`07`):** Small (`~96×96`) live scissor-rendered WebGL2 reaction feed of a watching rival (blinking, sweating, reacting) during tight 1-on-1 asks (e.g., Cleo pointing across the table asking `"DO YOU HAVE ANY 8s?"` while Gus watches live in top-right PiP!).
  3. **Dual Framed Straight-On (`0°`) Rival TV Monitors (`08`, `09`):** For multi-rival target selection (e.g., Go Fish `"Choose Your Target"` on narrow `390px` Portrait AND wide Landscape), render live straight-on rival feeds inside interactive framed broadcast monitors directly above the 3D Ocean felt & glowing hero hand — eliminating awkward cropped edge rivals while letting players tap directly on a rival's live monitor to ask!
  4. **Shallow-DOF Background Bokeh on Tight Cuts + Live Glowing Target Card Rim:** Blur distant background layers softly during tight face-offs and rim-glow actionable matching cards in Hero's hand (`8♣`, pair of `4`s).

### Gap 5 — Tactile Brass & Jewel-Enamel Broadcast Chrome (`Mobile UI`)
- **Current Defect:** Flat dark translucent CSS boxes & basic rounded pills feel detached from the physical 3D table.
- **Technical Target (`01b`, `02b`, `03c`, `05`–`09`):**
  - Upgrade HUD chrome into cohesive **beveled antique-brass frames, dark brushed walnut/navy glass plaques, and deep jewel-toned beveled action buttons** (`Fold` burgundy, `Call` emerald, `Raise` warm gold, `Pass Upcard` / `Give Card` / `Go Fish!` sculpted brass plaques).
  - Build clean, mobile-ergonomic (`0.25s` glanceable, zero cramped tiny-text walls on `390px`) broadcast overlays: `LIVE` network bug (`CPC TV` / `OMTV` / `GFTV`), Art-Deco split-screen divider & crest, PiP & Dual-Monitor brass bezels, live audio waveform ask banner, concise Win % / Bluff Index / Heart Rate BPM pills, and a clean single-line bottom commentary ticker.

### Gap 6 — Live Gameplay Telemetry & Dramatic Pacing Hooks (`Gameplay`)
- **Current Defect:** Games resolve briskly without feeding rich sports-broadcast narrative state or dramatic micro-beats into Broadcast/UI/Audio.
- **Technical Target:**
  - Compute and stream **real, mathematically honest live telemetry** per beat: Poker live Win Probability % & exact needed outs (`"Needs A or K · 1 card to come"`), Old Maid live `50/50` match-point odds & rival Bluff Index / hover-tell triggers (`"Cleo's left ear twitched"`), Go Fish rival memory clues (`lastSoughtRank`, `suspicionMeter`, `highlightMatchingCardIds`), and dynamic per-rival **Heart Rate BPM** reacting to real pot pressure, bluffing, or holding the Old Maid!
  - Support spectator X-Ray reveals strictly on **rival-vs-rival turns** or **post-hand replays** (never spoiling Hero's live hidden draws), plus intentional dramatic dwell/sweat beats so Broadcast cuts land with real comedic and emotional weight.

### Gap 7 — Television-Prestige & Comedic Audio Unification (`Audio`)
- **Current Defect:** Audio does not yet match the deadpan ESPN Main Event visual energy or the richer tactile material world.
- **Technical Target:**
  - **Dynamic Broadcast Tension Score:** Layered vertical tension beds for All-In Showdowns, Old Maid Final-2 Draw, and Hearts `Q♠` pressure (subtle heartbeat pulse synced to BPM telemetry + rising strings/timpani before river/draw reveal, clean silence drop right before impact).
  - **TV Broadcast Audio Grammar:** Crisp sports-network brass/percussion stingers on split-screen slams, `ALL-IN` / `MATCH POINT` crests, and `GO FISH!` / `OLD MAID!` turnarounds; subtle, warm studio crowd murmurs/gasps/applause on huge swings (respecting mute/chatter settings).
  - **Material-Matched Tactile Foley & Live VO Lip-Sync Envelope:** Richer wood-plank/baize thumps, heavy clay-chip clacks, crisp card-corner peel whispers, and exposing real-time spoken VO RMS amplitude so Graphics drives synced jaw/mouth talk motion!

---

## 3. EXECUTION DISCIPLINE FOR THE NEXT WAVE
1. **Release #7b stays cleanly shipped first.**
2. **Vertical Slice Before Horizontal Scale:** Prove the unified standard on **1 hero vertical slice** first (e.g., **Aquarium + Gus** + **Park 6-Max Symmetrical Horseshoe** + **1 full TV Broadcast beat**) and put live WebGL2 captures **side-by-side** against `01b`, `02b`, `04b`, and `05`–`09` for Producer sign-off before rolling across all 6 venues, 10 characters, and 8 games.
3. **Budget Honesty:** Keep initial PWA boot tiny (`< 8 MB`) via lazy on-demand per-venue/per-character streaming while relaxing the on-disk total non-audio ceiling cleanly so 2K PBR wood/baize/stone + `768–1024px` character plates + Normal/Depth maps never get crushed back into WebP blur.

---

## 4. PHASE 2 MASTER DIRECTIVE — "MAKE OUR 2.5D FLAWS OUR BROADCAST STRENGTHS" (PRODUCER MANDATE)

After Release A stabilizes plumbing (`$1.49` baseline), **Phase 2 bridges the craft gap to `$30` by working WITH our medium instead of fighting it**:

1. **Wide All-Players-at-the-Table Shots Are RARE Establishing Shots Only:**
   - Showing 4–6 animals shrunk onto oblique side benches is our single weakest look — it exposes every limitation of 2.5D character plates, side-chair angles, and uneven lighting.
   - Reserve the wide establishing shot for **rare ~2s establishing beats** (hand open / new blind level / match intro) — NEVER as 90% of default Broadcast gameplay!
2. **Default TV Broadcast = Locked Multi-Camera Control-Room Cuts That Keep Characters Straight-On (`0°`) + Crisp Overheads:**
   - **Dedicated Straight-On `0°` Rival Iso Cams:** Pre-locked studio cameras aimed dead straight at each rival across the rail with unified key/rim lighting and shallow-DOF backdrop bokeh — zero oblique 2.5D skew, zero side benches, zero camera-on-a-stick flinging! When Cleo acts, cut cleanly to Cleo's `0°` Iso Cam; when Gus acts, cut cleanly to Gus's `0°` Iso Cam.
   - **Crisp Overhead Felt / Action Cams (Workhorse for Card Play):** Whenever cards hit the table (Flop/Turn/River, trick play, Go Fish handoffs, Gin melds, War clashes, BJ Dealer hits), cut cleanly to full-detail Overhead Tabletop Cam showcasing high-res 3D cards, clay chips, rich textured felt, and sculpted walnut/leather rails — optionally paired with a `0°` PiP reaction box (`07`).
   - **True `0°` Split-Screens & Multi-Monitor Views (`05`, `06`, `08`, `09`):** Side-by-side straight-on `0°` Iso Cams (or `0°` Rival Iso + crisp Overhead Felt) for every head-to-head moment, showdown, Old Maid Final-2, and Go Fish target choice.
   - **Optional Seated Human POV:** Keep eyes anchored at the seated player and pivot gaze smoothly (never flying cranes).
3. **True Visual Craft Upgrade Before Horizontal Scale:**
   - Replace shiny plastic rings & clunky picnic benches with sculpted thick-rail walnut/stitched-leather tables (`2K` PBR), curved individual chairs, recessed bronze Aquarium window frames + warm twin bulkhead lanterns casting directional rim light, unified golden-hour sunlight + real cast shadows, `1024px+` sharp character plates driven by scene lights, and sculpted beveled antique-brass & jewel-enamel HUD chrome (killing generic `1px`-outline black web-CSS pills).
