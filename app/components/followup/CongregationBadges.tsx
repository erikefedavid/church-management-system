'use client';

import React from 'react';
import { Fellowship } from '@prisma/client';

interface CongregationBadgesProps {
  fellowship?: Fellowship;
  isWorker?: boolean;
  isPicz?: boolean;
}

const FELLOWSHIP_STYLES: Record<Fellowship, { label: string; className: string }> = {
  YOUTH: {
    label: 'Youth',
    className: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  MENS: {
    label: 'Men',
    className: 'bg-slate-100 text-slate-800 border-slate-200',
  },
  WOMENS: {
    label: 'Women',
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export default function CongregationBadges({
  fellowship = 'YOUTH',
  isWorker = false,
  isPicz = false,
}: CongregationBadgesProps) {
  const fStyle = FELLOWSHIP_STYLES[fellowship] ?? FELLOWSHIP_STYLES.YOUTH;

  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${fStyle.className}`}
      >
        {fStyle.label}
      </span>
      {isWorker && (
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-amber-50 text-amber-900 border-amber-200">
          Worker
        </span>
      )}
      {isPicz && (
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-900 border-emerald-200">
          PICZ
        </span>
      )}
    </span>
  );
}
