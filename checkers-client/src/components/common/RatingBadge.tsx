import React from 'react';
import { RiStarFill } from 'react-icons/ri';

/** Compact, accessible rating treatment shared across profiles, games and lists. */
export const RatingBadge: React.FC<{ rating: number; large?: boolean }> = ({ rating, large = false }) => (
  <span className={`rating-badge ${large ? 'rating-badge-large' : ''}`}>
    <RiStarFill aria-hidden="true" className="rating-badge-icon" />
    <span>{Math.round(rating)}</span>
  </span>
);
