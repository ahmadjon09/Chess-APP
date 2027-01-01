// Original jangchilar (mualliflik personajlar — hech qanday mavjud obrazga taqlid qilinmagan).
// Server faqat fighter ID yuboradi; klient shu ma'lumot asosida PixiJS sahnasini chizadi.
export interface Fighter {
  id: string;
  nameUz: string;
  titleUz: string;
  ultimateUz: string;
  colorA: string; // aura / asosiy rang
  colorB: string; // ikkinchi rang
  weapon: 'staff' | 'blade' | 'hammer' | 'claws' | 'fists' | 'whip' | 'spear' | 'orb';
  silhouette: 'mage' | 'tyrant' | 'samurai' | 'dragon' | 'giant' | 'titan' | 'witch' | 'serpent';
}

export const FIGHTERS: Fighter[] = [
  { id: 'voidMage', nameUz: 'Zulxumor', titleUz: 'Bo‘shliq sehrgari', ultimateUz: 'Tubanlik girdobi', colorA: '#7C3AED', colorB: '#C4B5FD', weapon: 'staff', silhouette: 'mage' },
  { id: 'flameTyrant', nameUz: 'Olovbek', titleUz: 'Alov zulmedori', ultimateUz: 'Qizil magma yomg‘iri', colorA: '#DC2626', colorB: '#FBBF24', weapon: 'hammer', silhouette: 'tyrant' },
  { id: 'stormSamurai', nameUz: 'Momoqaldiroq', titleUz: 'Bo‘ron samurayi', ultimateUz: 'Chaqmoq kesimi', colorA: '#0284C7', colorB: '#7DD3FC', weapon: 'blade', silhouette: 'samurai' },
  { id: 'frostDragon', nameUz: 'Qirov', titleUz: 'Ayoz ajdahosi', ultimateUz: 'Abadiy qirov nafasi', colorA: '#0891B2', colorB: '#A5F3FC', weapon: 'claws', silhouette: 'dragon' },
  { id: 'shadowGiant', nameUz: 'Soya-dev', titleUz: 'Soya devori', ultimateUz: 'Tunda yutish', colorA: '#334155', colorB: '#94A3B8', weapon: 'fists', silhouette: 'giant' },
  { id: 'mechTitan', nameUz: 'Temirbek', titleUz: 'Mex-titan', ultimateUz: 'Yadro mushti', colorA: '#B45309', colorB: '#F59E0B', weapon: 'fists', silhouette: 'titan' },
  { id: 'thornWitch', nameUz: 'Tikansoya', titleUz: 'Tikan jodugari', ultimateUz: 'Zahar purkashi', colorA: '#15803D', colorB: '#86EFAC', weapon: 'whip', silhouette: 'witch' },
  { id: 'tideSerpent', nameUz: 'To‘lqinilon', titleUz: 'Suv iloni', ultimateUz: 'Suv osti girdobi', colorA: '#0F766E', colorB: '#5EEAD4', weapon: 'spear', silhouette: 'serpent' },
];

export const fighterById = (id: string): Fighter =>
  FIGHTERS.find((f) => f.id === id) || FIGHTERS[0];
