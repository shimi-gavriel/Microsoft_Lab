"""Browser test of the investigation room: the hub, a full case (viewer, console, hints, findings,
response, the attacker's return, debrief), saving across reloads, the hidden deadline in the
ransomware case, and the layout on a phone and in dark mode.
Usage: python3 test/ui-ir.py [file] [--shots DIR]"""
import asyncio, os, sys
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
args = [a for a in sys.argv[1:] if not a.startswith('--')]
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
if SHOTS and SHOTS in args: args.remove(SHOTS)
FILE = os.path.abspath(args[0] if args else os.path.join(HERE, '..', 'dist', 'winserver-lab-offline.html'))
checks, fails, errors = 0, [], []


def ok(c, m):
    global checks
    checks += 1
    if not c:
        fails.append(m); print('  FAIL', m)


async def shot(pg, name, full=False):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True); await pg.screenshot(path=os.path.join(SHOTS, name + '.png'), full_page=full)


async def found(pg):
    return await pg.locator('.ir-board .ir-clue.is-found').count()


async def has(pg, key):
    return await pg.evaluate(f"!!IR.ui.run().found['{key}']")


async def term_run(pg, cmd):
    await pg.click('#irTab-console')
    await pg.fill('.term-input', cmd); await pg.press('.term-input', 'Enter')
    await pg.wait_for_timeout(150)


async def main():
    url = 'file://' + FILE
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900})
        pg = await ctx.new_page()
        pg.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: errors.append(str(e)))

        # ---- the hub, the nav and the home page
        await pg.goto(url + '#ir'); await pg.wait_for_selector('.ir-cases')
        ok(await pg.locator('.ir-cases .ir-card').count() == 5, 'hub: five cases')
        ok('0/5' in await pg.inner_text('.ir-hero-stats'), 'hub: nothing solved yet')
        nav = await pg.inner_text('#nav')
        ok('אבטחת מידע' in nav and 'חדר חקירות' in nav, 'nav: the investigation room has its own group')
        groups = await pg.evaluate("[...document.querySelectorAll('.nav-group-h')].map(x => x.textContent)")
        ok(groups.index('אבטחת מידע') == groups.index('אבטחה') + 1, f'nav: right after the security group ({groups})')
        await shot(pg, 'ir-01-hub', True)
        await pg.goto(url + '#home'); await pg.wait_for_selector('.map-cat-ir')
        ok(await pg.locator('.map-cat-ir [data-go="ir"]').count() == 1, 'home: a category for the room')
        ok(await pg.locator('.hero-cta [data-go="ir"]').count() == 1, 'home: a button in the hero')

        # ---- case 2: the intro, then the viewer
        await pg.goto(url + '#ir-spray'); await pg.wait_for_selector('#irStart')
        await pg.click('#irStart'); await pg.wait_for_selector('#irFilt')
        ok(await pg.locator('#irTab-findings.is-locked').count() == 1 and await pg.locator('#irTab-response.is-locked').count() == 1, 'case: findings and response start locked')
        clock0 = await pg.inner_text('.ir-clock-v')
        ok(clock0 == '06:13', f'case: the clock starts 3 minutes after the alert ({clock0})')
        await pg.select_option('select[name=log]', 'Security'); await pg.fill('input[name=ids]', '4625'); await pg.select_option('select[name=group]', 'IpAddress')
        await pg.click('#irFilt button[type=submit]'); await pg.wait_for_selector('.ir-groups')
        ok(await found(pg) == 1 and 'ריסוס' in await pg.inner_text('.ir-board .ir-clue.is-found'), 'viewer: grouping failed logons by address finds the spray')
        ok(await pg.inner_text('.ir-clock-v') == '06:14', 'viewer: a search costs a minute')
        await pg.click('[data-g="0"]'); await pg.wait_for_selector('.ir-matchchip')
        ok('IpAddress' in await pg.inner_text('.ir-matchchip'), 'viewer: clicking a group filters to it')
        await pg.click('.ir-table tbody tr >> nth=0'); await pg.wait_for_selector('.ir-ev')
        ev = await pg.inner_text('.ir-ev')
        ok('4625' in ev and 'TargetUserName' in ev and 'IpAddress' in ev, 'viewer: event detail with its fields')
        idx = await pg.evaluate("[...document.querySelectorAll('.ir-fields tbody tr')].find(tr => tr.children[1].textContent === 'IpAddress').children[0].textContent")
        ok(idx == '19', f'viewer: the field index matches Properties[] ({idx})')
        await shot(pg, 'ir-02-viewer', True)

        # ---- hints and the console
        await pg.locator('.ir-board [data-hint]').first.click()
        ok(await pg.locator('.ir-board .ir-hint').count() == 1, 'hint: level one shows a direction')
        await pg.locator('.ir-board [data-hint]').first.click()
        cmd = await pg.locator('.ir-board [data-hintcmd]').first.get_attribute('data-hintcmd')
        ok(cmd and cmd.startswith('Get-'), 'hint: level two shows the command')
        await pg.locator('.ir-board [data-hintcmd]').first.click(); await pg.wait_for_timeout(100)
        ok(await pg.input_value('.term-input') == cmd and await pg.locator('#irTermWrap').is_visible(), 'hint: the command goes into the console')
        await pg.press('.term-input', 'Enter'); await pg.wait_for_timeout(200)
        ok(await has(pg, 'success') and await found(pg) >= 2, 'console: running the hint finds the clue')
        ok(await pg.locator('#irToasts .ir-toast').count() >= 1, 'console: a toast announces the evidence')
        await term_run(pg, "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4688; Data='avi.friedman'} | Select-Object TimeCreated, @{n='Cmd';e={$_.Properties[8].Value}}")
        ok('nltest /dclist:corp.local' in await pg.inner_text('.term-out'), 'console: calculated property shows the command lines')
        ok(await has(pg, 'discovery'), 'console: discovery found')
        await shot(pg, 'ir-03-console')
        ok(await pg.locator('#irTab-findings.is-locked').count() == 0, 'findings unlock after two clues')

        # ---- saving: reload keeps the run
        clock1, n1 = await pg.inner_text('.ir-clock-v'), await found(pg)
        await pg.reload(); await pg.wait_for_selector('#irBoard')
        ok(await found(pg) == n1 and await pg.inner_text('.ir-clock-v') == clock1, f'reload: evidence and clock are restored ({n1}, {clock1})')

        # ---- accounts and files
        await pg.click('#irTab-ad'); await pg.wait_for_selector('#irAcct')
        await pg.fill('#irAcct input', 'avi.friedman'); await pg.click('#irAcct button')
        ok('PasswordNeverExpires' in await pg.inner_text('#irAcctOut'), 'accounts: the account card')
        ok(await has(pg, 'weakacct'), 'accounts: the card proves the dormant account')
        await pg.click('[data-file$="nat-rules.txt"]'); await pg.wait_for_selector('.ir-filebody')
        ok('RDS-Vendor-Integrat' in await pg.inner_text('.ir-filebody') and await has(pg, 'exposure'), 'files: the NAT rules show the exposure')

        # ---- findings
        await pg.click('#irTab-findings'); await pg.wait_for_selector('#irFind')
        ok(await pg.locator('#irFindGo').is_disabled(), 'findings: submit waits for all answers')
        qs = await pg.evaluate("IR.ui.run().questions().map(q => [q.id, q.ans, !!q.multi])")
        for qid, a, multi in qs:
            for x in (a if multi else [a]):
                await pg.check(f'input[name="{qid}"][value="{x}"]')
        await pg.click('#irFindGo'); await pg.wait_for_selector('#irToResp')
        ok(await pg.locator('.ir-q.is-right').count() == len(qs), 'findings: all answers right')

        # ---- response: a PowerShell action with the console's confirm, and a button action
        await pg.click('#irToResp'); await pg.wait_for_selector('.ir-actgroup')
        await pg.click('[data-cmd="Disable-ADAccount -Identity avi.friedman"]')
        await pg.press('.term-input', 'Enter'); await pg.wait_for_selector('.term-confirm')
        ok(await pg.locator('.term-confirm').count() == 1, 'response: a destructive command asks first')
        await pg.click('.tc-yes'); await pg.wait_for_timeout(200)
        await term_run(pg, "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4725} | Format-List Message")
        ok('A user account was disabled' in await pg.inner_text('.term-out'), 'response: the change is in the DC log (4725)')
        await pg.click('#irTab-response'); await pg.wait_for_selector('.ir-actgroup')
        ok('בוצע' in await pg.inner_text('.ir-act.is-done'), 'response: the PowerShell action shows done')
        await pg.click('[data-act="kill"]'); await pg.click('[data-yes="kill"]'); await pg.wait_for_timeout(150)
        ok(await pg.locator('.ir-act.is-done').count() == 2, 'response: button action done')
        await shot(pg, 'ir-04-response', True)
        # finish with the NAT rule still open: the attacker comes back
        await pg.click('#irFinish'); await pg.click('#irFinishYes'); await pg.wait_for_selector('.ir-back')
        ok('dan.peretz' in await pg.inner_text('.ir-back'), 'finish: the attacker comes back through the open port')
        await pg.click('#irTab-response'); await pg.wait_for_selector('.ir-actgroup')
        ok(await pg.locator('[data-cmd="Disable-ADAccount -Identity dan.peretz"]').count() == 1, 'round 2: a new action appears')
        for a in ['nat', 'block']:
            await pg.click(f'[data-act="{a}"]'); await pg.click(f'[data-yes="{a}"]'); await pg.wait_for_timeout(100)
        await pg.click('[data-cmd="Disable-ADAccount -Identity dan.peretz"]'); await pg.press('.term-input', 'Enter'); await pg.click('.tc-yes'); await pg.wait_for_timeout(150)
        await pg.click('#irTab-response'); await pg.click('#irFinish'); await pg.click('#irFinishYes'); await pg.wait_for_selector('.ir-result')
        score = int(await pg.text_content('.ir-ring-n'))
        ok(10 < score < 100, f'debrief: a score ({score})')
        ok('התוקף חזר' in await pg.inner_text('.ir-break'), 'debrief: the return is penalised')
        ok(await pg.locator('.ir-story li').count() >= 5 and await pg.locator('.ir-mitre-i').count() >= 4, 'debrief: story and ATT&CK techniques')
        await shot(pg, 'ir-05-debrief', True)
        await pg.goto(url + '#ir'); await pg.wait_for_selector('.ir-cases')
        card = await pg.inner_text('.ir-card[data-level="2"] >> nth=0')
        ok('הכי טוב' in card, 'hub: the card shows the best score')
        await pg.goto(url + '#team'); await pg.wait_for_selector('#teamIn')
        code = await pg.evaluate("WSA_SUMMARY().x")
        ok(isinstance(code, list) and len(code) == 3 and code[2] == 5, f'summary: investigation stats in the progress code ({code})')

        # ---- case 4: the deadline is unknown until the task is found
        await pg.goto(url + '#ir-ransom'); await pg.click('#irStart'); await pg.wait_for_selector('.ir-clock')
        ok('עוד לא ידוע' in await pg.inner_text('.ir-clock'), 'ransom: the deadline is hidden at first')
        ok(await pg.locator('#irTab-response.is-locked').count() == 0, 'ransom: response is open from the start')
        await term_run(pg, "Get-WinEvent -FilterHashtable @{LogName='ForwardedEvents'; Id=4698,7045} | Format-List TimeCreated, MachineName, Message")
        ck = await pg.inner_text('.ir-clock')
        ok('00:30' in ck and 'נותרו' in ck, f'ransom: after finding the task, the countdown shows ({ck!r})')
        await pg.click('#irTab-response'); await pg.click('[data-act="edr-task"]'); await pg.click('[data-yes="edr-task"]'); await pg.wait_for_timeout(150)
        await shot(pg, 'ir-06-ransom')
        await ctx.close()

        # ---- phone and dark
        for name, opts in [('phone', {'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True, 'device_scale_factor': 2}), ('dark', {'viewport': {'width': 1280, 'height': 900}, 'color_scheme': 'dark'})]:
            ctx = await b.new_context(**opts); pg = await ctx.new_page()
            pg.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') else None)
            pg.on('pageerror', lambda e: errors.append(str(e)))
            await pg.goto(url + '#ir'); await pg.wait_for_selector('.ir-cases')
            ov = await pg.evaluate('document.documentElement.scrollWidth - Math.min(innerWidth, screen.width)')
            ok(ov <= 1, f'{name}: hub fits ({ov}px)')
            await pg.goto(url + '#ir-roast'); await pg.click('#irStart'); await pg.wait_for_selector('#irFilt')
            await pg.fill('input[name=text]', '0x17'); await pg.fill('input[name=ids]', '4769'); await pg.click('#irFilt button[type=submit]'); await pg.wait_for_timeout(200)
            ok(await found(pg) >= 2, f'{name}: viewer finds Kerberoasting')
            await pg.click('.ir-table tbody tr >> nth=0'); await pg.wait_for_selector('.ir-ev')
            for tab in ['viewer', 'console', 'ad', 'findings', 'response']:
                await pg.click(f'#irTab-{tab}'); await pg.wait_for_timeout(80)
                ov = await pg.evaluate('document.documentElement.scrollWidth - Math.min(innerWidth, screen.width)')
                ok(ov <= 1, f'{name}: {tab} tab fits ({ov}px)')
            if name == 'dark':
                bg = await pg.evaluate("getComputedStyle(document.querySelector('.ir-pane') || document.querySelector('.ir-alert')).backgroundColor")
                ok(bg != 'rgb(255, 255, 255)', f'dark: panels follow the theme ({bg})')
            await pg.click('#irTab-viewer')
            await shot(pg, f'ir-07-{name}', True)
            await ctx.close()
        await b.close()
    ok(not errors, 'no console errors: ' + '; '.join(errors[:5]))
    print(f'ui-ir: {checks} checks, {len(fails)} failures')
    sys.exit(1 if fails else 0)

asyncio.run(main())
