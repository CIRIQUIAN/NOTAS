const assert = require('node:assert/strict');

module.exports = async function checkControls(context, send) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => { errors.push(dialog.message()); dialog.dismiss(); });
  await page.clock.install();
  await page.addInitScript(() => {
    // Model a phone that requires one user interaction, then grants the lock.
    window.requests = 0;
    window.releases = 0;
    Object.defineProperty(navigator, 'wakeLock', { value: {
      async request(type) {
        if (type !== 'screen') throw Error('Wrong lock type');
        if (++window.requests === 1) throw new DOMException('Denied', 'NotAllowedError');
        const lock = new EventTarget();
        lock.release = async () => {
          window.releases++;
          lock.released = true;
          lock.dispatchEvent(new Event('release'));
        };
        window.currentLock = lock;
        return lock;
      },
    } });
  });
  const $ = id => page.locator('#' + id);
  const taps = async (count, x = 170, y = 410) => {
    for (let i = 0; i < count; i++) await page.touchscreen.tap(x, y);
  };
  const menu = $('settingsPanel');
  const hint = $('secretMenuReminder');
  const close = async () => {
    await $('closeBtn').tap();
    await menu.waitFor({ state: 'hidden' });
    await page.waitForTimeout(70);
  };
  const locks = () => page.evaluate(() => [window.requests, window.releases]);
  await page.goto('https://notes.test/');
  assert.deepEqual(await locks(), [1, 0]);
  await taps(1);
  assert.deepEqual(await locks(), [2, 0]);
  await page.clock.fastForward(8000);
  assert.equal(await hint.isVisible(), true);
  assert.match(await hint.innerText(), /Secret Menu.*four times in less than one second/);
  await taps(3);
  assert.equal(await menu.isVisible(), false);
  await page.waitForTimeout(1010);
  await taps(1);
  assert.equal(await menu.isVisible(), false);
  await $('acronymBtn').tap();
  await $('acronymBtn').tap();
  await taps(3, 10, 10);
  assert.equal(await menu.isVisible(), false);
  await taps(1, 10, 10);
  assert.equal(await menu.isVisible(), true);
  assert.equal(await $('settingsHeading').innerText(), 'Secret Menu');
  assert.equal(await $('showSecretMenuReminder').isChecked(), true);
  assert.equal(await $('keepScreenAwake').count(), 0);
  assert.doesNotMatch(await menu.innerText(), /Keep Screen Awake/i);
  assert.deepEqual(await locks(), [2, 0]);
  await $('showSecretMenuReminder').tap();
  await close();
  // An existing installation may have turned the old switch off.
  await page.evaluate(() => {
    localStorage.notes_v4 = JSON.stringify({ ...JSON.parse(localStorage.notes_v4), keepScreenAwake: false });
  });
  await page.reload();
  assert.equal(await hint.isVisible(), false);
  assert.deepEqual(await locks(), [1, 0]);
  await taps(4);
  assert.deepEqual(await locks(), [2, 0]);
  await $('showSecretMenuReminder').tap();
  assert.deepEqual(await locks(), [2, 0]);
  await page.evaluate(() => window.currentLock.release());
  await page.clock.fastForward(1100);
  assert.deepEqual(await locks(), [3, 1]);
  const visibility = hidden => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await visibility(true);
  await page.clock.fastForward(10000);
  assert.deepEqual(await locks(), [3, 2]);
  await visibility(false);
  await page.evaluate(() => { delete document.hidden; });
  assert.deepEqual(await locks(), [4, 2]);
  await $('userCode').fill('AB');
  await close();
  await page.clock.fastForward(8000);
  assert.equal(await hint.isVisible(), true);
  await $('bodyDisplay').fill('Editable draft');
  const box = await $('bodyDisplay').boundingBox();
  await taps(4, box.x + 45, box.y + 12);
  assert.equal(await menu.isVisible(), true);
  assert.equal(await page.evaluate(() => getSelection().toString()), '');
  assert.equal(await $('bodyDisplay').innerText(), 'Editable draft');
  send('First result');
  await $('userCode').fill('ABC');
  await page.clock.fastForward(8500);
  await close();
  await page.waitForFunction(() => document.getElementById('bodyDisplay').innerText === 'First result');
  const position = await hint.boundingBox();
  const bodyY = (await $('bodyDisplay').boundingBox()).y;
  send('An incoming line\n'.repeat(90));
  await page.clock.fastForward(6000);
  await page.waitForFunction(() => document.getElementById('bodyDisplay').innerText.startsWith('An incoming'));
  const area = $('noteViewport');
  const rect = await area.boundingBox();
  assert.ok(Math.abs(rect.y + rect.height - position.y) < 1);
  assert.ok(Math.abs(position.y + position.height - (await $('noteFooter').boundingBox()).y) < 1);
  await area.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert.deepEqual(await hint.boundingBox(), position);
  await area.evaluate(el => { el.scrollTop = 0; });
  await page.clock.fastForward(1100);
  await page.waitForTimeout(60);
  assert.equal(await hint.isVisible(), false);
  assert.equal((await $('bodyDisplay').boundingBox()).y, bodyY);
  assert.ok((await area.boundingBox()).height > rect.height);
  await taps(4);
  await checkSliders(page);
  await close();
  assert.equal(await hint.isVisible(), false);
  await page.reload();
  assert.equal(await hint.isVisible(), true);
  await page.clock.fastForward(7100);
  assert.equal(await hint.isVisible(), false);
  await taps(4);
  await $('showSecretMenuReminder').tap();
  await close();
  await page.reload();
  assert.equal(await hint.isVisible(), false, 'Opting out also hides the timed reminder');
  await taps(4);
  await $('userCode').fill('');
  await $('showSecretMenuReminder').tap();
  await close();
  assert.equal(await hint.isVisible(), true);
  assert.deepEqual(errors, []);
  await page.evaluate(() => localStorage.clear());
  await page.close();
  console.log('PASS: silent wake lock, four taps, editing, reminder timing, saved switches and sliders.');
};

async function checkSliders(page) {
  const panel = page.locator('#settingsPanel');
  const ranges = await panel.locator('input[type="range"]').all();
  assert.equal(ranges.length, 8);
  const cdp = !process.env.WEBKIT_PATH
    ? await page.context().newCDPSession(page) : null;
  for (const range of ranges) {
    await range.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(50);
    const box = await range.boundingBox();
    const x = box.x + 32, y = box.y + box.height / 2;
    const original = await range.inputValue();
    await page.touchscreen.tap(x, y);
    assert.equal(await range.inputValue(), original, 'A tap must not jump to the contact point');
    if (!cdp) continue;
    const swipe = async (dx, dy) => {
      const touch = (type, fraction) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * fraction, y: y + dy * fraction }],
      });
      await touch('touchStart', 0);
      for (let step = 1; step <= 5; step++) await touch('touchMove', step / 5);
      await page.waitForTimeout(80);
      const horizontal = dx > dy;
      assert.equal(await range.evaluate(el => el.parentElement.classList.contains('adjusting')), horizontal);
      assert.equal(await panel.evaluate(el => el.open), true);
      if (horizontal) {
        assert.equal(await panel.evaluate(el => el.scrollTop), before);
        assert.equal(await range.evaluate(el => getComputedStyle(el.labels[0]).opacity), '1');
        assert.equal(await range.evaluate(el => el.labels[0].querySelector('output').value.startsWith(el.value)), true);
      }
      await touch('touchEnd', 1);
      assert.equal(await panel.locator('.adjusting').count(), 0);
      assert.equal(await panel.evaluate(el => el.open), true);
      await page.waitForTimeout(50);
    };
    const before = await panel.evaluate(el => el.scrollTop);
    await swipe(14, 105);
    assert.ok(await panel.evaluate(el => el.scrollTop) < before, 'Vertical drag scrolls the menu');
    assert.equal(await range.inputValue(), original);
    await panel.evaluate((el, top) => { el.scrollTop = top; }, before);
    await page.waitForTimeout(60);
    await swipe(75, 4);
    assert.ok(Number(await range.inputValue()) > Number(original), 'Horizontal drag adjusts the value');
  }
  const last = ranges.at(-1);
  const value = Number(await last.inputValue());
  await last.press('ArrowRight');
  assert.equal(Number(await last.inputValue()), value + 1);
}
