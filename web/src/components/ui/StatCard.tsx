import React from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  subvalue?: React.ReactNode;
  icon?: LucideIcon;
  accentClass?: string;
  hint?: string;
  to?: string;
}

/**
 * Shared accessible KPI card keeping >= 4.5:1 contrast across light and dark themes.
 */
export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subvalue,
  icon: IconComponent,
  accentClass = '',
  hint,
  to,
}) => {
  const inner = (
    <div className="h-full rounded-2xl border border-zinc-200/90 bg-white p-4 sm:p-5 shadow-card hover:shadow-card-hover transition-all dark:border-white/12 dark:bg-[#121216]">
      <div className="flex items-center justify-between gap-2">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-800 dark:border-white/12 dark:bg-white/6 dark:text-zinc-100 ${accentClass}`}
        >
          {IconComponent && <IconComponent className="w-4 h-4" aria-hidden="true" />}
        </div>
        {hint && (
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            {hint}
          </span>
        )}
      </div>
      <div className="mt-3.5">
        <div className="text-xs font-mono uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
          {label}
        </div>
        <div className="mt-1 font-display text-2xl sm:text-[26px] font-bold tracking-tight text-zinc-950 dark:text-zinc-50 leading-tight">
          {value}
        </div>
        {subvalue && (
          <div className="mt-1 text-xs text-zinc-600 dark:text-zinc-300 truncate">{subvalue}</div>
        )}
      </div>
    </div>
  );

  if (to) {
    return (
      <Link to={to} className="block rounded-2xl focus-visible:outline-none">
        {inner}
      </Link>
    );
  }

  return inner;
};

export default StatCard;
