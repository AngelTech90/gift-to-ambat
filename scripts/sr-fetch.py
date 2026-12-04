#!/usr/bin/env python3
"""Fetch Spriters Resource sheet images through the user's real Chrome (CDP).

The user's Chrome session has already cleared the Cloudflare challenge, so
navigating tabs inside it reaches sheet pages and image hosts directly.
Only a dedicated new tab is used; existing tabs are never touched.

Usage: python3 scripts/sr-fetch.py <jobs.json>
jobs.json: [{ "url": <sheet/asset/search page>, "out": <filename in assets/>,
              "pick": "sheet" | "links" }]
  - pick=sheet  -> find the full sheet <img> and download it to out
  - pick=links  -> dump candidate asset/sheet links as JSON (for searches)
"""

import base64
import json
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ASSETS = Path.home() / "gift-to-ambat/assets"


def wait_clear(page, timeout=40):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if "moment" not in page.title().lower():
            return True
        page.wait_for_timeout(2000)
    return False


def main() -> int:
    jobs = json.loads(Path(sys.argv[1]).read_text())
    results = []

    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        ctx = browser.contexts[0]
        page = ctx.new_page()

        for job in jobs:
            url, out, pick = job["url"], job.get("out", ""), job.get("pick", "sheet")
            try:
                page.goto(url, wait_until="domcontentloaded", timeout=60000)
                ok = wait_clear(page)
                if not ok:
                    results.append({"url": url, "ok": False, "error": "cloudflare"})
                    continue

                if pick == "links":
                    for _ in range(8):
                        page.mouse.wheel(0, 3000)
                        page.wait_for_timeout(600)
                    contains = job.get("contains", "")
                    links = page.eval_on_selector_all(
                        "a[href*='/asset/'], a[href*='/sheet/']",
                        "els => els.map(e => ({href: e.href, text: e.textContent.trim().slice(0,80)}))",
                    )
                    seen, uniq = set(), []
                    for l in links:
                        if contains and contains not in l["href"]:
                            continue
                        key = l["href"].split("#")[0]
                        if key not in seen:
                            seen.add(key)
                            uniq.append({"href": key, "text": l["text"]})
                    results.append({"url": url, "ok": True, "links": uniq[:60]})
                    continue

                # Find the full-size sheet image. Images lazy-load: poll briefly.
                img_url = None
                for _ in range(10):
                    img_url = page.evaluate(
                        """() => {
                            const cands = [...document.querySelectorAll('img')]
                                .map(i => i.src)
                                .filter(s => /\\/media\\/(assets|sheets)\\/.*\\.(png|gif)(\\?|$)/.test(s));
                            return cands[0] || null;
                        }"""
                    )
                    if img_url:
                        break
                    page.wait_for_timeout(800)
                if not img_url:
                    results.append({"url": url, "ok": False, "error": "no sheet image"})
                    continue

                b64 = page.evaluate(
                    """async (u) => {
                        const r = await fetch(u, {credentials: 'include'});
                        if (!r.ok) return null;
                        const buf = await r.arrayBuffer();
                        let s = '';
                        const bytes = new Uint8Array(buf);
                        const chunk = 0x8000;
                        for (let i = 0; i < bytes.length; i += chunk)
                            s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
                        return btoa(s);
                    }""",
                    img_url,
                )
                if not b64:
                    results.append({"url": url, "ok": False, "error": f"image fetch failed {img_url}"})
                    continue

                ASSETS.mkdir(parents=True, exist_ok=True)
                ext = ".gif" if img_url.endswith(".gif") else ".png"
                path = ASSETS / (out + ext)
                path.write_bytes(base64.b64decode(b64))
                results.append({"url": url, "ok": True, "img": img_url, "saved": str(path),
                                "bytes": len(base64.b64decode(b64))})
            except Exception as e:
                results.append({"url": url, "ok": False, "error": str(e)[:200]})

        page.close()

    for r in results:
        print(json.dumps(r))
    return 0


if __name__ == "__main__":
    sys.exit(main())
