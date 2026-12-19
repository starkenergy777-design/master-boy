import {useEffect, useRef} from 'react';
import {hasPhoneDismissal} from './mobileBack.js';

export type SwipeDirection = 'left' | 'right';
type SwipeAction = () => void;

const protectedSurface = 'form, dialog[open], [role="dialog"], [aria-modal="true"], [data-cabinet-preview="viewer"], [data-mobile-swipe="off"]';
const tapTarget = 'a, button, [role="button"]';
const reservedTarget = 'label, input, textarea, select, iframe, video, audio, [draggable="true"], [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="listbox"], [aria-roledescription="carousel"]';
const visible = (el: Element) => !!el.getClientRects().length &&
  (el.checkVisibility?.({visibilityProperty: true}) ?? getComputedStyle(el).visibility === 'visible') &&
  !el.closest('[hidden], [inert], [aria-hidden="true"]');

function hasProtectedSurface(viewport: HTMLElement) {
  // Check dialogs outside the viewport too (checkout return, terms gate, public chat).
  return hasPhoneDismissal() ||
    !!document.activeElement?.matches('input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable]:not([contenteditable="false"])') ||
    [...viewport.querySelectorAll(protectedSurface)].some(visible) ||
    [...document.querySelectorAll('dialog[open], [role="dialog"], [aria-modal="true"]')].some(visible) ||
    !(window.getSelection()?.isCollapsed ?? true);
}

function canStartAt(target: Element, viewport: HTMLElement, home: boolean) {
  // The public homepage is mostly buttons and cards. A drag can start on a
  // tap target there; editing controls and true horizontal scrollers still own their gestures.
  if (target.closest(reservedTarget) || (!home && target.closest(tapTarget))) return false;
  for (let el: Element | null = target; el && el !== viewport; el = el.parentElement) {
    if (/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowX) &&
        (!home || el.scrollWidth > el.clientWidth + 1)) return false;
  }
  return true;
}

export function useMobileSwipe(
  viewport: {current: HTMLElement | null},
  enabled: boolean,
  home: boolean,
  getKey: () => string | null,
  getAction: (direction: SwipeDirection) => SwipeAction | null,
) {
  const latest = useRef({getKey, getAction});
  latest.current = {getKey, getAction};

  useEffect(() => {
    const surface = viewport.current;
    if (!enabled || !surface) return;
    type Gesture = {id: number; x: number; y: number; key: string; direction?: SwipeDirection};
    let gesture: Gesture | null = null;
    const reset = () => { gesture = null; };

    const start = (event: TouchEvent) => {
      reset();
      if (event.touches.length !== 1 || !(event.target instanceof Element)) return;
      const touch = event.touches[0];
      const width = document.documentElement.clientWidth;
      // Leave the edges to Android and the browser, including gesture navigation.
      if (touch.clientX < 32 || touch.clientX > width - 32 || (window.visualViewport?.scale ?? 1) > 1.01) return;
      const key = latest.current.getKey();
      if (!key || !canStartAt(event.target, surface, home) || hasProtectedSurface(surface)) return;
      gesture = {id: touch.identifier, x: touch.clientX, y: touch.clientY, key};
    };
    const move = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!gesture) return;
      if (event.touches.length !== 1 || touch.identifier !== gesture.id || latest.current.getKey() !== gesture.key) return reset();
      const dx = touch.clientX - gesture.x;
      const dy = Math.abs(touch.clientY - gesture.y);
      const distance = Math.abs(dx);
      if (distance < 8 && dy < 8) return;
      // Lock once. An initially vertical or diagonal drag cannot become navigation.
      const direction = dx < 0 ? 'left' : 'right';
      if (distance < dy * 1.5 || (gesture.direction && gesture.direction !== direction)) return reset();
      gesture.direction = direction;
      // Claim only an eligible, leftward landing-page drag before Android
      // turns it into scrolling or a synthesized button tap. Never claim a tap,
      // a vertical drag, the system edge, a form, or a horizontal widget.
      if (home && direction === 'left' && event.cancelable) event.preventDefault();
    };
    const end = (event: TouchEvent) => {
      const finished = gesture;
      reset();
      if (!finished?.direction || event.touches.length || latest.current.getKey() !== finished.key) return;
      const point = Array.from(event.changedTouches).find(touch => touch.identifier === finished.id);
      if (!point || hasProtectedSurface(surface)) return;
      const dx = point.clientX - finished.x;
      const dy = Math.abs(point.clientY - finished.y);
      if ((dx < 0 ? 'left' : 'right') !== finished.direction || Math.abs(dx) < 64 || Math.abs(dx) < dy * 1.5) return;
      const action = latest.current.getAction(finished.direction);
      if (!action) return;
      if (event.cancelable) event.preventDefault();
      action();
    };
    // Don't take ownership of vertical scrolling, zoom, or horizontal widgets.
    surface.addEventListener('touchstart', start, {capture: true, passive: true});
    surface.addEventListener('touchmove', move, {capture: true, passive: !home});
    surface.addEventListener('touchend', end, {capture: true, passive: false});
    surface.addEventListener('touchcancel', reset, true);
    // A second finger may land outside the app viewport.
    const multiTouch = (event: TouchEvent) => { if (event.touches.length > 1) reset(); };
    document.addEventListener('touchstart', multiTouch, {capture: true, passive: true});
    window.addEventListener('blur', reset);
    return () => {
      surface.removeEventListener('touchstart', start, true);
      surface.removeEventListener('touchmove', move, true);
      surface.removeEventListener('touchend', end, true);
      surface.removeEventListener('touchcancel', reset, true);
      document.removeEventListener('touchstart', multiTouch, true);
      window.removeEventListener('blur', reset);
    };
  }, [viewport, enabled, home]);
}
