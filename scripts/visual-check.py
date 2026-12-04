"""Browser-level visual check of the multiplayer expansion UI."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:4310"
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"console.error: {m.text}") if m.type == "error" else None)

    # 1. Auth gate renders first
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(600)
    assert page.locator("text=Create account").count() > 0, "auth gate should show register tab"
    assert page.locator("text=Duel your friends online").count() > 0, "auth subtitle"
    page.screenshot(path="/tmp/render-auth.png")

    # 2. Register a fresh player, land in the lobby with the new buttons
    suffix = page.evaluate("Math.floor(Math.random()*100000)")
    page.fill("#auth-name", f"Visual{suffix}")
    page.fill("#auth-password", "pass-123")
    page.click("text=Create account")
    page.click("button[type=submit]")
    page.wait_for_timeout(1200)
    assert page.locator("text=Active duels").count() > 0, "lobby shows Active duels"
    assert page.locator("text=Duel a friend").count() > 0, "lobby shows Duel a friend"
    assert page.locator("text=Pass & play").count() > 0, "lobby shows Pass & play"
    assert page.locator("text=Inbox").count() > 0, "lobby shows Inbox"
    page.screenshot(path="/tmp/render-lobby.png")

    # 3. Friends screen with account card + 2FA button
    page.click("text=Duel a friend")
    page.wait_for_timeout(900)
    assert page.locator("text=Signed in as").count() > 0, "account card"
    assert page.locator("text=Two-factor login").count() > 0, "2FA row"
    assert page.locator("text=Add a friend").count() > 0, "add friend section"
    page.screenshot(path="/tmp/render-friends.png")

    # 4. Inbox screen
    page.goto(BASE + "/#/inbox", wait_until="networkidle")
    page.wait_for_timeout(700)
    assert page.locator("h1", has_text="Inbox").count() > 0, "inbox heading"
    page.screenshot(path="/tmp/render-inbox.png")

    # 5. Active duels screen (both tabs)
    page.goto(BASE + "/#/duels", wait_until="networkidle")
    page.wait_for_timeout(700)
    assert page.locator("h1", has_text="Active duels").count() > 0, "duels heading"
    page.screenshot(path="/tmp/render-duels.png")

    # 6. History (finished only)
    page.goto(BASE + "/#/history", wait_until="networkidle")
    page.wait_for_timeout(700)
    assert page.locator("h1", has_text="History").count() > 0, "history heading"
    page.screenshot(path="/tmp/render-history.png")

    browser.close()

if errors:
    print("PAGE ERRORS:")
    for e in errors:
        print("  ", e)
    raise SystemExit(1)
print("VISUAL CHECK PASSED - zero page errors")
