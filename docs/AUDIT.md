# Audit — mavjud FARZIN platformasi holati

Sana: 2027-01-01. Tekshirildi: `client/` (React+Vite), `server/` (Express+Socket.IO, 5200+ qator monolit),
`checkers-client/` (alohida shashka ilovasi — bu vazifaga kirmaydi, tegilmaydi).

## Allaqachon yaxshi ishlayotgan tomonlar

- Server-authoritative standart shaxmat: `chess.js` serverda, soat, uch karra takror, 50 yurish,
  yetarli material, stalemate — barchasi serverda tekshiriladi (`executeLiveMove`).
- Matchmaking navbati, do'stga challenge, `game:resume` bilan reconnect, 45s disconnect grace.
- Glicko-2 reyting (bitta umumiy), coin iqtisodiyoti, profil/reyting jadvali/shop.
- Doska: drag+tap, legal hintlar, premove, last-move/check highlight, promotion picker,
  jonli yurish Animatsiyalari, koplab doska/dona temalari, dark/light tema, skeleton loaderlar.
- O'yin ekrani: o'yinchilar, ranglar, soatlar, olingan donalar, chat, kuzatuvchilar, reconnect banneri.
- Ovozlar: CC0 yozuvlar (`public/sounds`), `sound.ts` engine.
- Testlar: client `node --test tests/*.mjs`, server `server/tests/socket-move.test.cjs` — baseline yashil.

## Topilgan muammolar (muhimligi bo'yicha)

1. **Variant/Fun Arena yo'q.** `g.mode` faqat `online|challenge|bot`. `schema.sql`da
   `CHECK (mode IN ('online','challenge','bot'))`. Chess960, Atomic va b. umuman mavjud emas.
2. **Offline/lokal/Bluetooth rejimlari** (vazifa talabiga ko'ra olib tashlanadi):
   `BotGamePage` + `workers/chessAi.worker.ts` (offline bot), `LocalGamePage` (pass&play+P2P),
   `LocalConnectionModal` (Wi-Fi QR + BLE), `utils/p2pWebRtc.ts`, `utils/localMove.ts`,
   `utils/localSession.ts`, `utils/botSession.ts`; Home'dagi tugmalar; `/game/bot`, `/game/p2p`,
   `/play/local`, `/play/bot` route'lari. Offline o'yinlar server statistikasiga aralashib ketadi
   (`AuthContext` sync + `ProfilePage` merge) — onlayn statistikani buzadi.
3. **Taklif sahifasi yo'q.** Faqat 6-simvolli kod modalda (`OnlineMatchmakingModal`). Mehmon
   qabul qilishdan oldin sozlamalarni ko'rmaydi, sozlamalar jonli yangilanmaydi, share-link yo'q,
   kod 120 soniyada eskiradi (link ulashish uchun juda qisqa). Vaqt boshqaruvi faqat 5 preset —
   custom minut+increment yo'q. Rang tanlovi bor, lekin variant/rated qoidalari yo'q sahifa.
4. **Plugin arxitektura yo'q.** `executeLiveMove` da tugash shartlari qattiq yozilgan;
   `onMoveValidate/onAfterMove/onTurnStart/checkWin` hooklari yo'q — har yangi rejim
   monolitni o'zgartirishni talab qiladi.
5. **chess.js Chess960 ni qo'llamaydi** (tekshirildi: siljigan qirol/rokda castling ishlamaydi,
   Shredder-FEN rad etiladi) — 960 uchun maxsus castling handler kerak.
6. **Klient doska variantlarni qo'llamaydi:** drop (Crazyhouse), o'rdak placement, qobiliyatlar,
   portal/lava/meteor markerlari, Fog of War filtri yo'q. `GameScreen.handleMove` yurishni
   lokal `chess.js` bilan tekshiradi — drop/960-castling lokal rad etilardi.
   `viewPly=0` uchun standart start FEN ishlatiladi — maxsus setup'larda xato ko'rsatadi.
7. **Animatsiya:** faqat CSS sirpanish bor; capture/check/castle/promotion/win uchun kinematikalar
   yo'q. Server fx-event yubormaydi — ikki o'yinchi turli effekt ko'rishi mumkin.
8. **Ovoz:** bitta volume slider; musiqa yo'q; har jangchi/qobiliyat uchun ovoz yo'q.
9. **Sozlamalar:** kinematika sifati (full/light/off) yo'q; `prefers-reduced-motion` faqat
   doska sirpanishida hisobga olinadi.
10. **DB:** `games` jadvalida variant ustuni yo'q — migratsiya kerak (`sqlAutoMerge` orqali,
    ma'lumot o'chirilmaydi). Redis checkpoint PGN dan tiklaydi — variant FEN'lari uchun
    bu ishlamaydi (xavfsiz fallback mavjud, lekin variant holati saqlanishi kerak).
11. **Mayda:** capture ovozi SANda `x` borligiga qarab aniqlanadi (drop SAN `@` ni noto'g'ri
    tasniflaydi); anti-cheat telemetriyasi standart shaxmatga bog'langan (variantlarda o'chiriladi).
12. **Testlar:** variantlar uchun unit testlar yo'q; faqat standart socket yurish testi bor.

## Xulosa

Yadro (server-authoritative o'yin, lobby, reyting, doska UX) kuchli va saqlanadi.
Ish: (a) offline/lokal/BLE ni to'liq olib tashlash, (b) route-based taklif sahifasi,
(c) variant plugin engine + 8 klassik + 10 original rejim, (d) PixiJS kinematikalar,
(e) ovoz kengaytmasi, (f) testlar. Batafsil: `docs/PLAN.md`.
