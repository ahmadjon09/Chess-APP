const SOUND_ASSETS = [
  '/sounds/real-board/board-move.wav',
  '/sounds/real-board/board-capture.wav',
  '/sounds/move-self.wav',
  '/sounds/move-opponent.wav',
  '/sounds/capture.wav',
  '/sounds/castle.wav',
  '/sounds/move-check.wav',
  '/sounds/promote.wav',
  '/sounds/game-start.wav',
  '/sounds/game-end.wav',
  '/sounds/low-time.wav',
];
const CACHE_VERSION = 'farzin-v8-settings';
const IMAGE_CACHE = 'farzin-images-v1';

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/farzin-icon-192.png',
  '/icons/farzin-icon-512.png',
  '/icons/farzin-apple-touch-180.png',
  '/backgrounds/atlas-night.jpg',
  '/boards/polyhaven-light.jpg', '/boards/polyhaven-walnut.jpg',
  '/frames/registan-gold.png',
  '/frames/samarkand-turquoise.png',
  '/frames/cyber-neon.png',
  '/frames/pixel-emerald.png',
  '/ranks/normalized/image-1.png', '/ranks/normalized/image-2.png', '/ranks/normalized/image-3.png', '/ranks/normalized/image-4.png', '/ranks/normalized/image-5.png',
  ...['chessnut', 'fantasy', 'spatial', 'celtic', 'rhosgfx'].flatMap((theme) => ['w', 'b'].flatMap((color) => ['P', 'R', 'N', 'B', 'Q', 'K'].map((piece) => `/pieces/${theme}/${color}${piece}.svg`))),
  ...SOUND_ASSETS,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_VERSION && k !== IMAGE_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isValidStaticAssetResponse(request, response) {
  if (!response || !response.ok || response.type === 'opaque') return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  const url = request.url;
  if ((url.endsWith('.js') || url.endsWith('.mjs')) && ct.includes('text/html')) return false;
  if (url.endsWith('.css') && ct.includes('text/html')) return false;
  return true;
}

function isImageRequest(request, url) {
  if (request.destination === 'image') return true;
  if (url.pathname.startsWith('/api/uploads/')) return true;
  if (/\.(png|jpg|jpeg|webp|gif|svg)$/i.test(url.pathname)) return true;
  if (url.hostname.includes('ibb.co') || url.hostname.includes('googleusercontent.com')) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache avatars, frames, and external ImgBB/Google photos offline in IMAGE_CACHE
  if (isImageRequest(request, url)) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = (await cache.match(request)) || (await caches.match(request));
        const fetchPromise = fetch(request)
          .then((fresh) => {
            if (fresh && (fresh.ok || fresh.type === 'opaque')) {
              cache.put(request, fresh.clone());
            }
            return fresh;
          })
          .catch(() => null);
        return cached || (await fetchPromise) || Response.error();
      })
    );
    return;
  }

  // Never intercept API JSON calls or Socket.IO
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io')) return;

  // Navigation requests: network-first, fallback cleanly to cached SPA shell for full offline mode
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return cached || caches.match('/');
        })
    );
    return;
  }

  // Static hashed assets, scripts, workers, sounds: cache-first / stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        if (!url.pathname.startsWith('/assets/')) {
          fetch(request)
            .then((fresh) => {
              if (isValidStaticAssetResponse(request, fresh)) {
                caches.open(CACHE_VERSION).then((c) => c.put(request, fresh));
              }
            })
            .catch(() => {});
        }
        return cached;
      }
      return fetch(request).then((res) => {
        if (isValidStaticAssetResponse(request, res)) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(request, copy));
        }
        return res;
      });
    })
  );
});
