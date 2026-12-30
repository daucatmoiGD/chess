# ChessMango – project status (v1.0.0)

## Completed
- UI redesign (v1.1): side rail / bottom tab bar, new design system (light and dark), player plates, Nunito font, analysis Config presets.
- Board: click/drag, promotion, legal dots, highlights, arrows, themes, three piece styles.
- Stockfish 19 (NNUE): full (split into 5 parts), lite multi/single thread, asm.js fallback; capability detection.
- Analysis: PGN (with variations)/FEN, MultiPV, eval bar, review, classifications, accuracy, critical moments, missed tactics, opening name.
- Bot: 8 levels (depth or UCI_Elo), custom Elo, colours, undo, resign, restart, styles (only without Elo limit), send to analysis.
- Coach: play against the bot with live commentary, Simple / Detailed explanation modes, retry after mistakes, hints, read-aloud; game review; move explanations, position report (material, king, activity, pawns, plans), exercises from mistakes.
- Openings: 3,865 named lines, search, explorer, 30 family guides with traps; custom openings; local users' database.
- Puzzles: 88 engine-verified puzzles + personal exercises, hints, solution, progress.
- Settings, backup/restore, PWA, offline cache with update prompt, Cloudflare `_headers`.

## In progress
Nothing.

## Known limitations
- Tested in headless Chromium only. Firefox, Safari/iOS and physical phones are untested.
- The full engine needs cross-origin isolation and a fair amount of memory; weak phones may need Lite.
- Full NNUE has no single-thread variant here: without isolation the app uses Lite single-thread.
- Coach text is rule-based: tactics detection covers common patterns and can miss deeper ideas.
- Move classes (especially Great/Brilliant) are heuristics; low review depth can change them.
- Bot Elo values are Stockfish's UCI_Elo, not calibrated human ratings.
- Puzzles come from engine games, not human games. Only 2 Deflection puzzles; other motif sets have 8. Difficulty is by length/type, not measured.
- Written guides cover 30 opening families; other lines show name, ECO and moves only.
- Chess960 and other variants are not supported. UI is English.

## Technical decisions
- Vanilla ES modules, no build step (only `scripts/build-sw.mjs` regenerates `sw.js`).
- One shared engine worker; each feature sends its own complete option set.
- Full NNUE split into <20 MB parts (Pages 25 MiB limit) by `scripts/fetch-engine.mjs` at build time, checksum-verified, cached separately from the app.
- Worker scripts served by the service worker are re-wrapped so the `#wasm-url` fragment survives.
- Own PGN parser because chess.js drops variations.

## Next steps
- Test on real iOS/Android and Firefox/Safari.
- More puzzles (especially Deflection), more opening guides.
- Vietnamese UI option; calibrate bot levels.

## v1.2
- Fixed: a move matching a shallow engine first choice was never penalised (could show "Great" for a blunder). It is now re-checked.
- Coach analyses at depth 16 or more, independent of the Analysis speed presets.
- Coach comments rewritten in a conversational voice (English), with expressions.
