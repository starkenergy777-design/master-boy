import {useEffect, useRef} from 'react';

const touchScreen = '(hover: none) and (pointer: coarse)';
const scrolls = /^(auto|scroll|overlay)$/;
const pullDistance = 72;
const lockDistance = 8;
const verticalRatio = 1.4;

function getScrollChain(target: Element, surface: HTMLElement | null) {
  const chain = new Set<Element>();
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (scrolls.test(getComputedStyle(element).overflowY)) chain.add(element);
    if (element.matches('dialog[open], [aria-modal="true"]')) break;
  }
  if (!target.closest('dialog[open], [aria-modal="true"]') && surface) chain.add(surface);
  if (document.scrollingElement) chain.add(document.scrollingElement);
  return chain;
}

export function usePullToRefresh(
  viewport: {current: HTMLElement | null},
  view: string,
  refresh: () => void,
) {
  const active = useRef({view, refresh});
  active.current = {view, refresh};
  useEffect(() => {
    const media = window.matchMedia(touchScreen);
    type Pull = { id: number; x: number; y: number; view: string; chain: Set<Element>; claimed: boolean };
    let pull: Pull | null = null;
    let lastRefresh = -Infinity;
    const atTop = (chain: Set<Element>) => [...chain].every(el => el.scrollTop <= 1);
    const start = (event: TouchEvent) => {
      pull = null;
      if (!media.matches || event.touches.length !== 1 || !viewport.current || !(event.target instanceof Element)) return;
      // A text-selection or form-control gesture must never reload an editor.
      if (event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      const chain = getScrollChain(event.target, viewport.current);
      if (!atTop(chain)) return; // The whole drag belongs to scrolling, even if it reaches the top.
      const touch = event.touches[0];
      pull = {id:touch.identifier,x:touch.clientX,y:touch.clientY,view:active.current.view,chain,claimed:false};
    };
    const move = (event: TouchEvent) => {
      if (!pull) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== pull.id || pull.view !== active.current.view || !atTop(pull.chain)) {
        pull = null;
        return;
      }
      const dy = touch.clientY - pull.y, dx = Math.abs(touch.clientX - pull.x);
      if (dy < -lockDistance || dx > lockDistance && dx > dy) { pull = null; return; }
      if (dy > lockDistance && dy > dx * verticalRatio && event.cancelable) {
        pull.claimed = true;
        event.preventDefault();
      }
    };
    const end = (event: TouchEvent) => {
      const gesture = pull;
      pull = null;
      if (!gesture?.claimed || event.touches.length || gesture.view !== active.current.view || !atTop(gesture.chain)) return;
      const touch = Array.from(event.changedTouches).find(point => point.identifier === gesture.id);
      if (!touch) return;
      const dy = touch.clientY - gesture.y, dx = Math.abs(touch.clientX - gesture.x), now = performance.now();
      if (dy < pullDistance || dy < dx * verticalRatio || now - lastRefresh < 700) return;
      if (event.cancelable) event.preventDefault();
      lastRefresh = now;
      active.current.refresh();
    };
    const cancel = () => { pull = null; };
    const listen = () => {
      cancel();
      if (media.matches) {
        document.addEventListener('touchstart', start, {capture:true, passive:true});
        document.addEventListener('touchmove', move, {capture:true, passive:false});
        document.addEventListener('touchend', end, {capture:true, passive:false});
        document.addEventListener('touchcancel', cancel, true);
      } else unlisten();
    };
    const unlisten = () => {
      document.removeEventListener('touchstart', start, true);
      document.removeEventListener('touchmove', move, true);
      document.removeEventListener('touchend', end, true);
      document.removeEventListener('touchcancel', cancel, true);
    };
    listen();
    media.addEventListener('change', listen);
    return () => { unlisten(); media.removeEventListener('change', listen); };
  }, [viewport]);
}
