import React from 'react';
import { FaChessKing } from 'react-icons/fa6';
import type { ShopItem, MonthlyRank as Rank } from '../../types';
import { resolveAssetUrl } from '../../utils/api';
import { getUsernameEffectProps } from '../../utils/usernameEffects';
import { RatingBadge } from './RatingBadge';
import { CountryFlag } from './CountryFlag';
import { MonthlyRank } from './MonthlyRank';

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
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showRating?: boolean;
  onClick?: () => void;
}

const SIZE_MAP = {
  xs: { box: 'w-8 h-8', text: 'text-xs', sub: 'text-[10px]' },
  sm: { box: 'w-10 h-10', text: 'text-sm', sub: 'text-xs' },
  md: { box: 'w-12 h-12', text: 'text-base', sub: 'text-xs' },
  lg: { box: 'w-20 h-20', text: 'text-xl', sub: 'text-sm' },
};

export const AvatarWithFrame: React.FC<{
  avatarUrl?: string | null;
  avatarItem?: ShopItem | null;
  displayName: string;
  frame?: ShopItem | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}> = ({ avatarUrl, avatarItem, displayName, frame, size = 'sm' }) => {
  const s = SIZE_MAP[size];
  const imgSrc = resolveAssetUrl(avatarItem?.imageUrl || avatarUrl);
  const frameSrc = resolveAssetUrl(frame?.imageUrl);
  const srcSet = imgSrc && /\/avatars\/[0-9a-f-]{36}\/original\.webp$/i.test(imgSrc)
    ? `${imgSrc.replace(/original\.webp$/, 'thumb.webp')} 96w, ${imgSrc.replace(/original\.webp$/, 'medium.webp')} 256w, ${imgSrc} 512w`
    : undefined;

  const initials = (displayName || 'F').slice(0, 2).toUpperCase();

  const shapeRadius =
    frame?.frameShape === 'chamfered'
      ? 'rounded-sm'
      : frame?.frameShape === 'pixel'
      ? 'rounded-none'
      : 'rounded-md';
  const avatarInset = frameSrc ? 'inset-[1px]' : 'inset-0';

  return (
    <div className={`relative shrink-0 select-none ${s.box}`}>
      <div
        className={`absolute ${avatarInset} overflow-hidden ${shapeRadius} bg-[var(--bg-elevated)] flex items-center justify-center`}
      >
        {imgSrc ? (
          <img src={imgSrc} srcSet={srcSet} sizes={size === 'lg' ? '80px' : size === 'md' ? '48px' : size === 'sm' ? '40px' : '32px'} alt={displayName} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="font-bold txt-secondary flex items-center justify-center">
            {size === 'xs' ? initials : <FaChessKing className="w-1/2 h-1/2 text-[#81B64C]" />}
          </span>
        )}
      </div>
      {frameSrc && (
        <img
          src={frameSrc}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-fill"
        />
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
      <AvatarWithFrame avatarUrl={avatarUrl} avatarItem={avatarItem} displayName={displayName} frame={frame} size={size} />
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
