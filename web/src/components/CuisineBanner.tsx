import React from 'react';
import { Flame, Leaf } from 'lucide-react';
import type { VegType } from '../types';

const CUISINE_STYLES: Record<
  string,
  { from: string; to: string; accent: string; emoji: string; tag: string }
> = {
  Biryani: {
    from: '#F6E1C5',
    to: '#E9B57A',
    accent: '#9A4809',
    emoji: '🍲',
    tag: 'Saffron & Dum',
  },
  'South Indian': {
    from: '#E4EFE4',
    to: '#B7D6B8',
    accent: '#185A34',
    emoji: '🥞',
    tag: 'Filter & Crisp',
  },
  'North Indian': {
    from: '#F8DFD6',
    to: '#EBA892',
    accent: '#9C2D12',
    emoji: '🍛',
    tag: 'Tandoor & Gravy',
  },
  Chinese: {
    from: '#FBE6DC',
    to: '#F0B6A1',
    accent: '#A33118',
    emoji: '🍜',
    tag: 'Wok & Toss',
  },
  'Street Food': {
    from: '#F9E8C6',
    to: '#ECC379',
    accent: '#8D5804',
    emoji: '🌮',
    tag: 'Tangy & Chaat',
  },
  Desserts: {
    from: '#F5E1EB',
    to: '#E4B7CF',
    accent: '#822857',
    emoji: '🍰',
    tag: 'Warm & Sweet',
  },
  Healthy: {
    from: '#E1F1EB',
    to: '#A9D6C6',
    accent: '#125E48',
    emoji: '🥗',
    tag: 'Fresh & Light',
  },
  Seafood: {
    from: '#DDECF5',
    to: '#A2CBE4',
    accent: '#144D73',
    emoji: '🦐',
    tag: 'Coastal Spice',
  },
};

export const CuisineBanner: React.FC<{ cuisine: string; compact?: boolean; closed?: boolean }> = ({
  cuisine,
  compact = false,
  closed = false,
}) => {
  const style = CUISINE_STYLES[cuisine] ?? {
    from: '#F3EDE4',
    to: '#E0D2BF',
    accent: '#5C5148',
    emoji: '🍽️',
    tag: 'Kitchen',
  };

  return (
    <div
      className={`relative overflow-hidden select-none ${compact ? 'h-20' : 'h-32'} ${closed ? 'grayscale opacity-75' : ''}`}
      style={{
        background: `linear-gradient(135deg, ${style.from} 0%, ${style.to} 100%)`,
      }}
    >
      {/* Subtle geometric radial pattern */}
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage: `radial-gradient(${style.accent} 1px, transparent 1px)`,
          backgroundSize: '14px 14px',
        }}
      />
      <div className="relative z-10 flex h-full items-end justify-between p-3.5">
        <div>
          <span
            className="inline-block rounded-full bg-white/75 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-xs"
            style={{ color: style.accent }}
          >
            {style.tag}
          </span>
        </div>
        <span className={`${compact ? 'text-3xl' : 'text-5xl'} drop-shadow-xs`}>{style.emoji}</span>
      </div>
    </div>
  );
};

export const DietBadge: React.FC<{ vegType: VegType; jain?: boolean }> = ({ vegType, jain }) => {
  const color =
    vegType === 'veg' ? 'text-[#157A4C]' : vegType === 'egg' ? 'text-[#C97A00]' : 'text-[#C62828]';
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`diet-dot ${color}`} title={vegType} />
      {jain && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#157A4C]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#157A4C]">
          <Leaf className="h-2.5 w-2.5" />
          JAIN
        </span>
      )}
    </span>
  );
};

export const SpiceMeter: React.FC<{ level: number }> = ({ level }) => {
  if (level <= 0) return <span className="text-[11px] font-medium text-[#8C7F73]">Sweet / No spice</span>;
  return (
    <span className="inline-flex items-center gap-0.5" title={`Spice level ${level}/5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Flame
          key={n}
          className={`h-3 w-3 ${n <= level ? 'fill-[#E84C1E] text-[#E84C1E]' : 'text-[#DFD5C9]'}`}
        />
      ))}
    </span>
  );
};

export const OrderStatusPill: React.FC<{ status: string }> = ({ status }) => {
  const styles: Record<string, string> = {
    PLACED: 'bg-[#FFF3E0] text-[#B45309] border-[#FCD9A0]',
    ACCEPTED: 'bg-[#E8F4FD] text-[#0C5A96] border-[#B6DCF8]',
    PREPARING: 'bg-[#FDECE7] text-[#C93B12] border-[#F7C2B2]',
    OUT_FOR_DELIVERY: 'bg-[#EDE9FE] text-[#5B21B6] border-[#CFC4FA]',
    DELIVERED: 'bg-[#E6F4EC] text-[#157A4C] border-[#B6E0C7]',
    CANCELLED: 'bg-[#FDECEC] text-[#B91C1C] border-[#F7BABA]',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide font-mono-code ${
        styles[status] ?? 'bg-[#F3EDE4] text-[#5C5148] border-[#E6DDD2]'
      }`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
};
