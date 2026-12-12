// ที่หลบภัยของพ่อ - service worker
// เป้าหมายเดิมคงไว้: ถ้ามีเน็ตดี จะได้ไฟล์ใหม่ล่าสุดเสมอ (network-first)
// ที่เพิ่ม: รอเน็ตไม่เกิน 3 วินาที, ไม่เก็บคำตอบที่เสีย, ไม่ยุ่งกับแผนที่/เส้นทางของเว็บอื่น
const CACHE = 'shelter-map-v3';
// GitHub Pages ให้ทุกโปรเจกต์ของบัญชีเดียวกันใช้โดเมนเดียวกัน จึงลบเฉพาะแคชรุ่นเก่าของเว็บนี้ (รวมชื่อเดิม dad-shelter-map-v1)
const OWN_CACHE = /^(dad-)?shelter-map-/;
const ASSETS = [
  './',
  './index.html',
  './app.js',
  './data.js',
  './places.js',
  './leaflet.js',
  './leaflet.css',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];
const WAIT_MS = 3000;       // รอเน็ตได้ไม่เกินนี้ แล้วใช้ของในเครื่อง
const SLOW_WINDOW_MS = 30000; // เจอเน็ตช้าแล้ว 30 วินาทีถัดไปไม่ต้องรอซ้ำทุกไฟล์
let lastSlow = 0;
const SLOW = Symbol('slow');

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && OWN_CACHE.test(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const kind = (res) => (res.headers.get('content-type') || '').split(';')[0].trim();

// เก็บเฉพาะคำตอบที่ปกติ และชนิดไฟล์ตรงกับของเดิม (กันหน้า login ของ Wi-Fi มาทับ app.js)
function good(res, cached) {
  if (!res.ok || res.redirected || res.type !== 'basic') return false;
  return !cached || kind(res) === kind(cached);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // แผนที่ เส้นทาง และเว็บอื่น: ให้เบราว์เซอร์จัดการเอง ไม่เก็บอะไรไว้ (กันแคชโตและกันเก็บพิกัด)
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith(serve(event, url.origin + url.pathname));
});

async function serve(event, key) {
  const req = event.request;
  const cache = await caches.open(CACHE);
  const cached = await cache.match(key); // ไม่สนตัวเลือกหลัง ? เช่น ?openExternalBrowser=1

  let stored = Promise.resolve();
  const net = fetch(req).then((res) => {
    if (good(res, cached)) stored = cache.put(key, res.clone()).catch(() => {});
    return res;
  });
  event.waitUntil(net.then(() => stored, () => {})); // ให้โหลดต่อและอัปเดตแคชแม้ตอบช้า

  const wait = Date.now() - lastSlow < SLOW_WINDOW_MS ? 0 : WAIT_MS;
  const first = await Promise.race([
    net.then((res) => res, () => null),
    new Promise((resolve) => setTimeout(resolve, wait, SLOW))
  ]);
  if (first === SLOW) lastSlow = Date.now();

  if (first && first !== SLOW && good(first, cached)) return first;
  if (cached) return cached;
  if (req.mode === 'navigate') {
    const home = await cache.match(self.registration.scope);
    if (home) return home;
  }
  return first && first !== SLOW ? first : net; // ยังไม่มีในเครื่อง ต้องรอเน็ตจริง ๆ
}
