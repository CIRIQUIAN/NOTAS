import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreState } from '../note-core.mjs';
import { restoreAppearance, artworkBounds } from '../appearance.mjs';

test('old notes migrate to iPhone light without losing edits or the API baseline', () => {
  const state = restoreState({ body: 'perros', lastReceived: 'perro', title: 'My note', titleX: 15 });
  assert.equal(state.theme, 'light');
  assert.equal(state.body, 'perros');
  assert.equal(state.lastReceived, 'perro');
  assert.equal(state.titleX, 15);
});

test('adding Android profiles preserves the previous iPhone settings and draft', () => {
  const saved = { theme: 'dark', artwork: { dark: { footerOffset: -11 }, light: { headerOffset: 19 } }, body: 'perros', lastReceived: 'perro' };
  const restored = restoreState(saved);
  assert.equal(restored.theme, 'dark');
  assert.equal(restored.body, 'perros');
  assert.equal(restored.lastReceived, 'perro');
  assert.equal(restored.artwork.light.headerOffset, 19);
  assert.equal(restored.artwork.dark.footerOffset, -11);
  assert.equal(restored.artwork['android-dark'].footerOffset, 0);
  assert.equal(restored.artwork['android-light'].headerOffset, 0);
});

test('theme profiles are independent and survive reload', () => {
  const state = restoreState(null);
  state.artwork.light.headerOffset = 20;
  state.artwork.dark.footerOffset = -30;
  state.artwork['android-light'].footerOffset = 12;
  state.artwork['android-dark'].headerOffset = -5;
  state.theme = 'android-dark';
  const restored = restoreState(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.theme, 'android-dark');
  assert.deepEqual(restored.artwork.light, { headerOffset: 20, footerOffset: 0 });
  assert.deepEqual(restored.artwork.dark, { headerOffset: 0, footerOffset: -30 });
  assert.deepEqual(restored.artwork['android-light'], { headerOffset: 0, footerOffset: 12 });
  assert.deepEqual(restored.artwork['android-dark'], { headerOffset: -5, footerOffset: 0 });
  assert.equal(restoreState(null).artwork.light.headerOffset, 0);
});

test('invalid persisted positions cannot move the artwork arbitrarily offscreen', () => {
  const restored = restoreAppearance({ theme: 'system', artwork: { light: { headerOffset: 999, footerOffset: -999 }, dark: { headerOffset: '10', footerOffset: null } } });
  assert.equal(restored.theme, 'light');
  assert.deepEqual(restored.artwork.light, { headerOffset: 80, footerOffset: -80 });
  assert.deepEqual(restored.artwork.dark, { headerOffset: 0, footerOffset: 0 });
});

test('extreme vertical offsets still leave space for the reminder and note in landscape', () => {
  const bounds = artworkBounds({ headerHeight: 80, footerHeight: 80, safeTop: 0, safeBottom: 8,
    headerOffset: 80, footerOffset: -80, keyboardOpen: false, maxArtworkHeight: 188 });
  assert.deepEqual(bounds, { headerTop: 10, footerBottom: 18, top: 90, bottom: 98 });
});

test('scrolling boundaries follow shifted artwork and retain the footer button', () => {
  const values = { headerHeight: 85, footerHeight: 85, safeTop: 20, safeBottom: 10, headerOffset: 15, footerOffset: -20, keyboardOpen: false };
  assert.deepEqual(artworkBounds(values), { headerTop: 35, footerBottom: 30, top: 120, bottom: 115 });
  assert.equal(artworkBounds({ ...values, keyboardOpen: true }).bottom, 0);
  assert.ok(artworkBounds({ ...values, footerOffset: 80 }).bottom >= 44);
  const android = artworkBounds({ ...values, footerOffset: 80, androidFooter: true });
  assert.ok(android.bottom - values.safeBottom > values.footerHeight * 178 / 234, 'All three dots remain above the safe area');
  assert.ok(artworkBounds({ ...values, headerOffset: -80 }).top >= 44);
});
