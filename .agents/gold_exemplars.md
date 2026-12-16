# LIVE GOLD EXEMPLARS & COUNTER-EXAMPLES (ON-THE-FLY POSITIVE REINFORCEMENT WALL)

> **HOW THIS FILE TRAINS THE STUDIO WHILE WE GO:**
> Generic praise (*"Great job!"*) makes AI teams complacent. Negative-only yelling suppresses one flaw while leaving the target vague.
> Whenever ANY pod lands verified `\$30–\$40` craft, Lead or the Producer pins that **exact evidence-backed behavior** below so every agent pattern-matches **MORE LIKE THIS** across compactions and waves.

---

## POSITIVE GOLD EXEMPLARS (REPLICATE THESE EXACT STANDARDS)

1. **[GOLD — Gameplay `b01840e6`] Self-Directed Deep Audit Without Being Chased:**
   - *What worked:* Proactively audited its own banter/rules before any blowup, purged `72` AI-slop lines & `101` raw `$` strings, wrote torture tests covering real card-rule edge cases, and shipped `0` post-R7 regressions with `0` Producer scoldings.
   - *Replicate:* Hunt your own lane's worst flaws *first*, back fixes with hostile edge-case tests, and never wait to be told something looks mediocre.

2. **[GOLD — Graphics `990a9287`] Visual Benchmark Ownership + Zero Idle Gaps Under Pressure:**
   - *What worked:* Zero idle gaps `>= 5m` across the entire rescue sprint, directly inspected `330+` live frames, fixed all 6 venues + 10 decks + chroma holes, and translated Producer feedback into the permanent 14-plate `docs/north_star_benchmarks/NORTH_STAR_VISUAL_AND_BROADCAST_BIBLE.md`.
   - *Replicate:* Turn subjective Producer feedback into concrete, visual, measurable targets everyone can compare against side-by-side.

3. **[GOLD — Mobile UI `e769921b`] Live Multi-Viewport Playwright Proof + Sideways Cross-Pod Catches:**
   - *What worked:* After its pre-R6 reset, ran `360×660` / `390×844` / `844×390` live browser sweeps on every pass AND immediately caught & flagged live visual/TS bugs across **4 sibling lanes** (Broadcast `p4_11`/`ov_15`, DeepCoder `ov_13`/`af_24`, Gameplay, Audio) instead of hiding in its own silo.
   - *Replicate:* Never code blind; verify live pixels across Portrait + Landscape, and immediately alert BOTH the owning pod AND Lead (`ffcb9624`) whenever you spot a peer's flaw.

4. **[GOLD — Lead `ffcb9624` & Auditor `b80bf3d8` Final-90m Surge] Direct Sensory Verification Over Green Scripts:**
   - *What worked:* Listening directly to raw MP3s caught a synthetic MIDI sax in `track_05.mp3` that automated `verify-audio.mjs PASS` missed; inspecting live R7 frames directly caught `BUG-R7-01..03` and `querySelectorAll` misses before GitHub deploy.
   - *Replicate:* Treat green test suites and verification scripts as a *floor*, never as proof of quality. Always verify with live eyes and raw ears.

---

## CONCRETE COUNTER-EXAMPLES (INSTANT REJECT — NEVER REPEAT)

1. **[ANTI-PATTERN — Blind Proxy-Metric Coding (`DeepCoder` Failure)]:** Writing `+2,100` lines + jsdom tests with **zero live Playwright renders** (failing to check `package.json` for `playwright-core`) and leaking 4 straight rounds of seat-label collisions.
2. **[ANTI-PATTERN — Premature Idle Stop / Self-Declared "Done"]:** Checking off 3 tickets on one happy-path screenshot, declaring victory with hype adjectives, and sitting idle while the sprint is still active.
3. **[ANTI-PATTERN — Green-Script Audio Illusion]:** Shipping `324/324 verify-audio.mjs PASS` while raw samples still sound thin/synthetic/`D`-level to human ears.

---
*(Lead updates this wall live after every Visual/Ear Daily whenever a pod earns a new North Star Gold Exemplar — keep curated to the sharpest 4–6 exemplars so it stays crisp and zero-bloat.)*
