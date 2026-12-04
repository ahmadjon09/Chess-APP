import type { Language } from '../types';
import { uz, type TranslationSchema } from './uz';
import { ru } from './ru';
import { en } from './en';

export const TRANSLATIONS: Record<Language, TranslationSchema> = { uz, ru, en };

export function getShopItemName(
  item: { nameUz: string; nameRu: string; nameEn: string },
  lang: Language
) {
  if (lang === 'ru') return item.nameRu || item.nameEn;
  if (lang === 'en') return item.nameEn || item.nameUz;
  return item.nameUz || item.nameEn;
}

export function getShopItemDesc(
  item: { descriptionUz: string; descriptionRu: string; descriptionEn: string },
  lang: Language
) {
  if (lang === 'ru') return item.descriptionRu || item.descriptionEn;
  if (lang === 'en') return item.descriptionEn || item.descriptionUz;
  return item.descriptionUz || item.descriptionEn;
}
