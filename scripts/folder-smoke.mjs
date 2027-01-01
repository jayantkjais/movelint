import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const scratch = await mkdtemp(join(tmpdir(), 'movelint-web-'));
const root = join(scratch, 'ferry-booking');
const guide = 'The report must never include this private guide.';
const source = 'services/tickets/refund.ts';
const workflow = '.github/workflows/tickets.yml';
const fileSet = {
  '.github/CODEOWNERS': '* @platform\n/services/tickets/ @booking\n/services/tickets/tests/ @booking @qa',
  [workflow]: "on:\n  pull_request:\n    paths: ['services/tickets/**', '!services/tickets/tests/**']\n",
  '.github/workflows/types.yml': 'on: push\n',
  'AGENTS.md': 'Team instructions',
  'services/tickets/AGENTS.md': guide,
  [source]: 'Private application code.',
  'services/tickets/tests/price.ts': 'test',
  'services/tickets/issue-ticket.ts': 'ticket',
  'services/tickets/scan.ts': 'scan',
  'services/tickets/worker.ts': 'worker',
  'services/tickets/more days/申込.ts': 'worker2',
  'services/tickets/worker3.ts': 'worker3',
};

const screens = process.argv.includes('--screens');
const pages = new URL('../.pages/', import.meta.url);
const docs = fileURLToPath(new URL('../docs/brand/', import.meta.url));

async function capture(page, selector, name) {
  if (screens) {
    await page.evaluate(() => document.fonts.ready);
    if (selector) {
      // Reset the viewport so Chromium places fixed skip navigation above the
      // document when rasterising a full-page clip below the fold.
      await page.evaluate(() => scrollTo(0, 0));
      const rect = await page.locator(selector).evaluate(node => {
        const {x,y,width,height} = node.getBoundingClientRect();
        return {x:x+scrollX, y:y+scrollY, width, height};
      });
      // Keep breathing room when these screenshots are embedded by GitHub.
      const gutter = Math.min(24, Math.floor(rect.x - 2));
      await page.screenshot({path:join(docs,name), fullPage: true,
        clip:{x:rect.x - gutter, y:rect.y - 14, width:rect.width + 2*gutter, height:rect.height + 28}});
    } else {
      await page.screenshot({path:join(docs,name)});
    }
  }
}

async function layout(page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(width, 0, 'unexpected horizontal scroll');
}

async function exercise(browser, width, height, scheme, offline) {
  const phone = width <= 480;
  const suffix = (phone ? 'phone-' : '') + scheme + '.png';
  const page = await browser.newPage({
    viewport: {width,height}, hasTouch: phone, colorScheme:scheme, reducedMotion:'reduce',
    deviceScaleFactor:screens ? (phone ? 2 : 1.25) : 1,
  });
  const failures = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => failures.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') failures.push(message.text());
  });
  page.on('request', request => {
    if (!/^(?:file|blob|data):/u.test(request.url())) failures.push(request.url());
  });
  const name = offline ? 'movelint-demo.html' : 'index.html';
  const local = offline && process.env.OFFLINE_APP ? pathToFileURL(process.env.OFFLINE_APP) : new URL(name, pages);
  await page.goto(local.href);
  await layout(page);
  await capture(page, null, 'example-' + suffix);
  const byId = id => page.locator('#' + id);
  const choose = page.waitForEvent('filechooser');
  await byId('choose').press('Enter');
  const picker = await choose;
  assert.equal(await picker.element().getAttribute('id'), 'repository');
  assert.equal(picker.isMultiple(), true);
  console.log('Opening folder with', browser.version(), name, width);
  await picker.setFiles(root);
  await byId('project').waitFor({state: 'visible'});
  assert.equal(await byId('project-name').innerText(), 'ferry-booking');
  assert.match(await byId('inventory-header').textContent(), /CODEOWNERS · 2 workflows · 2 guides/);
  assert(!await byId('try').isVisible());
  await byId('from').fill('refund');
  if (phone) await page.getByRole('option', {name:source}).tap();
  else {
    await byId('from').press('ArrowDown');
    await byId('from').press('Enter');
  }
  assert.equal(await byId('from').inputValue(), source);
  await byId('to').fill('packages/refunds/refund.ts');
  await page.locator('#compare summary').click();
  await byId('alternate').fill('services/tickets/billing/refund.ts');
  await byId('review').click();
  await byId('assessment').waitFor({state:'visible'});
  await layout(page);
  assert.equal(await byId('review-title').innerText(), '3 rules lost');
  assert.equal(await page.locator('#alternatives button').count(), 2);
  assert.match(await byId('policy-results').innerText(), /Lost @booking/);
  await capture(page, phone ? '#review-result' : '#project', 'preview-' + suffix);
  assert.equal(await byId('review-title').getAttribute('data-state'), 'loss');
  assert.equal(await byId('edit-paths').isVisible(), phone);
  if (phone) {
    await byId('edit-paths').tap();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'to');
    assert.equal(await byId('to').inputValue(), 'packages/refunds/refund.ts');
    assert.ok(await byId('assessment').isVisible());
  }

  await page.locator('#alternatives button').last().click();
  assert.equal(await byId('review-title').innerText(), 'No loss found');
  assert.equal(await byId('review-title').getAttribute('data-state'), 'ok');
  const safe = await readDownload(page,'json',scratch);
  assert.equal(JSON.parse(safe).moves[0].to, 'services/tickets/billing/refund.ts');
  assert.equal(JSON.parse(safe).status, 'ok');
  await page.locator('#alternatives button').first().click();
  await page.locator('#policy-results summary').first().click();
  assert.match(await byId('policy-results').innerText(), /CODEOWNERS:2/);
  const report = JSON.parse(await readDownload(page,'json',scratch));
  assert.equal(report.status, 'loss');
  assert.deepEqual(report.moves[0].lost.workflows, [workflow + ' @ pull_request']);
  assert.deepEqual(report.moves[0].lost.instructions, ['services/tickets/AGENTS.md']);
  assert(!JSON.stringify(report).includes(guide));
  const html = await readDownload(page,'html',scratch);
  assert(!html.includes(guide));
  assert(!html.includes('<script'));
  assert.match(html, /Working folder preview/);
  assert.match(await readDownload(page,'markdown',scratch), /Lost workflow/);

  await page.locator('#compare summary').click();
  await byId('from').fill('services/tickets/');
  await byId('to').fill('packages/billing');
  await byId('review').click();
  await byId('assessment').waitFor({state:'visible'});
  assert.equal(await byId('review-title').innerText(), '7 of 7 lose coverage');
  assert.match(await byId('review-caption').textContent(), /1 guide moves/);
  await byId('next').click();
  assert.match(await byId('page-range').innerText(), /6–7 of 7/);
  await byId('prev').click();
  await page.locator('#moves button').nth(1).click();
  assert.match(await byId('path-pair').textContent(), /申込/);
  await layout(page);

  await byId('to').fill('../outside');
  assert(!await byId('assessment').isVisible());
  await byId('review').click();
  assert.match(await byId('feedback').textContent(), /relative/);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'review');
  assert.ok(!await byId('edit-paths').isVisible());
  await byId('to').fill('other');
  await page.evaluate(() => {
    document.getElementById('review').click();
    document.getElementById('cancel').click();
  });
  assert.match(await byId('feedback').textContent(), /cancelled/);
  assert(!await byId('assessment').isVisible());
  await byId('forget').click();
  assert.equal(await byId('from').inputValue(), '');
  assert.equal(await byId('to').inputValue(), '');
  assert(!await page.evaluate(() => document.body.textContent.includes('ferry-booking')));
  assert(await byId('try').isVisible());
  assert.deepEqual(failures, []);
  console.log(name, width, scheme, 'folder, two paths, exports, pagination, validation, cancellation, privacy passed');
  await page.close();
}

async function readDownload(page, format, folder) {
  const event = page.waitForEvent('download');
  await page.locator('[data-format="' + format + '"]').click();
  const download = await event;
  const file = join(folder, download.suggestedFilename());
  await download.saveAs(file);
  const body = await readFile(file, 'utf8');
  await download.delete();
  return body;
}

let browser;
try {
  for (const [path, content] of Object.entries(fileSet)) {
    const file = join(root,path);
    await mkdir(dirname(file), {recursive:true});
    await writeFile(file,content);
  }
  browser = await chromium.launch({
    channel:process.env.CHROME_BIN || process.env.MOVELINT_CHROMIUM === 'pinned' ? undefined : 'chrome',
    executablePath:process.env.CHROME_BIN || undefined,
    headless: process.env.MOVELINT_HEADED !== '1',
  });
  const devices = screens ? [
    [1280,920,'light',false], [1280,920,'dark',true], [390,844,'light',false], [390,844,'dark',true],
  ] : [[320,568,'dark',true],[1280,920,'light',false]];
  for (const viewport of devices) await exercise(browser,...viewport);
  for (const [path, text] of Object.entries(fileSet)) assert.equal(await readFile(join(root, path), 'utf8'), text);
} finally {
  await browser?.close();
  await rm(scratch, {recursive:true, force:true, maxRetries:2});
}
