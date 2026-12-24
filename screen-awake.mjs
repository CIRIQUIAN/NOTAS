// A wake lock is a best-effort request. A refusal must never interrupt the note.
export function setupScreenAwake() {
  let enabled = false;
  let suspended = false;
  let lock = null;
  let pending = false;
  let interacted = false;
  let retryTimer;
  let delay = 1000;
  const wanted = () => enabled && !suspended && !document.hidden;

  function retryLater() {
    if (!wanted()) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(request, delay);
    delay = Math.min(delay * 2, 60000);
  }

  async function request() {
    if (!wanted() || lock || pending || !navigator.wakeLock?.request) return;
    clearTimeout(retryTimer);
    pending = true;
    try {
      const acquired = await navigator.wakeLock.request('screen');
      if (!wanted()) {
        await acquired.release();
        return;
      }
      if (acquired.released) {
        retryLater();
        return;
      }
      lock = acquired;
      delay = 1000;
      acquired.addEventListener('release', () => {
        if (lock !== acquired) return;
        lock = null;
        retryLater();
      }, { once: true });
    } catch {
      retryLater();
    } finally {
      pending = false;
      // A first tap can arrive while the automatic launch request is pending.
      if (interacted) {
        interacted = false;
        request();
      }
    }
  }

  function sync() {
    clearTimeout(retryTimer);
    delay = 1000;
    if (wanted()) {
      request();
    } else {
      const previous = lock;
      lock = null;
      previous?.release().catch(() => {});
    }
  }
  // Safari can require a real user gesture. Never consume a tap or show a prompt.
  function onInteraction() {
    if (pending) interacted = true;
    else request();
  }
  document.addEventListener('pointerup', onInteraction, { capture: true, passive: true });
  document.addEventListener('keydown', onInteraction, true);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', () => { suspended = true; sync(); });
  window.addEventListener('pageshow', () => {
    if (!suspended) return;
    suspended = false;
    sync();
  });
  return value => {
    enabled = value;
    sync();
  };
}
