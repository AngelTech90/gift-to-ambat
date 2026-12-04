#!/usr/bin/env python3
"""Normalize raw animation strips to the app's sprite pipeline model.

Input (argv[1] JSON): {"jobs": [{"strip", "out", "targetH", "fps", "loop"}]}
Each raw strip (from slice-strip.py, square cells, trimmed content) is scaled
with the same integer nearest-neighbour zoom the sprite importer uses
(factor = min(targetH // cellH, canvas // cellW)), then every frame is padded
into a canvas x canvas cell, bottom-centred at the baseline (90% height).

Output: <out>.png (N cells of canvas x canvas) + <out>.json metadata:
{"file", "frames", "frameW", "frameH", "fps", "loop"} — validated by
src/client/spriteAnimation.ts validateStrip().
"""

import json
import sys

import numpy as np
from PIL import Image

CANVAS = 256
BASELINE = 230


def main() -> int:
    payload = json.loads(sys.argv[1])
    for job in payload['jobs']:
        strip = Image.open(job['strip']).convert('RGBA')
        meta_path = job['strip'].rsplit('.', 1)[0] + '.json'
        try:
            meta = json.load(open(meta_path))
            n = int(meta['frames'])
            cell = int(meta['frameW'])
            assert int(meta['frameH']) == cell
        except Exception:
            n = strip.width // strip.height
            cell = strip.height
        arr = np.array(strip)
        assert arr.shape[1] == cell * n, f'{job["strip"]}: width {arr.shape[1]} != {cell}*{n}'

        factor = max(1, min(job['targetH'] // cell, CANVAS // cell))
        if factor > 1:
            arr = np.repeat(np.repeat(arr, factor, axis=0), factor, axis=1)
        ch = cell * factor

        out = np.zeros((CANVAS, CANVAS * n, 4), dtype=np.uint8)
        off_y = max(0, BASELINE - ch)
        off_x = max(0, (CANVAS - ch) // 2)
        for i in range(n):
            cell_img = arr[:, i * ch:(i + 1) * ch]
            out[off_y:off_y + ch, i * CANVAS + off_x:i * CANVAS + off_x + ch] = cell_img

        out_path = job['out']
        Image.fromarray(out, 'RGBA').save(out_path)
        meta = {
            'file': f'/assets/anim/{out_path.rsplit("/", 1)[-1]}',
            'frames': n,
            'frameW': CANVAS,
            'frameH': CANVAS,
            'fps': int(job['fps']),
            'loop': bool(job['loop']),
        }
        with open(out_path.rsplit('.', 1)[0] + '.json', 'w') as f:
            json.dump(meta, f, indent=2)
        print(f"ok {out_path} ({n} frames, cell {cell}->{CANVAS}, zoom x{factor})")
    return 0


if __name__ == '__main__':
    sys.exit(main())
