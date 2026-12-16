import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Receipt,
  MapPin,
  Compass,
  Calendar,
  ArrowUpRight,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardNeedsAttention } from '@crons/shared';
import { AppCard, StatusBadge } from '../../../components/ui/AstryxUI';

type AttentionMetricKey =
  | 'pending_review_attendance'
  | 'pending_expenses'
  | 'unverified_sites'
  | 'unassigned_sites';

interface AttentionItemConfig {
  key: AttentionMetricKey;
  label: string;
  to: string;
  icon: LucideIcon;
  status: string;
}

const ATTENTION_ITEMS: ReadonlyArray<AttentionItemConfig> = [
  {
    key: 'pending_review_attendance',
    label: 'Pending attendance reviews',
    to: '/admin/attendance?tab=review',
    icon: AlertTriangle,
    status: 'PENDING_REVIEW',
  },
  {
    key: 'pending_expenses',
    label: 'Pending expense claims',
    to: '/admin/expenses?status=PENDING',
    icon: Receipt,
    status: 'PENDING',
  },
  {
    key: 'unverified_sites',
    label: 'Unverified site geofences',
    to: '/admin/sites?location_status=UNVERIFIED',
    icon: MapPin,
    status: 'UNVERIFIED',
  },
  {
    key: 'unassigned_sites',
    label: 'Unassigned active sites',
    to: '/admin/sites?only_free=true',
    icon: Compass,
    status: 'OPEN',
  },
];

export interface NeedsAttentionCardProps {
  needsAttention?: DashboardNeedsAttention | null;
}

export const NeedsAttentionCard: React.FC<NeedsAttentionCardProps> = ({ needsAttention }) => {
  const missingHolidays = Boolean(needsAttention?.missing_holidays);
  const targetYear = needsAttention?.missing_holidays_year;
  const totalCount = needsAttention?.total_count ?? 0;

  return (
    <AppCard padding={4}>
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
          Needs attention
        </h2>
        <StatusBadge
          status={totalCount > 0 ? 'PENDING_REVIEW' : 'APPROVED'}
          label={`${totalCount} items`}
        />
      </div>

      <ul className="space-y-2" aria-label="Operational items needing attention">
        {ATTENTION_ITEMS.map((item) => {
          const count = Number(needsAttention?.[item.key] ?? 0);
          return (
            <li key={item.key}>
              <Link
                to={item.to}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 dark:border-white/10 px-3 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors"
              >
                <span className="flex items-center gap-2 text-zinc-800 dark:text-zinc-200 min-w-0">
                  <item.icon className="w-4 h-4 shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0 font-mono text-xs font-bold text-[#3E0F8D] dark:text-[#E4DA72]">
                  {count}
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </Link>
            </li>
          );
        })}

        <li>
          <Link
            to="/admin/payroll?holidays=missing"
            className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 dark:border-white/10 px-3 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors"
          >
            <span className="flex items-center gap-2 text-zinc-800 dark:text-zinc-200 min-w-0">
              <Calendar className="w-4 h-4 shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
              <span className="truncate">
                {missingHolidays ? `Missing ${targetYear ?? ''} holidays` : 'Holiday calendar'}
              </span>
            </span>
            <StatusBadge
              status={missingHolidays ? 'PENDING_REVIEW' : 'APPROVED'}
              label={missingHolidays ? 'Action needed' : 'Ready'}
            />
          </Link>
        </li>
      </ul>
    </AppCard>
  );
};

export default NeedsAttentionCard;
