"""Browser release flow against the disposable loopback Supabase stack."""
import os
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ORIGIN = "http://127.0.0.1:3409"
API = os.environ.get("SIDEQUEST_BROWSER_API", "http://127.0.0.1:55821")
assert API in {"http://127.0.0.1:55821", "http://127.0.0.1:55823"}
ARTIFACTS = Path(os.environ["SIDEQUEST_BROWSER_ARTIFACTS"])
ARTIFACTS.mkdir(parents=True, exist_ok=True)
WIDTHS = (320, 375, 390, 430, 768, 1024, 1440)


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def widths(page, screen):
    for width in WIDTHS:
        page.set_viewport_size({"width": width, "height": 844})
        page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        overflow = page.evaluate("""() => document.documentElement.scrollWidth > innerWidth
          ? [...document.querySelectorAll("main *")].filter(el => el.getBoundingClientRect().right > innerWidth + 1)
              .slice(0, 12).map(el => [el.tagName, el.className, Math.round(el.getBoundingClientRect().right)])
          : null""")
        assert overflow is None, (screen, width, overflow)
        page.screenshot(path=ARTIFACTS / f"{screen}-{width}.png", animations="disabled")


def register(page, name, retry=False):
    page.goto(ORIGIN)
    page.get_by_label("Email", exact=True).fill(f"qa-{uuid4()}@example.test")
    page.get_by_label("Password", exact=True).fill(f"Local-test-{uuid4()}")
    block_profile = retry
    if retry:
        profile_pattern = f"{API}/rest/v1/account_profiles?*"

        def fail_profile(route):
            if route.request.method != "GET" or not block_profile:
                route.fallback()
                return
            route.fulfill(status=400, json={"message": "Release test profile retry"},
                          headers={"Access-Control-Allow-Origin": ORIGIN})

        page.route(profile_pattern, fail_profile)
    button(page, "Create account").click()
    if retry:
        expect(page.get_by_text("Release test profile retry", exact=True)).to_be_visible(timeout=15000)
        expect(button(page, "Retry setup")).to_be_visible()
        block_profile = False
        button(page, "Retry setup").click()
    button(page, "Set up my SideQuest").click()
    page.get_by_label("Display name", exact=True).fill(name)
    button(page, "Continue").click()
    button(page, "Choose date of birth · DD-MM-YYYY").click()
    page.get_by_label("Date of birth (DD-MM-YYYY)", exact=True).fill("15-06-1995")
    button(page, "Save date of birth and finish").click()
    expect(page.get_by_role("navigation", name="Main")).to_be_visible()


def create(page, title):
    button(page, "Create").click()
    button(page, "Next").click()
    page.get_by_label("Title", exact=True).fill(title)
    page.get_by_label("What will you do?", exact=True).fill("An isolated release test activity.")
    button(page, "Next").click()
    page.get_by_label("Approximate area", exact=True).fill("Hyderabad")
    button(page, "Next").click()
    button(page, "approval").click()
    button(page, "Next").click()
    button(page, "Publish activity").click()
    expect(button(page, "Edit activity")).to_be_visible()
    return page.get_by_role("link", name="Activity link", exact=True).get_attribute("href")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel=os.environ.get("SIDEQUEST_BROWSER_CHANNEL", "chrome"), headless=True)
    contexts = [browser.new_context(timezone_id="Asia/Kolkata", color_scheme="light", reduced_motion="reduce",
                                    viewport={"width": 390, "height": 844}) for _ in range(2)]
    # Reject data-plane calls to any backend other than the disposable stack.
    def guard_api(route):
        target = urlsplit(route.request.url)
        assert f"{target.scheme}://{target.netloc}" == API, target.netloc
        route.continue_()
    for context in contexts:
        for namespace in ("auth", "rest", "functions"):
            context.route(f"**/{namespace}/v1/**", guard_api)
    host, guest = [context.new_page() for context in contexts]
    errors = []
    for page in (host, guest):
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("requestfailed", lambda request: print("Network failure", urlsplit(request.url).netloc, request.failure))
        page.on("response", lambda response: print("HTTP", response.status, urlsplit(response.url).netloc) if response.status >= 400 else None)

    host.goto(ORIGIN)
    expect(button(host, "Sign in")).to_be_visible()
    widths(host, "sign-in")
    register(host, "Release Host")
    register(guest, "Release Guest", retry=True)
    title = f"Release park walk {uuid4().hex[:8]}"
    link = create(host, title)
    assert link and link.startswith("/activity/")
    guest.reload()
    guest.get_by_label("Search activities or areas").fill(title)
    expect(guest.get_by_text(title, exact=True)).to_be_visible()
    widths(guest, "discover")
    button(guest, "View activity").click()
    activity = guest.locator(".sq-section").filter(
        has=guest.get_by_role("heading", name=title, exact=True)
    ).filter(has=guest.get_by_role("region", name="Your next step")).last
    actions = activity.get_by_role("region", name="Your next step")
    for width in (390, 768, 1280):
        guest.set_viewport_size({"width": width, "height": 844})
        expect(actions).to_be_visible()
        guest.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        before = actions.bounding_box()
        guest.evaluate("window.scrollTo({top: 400, behavior: 'instant'})")
        after = actions.bounding_box()
        scroll = guest.evaluate("window.scrollY")
        assert scroll > 0
        assert before and after and abs(before["y"] - after["y"] - scroll) < 1, (width, before, after)
        assert actions.evaluate("element => getComputedStyle(element).position") == "static"
    button(guest, "Request to join").click()
    expect(button(guest, "Cancel request")).to_be_visible()
    widths(guest, "pending")
    host.goto(ORIGIN + link)
    button(host, "Approve").click()
    expect(button(host, "Approve")).to_have_count(0)
    button(guest, "Alerts").click()
    expect(guest.get_by_text("Participation status: accepted", exact=False)).to_be_visible()
    guest.goto(ORIGIN + link)
    button(host, "Open quest chat").click()
    button(guest, "Open quest chat").click()
    expect(guest.get_by_text("Live", exact=True)).to_be_visible(timeout=20000)
    host.get_by_label("Message", exact=True).fill("See you at the park.")
    button(host, "Send").click()
    expect(guest.get_by_text("See you at the park.", exact=True)).to_be_visible(timeout=20000)
    guest.goto(ORIGIN + link)
    button(guest, "Report activity").click()
    guest.get_by_label("Reason for report").fill("Isolated release verification report.")
    button(guest, "Submit report").click()
    expect(guest.get_by_text("Report submitted.")).to_be_visible()
    button(guest, "Block host").click()
    expect(button(guest, "Open quest chat")).to_have_count(0)
    guest.goto(ORIGIN)
    button(guest, "Profile").click()
    guest.get_by_label("Bio", exact=True).fill("Release verification")
    button(guest, "Save profile").click()
    expect(guest.get_by_text("Profile saved.")).to_be_visible()
    guest.get_by_role("button", name="Appearance and notifications", exact=False).click()
    button(guest, "Theme · system").click()
    button(guest, "Theme · light").click()
    expect(guest.locator("html")).to_have_attribute("data-theme", "dark")
    guest.reload()
    expect(guest.locator("html")).to_have_attribute("data-theme", "dark")
    button(guest, "Profile").click()
    expect(guest.get_by_label("Bio", exact=True)).to_have_value("Release verification")
    widths(guest, "dark-profile")
    assert not errors, errors
    print("PASS disposable Supabase browser flow and seven widths on four screens.")
    browser.close()
