// Keep the original iPhone keys for saved positions and IndexedDB images.
export const appearances = {
  light: { platform: 'iphone', scheme: 'light', label: 'iPhone · Light', paper: '#ffffff' },
  dark: { platform: 'iphone', scheme: 'dark', label: 'iPhone · Dark', paper: '#000000' },
  'android-light': { platform: 'android', scheme: 'light', label: 'Android · Light', paper: '#ffffff' },
  'android-dark': { platform: 'android', scheme: 'dark', label: 'Android · Dark', paper: '#131313' },
};
export const themes = Object.keys(appearances);
export function restoreAppearance(saved) {
  const artwork = {};
  for (const theme of themes) {
    artwork[theme] = { headerOffset: 0, footerOffset: 0 };
    for (const key of ['headerOffset', 'footerOffset']) {
      const value = saved?.artwork?.[theme]?.[key];
      if (typeof value === 'number' && Number.isFinite(value)) artwork[theme][key] = Math.min(80, Math.max(-80, value));
    }
  }
  return { theme: themes.includes(saved?.theme) ? saved.theme : 'light', artwork };
}
export function defaultImage(theme, slot) {
  const { platform, scheme } = appearances[theme];
  return `./assets/${platform}-${scheme}-${slot}.jpg`;
}

// Shrink only inward offsets if the note and reminder need room in landscape.
export function artworkBounds({ headerHeight, footerHeight, safeTop, safeBottom, headerOffset, footerOffset, keyboardOpen, androidFooter = false, maxArtworkHeight = Infinity }) {
  const padding = Math.max(0, headerOffset) + (keyboardOpen ? 0 : Math.max(0, -footerOffset));
  const available = maxArtworkHeight - safeTop - headerHeight - (keyboardOpen ? 0 : safeBottom + footerHeight);
  if (padding > 0 && padding > available) {
    const scale = Math.max(0, available) / padding;
    if (headerOffset > 0) headerOffset *= scale;
    if (footerOffset < 0) footerOffset *= scale;
  }
  const headerTop = safeTop + Math.max(44 - headerHeight, headerOffset);
  // The lowest Android dot ends at y=178 in the 234px footer.
  const visibleFooter = androidFooter ? Math.max(44, footerHeight * 0.8) : 44;
  const footerBottom = safeBottom - Math.min(footerHeight - visibleFooter, footerOffset);
  return {
    headerTop,
    footerBottom,
    top: Math.max(44, headerHeight + headerTop),
    bottom: keyboardOpen ? 0 : Math.max(44, footerHeight + footerBottom),
  };
}
