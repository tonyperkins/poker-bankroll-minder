const CACHE_NAME = 'bankroll-minder-v2';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/vite.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  
  // Bypass Service Worker for non-local origins
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-First strategy for HTML, CSS, JS, and JSON resources
  const isCodeOrDoc = 
    e.request.mode === 'navigate' || 
    url.pathname.endsWith('.html') || 
    url.pathname.endsWith('.js') || 
    url.pathname.endsWith('.css') || 
    url.pathname.endsWith('.json') ||
    url.pathname.includes('/assets/');

  if (isCodeOrDoc) {
    e.respondWith(
      fetch(e.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME)
              .then((cache) => {
                cache.put(e.request, responseToCache).catch(() => {});
              })
              .catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(e.request)
            .then((cachedResponse) => {
              if (cachedResponse) return cachedResponse;
              if (e.request.mode === 'navigate') {
                return caches.match('/index.html');
              }
              return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
            })
            .catch(() => {
              return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
            });
        })
    );
  } else {
    // Cache-first for images / static media
    e.respondWith(
      caches.match(e.request)
        .then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return fetch(e.request)
            .then((networkResponse) => {
              if (!networkResponse || networkResponse.status !== 200) {
                return networkResponse;
              }
              const responseToCache = networkResponse.clone();
              caches.open(CACHE_NAME)
                .then((cache) => {
                  cache.put(e.request, responseToCache).catch(() => {});
                })
                .catch(() => {});
              return networkResponse;
            })
            .catch(() => {
              return new Response('Not cached and offline', { status: 404 });
            });
        })
        .catch(() => {
          return fetch(e.request).catch(() => new Response('Offline', { status: 503 }));
        })
    );
  }
});
