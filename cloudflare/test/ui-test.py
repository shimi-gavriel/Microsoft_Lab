"""Browser test of the Cloudflare version through the local harness (Access simulated by a cookie).
Usage: python3 cloudflare/test/ui-test.py [--shots DIR]"""
import asyncio, os, socket, subprocess, sys, time, json
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
checks, fails, errors = 0, [], []


def ok(c, m):
    global checks
    checks += 1
    if not c:
        fails.append(m); print('  FAIL', m)


async def shot(pg, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True); await pg.screenshot(path=os.path.join(SHOTS, name + '.png'), full_page=True)


async def ctx_as(b, base, email, **opts):
    ctx = await b.new_context(**opts)
    await ctx.add_cookies([{'name': 'test_email', 'value': email, 'url': base}])
    pg = await ctx.new_page()
    pg.on('console', lambda m: errors.append(f'[{email}] {m.type}: {m.text}') if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errors.append(f'[{email}] pageerror: {e}'))
    return ctx, pg


async def run(p, base):
    b = await p.chromium.launch()
    # admin adds a learner
    ctx, pg = await ctx_as(b, base, 'shimi@example.com', viewport={'width': 1366, 'height': 900})
    await pg.goto(base + '/'); await pg.wait_for_selector('.wsa-user')
    box = await pg.inner_text('.wsa-user')
    ok('ניהול משתמשים' in box and 'החלפת סיסמה' not in box, 'admin user box: admin link, no password link')
    await pg.goto(base + '/admin'); await pg.wait_for_selector('#users tbody tr[data-id]')
    await pg.fill('#aMail', 'dana@example.com'); await pg.fill('#aName', 'דנה לוי'); await pg.click('#add button[type=submit]')
    await pg.locator('#users tbody tr[data-id]').nth(1).wait_for()
    ok('עוד לא נכנס' in await pg.inner_text('#users tbody tr[data-id="dana@example.com"]'), 'new user shows "not signed in yet"')
    await ctx.close()

    # a stranger
    ctx, pg = await ctx_as(b, base, 'stranger@example.com')
    await pg.goto(base + '/')
    ok('אין לכם הרשאה' in await pg.inner_text('body'), 'stranger sees the no-access page')
    await shot(pg, 'cf-01-denied')
    errors[:] = [e for e in errors if '403' not in e]
    await ctx.close()

    # the learner studies
    ctx, pg = await ctx_as(b, base, 'dana@example.com', viewport={'width': 1366, 'height': 900})
    await pg.goto(base + '/'); await pg.wait_for_selector('.wsa-user')
    ok('דנה לוי' in await pg.inner_text('.wsa-user') and 'ניהול' not in await pg.inner_text('.wsa-user'), 'learner box shows her name, no admin link')
    await pg.goto(base + '/#dc'); await pg.wait_for_selector('#quiz .q .opts button')
    await pg.click('#quiz .q:nth-child(1) .opts button >> nth=0')
    await pg.click('#quiz .q:nth-child(2) .opts button >> nth=0')
    await pg.locator('.wsa-status', has_text='נשמרה').wait_for(timeout=8000)
    await pg.goto(base + '/#lessons'); await pg.wait_for_timeout(200)
    await pg.reload(); await pg.goto(base + '/#dc'); await pg.wait_for_selector('#quiz .q')
    n = await pg.evaluate("document.querySelectorAll('#quiz .explain:not([hidden])').length")
    ok(n == 2, f'answers restored from the server after reload ({n})')
    await shot(pg, 'cf-02-site')
    # sign out clears the browser and goes to Access logout
    await pg.click('.wsa-out'); await pg.wait_for_url('**/cdn-cgi/access/logout')
    ok(True, 'sign-out goes to Access logout')
    await ctx.close()

    # admin sees it on the dashboard
    for name, opts in [('desktop', {'viewport': {'width': 1366, 'height': 900}}), ('phone', {'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True, 'device_scale_factor': 2}), ('dark', {'viewport': {'width': 1280, 'height': 900}, 'color_scheme': 'dark'})]:
        ctx, pg = await ctx_as(b, base, 'shimi@example.com', **opts)
        await pg.goto(base + '/admin'); await pg.wait_for_selector('#users tbody tr[data-id="dana@example.com"]')
        row = await pg.inner_text('#users tbody tr[data-id="dana@example.com"]')
        if name == 'desktop':
            ok('פעיל' in row and '2/360' in row, f'dashboard shows dana active with 2 quiz answers: {row!r}')
            ok('חקירות' in await pg.inner_text('#users thead') and '0/5' in row, 'dashboard has the investigation room column')
            ok('כניסה לאתר' in await pg.inner_text('#audit') and 'ניסיון כניסה בלי הרשאה' in await pg.inner_text('#audit'), 'log shows visits and the denied attempt')
            await pg.click('#users tbody tr[data-id="dana@example.com"] [data-toggle]')
            await pg.click('tr.actions-row [data-act="toggle"]'); await pg.wait_for_selector('.modal')
            await pg.click('.modal .btn.danger'); await pg.locator('#users tbody tr[data-id="dana@example.com"]', has_text='מושבת').wait_for()
            ok(True, 'admin disables dana from the page')
        ov = await pg.evaluate('document.documentElement.scrollWidth - Math.min(innerWidth, screen.width)')
        ok(ov <= 1, f'{name}: admin page fits ({ov}px)')
        await shot(pg, f'cf-03-admin-{name}')
        await ctx.close()
    await b.close()


async def main():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
    proc = subprocess.Popen(['node', '--no-warnings', os.path.join(HERE, 'harness.mjs'), '--serve', str(port)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(100):
        try: socket.create_connection(('127.0.0.1', port), timeout=0.2).close(); break
        except OSError: time.sleep(0.1)
    try:
        async with async_playwright() as p:
            await run(p, f'http://127.0.0.1:{port}')
    finally:
        proc.terminate()
    real = [e for e in errors if 'status of 403' not in e]
    ok(not real, 'no console errors or CSP violations:\n    ' + '\n    '.join(real[:10]))
    print(f'cloudflare ui: {checks} checks, {len(fails)} failures')
    sys.exit(1 if fails else 0)

asyncio.run(main())
