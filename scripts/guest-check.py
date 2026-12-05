"""Guest access regression guard: lobby usable without an account, online screens gated."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(700)
    assert page.locator("text=Sign in for online play").count() > 0, "guest lobby missing sign-in CTA"
    page.screenshot(path="/tmp/guest-lobby.png")

    pass_play = page.get_by_role("button", name="Pass & play")
    assert pass_play.count() > 0, "guest lobby missing pass & play"
    pass_play.first.scroll_into_view_if_needed()
    pass_play.first.click()
    page.wait_for_timeout(1200)
    assert "teams" in page.url, f"pass & play did not route: {page.url}"
    page.screenshot(path="/tmp/guest-teams.png")

    page.goto(BASE + "/#/friends", wait_until="networkidle")
    page.wait_for_timeout(700)
    assert page.locator("#auth-name").count() > 0, "#/friends did not gate to auth"
    page.screenshot(path="/tmp/guest-auth-gate.png")

    browser.close()

assert not errors, errors
print("GUEST FLOW OK: lobby + pass&play open, #/friends gated, zero page errors")
