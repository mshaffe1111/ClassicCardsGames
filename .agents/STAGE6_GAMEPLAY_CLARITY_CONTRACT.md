# STAGE 6 — GAMEPLAY CLARITY, STICKY CAMERAS, HUMAN TEMPO & $30 FUN-FACTOR CONTRACT
> **WINDOW:** `10:48 AM -> 12:18 PM EST` (`15:48Z -> 17:18Z`, **90 MINUTES NON-STOP**)
> **PRODUCER MANDATE:** *"Gameplay moves around too much and makes things too confusing. It's like reading a book... Lock it on the character that is playing... Once we start off with a view, we can stay with that view until something else changes... make sure it is undeniably known what is going on because right now we write in small fonts... feels a bit robotic... slow it down just a tad more... big push for gameplay, fun factor, broadcast viewing, presentation, and vibe."*

---

## 1. THE 6 NON-NEGOTIABLE STAGE 6 LAWS (ALL 8 GAMES)

### LAW 1 — STICKY STAGE / ZERO MID-TURN CAMERA PING-PONG
- **Pick ONE clean camera view for the hand/phase and STAY LOCKED ON IT** until a genuine dramatic scene change occurs (`min >= 6,000–10,000ms` sticky hold between major angle shifts; **ZERO** routine `Overhead -> Iso -> Macro -> Chip Rail -> Overhead` bouncing inside a single turn!).
- **Multi-Rival Routine Play (`Hold'em`, `Hearts`, `Crazy Eights`, `Go Fish` Hero Turn):** Stay **LOCKED** on Studio Monitors (`2-Up / 3-Up / 5-Up`) + Overhead Felt (or hand-opening Seated `0°` + Corner PiP `Plate 15` / RedZone `Plate 20` rotated cleanly *between hands*, NEVER thrashing mid-turn!). Highlight the active rival's monitor with a crisp golden `ON AIR` frame so every move unfolds right in front of the player without moving the camera!
- **2-Player / Dealer Tables (`Blackjack`, `Gin Rummy`, `Classic War`, `2P Old Maid`):** Stay **LOCKED** on straight-on `0°` Rival/Dealer + Felt (`01b/02b/03c/12`) through routine play! Cut ONCE only on true dramatic moments (`I DECLARE WAR!` 4th-card flip, Old Maid Donor Pluck / Final-2, Gin Knock/Laydown, Poker All-In / River Showdown).
- **Zero-Ping-Pong KPI:** `<= 0` involuntary mid-turn camera cuts during routine turns in `Hold'em`, `Hearts`, `Crazy Eights`, `Gin Rummy`, `Blackjack`, and `War`; `<= 1` single clean `Asker -> Target` cut on Go Fish CPU-asks-CPU!

### LAW 2 — PRODUCER'S EXACT GO FISH FLOW (ZERO CAMERA THRASHING + REAL HUMAN AGENCY)
1. **Fix `src/main.ts:2210/4525` Go Fish 3P Dual Monitors:** Exempt BOTH `mode === 'interactive_target'` AND `(gameId === 'go_fish' && !mode)` so 3P/4P Go Fish Hero turns show crisp 2-Up/3-Up `0°` target monitors cleanly!
2. **CPU Asks YOU:** Lock camera on the asking CPU (`0°` straight-on) -> show **BIG BOLD `22–26px` CALLOUT**: **`GUS -> YOU: "GOT ANY 7s?"`** -> lift & glow your matching cards -> **WAIT FOR YOU TO TAP** a big clear tactile CTA (**`[Hand Over Two 7s]`** or **`[Say "Go Fish!"]`**) instead of silently stealing cards from your hand!
3. **CPU A Asks CPU B (2-Beat Flow, ZERO Bounce-Back!):**
   - **Beat 1 (`~1,850ms` calm hold on CPU A):** Lock on **CPU A** (`0°` straight-on) with big bold **`GUS -> CLEO: "GOT ANY 7s?"`** + crisp `[7]` card icon.
   - **Beat 2 (`~1,950ms` single clean cut to CPU B — DO NOT bounce back to CPU A!):**
     - **Hit:** **`CLEO: "HERE'S TWO 7s!"`** + visible glowing **face-up 3D card flight** across felt + cheerful acoustic catch chime!
     - **Miss:** **`CLEO: "GO FISH!"`** + visible **card drawn from Ocean pond** + wooden pond-plop foley!
   - Stay locked calmly through completion before advancing once to the next actor.

### LAW 3 — KILL "READING A BOOK" (ONE UNDENIABLE `20–24px` HERO ACTION STAGE CALLOUT)
- **BAN competing tiny `10–13px` text walls** (never stack simultaneous chyrons + whisper pills + top ticker text + stat cards during active play!).
- Render **ONE single, unmistakable, high-contrast Hero Action Stage Plaque (`>= 20–24px` headline, `<= 7` words max!)** with inline card/suit visual chips (`[7♥]`, `[Q♠]`, `[8♦]`, `[A♠ K♦ 9♣]`) parked cleanly off all cards and faces:
  - *Go Fish:* `GUS ▸ CLEO: "GOT ANY 7s?"` / `CLEO: "GO FISH!"` / `CLEO GIVES TWO 7s!`
  - *Hold'em:* `GUS RAISES TO $60` / `CLEO CALLS $60` / `HANK FOLDS` / `FLOP: A♠ K♦ 9♣`
  - *Hearts:* `CLEO LEADS 4♣` / `GUS DROPS Q♠ (+13!)` / `HECTOR WINS TRICK`
  - *Crazy Eights:* `ROCCO PLAYS 8♥ — SUIT: SPADES ♠` / `SUNNY DRAWS 2`
  - *Old Maid:* `CLEO DRAWS FROM GUS` / `MATCH! PAIR OF 9s!` / `NO MATCH — SAFE`
  - *Gin Rummy:* `CLEO TAKES 8♦` / `CLEO DISCARDS K♠`
  - *Blackjack:* `DEALER FLIPS 9♣ → 19` / `DEALER BUSTS (24)!` / `YOU WIN +$50`
  - *War:* `GUS K♠ vs YOU A♥ — YOU WIN!`
- **Minimum Readability Floor:** Primary action CTAs & prompts **`>= 16–20px`**, Hero Action Callout **`>= 20–24px`**, zero `< 13px` essential gameplay info anywhere!

### LAW 4 — CALMER HUMAN-SPEED TEMPO & ZERO ROBOTIC METRONOME
- Slow default **`Broadcast`** pace **`+25%–35%` calmer** than Stage 5 so every card, bet, pass, and trick is effortless to follow (`medianCpuTurnMs` target: **`2,800–4,200ms`**; `Fast` mode remains opt-in in Settings, `Relaxed` even calmer!).
- **Every Rival Turn Follows 3 Human Beats (Varied, Non-Robotic!):**
  1. **Natural Human Hesitation (`750ms–1,950ms` varied by difficulty/personality, NEVER identical fixed intervals!):** Active rival lights up `ON AIR`, glances down at their hand with subtle organic head-tilt/blink + soft card-fan rustle foley (`0` voices!).
  2. **Visible Physical Action (`520–680ms` springy 3D arc + tactile foley):** Card glides face-up/visibly onto felt (never teleporting!) or clay chips slide into the pot + golden arrival highlight rim (`1.0–1.4s`) on the just-played/winning card!
  3. **Calm Comprehension Hold (`1,350ms–1,850ms` stillness!):** Hold the board, big callout, and glowing card completely STILL so the human absorbs the play before the next seat begins!

### LAW 5 — TACTILE $30 VIBE, IMPACT JUICE & ACOUSTIC STORYTELLING (ZERO VOICES!)
- **Tactile Card/Chip Feel:** Springy ease-out arcs, `+14mm` arrival lift & golden rim glow on just-played/winning cards, floating felt event pops (`+1 BOOK`, `PAIR OF 9s`, `+13 Q♠!`, `WILD ♠`, `YOU WIN +$100`), and subtle celebratory table/light pulse on big plays (`+0` draws, `<= 20` draws, `NON_AUDIO_MB <= 35.00 MB`).
- **Acoustic Storytelling (`0` Voices, `<= 15.50 MB`):** Distinct, warm physical foley so your ears recognize Check vs Call vs Raise vs Fold, Go Fish Hit vs Pond Plop, Hearts `Q♠` drop, Wild `8`, Book/Pair laydown, and soft pre-action rival card-rustle during human hesitation pauses!

### LAW 6 — ZERO REGRESSIONS ON STAGE 5 GOLD MASTER GATES
- Maintain `100%` of Stage 5 hard floors: **`4/4` `NORTH_STAR_GATE_V2=PASS` (`0` gaps)**, **`ZONAL_BLUR_GATE=PASS` (`0` blur fails, `0` clones, `0` topBlackBand)**, **`0` circular UI frames**, **`0` voices**, **`173/173` Audio `<= 15.50 MB`**, **`NON_AUDIO_MB <= 35.00 MB`**, **`TSC=0`**, **`42/42+` Vitest PASS**, **`0` console/404 errors**!

---

## 2. DISJOINT STUDIO LANE OWNERSHIP (`10:48 AM -> 12:18 PM EST` — ZERO IDLE SEATS)
- **Lead (`ffcb9624`):** `src/main.ts`, `.agents/**`, atomic `dist/` builds (`C1 ~11:25 AM`, `Gold Master ~12:04 PM`), GitHub Pages deploy (`<= 12:18 PM`).
- **Gameplay (`b01840e6`):** `src/games/**` (`ActionStatementEngine.ts`, `MultiGameController.ts`, `go-fish/**`, `TvBroadcastDirectorEngine.ts`, all 8 game rules/AI pacing), `src/core/{catalog,types}.ts`, `src/storage/saveStore.ts`.
- **Broadcast (`7e20b448`):** `src/presentation/**` (Sticky Stage zero-ping-pong camera rules, Go Fish 2-Beat Asker->Responder choreographer, `20–24px` Hero Action Stage Plaque with inline card chips, `15_poker_allin` crest polish).
- **Mobile UI (`e769921b`):** `src/ui/**`, `src/styles/{app,tokens}.css` (Kill book-reading text walls, `>= 16–22px` readable prompts/buttons, interactive Go Fish `[Hand Over]`/`[Go Fish!]` CTA, giant Crazy Eights active suit badge, floating felt event pops, residual Velvet Gin & Landscape BJ label fixes).
- **Graphics #1 (`990a9287`):** `src/scene/**` (`520–680ms` readable springy 3D card-flight arcs, golden arrival highlight rim on just-played/winning cards, face-up Go Fish transfer & Gin discard arcs, natural pre-action thinking glances/head-tilts, impact glow micro-juice, `<= 20` draws, `NON_AUDIO_MB <= 35.00`).
- **Audio & Tactile Rhythm (`086ef4f8`):** `src/audio/**`, `public/audio/**` + **Cross-Lane Audio-Visual Rhythm & Tempo Sync QA** (semantic physical foley distinctions + subtle pre-action rival card-rustle + live 8-game audio-visual beat alignment audit).
- **Principal Auditor (`b80bf3d8`):** Cold live foreground multi-turn human playtesting across ALL 8 games verifying Camera Stability, `20–24px` Readability, `2.8–4.2s` Non-Robotic Tempo, Go Fish 2-Beat & Human Reply flow, plus all Stage 5 regression gates.
- **Exec Driver (`efbf4953`):** Automated `stage6_clarity_and_tempo_gate.mjs` across ALL 8 games + continuous `tsc`/Vitest/budget/blur watchdog + studio velocity driver.
