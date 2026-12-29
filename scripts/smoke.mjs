import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser=await chromium.launch({
  channel:process.env.CHROME_BIN?undefined:'chrome',
  executablePath:process.env.CHROME_BIN||undefined,
  headless:true,
});
try {
  for(const [width,height,colorScheme] of [[320,568,'dark'],[1280,800,'light']]){
    const page=await browser.newPage({viewport:{width,height},colorScheme,hasTouch:width===320,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(5000);
    await page.goto(new URL('../.pages/index.html',import.meta.url).href);
    const status=page.locator('#status');
    assert.equal(await status.textContent(),'3 rules lost');
    if(width===320)await page.locator('label:has(#fix)').tap();
    else{
      await page.locator('#fix').focus();
      await page.keyboard.press('Space');
    }
    assert.equal(await status.textContent(),'No coverage lost');
    await page.getByRole('button',{name:'Tests folder'}).click();
    assert.equal(await status.textContent(),'1 rule lost');
    await page.locator('#destination').fill('../outside');
    assert.equal(await status.textContent(),'Check the path');
    await page.locator('#destination').fill('deep/folder/'.repeat(12)+'refund.ts');
    assert.ok(await page.locator('#destination').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
    await page.locator('#rules summary').click();
    assert.match(await page.locator('#rule-files').innerText(),/AGENTS.md/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{
  await browser.close();
}
