// Load the owner's original artwork; generated PNGs below test custom uploads only.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: 'dark' });
    let incoming = 'perro';
    await context.route('https://notes.test/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      const filename = path.join(root, pathname === '/' ? 'index.html' : pathname);
      const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
      return route.fulfill({ body: fs.readFileSync(filename), contentType: mime[path.extname(filename)] || 'text/plain' });
    });
    await context.route('https://appmaz.vip/**', route => route.fulfill({ json: { data: incoming } }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('https://notes.test/');
    const $ = selector => page.locator(selector);
    const pause = () => page.waitForTimeout(100);
    const loaded = () => page.waitForFunction(() => ['headerImage', 'footerImage'].every(id => {
      const img = document.getElementById(id);
      return img.complete && img.naturalWidth > 0 && (img.src.startsWith('blob:') || img.src.includes(`iphone-${document.documentElement.dataset.theme}-`));
    }));
    const screenshot = async name => {
      if (!process.env.ARTWORK_SCREENSHOT_DIR) return;
      fs.mkdirSync(process.env.ARTWORK_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.ARTWORK_SCREENSHOT_DIR, `${name}.png`) });
    };
    const openSettings = async () => {
      const box = await $('#noteFooter').boundingBox();
      await page.mouse.move(box.x + 20, box.y + Math.min(20, box.height / 2));
      await page.mouse.down(); await page.waitForTimeout(3100); await page.mouse.up();
      assert.equal(await $('#settingsPanel').evaluate(el => el.open), true);
    };
    const setRange = (id, value) => $(id).evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, value);
    const closeSettings = () => $('#doneBtn').click();
    await loaded(); await pause();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light'); // ignores OS dark
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)');
    await screenshot('iphone-light');
    await openSettings();
    await $('#userCode').fill('ABC');
    await setRange('#headerOffset', 25); await setRange('#footerOffset', -20);
    await $('#appearance').selectOption('dark'); await loaded();
    assert.equal(await $('#headerOffset').inputValue(), '0');
    assert.equal(await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content), '#000000');
    await setRange('#headerOffset', 10);
    await $('#appearance').selectOption('light'); await loaded();
    assert.equal(await $('#headerOffset').inputValue(), '25');
    assert.equal(await $('#footerOffset').inputValue(), '-20');
    // Generate plain local PNG fixtures for actual file upload / IndexedDB tests.
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 200;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#ddd'; ctx.fillRect(0, 0, 1000, 200);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const payload = { name: 'custom.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') };
    await $('#footerUpload').setInputFiles(payload);
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'Light footer saved.');
    assert.ok((await $('#footerImage').getAttribute('src')).startsWith('blob:'));
    assert.ok((await $('#footerFrame').getAttribute('class')).includes('custom-artwork'));
    await $('#headerUpload').setInputFiles(payload);
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'Light header saved.');
    // Moving a custom footer down must not clip its blue-dot control.
    await setRange('#footerOffset', 80);
    await closeSettings(); await pause();
    const dotTarget = await $('#acronymBtn').boundingBox();
    const footerBounds = await $('#noteFooter').boundingBox();
    assert.ok(dotTarget.y >= footerBounds.y && dotTarget.y + dotTarget.height <= footerBounds.y + footerBounds.height, 'Custom acronym control stays inside the visible footer');
    await $('#acronymBtn').click();
    await screenshot('custom-footer-lowered');
    await $('#acronymBtn').click();
    await openSettings();
    await setRange('#footerOffset', -20);
    // Invalid images keep the last successfully stored file.
    const src = await $('#footerImage').getAttribute('src');
    await $('#footerUpload').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent.includes('could not be opened'));
    assert.equal(await $('#footerImage').getAttribute('src'), src);
    await $('#appearance').selectOption('dark'); await loaded(); await pause();
    assert.ok(!(await $('#footerImage').getAttribute('src')).startsWith('blob:'));
    assert.ok(!(await $('#footerFrame').getAttribute('class')).includes('custom-artwork'));
    await $('#appearance').selectOption('light'); await loaded(); await pause();
    assert.ok((await $('#headerImage').getAttribute('src')).startsWith('blob:'));
    await closeSettings();
    await page.waitForFunction(() => document.getElementById('bodyDisplay').innerText === 'perro');
    await $('#bodyDisplay').fill('perros');
    await $('#acronymBtn').click();
    assert.equal(await $('.acronym-indicator').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(22, 131, 255)');
    assert.equal(await $('.acronym-indicator').evaluate(el => getComputedStyle(el).width), '10px');
    await screenshot('custom-acronym');
    await page.waitForTimeout(2100);
    assert.equal(await $('#bodyDisplay').innerText(), 'perros');
    assert.equal(await $('#acronymBtn').getAttribute('aria-pressed'), 'true');
    await $('#acronymBtn').click(); assert.equal(await $('#acronymBtn').getAttribute('aria-pressed'), 'false');
    await $('#acronymBtn').click(); incoming = 'Albert Einstein';
    await page.waitForFunction(() => document.getElementById('bodyDisplay').innerText.startsWith('Alfred Hitchcock'));
    assert.equal(await $('#acronymBtn').getAttribute('aria-pressed'), 'false');
    assert.ok(!(await $('#bodyDisplay').innerText()).split('\n').includes('Albert Einstein'));
    await page.reload(); await loaded(); await pause();
    assert.ok((await $('#footerImage').getAttribute('src')).startsWith('blob:'));
    assert.ok((await $('#headerImage').getAttribute('src')).startsWith('blob:'));
    await openSettings();
    assert.equal(await $('#headerOffset').inputValue(), '25');
    await $('#restoreFooter').click();
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'Light footer restored.');
    assert.ok(!(await $('#footerImage').getAttribute('src')).startsWith('blob:'));
    assert.ok((await $('#footerFrame').getAttribute('class')).includes('custom-artwork')); // custom header still present
    await $('#restoreHeader').click();
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'Light header restored.');
    assert.ok(!(await $('#footerFrame').getAttribute('class')).includes('custom-artwork'));
    await closeSettings(); await loaded(); await pause();
    const header = await $('#noteHeader').boundingBox(); const footer = await $('#noteFooter').boundingBox();
    const note = await $('#noteViewport').boundingBox();
    assert.equal(Math.round(note.y), Math.round(header.y + header.height));
    assert.equal(Math.round(note.y + note.height), Math.round(footer.y));
    await $('#bodyDisplay').fill(Array(60).fill('Editable note').join('\n'));
    await $('#noteViewport').evaluate(el => el.scrollTop = 300);
    await pause();
    assert.ok((await $('#titleDisplay').boundingBox()).y < header.y + header.height);
    assert.equal((await $('#noteHeader').boundingBox()).y, header.y);
    assert.equal((await $('#noteFooter').boundingBox()).y, footer.y);
    // Only the note viewport is resized for the keyboard; the footer is hidden.
    await page.evaluate(() => { window.testHeight = 500; Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => window.testHeight }); visualViewport.dispatchEvent(new Event('resize')); });
    await pause(); assert.equal(await $('#noteFooter').isVisible(), false);
    await page.evaluate(() => { window.testHeight = 844; visualViewport.dispatchEvent(new Event('resize')); });
    await pause(); assert.equal(await $('#noteFooter').isVisible(), true);
    // Default footer uses the compose-button ring, not the custom-image dot.
    await $('#acronymBtn').click();
    assert.notEqual(await $('.acronym-indicator').evaluate(el => getComputedStyle(el).width), '10px');
    assert.equal(await $('.acronym-indicator').evaluate(el => getComputedStyle(el).borderTopWidth), '2px');
    await screenshot('iphone-light-acronym');
    await $('#acronymBtn').click();
    await openSettings();
    await $('#appearance').selectOption('dark'); await loaded();
    await $('#footerUpload').setInputFiles(payload);
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'Dark footer saved.');
    page.once('dialog', dialog => dialog.accept());
    await $('#resetBtn').click();
    await page.waitForFunction(() => !document.getElementById('settingsPanel').open);
    await loaded(); await pause();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
    await openSettings(); await $('#appearance').selectOption('dark'); await loaded(); await pause();
    assert.ok(!(await $('#footerImage').getAttribute('src')).startsWith('blob:'));
    assert.equal(await $('#headerOffset').inputValue(), '0');
    await closeSettings(); await pause();
    await screenshot('iphone-dark');
    await $('#acronymBtn').click();
    await screenshot('iphone-dark-acronym');
    assert.deepEqual(errors, []);
    console.log('PASS: explicit themes, independent profiles, originals as image elements, PNG uploads, IndexedDB persistence, invalid file recovery, default restoration, custom blue dot, default ring, manual/automatic disarming, excluded characters, clipped scroll, secret hold, simulated keyboard, complete reset.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
