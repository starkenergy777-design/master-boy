import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type SetStateAction } from 'react';

const phoneQuery = '(max-width: 979px) and (hover: none) and (pointer: coarse)';
const touchQuery = '(hover: none) and (pointer: coarse)';
const currentlyPhone = () => window.matchMedia(phoneQuery).matches ||
  (document.documentElement.dataset.mbPresentation === 'mobile' && window.matchMedia(touchQuery).matches);
function subscribePhone(notify: () => void) {
  const query = window.matchMedia(phoneQuery);
  query.addEventListener('change', notify);
  const touch = window.matchMedia(touchQuery);
  touch.addEventListener('change', notify);
  window.addEventListener('resize', notify);
  window.addEventListener('mb-presentation-change', notify);
  return () => { query.removeEventListener('change', notify); touch.removeEventListener('change', notify); window.removeEventListener('resize', notify); window.removeEventListener('mb-presentation-change', notify); };
}
export const usePhoneBackEnabled = () => useSyncExternalStore(subscribePhone, currentlyPhone, () => false);

type ViewChange = { dismiss?: boolean; transient?: boolean; replace?: boolean };
export const MobileBack = createContext<{
  views: Record<string, unknown>;
  change: (key: string, current: unknown, next: unknown, options: ViewChange) => void;
} | null>(null);

// Register a local screen/section in the same Back history as the app's routes.
export function usePhoneView<T>(key: string, initial: T, options: {closeAtInitial?: boolean; dismissValue?: T; transient?: boolean} = {}) {
  const navigation = useContext(MobileBack);
  const [fallback, setFallback] = useState(initial);
  const value = navigation && Object.hasOwn(navigation.views, key) ? navigation.views[key] as T : fallback;
  const setValue = (update: SetStateAction<T>, replace = false) => {
    if (!navigation) { setFallback(update); return; }
    const next = typeof update === 'function' ? (update as (previous: T) => T)(value) : update;
    if (!Object.is(next, value)) navigation.change(key, value, next, {
      dismiss: (options.closeAtInitial && Object.is(next, initial)) || (Object.hasOwn(options, 'dismissValue') && Object.is(next, options.dismissValue)),
      transient: options.transient,
      replace,
    });
  };
  return [value, setValue, !!navigation, !!navigation && Object.hasOwn(navigation.views, key)] as const;
}

type PhoneCloseWatcher = EventTarget & { destroy: () => void };
type CloseWindow = Window & { CloseWatcher?: new () => PhoneCloseWatcher };
const dismissals: Array<() => void | false> = [];
let watcher: PhoneCloseWatcher | undefined;
export const hasPhoneDismissal = () => dismissals.length > 0;

// A temporary confirmation is cancelled, never restored by browser Forward.
// Native dialogs already receive the Android close request without this hook.
function watchTopDismissal() {
  watcher?.destroy();
  watcher = undefined;
  const create = (window as CloseWindow).CloseWatcher;
  if (!create || !dismissals.length) return;
  try { watcher = new create(); } catch { return; }
  watcher.addEventListener('close', () => {
    const dismiss = dismissals.at(-1);
    if (dismiss?.() !== false) dismissals.pop();
    watchTopDismissal();
  }, {once: true});
}
export function usePhoneDismiss(open: boolean, dismiss: () => void | false) {
  const phone = usePhoneBackEnabled();
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  useEffect(() => {
    if (!phone || !open) return;
    const action = () => dismissRef.current();
    dismissals.push(action);
    watchTopDismissal();
    return () => {
      const i = dismissals.indexOf(action);
      if (i >= 0) {
        dismissals.splice(i, 1);
        if (i === dismissals.length) watchTopDismissal();
      }
    };
  }, [phone, open]);
}
