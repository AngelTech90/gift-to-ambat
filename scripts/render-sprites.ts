/**
 * ASSET-S4 offline sprite renderer.
 *
 * For every (team, piece) slot:
 *   1. If assets-src/models/<team>/<piece>.glb exists, it is loaded and rendered.
 *   2. Otherwise a procedural 3D chess piece mesh is rendered in the team's
 *      themeColor (styled stand-in until real models replace the file, ASSET-S6).
 *
 * Output: public/assets/sprites/<team>/<piece>.png (256x256, transparent).
 * Rendering runs headless Chromium (Python Playwright) because Three.js needs WebGL.
 *
 * Usage: bun run scripts/render-sprites.ts   (builds the page bundle, then drives Chromium)
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PIECE_TYPES, TEAM_IDS, type PieceType, type TeamId } from '../src/shared/types.ts';
import { TEAMS } from '../src/client/teams.ts';

const ROOT = process.cwd();
const OUT_DIR = join(ROOT, 'public/assets/sprites');
const MODELS_DIR = join(ROOT, 'assets-src/models');
const BUNDLE = join(ROOT, '.render-bundle.js');
const DRIVER = join(ROOT, '.render-driver.py');

async function main() {
  // 1. Bundle the page-side renderer (three.js + GLTFLoader + window.__renderSprite).
  const res = await Bun.build({
    entrypoints: [join(ROOT, 'scripts/sprite-renderer-main.ts')],
    target: 'browser',
    format: 'iife',
    minify: false,
  });
  if (!res.success) {
    for (const log of res.logs) console.error(log);
    process.exit(4);
  }
  await Bun.write(BUNDLE, res.outputs[0]!);

  // 2. Emit the Python driver that loads the bundle in Chromium and renders every slot.
  const slots = [] as Array<{ team: TeamId; piece: PieceType; colorHex: string; glbBase64: string | null }>;
  for (const teamId of TEAM_IDS) {
    for (const piece of PIECE_TYPES) {
      const glbPath = join(MODELS_DIR, teamId, `${piece}.glb`);
      slots.push({
        team: teamId,
        piece,
        colorHex: TEAMS[teamId].themeColor,
        glbBase64: existsSync(glbPath) ? readFileSync(glbPath).toString('base64') : null,
      });
    }
  }

  const driver = `import base64, json, sys
from playwright.sync_api import sync_playwright

slots = json.loads(sys.argv[1])
bundle_path = sys.argv[2]
out_dir = sys.argv[3]

js = open(bundle_path, "r", encoding="utf-8").read()
html = "<!DOCTYPE html><html><head><meta charset='utf-8'></head><body><script>" + js + "</script></body></html>"

rendered = 0
from_glb = 0
failures = []

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.on("pageerror", lambda e: print("PAGEERROR:", e, file=sys.stderr))
    page.set_content(html, wait_until="load")
    page.wait_for_function("typeof window.__renderSprite === 'function'", timeout=30000)
    for s in slots:
        try:
            data_url = page.evaluate(
                "opts => window.__renderSprite(opts)",
                {"piece": s["piece"], "colorHex": s["colorHex"], "glbBase64": s["glbBase64"]},
            )
            b64 = data_url.split(",", 1)[1]
            import os
            d = os.path.join(out_dir, s["team"])
            os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, s["piece"] + ".png"), "wb") as f:
                f.write(base64.b64decode(b64))
            rendered += 1
            if s["glbBase64"]:
                from_glb += 1
        except Exception as e:
            failures.append(f"{s['team']}/{s['piece']}: {e}")
    browser.close()

print(f"Rendered {rendered} sprites ({from_glb} from GLB models, {rendered - from_glb} procedural)")
if failures:
    for f in failures:
        print("FAILED:", f, file=sys.stderr)
    sys.exit(4)
`;

  writeFileSync(DRIVER, driver, 'utf8');

  // 3. Run the driver.
  const proc = Bun.spawnSync(['python3', DRIVER, JSON.stringify(slots), BUNDLE, OUT_DIR], {
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (proc.exitCode !== 0) {
    process.exit(proc.exitCode ?? 4);
  }
}

main();
