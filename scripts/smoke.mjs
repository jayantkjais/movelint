import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  channel: process.env.CHROME_BIN || process.env.MOVELINT_CHROMIUM === 'pinned' ? undefined : 'chrome',
  executablePath: process.env.CHROME_BIN || undefined,
  headless: process.env.MOVELINT_HEADED !== '1',
});
try {
  for (const [width, height, colorScheme] of [
    [320, 568, 'dark'],
    [1280, 800, 'light'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      colorScheme,
      hasTouch: width === 320,
      reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(5000);
    await page.goto(new URL('../.pages/index.html', import.meta.url).href);
    const status = page.locator('#status');
    assert.equal(await status.textContent(), '3 rules lost');
    const lift = page.locator('#lift');
    assert.equal(await lift.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#lamp-status').innerText(), '3 rules lost');
    // Wrapping opportunities in the terminal must not alter copied commands.
    assert.equal(await page.locator('#command').textContent(), [
      'git clone https://github.com/jayantkjais/movelint.git',
      'cd movelint',
      'npm ci --omit=dev --ignore-scripts',
      'node bin/movelint.mjs staged --repo ../your-repo --explain',
    ].join('\n'));
    await page.locator('#sample-link').press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'try');
    if (width === 320) await page.locator('label:has(#fix)').tap();
    else {
      await page.locator('#fix').focus();
      await page.keyboard.press('Space');
    }
    assert.equal(await status.textContent(), 'No coverage lost');
    await page.getByRole('button', { name: 'Tests folder' }).click();
    assert.equal(await status.textContent(), '1 rule lost');
    await page.locator('#destination').fill('../outside');
    assert.equal(await status.textContent(), 'Check the path');
    await page.locator('#destination').fill('deep/folder/'.repeat(12) + 'refund.ts');
    assert.ok(
      await page.locator('#destination').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)
    );
    await page.locator('#rules > summary').click();
    await page.locator('.final-rules summary').click();
    assert.match(await page.locator('#rule-files').innerText(), /AGENTS.md/);
    await page.getByRole('button', { name: 'New package' }).click();
    await page.locator('#fix').uncheck();
    await page.locator('#owners').fill('/packages/refunds/ @payments');
    assert.equal(await status.innerText(), '2 rules lost');
    await page.locator('#paths').fill('packages/refunds/**');
    assert.equal(await status.innerText(), '1 rule lost');
    await page.locator('#paths').fill('!packages/**');
    assert.equal(await status.innerText(), 'Check the rules');
    await page.locator('#reset').click();
    assert.equal(await status.innerText(), '3 rules lost');
    await page.locator('#lift').press('Enter');
    assert.equal(await status.innerText(), 'No coverage lost');
    assert.equal(await page.locator('[data-kept]').count(), 3);
    assert.equal(await lift.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#lamp-status').innerText(), 'No coverage lost');
    assert.equal(await page.getByRole('button', { name: /Undo sample fix.*No coverage lost/ }).count(), 1);
    assert.equal(
      await page.locator('#lift').evaluate((el) => el.getAnimations({ subtree: true }).length),
      0
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
