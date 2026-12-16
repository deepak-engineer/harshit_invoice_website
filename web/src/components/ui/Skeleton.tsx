import React from 'react';

export interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = 'h-4 w-full' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-lg bg-zinc-200/80 dark:bg-white/10 ${className}`}
  />
);

export interface SkeletonCardGridProps {
  count?: number;
}

export const SkeletonCardGrid: React.FC<SkeletonCardGridProps> = ({ count = 4 }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Loading metrics">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="rounded-2xl border border-zinc-200/85 dark:border-white/12 bg-white dark:bg-[#121216] p-5 space-y-3"
      >
        <Skeleton className="h-9 w-9 rounded-xl" />
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-28" />
      </div>
    ))}
  </div>
);

export interface SkeletonTableProps {
  rows?: number;
  columns?: number;
}

export const SkeletonTable: React.FC<SkeletonTableProps> = ({ rows = 5, columns = 5 }) => (
  <div
    className="rounded-2xl border border-zinc-200/85 dark:border-white/12 bg-white dark:bg-[#121216] p-5 space-y-3"
    aria-label="Loading table rows"
  >
    <Skeleton className="h-5 w-44 mb-2" />
    {Array.from({ length: rows }).map((_, rIdx) => (
      <div
        key={rIdx}
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: columns }).map((__, cIdx) => (
          <Skeleton key={cIdx} className="h-4 w-full" />
        ))}
      </div>
    ))}
  </div>
);

export interface SkeletonListProps {
  count?: number;
}

export const SkeletonList: React.FC<SkeletonListProps> = ({ count = 4 }) => (
  <div className="space-y-3" aria-label="Loading items">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="rounded-xl border border-zinc-200/80 dark:border-white/10 p-4 space-y-2"
      >
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-5 w-20" />
        </div>
        <Skeleton className="h-3 w-3/4" />
      </div>
    ))}
  </div>
);
