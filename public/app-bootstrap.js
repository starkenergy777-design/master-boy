(() => {
  const registerServiceWorker = () => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('SW registration skipped:', error);
    });
  };

  if (document.readyState === 'complete') {
    registerServiceWorker();
  } else {
    window.addEventListener('load', registerServiceWorker, { once: true });
  }

  // Capture the browser-owned installation event before the React bundle runs.
  // One shared controller owns the event; no floating banner competes with the
  // app's existing install button or overlays a sign-in/registration form.
  if (!window.__mbPwaInstall) {
    const mode = window.matchMedia('(display-mode: standalone)');
    const installedMode = () => mode.matches || window.navigator.standalone === true;
    const listeners = new Set();
    const consumed = new WeakSet();
    let deferred = null;
    let busy = false;
    let installed = installedMode();
    const getState = () => installedMode() || installed ? 'installed' : deferred && !busy ? 'available' : 'unavailable';
    const publish = () => listeners.forEach(listener => listener(getState()));
    window.__mbPwaInstall = {
      getState,
      subscribe(listener) {
        listeners.add(listener);
        listener(getState());
        return () => listeners.delete(listener);
      },
      async prompt() {
        const event = deferred;
        if (!event || busy || getState() !== 'available') return 'unavailable';
        // Consume before awaiting, not afterward, so rapid taps cannot reuse it.
        deferred = null;
        consumed.add(event);
        busy = true;
        publish();
        try {
          await event.prompt();
          const choice = await event.userChoice;
          if (choice.outcome === 'accepted') {
            installed = true;
            deferred = null;
          }
          return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
        } catch (error) {
          console.warn('PWA install prompt unavailable:', error);
          return 'unavailable';
        } finally {
          busy = false;
          publish();
        }
      },
    };
    window.addEventListener('beforeinstallprompt', event => {
      if (installedMode()) return;
      event.preventDefault();
      if (consumed.has(event)) return;
      installed = false;
      deferred = event;
      publish();
    });
    window.addEventListener('appinstalled', () => {
      installed = true;
      deferred = null;
      publish();
    });
    mode.addEventListener?.('change', () => {
      if (installedMode()) {
        installed = true;
        deferred = null;
      }
      publish();
    });
  }

  const showConnectionNotice = () => {
    window.setTimeout(() => {
      const root = document.getElementById('root');
      if (root && root.querySelector('.mb-initial-loader')) {
        const notice = document.getElementById('mb-connection-notice');
        if (notice) notice.style.display = 'block';
      }
    }, 6000);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showConnectionNotice, { once: true });
  } else {
    showConnectionNotice();
  }

  document.getElementById('mb-reload-button')?.addEventListener('click', () => {
    window.location.reload();
  });
})();
