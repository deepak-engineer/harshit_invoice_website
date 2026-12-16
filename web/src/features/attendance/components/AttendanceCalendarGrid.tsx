import React, { useMemo } from 'react';
import type { AttendanceRecord } from '@crons/shared';
import { AppCard, StatusBadge } from '../../../components/ui/AstryxUI';

export interface AttendanceCalendarGridProps {
  yearMonth: string;
  records?: ReadonlyArray<AttendanceRecord>;
  onSelectRecord: (rec: AttendanceRecord) => void;
}

export const AttendanceCalendarGrid: React.FC<AttendanceCalendarGridProps> = ({
  yearMonth,
  records = [],
  onSelectRecord,
}) => {
  const [rawY, rawM] = yearMonth.split('-').map(Number);
  const year = rawY && !Number.isNaN(rawY) ? rawY : new Date().getUTCFullYear();
  const month = rawM && !Number.isNaN(rawM) ? rawM : 1;
  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const byDate = useMemo(() => {
    const map: Record<string, AttendanceRecord[]> = {};
    records.forEach((rec) => {
      const dt = rec.attendance_date;
      if (!map[dt]) map[dt] = [];
      map[dt].push(rec);
    });
    return map;
  }, [records]);

  return (
    <AppCard padding={0} className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-zinc-200/80 dark:border-white/10 bg-zinc-50/80 dark:bg-white/[0.03]">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div key={d} className="py-2 text-center font-mono text-[11px] font-semibold uppercase text-zinc-600 dark:text-zinc-300">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 auto-rows-[minmax(96px,auto)] divide-x divide-y divide-zinc-200/60 dark:divide-white/8">
        {Array.from({ length: firstDay }).map((_, idx) => (
          <div key={`empty-${idx}`} className="bg-zinc-50/50 dark:bg-white/[0.01]" />
        ))}

        {Array.from({ length: daysInMonth }).map((_, idx) => {
          const day = idx + 1;
          const dateStr = `${yearMonth}-${String(day).padStart(2, '0')}`;
          const list = byDate[dateStr] ?? [];
          const isSunday = (firstDay + idx) % 7 === 0;

          return (
            <div key={day} className={`p-1.5 flex flex-col gap-1 ${isSunday ? 'bg-zinc-50/70 dark:bg-white/[0.015]' : ''}`}>
              <span className={`font-mono text-xs font-bold ${isSunday ? 'text-red-600 dark:text-red-400' : 'text-zinc-700 dark:text-zinc-300'}`}>
                {day}
              </span>
              <div className="space-y-1 max-h-20 overflow-y-auto custom-scrollbar">
                {list.map((rec) => (
                  <button
                    type="button"
                    key={rec.id}
                    onClick={() => onSelectRecord(rec)}
                    className="w-full text-left rounded-md border border-zinc-200/80 dark:border-white/10 px-1.5 py-1 text-[11px] hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center justify-between gap-1"
                  >
                    <span className="truncate font-medium">{rec.employee_name || rec.emp_id}</span>
                    <StatusBadge status={rec.status} label={rec.status === 'PENDING_REVIEW' ? 'REV' : rec.status.slice(0, 4)} />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </AppCard>
  );
};

export default AttendanceCalendarGrid;
