# Assetlar va litsenziyalar

Bu loyiha faqat erkin litsenziyali (CC0 / MIT / Apache-2.0) yoki o'zimiz yaratgan assetlardan foydalanadi. Hech qanday o'yin/film/multfilm asseti nusxalanmagan.

## Dona rasmlari (pieces)

| To'plam | Manba | Litsenziya | Fayl |
|---|---|---|---|
| Chessnut | Alexis Luengas — https://github.com/LexLuengas/chessnut-pieces | Apache-2.0 | `client/public/licenses/chessnut-Apache-2.0.txt` |
| Fantasy, Spatial, Celtic | Maurizio Monge — https://github.com/maurimo/chess-art | MIT | `client/public/licenses/chess-art-MIT.txt` |
| RhosGFX | RhosGFX (Lichess orqali) | CC0 1.0 | `client/public/licenses/real-board-and-rhos.txt` |

Batafsil: `client/public/licenses/chess-pieces-credits.txt`.

## Taxta teksturalari va fonlar

- Artisan yog'och taxtalar — Poly Haven CC0 teksturalari (Fine Grained Wood — Rob Tuytel; European Walnut Veneer 04 — Jenelle van Heerden): https://polyhaven.com — CC0 1.0.
- Fonlar (`atlas-night.jpg` va boshqalar) — shu CC0 to'plamidan/resize qilingan.

## Ovozlar

- Harakat/olish tovushlari — "Chess Pieces Move (Close)" JJTaynos, CC0 1.0 (Freesound 733927), qayta ishlangan klipplar: `client/public/sounds/real-board/`. Manba: https://freesound.org/people/JJTaynos/sounds/733927/
- Qolgan SFX (castle, promote, check, low-time, start/end) — WebAudio bilan sintez qilinadi (`client/src/utils/sound.ts`), tashqi fayllar yo'q.
- Fon musiqasi — WebAudio `MusicEngine` tomonidan jonli sintez qilinadi (tashqi audio fayl yo'q).
- Jangchi zarbalari (`playSynthHit`) — WebAudio sintezi, har bir jangchi uchun alohida tembr.

## Fun Arena jangchilari

8 ta original jangchi silueti PixiJS `Graphics` bilan kodda chiziladi (`client/src/components/arena/CinematicOverlay.tsx`). Hech qanday mavjud anime/o'yin qahramoniga o'xshamaydi — shakllar (mage shapka, dragon qanot, titan antenna va h.k.) generic geometrik shakllardan qurilgan.

## Kutubxonalar

- chess.js (BSD-3-Clause), socket.io-client (MIT), react-router-dom (MIT), pixi.js (MIT) — `client/package.json` da.

## Fon musiqasi (CC0)

Musiqa fayllari `client/public/music/` da — OpenGameArt jamoat mulki (CC0 1.0) to'plamining GitHub mirroridan olingan (zuujis-cc0/opengameart-music, README'da CC0 tasdiqlangan):

- `menu.ogg` — "Album 1.0 / Menu" (OpenGameArt)
- `slow-day.mp3` — "A Slow Day" (OpenGameArt)
- `arena-ambient.ogg` — "Alien World (Slow, Loop)" (OpenGameArt)

Litsenziya: https://creativecommons.org/publicdomain/zero/1.0/ — kredit shart emas.

## Rejim logolari va dona rasmlari

Fun Arena rejim logolari (`client/public/arena/modes/`) ushbu loyiha uchun AI bilan generatsiya qilingan original emblemalar (mavjud o'yin/film belgilariga taqlid qilinmagan). Maxsus dona rasmlari ham shunday generatsiya qilinadi.
