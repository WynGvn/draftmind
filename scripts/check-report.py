# Opens the live site like a phone, connects the Giggity Gang league and prints the Report Card.
import sys, json
from playwright.sync_api import sync_playwright
users = sys.argv[1:] or ['khalilisdaddy']
with sync_playwright() as p:
    b = p.chromium.launch()
    for user in users:
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('https://wyngvn.github.io/draftmind/start')
        pg.wait_for_timeout(3000)
        pg.evaluate("localStorage.clear(); localStorage.setItem('sport-v1','nfl')")
        pg.goto('https://wyngvn.github.io/draftmind/team?view=report')
        pg.wait_for_timeout(8000)
        pg.get_by_placeholder('username').fill(user)
        pg.get_by_text('Find my leagues', exact=True).click()
        pg.wait_for_timeout(5000)
        pg.get_by_text('Giggity Gang', exact=True).first.click()
        pg.wait_for_timeout(8000)
        print(f'===== {user}: TEAM LIST =====')
        print(pg.inner_text('body')[:2500])
        pg.get_by_text('(you)').first.click()
        pg.wait_for_timeout(15000)
        print(f'===== {user}: REPORT =====')
        print(pg.inner_text('body')[:6000])
        print('errors', errs[:5])
        ctx.close()
    b.close()
