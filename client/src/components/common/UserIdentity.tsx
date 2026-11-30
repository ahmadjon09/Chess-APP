import React from 'react';
import { FaChessKing } from 'react-icons/fa6';
import type { ShopItem, MonthlyRank as Rank } from '../../types';
import { resolveAssetUrl } from '../../utils/api';
import { getUsernameEffectProps } from '../../utils/usernameEffects';
import { RatingBadge } from './RatingBadge';
import { CountryFlag } from './CountryFlag';
import { MonthlyRank } from './MonthlyRank';
import { BackgroundImage } from './BackgroundImage';
import { OnlineDot } from './OnlineDot';

interface UserIdentityProps {
  username?: string;
  country?: string | null;
  monthlyRank?: Rank;
  displayName: string;
  avatarUrl?: string | null;
  avatarItem?: ShopItem | null;
  rating?: number;
  frame?: ShopItem | null;
  effect?: ShopItem | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'profile';
  showRating?: boolean;
  showOnline?: boolean;
  userId?: string | null;
  onClick?: () => void;
}

const SIZE_MAP = {
  xs: { box: 'w-8 h-8', text: 'text-xs', sub: 'text-[10px]' },
  sm: { box: 'w-10 h-10', text: 'text-sm', sub: 'text-xs' },
  md: { box: 'w-12 h-12', text: 'text-base', sub: 'text-xs' },
  lg: { box: 'w-20 h-20', text: 'text-xl', sub: 'text-sm' },
  profile: { box: 'w-[clamp(72px,25vw,110px)] aspect-square sm:w-[172.27px]', text: 'text-xl', sub: 'text-sm' },
};

export const AvatarWithFrame: React.FC<{
  avatarUrl?: string | null;
  avatarItem?: ShopItem | null;
  displayName: string;
  frame?: ShopItem | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'profile';
}> = ({ avatarUrl, avatarItem, displayName, frame, size = 'sm' }) => {
  const s = SIZE_MAP[size];
  const imgSrc = resolveAssetUrl(avatarItem?.imageUrl || avatarUrl);
  const frameSrc = resolveAssetUrl(frame?.imageUrl);
  const displaySrc = imgSrc && /\/avatars\/[0-9a-f-]{36}\/original\.webp$/i.test(imgSrc)
    ? imgSrc.replace(/original\.webp$/, size === 'lg' || size === 'profile' ? 'medium.webp' : 'thumb.webp') : imgSrc;

  const initials = (displayName || 'F').slice(0, 2).toUpperCase();

  // Built-in 150px frames have an approximately 128px central opening.
  // Scale that opening for every display size and leave an extra 1px gap.
  const avatarInset = frameSrc ? 'calc(7.333333% + 1px)' : size === 'profile' ? 'calc(7.333333% + 1px)' : '0px';

  return (
    <div onContextMenu={(event) => event.preventDefault()} className={`relative shrink-0 select-none ${s.box}`}>
      <div
        className="absolute overflow-hidden rounded-[5px] bg-[var(--bg-elevated)] flex items-center justify-center"
        style={{ inset: avatarInset }}
      >
        {imgSrc ? (
          <BackgroundImage src={displaySrc} label={displayName} fit="cover" className="h-full w-full" />
        ) : (
          <span className="font-bold txt-secondary flex items-center justify-center">
            {size === 'xs' ? initials : <FaChessKing className="w-1/2 h-1/2 text-[#81B64C]" />}
          </span>
        )}
      </div>
      {frameSrc && (
        <BackgroundImage src={frameSrc} fit="fill" className="pointer-events-none absolute inset-0 h-full w-full" />
      )}
    </div>
  );
};

export const UsernameStyled: React.FC<{
  displayName: string;
  effect?: ShopItem | null;
  className?: string;
}> = ({ displayName, effect, className = '' }) => {
  const fx = getUsernameEffectProps(effect);
  return (
    <span className={`font-bold truncate txt-primary ${fx.className} ${className}`} style={fx.style}>
      {displayName}
    </span>
  );
};

export const UserIdentity: React.FC<UserIdentityProps> = ({
  username,
  country,
  monthlyRank,
  displayName,
  avatarUrl,
  avatarItem,
  rating,
  frame,
  effect,
  size = 'sm',
  showRating = true,
  showOnline = false,
  userId,
  onClick,
}) => {
  const s = SIZE_MAP[size];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`flex items-center gap-2.5 min-w-0 text-left ${onClick ? 'hover:opacity-90 active:scale-[0.99] transition' : ''}`}
    >
      <span className="relative shrink-0">
        <AvatarWithFrame avatarUrl={avatarUrl} avatarItem={avatarItem} displayName={displayName} frame={frame} size={size} />
        {showOnline && userId && (
          <OnlineDot userId={userId} className="absolute -bottom-0.5 -right-0.5 ring-2 ring-[var(--bg-surface)]" />
        )}
      </span>
      <div className="min-w-0 flex flex-col">
        <div className="flex items-center gap-1.5 min-w-0">
          <CountryFlag country={country} />
          <UsernameStyled displayName={displayName} effect={effect} className={s.text} />
          {showRating && rating !== undefined && (
            <RatingBadge rating={rating} />
          )}
        </div>
        {monthlyRank && <MonthlyRank rank={monthlyRank} />}
        {username && <span className={`${s.sub} txt-muted truncate`}>@{username}</span>}
      </div>
    </Tag>
  );
};
