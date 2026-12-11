// R2: Retire the existing Brick & Decor PWA cache, without touching other apps or browser data.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys()){if(key==='bd-pwa-v0.19.5-signed-invoice-phase2')await caches.delete(key);}await self.clients.claim();await self.registration.unregister();})()));
