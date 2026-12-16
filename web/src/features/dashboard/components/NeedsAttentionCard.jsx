import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Receipt, MapPin, Compass, Calendar, ArrowUpRight } from 'lucide-react';
import { AppCard, StatusBadge } from '../../../components/ui/AstryxUI';

const ATTENTION_ITEMS = [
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

export const NeedsAttentionCard = ({ needsAttention }) => {
  const missingHolidays = Boolean(needsAttention?.missing_holidays);
  const targetYear = needsAttention?.missing_holidays_year;

  return (
    <AppCard padding={4}>
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
          Needs attention
        </h2>
        <StatusBadge
          status={(needsAttention?.total_count || 0) > 0 ? 'PENDING_REVIEW' : 'APPROVED'}
          label={`${needsAttention?.total_count || 0} items`}
        />
      </div>

      <ul className="space-y-2" aria-label="Operational items needing attention">
        {ATTENTION_ITEMS.map((item) => {
          const count = Number(needsAttention?.[item.key] || 0);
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
                {missingHolidays ? `Missing ${targetYear} holidays` : 'Holiday calendar'}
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
