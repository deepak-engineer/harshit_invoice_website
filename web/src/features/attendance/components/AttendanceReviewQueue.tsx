import React from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import type { AttendanceRecord } from '@crons/shared';
import { Button } from '@astryxdesign/core/Button';
import { AppCard, StatusBadge, EmptyState } from '../../../components/ui/AstryxUI';

export interface AttendanceReviewQueueProps {
  items?: ReadonlyArray<AttendanceRecord>;
  onOpenReview: (rec: AttendanceRecord) => void;
}

export const AttendanceReviewQueue: React.FC<AttendanceReviewQueueProps> = ({
  items = [],
  onOpenReview,
}) => {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<CheckCircle2 className="w-8 h-8 text-emerald-500" />}
        title="Review queue is empty"
        description="No flagged, missed-checkout, or mock-GPS check-ins are waiting for approval."
      />
    );
  }

  return (
    <AppCard padding={0} className="overflow-hidden">
      <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2 font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          Pending Review Queue ({items.length})
        </div>
      </div>

      <div className="divide-y divide-zinc-200/70 dark:divide-white/10">
        {items.map((rec) => (
          <div
            key={rec.id}
            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-sm text-zinc-950 dark:text-zinc-50">
                  {rec.employee_name || `Employee #${rec.employee_id}`}
                </span>
                <span className="font-mono text-xs text-zinc-600 dark:text-zinc-300">{rec.emp_id}</span>
                <StatusBadge status={rec.status} label="Needs review" />
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-300">
                Date: <span className="font-mono font-semibold">{rec.attendance_date}</span>
                {rec.site_name ? ` • Site: ${rec.site_name}` : ''}
                {rec.gps_accuracy_m != null ? ` • ±${Math.round(Number(rec.gps_accuracy_m))}m` : ''}
                {rec.is_mock_location ? ' • MOCK LOCATION' : ''}
              </div>
              {Array.isArray(rec.review_flags) && rec.review_flags.length > 0 && (
                <div className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
                  Flags: {rec.review_flags.join(', ')}
                </div>
              )}
            </div>
            <Button size="sm" variant="primary" label="Review & Decide" onClick={() => onOpenReview(rec)} />
          </div>
        ))}
      </div>
    </AppCard>
  );
};

export default AttendanceReviewQueue;
