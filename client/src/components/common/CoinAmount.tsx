import React from 'react';
import { exactCoins, formatCoins } from '../../utils/coins';

export const CoinAmount: React.FC<{ value: number }> = ({ value }) => <span title={exactCoins(value)} aria-label={exactCoins(value)}>{formatCoins(value)}</span>;
