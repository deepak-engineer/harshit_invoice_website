import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  toIstDate,
  type EmployeeTrailResponse,
  type LiveEmployeeLocationItem,
  type LiveLocationsResponse,
  type SiteSummary,
  type TeamSummary,
} from '@crons/shared';
import { useTabVisible } from '../../../hooks/useTabVisible';
import {
  fetchLiveLocationsWithEtag,
  fetchMapSites,
  fetchTeamsForLocations,
  fetchEmployeeTrail,
  fetchRouteToSite,
  type RouteWithDecodedPoints,
} from '../api/locationsApi';

export function useLocationsPage() {
  const isVisible = useTabVisible();
  const [teamId, setTeamId] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState<number | null>(null);

  const etagRef = useRef<string | null>(null);
  const snapshotRef = useRef<LiveLocationsResponse>({
    server_time: '',
    total: 0,
    live_count: 0,
    stale_count: 0,
    employees: [],
  });

  const liveQuery = useQuery<LiveLocationsResponse>({
    queryKey: ['adminLocationsLive', teamId, stateFilter, statusFilter],
    queryFn: async (): Promise<LiveLocationsResponse> => {
      const res = await fetchLiveLocationsWithEtag({
        teamId,
        state: stateFilter,
        status: statusFilter,
        etag: etagRef.current,
      });
      if (res.etag) etagRef.current = res.etag;
      if (!res.notModified && res.data) {
        snapshotRef.current = res.data;
      }
      return snapshotRef.current;
    },
    refetchInterval: isVisible ? 15_000 : false,
    refetchIntervalInBackground: false,
  });

  const sitesQuery = useQuery<SiteSummary[]>({
    queryKey: ['locationsMapSites'],
    queryFn: fetchMapSites,
    staleTime: 60_000,
  });

  const teamsQuery = useQuery<TeamSummary[]>({
    queryKey: ['locationsMapTeams'],
    queryFn: fetchTeamsForLocations,
    staleTime: 60_000,
  });

  const allEmployees = useMemo<LiveEmployeeLocationItem[]>(
    () => liveQuery.data?.employees ?? [],
    [liveQuery.data],
  );
  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allEmployees;
    return allEmployees.filter(
      (e) =>
        String(e.employee_name || '').toLowerCase().includes(q) ||
        String(e.emp_id || '').toLowerCase().includes(q) ||
        String(e.site_name || '').toLowerCase().includes(q),
    );
  }, [allEmployees, search]);

  const selectedEmployee = useMemo(
    () => allEmployees.find((e) => e.employee_id === selectedEmpId) ?? null,
    [allEmployees, selectedEmpId],
  );

  const todayIst = toIstDate(new Date());
  const trailQuery = useQuery<EmployeeTrailResponse>({
    queryKey: ['employeeLocationTrail', selectedEmpId, todayIst],
    queryFn: () => {
      if (selectedEmpId === null) {
        throw new Error('No employee selected');
      }
      return fetchEmployeeTrail(selectedEmpId, todayIst);
    },
    enabled: selectedEmpId !== null,
  });

  const hasAssignedSiteCoords =
    selectedEmployee !== null &&
    selectedEmployee.site_lat != null &&
    selectedEmployee.site_lng != null;

  const routeQuery = useQuery<RouteWithDecodedPoints>({
    queryKey: [
      'employeeSiteRoute',
      selectedEmployee?.employee_id,
      selectedEmployee?.lat,
      selectedEmployee?.lng,
      selectedEmployee?.site_lat,
      selectedEmployee?.site_lng,
    ],
    queryFn: () => {
      if (
        !selectedEmployee ||
        selectedEmployee.site_lat == null ||
        selectedEmployee.site_lng == null
      ) {
        throw new Error('Selected employee or site coordinates missing');
      }
      return fetchRouteToSite(
        selectedEmployee.lat,
        selectedEmployee.lng,
        selectedEmployee.site_lat,
        selectedEmployee.site_lng,
      );
    },
    enabled: Boolean(hasAssignedSiteCoords),
  });

  const resetFilters = (): void => {
    etagRef.current = null;
    setTeamId('');
    setStateFilter('');
    setStatusFilter('ALL');
    setSearch('');
  };

  return {
    teamId,
    setTeamId,
    stateFilter,
    setStateFilter,
    statusFilter,
    setStatusFilter,
    search,
    setSearch,
    resetFilters,
    selectedEmpId,
    setSelectedEmpId,
    selectedEmployee,
    liveData: liveQuery.data,
    employees: filteredEmployees,
    sites: sitesQuery.data ?? [],
    teams: teamsQuery.data ?? [],
    trailData: trailQuery.data ?? null,
    trailLoading: trailQuery.isLoading,
    routeData: routeQuery.data ?? null,
    routeLoading: routeQuery.isLoading,
    isLoading: liveQuery.isLoading,
    isFetching: liveQuery.isFetching,
    isError: liveQuery.isError,
    error: liveQuery.error,
    dataUpdatedAt: liveQuery.dataUpdatedAt,
    refetchLive: liveQuery.refetch,
  };
}
