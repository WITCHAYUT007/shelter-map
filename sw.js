const CACHE_NAME = 'shelter-map-auto';
const ASSETS = [
  './',
  './index.html',
  './app.js',
  './data.js',
  './leaflet.js',
  './leaflet.css',
  './manifest.webmanifest'
];

// ติดตั้งและเปิดใช้งานทันทีไม่ต้องรอปิดแอปเก่า
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// ดึงข้อมูลใหม่จากเน็ตก่อนเสมอ (Network-First) ถ้าไม่มีเน็ตค่อยใช้ของในเครื่อง
self.addEventListener('fetch', (event) => {
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const resClone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, resClone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
