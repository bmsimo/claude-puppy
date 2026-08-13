'use strict';

const mascot = document.getElementById('mascot');
const bubble = document.getElementById('bubble');
const bubbleProject = document.getElementById('bubble-project');
const bubbleText = document.getElementById('bubble-text');
const bubbleBadge = document.getElementById('bubble-badge');

window.puppy.onState((s) => {
  document.body.dataset.state = s.mood;
  document.documentElement.style.setProperty('--puppy-scale', s.scale ?? 1);
  if (s.bubble) {
    bubbleProject.textContent = s.bubble.project || '';
    bubbleText.textContent = s.bubble.text || '';
    bubble.className = 'kind-' + (s.bubble.kind || 'done');
    bubbleBadge.hidden = !s.queued;
    bubbleBadge.textContent = s.queued ? '+' + s.queued : '';
    bubble.hidden = false;
  } else {
    bubble.hidden = true;
  }
});

// drag vs click: <4px of screen movement = click. Window positioning happens
// in main via the cursor's screen position, the renderer only pings.
let down = null;
let dragging = false;

mascot.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  mascot.setPointerCapture(e.pointerId);
  down = { x: e.screenX, y: e.screenY };
  dragging = false;
  window.puppy.dragStart();
});

mascot.addEventListener('pointermove', (e) => {
  if (!down) return;
  if (!dragging && Math.hypot(e.screenX - down.x, e.screenY - down.y) > 4) dragging = true;
  if (dragging) window.puppy.dragMove();
});

mascot.addEventListener('pointerup', (e) => {
  if (!down) return;
  mascot.releasePointerCapture(e.pointerId);
  if (dragging) window.puppy.dragEnd();
  else window.puppy.click();
  down = null;
  dragging = false;
});

bubble.addEventListener('click', () => window.puppy.click());

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.puppy.contextMenu();
});
