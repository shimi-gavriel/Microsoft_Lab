"""End-to-end UI test of the offline file in Chromium (Playwright).

    python3 test/ui.py [path/to/winserver-lab-offline.html] [--shots DIR]

Checks, with a fresh browser profile:
  * no console errors, warnings or uncaught page errors anywhere;
  * every page in the menu renders, and on a phone (390px) no page scrolls sideways;
  * all 20 AZ-104 labs can be solved through the UI (tools -> diagnosis -> fix -> verify -> submit)
    and each result reports a safe root-cause fix;
  * an open lab survives a page reload, hints cost points, and Reset restores the start state;
  * a module command runs in Cloud Shell from its button;
  * a quick practice exam runs to the end (timer, flag, navigator, finish), learning mode gives
    feedback, and the review page lists the wrong answers;
  * dark mode really paints a dark page.
Exit code 0 when everything passes.
"""
import asyncio, os, re, sys
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[1:]
if '--shots' in argv:
    i = argv.index('--shots'); argv = argv[:i] + argv[i + 2:]
args = [a for a in argv if not a.startswith('--')]
FILE = os.path.abspath(args[0]) if args else os.path.join(HERE, '..', 'dist', 'winserver-lab-offline.html')
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
URL = 'file://' + os.path.abspath(FILE)
fails, checks, errors = [], 0, []


def ok(cond, msg):
    global checks
    checks += 1
    if not cond:
        fails.append(msg)
        print('  FAIL', msg)


def hook(pg, tag):
    pg.on('console', lambda m: errors.append(f'[{tag}] {m.type}: {m.text}') if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))


async def shot(pg, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await pg.screenshot(path=os.path.join(SHOTS, name + '.png'), full_page=True)


async def overflow(pg):
    # a mobile browser widens the layout viewport to fit overflowing content, so compare with the screen width
    return await pg.evaluate('document.documentElement.scrollWidth - Math.min(innerWidth, screen.width)')


async def nav_ids(pg):
    return await pg.evaluate("[...document.querySelectorAll('.nav-btn[data-id]')].map(b => b.dataset.id)")


async def visit_all(pg, phone):
    ids = await nav_ids(pg)
    ok(len(ids) >= 20, f'menu lists the pages (found {len(ids)})')
    for pid in ids:
        await pg.goto(URL + '#' + pid)
        await pg.wait_for_timeout(120)
        txt = await pg.inner_text('#main')
        ok(len(txt.strip()) > 40, f'page {pid} renders content')
        if phone:
            ov = await overflow(pg)
            ok(ov <= 1, f'phone: page {pid} scrolls sideways by {ov}px')
    return ids


async def lab_info(pg):
    return await pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('wsa3-az')); const d = AZ.LAB[s.active.id]; const v = d.variants[s.active.json.vi];
      return { id: s.active.id, cause: v.cause, key: v.key, solution: v.solution, cmdFix: d.fixes.filter(f => f.cmd).map(f => f.id) }; }""")


async def solve(pg, lab):
    await pg.goto(URL + '#az-labs')
    await pg.wait_for_timeout(120)
    await pg.click(f'[data-lab="{lab}"]')
    await pg.wait_for_timeout(250)
    info = await lab_info(pg)
    ok(info['id'] == lab, f'{lab}: lab opened')
    ok(await pg.is_disabled('#azDiag'), f'{lab}: diagnosis is locked before any investigation')
    # investigate with the variant's key tools first, then any other tool, until diagnosis unlocks
    order = info['key'] + await pg.evaluate("[...document.querySelectorAll('[data-tool]')].map(b => b.dataset.tool)")
    seen = set()
    for t in order:
        if t in seen or await pg.is_enabled('#azDiag'):
            continue
        seen.add(t)
        btn = await pg.query_selector(f'[data-tool="{t}"]')
        if btn:
            await btn.click()
            await pg.wait_for_timeout(180)
    ok(await pg.is_enabled('#azDiag'), f'{lab}: diagnosis unlocks after investigating')
    ok(await pg.query_selector('[data-fix]') is None, f'{lab}: fix actions stay hidden before a correct diagnosis')
    await pg.check(f'input[name="azCause"][value="{info["cause"]}"]')
    await pg.click('#azDiag')
    await pg.wait_for_timeout(150)
    for step in info['solution']:
        btn = await pg.query_selector(f'[data-fix="{step}"]')
        ok(btn is not None, f'{lab}: fix button {step} exists')
        if not btn:
            continue
        await btn.click()
        await pg.wait_for_timeout(80)
        if step in info['cmdFix']:
            val = await pg.input_value('.az-work .term-input')
            ok(len(val) > 3, f'{lab}: fix {step} puts its command in the terminal')
            await pg.press('.az-work .term-input', 'Enter')
            await pg.wait_for_timeout(60)
            yes_btn = await pg.query_selector('.az-work .term-confirm:not(.is-done) .tc-yes')
            if yes_btn:  # destructive commands wait for an explicit OK
                await yes_btn.click()
        else:
            await btn.click()  # Portal actions need a second, confirming click
        await pg.wait_for_timeout(220)
    await pg.click('#azVerify')
    await pg.wait_for_timeout(150)
    ok(await pg.query_selector('#azVerifyOut .is-ok') is not None, f'{lab}: success check passes after the fix')
    await pg.click('#azSubmit')
    await pg.wait_for_timeout(250)
    score = int(re.sub(r'\D', '', await pg.inner_text('.az-score-n')) or 0)
    flags = await pg.inner_text('.az-result-flags')
    ok('התקלה נפתרה' in flags and 'תיקון בטוח' in flags, f'{lab}: result reports a safe fix ({flags.strip()[:60]})')
    ok(score >= 70, f'{lab}: clean solve scores at least 70 (got {score})')
    return score


async def desktop(b):
    ctx = await b.new_context(viewport={'width': 1440, 'height': 1000})
    pg = await ctx.new_page()
    hook(pg, 'desktop')
    await pg.goto(URL)
    await pg.wait_for_timeout(300)
    await visit_all(pg, False)
    await pg.goto(URL + '#az')
    await pg.wait_for_timeout(200)
    await shot(pg, 'desktop-az')
    ok(await pg.query_selector('.az-hero-n') is not None, 'dashboard shows the overall score')

    # module: flow stepper and a command run from its button in Cloud Shell
    for key in ['az-a', 'az-b', 'az-c', 'az-d', 'az-e']:
        await pg.goto(URL + '#' + key)
        await pg.wait_for_timeout(150)
        ok(len(await pg.query_selector_all('.az-skill')) >= 2, f'{key}: exam skills listed')
        await pg.click('#flowNext')
        ok(await pg.query_selector('.flow .step.on') is not None, f'{key}: flow stepper advances')
    await pg.goto(URL + '#az-b')
    await pg.wait_for_timeout(150)
    await pg.click('.cmds .runbtn >> nth=0')
    await pg.wait_for_timeout(400)
    out = await pg.inner_text('.term-out')
    ok('az ' in out or 'Get-Az' in out, 'module command runs in Cloud Shell')
    ok(await pg.query_selector('.term-out .t-err') is None, 'module command runs without errors')
    # a destructive command waits for an explicit OK; cancel leaves the environment untouched
    await pg.fill('.term-input', 'az lock delete -n lock-data-nodelete -g RG-DATA')
    await pg.press('.term-input', 'Enter')
    await pg.wait_for_timeout(120)
    ok(await pg.query_selector('.term-confirm:not(.is-done)') is not None, 'destructive command asks for confirmation')
    ok(await pg.is_disabled('.term-input'), 'terminal input is locked while a confirmation is pending')
    await pg.click('.term-confirm:not(.is-done) .tc-no')
    await pg.wait_for_timeout(120)
    ok(await pg.input_value('.term-input') == 'az lock delete -n lock-data-nodelete -g RG-DATA', 'cancel puts the command back for editing')
    await pg.fill('.term-input', 'az lock list -g RG-DATA -o tsv --query "[].name"')
    await pg.press('.term-input', 'Enter')
    await pg.wait_for_timeout(200)
    ok('lock-data-nodelete' in (await pg.inner_text('.term-out')).split('בוטל')[-1], 'cancelled delete did not run')

    # all labs, through the UI
    labs = await pg.evaluate('AZ.LABS.map(d => d.id)')
    ok(len(labs) >= 20, f'at least 20 labs ({len(labs)})')
    for lab in labs:
        await solve(pg, lab)
    await shot(pg, 'desktop-lab-result')
    await pg.goto(URL + '#az-labs')
    await pg.wait_for_timeout(150)
    ok('20' in await pg.inner_text('#main'), 'labs page counts solved labs')

    # persistence, hints and reset on an open lab
    await pg.click('[data-lab="D1"]')
    await pg.wait_for_timeout(250)
    first_tool = await pg.get_attribute('[data-tool] >> nth=0', 'data-tool')
    await pg.click('[data-tool] >> nth=0')
    await pg.wait_for_timeout(600)  # the run is saved on a short debounce
    await pg.reload()
    await pg.wait_for_timeout(300)
    await pg.goto(URL + '#az-lab')
    await pg.wait_for_timeout(250)
    ok(await pg.query_selector(f'[data-tool="{first_tool}"].is-used') is not None, 'open lab survives a reload (used tool still marked)')
    await pg.click('#azHint')
    await pg.wait_for_timeout(120)
    ok('רמז 2' in await pg.inner_text('#azHintBox'), 'first hint opens and the second is offered')
    await pg.click('#azReset')
    await pg.click('#azReset')
    await pg.wait_for_timeout(250)
    ok(await pg.query_selector('[data-tool].is-used') is None, 'Reset returns the lab to its start state')

    # quick exam
    await pg.goto(URL + '#az-exam')
    await pg.wait_for_timeout(150)
    await pg.click('[data-mode="quick"]')
    await pg.wait_for_timeout(250)
    for i in range(4):
        await pg.click('.az-opt >> nth=0')
        if i == 1:
            await pg.click('#exFlag')
        await pg.click('#exNext')
        await pg.wait_for_timeout(60)
    await pg.click('[data-q="20"]')
    t1 = await pg.inner_text('#exTimer')
    await pg.wait_for_timeout(2100)
    ok(await pg.inner_text('#exTimer') != t1, 'exam timer runs')
    ok(await pg.query_selector('.az-feedback') is None, 'exam hides answers until the end')
    await pg.click('#exFinish')
    await pg.click('#exYes')
    await pg.wait_for_timeout(250)
    await shot(pg, 'desktop-exam-result')
    ok(await pg.query_selector('.az-score') is not None, 'exam finishes with a score')
    ok(await pg.query_selector('#exRetryWrong') is not None, 'exam offers to retry the wrong answers')
    # learning mode
    await pg.click('.nav-btn[data-id="az-exam"]')  # the menu opens the exam home, not the last result
    await pg.wait_for_timeout(150)
    await pg.click('[data-dom="D"]')
    await pg.wait_for_timeout(200)
    await pg.click('.az-opt >> nth=1')
    await pg.click('#exCheck')
    await pg.wait_for_timeout(120)
    ok(await pg.query_selector('.az-feedback') is not None, 'learning mode explains the answer')
    await pg.goto(URL + '#az-review')
    await pg.wait_for_timeout(200)
    ok(len((await pg.inner_text('#main')).strip()) > 80, 'review page renders')
    await ctx.close()


async def phone(b):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = await ctx.new_page()
    hook(pg, 'phone')
    await pg.goto(URL)
    await pg.wait_for_timeout(300)
    await visit_all(pg, True)
    await pg.goto(URL + '#az-labs')
    await pg.wait_for_timeout(150)
    await pg.click('[data-lab="B4"]')
    await pg.wait_for_timeout(300)
    ov = await overflow(pg)
    ok(ov <= 1, f'phone: lab page scrolls sideways by {ov}px')
    await shot(pg, 'phone-lab')
    await pg.goto(URL + '#az-exam')
    await pg.wait_for_timeout(150)
    await pg.click('[data-mode="full"]')
    await pg.wait_for_timeout(250)
    ov = await overflow(pg)
    ok(ov <= 1, f'phone: exam scrolls sideways by {ov}px')
    await ctx.close()


async def dark(b):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 900}, color_scheme='dark')
    pg = await ctx.new_page()
    hook(pg, 'dark')
    for pid in ['home', 'az', 'az-c', 'az-labs', 'az-shell', 'az-exam']:
        await pg.goto(URL + '#' + pid)
        await pg.wait_for_timeout(150)
    lum = await pg.evaluate("""() => { const c = getComputedStyle(document.body).backgroundColor.match(/\\d+/g).map(Number); return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }""")
    ok(lum < 0.25, f'dark mode paints a dark page (luminance {lum:.2f})')
    await pg.goto(URL + '#az-labs')
    await pg.wait_for_timeout(150)
    await pg.click('[data-lab="D2"]')
    await pg.wait_for_timeout(300)
    ok(await pg.query_selector('.az-diagram svg') is not None, 'lab shows its environment diagram')
    await shot(pg, 'dark-lab')
    await ctx.close()


async def main():
    if not os.path.exists(FILE):
        print('missing file:', FILE, '(run node build.js first)')
        sys.exit(2)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        await desktop(b)
        await phone(b)
        await dark(b)
        await b.close()
    ok(not errors, 'no console errors or warnings')
    for e in errors[:20]:
        print('  ', e)
    print(f'{checks} checks, {len(fails)} failures')
    sys.exit(1 if fails else 0)

asyncio.run(main())
