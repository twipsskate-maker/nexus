/* TRACE ย้ายไป /trace/ แล้ว — ตัวนี้ล้างแคชเก่าของ /nexus/trace/ และถอนตัวเอง */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => { e.waitUntil((async () => {
  const ks = await caches.keys(); await Promise.all(ks.filter(k => k.startsWith('trace-shell-')).map(k => caches.delete(k)));
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate('/trace/');
})()); });