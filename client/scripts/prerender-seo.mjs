import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const baseIndexPath = path.join(distDir, 'index.html');

if (!fs.existsSync(baseIndexPath)) {
  console.error('[SEO PRERENDER] dist/index.html missing, run vite build first.');
  process.exit(1);
}

const baseHtml = fs.readFileSync(baseIndexPath, 'utf8');
const siteUrl = 'https://chess.vebox.uz';

const ROUTES = [
  {
    dir: 'uz',
    lang: 'uz',
    canonical: `${siteUrl}/uz/`,
    title: "FARZIN — Shaxmat Reyting Platformasi (Onlayn o'yinlar va Fun Arena)",
    description:
      "Glicko-2 reytingli tezkor onlayn duellar, jonli turnirlar, do'stga taklif havolasi va 18 ta Fun Arena rejimi bilan maxsus donalar.",
    h1: "FARZIN — Shaxmat Reyting Platformasi",
    lead: "Glicko-2 reytingi bilan onlayn raqobat, jonli turnirlar va har xil Fun Arena mini-rejimlari.",
    features: [
      "Glicko-2 reyting tizimi bilan real vaqtdagi onlayn shaxmat",
      "Server botlari va do'st bilan havola orqali o'yinlar",
      "18 ta Fun Arena rejimi: Crazyhouse, Duck Chess, Boss Fight va boshqalar",
      "O'zbek va rus tillarida to'liq interfeys va maxsus donalar kolleksiyasi",
    ],
  },
  {
    dir: 'ru',
    lang: 'ru',
    canonical: `${siteUrl}/ru/`,
    title: 'FARZIN — Рейтинговая Шахматная Платформа (Онлайн-матчи и Fun Arena)',
    description:
      'Быстрые рейтинговые онлайн-партии по Glicko-2, живые турниры, приглашения друзей по ссылке и 18 режимов Fun Arena.',
    h1: 'FARZIN — Рейтинговая Шахматная Платформа',
    lead: 'Соревнуйтесь онлайн по рейтингу Glicko-2, участвуйте в турнирах и играйте в режимы Fun Arena.',
    features: [
      'Онлайн-партии в реальном времени с защитой от разрывов мобильной сети',
      'Серверные боты разных уровней и игры с друзьями по ссылке',
      '18 режимов Fun Arena: Crazyhouse, Duck Chess, Boss Fight и другие',
      'Полная поддержка узбекского и русского языков, магазин рамок и эффектов',
    ],
  },
  {
    dir: 'about',
    lang: 'uz',
    canonical: `${siteUrl}/about/`,
    title: 'FARZIN Haqida | Reyting Shaxmat Platformasi Arxitekturasi',
    description:
      "FARZIN reytingli shaxmat platformasi haqida: anti-cheat himoya, Glicko-2 reyting, Fun Arena rejimlari va o'yinchi hamjamiyati.",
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
  // Keep the source service worker's shell list (including theme and rank assets)
  // and add build-specific bundles without duplicating the list here.
  swCode = swCode
    .replace(/const CACHE_VERSION = '[^']+';/, `const CACHE_VERSION = 'farzin-${Date.now()}';`)
    .replace('  ...SOUND_ASSETS,', `  ...SOUND_ASSETS,\n  ...${JSON.stringify(builtAssets)},`);
  fs.writeFileSync(swPath, swCode, 'utf8');
  console.log(`[SEO PRERENDER] Injected ${builtAssets.length} hashed bundles into dist/sw.js`);
}

console.log('[SEO PRERENDER] Generated /uz, /ru, /about static SEO snapshots and sitemap.xml');
