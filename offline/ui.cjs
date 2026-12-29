const {chromium} = require('playwright-core');
(async () => {
    const b = await chromium.launch({channel: 'chrome', headless: true, chromiumSandbox: true});
    try {
        const ctx = await b.newContext({viewport: {width: 1440, height: 850}});
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', e => errors.push(e.message));
        p.on('requestfailed', r => errors.push(r.url().slice(0, 200)));
        p.on('request', r => {
            if (/^https?:/.test(r.url())) errors.push(r.url());
        });
        p.on('console', m => console.log(m.type(), m.text().slice(0, 850)));
        p.on('pageerror', e => console.log('ERROR', e.stack?.slice(0, 660)));
        p.on('response', r => {
            if (!r.ok()) console.log('HTTP', r.status(), r.url().slice(0, 150));
        });
        p.setDefaultTimeout(5000);
        await p.context().setOffline(true);
        const assert = require('node:assert/strict');
        p.setDefaultTimeout(10000);
        const base = require('node:url').pathToFileURL(
            require('node:path').resolve(__dirname, '../out/Compiler-Explorer-Local.html'),
        ).href;
        await p.goto(base);
        const text = async (page = p) => (await page.locator('body').innerText()).replaceAll('\u00a0', ' ');

        const lab = p.locator('#local-lab');
        const close = () => p.locator('[data-close]').click();
        assert.equal(await p.locator('.lab-strip').count(), 0);

        await p.locator('.view-line').filter({hasText: 'csel'}).first().waitFor();
        await p
            .locator('.view-line')
            .filter({hasText: 'csel'})
            .first()
            .click({position: {x: 46, y: 6}});
        await p.keyboard.press('ControlOrMeta+F8');
        await p.getByText('CSEL help', {exact: true}).first().waitFor({timeout: 3000});
        await p.locator('.modal.show .btn-close').first().click();
        await p.getByRole('button', {name: 'Help', exact: true}).click();
        assert.match(await p.locator('#about-local').innerText(), /Licenses and sources/);
        await p.locator('#about-local .btn-close').click();
        await p.getByRole('button', {name: 'Templates', exact: true}).click();
        await p.locator('#example').selectOption({label: 'Vectorization'});
        assert.match(await lab.innerText(), /Compare NEON and AVX2/);
        await close();
        const src =
            '// Loop Δ #14 : 100% & \nint count(const int *p,int n){\n int s=0;\n for (int i=0;i<n;i++){\n if(p[i]<0) break;\n s+=p[i];\n }\n return s;\n}\nint square(int x){return x*x;}';
        await p.mouse.click(100, 155);
        await p.keyboard.press('ControlOrMeta+a');
        await p.keyboard.insertText(src);
        await p.waitForTimeout(1600);
        console.log('source', await p.evaluate(() => window.getFirstSource()));
        await p.locator('#local-share').click();
        let h = await lab.locator('textarea').first().inputValue();
        console.log('hash', h.length, h.slice(0, 30));
        await lab.locator('textarea').last().fill(h);
        const popup = p.waitForEvent('popup');
        await lab.locator('.paste button').click();
        const q = await popup;
        console.log('opened', q.url().slice(-50));
        q.on('pageerror', e => console.log('popup', e.message));

        console.log((await text(q)).slice(0, 370));
        await q.waitForFunction(() => window.getFirstSource?.()?.includes('100%'), null, {timeout: 12000});
        console.log(
            'share',
            await q.evaluate(() => [
                window.getFirstSource(),
                [...document.querySelectorAll('input.options')].map(e => e.value),
            ]),
        );
        assert.equal(await q.evaluate(() => window.getFirstSource()), await p.evaluate(() => window.getFirstSource()));
        await q.close();
        await close();
        const click = selector => {
            console.log('Opening', selector);
            return p
                .locator(selector + ':visible')
                .first()
                .click();
        };
        await click('.popular-arguments-btn');
        await p.locator('.argtitle:visible').filter({hasText: '-Wall'}).first().click();
        await p.waitForFunction(() => document.querySelector('input.options').value.includes('-Wall'));
        await click('.show-overrides');
        await p.locator('select[name=arch]:visible').selectOption('apple-m1');
        await click('#overrides-selection .btn-close');
        await click('.full-timing-info');
        await p.locator('#timing-info canvas:visible').first().waitFor();
        await click('#timing-info .btn-close');
        await click('.add-tool');
        await click('.view-llvm-mca');
        await p.locator('pre.output-content:visible').filter({hasText: 'Iterations:'}).first().waitFor();
        await click('.toggle-args');
        await p.locator('.panel-args input:visible').first().fill('-iterations=7 -timeline');
        await p.waitForFunction(() =>
            [...document.querySelectorAll('pre.output-content')].some(n => /Iterations:\s+7(?!\d)/.test(n.innerText)),
        );
        await click('button[aria-label="Add new element for this compiler"]');
        await click('.view-cfg');
        await p.locator('.block-container:visible > *').first().waitFor();
        await click('button[aria-label="Add new element for this compiler"]');
        await click('.view-opt-pipeline');
        await p.locator('.passes-list:visible > [data-i]').first().waitFor({timeout: 30000});
        assert.deepEqual(errors, []);
        console.log('PASS');
    } catch (e) {
        console.log('FAIL', e.stack.slice(0, 1000));
        process.exitCode = 1;
    } finally {
        await b.close();
    }
})();
