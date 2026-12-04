#!/usr/bin/env python3
"""2D sprite import worker (16-bit sheets -> piece sprites).

Driven by scripts/import-sprites.ts with a JSON payload on argv[1]:
  { outDir, baseline, canvas, slots: [{ out, sheet, x, y, w, h, bg?, targetH, flipX? }] }

Per slot: crop -> optional flip -> flood-fill background removal from crop
borders -> alpha trim -> nearest-neighbor upscale -> 256px canvas with the
sprite baseline anchored at 90% height.
"""

import json
import sys
from collections import Counter

import numpy as np
from PIL import Image


def flood_fill_background(arr: np.ndarray, bg: tuple, tol: int = 48) -> None:
    h, w = arr.shape[:2]
    dist = np.abs(arr[:, :, :3].astype(int) - np.array(bg, dtype=int)).sum(axis=2)
    is_bg = (dist <= tol) & (arr[:, :, 3] > 0)
    visited = np.zeros((h, w), dtype=bool)
    stack = []
    for x in range(w):
        stack.append((0, x))
        stack.append((h - 1, x))
    for y in range(h):
        stack.append((y, 0))
        stack.append((y, w - 1))
    while stack:
        y, x = stack.pop()
        if y < 0 or y >= h or x < 0 or x >= w or visited[y, x]:
            continue
        visited[y, x] = True
        if not is_bg[y, x]:
            continue
        arr[y, x, 3] = 0
        stack.extend([(y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)])


def trim(arr: np.ndarray):
    ys, xs = np.where(arr[:, :, 3] > 8)
    if len(ys) == 0:
        return None
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def main() -> int:
    payload = json.loads(sys.argv[1])
    canvas = payload["canvas"]
    baseline = payload["baseline"]

    for slot in payload["slots"]:
        img = Image.open(slot["sheet"]).convert("RGBA")
        crop = img.crop((slot["x"], slot["y"], slot["x"] + slot["w"], slot["y"] + slot["h"]))
        if slot.get("flipX"):
            crop = crop.transpose(Image.FLIP_LEFT_RIGHT)
        arr = np.array(crop).copy()

        if slot.get("bg"):
            raw = slot["bg"] if isinstance(slot["bg"], list) else [slot["bg"]]
            bgs = [tuple(int(c[i : i + 2], 16) for i in (1, 3, 5)) for c in raw]
        else:
            # Most common color along the crop border.
            border = np.concatenate([arr[0], arr[-1], arr[:, 0], arr[:, -1]])
            border = border[border[:, 3] > 16]
            quant = [tuple(px >> 3 for px in p[:3]) for p in border]
            (r, g, b), _ = Counter(quant).most_common(1)[0]
            bgs = [((r << 3) + 4, (g << 3) + 4, (b << 3) + 4)]

        for bg in bgs:
            flood_fill_background(arr, bg)
        # Pixel art sheets: also knock out any background-colored pixel left
        # inside the crop (safe when the sprite palette avoids the bg colors).
        for bg in bgs:
            d = np.abs(arr[:, :, :3].astype(int) - np.array(bg, dtype=int)).sum(axis=2)
            arr[d <= 48, 3] = 0
        box = trim(arr)
        if box is None:
            print(f"EMPTY {slot['out']}", file=sys.stderr)
            continue
        x0, y0, x1, y1 = box
        arr = arr[y0:y1, x0:x1]

        target_h = slot["targetH"]
        # Cap the factor by width too: wide sprites must not overflow the canvas.
        factor = max(1, min(target_h // arr.shape[0], canvas // arr.shape[1]))
        if factor > 1:
            arr = np.repeat(np.repeat(arr, factor, axis=0), factor, axis=1)

        oh, ow = arr.shape[:2]
        out = np.zeros((canvas, canvas, 4), dtype=np.uint8)
        off_x = max(0, (canvas - ow) // 2)
        off_y = max(0, baseline - oh)
        h = min(oh, canvas - off_y)
        w = min(ow, canvas - off_x)
        out[off_y : off_y + h, off_x : off_x + w] = arr[:h, :w]

        Image.fromarray(out, "RGBA").save(slot["out"])
        print(f"ok {slot['out']} ({ow}x{oh}, x{factor})")

    return 0


if __name__ == "__main__":
    sys.exit(main())
