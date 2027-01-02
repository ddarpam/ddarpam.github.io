// 彰化機務段 PWA service worker
// 策略：頁面與 Supabase 公開 API network-first（有網路永遠最新，沒網路用上次存的）
//       圖片/PDF/字型 stale-while-revalidate
// 審核頁的登入請求與帶登入 token 的請求一律不快取（待審核內容不留在裝置上）
const VERSION = 'v23-20270102';
const CACHE = 'changji-' + VERSION;
const SUPABASE_ORIGIN = 'https://tcudiakzlcgewjedbsxg.supabase.co';
// 公開金鑰只用來分辨「公開讀取」與「登入者請求」，不是秘密
const PUBLISHABLE_KEY = 'sb_publishable_KrQyF_OgRw3pS3LxsEiRKA_hWiE_ip4';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './Calendar/',
  './Calendar/index.html',
  './projection.html',
  './train.html',
  './Document/',
  './Document/index.html',
  'https://tcudiakzlcgewjedbsxg.supabase.co/storage/v1/object/public/files/Files/duty-table-1151129.pdf',
  'https://tcudiakzlcgewjedbsxg.supabase.co/storage/v1/object/public/files/Files/duty-table-1151229.pdf',
  'https://tcudiakzlcgewjedbsxg.supabase.co/storage/v1/object/public/files/Pic/202612-01-1226.jpg',
  'https://tcudiakzlcgewjedbsxg.supabase.co/storage/v1/object/public/files/Pic/202612-02-1229.jpg',
  'https://tcudiakzlcgewjedbsxg.supabase.co/storage/v1/object/public/files/Pic/202701-01-0101.jpg',
  'https://tcudiakzlcgewjedbsxg.supabase.co/storage/v1/object/public/files/Pic/202701-02-0101.jpg'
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
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('changji-') && k !== CACHE)
            .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function isPage(url) {
  return url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.webmanifest');
}

function networkFirst(req, fallbackUrl) {
  return fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((cache) => cache.put(req, copy));
    }
    return res;
  }).catch(async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(req, { ignoreSearch: true })) ||
           (fallbackUrl ? await cache.match(fallbackUrl) : undefined) ||
           Response.error();
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Supabase：公開讀取（anon）network-first 並快取，離線用上次資料；
  // 登入（/auth/）與帶登入 token 的請求不攔截、不快取
  if (url.origin === SUPABASE_ORIGIN) {
    const auth = req.headers.get('Authorization') || '';
    const isPublicRead = url.pathname.startsWith('/rest/v1/') &&
      (auth === '' || auth === 'Bearer ' + PUBLISHABLE_KEY);
    if (url.pathname.startsWith('/storage/v1/object/public/')) {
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
      return;
    }
    if (isPublicRead) {
      // API 快取要分查詢字串，不能 ignoreSearch
      event.respondWith(
        fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        }).catch(async () => {
          const cache = await caches.open(CACHE);
          return (await cache.match(req)) || Response.error();
        })
      );
    }
    return;
  }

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

  // 其他跨站請求（Drive 附件/照片、LINE、表單、鐵路信箱、請假系統）不攔截
  if (url.origin !== self.location.origin) return;

  if (isPage(url)) {
    event.respondWith(networkFirst(req, './index.html'));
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
