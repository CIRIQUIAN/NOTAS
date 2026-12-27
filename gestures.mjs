export function setupMenuGesture(app, openMenu) {
  let touch = null;
  let taps = [];
  let suppressClick = false;
  function reset() {
    touch = null;
    taps = [];
  }
  app.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (!event.isPrimary || event.button !== 0 || event.target.closest('#acronymBtn')) {
      reset();
      return;
    }
    touch = event;
  });
  document.addEventListener('pointermove', event => {
    if (touch?.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - touch.clientX, event.clientY - touch.clientY) > 12) reset();
  });
  document.addEventListener('pointerup', event => {
    if (touch?.pointerId !== event.pointerId) return;
    if (event.timeStamp - touch.timeStamp >= 1000 || !app.contains(event.target)) {
      reset();
      return;
    }
    // Measure the entire sequence, including the first finger-down and last lift.
    taps = taps.filter(start => event.timeStamp - start < 1000);
    taps.push(touch.timeStamp);
    touch = null;
    if (taps.length === 4) {
      reset();
      suppressClick = event.pointerType === 'touch';
      openMenu();
    }
  });
  // The synthetic click after the fourth touch can land on a newly visible
  // switch, text field, or the backdrop. Consume only that touch's click.
  app.addEventListener('touchend', event => {
    if (suppressClick && event.cancelable) event.preventDefault();
    suppressClick = false;
  }, { passive: false });
  document.addEventListener('pointercancel', reset);
  document.addEventListener('visibilitychange', reset);
  window.addEventListener('blur', reset);
}

export function setupSlider(input) {
  // Keep the native range for keyboard and assistive technology. Its default
  // pointer action would jump to the contact point before we know the direction.
  const track = document.createElement('div');
  track.className = 'slider-track';
  input.before(track);
  track.append(input);
  let drag = null;
  track.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    track.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, value: input.valueAsNumber, horizontal: false };
  });
  track.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.5) {
        drag = null;
        return;
      }
      drag.horizontal = true;
      track.classList.add('adjusting');
      if (event.pointerType === 'mouse') input.focus({ preventScroll: true });
    }
    const previous = input.value;
    const travel = Math.max(1, input.clientWidth - 16);
    // Start fine adjustments at the gesture threshold, without an initial jump.
    // The range element snaps to its own step, including fractional percentages.
    const delta = Number(input.step) < 1 ? Math.sign(dx) * Math.max(0, Math.abs(dx) - 8) : dx;
    input.valueAsNumber = drag.value + delta * (input.max - input.min) / travel;
    if (input.value !== previous) input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  function finish(event) {
    if (!drag || (event.pointerId != null && drag.id !== event.pointerId)) return;
    const changed = drag.value !== input.valueAsNumber;
    drag = null;
    track.classList.remove('adjusting');
    if (changed) input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    track.addEventListener(type, finish);
  }
  input.closest('dialog')?.addEventListener('close', finish);
  window.addEventListener('blur', finish);
}
