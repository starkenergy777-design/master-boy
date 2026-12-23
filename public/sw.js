// MASTER_BOY Service Worker v2.3.0
const CACHE_NAME = 'master-boy-v7';

// Only explicitly public, non-personal installation assets are precached.
// Never retain app HTML (it may contain stale release references), API data,
// authenticated pages, arbitrary images or credentials in Cache Storage.
const STATIC_ASSETS = [
  '/manifest.json',
  '/icons/pwa-192.png',
  '/icons/pwa-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(STATIC_ASSETS).catch(error => console.warn('SW pre-caching non-fatal warning:', error))
  ));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(key => /^master-boy-v\d+$/.test(key) && key !== CACHE_NAME).map(key => caches.delete(key)))
  ).then(() => self.clients.claim()));
});

function offlineResponse(url) {
  const language = url.pathname.split('/')[1];
  const copy = language === 'ru'
    ? ['ru', 'Нет подключения к интернету', 'Проверьте подключение и попробуйте снова.', 'Повторить']
    : language === 'en'
      ? ['en', 'No internet connection', 'Check your connection and try again.', 'Retry']
      : ['ka', 'ინტერნეტთან კავშირი არ არის', 'შეამოწმეთ ინტერნეტთან კავშირი და სცადეთ ხელახლა.', 'ხელახლა ცდა'];
  // Static copy only; the request path or any request data is never embedded.
  return new Response(`<!doctype html><html lang="${copy[0]}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Master Boy</title><main><h1>${copy[1]}</h1><p>${copy[2]}</p><p><a href="">${copy[3]}</a></p></main></html>`, {
    status: 503, headers: {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;

  // Let the browser use live HTML and scripts for every release. When the
  // network is unavailable, show a usable static page instead of cached HTML
  // referencing a missing JavaScript bundle.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => offlineResponse(url)));
    return;
  }

  // Cache fallback is limited to the explicit public precache allowlist.
  if (!url.search && STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(request)) || Response.error();
    }));
  }
});

// Only generic alerts are carried in push payloads. The authenticated chat
// loads the actual message after the member opens the app.
const STAFF_NOTIFICATION='masterboy-staff-chat';
const MEMBER_NOTIFICATION='masterboy-member-updates';
self.addEventListener('push',event=>{
  let data;
  try{data=event.data?.json();}catch{return;}
  if(data?.type===MEMBER_NOTIFICATION&&typeof data.body==='string'&&data.body.length<=200){
    event.waitUntil(self.registration.showNotification('Master Boy',{
      body:data.body,icon:'/icons/pwa-192.png',tag:MEMBER_NOTIFICATION,data:{type:MEMBER_NOTIFICATION},
    }));return;
  }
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
  if(event.notification.data?.type===MEMBER_NOTIFICATION){
    event.notification.close();
    event.waitUntil((async()=>{
      const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
      const existing=windows.find(client=>new URL(client.url).origin===self.location.origin);
      if(existing){await existing.focus();existing.postMessage({type:'masterboy-open-member-updates'});return;}
      await self.clients.openWindow('/?open=member-updates');
    })());return;
  }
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
