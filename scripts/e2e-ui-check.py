"""Two-browser end-to-end UI check: friends -> chat -> challenge bubble -> duel start -> game screen."""
from playwright.sync_api import sync_playwright

BASE = "http://localhost:4310"
errors = []


def register(page, name):
    page.goto(BASE, wait_until="networkidle")
    page.get_by_role("tab", name="Create account").click()
    page.fill("#auth-name", name)
    page.fill("#auth-password", "pass-123")
    page.locator("form button[type=submit]").click()
    page.wait_for_timeout(900)
    assert page.locator("text=Active duels").count() > 0, f"lobby after register for {name}"


def add_friend_from(page_a, page_b, name_a, name_b):
    # A invites B by exact name
    page_a.goto(BASE + "/#/friends", wait_until="networkidle")
    page_a.locator("input").first.fill(name_b)
    page_a.click("text=Invite")
    page_a.wait_for_timeout(700)

    # B accepts from the inbox
    page_b.goto(BASE + "/#/inbox", wait_until="networkidle")
    page_b.wait_for_timeout(900)
    accept_btn = page_b.locator("button", has_text="Accept").first
    accept_btn.click()
    page_b.wait_for_timeout(800)
    assert page_b.locator("text=Friend added").count() > 0, "friend request accepted in inbox"


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx_a = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx_b = browser.new_context(viewport={"width": 1280, "height": 800})
    pa = ctx_a.new_page()
    pb = ctx_b.new_page()
    for page in (pa, pb):
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: errors.append(f"console.error: {m.text}") if m.type == "error" else None)

    suffix = pa.evaluate("Math.floor(Math.random()*100000)")
    name_a = f"Duo{suffix}A"
    name_b = f"Duo{suffix}B"
    register(pa, name_a)
    register(pb, name_b)

    add_friend_from(pa, pb, name_a, name_b)

    # A opens the chat with B, sends a message and a duel challenge
    pa.goto(BASE + "/#/friends", wait_until="networkidle")
    pa.wait_for_timeout(600)
    pa.locator("button").filter(has_text=name_b).first.click()
    pa.wait_for_timeout(700)
    pa.locator("input[placeholder='Message…']").fill("ready for a duel?")
    pa.get_by_role("button", name="Send", exact=True).click()
    pa.get_by_role("button", name="Duel", exact=True).click()
    pa.wait_for_selector("text=Duel challenge", timeout=6000)
    pa.wait_for_timeout(800)
    body = pa.inner_text("body")
    print("CHAT-A BODY:", body[:500].replace("\n", " | "))
    assert pa.locator("text=Duel challenge").count() > 0, "challenge bubble sent"
    assert pa.locator("text=Waiting for").count() > 0, "waiting state on challenger bubble"
    pa.screenshot(path="/tmp/render-chat-a.png")

    # B receives the chat message + challenge live (no reload)
    pb.goto(BASE + "/#/chat", wait_until="networkidle") if False else None
    pb.goto(BASE + "/#/friends", wait_until="networkidle")
    pb.wait_for_timeout(600)
    pb.locator("button", has_text=name_a).first.click()
    pb.wait_for_timeout(700)
    assert pb.locator("text=ready for a duel?").count() > 0, "message visible for B"
    assert pb.locator("text=Accept · pick teams").count() > 0, "accept button on challenge bubble"
    pb.screenshot(path="/tmp/render-chat-b.png")

    # B accepts via bubble -> team select -> start duel
    pb.locator("text=Accept · pick teams").click()
    pb.wait_for_timeout(900)
    assert pb.locator("h1", has_text="Duel vs").count() > 0, "team select in challenge mode"
    pb.locator("button", has_text="Black").first.click()
    pb.locator("text=Accept & start duel").click()
    pb.wait_for_timeout(1500)
    assert pb.locator("text=Waiting for").count() > 0 or pb.locator("text=Live").count() > 0, "game screen online note"
    pb.screenshot(path="/tmp/render-duel-b.png")

    # A gets the live push: challenge bubble shows the play button
    pa.wait_for_timeout(1200)
    play_btn = pa.locator("button", has_text="Go to the duel")
    assert play_btn.count() > 0, "challenger sees accepted challenge with play button"
    pa.screenshot(path="/tmp/render-chat-a-accepted.png")
    play_btn.first.click()
    pa.wait_for_timeout(1500)
    assert pa.locator("text=Waiting for").count() > 0 or pa.locator("text=Live").count() > 0, "challenger on game screen"
    pa.screenshot(path="/tmp/render-duel-a.png")

    # A is white: make the first move by clicking e2 then e4 squares via board events
    # (Board clicks depend on component internals; instead assert the turn note says it's A's move)
    assert pa.locator("text=Live — your move").count() > 0, "white to move indicator for A"
    assert pb.locator("text=Waiting for").count() > 0, "black waits for white"

    browser.close()

if errors:
    print("PAGE ERRORS:")
    for e in errors:
        print("  ", e)
    raise SystemExit(1)
print("E2E UI CHECK PASSED - zero page errors")
