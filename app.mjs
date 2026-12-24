import { ranges, restoreState, receiveText, isValidCode } from './note-core.mjs?v=11';
import { NotePoller } from './note-poller.mjs?v=11';
import { appearances, artworkBounds } from './appearance.mjs?v=11';
import { setupArtwork } from './artwork-controller.mjs?v=11';
import { setupMenuGesture, setupSlider } from './gestures.mjs';
import { setupScreenAwake } from './screen-awake.mjs';

const STORAGE_KEY = 'notes_v4';
const LEGACY_KEY = 'nota_api_fondo_configurable_v3';
const $ = id => document.getElementById(id);
let state;
try {
  state = restoreState(JSON.parse(localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY) || 'null'));
} catch {
  state = restoreState(null);
}
const title = $('titleDisplay');
const body = $('bodyDisplay');
const viewport = $('noteViewport');
const content = $('noteContent');
const settings = $('settingsPanel');
const app = $('app');
const reminder = $('secretMenuReminder');
const setScreenAwake = setupScreenAwake();
$('appearance').replaceChildren(...Object.entries(appearances).map(([id, { label }]) => new Option(label, id)));
let keyboardOpen = false;
let layoutFrame = 0;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    // Retire the former user-uploaded image only after the new state is durable.
    localStorage.removeItem(LEGACY_KEY);
    $('storageWarning').hidden = true;
  } catch {
    $('storageWarning').hidden = false;
  }
}

function layout() {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(() => {
    const style = getComputedStyle(app);
    const profile = state.artwork[state.theme];
    const reminderHeight = reminder.getBoundingClientRect().height;
    const bounds = artworkBounds({
      maxArtworkHeight: app.clientHeight - reminderHeight - 72,
      headerHeight: $('headerImage').getBoundingClientRect().height,
      footerHeight: $('footerImage').getBoundingClientRect().height,
      safeTop: parseFloat(style.getPropertyValue('--safe-top')) || 0,
      safeBottom: parseFloat(style.getPropertyValue('--safe-bottom')) || 0,
      androidFooter: appearances[state.theme].platform === 'android' && !$('footerImage').src.startsWith('blob:'),
      ...profile, keyboardOpen,
    });
    $('headerFrame').style.top = `${bounds.headerTop}px`;
    $('footerFrame').style.bottom = `${bounds.footerBottom}px`;
    $('noteHeader').style.height = `${bounds.top}px`;
    $('noteFooter').style.height = `${bounds.bottom}px`;
    reminder.style.bottom = `${bounds.bottom}px`;
    viewport.style.top = `${bounds.top}px`;
    viewport.style.bottom = `${bounds.bottom + reminderHeight}px`;
    // Keep saved vertical positions stable when the reminder disappears.
    const height = Math.max(0, app.clientHeight - bounds.top - bounds.bottom);
    for (const [element, prefix] of [[title, 'title'], [body, 'body']]) {
      element.style.left = `${state[`${prefix}X`]}%`;
      element.style.width = `${95 - state[`${prefix}X`]}%`;
      element.style.fontSize = `${state[`${prefix}Size`]}px`;
    }
    const titleTop = height * state.titleY / 100;
    const bodyTop = Math.max(height * state.bodyY / 100, titleTop + title.offsetHeight + 14);
    title.style.top = `${titleTop}px`;
    body.style.top = `${bodyTop}px`;
    content.style.height = `${Math.max(viewport.clientHeight, bodyTop + body.offsetHeight + 28)}px`;
  });
}

function syncControls() {
  $('userCode').value = state.userCode;
  $('showSecretMenuReminder').checked = state.showSecretMenuReminder;
  $('keepScreenAwake').checked = state.keepScreenAwake;
  $('appearance').value = state.theme;
  for (const key of ['headerOffset', 'footerOffset']) {
    $(key).value = state.artwork[state.theme][key];
    $(`${key}Label`).value = `${state.artwork[state.theme][key]} px`;
  }
  $('artworkPreview').style.setProperty('--preview-header-offset', `${state.artwork[state.theme].headerOffset / 3}px`);
  $('artworkPreview').style.setProperty('--preview-footer-offset', `${state.artwork[state.theme].footerOffset / 3}px`);
  for (const key of Object.keys(ranges)) {
    $(key).value = state[key];
    $(`${key}Label`).value = `${state[key]}${key.endsWith('Size') ? ' px' : '%'}`;
  }
  const invalid = state.userCode !== '' && !isValidCode(state.userCode);
  $('userCode').setAttribute('aria-invalid', String(invalid));
  $('codeHelp').textContent = invalid
    ? 'The code must contain exactly 3 letters (A–Z).'
    : 'Enter your 3-letter code. Leave empty to disconnect.';
  $('acronymBtn').setAttribute('aria-pressed', String(state.acronymEnabled));
  $('acronymBtn').title = `Acronym mode: ${state.acronymEnabled ? 'on' : 'off'}`;
  layout();
}

const artwork = setupArtwork({ getTheme: () => state.theme, onLayout: layout });
function applyTheme() {
  const { platform, scheme, paper } = appearances[state.theme];
  const root = document.documentElement;
  root.dataset.platform = platform;
  root.dataset.theme = scheme;
  root.style.setProperty('--paper', paper);
  document.querySelector('meta[name="theme-color"]').content = paper;
  document.querySelector('meta[name="color-scheme"]').content = scheme;
  document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content = scheme === 'dark' ? 'black' : 'default';
  $('imageStatus').textContent = '';
  artwork.refresh();
}
$('appearance').addEventListener('change', () => {
  state.theme = $('appearance').value;
  save();
  applyTheme();
  syncControls();
});
for (const key of ['headerOffset', 'footerOffset']) {
  $(key).addEventListener('input', () => {
    state.artwork[state.theme][key] = Number($(key).value);
    save();
    syncControls();
  });
}

function showDraft() {
  title.innerText = state.title;
  body.innerText = state.body;
  layout();
}

const poller = new NotePoller({
  readCode: () => state.userCode,
  onText: incoming => {
    if (receiveText(state, incoming)) {
      body.innerText = state.body;
      viewport.scrollTop = 0;
      save();
      syncControls();
    }
  },
});
const fetchBody = () => poller.poll();

function changeSource() {
  poller.cancel();
  state.lastReceived = null;
  state.body = '';
  body.innerText = '';
  viewport.scrollTop = 0;
}

for (const [editor, key] of [[title, 'title'], [body, 'body']]) {
  // plaintext-only strips pasted formatting in modern Safari and Chromium.
  // The paste fallback also handles browsers that only support contenteditable=true.
  if (editor.contentEditable !== 'plaintext-only') editor.contentEditable = 'true';
  editor.addEventListener('paste', event => {
    if (!event.clipboardData) return;
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
  });
  editor.addEventListener('input', () => {
    state[key] = editor.innerText;
    save();
    layout();
  });
}

for (const key of Object.keys(ranges)) {
  $(key).addEventListener('input', () => {
    state[key] = Number($(key).value);
    save();
    syncControls();
  });
}
$('userCode').addEventListener('input', () => {
  const nextCode = $('userCode').value.trim().toUpperCase();
  if (nextCode !== state.userCode) {
    state.userCode = nextCode;
    changeSource();
    updateReminder();
    save();
    fetchBody();
  }
  syncControls();
});
$('acronymBtn').addEventListener('click', () => {
  state.acronymEnabled = !state.acronymEnabled;
  save();
  syncControls();
  $('modeAnnouncement').textContent = `Acronym mode ${state.acronymEnabled ? 'on' : 'off'}. Applies to the next different text received.`;
});

// Only a fresh launch, a code change or enabling the reminder starts its timer.
let reminderTimer;
let startOnClose = false;
function updateReminder() {
  clearTimeout(reminderTimer);
  reminder.hidden = !state.showSecretMenuReminder;
  const timed = !reminder.hidden && isValidCode(state.userCode);
  startOnClose = timed && settings.open;
  if (timed && !settings.open) {
    reminderTimer = setTimeout(() => {
      reminder.hidden = true;
      layout();
    }, 7000);
  }
  layout();
}
settings.addEventListener('close', () => {
  if (startOnClose) updateReminder();
});
$('showSecretMenuReminder').addEventListener('change', event => {
  state.showSecretMenuReminder = event.target.checked;
  save();
  updateReminder();
});
$('keepScreenAwake').addEventListener('change', event => {
  state.keepScreenAwake = event.target.checked;
  save();
  setScreenAwake(state.keepScreenAwake);
});
setupMenuGesture(app, () => {
  document.activeElement?.blur();
  window.getSelection()?.removeAllRanges();
  settings.scrollTop = 0;
  settings.showModal();
});
settings.querySelectorAll('input[type="range"]').forEach(setupSlider);
$('closeBtn').addEventListener('click', () => settings.close());
$('doneBtn').addEventListener('click', () => settings.close());
settings.addEventListener('click', event => {
  if (event.target === settings) {
    const rect = settings.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) settings.close();
  }
});
$('resetBtn').addEventListener('click', async () => {
  if (!confirm('Reset all settings, remove custom images and clear this note?')) return;
  try { await artwork.clear(); } catch (error) { $('imageStatus').textContent = error.message; return; }
  changeSource();
  state = restoreState(null);
  updateReminder();
  setScreenAwake(state.keepScreenAwake);
  save();
  showDraft();
  applyTheme();
  syncControls();
  settings.close();
});

const observer = new ResizeObserver(layout);
for (const element of [title, body, viewport, reminder, $('headerImage'), $('footerImage')]) observer.observe(element);
// Keep a keyboard-free height for browsers that also resize the layout viewport.
let restingHeight = window.innerHeight;
let restingWidth = window.innerWidth;
function resizeViewport() {
  const visible = window.visualViewport;
  // Pinch zoom is not a keyboard resize.
  if (visible && Math.abs(visible.scale - 1) > 0.05) return;
  if (Math.abs(window.innerWidth - restingWidth) > 80) {
    restingWidth = window.innerWidth;
    restingHeight = window.innerHeight;
    keyboardOpen = false;
  }
  const height = visible?.height ?? window.innerHeight;
  const active = document.activeElement;
  const editing = active?.isContentEditable || active?.matches('input[type="text"], textarea');
  const covered = Math.max(restingHeight, window.innerHeight) - height;
  keyboardOpen = covered > 120 && (editing || keyboardOpen);
  if (!keyboardOpen && !editing) restingHeight = window.innerHeight;
  $('app').classList.toggle('keyboard-open', keyboardOpen);
  $('app').style.setProperty('--viewport-height', `${height}px`);
  $('app').style.top = `${visible?.offsetTop ?? 0}px`;
  layout();
}
window.visualViewport?.addEventListener('resize', resizeViewport);
window.visualViewport?.addEventListener('scroll', resizeViewport);
window.addEventListener('resize', resizeViewport);
document.addEventListener('focusin', resizeViewport);
document.addEventListener('focusout', () => requestAnimationFrame(resizeViewport));
window.addEventListener('online', fetchBody);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) fetchBody();
});

showDraft();
applyTheme();
syncControls();
updateReminder();
setScreenAwake(state.keepScreenAwake);
resizeViewport();
fetchBody();
setInterval(fetchBody, 2000);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(error => console.error('Offline setup failed:', error));
  });
}
