#!/usr/bin/env python3
"""Slice an animation strip from a sprite sheet.

Input (argv[1] JSON):
  {
    "sheet": "path/to/sheet.png",
    "frames": [[x, y, w, h], ...],   # one rect per frame, in order
    "bg": ["#rrggbb", ...],          # background colours to remove (flood from borders)
    "out": "path/to/out.png",        # horizontal strip, all frames in one cell size
    "fps": 8,
    "loop": true,
    "publicPath": "/assets/anim/x.png"   # optional, written into the meta json
  }

Writes:
  out.png       strip: N cells side by side, each cell = max frame w x max frame h,
                frames bottom-centred, transparent background
  out.json      {"file", "frames", "frameW", "frameH", "fps", "loop"}  (validated by spriteAnimation.ts)

No resampling: pixels are copied 1:1. Scaling happens in CSS (integer scale).
"""

import json
import sys

import numpy as np
from PIL import Image


def hex_to_rgb(h: str):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def knock_out_background(arr: np.ndarray, bgs, tol: int = 48) -> None:
    """Flood-fill from the crop border through pixels close to any bg colour."""
    h, w = arr.shape[:2]
    dist = np.min([np.abs(arr[:, :, :3].astype(int) - np.array(b)).sum(axis=2) for b in bgs], axis=0)
    is_bg = (dist <= tol) & (arr[:, :, 3] > 0)
    visited = np.zeros((h, w), dtype=bool)
    stack = [(0, x) for x in range(w)] + [(h - 1, x) for x in range(w)]
    stack += [(y, 0) for y in range(h)] + [(y, w - 1) for y in range(h)]
    while stack:
        y, x = stack.pop()
        if y < 0 or y >= h or x < 0 or x >= w or visited[y, x]:
            continue
        visited[y, x] = True
        if not is_bg[y, x]:
            continue
        arr[y, x, 3] = 0
        stack.extend([(y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)])


def main() -> int:
    spec = json.loads(sys.argv[1])
    sheet = Image.open(spec['sheet']).convert('RGBA')
    bgs = [hex_to_rgb(c) for c in spec.get('bg', [])] or [tuple(sheet.getpixel((0, 0))[:3])]

    crops = []
    for (x, y, w, h) in spec['frames']:
        if x < 0 or y < 0 or x + w > sheet.width or y + h > sheet.height:
            print(f'rect outside sheet: {(x, y, w, h)}', file=sys.stderr)
            return 4
        arr = np.array(sheet.crop((x, y, x + w, y + h))).copy()
        if spec.get('flipX'):
            # Mirror before background knockout: flood fill runs from the
            # (still rectangle) borders, so it works identically either way.
            arr = arr[:, ::-1]
        if spec.get('key'):
            # Global chroma-key: clear every pixel close to a bg colour, not
            # just border-connected ones. For hollow sprites where the
            # background shows through the silhouette.
            for b in bgs:
                dist = np.abs(arr[:, :, :3].astype(int) - np.array(b)).sum(axis=2)
                arr[dist <= spec.get('tol', 40), 3] = 0
        else:
            knock_out_background(arr, bgs)
        crops.append(arr)

    # Trim each frame to its own content, then place in a common cell (bottom-centred).
    boxes = []
    for arr in crops:
        ys, xs = np.where(arr[:, :, 3] > 8)
        boxes.append((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1) if len(xs) else (0, 0, 1, 1))
    cell_w = max(b[2] - b[0] for b in boxes)
    cell_h = max(b[3] - b[1] for b in boxes)
    if spec.get('square'):
        side = max(cell_w, cell_h)
        cell_w = cell_h = side

    n = len(crops)
    strip = np.zeros((cell_h, cell_w * n, 4), dtype=np.uint8)
    for i, (arr, (x0, y0, x1, y1)) in enumerate(zip(crops, boxes)):
        content = arr[y0:y1, x0:x1]
        ch, cw = content.shape[:2]
        off_x = i * cell_w + (cell_w - cw) // 2
        off_y = cell_h - ch                         # bottom-aligned: feet stay on one line
        strip[off_y:off_y + ch, off_x:off_x + cw] = content

    out = spec['out']
    Image.fromarray(strip, 'RGBA').save(out)
    meta = {
        'file': spec.get('publicPath', out),
        'frames': n,
        'frameW': int(cell_w),
        'frameH': int(cell_h),
        'fps': int(spec['fps']),
        'loop': bool(spec['loop']),
    }
    with open(out.rsplit('.', 1)[0] + '.json', 'w') as f:
        json.dump(meta, f, indent=2)
    print(f'ok {out} ({n} frames, cell {cell_w}x{cell_h}, {spec["fps"]} fps, loop={spec["loop"]})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
