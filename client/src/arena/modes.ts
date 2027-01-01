// Fun Arena rejimlar katalogi (server arenaEngine bilan bir xil idlar).
// Server — yagona haqiqat manbai; bu fayl faqat UI matnlari va ro'yxat uchun.
export interface ArenaModeMeta {
  id: string;
  name: { uz: string; ru: string; en: string };
  desc: { uz: string; ru: string; en: string };
  rules: { uz: string; ru: string; en: string };
  accent: string;
  fun: boolean;
  art?: string;
}

export const ARENA_MODES: ArenaModeMeta[] = [
  { id: 'standard', fun: false, accent: '#81B64C', art: '/arena/modes/standard.jpg',
    name: { uz: 'Klassik shaxmat', ru: 'Классические шахматы', en: 'Standard chess' },
    desc: { uz: 'Oddiy qoidalar, reyting o‘yinlari', ru: 'Обычные правила, рейтинговые партии', en: 'Standard rules, rated games' },
    rules: { uz: 'Oddiy shaxmat qoidalari. Faqat shu rejim reytingli.', ru: 'Обычные правила шахмат. Только этот режим рейтинговый.', en: 'Standard chess rules. Only this mode is rated.' } },
  { id: 'chess960', fun: true, accent: '#38BDF8', art: '/arena/modes/chess960.jpg',
    name: { uz: 'Chess960', ru: 'Chess960', en: 'Chess960' },
    desc: { uz: 'Tasodifiy start joylashuv', ru: 'Случайная стартовая позиция', en: 'Random starting position' },
    rules: { uz: 'Start pozitsiyasi tasodifiy: orqa qator aralashtirilgan, qirol ikki rook orasida. Kastling — qirolni g/c ga olib borish.', ru: 'Случайная начальная позиция: фигуры задней линии перепутаны, король между ладьями. Рокировка — ведите короля на g/c.', en: 'Random start: back rank shuffled, king between rooks. Castle by moving the king to g/c.' } },
  { id: 'kingOfTheHill', fun: true, accent: '#F59E0B', art: '/arena/modes/kingOfTheHill.jpg',
    name: { uz: 'Tepalik qiroli', ru: 'Король холма', en: 'King of the Hill' },
    desc: { uz: 'Qirolni markazga (d4/e4/d5/e5) olib boring', ru: 'Приведите короля в центр (d4/e4/d5/e5)', en: 'Bring your king to the center (d4/e4/d5/e5)' },
    rules: { uz: 'Qirolingiz d4, e4, d5 yoki e5 ga kirsa — yutdingiz. Oddiy mat ham yutadi.', ru: 'Ваш король на d4, e4, d5 или e5 — вы победили. Обычный мат тоже выигрывает.', en: 'Your king on d4, e4, d5 or e5 wins instantly. Checkmate also wins.' } },
  { id: 'threeCheck', fun: true, accent: '#F43F5E', art: '/arena/modes/threeCheck.jpg',
    name: { uz: 'Uch shax', ru: 'Три шаха', en: 'Three-check' },
    desc: { uz: 'Uch marta shax — g‘alaba', ru: 'Три шаха — победа', en: 'Three checks win' },
    rules: { uz: 'Raqib qiroliga uch marta shax bering. Mat ham yutadi.', ru: 'Дайте шах королю соперника три раза. Мат тоже выигрывает.', en: 'Check the enemy king three times. Checkmate also wins.' } },
  { id: 'atomic', fun: true, accent: '#FB923C', art: '/arena/modes/atomic.jpg',
    name: { uz: 'Atomic', ru: 'Atomic', en: 'Atomic' },
    desc: { uz: 'Olishlar portlaydi', ru: 'Взятия взрываются', en: 'Captures explode' },
    rules: { uz: 'Har olish portlash: oluvchi, olingan va yon atrofdagi (piyodalardan boshqasi) donalar yo‘q bo‘ladi. Dushman qirolini portlatish — g‘alaba. Qirol ola olmaydi.', ru: 'Каждое взятие — взрыв: бьющий, взятый и соседние (кроме пешек) фигуры исчезают. Взорвать короля соперника — победа. Король не может брать.', en: 'Every capture explodes: capturer, captured and neighbouring non-pawn pieces vanish. Blow up the enemy king to win. Kings cannot capture.' } },
  { id: 'crazyhouse', fun: true, accent: '#A78BFA', art: '/arena/modes/crazyhouse.jpg',
    name: { uz: 'Crazyhouse', ru: 'Crazyhouse', en: 'Crazyhouse' },
    desc: { uz: 'Olingan donalar qo‘lda — tashlang', ru: 'Взятые фигуры в руке — ставьте их', en: 'Captured pieces go to your hand — drop them' },
    rules: { uz: 'Olish jonangizga dona beradi. Navbatda dona tashlashingiz mumkin (dialogdan). Piyoda 1/8-qatorga qo‘yilmaydi. Ko‘tarilgan dona olinsa piyoda bo‘lib qaytadi.', ru: 'Взятие даёт фигуру в запас. Можно ставить фигуры на доску. Пешка не ставится на 1/8 ряд. Превращённая фигура возвращается пешкой.', en: 'Captures stock your pocket. You may drop pieces onto empty squares. Pawns cannot be dropped on ranks 1/8. Promoted pieces return as pawns when captured.' } },
  { id: 'fogOfWar', fun: true, accent: '#94A3B8', art: '/arena/modes/fogOfWar.jpg',
    name: { uz: 'Urush tumani', ru: 'Туман войны', en: 'Fog of War' },
    desc: { uz: 'Faqat ko‘rinadigan kvadratlar ochiq', ru: 'Видны только доступные клетки', en: 'Only visible squares are revealed' },
    rules: { uz: 'Faqat o‘z donalaringiz va ular hujum qilayotgan kvadratlardagi dushman donalari ko‘rinadi. Qolgan doska tumanda. Qoidalar oddiy.', ru: 'Видны только ваши фигуры и фигуры соперника на атакованных клетках. Остальное скрыто туманом. Правила обычные.', en: 'You only see your pieces and enemy pieces on squares you attack. The rest is fog. Standard rules.' } },
  { id: 'duckChess', fun: true, accent: '#FACC15', art: '/arena/modes/duckChess.jpg',
    name: { uz: 'O‘rdak shaxmati', ru: 'Утиные шахматы', en: 'Duck Chess' },
    desc: { uz: 'Har yurishdan keyin o‘rdak qo‘ying', ru: 'После каждого хода ставьте утку', en: 'Place a duck after every move' },
    rules: { uz: 'Har yurishdan keyin bo‘sh kvadratga o‘rdak qo‘yasiz. O‘rdak harakatni bloklaydi — ustiga borish yoki uni olish mumkin emas.', ru: 'После каждого хода вы ставите утку на пустую клетку. Утка блокирует линии — на неё нельзя ходить и её нельзя взять.', en: 'After each move place a duck on an empty square. The duck blocks movement and cannot be captured or landed on.' } },
  { id: 'horde', fun: true, accent: '#22C55E', art: '/arena/modes/horde.jpg',
    name: { uz: 'Horde', ru: 'Horde', en: 'Horde' },
    desc: { uz: 'Piyodalar to‘dasi vs to‘liq armiya', ru: 'Пешеходная орда против полной армии', en: 'Pawn horde vs full army' },
    rules: { uz: 'Oq: 15 piyoda, 2 farzin, qirol (e2). Qora: klassik armiya, birinchi yuradi. Mat yutadi.', ru: 'Белые: 15 пешек, 2 ферзя и король (e2). Чёрные: классическая армия, ходят первыми. Мат выигрывает.', en: 'White: 15 pawns, 2 queens, king on e2. Black: full army, moves first. Checkmate wins.' } },
  { id: 'manaChess', fun: true, accent: '#60A5FA', art: '/arena/modes/manaChess.jpg',
    name: { uz: 'Mana shaxmati', ru: 'Мана-шахматы', en: 'Mana Chess' },
    desc: { uz: 'Yurishlar mana beradi: teleport, muzlatish, qalqon', ru: 'Ходы дают ману: телепорт, заморозка, щит', en: 'Moves charge mana: teleport, freeze, shield' },
    rules: { uz: 'Har yurish +1 mana, olish +1, shax +1 (start 2). Teleport 3 — donani bo‘sh kvadratga; Muzlatish 2 — dushman donasi 1 yurish qotadi; Qalqon 2 — dona olinishdan himoyalanadi. Qobiliyat navbatni oladi (qalqondan tashqari).', ru: 'Ход +1 мана, взятие +1, шах +1 (старт 2). Телепорт 3 — фигуру на пустую клетку; Заморозка 2 — фигура врага замерзает на ход; Щит 2 — фигура защищена от взятия. Способности тратят ход (кроме щита).', en: 'Move +1 mana, capture +1, check +1 (start 2). Teleport 3 — move a piece to an empty square; Freeze 2 — enemy piece still for a turn; Shield 2 — piece protected from capture once. Abilities spend the turn (except shield).' } },
  { id: 'meteorStorm', fun: true, accent: '#EF4444', art: '/arena/modes/meteorStorm.jpg',
    name: { uz: 'Meteor bo‘roni', ru: 'Метеоритный шторм', en: 'Meteor Storm' },
    desc: { uz: 'Har 4 yurishda meteor tushadi', ru: 'Каждые 4 хода падает метеор', en: 'A meteor strikes every 4 plies' },
    rules: { uz: 'Kvadrat oldindan belgilanadi (qizil nishon). Har 4-yurishda mete-or o‘sha kvadratdagi donani yo‘q qiladi (qirolga tegmaydi), keyin yangi nishon tanlanadi.', ru: 'Клетка заранее отмечена (красная метка). Каждые 4 хода метеор уничтожает фигуру на ней (короля не трогает), затем выбирается новая цель.', en: 'A square is marked in advance (red target). Every 4 plies a meteor destroys the piece there (never the king), then a new target is picked.' } },
  { id: 'portalBoard', fun: true, accent: '#C084FC', art: '/arena/modes/portalBoard.jpg',
    name: { uz: 'Portallar', ru: 'Порталы', en: 'Portals' },
    desc: { uz: 'Portalga kirgan dona narigidan chiqadi', ru: 'Фигура входит в портал и выходит из парного', en: 'Pieces entering a portal exit the paired one' },
    rules: { uz: 'Ikkita portal jufti doskada. Portalga kirgan dona juft portalga teleport bo‘ladi (bo‘sh bo‘lsa). Har to‘liq yurishdan keyin juft ko‘chadi.', ru: 'Пара порталов на доске. Фигура на портале перемещается в парный (если свободен). Пара переезжает после каждого полного хода.', en: 'A pair of portals sits on the board. A piece entering one teleports to the other (if empty). The pair relocates after every full move.' } },
  { id: 'draftArmy', fun: true, accent: '#2DD4BF', art: '/arena/modes/draftArmy.jpg',
    name: { uz: 'Draft armiya', ru: 'Драфт армии', en: 'Draft Army' },
    desc: { uz: '39 ochko bilan o‘z armiyangizni yig‘ing', ru: 'Соберите свою армию на 39 очков', en: 'Build your army with 39 points' },
    rules: { uz: 'Har o‘yinchi armiya tanlaydi: piyoda 1, ot/fil 3, rook 5, farzin 9. Qirol majburiy, kastling yo‘q. Tanlash taklif sahifasida.', ru: 'Каждый игрок выбирает армию: пешка 1, конь/слон 3, ладья 5, ферзь 9. Король обязателен, рокировки нет. Выбор на странице приглашения.', en: 'Each player picks an army: pawn 1, knight/bishop 3, rook 5, queen 9. King required, no castling. Pick on the invite page.' } },
  { id: 'bossFight', fun: true, accent: '#F97316', art: '/arena/modes/bossFight.jpg',
    name: { uz: 'Bossga qarshi', ru: 'Битва с боссом', en: 'Boss Fight' },
    desc: { uz: 'Armiya 12 HP li ulkan qirolni yengsin', ru: 'Армия против гигантского короля на 12 HP', en: 'An army vs a giant 12 HP king' },
    rules: { uz: 'Qora — Boss (12 HP): qirol, farzin, rooklar, fillar, piyodalar. Oq — to‘liq armiya. Bossga shax −2 HP, yirik donani olish −1 HP. HP 0 — Boss halok. Boss oq qirolni mat qilsa yutadi.', ru: 'Чёрные — Босс (12 HP): король, ферзь, ладьи, слоны, пешки. Белые — полная армия. Шах боссу −2 HP, взятие крупной фигуры −1 HP. HP 0 — босс повержен. Босс побеждает матом белому королю.', en: 'Black is the Boss (12 HP): king, queen, rooks, bishops, pawns. White is a full army. Checking the boss deals −2 HP, capturing a major piece −1 HP. At 0 HP the boss falls. The boss wins by mating your king.' } },
  { id: 'timeRewind', fun: true, accent: '#818CF8', art: '/arena/modes/timeRewind.jpg',
    name: { uz: 'Vaqt orqaga', ru: 'Откат времени', en: 'Time Rewind' },
    desc: { uz: 'Bir marta oxirgi turni bekor qiling', ru: 'Один раз отмените последний ход', en: 'Undo the last full turn once' },
    rules: { uz: 'O‘yinda bir marta oxirgi to‘liq turni (o‘z yurish + raqib javobi) bekor qilishingiz mumkin.', ru: 'Один раз за партию можно откатить последний полный ход (ваш ход + ответ соперника).', en: 'Once per game, rewind the last full turn (your move + opponent reply).' } },
  { id: 'gravityChess', fun: true, accent: '#7C3AED', art: '/arena/modes/gravityChess.jpg',
    name: { uz: 'Gravitatsiya', ru: 'Гравитация', en: 'Gravity Chess' },
    desc: { uz: 'Donalar har yurishdan keyin pastga tushadi', ru: 'Фигуры после хода падают вниз', en: 'Pieces fall down after every move' },
    rules: { uz: 'Har yurishdan keyin qirollardan boshqa donalar pastga sirpanib tushadi. Qirollar suzib turadi va bloklaydi.', ru: 'После каждого хода все фигуры, кроме королей, сползают вниз. Короли зависают и блокируют.', en: 'After every move all pieces except kings slide down until blocked. Kings hover and act as blockers.' } },
  { id: 'mirrorClones', fun: true, accent: '#34D399', art: '/arena/modes/mirrorClones.jpg',
    name: { uz: 'Ko‘zgu klonlari', ru: 'Зеркальные клоны', en: 'Mirror Clones' },
    desc: { uz: 'Olishda ko‘zgu kvadratda klon paydo bo‘ladi', ru: 'При взятии в зеркальной клетке появляется клон', en: 'Captures spawn a mirrored clone' },
    rules: { uz: 'Olganda sizning donangizning kloni a↔h ko‘zgudagi kvadratga tushadi (bo‘sh bo‘lsa).', ru: 'При взятии копия вашей фигуры появляется в зеркальной клетке a↔h (если свободна).', en: 'On capture, a clone of your piece appears on the mirrored a↔h square (if empty).' } },
  { id: 'lavaFloor', fun: true, accent: '#DC2626', art: '/arena/modes/lavaFloor.jpg',
    name: { uz: 'Lava pol', ru: 'Лавовый пол', en: 'Lava Floor' },
    desc: { uz: 'Har yurishda yangi lava maydoni', ru: 'С каждым ходом новая лава', en: 'New lava spreads every move' },
    rules: { uz: 'Har yurishdan keyin yangi lava kvadrat paydo bo‘ladi (juda 20). Lava ustidagi dona yonadi — qirol yonmaydi. Qizil kvadratlardan qoching!', ru: 'После каждого хода появляется новая лавовая клетка (максимум 20). Фигура на лаве сгорает — король нет. Избегайте красных клеток!', en: 'A new lava square appears after every move (max 20). Pieces standing on lava burn — kings do not. Avoid the red squares!' } },
  { id: 'powerCards', fun: true, accent: '#E879F9', art: '/arena/modes/powerCards.jpg',
    name: { uz: 'Kuch kartalari', ru: 'Карты силы', en: 'Power Cards' },
    desc: { uz: 'Kartalar: portlatish, almashish, muzlatish, qalqon', ru: 'Карты: взрыв, обмен, заморозка, щит', en: 'Cards: blast, swap, freeze, shield' },
    rules: { uz: 'Startda 1 karta, har 3-turnda +1. Portlatish — donani yo‘q qil; Almashish — donangizni dushman bilan almashtiring; Muzlatish — donani qotiring; Qalqon — himoya. Ko‘pi navbatni oladi.', ru: 'Старт: 1 карта, каждые 3 хода +1. Взрыв — уничтожить фигуру; Обмен — поменять фигуры; Заморозка — заморозить фигуру; Щит — защита. Большинство тратят ход.', en: 'Start with 1 card, +1 every 3 turns. Blast destroys a piece; Swap exchanges yours with an enemy; Freeze stills a piece; Shield protects. Most spend your turn.' } },
];

export const modeById = (id: string): ArenaModeMeta =>
  ARENA_MODES.find((m) => m.id === id) || ARENA_MODES[0];

export const DRAFT_TEMPLATES = [
  { id: 'balanced', name: { uz: 'Muvozanat', ru: 'Баланс', en: 'Balanced' }, desc: { uz: 'Klassik armiya', ru: 'Классическая армия', en: 'Classic army' }, cost: 39 },
  { id: 'cavalry', name: { uz: 'Otliqlar', ru: 'Кавалерия', en: 'Cavalry' }, desc: { uz: '4 ot, 2 fil, rook, 16 piyoda', ru: '4 коня, 2 слона, ладья, 16 пешек', en: '4 knights, 2 bishops, rook, 16 pawns' }, cost: 39 },
  { id: 'artillery', name: { uz: 'Artilleriya', ru: 'Артиллерия', en: 'Artillery' }, desc: { uz: 'Farzin, 2 rook, 4 fil', ru: 'Ферзь, 2 ладьи, 4 слона', en: 'Queen, 2 rooks, 4 bishops' }, cost: 39 },
  { id: 'swarm', name: { uz: "To'da", ru: 'Рой', en: 'Swarm' }, desc: { uz: '18 piyoda, farzin, otlar, fillar', ru: '18 пешек, ферзь, кони, слоны', en: '18 pawns, queen, knights, bishops' }, cost: 39 },
  { id: 'royal', name: { uz: 'Qirollik ziyofati', ru: 'Королевский пир', en: 'Royal feast' }, desc: { uz: '2 farzin, 3 rook, 2 ot', ru: '2 ферзя, 3 ладьи, 2 коня', en: '2 queens, 3 rooks, 2 knights' }, cost: 39 },
];

export const TC_PRESETS = ['1+0', '3+2', '5+0', '10+0', '15+10'];

// Rejim logosi yo'li (rasm generatsiya qilingan rejimlar uchun).
export const modeArt = (id: string): string | null => ARENA_MODES.find((m) => m.id === id)?.art || null;
