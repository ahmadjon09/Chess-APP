// Original jangchilar (mualliflik personajlar — hech qanday mavjud obrazga taqlid qilinmagan).
// Server faqat fighter ID yuboradi; klient shu ma'lumot asosida PixiJS sahnasini chizadi.
export interface FighterName {
  uz: string;
  ru: string;
  en: string;
}
export interface Fighter {
  id: string;
  name: FighterName;
  title: FighterName;
  ultimate: FighterName;
  colorA: string; // aura / asosiy rang
  colorB: string; // ikkinchi rang
  weapon: 'staff' | 'blade' | 'hammer' | 'claws' | 'fists' | 'whip' | 'spear' | 'orb';
  silhouette: 'mage' | 'tyrant' | 'samurai' | 'dragon' | 'giant' | 'titan' | 'witch' | 'serpent';
}

export const FIGHTERS: Fighter[] = [
  { id: 'voidMage', name: { uz: 'Zulxumor', ru: 'Зулхумор', en: 'Zulxumor' }, title: { uz: 'Bo‘shliq sehrgari', ru: 'Маг пустоты', en: 'Void mage' }, ultimate: { uz: 'Tubanlik girdobi', ru: 'Водоворот бездны', en: 'Abyss whirlpool' }, colorA: '#7C3AED', colorB: '#C4B5FD', weapon: 'staff', silhouette: 'mage' },
  { id: 'flameTyrant', name: { uz: 'Olovbek', ru: 'Оловбек', en: 'Olovbek' }, title: { uz: 'Alov zulmedori', ru: 'Огненный тиран', en: 'Flame tyrant' }, ultimate: { uz: 'Qizil magma yomg‘iri', ru: 'Дождь красной магмы', en: 'Red magma rain' }, colorA: '#DC2626', colorB: '#FBBF24', weapon: 'hammer', silhouette: 'tyrant' },
  { id: 'stormSamurai', name: { uz: 'Momoqaldiroq', ru: 'Момоқалдироқ', en: 'Momoqaldiroq' }, title: { uz: 'Bo‘ron samurayi', ru: 'Самурай бури', en: 'Storm samurai' }, ultimate: { uz: 'Chaqmoq kesimi', ru: 'Молниеносный удар', en: 'Lightning strike' }, colorA: '#0284C7', colorB: '#7DD3FC', weapon: 'blade', silhouette: 'samurai' },
  { id: 'frostDragon', name: { uz: 'Qirov', ru: 'Қиров', en: 'Qirov' }, title: { uz: 'Ayoz ajdahosi', ru: 'Ледяной дракон', en: 'Frost dragon' }, ultimate: { uz: 'Abadiy qirov nafasi', ru: 'Дыхание вечного льда', en: 'Breath of eternal frost' }, colorA: '#0891B2', colorB: '#A5F3FC', weapon: 'claws', silhouette: 'dragon' },
  { id: 'shadowGiant', name: { uz: 'Soya-dev', ru: 'Соя-дев', en: 'Soya-dev' }, title: { uz: 'Soya devori', ru: 'Теневой гигант', en: 'Shadow giant' }, ultimate: { uz: 'Tunda yutish', ru: 'Поглощение во тьме', en: 'Devouring darkness' }, colorA: '#334155', colorB: '#94A3B8', weapon: 'fists', silhouette: 'giant' },
  { id: 'mechTitan', name: { uz: 'Temirbek', ru: 'Темирбек', en: 'Temirbek' }, title: { uz: 'Mex-titan', ru: 'Мех-титан', en: 'Mech titan' }, ultimate: { uz: 'Yadro mushti', ru: 'Ядерный удар', en: 'Nuclear fist' }, colorA: '#B45309', colorB: '#F59E0B', weapon: 'fists', silhouette: 'titan' },
  { id: 'thornWitch', name: { uz: 'Tikansoya', ru: 'Тикансоя', en: 'Tikansoya' }, title: { uz: 'Tikan jodugari', ru: 'Ведьма шипов', en: 'Thorn witch' }, ultimate: { uz: 'Zahar purkashi', ru: 'Ядовитое распыление', en: 'Poison spray' }, colorA: '#15803D', colorB: '#86EFAC', weapon: 'whip', silhouette: 'witch' },
  { id: 'tideSerpent', name: { uz: 'To‘lqinilon', ru: 'Тулқинилон', en: 'To‘lqinilon' }, title: { uz: 'Suv iloni', ru: 'Морской змей', en: 'Tide serpent' }, ultimate: { uz: 'Suv osti girdobi', ru: 'Подводный водоворот', en: 'Underwater whirlpool' }, colorA: '#0F766E', colorB: '#5EEAD4', weapon: 'spear', silhouette: 'serpent' },
];

export const fighterById = (id: string): Fighter =>
  FIGHTERS.find((f) => f.id === id) || FIGHTERS[0];
