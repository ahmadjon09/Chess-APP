# Reja — FARZIN Fun Arena transformatsiyasi

## Arxitektura qarorlari

- **Saqlanadi:** Express + Socket.IO server-authoritative yadro, chess.js standart qoidalar,
  Glicko-2, mavjud akkauntlar/shop/profil. `checkers-client/` tegilmaydi.
- **Yangi qatlam:** `server/arenaEngine.js` — plugin registry. Har rejim bitta modul:
  `{ id, setup(rng, opts), onMoveValidate(ctx), onAfterMove(ctx), onTurnStart(ctx),
  checkWin(ctx), onAbility(ctx), serialize(state) }`.
  `ctx` — chess.js nusxasi, FEN o'zgartirish helperlari (get/set/remove piece), seeded RNG,
  o'yin holati. `server.js` dagi `executeLiveMove` shu hooklarni chaqiradi; qoidalar
  serverda, klient hech qachon ishonilmaydi.
- **Holat:** `game.variant` (rejim id), `game.arena` (rejim holati) `serializeLiveGame`
  orqali `game.variant/arena` sifatida yuboriladi. `games` jadvaliga `variant VARCHAR(32)`
  ustuni migratsiya orqali qo'shiladi (ma'lumot saqlanadi).
- **Maxsus yurishlar:** drop (`{drop:'n', to}`), o'rdak (`{duckTo}`), qobiliyatlar
  (`game:ability` eventi). Chess960 castling — serverda maxsus handler (qirol g/c ga boradi),
  castling huquqlari `arena.castle` da turadi, FENda `-`.
- **Fog of War:** server har o'yinchiga shaxsiylashtirilgan FEN yuboradi (dushman
  donalari ko'rinmaydigan kvadratlarda yashiriladi); kuzatuvchilar to'liq doskani ko'radi.
- **Vaqt:** presetlar + custom `M+I` (masalan `7+3`) — `resolveTimeControl()` parse qiladi.
- **Rated:** faqat `standard`. Barcha Fun Arena rejimlari casual (reyting o'zgarmaydi).

## Rejimlar (hammasi casual, server-authoritative)

Klassik 8: Chess960, King of the Hill, Three-check, Atomic, Crazyhouse, Fog of War,
Duck Chess, Horde.
Original 10: Mana Chess, Meteor Storm, Portal Board, Draft Army, Boss Fight, Time Rewind,
Gravity Chess, Mirror Clones, Lava Floor, Power Cards.
Har birida: yozma qoidalar (o'yin ichidagi help karta), edge-case himoyasi
(soft-lock bo'lmaydigan tekshiruvlar — masalan lava/meteor qirolni yo'q qilmaydi,
portal faqat bo'sh kvadrarga teleport qiladi), unit testlar (`server/tests/arena.test.cjs`).

## Animatsiya — PixiJS tanlovi

Three.js emas, **PixiJS**: 2D sprite/particle renderer telefonlarda 60fps beradi,
paket engilroq, lazy-load qilinadi (faqat kinematika kerak bo'lganda chunk yuklanadi).
8 ta original jangchi prosedural vektor-figuralar bilan chiziladi (aura, zarba zarralari,
ekran silkinishi, slow-motion), har biri o'z rangi/quroli/ultimasiga ega.
Server `fx:event` (id + jangchilar) yuboradi — ikkala o'yinchi bir xil sahnani ko'radi.
<2.5s, skip tugmasi, inputni bloklamaydi, soat vaqtini olmaydi. Sozlamalar: full/light/off;
`prefers-reduced-motion` — kinematika o'chiriladi.

## Ovoz

Mavjud CC0 fayllar saqlanadi (qarang `ASSETS.md`). Jangchi/qobiliyat ovozlari WebAudio
sintezi bilan yaratiladi (original, litsenziya muammosi yo'q). Alohida SFX va musiqa
sliderlari + mute. Musiqa — sokin WebAudio pad loop.

## Taklif sahifasi

Route-based: `/challenge/new` (yaratish) va `/challenge/:code` (kutilish/qabul qilish).
Host: rejim, vaqt (preset+custom), rang, rated, jangchi, (Draftda — armiya).
Sozlamalar `challenge:update` orqali jonli yangilanadi; mehmon barchasini ko'rib,
jangchi/armiya tanlab qabul qiladi. Share-link: `/challenge/CODE`.

## Bosqichlar

1. Tozalash: offline/lokal/BLE rejimlari (UI+kod+route) olib tashlanadi.
2. Arena engine + 18 rejim + taklif backend + custom TC.
3. Klient: taklif sahifalari, o'yin ekrani arena paneli (qobiliyatlar, cho'ntaklar,
   markerlar, help karta), doska variant propslari, sozlamalar.
4. PixiJS kinematikalar + jangchilar + ovozlar.
5. Testlar (unit + ikki klientli socket integratsiya), build, ikki brauzer tekshiruvi.
