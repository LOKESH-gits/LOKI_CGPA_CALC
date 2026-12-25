// Browser test of the single-file edition:  node artifact/build.mjs && node artifact/e2e.cjs
const { chromium } = require('playwright');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const FILE = path.resolve(__dirname, 'dist/loki-cgpa-calc.html');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'lcc-art-'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, n, x = '') => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗', n, c ? '' : x); };

(async () => {
  // serve the page like the viewer would (secure context via localhost), wrapped in the skeleton the publisher adds
  const body = fs.readFileSync(FILE, 'utf8');
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui}[hidden]{display:none!important}</style></head><body>${body}</body></html>`;
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(doc); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const B = `http://localhost:${srv.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.|ERR_|Failed to load resource/.test(m.text() + m.location().url)) errors.push('console: ' + m.text()); });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const hash = (h) => page.evaluate((x) => (location.hash = x), h);
  const gradePage = async (dept, sem, name, reg) => {
    await hash('#gpa');
    await page.waitForSelector('text=Enter to calculate');
    await page.fill('input[placeholder="Your full name"]', name);
    await page.fill('input[placeholder="24TH00XX"]', reg);
    const s = page.locator('.form-grid select');
    await s.nth(0).selectOption(dept); await s.nth(2).selectOption(String(sem));
    await page.click('text=Enter to calculate');
    await page.waitForSelector('.subject');
  };

  try {
    console.log('\nIntro, home, theme');
    await page.goto(B, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.intro-line.l1 .ic');
    await page.waitForTimeout(900);  await shot('01a-intro');
    await page.waitForTimeout(1100); await shot('01b-intro');
    await page.waitForTimeout(1300); await shot('01c-intro');
    ok(await page.locator('.intro-pct').innerText() !== '0', 'intro progress counter runs');
    ok(await page.locator('.intro-motes i').count() > 10, 'intro has floating grade symbols');
    ok(await page.locator('.intro-line').count() === 2, 'two-line intro');
    await page.click('.intro-skip');
    await page.waitForSelector('.hero');
    await page.waitForTimeout(1200);
    await shot('02-home-dark');
    ok(await page.evaluate(() => getComputedStyle(document.body).backgroundColor) !== 'rgba(0, 0, 0, 0)', 'body has an explicit background');
    ok(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'follows the dark system theme');

    console.log('\nRegister number rules + ECE');
    await hash('#gpa'); await page.waitForSelector('text=Enter to calculate');
    ok(await page.locator('input[placeholder="24TH00XX"]').count() === 1, 'register field shows 24TH00XX');
    const tryReg = async (v) => {
      await page.fill('input[placeholder="Your full name"]', 'Reg Tester'); await page.fill('input[placeholder="24TH00XX"]', v);
      const s = page.locator('.form-grid select'); await s.nth(0).selectOption('ECE'); await s.nth(2).selectOption('3');
      await page.click('text=Enter to calculate'); await page.waitForTimeout(250);
      return { err: await page.locator('.field.has-err').count(), onGrades: await page.locator('.subject').count() };
    };
    let t = await tryReg('24TH00XX'); ok(t.err >= 1 && t.onGrades === 0, '24TH00XX (XX left as letters) is refused');
    ok((await page.locator('.field.has-err').first().innerText()).includes('Replace the XX'), 'message tells the student to replace XX with digits');
    t = await tryReg('24TH12'); ok(t.err >= 1 && t.onGrades === 0, 'short register number refused');
    t = await tryReg('24THL0XX'); ok(t.err >= 1 && t.onGrades === 0, 'lateral number with XX left in is refused');
    t = await tryReg('24thl012'); ok(t.err === 0 && t.onGrades === 9, 'lateral entry 24THL012 accepted; ECE sem 3 shows its 9 courses', JSON.stringify(t));
    ok((await page.locator('.subject').first().innerText()).includes('Electronic Devices'), 'ECE syllabus text is correct');

    console.log('\nPublic GPA → Not now');
    await gradePage('IT', 1, 'Ravi Kumar', '24th0042');
    ok(await page.locator('.subject').count() === 8, 'IT semester 1 shows 8 subjects');
    const grades = ['A+', 'A', 'B+', 'A+', 'A', 'B', 'A+'];
    for (let i = 0; i < 7; i++) await page.locator('.subject select').nth(i).selectOption(grades[i]);
    await page.locator('.sticky-bar .btn-primary', { hasText: 'Calculate' }).click();
    await page.waitForSelector('.ring-wrap');
    await page.waitForTimeout(1800);
    ok((await page.locator('.ring-wrap .num b').innerText()) === '8.89', 'GPA = 8.89');
    await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Not now")');
    await page.waitForSelector('.creator-card');
    ok((await page.locator('h1').innerText()).includes('Thank you'), 'Not now → thank-you with creator profile');
    ok(await page.evaluate(() => location.hash) === '#thanks', 'plain hash route (#thanks)');

    console.log('\nPublic GPA → Save → account → thanks');
    await hash('#gpa'); await page.waitForSelector('text=Enter to calculate');
    await page.click('text=Enter to calculate'); await page.waitForSelector('.subject');
    await page.locator('.sticky-bar .btn-primary', { hasText: 'Calculate' }).click();
    await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Save this calculation")');
    await page.waitForSelector('text=Create your account');
    ok(await page.locator('text=Saving:').count() === 1, 'signup shows pending calculation');
    await page.fill('input[placeholder="choose a username"]', 'ravi_k');
    const pws = page.locator('input[type=password]');
    await pws.nth(0).fill('ravi1234'); await pws.nth(1).fill('ravi1234');
    await page.click('text=Create account & save');
    await page.waitForSelector('.creator-card');
    ok(await page.locator('text=Saved to your account').count() > 0, 'saved on account creation');

    console.log('\nAccount holder');
    await hash('#dashboard');
    await page.waitForSelector('.ring-wrap');
    await page.waitForTimeout(1500);
    await shot('03-dashboard');
    ok((await page.locator('.ring-wrap .num b').innerText()) === '8.89', 'dashboard CGPA 8.89');
    await hash('#cgpa');
    await page.waitForSelector('.sem-row');
    ok(await page.locator('.sem-row .chip.ok').count() === 1, 'saved semester auto-filled');
    await page.locator('.sem-row input[type=number]').nth(2).fill('9');
    await page.locator('button.btn-primary', { hasText: /^Calculate$/ }).click();
    await page.waitForSelector('.ring-wrap');
    await page.waitForTimeout(1700);
    ok((await page.locator('.ring-wrap .num b').innerText()) === '8.95', 'CGPA 8.95');
    await page.waitForSelector('.modal');
    await page.click('.modal button:has-text("Save this calculation")');
    await page.waitForSelector('.creator-card');
    await hash('#profile');
    await page.waitForSelector('text=Your profile');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADq0/1WX3AAAAAElFTkSuQmCC', 'base64');
    await page.setInputFiles('input[type=file]', { name: 'me.png', mimeType: 'image/png', buffer: png });
    await page.waitForSelector('text=Save photo'); await page.click('text=Save photo');
    await page.waitForSelector('img.avatar.xl');
    ok(true, 'profile photo uploads');
    await page.fill('textarea[placeholder="A line about you (optional)"]', 'Third-year IT, into cybersecurity');
    await page.click('button:has-text("Save changes")');
    await page.waitForSelector('text=Profile saved');
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(400); await hash('#profile'); await page.waitForSelector('text=Your profile');
    ok((await page.inputValue('textarea[placeholder="A line about you (optional)"]')) === 'Third-year IT, into cybersecurity' && await page.locator('img.avatar.xl').count() === 1, 'account description and photo are stored and come back after a reload');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.hero, .main');
    await page.waitForTimeout(500);
    await hash('#dashboard');
    await page.waitForSelector('.ring-wrap');
    ok(true, 'login survives a page reload (same tab)');
    await page.click('text=Log out'); await page.waitForSelector('.hero');

    console.log('\nCreator');
    await hash('#login-creator');
    await page.waitForSelector('text=Set up creator access');
    await shot('04-creator-setup');
    const cpw = page.locator('input[type=password]');
    await cpw.nth(0).fill('Creator123'); await cpw.nth(1).fill('Creator123');
    await page.click('text=Create creator access');
    await page.waitForSelector('text=Last 14 days');
    await page.waitForTimeout(900);
    await shot('05-studio');
    const pub = await page.locator('.stat', { hasText: 'Public calculations' }).locator('.v').innerText();
    ok(pub === '2', 'studio counts 2 public calculations', pub);
    await page.click('.side >> text=Accounts');
    await page.waitForSelector('text=ravi_k');
    await page.click('.table .btn:has-text("Open")');
    await page.waitForSelector('text=Creator mode');
    ok(await page.locator('text=Ravi Kumar').count() > 0, 'creator opens an account without its password');
    await page.click('text=Return to Creator Studio');
    await page.waitForSelector('text=Accounts >> nth=0');
    for (const tab of ['Calculations', 'Creator page', 'Site & intro', 'Syllabus & grades', 'Backup & export', 'Security & activity']) {
      await page.click(`.side >> text=${tab}`);
      await page.waitForTimeout(450);
      ok(await page.locator('.content h2').count() > 0 && (await page.locator('text=Something went wrong').count()) === 0, `studio tab "${tab}" renders`);
      if (tab === 'Backup & export') {
        await shot('06-backup');
        await page.locator('button:has-text("Download CSV")').first().click();
        await page.waitForSelector('.modal textarea');
        const csv = await page.inputValue('.modal textarea');
        ok(csv.startsWith('id,username,passwordHash,name') && csv.includes('ravi_k') && !csv.includes('ravi1234'), 'accounts CSV has details and a password hash, not the password', csv.slice(0, 80));
        await page.click('.modal >> text=Close');
        await page.waitForTimeout(300);
      }
    }
    // creator page: photo + description, then what a visitor sees
    await page.click('.side >> text=Creator page');
    await page.waitForSelector('text=Edit the public creator page');
    const png2 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADq0/1WX3AAAAAElFTkSuQmCC', 'base64');
    await page.setInputFiles('.content input[type=file]', { name: 'creator.png', mimeType: 'image/png', buffer: png2 });
    await page.waitForSelector('text=Photo ready');
    const tas = page.locator('.content textarea');
    await page.locator('.content input.input, .content textarea').first().waitFor();
    await tas.nth(0).fill('Creator intro written in the studio.');
    await tas.nth(1).fill('Every number should be verifiable.');
    await tas.nth(2).fill('Built to save students time.');
    await page.click('text=Save creator page'); await page.waitForSelector('text=Creator page published');
    // ECE syllabus gap can be filled
    await page.click('.side >> text=Syllabus & grades');
    await page.waitForSelector('text=Credit check');
    await page.locator('button', { hasText: '＋ Add course' }).click();
    await page.locator('.subject input[placeholder="Course title"]').last().fill('Circuit Theory');
    await page.click('text=Save semester');
    await page.waitForTimeout(400);
    await page.click('text=Log out'); await page.waitForSelector('.hero');
    await hash('#about'); await page.waitForSelector('.creator-card');
    const cc = await page.locator('.creator-card').innerText();
    ok(cc.includes('Creator intro written in the studio.') && cc.includes('Every number should be verifiable.') && cc.includes('Built to save time'.replace('time', 'students time')), 'visitors see the creator description, philosophy and why-built');
    ok(await page.locator('.creator-card img').count() > 0, 'visitors see the creator photo');
    ok(await page.locator('text=Save creator page').count() === 0 && await page.locator('.creator-card textarea').count() === 0, 'creator page is read-only for visitors');
    await gradePage('ECE', 1, 'Eve Rao', '24TH0077');
    ok(await page.locator('.subject').count() === 10 && (await page.locator('.subject').last().innerText()).includes('Circuit Theory'), 'a course the creator adds to ECE semester 1 is live for students (9 built-in + 1)');

    console.log('\nLight theme + phone');
    const lctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' });
    const mp = await lctx.newPage();
    mp.on('pageerror', (e) => errors.push('mobile pageerror: ' + e.message));
    await mp.goto(B, { waitUntil: 'domcontentloaded' });
    await mp.click('.intro-skip');
    await mp.waitForSelector('.hero');
    await mp.waitForTimeout(1300);
    ok(await mp.evaluate(() => document.documentElement.dataset.theme) === 'light', 'follows the light system theme');
    const ov = await mp.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, window.innerWidth - 390));
    ok(ov <= 1, 'no horizontal scroll at 390px', `overflow ${ov}`);
    await mp.screenshot({ path: path.join(SHOTS, '07-mobile-light.png') });
    ok(errors.length === 0, 'no JavaScript errors', errors.join(' | '));
  } catch (e) {
    fail++; console.log('  ✗ crashed:', e.message.split('\n')[0]);
    await shot('crash').catch(() => {});
    if (errors.length) console.log('  errors:', errors.join(' | '));
  } finally { await browser.close(); srv.close(); }
  console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})\n`);
  process.exit(fail ? 1 : 0);
})();
