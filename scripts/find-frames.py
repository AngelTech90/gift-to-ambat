#!/usr/bin/env python3
"""Find sprite frame candidates on a sheet region.

Usage:
  python3 scripts/find-frames.py <sheet.png> [--bg #hex,#hex] [--region x,y,w,h] [--zoom N] [--out /tmp/overview.png]

Prints connected-component bounding boxes (after background knockout), sorted
top-to-bottom / left-to-right, one per line: x,y,w,h. Also renders a zoomed
overview with grid + boxes so frames can be picked visually.
"""

import argparse
import sys

import numpy as np
from PIL import Image, ImageDraw


def hex_to_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def knockout(arr, bgs, tol=48):
    """Flood-fill from the region border through pixels close to any bg colour."""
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


def erode(alpha):
    """1px 4-neighbour erosion — breaks thin anti-aliased bridges between sprites."""
    a = alpha > 8
    m = a.copy()
    m[1:, :] &= a[:-1, :]
    m[:-1, :] &= a[1:, :]
    m[:, 1:] &= a[:, :-1]
    m[:, :-1] &= a[:, 1:]
    return (m * 255).astype(np.uint8)


def components(alpha, min_px=12):
    """4-connected components of non-transparent pixels; returns bboxes."""
    h, w = alpha.shape
    labels = np.zeros((h, w), dtype=np.int32)
    nxt = 0
    boxes = []
    for y in range(h):
        for x in range(w):
            if alpha[y, x] > 8 and labels[y, x] == 0:
                nxt += 1
                stack = [(y, x)]
                labels[y, x] = nxt
                miny = maxy = y
                minx = maxx = x
                count = 0
                while stack:
                    cy, cx = stack.pop()
                    count += 1
                    miny, maxy = min(miny, cy), max(maxy, cy)
                    minx, maxx = min(minx, cx), max(maxx, cx)
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and alpha[ny, nx] > 8 and labels[ny, nx] == 0:
                            labels[ny, nx] = nxt
                            stack.append((ny, nx))
                if count >= min_px:
                    boxes.append((minx, miny, maxx - minx + 1, maxy - miny + 1))
    return sorted(boxes, key=lambda b: (b[1] // 16, b[0]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet')
    ap.add_argument('--bg', default='')
    ap.add_argument('--region', default='')
    ap.add_argument('--zoom', type=int, default=2)
    ap.add_argument('--out', default='/tmp/find-frames.png')
    ap.add_argument('--min-px', type=int, default=12)
    ap.add_argument('--grid', type=int, default=0, help='draw a coordinate grid every N px')
    args = ap.parse_args()

    sheet = Image.open(args.sheet).convert('RGBA')
    if args.region:
        x, y, w, h = (int(v) for v in args.region.split(','))
        region = sheet.crop((x, y, x + w, y + h))
        ox, oy = x, y
    else:
        region = sheet
        ox = oy = 0
    arr = np.array(region).copy()
    bgs = [hex_to_rgb(c) for c in args.bg.split(',') if c] or [tuple(arr[0, 0][:3])]
    knockout(arr, bgs)
    boxes = components(erode(arr[:, :, 3]), args.min_px)
    for (bx, by, bw, bh) in boxes:
        print(f'{bx + ox},{by + oy},{bw},{bh}')

    # Overview: checkerboard + boxes on a zoomed copy.
    z = args.zoom
    big = region.resize((region.width * z, region.height * z), Image.NEAREST)
    bg_img = Image.new('RGBA', big.size, (255, 255, 255, 255))
    px = bg_img.load()
    for yy in range(0, big.size[1], 8 * z):
        for xx in range(0, big.size[0], 8 * z):
            if (xx // (8 * z) + yy // (8 * z)) % 2 == 0:
                for y2 in range(yy, min(yy + 8 * z, big.size[1])):
                    for x2 in range(xx, min(xx + 8 * z, big.size[0])):
                        px[x2, y2] = (190, 190, 190, 255)
    bg_img.alpha_composite(big)
    d = ImageDraw.Draw(bg_img)
    if args.grid:
        g = args.grid * z
        for gx in range(0, big.size[0] + 1, g):
            d.line([(gx, 0), (gx, big.size[1])], fill=(255, 0, 0, 128))
            d.text((gx + 2, 2), str(gx // z + ox), fill=(255, 255, 0))
        for gy in range(0, big.size[1] + 1, g):
            d.line([(0, gy), (big.size[0], gy)], fill=(255, 0, 0, 128))
            d.text((2, gy + 2), str(gy // z + oy), fill=(255, 255, 0))
    for (bx, by, bw, bh) in boxes:
        d.rectangle([(bx * z - 1, by * z - 1), ((bx + bw) * z, (by + bh) * z)], outline=(255, 0, 0))
        d.text((bx * z, by * z - 10), f'{bx + ox},{by + oy}', fill=(200, 0, 200))
    bg_img.convert('RGB').save(args.out)
    print(f'# overview: {args.out} ({big.size[0]}x{big.size[1]})', file=sys.stderr)


if __name__ == '__main__':
    main()
