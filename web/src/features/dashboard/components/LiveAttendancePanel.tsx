import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Search, ArrowUpRight } from 'lucide-react';
import type { DashboardLiveAttendanceRow } from '@crons/shared';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { AppCard, StatusBadge, EmptyState } from '../../../components/ui/AstryxUI';

type LiveTab = 'ALL' | 'WORKING' | 'DONE' | 'REVIEW';

function formatUtcToIstTime(utcStr: string | null | undefined): string {
  if (!utcStr) return '--:--';
  const iso = utcStr.includes('T') ? utcStr : `${utcStr.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatDuration(minutes: number | undefined, checkInUtc: string | null | undefined): string {
  let mins = Number(minutes || 0);
  if (mins <= 0 && checkInUtc) {
    const start = new Date(`${checkInUtc.replace(' ', 'T')}Z`);
    if (!Number.isNaN(start.getTime())) {
      mins = Math.max(0, Math.floor((Date.now() - start.getTime()) / 60000));
    }
  }
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export interface LiveAttendancePanelProps {
  rows?: ReadonlyArray<DashboardLiveAttendanceRow>;
}

export const LiveAttendancePanel: React.FC<LiveAttendancePanelProps> = ({ rows = [] }) => {
  const [tab, setTab] = useState<LiveTab>('ALL');
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    const working = rows.filter((r) => r.status === 'OPEN' || r.status === 'WORKING').length;
    const review = rows.filter((r) => r.status === 'PENDING_REVIEW').length;
    const done = rows.filter(
      (r) =>
        r.status === 'PRESENT' ||
        r.status === 'HALF_DAY' ||
        r.status === 'ABSENT' ||
        r.status === 'REJECTED',
    ).length;
    return { all: rows.length, working, done, review };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab === 'WORKING' && r.status !== 'OPEN' && r.status !== 'WORKING') return false;
      if (tab === 'REVIEW' && r.status !== 'PENDING_REVIEW') return false;
      if (
        tab === 'DONE' &&
        (r.status === 'OPEN' || r.status === 'WORKING' || r.status === 'PENDING_REVIEW')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(r.employee_name || '').toLowerCase().includes(q) ||
        String(r.emp_id || '').toLowerCase().includes(q) ||
        String(r.site_name || '').toLowerCase().includes(q)
      );
    });
  }, [rows, tab, search]);

  return (
    <AppCard padding={0} className="overflow-hidden flex flex-col">
      <div className="px-4 py-3.5 border-b border-zinc-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
            Live attendance today
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            Field shifts checked in today (IST)
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          href="/admin/attendance"
          label="Open Attendance"
          endContent={<ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />}
        />
      </div>

      <div className="px-4 py-2.5 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <SegmentedControl
          value={tab}
          onChange={(next) => {
            if (next === 'ALL' || next === 'WORKING' || next === 'DONE' || next === 'REVIEW') {
              setTab(next);
            }
          }}
          label="Filter today attendance"
          size="sm"
        >
          <SegmentedControlItem value="ALL" label={`All (${counts.all})`} />
          <SegmentedControlItem value="WORKING" label={`Working (${counts.working})`} />
          <SegmentedControlItem value="DONE" label={`Done (${counts.done})`} />
          <SegmentedControlItem value="REVIEW" label={`Needs review (${counts.review})`} />
        </SegmentedControl>

        <div className="w-full sm:w-56">
          <TextInput
            type="search"
            label="Search live attendance"
            isLabelHidden
            size="sm"
            width="100%"
            value={search}
            onChange={setSearch}
            startIcon={<Search className="w-3.5 h-3.5" aria-hidden="true" />}
            placeholder="Employee or site..."
            hasClear
          />
        </div>
      </div>

      <div className="max-h-[340px] overflow-y-auto overflow-x-auto custom-scrollbar">
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No matching attendance entries"
              description={
                rows.length === 0
                  ? 'No employees have checked in yet today.'
                  : 'Adjust filters or clear search.'
              }
            />
          </div>
        ) : (
          <table className="w-full text-left border-collapse" aria-label="Live attendance today">
            <thead>
              <tr className="border-b border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                <th scope="col" className="py-2.5 px-4">Employee</th>
                <th scope="col" className="py-2.5 px-3">Site</th>
                <th scope="col" className="py-2.5 px-3">In</th>
                <th scope="col" className="py-2.5 px-3 hidden sm:table-cell">Duration</th>
                <th scope="col" className="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
              {filtered.map((rec) => (
                <tr key={rec.id} className="hover:bg-zinc-50 dark:hover:bg-white/[0.03]">
                  <td className="py-2.5 px-4 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    <div>{rec.employee_name}</div>
                    <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {rec.emp_id}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-xs text-zinc-700 dark:text-zinc-300 max-w-[160px] truncate">
                    {rec.site_name || 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                    {formatUtcToIstTime(rec.check_in_time)}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs text-zinc-600 dark:text-zinc-300 hidden sm:table-cell whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      {formatDuration(rec.working_minutes, rec.check_in_time)}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {rec.status === 'PENDING_REVIEW' ? (
                      <Link to="/admin/attendance?tab=review">
                        <StatusBadge status={rec.status} label="Needs review" />
                      </Link>
                    ) : (
                      <StatusBadge
                        status={rec.status}
                        label={rec.status === 'OPEN' ? 'Checked in' : rec.status}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AppCard>
  );
};

export default LiveAttendancePanel;
