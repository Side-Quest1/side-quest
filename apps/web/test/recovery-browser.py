"""Exercise password recovery using the disposable loopback Mailpit inbox."""
import html, json, os, re, time
from urllib.parse import urlsplit, quote
from urllib.request import urlopen
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect

mailpit = os.environ["SIDEQUEST_MAILPIT_URL"]
assert urlsplit(mailpit).hostname in ("127.0.0.1", "localhost")
origin = "http://127.0.0.1:3409"
email = f"release-{uuid4()}@example.test"
first_password, new_password = f"QA-{uuid4()}Ab1!", f"QA-{uuid4()}Ab1!"

def read(path):
    with urlopen(mailpit + path, timeout=5) as reply:
        return json.load(reply)

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True)
    page = browser.new_page()
    def button(name):
        return page.get_by_role("button",name=name,exact=True)
    page.goto(origin)
    page.get_by_label("Email",exact=True).fill(email)
    page.get_by_label("Password",exact=True).fill(first_password)
    button("Create account").click()
    button("Set up my SideQuest").click()
    page.get_by_label("Display name",exact=True).fill("Release Recovery")
    button("Continue").click()
    button("Finish setup for now").click()
    button("Profile").click()
    button("Sign out").click()
    page.get_by_label("Email",exact=True).fill(email)
    button("Email password reset link").click()
    expect(page.get_by_text("Check your email for a recovery link.",exact=True)).to_be_visible()
    for _ in range(12):
        matching = [m for m in read("/api/v1/messages")["messages"]
                    if any(r.get("Address") == email for r in m["To"]) and "password" in m["Subject"].lower()]
        if matching: break
        time.sleep(0.8)
    assert matching, "Local Mailpit did not receive a recovery email"
    msg = read("/api/v1/message/" + quote(matching[0]["ID"], safe=""))
    links = re.findall(r'href="([^"]+)"', msg["HTML"])
    recovery = next(html.unescape(link) for link in links if "/auth/v1/verify?" in link)
    target = urlsplit(recovery)
    assert target.hostname == "127.0.0.1" and target.port == 55821
    try:
        page.goto(recovery, wait_until="domcontentloaded")
    except Exception:
        raise AssertionError("Local recovery link navigation failed") from None
    button("Profile").click()
    page.get_by_role("button",name="Account security",exact=False).click()
    page.get_by_label("New password",exact=True).fill(new_password)
    button("Update password").click()
    expect(page.get_by_text("Password updated.",exact=True)).to_be_visible()
    button("Sign out").click()
    page.get_by_label("Email",exact=True).fill(email)
    page.get_by_label("Password",exact=True).fill(new_password)
    button("Sign in").click()
    expect(page.get_by_role("navigation",name="Main")).to_be_visible()
    print("PASS local Mailpit recovery, PKCE session, password update and re-login")
    browser.close()
