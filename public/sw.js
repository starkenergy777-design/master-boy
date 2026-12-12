// MASTER_BOY Service Worker v2.1.1
const CACHE_NAME = 'master-boy-v5';

// Cache one app shell and the two default icon sizes. Maskable and legacy
// icons retain their original URLs and are cached if the browser asks for them.
const STATIC_ASSETS = [
  '/',
  '/manifest.json',
  '/icons/pwa-192.png',
  '/icons/pwa-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('SW pre-caching non-fatal warning:', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url;

  // Let API requests go directly to network
  if (url.includes('/api/')) {
    return;
  }

  // Network-First for navigation (HTML pages) to ensure live server wake-up
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          const fallbackIndex = await caches.match('/');
          if (fallbackIndex) return fallbackIndex;
          throw new Error('Offline and no cached index available');
        })
    );
    return;
  }

  // Cache-First for static images, icons, and fonts
  if (url.includes('/icons/') || url.match(/\.(png|jpg|jpeg|svg|webp|woff2?)$/i)) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // Default: Network with cache fallback
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

// Only generic alerts are carried in push payloads. The authenticated chat
// loads the actual message after the member opens the app.
const STAFF_NOTIFICATION='masterboy-staff-chat';
self.addEventListener('push',event=>{
  let data;
  try{data=event.data?.json();}catch{return;}
  if(data?.type!==STAFF_NOTIFICATION||typeof data.body!=='string'||data.body.length>200)return;
  event.waitUntil(Promise.all([
    self.registration.showNotification('Master Boy',{
      body:data.body,icon:'/icons/pwa-192.png',tag:STAFF_NOTIFICATION,data:{type:STAFF_NOTIFICATION},
    }),
    Promise.resolve(self.navigator.setAppBadge?.()).catch(()=>{}),
    self.clients.matchAll({type:'window',includeUncontrolled:true})
      .then(clients=>clients.forEach(client=>client.postMessage({type:'masterboy-staff-chat-unread'}))),
  ]));
});
self.addEventListener('notificationclick',event=>{
  if(event.notification.data?.type!==STAFF_NOTIFICATION)return;
  event.notification.close();
  event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=clients.find(client=>new URL(client.url).origin===self.location.origin);
    if(existing){
      await existing.focus();
      existing.postMessage({type:'masterboy-open-staff-chat'});
      return;
    }
    await self.clients.openWindow('/?open=staff-chat');
  })());
});
