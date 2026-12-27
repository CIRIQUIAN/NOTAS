// Load the owner's original artwork; generated PNGs below test custom uploads only.
const { chromium, webkit } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
(async () => {
  const engine = process.env.WEBKIT_PATH ? webkit : chromium;
  // Use a throwaway profile. Private WebKit contexts reject IndexedDB file uploads.
  const context = await engine.launchPersistentContext('', {
    executablePath: process.env.WEBKIT_PATH || process.env.CHROMIUM_PATH,
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: 'dark',
  });
  try {
    let incoming = 'perro';
    await context.route('https://notes.test/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      const filename = path.join(root, pathname === '/' ? 'index.html' : pathname);
      const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
      return route.fulfill({ body: fs.readFileSync(filename), contentType: mime[path.extname(filename)] || 'text/plain' });
    });
    await context.route('https://appmaz.vip/**', route => route.fulfill({
      headers: { 'Access-Control-Allow-Origin': 'https://notes.test' }, json: { data: incoming },
    }));
    await require('./controls.browser.cjs')(context, text => { incoming = text; });
    incoming = 'perro';
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('https://notes.test/');
    const $ = selector => page.locator(selector);
    const pause = () => page.waitForTimeout(100);
    const loaded = () => page.waitForFunction(() => ['headerImage', 'footerImage'].every(id => {
      const img = document.getElementById(id);
      const { platform, theme } = document.documentElement.dataset;
      return img.complete && img.naturalWidth > 0 && (img.src.startsWith('blob:') || img.src.includes(`${platform}-${theme}-`));
    }));
    const screenshot = async name => {
      if (!process.env.ARTWORK_SCREENSHOT_DIR) return;
      fs.mkdirSync(process.env.ARTWORK_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.ARTWORK_SCREENSHOT_DIR, `${name}.png`) });
    };
    const openSettings = async () => {
      const box = await $('#noteFooter').boundingBox();
      for (let i = 0; i < 4; i++) await page.touchscreen.tap(box.x + 20, box.y + Math.min(20, box.height / 2));
      assert.equal(await $('#settingsPanel').evaluate(el => el.open), true);
    };
    const setRange = (id, value) => $(id).evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, value);
    const closeSettings = () => $('#doneBtn').click();
    await loaded(); await pause();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light'); // ignores OS dark
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)');
    await screenshot('iphone-light');
    const bodyStart = (await $('#bodyDisplay').boundingBox()).y;
    await setRange('#titleY', 0); await pause();
    const first = (await $('#titleDisplay').boundingBox()).y;
    const imageHeight = (await $('#headerImage').boundingBox()).height;
    // The iPhone buttons end around row 145 of 256.
    assert.ok(Math.abs(first - imageHeight * 145 / 256) < 2);
    assert.equal((await $('#bodyDisplay').boundingBox()).y, bodyStart);
    await screenshot('title-zero');
    for (const id of ['titleY', 'bodyY']) {
      const slider = await $('#' + id).evaluate(el => [el.max, el.step]);
      assert.deepEqual(slider, ['50', '0.2']);
    }
    await setRange('#titleY', 50); await setRange('#bodyY', 50); await pause();
    const lowestTitle = await $('#titleDisplay').boundingBox();
    const lowestBody = await $('#bodyDisplay').boundingBox();
    assert.ok(lowestBody.y <= page.viewportSize().height / 2 + 0.1);
    assert.ok(lowestTitle.y + lowestTitle.height < lowestBody.y);
    await setRange('#titleY', 0.2); await setRange('#bodyY', 12); await pause();
    assert.ok((await $('#titleDisplay').boundingBox()).y - first < 2);
    assert.equal(await $('#titleYLabel').innerText(), '0.2%');
    await setRange('#titleY', 1); await pause();
    assert.ok((await $('#titleDisplay').boundingBox()).y > first);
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
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'iPhone · Light footer saved.');
    assert.ok((await $('#footerImage').getAttribute('src')).startsWith('blob:'));
    assert.ok((await $('#footerFrame').getAttribute('class')).includes('custom-artwork'));
    await $('#headerUpload').setInputFiles(payload);
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'iPhone · Light header saved.');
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
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'iPhone · Light footer restored.');
    assert.ok(!(await $('#footerImage').getAttribute('src')).startsWith('blob:'));
    assert.ok((await $('#footerFrame').getAttribute('class')).includes('custom-artwork')); // custom header still present
    await $('#restoreHeader').click();
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'iPhone · Light header restored.');
    assert.ok(!(await $('#footerFrame').getAttribute('class')).includes('custom-artwork'));
    await closeSettings(); await loaded(); await pause();
    const header = await $('#noteHeader').boundingBox(); const footer = await $('#noteFooter').boundingBox();
    const note = await $('#noteViewport').boundingBox();
    assert.equal(Math.round(note.y), Math.round(header.y + header.height));
    const reminder = await $('#secretMenuReminder').boundingBox();
    assert.equal(Math.round(note.y + note.height), Math.round(reminder?.y ?? footer.y));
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
    await page.waitForFunction(() => document.getElementById('imageStatus').textContent === 'iPhone · Dark footer saved.');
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
    await $('#acronymBtn').click();
    // Touch the actual dots in the supplied images, independently of the button box.
    const tapDot = async (pixelY, armed) => {
      const image = await $('#footerImage').boundingBox();
      const x = image.x + image.width * 960 / 1080;
      const y = image.y + image.height * pixelY / 234;
      assert.ok(y < page.viewportSize().height, 'Dot is visible');
      await page.touchscreen.tap(x, y);
      assert.equal(await $('#acronymBtn').getAttribute('aria-pressed'), String(armed));
      assert.equal(await $('.android-dots').isVisible(), armed);
    };
    await openSettings();
    incoming = 'perro';
    await $('#userCode').fill('ABC');
    await $('#appearance').selectOption('android-light'); await loaded();
    await closeSettings(); await pause();
    await page.waitForFunction(() => document.getElementById('bodyDisplay').innerText === 'perro');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)');
    assert.equal(await page.evaluate(async () => (await document.fonts.load('20px "Notes Roboto"', 'Ángel Łukasz')).length), 2);
    await $('#titleDisplay').fill('Notes');
    await $('#bodyDisplay').fill('perros');
    await tapDot(136, true);
    await screenshot('android-light-acronym');
    await page.waitForTimeout(2100);
    assert.equal(await $('#bodyDisplay').innerText(), 'perros');
    await tapDot(172, false);
    await screenshot('android-light');
    await openSettings();
    await setRange('#footerOffset', -32);
    await $('#appearance').selectOption('android-dark'); await loaded();
    assert.equal(await $('#footerOffset').inputValue(), '0');
    assert.equal(await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content), '#131313');
    await closeSettings(); await pause();
    await page.reload(); await loaded(); await pause();
    assert.equal(await $('#appearance').inputValue(), 'android-dark');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(19, 19, 19)');
    await screenshot('android-dark');
    await tapDot(150, true);
    await screenshot('android-dark-acronym');
    await page.waitForTimeout(2100);
    assert.equal(await $('#acronymBtn').getAttribute('aria-pressed'), 'true');
    incoming = 'Albert Einstein';
    await page.waitForFunction(() => document.getElementById('bodyDisplay').innerText.startsWith('Alfred Hitchcock'));
    assert.equal(await $('.android-dots').isVisible(), false);
    await openSettings();
    await setRange('#footerOffset', 80);
    await closeSettings(); await pause();
    await tapDot(168, true);
    await tapDot(132, false);
    await openSettings();
    await $('#appearance').selectOption('android-light'); await loaded();
    assert.equal(await $('#footerOffset').inputValue(), '-32');
    await closeSettings();
    for (const [width, height] of [[320, 640], [844, 390], [768, 1024]]) {
      await page.setViewportSize({ width, height }); await pause();
      await tapDot(154, true);
      await tapDot(172, false);
    }
    await page.setViewportSize({ width: 390, height: 844 }); await pause();
    await openSettings();
    await $('#footerUpload').setInputFiles(payload);
    await page.waitForFunction(() => document.getElementById('footerImage').src.startsWith('blob:'));
    await closeSettings();
    await $('#acronymBtn').click();
    assert.equal(await $('.acronym-indicator').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(22, 131, 255)');
    assert.equal(await $('.android-dots').isVisible(), false);
    await $('#acronymBtn').click();
    await openSettings();
    await $('#appearance').selectOption('light');
    await page.waitForFunction(() => document.getElementById('footerImage').src.endsWith('iphone-light-footer.jpg'));
    assert.match(await $('#footerImage').getAttribute('src'), /iphone-light-footer\.jpg$/);
    await $('#appearance').selectOption('android-light');
    await page.waitForFunction(() => document.getElementById('footerImage').src.startsWith('blob:'));
    assert.match(await $('#footerImage').getAttribute('src'), /^blob:/);
    await $('#restoreFooter').click();
    await page.waitForFunction(() => document.getElementById('footerImage').src.endsWith('android-light-footer.jpg'));
    await closeSettings(); await loaded(); await pause();
    await tapDot(154, true);
    await openSettings();
    await $('#headerUpload').setInputFiles(payload);
    await page.waitForFunction(() => document.getElementById('headerImage').src.startsWith('blob:'));
    await closeSettings(); await pause();
    assert.equal(await $('#noteFooter').evaluate(el => getComputedStyle(el, '::after').backgroundColor), 'rgb(22, 131, 255)');
    await screenshot('android-custom-header');
    await tapDot(154, false);
    assert.deepEqual(errors, []);
    console.log('PASS: iPhone and Android light/dark artwork, Roboto, three-dot touch targets, independent profiles, PNG uploads, IndexedDB persistence, invalid file recovery, restoration, custom blue dot, compose ring, one-shot acronyms, excluded names, clipped scroll, four taps, simulated keyboard and reset.');
  } finally { await context.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
