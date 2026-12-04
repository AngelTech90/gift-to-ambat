# T12: five crops fixed (checked against full-resolution sheets)

| Slot | Old crop | New crop | Problem found | Fix |
|---|---|---|---|---|
| donkeykong/p (Kritter) | 0,138 34x34 | 150,141 34x42 | Old crop caught the blue Kritter colour variant | Green Kritter, isolated as its own component |
| donkeykong/r (Cranky) | 50,30 30x36 | 2,32 34x43 | Crop clipped the frame and caught frame 2 | First rocking frame, chair included, stops before frame 2 |
| minecraft/k (Steve) | 19,0 11x64 | 24,0 16x64 | Crop cut the body, leaving a sliver | Idle frame (frame 1), full body |
| sonic/b (Tails) | 8,662 38x32 | 25,662 44x34 | Crop caught the green panel and stripe | Idle frame, bg key = 3 panel colours |
| zelda/q (Zelda) | 10,72 20x24 | 11,71 18x25 | Old bg key #e800e8 was off the sheet's #ff00ff | Intro Zelda, bg key = #ff00ff |

Method: each slot found by connected-component labelling against the sheet's background colour, not by eye on a downscaled overview.

Notes:
- Cranky's sprite includes the rocking chair. That's correct for the sheet, but it makes the sprite wider than the other pieces.
- Tails is wider than tall (44x34). The import scales him 6x, so he will look large next to the other pieces. Consider a smaller targetH for b.
- Steve is a placeholder-quality source with a CC0 license for the image, but the character is Mojang's (see SOURCES-RESEARCH).
- All other slots are unchanged.
