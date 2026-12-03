#!/usr/bin/env python3
"""List sprite bounding boxes inside a sheet region.

Usage: find-frames.py <sheet> <x0> <y0> <x1> <y1> [min_size]
Background = the N most common quantized colors in the region (sheet page bg +
cell bg). Prints components sorted by row then column.
"""

import sys
from collections import Counter, deque

import numpy as np
from PIL import Image

sheet, x0, y0, x1, y1 = sys.argv[1], *map(int, sys.argv[2:6])
min_size = int(sys.argv[6]) if len(sys.argv) > 6 else 60

img = np.array(Image.open(sheet).convert("RGBA"))[y0:y1, x0:x1]
h, w = img.shape[:2]

flat = [tuple(px[:3]) for row in img[::3, ::3] for px in row if px[3] > 16]
bgs = [np.array(((r << 3) + 4, (g << 3) + 4, (b << 3) + 4)) for (r, g, b), _ in Counter(
    (p[0] >> 3, p[1] >> 3, p[2] >> 3) for p in flat).most_common(3)]

mask = np.zeros((h, w), dtype=bool)
for bg in bgs:
    d = np.abs(img[:, :, :3].astype(int) - bg).sum(axis=2)
    mask |= (d > 90)
mask &= img[:, :, 3] > 16

lbl = np.zeros((h, w), dtype=int)
comps = []
for yy in range(h):
    for xx in range(w):
        if mask[yy, xx] and lbl[yy, xx] == 0:
            cid = len(comps) + 1
            q = deque([(yy, xx)])
            lbl[yy, xx] = cid
            pts = []
            while q:
                cy, cx = q.popleft()
                pts.append((cy, cx))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and lbl[ny, nx] == 0:
                            lbl[ny, nx] = cid
                            q.append((ny, nx))
            ys = [p[0] for p in pts]
            xs = [p[1] for p in pts]
            comps.append((len(pts), min(xs) + x0, max(xs) + x0, min(ys) + y0, max(ys) + y0))

comps = [c for c in comps if c[0] >= min_size]
comps.sort(key=lambda c: (c[3] // 24, c[1]))
for i, (size, ax0, ax1, ay0, ay1) in enumerate(comps):
    print(f"#{i}: size={size} x {ax0}..{ax1} y {ay0}..{ay1} (w{ax1-ax0+1} h{ay1-ay0+1})")
