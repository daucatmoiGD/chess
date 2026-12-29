# Testing
## Automated
`npm test` (Node 18+): rules (castling, en passant, promotion, mate, stalemate, draws), PGN/FEN, UCI parsing,
classification, tactics, positional features, coach text, all opening lines and traps, puzzle legality, bot plan, data validation.

## Verified in headless Chromium (v1.0.0)
Engine builds full/lite/single/asm (1–2 threads), game review, coach lesson and exercises, bot as White and Black,
undo/resign, opening search, custom opening save/analyze/check, puzzle solving, drag move and under-promotion,
theme persistence, backup export/import, offline reload including the full engine, 390 px layout, no console errors.

## Manual checklist after deploying
Do the five checks in README "Kiểm tra sau khi deploy", then repeat on your phone.
