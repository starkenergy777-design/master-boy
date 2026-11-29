import { useEffect } from 'react';
import { api } from './api.js';

// Mounted for the cabinet, independently of whether the chat is expanded.
export function useStaffCabinetPresence() {
  useEffect(() => {
    const viewId = crypto.randomUUID();
    const visible = () => document.visibilityState === 'visible' && navigator.onLine;
    const publish = (active: boolean) => {
      void api.request('/admin/staff-chat/presence', {
        method: 'POST', body: JSON.stringify({ viewId, visible: active }),
        keepalive: true, signal: AbortSignal.timeout(8000),
      }).catch(() => { /* Offline/closed tabs expire on the server without blocking the cabinet. */ });
    };
    const update = () => publish(visible());
    const leave = () => publish(false);
    update();
    const timer = setInterval(() => { if (visible()) publish(true); }, 20_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('online', update);
    window.addEventListener('offline', leave);
    window.addEventListener('pagehide', leave);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', leave);
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);
}
