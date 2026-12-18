export type PwaInstallState = 'available' | 'unavailable' | 'installed';
export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

type InstallListener = (state: PwaInstallState) => void;
interface PwaInstallController {
  getState(): PwaInstallState;
  subscribe(listener: InstallListener): () => void;
  prompt(): Promise<PwaInstallOutcome>;
}
declare global {
  interface Window {
    __mbPwaInstall?: PwaInstallController;
  }
}

// The synchronous public bootstrap captures the single-use browser event
// before the module downloads. This module never adds another prompt owner.
function controller() {
  return typeof window === 'undefined' ? undefined : window.__mbPwaInstall;
}
export function getPwaInstallState(): PwaInstallState {
  if (typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)').matches ||
       (window.navigator as Navigator & {standalone?: boolean}).standalone)) return 'installed';
  return controller()?.getState() ?? 'unavailable';
}
export function subscribePwaInstallState(listener: InstallListener): () => void {
  const owner = controller();
  if (owner) return owner.subscribe(listener);
  listener(getPwaInstallState());
  return () => {};
}
export async function promptPwaInstall(): Promise<PwaInstallOutcome> {
  return controller()?.prompt() ?? 'unavailable';
}
