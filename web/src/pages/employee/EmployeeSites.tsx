import React, { useState, useEffect, useCallback } from 'react';
import { MapPin, Search, CheckCircle, XCircle, Lock, UsersRound } from 'lucide-react';
import type { EmployeeProfile, PaginatedSitesResponse, SiteSummary } from '@crons/shared';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Button } from '@astryxdesign/core/Button';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { PageHeader, AppCard, StatusBadge, LoadingView, EmptyView } from '../../components/ui/AstryxUI';
import { extractApiError, v1Api } from '../../utils/api';
import toast from 'react-hot-toast';
import { INDIAN_STATES } from '../../utils/indianStates';

const STATE_OPTIONS = [
  { value: '', label: 'All States' },
  ...INDIAN_STATES.map((state) => ({ value: state, label: state })),
];

function generateClientKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `claim-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const EmployeeSites: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [searchState, setSearchState] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('free');
  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [profile, setProfile] = useState<EmployeeProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isMutating, setIsMutating] = useState<boolean>(false);

  const fetchProfile = useCallback(async (): Promise<void> => {
    try {
      const res = await v1Api.get<EmployeeProfile>('/me');
      setProfile(res.data);
    } catch {
      // Non-fatal
    }
  }, []);

  const fetchSites = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const res = await v1Api.get<PaginatedSitesResponse>('/me/sites', {
        params: {
          tab: activeTab,
          search: debouncedSearch || undefined,
          state: searchState || undefined,
          per_page: 50,
        },
      });
      setSites(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load sites'));
    } finally {
      setLoading(false);
    }
  }, [activeTab, debouncedSearch, searchState]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    fetchSites();
  }, [fetchSites]);

  const handleClaimSite = async (siteId: number): Promise<void> => {
    setIsMutating(true);
    try {
      const res = await v1Api.post<{ message?: string }>(
        `/me/sites/${siteId}/claim`,
        {},
        { headers: { 'Idempotency-Key': generateClientKey() } },
      );
      toast.success(res.data?.message || 'Site claimed successfully!');
      await Promise.all([fetchSites(), fetchProfile()]);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to claim site.'));
      await fetchSites();
    } finally {
      setIsMutating(false);
    }
  };

  const handleReleaseSite = async (siteId: number): Promise<void> => {
    setIsMutating(true);
    try {
      const res = await v1Api.post<{ message?: string }>(`/me/sites/${siteId}/release`, {});
      toast.success(res.data?.message || 'Site released.');
      await Promise.all([fetchSites(), fetchProfile()]);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to release site.'));
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="space-y-6 w-full">
      <PageHeader
        eyebrow="Site Directory"
        title="Claim & Manage Sites"
        subtitle="Filter by branch code, name, or state across Free, Mine, and Locked sites."
        icon={MapPin}
        actions={
          profile ? (
            <div className="flex items-center gap-2">
              <Badge
                variant="neutral"
                label={`Claimed: ${(profile.sites || []).length}${
                  (profile.max_active_sites ?? 0) > 0 ? ` / ${profile.max_active_sites}` : ''
                }`}
              />
            </div>
          ) : null
        }
      />

      {profile && profile.can_self_pick_sites === false && (
        <Banner
          status="warning"
          title="Self-Pick Sites Disabled"
          description="Your administrator has locked self-picking for your account. Sites shown under Mine were assigned to you directly."
        />
      )}

      <AppCard padding={5} className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <SegmentedControl
            value={activeTab}
            onChange={setActiveTab}
            label="Site availability tabs"
            size="md"
          >
            <SegmentedControlItem value="free" label="Free" />
            <SegmentedControlItem value="mine" label="Mine" />
            <SegmentedControlItem value="locked" label="Locked" />
          </SegmentedControl>

          <div className="flex flex-col sm:flex-row gap-3 flex-1 lg:max-w-xl">
            <div className="flex-1">
              <TextInput
                type="search"
                label="Search sites"
                isLabelHidden
                size="md"
                width="100%"
                startIcon={<Search className="w-4 h-4" />}
                placeholder="Search by branch code or name..."
                value={searchTerm}
                onChange={setSearchTerm}
                hasClear
              />
            </div>
            <div className="w-full sm:w-52 shrink-0">
              <Selector
                label="Filter by State"
                isLabelHidden
                size="md"
                width="100%"
                hasSearch
                value={searchState}
                onChange={setSearchState}
                options={STATE_OPTIONS}
                placeholder="All States"
              />
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {loading ? (
            <LoadingView label="Loading sites..." />
          ) : sites.length > 0 ? (
            sites.map((site) => {
              const isMine = Boolean(site.is_claimed_by_me);
              const isLocked = Boolean(site.is_locked_for_me);

              return (
                <div
                  key={site.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl border transition-all ${
                    isMine
                      ? 'bg-emerald-50/70 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30'
                      : isLocked
                        ? 'bg-zinc-100/70 border-zinc-200/80 dark:bg-white/[0.015] dark:border-white/10'
                        : 'bg-zinc-50/60 border-zinc-200/80 hover:border-zinc-300 dark:bg-white/[0.02] dark:border-white/10'
                  }`}
                >
                  <div className="flex items-start gap-3.5 mb-3 sm:mb-0">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border shrink-0 ${
                        isMine
                          ? 'bg-emerald-100 border-emerald-200 text-emerald-700 dark:bg-emerald-500/20 dark:border-emerald-500/30 dark:text-emerald-300'
                          : isLocked
                            ? 'bg-zinc-200/70 border-zinc-300 text-zinc-500 dark:bg-zinc-800 dark:border-white/10'
                            : 'bg-white border-zinc-200 text-zinc-600 dark:bg-zinc-900 dark:border-white/10 dark:text-zinc-300'
                      }`}
                    >
                      {isLocked ? <Lock className="w-4 h-4" /> : <MapPin className="w-5 h-5" />}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display font-bold text-zinc-950 dark:text-zinc-50">
                          {site.name}
                        </h3>
                        {site.team_name && (
                          <Badge
                            variant="purple"
                            label={`Pool: ${site.team_name}`}
                            icon={<UsersRound className="w-3 h-3" />}
                          />
                        )}
                      </div>
                      <p className="font-mono text-xs font-semibold text-[#3E0F8D] dark:text-[#9564DD] mt-0.5 mb-1">
                        BRANCH: {site.code}
                      </p>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        {site.city ? `${site.city}, ` : ''}
                        {site.state || site.address || 'Address not specified'}
                      </p>
                      {isLocked && site.lock_reason && (
                        <p className="text-xs font-mono text-amber-600 dark:text-amber-400 mt-1">
                          {site.lock_reason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 flex flex-wrap items-center gap-2.5">
                    {isMine ? (
                      <>
                        <StatusBadge
                          status="ACTIVE"
                          label="Claimed by You"
                          icon={<CheckCircle className="w-3.5 h-3.5" />}
                        />
                        <Button
                          variant="destructive"
                          size="sm"
                          label="Release"
                          icon={<XCircle className="w-4 h-4" />}
                          isDisabled={isMutating}
                          onClick={() => handleReleaseSite(site.id)}
                        />
                      </>
                    ) : isLocked ? (
                      <Badge
                        variant="neutral"
                        label="Locked"
                        icon={<Lock className="w-3.5 h-3.5" />}
                      />
                    ) : (
                      <Button
                        variant="primary"
                        size="md"
                        label="Claim Site"
                        isDisabled={isMutating}
                        onClick={() => handleClaimSite(site.id)}
                      />
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <EmptyView
              icon={<MapPin className="w-10 h-10 text-zinc-400" />}
              title={`No ${activeTab} sites found`}
              description="Try changing tabs, clearing filters, or searching another branch code."
            />
          )}
        </div>
      </AppCard>
    </div>
  );
};

export default EmployeeSites;
