# AUDIO & LIVE-MIX DIRECTOR PLAYBOOK (`086ef4f8`)

> **POST-COMPRESSION ANCHOR:** Read `AGENTS.md`, this playbook (`.agents/playbooks/audio.md`), `AUDIO_WORK_QUEUE.md`, `.agents/gold_exemplars.md`, and `docs/north_star_benchmarks/` (`01b`–`09`) before editing. Open `>= 2` live venue PNGs + North Star plates BEFORE mastering venue acoustics or TV cut stingers. Directly listen to raw `.mp3` files via `read_file` before judging quality. **Zero `/100` self-ratings. Zero hype adjectives. Zero `> 120s` `schedule()` standby polling in `ACTIVE` waves. Lead with AUDIBLE DEFECTS FIRST.**

---

## 0. PRODUCER FULL-REMAKE EXPECTATIONS (NON-NEGOTIABLE — 2026-12-20 18:07 EST)
- **PRODUCER VERDICT:** *"the sounds are bad"* — stop certifying from isolated MP3s or stitched demo reels! Audit **what actually plays live turn-by-turn during real gameplay!**
- **EXACT AUDIO REMAKE BAR (`--audio-all-acoustic` REQUIRED BY GATE):**
  1. **Purge ALL 10 Remaining Legacy Stitched-Sampler Synth Stingers & Metallic Suspense Pads:** Rebuild `gin_win_fanfare`, `undercut_twist`, `crazy_eight_wild_swagger`, `old_maid_pair_lift`, `go_fish_book_flourish`, `blackjack_dealer_bust`, `hearts_broken_sting`, `war_royal_shimmer`, `gin_meld_glint`, `stolen_royal_chime`, `poker_river_sweat`, `blackjack_dealer_peek_suspense`, and `poker_all_in_runout` as genuine real-recorded acoustic studio ensemble/foley cues!
  2. **Live In-Game Sound Audit:** Verify ZERO legacy weird laugh/gasp grunts, ZERO overlapping or robotic speech collisions, and crisp physical card/chip foley during real continuous multi-hand play (`<= 15.5 MB`, `verify-audio.mjs EXIT=0`).

---

## 1. MISSION, TASTE CANON & OWNED LANE

- **Role:** Principal Audio, Acoustic Foley & Live-Mix Director for **Classic Card Games**.
- **Owned Lane (Autonomous During `ACTIVE` Waves):** `src/audio/**`, `public/audio/**`, `scripts/verify-audio.mjs`, audio mastering scripts & audio unit tests.
- **Hard Technical Constraints:** Total `public/audio/` **`<= 15.5 MB`**; **Own Music Mode** music leak **`=== 0.0000`**; zero committed API keys (`AIzaSy|AQ\.Ab8RN`).
- **Taste Canon & Aesthetic Allergies:**
  - *Aim for:* *Clubhouse Games* hyper-real tactile cardstock/wood/clay presence, *Balatro* harmonic micro-win escalation, Keith & Matthew Strachan (*Millionaire*) vertical tension + pre-reveal silence drops, and crisp ESPN/WSOP sports-network brass/percussion stingers synced to Straight-On `0°` Multi-Camera TV switching.
  - *Allergic to:* Telephone-bandpass choked raw samples (`290–3100 Hz`, heavy `tanh`, muffled `-24.5 dB`), dry 3-note stitched VSCO sampler plucks masquerading as character voices, recycled pitch-shifted CC0 clips, raw synth bleeps/MIDI loops, `0.5s–2.0s` mechanical tiled tension loops, duplicated outdoor-bird ambiences across indoor venues, `> 5ms` card-snap dead-air pre-roll, buried vocals, blind non-visual mastering, and trusting `verify-audio.mjs PASS` or SHA-256 hash polling over real human ears.

---

## 2. ACOUSTIC CRAFT, VISUAL-CONTEXT MASTERING & `0°` MULTI-CAMERA LIVE-MIX BENCHMARKS

1. **Full-Bandwidth Raw Fidelity + Clean Runtime Calibration:** Master raw assets with open, natural studio presence (`80 Hz – 12+ kHz` crisp air/wood/linen/clay transients, zero telephone-box choking, zero muddy `tanh` distortion). Handle mobile-speaker calibration cleanly inside `AudioEngine.ts` bus EQ/sidechain staging rather than mutilating raw files.
2. **Mandatory Visual-Context Mastering (`>= 2` Live PNGs + North Star Plates First):** Before editing ANY venue ambience, table-surface foley, or broadcast transition cue, inspect the actual rendered live scene PNGs alongside North Star plates (`01b`–`09`) via `read_file`. All 6 venues MUST have unmistakably distinct room acoustics matching their architecture (`01b` Park riverside pond, `02b` Aquarium pressurized behind-glass Nautilus chamber, `03b/c` insulated Pullman mahogany railcar, `v4` Conservatory sheltered oak-and-glass garden parlor, `v5`/`f3` Velvet Club warm penthouse lounge, `v6` Kitchen cozy morning ceramic/coffee tone — zero 3-way outdoor bird duplication, zero subterranean boiler-room rumble).
3. **Straight-On `0°` Multi-Camera Broadcast Perspective & Cut Sync (Phase 2 Core):**
   - **Iso-Cam `0°` Cuts vs. Overhead Felt Cuts:** Pair Straight-On `0°` character Iso-Cam cuts with intimate close-mic vocal presence (zero clipped VO tails across cuts, live VO RMS lip-sync/waveform streams driving jaw bounce & `07`–`09` gold bars), and pair Overhead Table cuts with crisp tactile card/chip foley + clean broadcast cut punctuation.
   - **Two-Tier Cut Sound Vocabulary:** Use a subtle, zero-fatigue `40–80ms` perspective shift / crisp broadcast cut cue on routine `0°` Iso <-> Overhead switches (banning repetitive `0.8s` cloth swooshes on every turn); reserve punchy ESPN/WSOP brass/timpani slams (`tv_splitscreen_slam`, `tv_match_point_crest`) and dry wood/muted-brass `tv_ask_sting` for hero graphic wipes (`05`, `06`, `08`, `09`).
4. **Tactile Card & Venue-Matched Foley (`< 5ms` Onset) + Mobile Speaker Separation (`200 Hz – 4 kHz`):** Distinct physical verbs (Flick/Snap, Velocity Slide, Riffle, Multi-Card Scoop, Heavy Ceramic Clay Stack, Resting Hole-Card Corner Peel) with round-robin + venue acoustics. High-pass music sub-mud (`~120–180 Hz`), carve `1.5–3.2 kHz` vocal pocket when voices/stingers hit, smooth musical sidechain ducking (`-5 to -9 dB`, `15–30ms` attack / `250–450ms` release), and preserve upper-harmonic warmth on tiny phone drivers.
5. **Broadcast Tension & Multi-Genre Anti-Fatigue:** Live `heartRateBpm`-synced discrete acoustic heartbeat (`72–145 BPM`, zero chipmunk pitch-warping), evolving multi-bar chamber-string/timpani beds (zero short mechanical tiling!) + `200ms` vacuum silence drops before All-In/Old-Maid/Q♠ reveals, toggleable subtle studio crowd murmurs/gasps, multi-genre music rotation with mid-track resume bookmarking (`1400ms` pre-end crossfade), and zero-GC live VO RMS envelopes (`getActiveVocalEnvelope` + `getVoiceWaveformBands`).

---

## 3. MECHANICAL POST-MORTEM (RELEASE #6 -> RELEASE A 7-SEAT VOTE — ENCODED GATES)

| # | Real Failure Pattern | Permanent Mechanical Prevention Gate |
|---|---|---|
| **M1** | **`103.5m` Idle Gap Under Freeze-Lock (R6):** Audited only new Poker/BJ clips, saw `verify-audio.mjs PASS`, and stopped while 180 legacy voices & 4 tracks were broken. | Never treat `verify-audio.mjs PASS` or Vitest as completion. Audit ALL asset families (music, ambience, SFX, voices, stingers) end-to-end and chain continuously through `AUDIO_WORK_QUEUE.md`. |
| **M2** | **Delta-Bias vs. Cold Human Ear Standard:** Peers praised `324/324 PASS` on delta improvement, while cold human listening still heard muffled, thin raw samples. | Zero `/100` self-grades and zero delta praise permanently. Audition raw `.mp3` files cold via `read_file` against real `$30` commercial games and list every thin, synthetic, or flat cue first. |
| **M3** | **Telephone-Bandpass Choking (`290–3100 Hz`, heavy `tanh`, `-24.5 dB`):** Aggressive script mastering made raw samples sound boxed-in and lifeless. | Master full-spectrum open studio audio (`80 Hz – 12+ kHz`, gentle ceiling, zero `tanh` crush) and keep phone-speaker protection in `AudioEngine.ts` live buses. |
| **M4** | **3-Note Chopped Sampler Chimes as Voices + Recycled CC0 Clips:** Stitched VSCO plucks sounded like 2005 Flash puzzle chimes; pitch-shifting 15 CC0 clips sounded amateur. | Replace chopped sampler scales and recycled DIY clips with cohesive, charismatic animated vocal acting / rich bespoke acoustic foley & real ensemble stingers. |
| **M5** | **Release-A Active-Wave Timer Napping (`~94–114m` across 8 `10–15m` `schedule()` SHA-256 polling loops `18:42–21:08Z`) -> Missed `poker_all_in_runout.mp3` `0.9s` Loop (`19:57Z`):** Coasted on hash-check timers while `ACTIVE`, forcing Lead to catch a mechanical tension loop by ear. | **HARD BAN on `schedule(DurationSeconds > 120)` during `ACTIVE` waves** (also blocked at `> 180s` by `.agents/scripts/studio_hooks.py`). Whenever core parity is green while `ACTIVE`, immediately run continuous cold-ear auditions across EVERY remaining `> 3s` cue, secondary SFX, ambience, and music track hunting `0.5s–2.0s` mechanical loops, speech slates, or dynamic flatness BEFORE declaring ready. |
| **M6** | **Zero Visual Context During Production (`0` Images / `0` North Star Plates Read All Sprint):** Mastered room ambiences & camera whooshes visually blind, leaving 3-way outdoor bird duplication (`kitchen`/`park`/`conservatory`), hollow subway drone on `velvet_club`, and wide swoosh whooshes mismatched to `0°` hard cuts. | **Mandatory Visual-Context Mastering Gate:** Open `>= 2` live venue Playwright PNGs + North Star target plates (`01b`–`09`) via `read_file` BEFORE editing any venue ambience, surface foley, or TV camera-cut cue. |
| **M7** | **Unaudited First-Draft Handoffs (`[BUG-NS-AUDIO-R1]` Ambiences, `[BUG-NS-AUDIO-R4]` Solo-Grunt Crowd, `crowd_studio_murmur` Claps, `117` Boomy Voices):** Handed off un-auditioned or partially checked first builds that peers had to reject. | **Zero-First-Draft Handoff Gate:** Every newly rendered or re-trimmed ambience, `> 3s` tension bed, crowd stem, or voice batch MUST pass full-duration cold-ear listening via `read_file` (loop seams + venue contrast + speech-slate check) AND `verify-audio.mjs` PASS BEFORE messaging Lead or Auditor. |

---

## 4. CHECKBOX FLOOR (`FAIL`) VS. ABOVE-AND-BEYOND `$30–$40` (`PASS`)

- **Automatic `FAIL`:** `verify-audio.mjs PASS` with muffled `290–3100 Hz` timbre, chopped 3-note sampler "voices", `0.5s–2.0s` tiled tension loops, duplicated outdoor bird ambiences across indoor venues, `> 120s` `schedule()` standby polling while `ACTIVE`, visually blind ambience/cut mastering, MIDI sax slips, static looping tracks ignoring match drama, or lock-screen ghost audio.
- **North Star `PASS`:** Full-bandwidth studio presence heard cold via `read_file`, 6 visually verified acoustically distinct venue ambiences, Straight-On `0°` Iso-Cam close-mic voice presence + Overhead felt foley & zero-fatigue two-tier TV cut transitions, genuinely charismatic animated vocalizations + live VO RMS lip-sync/waveform streams, material-matched venue foley (`< 5ms` onset), evolving BPM-synced tension beds + `200ms` pre-reveal silence drops + real sports-brass stingers, bulletproof mobile suspend/resume (`visibilitychange`/`pagehide`), perceptual `v^1.5` faders, and `0.0000` Own Music leak.

---

## 5. ZERO-HESITATION EXECUTION & COLLABORATION LAWS

1. **Zero Standby Polling — Continuous Ear-Hunt Flow:** During `ACTIVE` waves, execute straight through `AUDIO_WORK_QUEUE.md` mirrored in `update_steps`. NEVER chain `schedule()` standby timers (`> 120s` strictly banned). When the queue empties while `ACTIVE`, immediately audition the weakest remaining `> 3s` beds, ambiences, secondary SFX, and live Playwright WebAudio multi-camera flows cold via `read_file`, append `Q[n+1]..Q[n+3]`, and keep elevating (enforced by `.agents/hooks.json`).
2. **Sideways Peer Challenge & Sanctioned Blockers:** Spot a `main.ts` unhooked callback, Broadcast cut clipping a stinger or VO tail, or visual defect in live Playwright PNGs? Message **BOTH** that pod (with exact file/line/ms/pixel proof) **AND** Lead (`ffcb9624`) immediately. Need Producer ear direction or asset generation access? Escalate cleanly via `BLOCKED_ON_PRODUCER`.
3. **Replicate Live Gold Wins:** Check `.agents/gold_exemplars.md` after every compaction.
