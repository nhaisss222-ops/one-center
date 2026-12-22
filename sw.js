// ONE CENTER service worker (step 3)
// - ເກັບໄຟລ໌ແອັບໄວ້ ໃຫ້ເປີດໄດ້ໄວ ແລະ ຕິດຕັ້ງໃນໂທລະສັບໄດ້
// - ສະແດງການແຈ້ງເຕືອນ ທັງຈາກແອັບເອງ ແລະ ຈາກ Firebase (ຕອນປິດແອັບ)
const CACHE = 'one-center-v10';
const FONT_CACHE = 'one-center-fonts';

// ເກັບໜ້າແອັບ + ໄຟລ໌ JS/CSS ທັງໝົດໄວ້ລ່ວງໜ້າ ເພື່ອເປີດຄັ້ງຕໍ່ໄປໄດ້ທັນທີ
async function precache() {
  const c = await caches.open(CACHE);
  await c.addAll(['./', './manifest.webmanifest', './icons/icon-192.png']);
  const html = await (await c.match('./')).text();
  const files = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)].map((m) => './' + m[1]);
  if (files.length) await c.addAll(files);
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONT_CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

function put(cacheName, req, res) {
  if (res && (res.ok || res.type === 'opaque')) {
    const copy = res.clone();
    caches.open(cacheName).then((c) => c.put(req, copy)).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // ຟອນລາວຈາກ Google: ເອົາຈາກເຄື່ອງກ່ອນ (ບໍ່ຕ້ອງລໍເນັດ)
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT_CACHE).then((c) => c.match(req)).then((hit) => hit || fetch(req).then((res) => put(FONT_CACHE, req, res))));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // ໜ້າແອັບ: ສະແດງສຳເນົາໃນເຄື່ອງທັນທີ, ແລ້ວອັບເດດຈາກເນັດຢູ່ເບື້ອງຫຼັງ (ເປີດຄັ້ງໜ້າໄດ້ເວີຊັນໃໝ່)
  if (req.mode === 'navigate') {
    const fresh = fetch(req).then((res) => (res.redirected ? res : put(CACHE, './', res)));
    e.respondWith(caches.match('./').then((hit) => (hit && !hit.redirected ? hit : fresh)).catch(() => fresh));
    e.waitUntil(fresh.catch(() => {}));
    return;
  }

  // ໄຟລ໌ JS/CSS/ຮູບ (ຊື່ໄຟລ໌ປ່ຽນທຸກເວີຊັນ): ເອົາຈາກເຄື່ອງກ່ອນ
  if (url.pathname.includes('/assets/') || url.pathname.includes('/icons/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => put(CACHE, req, res))));
    return;
  }

  // ອື່ນໆ (manifest, sw): ເຄືອຂ່າຍກ່ອນ, ບໍ່ມີເນັດຈຶ່ງໃຊ້ cache
  e.respondWith(fetch(req).then((res) => put(CACHE, req, res)).catch(() => caches.match(req)));
});

// push ຈາກ Firebase Cloud Messaging (ສົ່ງໂດຍ Apps Script "ONE CENTER Push")
// Apps Script ສົ່ງແບບ data: { title, body, url, tag }
self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (err) { p = { data: { body: e.data && e.data.text() } }; }
  const d = p.data || {};
  const n = p.notification || {};
  const title = n.title || d.title || 'ONE CENTER';
  e.waitUntil(self.registration.showNotification(title, {
    body: n.body || d.body || '',
    icon: './icons/icon-192.png',
    badge: './icons/badge-96.png',
    tag: d.tag || n.tag || undefined,
    renotify: !!(d.tag || n.tag), // ສັ່ນທຸກເທື່ອ (ຕ້ອງມີ tag ຈຶ່ງໃຊ້ໄດ້)
    vibrate: [120, 60, 120],
    timestamp: Date.now(),
    data: { url: d.url || './' }
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ type: 'open', url }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
