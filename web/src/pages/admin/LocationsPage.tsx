import React from 'react';
import { Compass, RefreshCw } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import {
  PageHeader,
  FilterBar,
  ErrorState,
  SkeletonCardGrid,
  SkeletonTable,
} from '../../components/ui/AstryxUI';
import { MapView } from '../../components/ui/MapView';
import { extractApiError } from '../../utils/api';
import { INDIAN_STATES } from '../../utils/indianStates';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useLocationsPage } from '../../features/locations/hooks/useLocationsPage';
import { EmployeeLocationsList } from '../../features/locations/components/EmployeeLocationsList';
import { SelectedEmployeePanel } from '../../features/locations/components/SelectedEmployeePanel';

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'LIVE', label: 'Live (<=10m)' },
  { value: 'STALE', label: 'Stale (>10m)' },
  { value: 'OPEN', label: 'Open Shifts Only' },
];

const LocationsPage: React.FC = () => {
  const appConfig = useAppConfig();
  const loc = useLocationsPage();

  const teamOptions = [
    { value: '', label: 'All Teams' },
    ...loc.teams.map((t) => ({ value: String(t.id), label: t.name })),
  ];
  const stateOptions = [
    { value: '', label: 'All States' },
    ...INDIAN_STATES.map((s) => ({ value: s, label: s })),
  ];

  const updatedLabel = loc.dataUpdatedAt
    ? new Date(loc.dataUpdatedAt).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '--:--';

  if (loc.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonCardGrid count={2} />
        <SkeletonTable rows={5} columns={4} />
      </div>
    );
  }

  if (loc.isError) {
    return (
      <ErrorState
        title="Unable to load live field locations"
        message={extractApiError(loc.error)}
        onRetry={() => loc.refetchLive()}
      />
    );
  }

  return (
    <div className="space-y-4 w-full">
      <PageHeader
        eyebrow="Overview"
        title="Field Locations & Trails"
        subtitle={
          <span aria-live="polite">
            Updated {updatedLabel} IST &bull; ETag polling every 15s (paused when hidden)
          </span>
        }
        icon={Compass}
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className={`w-4 h-4 ${loc.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />}
            label={loc.isFetching ? 'Syncing...' : 'Refresh Map'}
            onClick={() => loc.refetchLive()}
          />
        }
      />

      <FilterBar
        searchValue={loc.search}
        onSearchChange={loc.setSearch}
        searchPlaceholder="Search engineer, Emp ID, or site..."
        searchLabel="Search tracked engineers"
        hasActiveFilters={Boolean(loc.teamId || loc.stateFilter || loc.statusFilter !== 'ALL' || loc.search)}
        onReset={loc.resetFilters}
      >
        <div className="w-full sm:w-44">
          <Selector label="Team" isLabelHidden value={loc.teamId} options={teamOptions} onChange={(v) => loc.setTeamId(v || '')} width="100%" />
        </div>
        <div className="w-full sm:w-44">
          <Selector label="State" isLabelHidden value={loc.stateFilter} options={stateOptions} onChange={(v) => loc.setStateFilter(v || '')} hasSearch width="100%" />
        </div>
        <div className="w-full sm:w-44">
          <Selector label="Live status" isLabelHidden value={loc.statusFilter} options={STATUS_OPTIONS} onChange={(v) => loc.setStatusFilter(v || 'ALL')} width="100%" />
        </div>
      </FilterBar>

      <SelectedEmployeePanel
        employee={loc.selectedEmployee}
        trailData={loc.trailData}
        trailLoading={loc.trailLoading}
        routeData={loc.routeData}
        routeLoading={loc.routeLoading}
        onClear={() => loc.setSelectedEmpId(null)}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8">
          <MapView
            tileUrl={appConfig.data?.map_tile_url || ''}
            tileAttribution={appConfig.data?.map_attribution || ''}
            heightClass="h-[500px]"
            employees={loc.employees}
            sites={loc.sites}
            selectedEmployeeId={loc.selectedEmpId}
            onSelectEmployee={(emp) => loc.setSelectedEmpId(emp.employee_id)}
            trailPoints={loc.trailData?.points || []}
            routePoints={loc.routeData?.decodedPoints || []}
            center={
              loc.selectedEmployee
                ? [Number(loc.selectedEmployee.lat), Number(loc.selectedEmployee.lng)]
                : null
            }
            zoom={14}
            ariaLabel="Clustered live employee positions, site geofences, and movement trails"
          />
        </div>

        <div className="xl:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Engineers ({loc.employees.length})
            </h2>
            <span className="font-mono text-xs text-zinc-600 dark:text-zinc-300">
              {loc.liveData?.live_count || 0} live &bull; {loc.liveData?.stale_count || 0} stale
            </span>
          </div>
          <EmployeeLocationsList
            employees={loc.employees}
            selectedId={loc.selectedEmpId}
            onSelect={loc.setSelectedEmpId}
          />
        </div>
      </div>
    </div>
  );
};

export default LocationsPage;
