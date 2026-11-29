import type { StaffChatWindow } from './staff-chat.js';

// Reuse this server process; no new service, queue or global scheduler is needed.
export function startStaffChatRetention(cleanup: () => Promise<StaffChatWindow>, timers = {
  schedule: (callback: () => void, delay: number) => setTimeout(callback, delay),
  cancel: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
}) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  let running: Promise<void> = Promise.resolve();
  const tick = () => {
    if (stopped) return;
    running = (async () => {
      let delay = 60_000;
      try {
        const window = await cleanup();
        delay = Math.max(50, Math.min(60_000, Date.parse(window.resetAt) - Date.parse(window.serverNow)));
      } catch {
        // No message text, sender data or deletion record enters application logs.
        console.warn('[MASTER_BOY] Staff chat cleanup unavailable.');
      }
      if (!stopped) { timer = timers.schedule(tick, delay); timer.unref?.(); }
    })();
  };
  tick();
  return { stop: () => { stopped = true; timers.cancel(timer); }, done: () => running };
}
