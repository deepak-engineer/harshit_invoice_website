import React from 'react';
import { Route, Clock, Compass, X } from 'lucide-react';
import type { EmployeeTrailResponse, LiveEmployeeLocationItem } from '@crons/shared';
import { Button } from '@astryxdesign/core/Button';
import { AppCard, StatusBadge } from '../../../components/ui/AstryxUI';
import type { RouteWithDecodedPoints } from '../api/locationsApi';

function formatDistance(meters: number | undefined): string {
  const m = Number(meters || 0);
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m)} m`;
}

function formatEta(seconds: number | undefined): string {
  const mins = Math.max(1, Math.round(Number(seconds || 0) / 60));
  return `${mins} min`;
}

export interface SelectedEmployeePanelProps {
  employee: LiveEmployeeLocationItem | null;
  trailData: EmployeeTrailResponse | null;
  trailLoading: boolean;
  routeData: RouteWithDecodedPoints | null;
  routeLoading: boolean;
  onClear: () => void;
}

export const SelectedEmployeePanel: React.FC<SelectedEmployeePanelProps> = ({
  employee,
  trailData,
  trailLoading,
  routeData,
  routeLoading,
  onClear,
}) => {
  if (!employee) return null;

  return (
    <AppCard padding={4}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
            {employee.employee_name} ({employee.emp_id})
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">
            GPS ±{Math.round(Number(employee.accuracy_m || 0))}m &bull; Captured{' '}
            <span className="font-mono">{employee.captured_at} UTC</span>
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={<X className="w-4 h-4" aria-hidden="true" />}
          label="Close Detail"
          onClick={onClear}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 p-3 bg-zinc-50/70 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-300 mb-1">
            <Compass className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            Today&apos;s RDP Trail (ε = 10m)
          </div>
          {trailLoading ? (
            <p className="text-xs text-zinc-500">Loading simplified trail...</p>
          ) : trailData ? (
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {trailData.simplified_point_count} points (from {trailData.raw_point_count} raw) &bull;{' '}
              <span className="font-mono">{formatDistance(trailData.total_distance_m)}</span>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">No trail points recorded today.</p>
          )}
        </div>

        <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 p-3 bg-zinc-50/70 dark:bg-white/[0.02]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              <Route className="w-3.5 h-3.5 text-[#3E0F8D] dark:text-[#9564DD]" aria-hidden="true" />
              Route to Assigned Site
            </span>
            {routeData && (
              <StatusBadge
                status={routeData.is_fallback ? 'PENDING_REVIEW' : 'VERIFIED'}
                label={routeData.is_fallback ? 'Haversine Fallback' : routeData.provider.toUpperCase()}
              />
            )}
          </div>
          {routeLoading ? (
            <p className="text-xs text-zinc-500">Computing route...</p>
          ) : employee.site_lat == null || employee.site_lng == null ? (
            <p className="text-xs text-zinc-600 dark:text-zinc-300">Assigned site has no verified coordinates yet.</p>
          ) : routeData ? (
            <div className="flex items-center gap-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <span>{formatDistance(routeData.distance_m)}</span>
              <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 font-mono text-xs">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                ETA {formatEta(routeData.duration_s)}
              </span>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">Route unavailable.</p>
          )}
        </div>
      </div>
    </AppCard>
  );
};

export default SelectedEmployeePanel;
