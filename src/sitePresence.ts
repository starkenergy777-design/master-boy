import { useEffect } from 'react';

const STORAGE_KEY = 'mb_active_visit';
const PULSE_MS = 20_000;
const VISIT_IDLE_MS = 60_000;

function deviceKind() {
  const { userAgent, platform, maxTouchPoints } = navigator;
  return /Android|iPhone|iPad|iPod|Mobile|Windows Phone|IEMobile|Opera Mini/i.test(userAgent)
    || (platform === 'MacIntel' && maxTouchPoints > 1) ? 'mobile' : 'desktop';
}

export function useSitePresence() {
  useEffect(() => {
    let fallbackId: string | undefined;
    let lastPulse = -Infinity;
    const publish = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || !crypto.randomUUID) return;
      const now = Date.now();
      if (now - lastPulse < 5_000) return;
      lastPulse = now;
      let id: string;
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        id = typeof saved?.id === 'string' && now >= saved.at && now - saved.at < VISIT_IDLE_MS
          ? saved.id : crypto.randomUUID();
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ id, at: now }));
      } catch {
        id = fallbackId ??= crypto.randomUUID();
      }
      void fetch('/api/v1/public/site-presence', {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, device: deviceKind() }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => { /* Tracking never blocks use of the site. */ });
    };

    publish();
    const timer = window.setInterval(publish, PULSE_MS);
    document.addEventListener('visibilitychange', publish);
    window.addEventListener('pageshow', publish);
    window.addEventListener('online', publish);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', publish);
      window.removeEventListener('pageshow', publish);
      window.removeEventListener('online', publish);
    };
  }, []);
}
