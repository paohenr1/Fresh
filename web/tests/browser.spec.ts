import {test,expect, type Download} from '@playwright/test';
import {readFile} from 'node:fs/promises';

async function verifyPDF(download: Download) {
  expect(await download.failure()).toBeNull();
  // Windows may briefly lock a completed download while it is being scanned.
  const file = await download.path();
  await expect(async () => {
    const bytes = await readFile(file);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.subarray(-16).toString().trimEnd()).toMatch(/%%EOF$/);
  }).toPass({timeout: 5000});
}

test('dashboard edits, hidden indexation, nominal dollars and invalid inputs',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await page.context().setOffline(true);
  await expect(page.locator('.metric-value').first()).toHaveText('$495,000');
  await expect(page.getByRole('button',{includeHidden:true,name:'Export advisor PDF'})).toBeEnabled();
  await expect(page.locator('.action-row button.button-primary')).toHaveText(['Export advisor PDF','Export client PDF']);
  await expect(page.getByLabel('Dollar basis')).toHaveCount(0);
  await expect(page.getByLabel('Client RRSP annual contribution increase')).toBeHidden();
  await page.locator('.account-group').nth(1).locator('summary').click();
  await page.getByLabel('Client RRSP annual contribution increase').fill('3.75');
  await expect(page.locator('.account-group').nth(1).locator('summary')).toHaveText('Edit indexation · 3.75%/year');
  await page.locator('.account-group').nth(1).locator('summary').click();
  await expect(page.getByLabel('Client RRSP annual contribution increase')).toBeHidden();
  await page.getByRole('button',{name:'03 Pension & benefits'}).click();
  const pension=page.locator('.input-card').nth(2);
  await pension.locator('summary').click();
  await page.getByLabel('Client Annual pension increase',{exact:true}).fill('2.5');
  await expect(pension.locator('summary')).toHaveText('Edit indexation · 2.5%/year');
  await page.getByRole('button',{name:/Your year-by-year projection/}).click();
  const firstPension=page.locator('tbody tr').first().locator('td').nth(7);
  await expect(firstPension).toHaveText('$18,000');
  await expect(page.locator('tbody tr').nth(1).locator('td').nth(7)).toHaveText('$18,450');
  await page.getByLabel('Client Annual pension increase',{exact:true}).fill('-101');
  await expect(page.getByRole('button',{includeHidden:true,name:'Export advisor PDF'})).toBeDisabled();
  await expect(page.locator('.validation-state')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button',{name:'Reset example'}).click();
  await expect(page.getByRole('button',{includeHidden:true,name:'Export advisor PDF'})).toBeEnabled();
  expect(errors).toEqual([]);
  await page.screenshot({path:'../tmp/browser-dashboard.png',fullPage:true});
});

test('both PDF exports use current indexed inputs in nominal CAD',async({page})=>{
  await page.goto('/');
  await page.context().setOffline(true);
  await page.getByRole('button',{name:'03 Pension & benefits'}).click();
  await page.locator('.input-card').nth(2).locator('summary').click();
  await page.getByLabel('Client Annual pension increase',{exact:true}).fill('2.5');
  await page.getByRole('button',{name:/Your year-by-year projection/}).click();
  await expect(page.getByLabel('Dollar basis')).toHaveCount(0);
  for(const kind of ['client','advisor']){
    const promise=page.waitForEvent('download');
  await page.locator('.file-menu summary').click();
    await page.getByRole('button',{name:`Export ${kind} PDF`}).click();
    const download=await promise;
    await verifyPDF(download);
  }
});

test('long retirement tables export with continuation pages',async({page})=>{
  await page.goto('/');
  await page.getByRole('switch',{name:'Include spouse'}).click();
  await page.locator('.date-edit').first().locator('summary').click();
  await page.getByLabel('Client Birth date',{exact:true}).fill('1981-06-15');
  await page.locator('.date-edit').nth(1).locator('summary').click();
  await page.getByLabel('Client End date',{exact:true}).fill('2076-12-31');
  await expect(page.getByRole('button',{includeHidden:true,name:'Export advisor PDF'})).toBeEnabled();
  const promise=page.waitForEvent('download');
  await page.locator('.file-menu summary').click();
  await page.getByRole('button',{name:'Export advisor PDF'}).click();
  const download=await promise;
  await verifyPDF(download);
});

test('retirement surplus enters Cash before growth without adding columns',async({page})=>{
  await page.goto('/');
  await page.getByRole('switch',{name:'Include spouse'}).click();
  await page.getByRole('button',{name:'03 Pension & benefits'}).click();
  await page.getByLabel('Client Annual pension payable at retirement',{exact:true}).fill('80000');
  await page.getByLabel('Client % of maximum CPP',{exact:true}).fill('0');
  await page.getByLabel('Client % of maximum OAS',{exact:true}).fill('0');
  await expect(page.locator('.inputs-column')).toContainText('Once either person retires, income above the household retirement target is automatically added to Cash.');
  await page.getByRole('button',{name:/Your year-by-year projection/}).click();
  await expect(page.locator('tbody tr').first().locator('td').nth(8)).toHaveText('$46,800');
  await expect(page.locator('thead th')).toHaveCount(12);
  await expect(page.getByRole('button',{includeHidden:true,name:'Export client PDF'})).toBeEnabled();
});

test('date editors retain exact dates and narrow layouts remain usable',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/');
  await expect(page.locator('.verdict')).toBeInViewport();
  expect(await page.locator('.metrics-grid').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await expect(page.getByLabel('Client Current age',{exact:true})).toHaveValue('65');
  await page.locator('.date-edit').first().locator('summary').click();
  await page.getByLabel('Client Birth date',{exact:true}).fill('1961-12-31');
  await expect(page.getByLabel('Client Current age',{exact:true})).toHaveValue('64');
  await expect(page.getByRole('button',{includeHidden:true,name:'Export advisor PDF'})).toBeEnabled();
  await expect(page.locator('svg[data-chart="balance"] polygon').nth(1)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByRole('button',{name:/Your year-by-year projection/}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByLabel('Client Current income',{exact:true}).fill('-1');
  await expect(page.getByLabel('Client Current income',{exact:true})).toHaveAccessibleDescription('Enter $0 or more.');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button',{name:'Reset example'}).click();
  await page.screenshot({path:'../tmp/browser-mobile.png',fullPage:true});
});

test('reopen, reject invalid edits, reset and restore a portable backup',async({page,context})=>{
  await page.goto('/');
  const input = 'Client Current income';
  await page.getByLabel(input,{exact:true}).fill('84231');
  await expect(page.locator('.actions-note')).toContainText('Saved in this browser');
  await page.getByLabel(input,{exact:true}).fill('-5');
  await expect(page.locator('.actions-note')).toContainText('not saved');
  await page.close();
  const next = await context.newPage();
  await next.goto('/');
  const income = next.getByLabel(input,{exact:true});
  await expect(income).toHaveValue('84231');
  await next.locator('.file-menu summary').click();
  const download = next.waitForEvent('download');
  await next.getByText('Back up JSON').click();
  const file = await (await download).path();
  await expect(async()=>expect(JSON.parse(await readFile(file,'utf8')).client.income).toBe(84231)).toPass({timeout:5000});
  next.once('dialog',d=>d.dismiss());
  await next.getByText('Reset example').click();
  await expect(income).toHaveValue('84231');
  next.once('dialog',d=>d.accept());
  await next.getByText('Reset example').click();
  await next.reload();
  await expect(income).toHaveValue('60000');
  next.once('dialog',d=>d.accept());
  await next.locator('input[type=file]').setInputFiles(file);
  await expect(income).toHaveValue('84231');
  await next.reload();
  await expect(income).toHaveValue('84231');
  await next.locator('input[type=file]').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await expect(next.getByRole('alert')).toContainText('Invalid Fresh backup');
  await next.reload();
  await expect(income).toHaveValue('84231');
});

test('a stale tab cannot overwrite a newer save or reset it', async ({page,context}) => {
  const second = await context.newPage();
  await page.goto('/');
  await second.goto('/');
  const income = 'Client Current income';
  await expect(second.getByLabel(income,{exact:true})).toHaveValue('60000');
  await page.getByLabel(income,{exact:true}).fill('92000');
  await expect(page.locator('.actions-note')).toContainText('Saved in this browser');
  await second.getByLabel(income,{exact:true}).fill('80000');
  await expect(second.locator('.actions-note')).toContainText('Changed in another tab');
  second.once('dialog', d=>d.accept());
  await second.getByText('Reset example').click();
  await second.reload();
  await expect(second.getByLabel(income,{exact:true})).toHaveValue('92000');
});
