"""Browser test: answering again after a mistake, and the challenge stages.
Topic quiz (stage 4 = challenges), script missions, and AZ-104 challenges in the learning mode.
Usage: python3 test/ui-retry.py [file] [--shots DIR]"""
import asyncio, os, sys
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
args = [a for a in sys.argv[1:] if not a.startswith('--')]
FILE = os.path.abspath(args[0] if args and not sys.argv[sys.argv.index(args[0]) - 1] == '--shots' else os.path.join(HERE, '..', 'dist', 'winserver-lab-offline.html'))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
checks, fails, errors = 0, [], []


def ok(c, m):
    global checks
    checks += 1
    if not c:
        fails.append(m); print('  FAIL', m)


async def shot(pg, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True); await pg.screenshot(path=os.path.join(SHOTS, name + '.png'), full_page=False)


async def main():
    url = 'file://' + FILE
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for name, opts in [('desktop', {'viewport': {'width': 1366, 'height': 900}}), ('phone', {'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True, 'device_scale_factor': 2})]:
            ctx = await b.new_context(**opts); pg = await ctx.new_page()
            pg.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') else None)
            pg.on('pageerror', lambda e: errors.append(str(e)))
            await pg.goto(url + '#dns'); await pg.wait_for_selector('#stages button')
            n = await pg.locator('#stages button').count()
            ok(n == 4, f'{name}: four stages ({n})')
            ok('אתגרים' in await pg.inner_text('#stages button >> nth=3'), f'{name}: stage 4 is the challenges')
            await pg.click('#stages button >> nth=3')
            ok(await pg.locator('.challenge-note').count() == 1, f'{name}: challenge stage has its note')
            # question 16 (index 15): pick a wrong option
            ans = await pg.evaluate("TOPICS.dns.quiz[15][2]")
            q = pg.locator('#quiz .q').nth(0)
            wrong = (ans + 1) % 4
            await q.locator(f'.opts button[data-o="{wrong}"]').click()
            ex = q.locator('.explain')
            ok('נסו שוב' in await ex.inner_text() and 'try' in (await ex.get_attribute('class')), f'{name}: wrong answer asks to try again')
            ok(await q.locator(f'.opts button[data-o="{wrong}"]').is_disabled() and 'wrong' in await q.locator(f'.opts button[data-o="{wrong}"]').get_attribute('class'), f'{name}: the wrong option is marked and disabled')
            ok(not await q.locator(f'.opts button[data-o="{ans}"]').is_disabled(), f'{name}: the other options stay open')
            ok(await q.locator('.opts button.right').count() == 0, f'{name}: the answer is not revealed')
            await shot(pg, f'retry-{name}-1-wrong')
            await q.locator(f'.opts button[data-o="{(ans + 2) % 4}"]').click()  # second wrong try
            ok(await q.locator('.opts button.wrong').count() == 2, f'{name}: two wrong tries marked')
            await q.locator(f'.opts button[data-o="{ans}"]').click()
            t = await ex.inner_text()
            ok('נכון בניסיון נוסף' in t and await q.locator('.opts button:not([disabled])').count() == 0, f'{name}: right after retry, question closed')
            ok('0/20 נכונות בניסיון הראשון' in await pg.inner_text('#qnum'), f'{name}: first-try score unchanged by the retry')
            await shot(pg, f'retry-{name}-2-fixed')
            # question 17: reveal
            q2 = pg.locator('#quiz .q').nth(1); a2 = await pg.evaluate("TOPICS.dns.quiz[16][2]")
            await q2.locator(f'.opts button[data-o="{(a2 + 1) % 4}"]').click()
            await q2.locator('.reveal').click()
            ok('התשובה הנכונה מסומנת' in await q2.locator('.explain').inner_text() and await q2.locator(f'.opts button[data-o="{a2}"].right').count() == 1, f'{name}: reveal shows the answer')
            # question 18: right first time
            q3 = pg.locator('#quiz .q').nth(2); a3 = await pg.evaluate("TOPICS.dns.quiz[17][2]")
            await q3.locator(f'.opts button[data-o="{a3}"]').click()
            ok('1/20' in await pg.inner_text('#qnum'), f'{name}: first-try right counts')
            # survives reload
            await pg.reload(); await pg.wait_for_selector('#stages button'); await pg.click('#stages button >> nth=3')
            ok('נכון בניסיון נוסף' in await pg.locator('#quiz .q').nth(0).locator('.explain').inner_text(), f'{name}: retry state survives reload')
            # an unfinished wrong try survives reload too
            q4 = pg.locator('#quiz .q').nth(3); a4 = await pg.evaluate("TOPICS.dns.quiz[18][2]")
            await q4.locator(f'.opts button[data-o="{(a4 + 1) % 4}"]').click()
            await pg.reload(); await pg.wait_for_selector('#stages button'); await pg.click('#stages button >> nth=3')
            q4 = pg.locator('#quiz .q').nth(3)
            ok('נסו שוב' in await q4.locator('.explain').inner_text() and await q4.locator('.opts button:not([disabled])').count() == 3, f'{name}: open retry survives reload')
            # retry-wrong button: 3 questions were wrong on the first try (idx 15, 16, 18)
            rw = pg.locator('#retryWrong')
            ok(await rw.is_visible() and '3' in await rw.inner_text(), f'{name}: "answer again" button counts the mistakes')
            await rw.click()
            ok(await pg.locator('#quiz .explain:not([hidden])').count() == 1, f'{name}: only the first-try-right answer stays after "answer again"')
            ok('1/20' in await pg.inner_text('#qnum'), f'{name}: score keeps first-try rights')
            ov = await pg.evaluate('document.documentElement.scrollWidth - Math.min(innerWidth, screen.width)')
            ok(ov <= 1, f'{name}: topic page fits ({ov}px)')

            # script mission: wrong, then right
            await pg.goto(url + '#missions'); await pg.wait_for_selector('.mission-cats')
            await pg.click('.mcat[data-cat="script"]'); await pg.wait_for_selector('.mission .mcq')
            m = pg.locator('.mission').first; mid = await m.get_attribute('data-id')
            ma = await pg.evaluate(f"PSX.TASKS.find(t => t.id === '{mid}').answer")
            await m.locator(f'.mcq-opts button >> nth={(ma + 1) % 4}').click()
            ok('נסו שוב' in await m.locator('.mcq-explain').inner_text() and 'is-done' not in (await m.get_attribute('class')), f'{name}: mission wrong answer allows another try')
            await m.locator(f'.mcq-opts button >> nth={ma}').click()
            ok('נכון בניסיון נוסף' in await m.locator('.mcq-explain').inner_text() and 'is-done' in (await m.get_attribute('class')), f'{name}: mission completed after retry')

            # AZ-104 challenges
            await pg.goto(url + '#az-exam'); await pg.wait_for_selector('[data-ch]')
            ok(await pg.locator('[data-ch]').count() == 6, f'{name}: challenge buttons (all + 5 domains)')
            await pg.click('[data-ch="B"]'); await pg.wait_for_selector('.az-qcard')
            qid = (await pg.inner_text('.az-qmeta span >> nth=0')).strip()
            ok(qid.startswith('XB'), f'{name}: challenge question {qid}')
            right = await pg.evaluate(f"AZ.EXAM.byId['{qid}'].a")
            opts = pg.locator('.az-opt'); n = await opts.count()
            wrong_btn = None
            for i in range(n):
                if int(await opts.nth(i).get_attribute('data-oi')) not in right: wrong_btn = i; break
            await opts.nth(wrong_btn).click(); await pg.click('#exCheck')
            ok(await pg.locator('.az-feedback.is-try').count() == 1, f'{name}: AZ wrong check asks to try again')
            ok(await pg.locator('.az-opt.is-right').count() == 0, f'{name}: AZ answer not revealed')
            await shot(pg, f'retry-{name}-3-az')
            for i in range(n):
                if int(await pg.locator('.az-opt').nth(i).get_attribute('data-oi')) in right: await pg.locator('.az-opt').nth(i).click(); break
            await pg.click('#exCheck')
            ok('נכון בניסיון נוסף' in await pg.inner_text('.az-feedback'), f'{name}: AZ right after retry')
            # finish: score counts the first try
            for k in range(1, 5):
                await pg.click(f'.az-qnav button[data-q="{k}"]')
                qk = (await pg.inner_text('.az-qmeta span >> nth=0')).strip(); rk = await pg.evaluate(f"AZ.EXAM.byId['{qk}'].a")
                for i in range(await pg.locator('.az-opt').count()):
                    if int(await pg.locator('.az-opt').nth(i).get_attribute('data-oi')) in rk: await pg.locator('.az-opt').nth(i).click(); break
                await pg.click('#exCheck')
            await pg.click('#exFinish'); await pg.click('#exYes'); await pg.wait_for_selector('.az-score-n')
            ok('80%' in await pg.inner_text('.az-score-n'), f'{name}: score 4/5 (the retried one counts as wrong)')
            ok('נכון בניסיון נוסף' in await pg.inner_text('.az-review'), f'{name}: review marks the retried question')
            await ctx.close()
        await b.close()
    ok(not errors, 'no console errors: ' + '; '.join(errors[:5]))
    print(f'ui-retry: {checks} checks, {len(fails)} failures')
    sys.exit(1 if fails else 0)

asyncio.run(main())
