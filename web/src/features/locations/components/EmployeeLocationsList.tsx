import React from 'react';
import { MapPin, Navigation } from 'lucide-react';
import type { LiveEmployeeLocationItem } from '@crons/shared';
import { StatusBadge, EmptyState } from '../../../components/ui/AstryxUI';

export interface EmployeeLocationsListProps {
  employees?: ReadonlyArray<LiveEmployeeLocationItem>;
  selectedId?: number | null;
  onSelect: (id: number | null) => void;
}

/**
 * Keyboard-navigable synchronized list serving as the accessible alternative to the live map.
 */
export const EmployeeLocationsList: React.FC<EmployeeLocationsListProps> = ({
  employees = [],
  selectedId = null,
  onSelect,
}) => {
  if (employees.length === 0) {
    return (
      <EmptyState
        icon={<Navigation className="w-8 h-8 text-zinc-400" />}
        title="No tracked field engineers"
        description="Engineers appear here once checked in or transmitting location updates."
      />
    );
  }

  return (
    <div
      role="list"
      aria-label="Tracked engineers synchronized with map"
      className="space-y-2 max-h-[500px] overflow-y-auto custom-scrollbar pr-1"
    >
      {employees.map((emp) => {
        const selected = emp.employee_id === selectedId;
        return (
          <button
            type="button"
            key={emp.employee_id}
            role="listitem"
            aria-pressed={selected}
            onClick={() => onSelect(selected ? null : emp.employee_id)}
            className={`w-full text-left rounded-xl border p-3.5 transition-colors ${
              selected
                ? 'border-[#3E0F8D] bg-[#3E0F8D]/8 dark:border-[#9564DD] dark:bg-[#9564DD]/15'
                : 'border-zinc-200/85 bg-white hover:bg-zinc-50 dark:border-white/10 dark:bg-[#121216] dark:hover:bg-white/[0.04]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-sm text-zinc-950 dark:text-zinc-50 truncate">
                  {emp.employee_name}
                </div>
                <div className="font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                  {emp.emp_id} {emp.team_name ? `• ${emp.team_name}` : ''}
                </div>
              </div>
              <StatusBadge
                status={emp.is_mock ? 'REJECTED' : emp.is_stale ? 'STALE' : 'LIVE'}
                label={emp.is_mock ? 'Mock GPS' : emp.is_stale ? `Stale ${emp.stale_minutes}m` : 'Live'}
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
                {emp.site_name ? `${emp.site_name} (${emp.site_code || ''})` : 'No active site'}
              </span>
              <span className="font-mono text-[11px]">±{Math.round(Number(emp.accuracy_m || 0))}m</span>
            </div>
          </button>
        );
      })}
    </div>
  );
};

export default EmployeeLocationsList;
