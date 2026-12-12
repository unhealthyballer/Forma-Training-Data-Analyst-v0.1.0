'use client';

import React from 'react';
import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';

interface InfoTooltipProps {
  label: string;
  content: React.ReactNode;
  align?: 'left' | 'center' | 'right';
}

export function InfoTooltip({ label, content, align = 'left' }: InfoTooltipProps) {
  return (
    <span className="relative inline-flex items-center group align-middle">
      <button
        type="button"
        aria-label={`${label}计算方式`}
        className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] focus:text-[var(--text-primary)] outline-none cursor-help transition-colors"
      >
        <Info className="w-3.5 h-3.5" />
      </button>
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150',
          'absolute top-full mt-2 z-50 w-64 max-w-[calc(100vw-32px)] p-3 rounded-xl shadow-lg',
          'bg-[var(--bg-surface)] border border-[var(--border-strong)] text-left text-xs leading-relaxed text-[var(--text-secondary)] font-normal whitespace-normal',
          align === 'left' && 'left-0',
          align === 'center' && 'left-1/2 -translate-x-1/2',
          align === 'right' && 'right-0'
        )}
      >
        <span className="block font-semibold text-[var(--text-primary)] mb-1">{label}</span>
        {content}
      </span>
    </span>
  );
}
