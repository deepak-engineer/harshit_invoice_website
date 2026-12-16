import React from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  Wallet,
  AlertTriangle,
  LayoutDashboard,
  RefreshCw,
  Compass,
  Plus,
  ArrowUpRight,
} from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { formatINR } from '@crons/shared';
import {
  PageHeader,
  StatCard,
  AppCard,
  StatusBadge,
  ErrorState,
  SkeletonCardGrid,
  SkeletonTable,
} from '../../components/ui/AstryxUI';
import { useDashboardOverview } from '../../features/dashboard/hooks/useDashboardOverview';
import { NeedsAttentionCard } from '../../features/dashboard/components/NeedsAttentionCard';
import { LiveAttendancePanel } from '../../features/dashboard/components/LiveAttendancePanel';

function formatHhMmIst(isoString) {
  if (!isoString) return '--:--';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

const AdminDashboard = () => {
  const { data, isLoading, isFetching, isError, error, refetch, dataUpdatedAt } = useDashboardOverview();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonCardGrid count={4} />
        <SkeletonTable rows={6} columns={5} />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Failed to load Executive Dashboard"
        message={error?.response?.data?.error?.message || error?.message || 'Unable to fetch dashboard summary.'}
        onRetry={() => refetch()}
      />
    );
  }

  const updatedLabel = dataUpdatedAt
    ? new Date(dataUpdatedAt).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : formatHhMmIst(data?.as_of);

  const attentionCount = Number(data?.needs_attention?.total_count || 0);
  const locSnap = data?.locations_snapshot || { tracked_count: 0, live_count: 0, stale_count: 0 };

  return (
    <div className="space-y-4 w-full">
      <PageHeader
        eyebrow="Overview"
        title="Operations Dashboard"
        subtitle={
          <span aria-live="polite">
            Updated {updatedLabel} IST • Auto-refresh every 60s while active
          </span>
        }
        icon={LayoutDashboard}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />}
              label={isFetching ? 'Syncing...' : 'Refresh'}
              isDisabled={isFetching}
              onClick={() => refetch()}
            />
            <Button
              variant="primary"
              size="sm"
              href="/admin/invoice/new"
              icon={<Plus className="w-4 h-4" aria-hidden="true" />}
              label="New Invoice"
            />
          </>
        }
      />

      {/* 4 Essential KPI StatCards visible cleanly above the fold at 1366x768 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <StatCard
          label="Present today"
          value={`${data?.present_today ?? 0} / ${data?.active_employees ?? 0}`}
          subvalue="Active workforce checked in"
          icon={Users}
          hint={data?.today_ist}
        />
        <StatCard
          label="Checked in now"
          value={data?.checked_in_now ?? 0}
          subvalue="Open shifts in progress"
          icon={UserCheck}
          hint="LIVE SHIFTS"
          to="/admin/locations"
        />
        <StatCard
          label="Payroll accrued this month"
          value={formatINR(data?.payroll_accrued_month_paise ?? 0)}
          subvalue={`As of ${formatHhMmIst(data?.payroll_as_of)} IST`}
          icon={Wallet}
          hint={data?.month}
          to="/admin/payroll"
        />
        <StatCard
          label="Needs attention"
          value={attentionCount}
          subvalue={attentionCount > 0 ? 'Action items waiting' : 'Operations clear'}
          icon={AlertTriangle}
          hint={attentionCount > 0 ? 'REVIEW' : 'CLEAR'}
          to="/admin/attendance?tab=review"
        />
      </div>

      {/* Main Split: Live Attendance Left (8 cols) + Needs Attention & Map Preview Right (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8">
          <LiveAttendancePanel rows={data?.live_attendance || []} />
        </div>

        <div className="xl:col-span-4 space-y-4">
          <NeedsAttentionCard needsAttention={data?.needs_attention} />

          <AppCard padding={4}>
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#3E0F8D] dark:text-[#9564DD]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
                  Live Field Map
                </h2>
              </div>
              <Link
                to="/admin/locations"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#3E0F8D] dark:text-[#E4DA72] hover:underline"
              >
                Open Locations <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.03] px-3.5 py-2.5 text-xs">
              <div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {locSnap.tracked_count} tracked engineer(s)
                </div>
                <div className="text-zinc-600 dark:text-zinc-300 mt-0.5">
                  {locSnap.live_count} active &bull; {locSnap.stale_count} stale (&gt;10m)
                </div>
              </div>
              <StatusBadge
                status={locSnap.live_count > 0 ? 'LIVE' : 'LOCKED'}
                label={locSnap.live_count > 0 ? 'Active' : 'Idle'}
              />
            </div>
          </AppCard>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
