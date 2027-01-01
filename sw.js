// 彰化機務段 PWA service worker (test v18-20270101)
// 策略：網頁與資料 network-first（有網路永遠最新，沒網路用快取）
//       圖片/PDF/字型 stale-while-revalidate
const VERSION = 'v18-20270101';
const CACHE = 'changji-' + VERSION;
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './Calendar/202612.html',
  './Calendar/202701.html',
  './projection.html',
  './train.html',
  './Document/',
  './Document/index.html',
  './Document/data.json',
  './Files/' + encodeURIComponent('工作班表_1151129.pdf'),
  './Files/' + encodeURIComponent('工作班表_1151229.pdf'),
  './Pic/202612-01-1226.jpg',
  './Pic/202612-02-1229.jpg',
  './Pic/202701-01-0101.jpg',
  './Pic/202701-02-1230.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(CORE.map((u) => cache.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isPageOrData(url) {
  return url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.json') ||
    url.pathname.endsWith('.webmanifest');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts：快取字型，離線時字體不跑掉
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // 其他跨站請求（Drive 附件、LINE、表單、鐵路信箱、請假系統）不攔截
  if (url.origin !== self.location.origin) return;

  if (isPageOrData(url)) {
    // network-first：有網路拿最新並更新快取，沒網路用快取
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(req, { ignoreSearch: true })) ||
               (await cache.match('./index.html'));
      })
    );
    return;
  }

  // 圖片、PDF、圖示：先給快取，背景更新
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      const net = fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
