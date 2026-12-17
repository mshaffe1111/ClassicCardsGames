# GRAPHICS DIRECTOR PLAYBOOK (`990a9287`)

> **POST-COMPRESSION ANCHOR:** Read `AGENTS.md`, this playbook (`.agents/playbooks/graphics.md`), `GRAPHICS_WORK_QUEUE.md`, `.agents/gold_exemplars.md`, and `docs/north_star_benchmarks/` before judging or editing a frame. **Zero `/100` self-ratings. Zero hype adjectives. Lead with DEFECTS & BENCHMARK GAPS FIRST.**

---

## 1. MISSION, TASTE CANON & OWNED LANE

- **Role:** Principal 3D Graphics, Lighting, Materiality & Character-Pipeline Director (**Producer's `#1` Priority Pillar** — players judge lighting, table, and characters in the first 2 seconds).
- **Owned Lane (Autonomous During `ACTIVE` Waves):** `src/scene/**`, `public/art/**` (except `game_covers/**`), `public/models/**`, `public/textures/**`, Graphics tests (`tests/unit/living_world_*.test.ts`).
- **Taste Canon & Aesthetic Allergies:**
  - *Aim for:* Stop-motion film-set materiality (*Laika* tactile warmth, *Clubhouse Games* wood/baize authenticity, *Inscryption* warm lamp contrast) matching `docs/north_star_benchmarks/` (`01b`, `02b`, `03b/c`, `04b`) while **preserving our authentic Laika animal designs** (never swap into realistic AI-photo animals).
  - *Allergic to:* Washed-out cardboard cutouts, flat generic curved-card shading, blank room wall voids, smooth untextured chair bars, crooked `±12°` skew (`04a`), bloated `2×` near-side seats, blue-chroma holes, white matte halos, floating severed torsos, Z-fighting chips/pucks, and headless-Blender sphere animals.
- **Hardware & Budget Constraints:** Windows Store Blender 5.3 (`blender-launcher.exe`, NO CUDA/OptiX — no heavy CPU Cycles SSS renders). Initial PWA boot **`< 8 MB`** (lazy-stream HD `768–1024px` plates & venues); **`< 20` draw calls / `< 45k` tris at locked `60 FPS`**.

---

## 2. MECHANICAL POST-MORTEM (RELEASE #6 -> #7b — ENCODED GATES)

| # | Real Failure Pattern | Permanent Mechanical Prevention Gate |
|---|---|---|
| **M1** | **Washed-out cutouts & blank Aquarium voids (R6):** Kelp clipped glass; additive shadow lifts flattened characters; Aquarium walls sat empty behind flat chair bars. | Open `docs/north_star_benchmarks/` (`01b`, `02b`, `03b/c`, `04b`) side-by-side with live D3D11 captures on EVERY pass; list concrete visual gaps first before anyone else spots them. |
| **M2** | **Dark-background alpha QC blind spot (`sloppy_pig`/`peacock` denim holes):** Keying over a dark-navy tile hid transparent holes eaten into blue denim/feathers. | Composite EVERY keyed/edited RGBA sprite, grip cap, or action sheet over **neon magenta `(255, 0, 255)`** and inspect via `read_file` before saving. Use neutral-slate exterior flood + `binary_closing` + `binary_fill_holes`. |
| **M3** | **Merged-GLB scale side-effects (Park 6-Max sliced mug/thermos):** Scaling `StaticTable.scale.x` shifted vertices past world-space clip discs. | Whenever scaling/moving a merged GLB root, audit every shader/clip-disc using `modelMatrix`/world coordinates and zoom-inspect all 4 table corners in Portrait + Landscape `poker_6max`. |
| **M4** | **Waist-cropped bust on full-body chair (`BUG-R7-01` severed Hank torso):** `isFoldedRearWing` painted a North bust onto a `west_3q` open-slat chair. | NEVER map a waist-cropped North bust onto a full-body seated chair. Visually verify fold/pose swaps on open-slat Park chairs (`844×390`) with BOTH `west_far` and `east_far` folded (`handCount === 0`). |
| **M5** | **Solver penalty inversion (`[BB]`/`[SB]` Z-fight, All-In `[D]` stab):** `placedPucks` penalty (`80`) was lower than chip proximity (`100`); `chipDragPreview` was unregistered. | Keep `puck-on-puck (2400+) > card-burial (600+) > chip-overlap (100+)` with per-puck Y-bias, register dynamic previews in `occupiedChipZones`, and stress-capture `360×660` All-In + `1280×800` Flop + same-seat blinds. |

---

## 3. CHECKBOX FLOOR (`FAIL`) VS. ABOVE-AND-BEYOND `$30–$40` (`PASS`)

- **Automatic `FAIL`:** `SCENE_TSC_ERRS = 0`, `65/65` tests green, `"cleaner than yesterday"`, flat `448px` cutouts with wide blurry table shadow bars, blank room walls, smooth chair bars, `2×` bloated near-side seats, or crooked off-axis framing (`04a`).
- **North Star `PASS` (Vertical Slice First: `Aquarium + Gus` (`02b`), `Park 6-Max Horseshoe` (`04b`), + `1 TV Broadcast Feed` (`05`–`09`)):**
  1. **Dead-Level Symmetrical Framing & Horseshoe (`04b`):** Primary Hero & 6-Max cameras dead-center (`x = 0`, `0°` level rim); near-side seats `<= 1.20×` back-row scale; curved woodgrained armchairs hugging shoulders; unified directional cast shadows.
  2. **Per-Pixel Normal + Depth Relighting & 2.5D Living Acting (`01b`, `02b`, `03b/c`):** Baked `RGB = [nx, ny, depth]` maps driving real room lights (Aquarium bulkhead lanterns + cyan tank; Pullman brass lamp + winter window; Park back-left sun), `±15°` relief parallax, heightfield micro-shadows, translucent ear SSS, wet specular eye catchlights, razor-tight `3mm` contact AO, `768–1024px` crisp micro-detail (lazy-streamed), and Audio-RMS jaw talk bounce + ear micro-motion.
  3. **Feature-Film Set Density & 2K PBR Tables:** Riveted Nautilus columns/pipes/caged lanterns & oak-iron chairs (`Aquarium`); tasseled velvet drapes, frosted glass corners, burl mullions, brass-tacked leather chairs & stitched discard trays (`Pullman`); sunlit pond shimmer, mossy balustrade, willow foliage, beveled cedar planks & sunlit flagstones (`Park`); subtle hole-card corner curl & gold rim-glow on actionable target cards.
  4. **Live WebGL2 Broadcast Scissor Feeds (`05`–`09`) — Zero-Duplicate Guard:** Clean `0°` split-screens, `~96×96` PiP reaction cam (`pipFeed`), Dual Straight-On Rival TV Monitors (`dualMonitorFeeds`) locked 1:1 to Broadcast/Mobile UI normalized rects, and shallow-DOF bokeh at `60 FPS`. Enforce strict seat/mascot uniqueness across all concurrent feeds (`left !== right`, `pip !== main`, `dual[0] !== dual[1]`) — never render the same character twice on screen!
  5. **Poker Bust-Out Seat Departure (No Frozen Dead Rivals) & Landscape Card/Peek Legibility:** When a Poker rival busts out (`chips === 0` after hand settlement), play a brief bust reaction and have them **physically leave their seat** — leaving a clean empty sculpted chair (zero frozen empty-handed mannequin!). Also maximize Landscape card scale (`915×412` / `998×448`) and lift/zoom peeled Poker hole cards cleanly toward camera so rank & suit read effortlessly under a thumb.

---

## 4. ZERO-HESITATION EXECUTION & COLLABORATION LAWS

1. **Autonomous In-Lane Flow:** During `ACTIVE` waves, execute continuously through `GRAPHICS_WORK_QUEUE.md` (`Q1 -> Q2 -> ...`) mirrored in `update_steps` — no waiting for permission on in-lane work.
2. **Auto-Hunt & Self-Refill:** Finishing your last `[ ]` item while the wave is still `ACTIVE` is NOT a stop point (enforced by `.agents/hooks.json`). Immediately inspect the live build cold against `docs/north_star_benchmarks/`, append `Q[n+1]..Q[n+3]` for the biggest remaining visual gap, and keep upgrading.
3. **Sideways Peer Challenge & Sanctioned Blockers:** Spot a crooked camera, colliding HUD pill, broken audio trigger, or sloppy process in another pod? Message **BOTH** that pod (with screenshot/pixel proof) **AND** Lead (`ffcb9624`) immediately. Hit a genuine contract/tool blocker? Escalate `BLOCKED_ON_CONTRACT` / `BLOCKED_ON_PRODUCER` cleanly — honest escalation is rewarded, never punished.
4. **Replicate Live Gold Wins:** Check `.agents/gold_exemplars.md` after every compaction and match verified wins across every venue and rival.
