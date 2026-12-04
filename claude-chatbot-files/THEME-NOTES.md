# T14 notes (draft)

- File: `board-themes.css` (CSS only, 7 franchise themes, no image or canvas).
- Hook needed in code: set `data-franchise` on the GameScreen root from the theme source (White team by default, or the boardTheme setting).
- Class names `.board`, `.board-backdrop`, `.square.light|dark|check` are assumptions. Rename to match Board.module.css, which needs CSS Modules scoping (the Bun plugin scopes classes as Component_class_hash, so these selectors must be applied via the module map, not literal names). Do not ship as-is.
- Still needed: parallax and particles (UI-S14 allows at most 2 layers and 6 particles; none are included here).
- Colors are first-pass guesses, not sampled from the games. Check on a phone.
