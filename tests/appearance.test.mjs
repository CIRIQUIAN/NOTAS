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

test('theme profiles are independent and survive reload', () => {
  const state = restoreState(null);
  state.artwork.light.headerOffset = 20;
  state.artwork.dark.footerOffset = -30;
  state.theme = 'dark';
  const restored = restoreState(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.theme, 'dark');
  assert.deepEqual(restored.artwork.light, { headerOffset: 20, footerOffset: 0 });
  assert.deepEqual(restored.artwork.dark, { headerOffset: 0, footerOffset: -30 });
  assert.equal(restoreState(null).artwork.light.headerOffset, 0);
});

test('invalid persisted positions cannot move the artwork arbitrarily offscreen', () => {
  assert.deepEqual(restoreAppearance({ theme: 'system', artwork: { light: { headerOffset: 999, footerOffset: -999 }, dark: { headerOffset: '10', footerOffset: null } } }), {
    theme: 'light', artwork: { light: { headerOffset: 80, footerOffset: -80 }, dark: { headerOffset: 0, footerOffset: 0 } },
  });
});

test('scrolling boundaries follow shifted artwork and retain the footer gesture target', () => {
  const values = { headerHeight: 85, footerHeight: 85, safeTop: 20, safeBottom: 10, headerOffset: 15, footerOffset: -20, keyboardOpen: false };
  assert.deepEqual(artworkBounds(values), { headerTop: 35, footerBottom: 30, top: 120, bottom: 115 });
  assert.equal(artworkBounds({ ...values, keyboardOpen: true }).bottom, 0);
  assert.ok(artworkBounds({ ...values, footerOffset: 80 }).bottom >= 44);
  assert.ok(artworkBounds({ ...values, headerOffset: -80 }).top >= 44);
});
