/* TRACE — เปิดหน้าโปรแกรมได้แม้ไม่มีอินเทอร์เน็ต (หน้างานสัญญาณอ่อน)
   ดึงจากอินเทอร์เน็ตก่อนทุกครั้ง (ได้โค้ดใหม่เสมอ) ถ้าไม่มีหรือช้าเกิน 5 วินาที จึงใช้สำเนาในเครื่อง
   เก็บเฉพาะไฟล์โปรแกรมของ trace/ — ข้อมูลกล้อง/รหัส ไม่ผ่านตรงนี้ (อยู่ในไฟล์เข้ารหัสบน OneDrive) */
const CACHE = 'trace-shell-v5';
const SHELL = ['./', 'index.html', 'config.js', 'vault.js', 'store.js', 'device.js', 'xlsx.js', 'points.js', 'field.js', 'time.js', 'speed.js', 'trace.js', 'trace.css', 'manifest.webmanifest', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/emblem.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('trace-shell-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /^\/_(test|fixtures)\//.test(u.pathname) || !u.pathname.startsWith(new URL('./', location).pathname)) return;
  const nav = r.mode === 'navigate';
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const net = await Promise.race([fetch(r, { cache: 'no-cache' }), new Promise((_, no) => setTimeout(() => no(Error('slow')), 5000))]);
      if (net && net.ok && !u.search.includes('code=')) c.put(nav ? 'index.html' : r, net.clone()).catch(() => {});
      return net;
    } catch {
      const hit = nav ? (await c.match('index.html')) || (await c.match('./')) : await c.match(r, { ignoreSearch: true });
      return hit || fetch(r);
    }
  })());
});
