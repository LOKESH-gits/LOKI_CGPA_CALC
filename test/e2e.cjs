// Browser end-to-end test. Run:  node test/e2e.cjs   (needs Playwright + Chromium; not required to use the app)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'lcc-shots-'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, n, x = '') => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗', n, c ? '' : x); };

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lcc-e2e-'));
  const PORT = 4900 + Math.floor(Math.random() * 90);
  const srv = spawn('node', ['server.js'], { cwd: ROOT, env: { ...process.env, PORT, DATA_DIR: dataDir, CREATOR_USERNAME: 'boss', CREATOR_PASSWORD: 'Creator123' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => srv.stdout.on('data', (c) => String(c).includes('http://localhost') && r()));
  const B = `http://127.0.0.1:${PORT}`;
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|Failed to load resource/.test(m.text() + m.location().url)) errors.push('console: ' + m.text()); });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const hash = (h) => page.evaluate((x) => (location.hash = x), h);

  try {
    console.log('\nIntro + home');
    await page.goto(B + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.intro-line.l1 span');
    await page.waitForTimeout(2600);
    await shot('01-intro');
    ok(await page.locator('.intro-line').count() === 2, 'intro shows exactly two text lines');
    ok((await page.locator('.intro-line.l1').innerText()).includes('LOKESH B'), 'intro line 1 credits LOKESH B');
    await page.click('.intro-skip');
    await page.waitForSelector('.intro', { state: 'detached', timeout: 3000 });
    await page.waitForSelector('.hero');
    await page.waitForTimeout(1500);
    await shot('02-home');
    ok(await page.locator('.hero h1').count() === 1, 'home renders');

    console.log('\nPublic GPA flow (Not now)');
    await hash('#/gpa');
    await page.waitForSelector('text=Enter to calculate');
    await page.click('text=Enter to calculate');
    ok(await page.locator('.field.has-err').count() >= 4, 'empty form shows validation errors');
    await page.fill('input[placeholder="Your full name"]', 'Ravi Kumar');
    await page.fill('input[placeholder="24TH00XX"]', '24th0042');
    const sels = page.locator('.form-grid select');
    await sels.nth(0).selectOption('IT');
    await sels.nth(2).selectOption('1'); // semester 1
    ok(await sels.nth(1).inputValue() === '1', 'choosing a semester auto-selects its year');
    await shot('03-gpa-form');
    await page.click('text=Enter to calculate');
    await page.waitForSelector('.subject');
    ok(await page.locator('.subject').count() === 8, 'IT semester 1 shows its 8 subjects');
    ok(await page.locator('.subject select').count() === 7, 'non-credit IDEA Lab has no grade dropdown (7 selects)');
    await page.locator('.sticky-bar .btn-primary', { hasText: 'Calculate' }).click();
    await page.waitForTimeout(300);
    ok(await page.locator('.subject.invalid').count() === 7, 'calculating with nothing graded highlights every missing subject');
    const grades = ['A+', 'A', 'B+', 'A+', 'A', 'B', 'A+'];
    const gs = page.locator('.subject select');
    for (let i = 0; i < 7; i++) await gs.nth(i).selectOption(grades[i]);
    await shot('04-gpa-grades');
    await page.locator('.sticky-bar .btn-primary', { hasText: 'Calculate' }).click();
    await page.waitForSelector('.ring-wrap');
    await page.waitForTimeout(1800);
    const val = await page.locator('.ring-wrap .num b').innerText();
    ok(val === '8.89', 'result page shows GPA 8.89', val);
    await page.waitForSelector('.modal');
    await shot('05-result-save-modal');
    ok((await page.locator('.modal h3').innerText()).includes('Save this calculation'), 'asks "Save this calculation?"');
    await page.click('.modal button:has-text("Not now")');
    await page.waitForSelector('.creator-card');
    ok((await page.locator('h1').innerText()).includes('Thank you'), 'Not now → thank-you page with creator profile');
    ok(await page.locator('text=Create your account').count() > 0, 'thank-you page offers account creation at the bottom');
    await shot('06-thanks');

    console.log('\nPublic GPA flow (Save → create account → thanks)');
    await hash('#/gpa');
    await page.waitForSelector('text=Enter to calculate');
    await page.click('text=Enter to calculate'); // draft is remembered from previous run
    await page.waitForSelector('.subject');
    await page.locator('.sticky-bar .btn-primary', { hasText: 'Calculate' }).click();
    await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Save this calculation")');
    await page.waitForSelector('text=Create your account');
    ok(await page.locator('text=Saving:').count() === 1, 'signup shows the calculation waiting to be saved');
    ok(await page.inputValue('input[placeholder="Your full name"]') === 'Ravi Kumar', 'signup form is pre-filled from the calculator');
    await page.fill('input[placeholder="choose a username"]', 'ravi_k');
    const pws = page.locator('input[type=password]');
    await pws.nth(0).fill('ravi1234'); await pws.nth(1).fill('ravi1234');
    await shot('07-signup');
    await page.click('text=Create account & save');
    await page.waitForSelector('.creator-card');
    ok((await page.locator('h1').innerText()).includes('Thank you'), 'after account creation → thank-you with creator profile');
    ok(await page.locator('text=Saved to your account').count() > 0, 'thank-you confirms the calculation was saved');

    console.log('\nAccount holder');
    await hash('#/dashboard');
    await page.waitForSelector('.ring-wrap');
    await page.waitForTimeout(1600);
    await shot('08-dashboard');
    ok((await page.locator('.ring-wrap .num b').innerText()) === '8.89', 'dashboard shows CGPA from the saved GPA (8.89)');
    await hash('#/cgpa');
    await page.waitForSelector('.sem-row');
    ok(await page.locator('.sem-row').count() === 2, 'CGPA form lists the semesters of the chosen year');
    ok(await page.locator('.sem-row .chip.ok').count() === 1, 'saved semester 1 is auto-filled and marked');
    ok(await page.locator('.sem-row input[type=number]').first().inputValue() === '8.89', 'auto-filled GPA value is 8.89');
    await page.locator('.sem-row input[type=number]').nth(2).fill('9');
    await page.locator('button.btn-primary', { hasText: /^Calculate$/ }).click();
    await page.waitForSelector('.ring-wrap');
    await page.waitForTimeout(1800);
    const cg = await page.locator('.ring-wrap .num b').innerText();
    ok(cg === '8.95', 'CGPA from saved sem 1 + typed sem 2 = 8.95', cg);
    await shot('09-cgpa-result');
    await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Save this calculation")');
    await page.waitForSelector('.creator-card');
    await hash('#/records');
    await page.waitForSelector('.card.sm');
    ok(await page.locator('.card.sm .chip', { hasText: /GPA|CGPA/ }).count() >= 2, 'saved calculations page lists GPA and CGPA');
    await hash('#/profile');
    await page.waitForSelector('text=Your profile');
    // photo upload
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADq0/1WX3AAAAAElFTkSuQmCC', 'base64');
    await page.setInputFiles('input[type=file]', { name: 'me.png', mimeType: 'image/png', buffer: png });
    await page.waitForSelector('text=Save photo');
    await page.click('text=Save photo');
    await page.waitForSelector('img.avatar.xl');
    ok(await page.locator('img.avatar.xl').count() === 1, 'profile photo uploads and shows');
    await shot('10-profile');
    await page.click('text=Log out');
    await page.waitForSelector('.hero');

    console.log('\nCreator');
    await hash('#/login?role=creator');
    await page.waitForSelector('text=Creator login');
    await page.fill('input[autocomplete=username]', 'boss');
    await page.fill('input[type=password]', 'Creator123');
    await page.click('text=Enter Creator Studio');
    await page.waitForSelector('text=Last 14 days');
    await page.waitForTimeout(1200);
    await shot('11-studio-overview');
    ok(await page.locator('text=Public calculations').count() === 1, 'studio overview loads');
    const pubTile = await page.locator('.stat', { hasText: 'Public calculations' }).locator('.v').innerText();
    ok(pubTile === '2', 'overview counts both public calculations (2)', pubTile);
    await page.click('.side >> text=Accounts');
    await page.waitForSelector('text=ravi_k');
    await shot('12-studio-accounts');
    await page.click('.table .btn:has-text("Open")');
    await page.waitForSelector('text=Creator mode');
    ok(await page.locator('text=Ravi Kumar').count() > 0, 'creator opens the account without a password');
    await shot('13-creator-in-account');
    await page.click('text=Return to Creator Studio');
    await page.waitForSelector('text=Accounts >> nth=0');
    for (const tab of ['Calculations', 'Creator page', 'Site & intro', 'Syllabus & grades', 'Google Sheet', 'Security & activity']) {
      await page.click(`.side >> text=${tab}`);
      await page.waitForTimeout(500);
      ok(await page.locator('.content h2').count() > 0 && (await page.locator('text=Something went wrong').count()) === 0, `studio tab "${tab}" renders`);
      if (tab === 'Creator page') await shot('14-studio-creator-page');
      if (tab === 'Syllabus & grades') await shot('15-studio-syllabus');
    }

    console.log('\nMobile');
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const mp = await m.newPage();
    mp.on('pageerror', (e) => errors.push('mobile pageerror: ' + e.message));
    await mp.goto(B + '/?nointro', { waitUntil: 'networkidle' });
    await mp.waitForSelector('.hero');
    await mp.waitForTimeout(1200);
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(overflow <= 1, 'home has no horizontal scroll on a 390px phone', `overflow ${overflow}px`);
    await mp.screenshot({ path: path.join(SHOTS, '16-mobile-home.png') });
    await mp.evaluate(() => (location.hash = '#/gpa'));
    await mp.waitForSelector('text=Enter to calculate');
    await mp.fill('input[placeholder="Your full name"]', 'Mobile User');
    await mp.fill('input[placeholder="24TH00XX"]', '24TH0001');
    const ms = mp.locator('.form-grid select');
    await ms.nth(0).selectOption('BME'); await ms.nth(2).selectOption('7');
    await mp.click('text=Enter to calculate');
    await mp.waitForSelector('.subject');
    const o2 = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(o2 <= 1, 'grade page has no horizontal scroll on a phone', `overflow ${o2}px`);
    ok(await mp.locator('.subject').count() === 6, 'BME semester 7 shows 6 subjects');
    await mp.waitForTimeout(700);
    await mp.screenshot({ path: path.join(SHOTS, '17-mobile-grades.png') });
    await m.close();

    ok(errors.length === 0, 'no JavaScript errors during the whole run', errors.join(' | '));
  } catch (e) {
    fail++; console.log('  ✗ test crashed:', e.message.split('\n')[0]);
    await shot('crash').catch(() => {});
    if (errors.length) console.log('  page errors:', errors.join(' | '));
  } finally {
    await browser.close(); srv.kill('SIGTERM'); fs.rmSync(dataDir, { recursive: true, force: true });
  }
  console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})\n`);
  process.exit(fail ? 1 : 0);
})();
