# THE CLASSICS — Classic Card Games

A tactile, offline-capable 3D Web PWA parlor built with **Vite + TypeScript + Three.js + Blender 5.3.0** and real full-band acoustic studio audio.

## Flagship Playable Now — 01 Go Fish
- **Dual Rule Presets:**
  - **Club Rules (Default):** 3-of-a-Kind Trios, Cap 4th, Clean Out bonus, Call the Hook double-stakes wagers, Rack Tells, Auto-Pond, 2P/3P tables, Quick / Standard / Grand target lengths.
  - **Classic Traditional:** 1-tap switch to pure 4-card Books.
- **Four Complete 52-Card Collector Decks (Live 1-Tap Switcher at the Table):**
  - `Classic Crisp` · `4-Color Pro` · `Reef Nautical Collector` · `Cozy Botanical Parlor`
- **Four Living 3D Parlor Worlds with Bespoke Inlaid Tabletops:**
  - `Sunken Coral Reef` (live glass porthole aquarium & animated underwater caustic light)
  - `Cat Café Parlor` (Art-Nouveau gilded botanical medallion)
  - `Moonlit Conservatory` (engraved Celestial Astrolabe & glowing wrought-iron lantern)
  - `Retro Arcade Diner` (1950s Art-Deco chrome starburst & brass service bell)
- **Zero-Peek Honest AI & Coaching Suite:**
  - 4 difficulty tiers (`Cozy`, `Club`, `Sharp`, `Master`) strictly derived from observable public turn history.
  - Visual How to Play folio, Live Coach Hints, Undo, Post-Hand Master-Solver Analysis, Card-by-Card Replay Scrubber, Seeded Daily Club Challenges with 7-day wax-seal streaks, and Collector Trophies.

## Upcoming Parlor Roster
`02 Classic War` · `03 Crazy Eights` · `04 Old Maid` · `05 Gin Rummy` · `06 Hearts`

## Run Locally
```bash
npm install
npm run build
npx vite preview --port 4173
```

## Verify
```bash
npm run typecheck
npm run test:unit
node scripts/verify-audio.mjs
node tests/e2e/verify-browser.mjs
```

See [CREDITS.md](./CREDITS.md) for music and sound attributions.
