import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const baseIndexPath = path.join(distDir, 'index.html');

if (!fs.existsSync(baseIndexPath)) {
  console.error('[SEO PRERENDER] dist/index.html missing, run vite build first.');
  process.exit(1);
}

const baseHtml = fs.readFileSync(baseIndexPath, 'utf8');
const siteUrl = (process.env.VITE_PUBLIC_SITE_URL || 'https://farzin-chess.pages.dev').replace(/\/$/, '');

const ROUTES = [
  {
    dir: 'uz',
    lang: 'uz',
    canonical: `${siteUrl}/uz/`,
    title: "FARZIN — O'zbekistonning Elita Shaxmat Platformasi (Onlayn, Oflayn AI, Lokal P2P)",
    description:
      "Tezkor onlayn shaxmat duellari, internetsiz kuchli AI grossmeyster, Wi-Fi/Hotspot orqali QR P2P o'yin, Glicko-2 reyting va maxsus shaxmat donalari.",
    h1: "FARZIN — Elita Shaxmat Platformasi",
    lead: "Onlayn raqobat, internetsiz AI grossmeyster va ikki telefon o'rtasida serversiz Wi-Fi P2P shaxmat.",
    features: [
      "Glicko-2 reyting tizimi bilan real vaqtdagi onlayn shaxmat",
      "PWA o'rnatilgandan so'ng internetsiz ishlaydigan AI shaxmat boti",
      "Bitta Wi-Fi yoki Hotspot tarmog'ida QR kod orqali mahalliy P2P shaxmat",
      "O'zbek va rus tillarida to'liq interfeys va maxsus donalar kolleksiyasi",
    ],
  },
  {
    dir: 'ru',
    lang: 'ru',
    canonical: `${siteUrl}/ru/`,
    title: 'FARZIN — Элитная Шахматная Платформа (Онлайн, Офлайн ИИ и Локальный P2P)',
    description:
      'Быстрые онлайн-партии в шахматы, встроенный офлайн-движок ИИ без интернета, локальный P2P по Wi-Fi через QR-код, рейтинг Glicko-2 и авторские наборы фигур.',
    h1: 'FARZIN — Элитная Шахматная Платформа',
    lead: 'Соревнуйтесь онлайн по рейтингу Glicko-2, играйте с ИИ без сети или вдвоём по локальному Wi-Fi.',
    features: [
      'Онлайн-партии в реальном времени с защитой от разрывов мобильной сети',
      'Мощный офлайн-бот на базе Web Worker без доступа к интернету',
      'Локальный мультиплеер для двух устройств через QR WebRTC по Wi-Fi/Hotspot',
      'Полная поддержка узбекского и русского языков, магазин рамок и эффектов',
    ],
  },
  {
    dir: 'about',
    lang: 'uz',
    canonical: `${siteUrl}/about/`,
    title: 'FARZIN Haqida | Mobile-First Shaxmat PWA Arxitekturasi',
    description:
      "FARZIN shaxmat platformasi haqida batafsil: anti-cheat himoya, Glicko-2 reyting, oflayn imkoniyatlar va O'zbekiston hamjamiyati.",
    h1: 'FARZIN Platformasi Haqida',
    lead: 'Mobil qurilmalar uchun APK darajasidagi tezkor shaxmat tajribasi.',
    features: [
      'Server tomonida qat’iy chess.js yurish tekshiruvi va vaqt nazorati',
      '5 ta mualliflik SVG shaxmat donalari to‘plami',
      'Haftalik, oylik va umumiy yetakchilar jadvali',
    ],
  },
];

for (const route of ROUTES) {
  const targetDir = path.join(distDir, route.dir);
  fs.mkdirSync(targetDir, { recursive: true });

  let html = baseHtml
    .replace(/<html lang="[^"]*"/, `<html lang="${route.lang}"`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${route.title}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/>/,
      `<meta name="description" content="${route.description}" />`
    )
    .replace(
      /<link rel="canonical" href="[^"]*" \/>/,
      `<link rel="canonical" href="${route.canonical}" />`
    )
    .replace(
      /<meta property="og:title" content="[^"]*" \/>/,
      `<meta property="og:title" content="${route.title}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/>/,
      `<meta property="og:description" content="${route.description}" />`
    )
    .replace(
      /<meta property="og:url" content="[^"]*" \/>/,
      `<meta property="og:url" content="${route.canonical}" />`
    )
    .replace(
      '<div id="root"></div>',
      `<div id="root"><main style="max-width:720px;margin:48px auto;padding:24px;font-family:system-ui,sans-serif;color:#e2e8f0"><h1>${route.h1}</h1><p>${route.lead}</p><ul>${route.features
        .map((f) => `<li>${f}</li>`)
        .join('')}</ul></main></div>`
    );

  fs.writeFileSync(path.join(targetDir, 'index.html'), html, 'utf8');
}

const today = new Date().toISOString().slice(0, 10);
const sitemapUrls = ['/', '/uz/', '/ru/', '/about/', '/leaderboard', '/shop'];
const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${sitemapUrls
  .map(
    (u) => `  <url>
    <loc>${siteUrl}${u}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>${u === '/' || u === '/uz/' || u === '/ru/' ? '1.0' : '0.8'}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;

fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');

// Inject all hashed JS/CSS/Worker bundles into dist/sw.js so Airplane Mode works immediately after PWA install
const swPath = path.join(distDir, 'sw.js');
const assetsDir = path.join(distDir, 'assets');
if (fs.existsSync(swPath) && fs.existsSync(assetsDir)) {
  const builtAssets = fs
    .readdirSync(assetsDir)
    .filter((f) => f.endsWith('.js') || f.endsWith('.css'))
    .map((f) => `/assets/${f}`);
  let swCode = fs.readFileSync(swPath, 'utf8');
  const assetListLiteral = JSON.stringify(
    [
      '/',
      '/index.html',
      '/manifest.webmanifest',
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/apple-touch-icon.png',
      '/frames/registan-gold.png',
      '/frames/samarkand-turquoise.png',
      '/frames/cyber-neon.png',
      '/frames/pixel-emerald.png',
      '/sounds/move-self.wav',
      '/sounds/move-opponent.wav',
      '/sounds/capture.wav',
      '/sounds/castle.wav',
      '/sounds/move-check.wav',
      '/sounds/promote.wav',
      '/sounds/game-start.wav',
      '/sounds/game-end.wav',
      '/sounds/low-time.wav',
      ...builtAssets,
    ],
    null,
    2
  );
  swCode = swCode
    .replace(/const CACHE_VERSION = '[^']+';/, `const CACHE_VERSION = 'farzin-${Date.now()}';`)
    .replace(/const SHELL_ASSETS = \[[\s\S]*?\];/, `const SHELL_ASSETS = ${assetListLiteral};`);
  fs.writeFileSync(swPath, swCode, 'utf8');
  console.log(`[SEO PRERENDER] Injected ${builtAssets.length} hashed bundles into dist/sw.js`);
}

console.log('[SEO PRERENDER] Generated /uz, /ru, /about static SEO snapshots and sitemap.xml');
