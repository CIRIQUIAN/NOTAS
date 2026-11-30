export const themes = ['light', 'dark'];
export const artworkDefaults = Object.freeze({
  light: Object.freeze({ headerOffset: 0, footerOffset: 0 }),
  dark: Object.freeze({ headerOffset: 0, footerOffset: 0 }),
});
export function restoreAppearance(saved) {
  const artwork = {};
  for (const theme of themes) {
    artwork[theme] = { ...artworkDefaults[theme] };
    for (const key of ['headerOffset', 'footerOffset']) {
      const value = saved?.artwork?.[theme]?.[key];
      if (typeof value === 'number' && Number.isFinite(value)) artwork[theme][key] = Math.min(80, Math.max(-80, value));
    }
  }
  return { theme: saved?.theme === 'dark' ? 'dark' : 'light', artwork };
}
export function defaultImage(theme, slot) {
  return `./assets/iphone-${theme}-${slot}.jpg`;
}

// Keep a usable note area and footer gesture target even with extreme offsets.
export function artworkBounds({ headerHeight, footerHeight, safeTop, safeBottom, headerOffset, footerOffset, keyboardOpen }) {
  const headerTop = safeTop + Math.max(44 - headerHeight, headerOffset);
  const footerBottom = safeBottom - Math.min(footerHeight - 44, footerOffset);
  return {
    headerTop,
    footerBottom,
    top: Math.max(44, headerHeight + headerTop),
    bottom: keyboardOpen ? 0 : Math.max(44, footerHeight + footerBottom),
  };
}
