import type { ShopItem, UserProfile } from '../types';

/** Update both identifiers and presentation objects so identity renders immediately. */
export function withEquippedItem(user: UserProfile, item: ShopItem, equip: boolean): UserProfile {
  const value = equip ? item : null;
  switch (item.type) {
    case 'frame': return { ...user, equippedFrameId: value?.id ?? null, equippedFrame: value };
    case 'effect': return { ...user, equippedEffectId: value?.id ?? null, equippedEffect: value };
    case 'background': return { ...user, equippedBackgroundId: value?.id ?? null, equippedBackground: value };
    case 'avatar': return { ...user, equippedAvatarId: value?.id ?? null, equippedAvatar: value };
  }
}
