import React, { useState } from 'react';
import { Flame } from 'lucide-react';
import type { VegType } from '../types';

const CUISINE_MEDIA: Record<string, { photos: string[]; bg: string }> = {
  Biryani: {
    photos: [
      'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80',
    ],
    bg: '#F3ECE4',
  },
  'South Indian': {
    photos: [
      'https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=800&q=80',
    ],
    bg: '#EEF3EC',
  },
  'North Indian': {
    photos: [
      'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80',
    ],
    bg: '#F6ECE8',
  },
  Chinese: {
    photos: [
      'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=800&q=80',
    ],
    bg: '#F5ECE9',
  },
  'Street Food': {
    photos: [
      'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=800&q=80',
    ],
    bg: '#F7F1E3',
  },
  Desserts: {
    photos: [
      'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=800&q=80',
    ],
    bg: '#F5EDF1',
  },
  Healthy: {
    photos: [
      'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80',
    ],
    bg: '#EBF3EE',
  },
  Seafood: {
    photos: [
      'https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=800&q=80',
    ],
    bg: '#EBF1F6',
  },
};

export const CuisineBanner: React.FC<{
  cuisine: string;
  compact?: boolean;
  closed?: boolean;
  seed?: string;
  etaText?: string;
}> = ({ cuisine, compact = false, closed = false, seed = '', etaText }) => {
  const [failed, setFailed] = useState(false);
  const media = CUISINE_MEDIA[cuisine] ?? CUISINE_MEDIA['North Indian'];
  const idx = seed ? seed.charCodeAt(seed.length - 1) % media.photos.length : 0;
  const src = media.photos[idx];

  return (
    <div
      className={`relative overflow-hidden select-none ${compact ? 'h-28' : 'h-40'} ${closed ? 'grayscale opacity-75' : ''}`}
      style={{ backgroundColor: media.bg }}
    >
      {!failed ? (
        <img
          src={src}
          alt={cuisine}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-[#737373]">
          {cuisine}
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
      {etaText && !compact && (
        <div className="absolute bottom-2.5 left-3 text-xs font-bold text-white tracking-tight drop-shadow-sm">
          {etaText}
        </div>
      )}
    </div>
  );
};

export const DietBadge: React.FC<{ vegType: VegType; jain?: boolean }> = ({ vegType, jain }) => {
  const color =
    vegType === 'veg' ? 'text-[#15803D]' : vegType === 'egg' ? 'text-[#B45309]' : 'text-[#DC2626]';
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`diet-dot ${color}`} title={vegType} />
      {jain && (
        <span className="rounded bg-[#ECFDF3] px-1.5 py-0.5 text-[10px] font-semibold text-[#15803D] border border-[#D1FADF]">
          Jain
        </span>
      )}
    </span>
  );
};

export const SpiceMeter: React.FC<{ level: number }> = ({ level }) => {
  if (level <= 0) return <span className="text-[11px] text-[#737373]">Sweet</span>;
  const label = level >= 4 ? 'Hot' : level >= 3 ? 'Medium' : 'Mild';
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-[#737373]" title={`Spice ${level}/5`}>
      <Flame className={`h-3 w-3 ${level >= 3 ? 'fill-[#FC4C02] text-[#FC4C02]' : 'text-[#A3A3A3]'}`} />
      <span>{label}</span>
    </span>
  );
};

export const OrderStatusPill: React.FC<{ status: string }> = ({ status }) => {
  const styles: Record<string, string> = {
    PLACED: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]',
    ACCEPTED: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    PREPARING: 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]',
    OUT_FOR_DELIVERY: 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]',
    DELIVERED: 'bg-[#ECFDF3] text-[#15803D] border-[#BBF7D0]',
    CANCELLED: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  };
  const label = status
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
        styles[status] ?? 'bg-[#F5F5F5] text-[#525252] border-[#E5E5E5]'
      }`}
    >
      {label}
    </span>
  );
};
