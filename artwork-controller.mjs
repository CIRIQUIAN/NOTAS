import { appearances, defaultImage } from './appearance.mjs?v=11';
import { readImage, writeImage, removeImage, clearImages, validateImage } from './image-store.mjs';

export function setupArtwork({ getTheme, onLayout }) {
  const $ = id => document.getElementById(id);
  const objectUrls = new Map();
  let revision = 0;
  let busy = false;
  const status = message => { $('imageStatus').textContent = message; };
  function setBusy(value) {
    busy = value;
    for (const id of ['headerUpload', 'footerUpload', 'restoreHeader', 'restoreFooter', 'resetBtn']) $(id).disabled = value;
  }
  function apply(slot, blob, theme) {
    const old = objectUrls.get(slot);
    const url = blob ? URL.createObjectURL(blob) : defaultImage(theme, slot);
    objectUrls.set(slot, blob ? url : null);
    $(`${slot}Image`).src = url;
    $(`${slot}Preview`).src = url;
    if (old) URL.revokeObjectURL(old);
  }
  function setCustomIndicator(custom, keepMenu = false) {
    const footer = $('noteFooter');
    const frame = $('footerFrame');
    footer.classList.toggle('custom-artwork', custom);
    frame.classList.toggle('custom-artwork', custom && !keepMenu);
    // Keep the generic dot in the visible footer, independent of image offsets.
    // The default control follows the compose icon or the three Android dots.
    const parent = custom && !keepMenu ? footer : frame;
    if ($('acronymBtn').parentElement !== parent) parent.append($('acronymBtn'));
  }
  async function refresh() {
    const current = ++revision;
    const theme = getTheme();
    try {
      const [header, footer] = await Promise.all([readImage(theme, 'header'), readImage(theme, 'footer')]);
      if (current !== revision) return;
      apply('header', header, theme);
      apply('footer', footer, theme);
      // Replacing only the Android header leaves a visible three-dot menu.
      setCustomIndicator(Boolean(header || footer), appearances[theme].platform === 'android' && !footer);
      onLayout();
    } catch {
      if (current !== revision) return;
      apply('header', null, theme);
      apply('footer', null, theme);
      setCustomIndicator(false);
      status('Custom image storage is unavailable. Default images are being used.');
      onLayout();
    }
  }
  async function update(slot, file) {
    if (busy) return;
    const theme = getTheme();
    setBusy(true);
    status(file ? 'Saving image…' : 'Restoring default image…');
    try {
      if (file) await writeImage(theme, slot, await validateImage(file));
      else await removeImage(theme, slot);
      await refresh();
      status(`${appearances[theme].label} ${slot} ${file ? 'saved' : 'restored'}.`);
    } catch (error) {
      status(error.message || 'The image could not be saved. Your previous image has been kept.');
    } finally {
      $(`${slot}Upload`).value = '';
      setBusy(false);
    }
  }
  for (const slot of ['header', 'footer']) {
    const img = $(`${slot}Image`);
    img.addEventListener('load', () => { img.style.visibility = ''; onLayout(); });
    img.addEventListener('error', () => {
      img.style.visibility = 'hidden';
      status('An image could not be loaded. Try restoring the default image or selecting another file.');
      onLayout();
    });
    $(`${slot}Upload`).addEventListener('change', event => {
      const file = event.target.files?.[0];
      if (file) update(slot, file);
    });
    $(`restore${slot[0].toUpperCase()}${slot.slice(1)}`).addEventListener('click', () => update(slot, null));
  }
  return {
    refresh,
    async clear() {
      if (busy) throw new Error('Wait until the current image is saved.');
      setBusy(true);
      try { await clearImages(); } finally { setBusy(false); }
    },
  };
}
