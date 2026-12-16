import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit2, MapPin, Trash2, Upload, UserCheck, CheckCircle2, Compass } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import toast from 'react-hot-toast';
import {
  PageHeader,
  AppCard,
  DataTable,
  FilterBar,
  BulkActionBar,
  StatusBadge,
  ConfirmDialog,
  ErrorState,
} from '../../components/ui/AstryxUI';
import api, { v1Api } from '../../utils/api';
import { INDIAN_STATES } from '../../utils/indianStates';
import { bulkVerifySitePins } from '../../features/sites/api/sitesApi';
import { VerifyLocationModal } from '../../features/sites/components/VerifyLocationModal';
import { SiteBulkAssignModal } from '../../features/sites/components/SiteBulkAssignModal';
import { SiteFormModal } from '../../features/sites/components/SiteFormModal';
import { SiteBulkImportModal } from '../../features/sites/components/SiteBulkImportModal';

const SiteManagement = () => {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [locFilter, setLocFilter] = useState(() => searchParams.get('location_status') || 'ALL');
  const [onlyFree, setOnlyFree] = useState(() => searchParams.get('only_free') === 'true');
  const [selectedIds, setSelectedIds] = useState([]);
  const [maxSitesInput, setMaxSitesInput] = useState('0');
  const [savingCap, setSavingCap] = useState(false);

  const [editModal, setEditModal] = useState({ open: false, site: null });
  const [verifySite, setVerifySite] = useState(null);
  const [bulkAssignOpen, setBulkAssignOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (searchParams.get('location_status')) setLocFilter(searchParams.get('location_status'));
    if (searchParams.get('only_free') === 'true') setOnlyFree(true);
  }, [searchParams]);

  const metaQuery = useQuery({
    queryKey: ['sitesAdminMeta', search, stateFilter, onlyFree],
    queryFn: async () => {
      const [sitesRes, empRes, teamRes, capRes] = await Promise.all([
        v1Api.get('/admin/sites', { params: { per_page: 200, search: search || undefined, state: stateFilter || undefined, only_free: onlyFree ? 'true' : undefined } }),
        api.get('/admin/employees'),
        v1Api.get('/teams'),
        v1Api.get('/admin/settings/site-picking'),
      ]);
      setMaxSitesInput(String(capRes.data?.max_active_sites_per_employee ?? 0));
      return {
        sites: Array.isArray(sitesRes.data?.data) ? sitesRes.data.data : [],
        employees: Array.isArray(empRes.data) ? empRes.data : [],
        teams: Array.isArray(teamRes.data?.data) ? teamRes.data.data : [],
      };
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['sitesAdminMeta'] });

  const filteredSites = useMemo(() => {
    const list = metaQuery.data?.sites || [];
    if (locFilter === 'ALL') return list;
    return list.filter((s) => String(s.location_status || 'UNVERIFIED').toUpperCase() === locFilter);
  }, [metaQuery.data, locFilter]);

  const handleBulkVerify = async () => {
    try {
      const res = await bulkVerifySitePins(selectedIds);
      toast.success(`Verified ${res.verified} site(s) (${res.skipped?.length || 0} skipped missing coordinates).`);
      setSelectedIds([]);
      refresh();
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Bulk verify failed');
    }
  };

  const handleSaveCap = async () => {
    const parsed = Number.parseInt(maxSitesInput, 10);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 5000) {
      toast.error('Enter 0 (unlimited) or integer <= 5000');
      return;
    }
    setSavingCap(true);
    try {
      await v1Api.put('/admin/settings/site-picking', { max_active_sites_per_employee: parsed });
      toast.success('Site-picking limit updated.');
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed');
    } finally {
      setSavingCap(false);
    }
  };

  const confirmDelete = async () => {
    try {
      await v1Api.delete(`/admin/sites/${deleteTarget.id}`);
      toast.success('Site deleted.');
      setDeleteTarget(null);
      refresh();
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Delete failed');
    }
  };

  const columns = [
    { key: 'name', header: 'Site Name', render: (s) => <span className="font-semibold">{s.name}</span> },
    { key: 'code', header: 'Code', cellClass: 'font-mono text-xs' },
    { key: 'state', header: 'State', render: (s) => s.state || '—' },
    { key: 'location', header: 'Geofence Pin', render: (s) => <StatusBadge status={s.location_status || 'UNVERIFIED'} label={s.location_status === 'VERIFIED' ? `Verified (${s.geofence_radius || 150}m)` : 'Unverified'} /> },
    { key: 'assignment', header: 'Assignment', render: (s) => <StatusBadge status={s.claimed_by_name ? 'ACTIVE' : 'OPEN'} label={s.claimed_by_name ? s.claimed_by_name : s.team_name ? `Pool: ${s.team_name}` : 'Free'} /> },
    {
      key: 'actions',
      header: 'Actions',
      headerClass: 'text-right',
      cellClass: 'text-right whitespace-nowrap',
      render: (s) => (
        <div className="inline-flex items-center gap-1">
          <Button size="sm" variant="secondary" icon={<Compass className="w-3.5 h-3.5" aria-hidden="true" />} label="Verify Pin" onClick={() => setVerifySite(s)} />
          <IconButton variant="ghost" size="sm" label={`Edit ${s.name}`} icon={<Edit2 className="w-4 h-4" />} onClick={() => setEditModal({ open: true, site: s })} />
          <IconButton variant="destructive" size="sm" label={`Delete ${s.name}`} icon={<Trash2 className="w-4 h-4" />} onClick={() => setDeleteTarget(s)} />
        </div>
      ),
    },
  ];

  if (metaQuery.isError) return <ErrorState title="Unable to load sites" message={metaQuery.error?.message} onRetry={refresh} />;

  return (
    <div className="space-y-4 w-full">
      <PageHeader
        eyebrow="Sites // Geofence & Bulk Pools"
        title="Sites"
        subtitle="Verify geofence pins, run Nominatim geocoding, bulk-assign teams/engineers, and control self-pick caps."
        icon={MapPin}
        actions={
          <>
            <Button variant="secondary" size="sm" icon={<UserCheck className="w-4 h-4" aria-hidden="true" />} label="Bulk Assign" onClick={() => setBulkAssignOpen(true)} />
            <Button variant="secondary" size="sm" icon={<Upload className="w-4 h-4" aria-hidden="true" />} label="Paste Import" onClick={() => setBulkImportOpen(true)} />
            <Button variant="primary" size="sm" icon={<Plus className="w-4 h-4" aria-hidden="true" />} label="Add Site" onClick={() => setEditModal({ open: true, site: null })} />
          </>
        }
      />

      <AppCard padding={3}>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span><strong>Max Active Sites / Employee:</strong> <span className="text-xs text-zinc-500">0 = unlimited</span></span>
          <div className="flex items-center gap-2">
            <input type="number" aria-label="Max active sites per employee" min="0" max="5000" value={maxSitesInput} onChange={(e) => setMaxSitesInput(e.target.value)} className="w-24 h-8 px-2.5 rounded-lg border border-zinc-300 dark:border-white/20 text-xs font-mono" />
            <Button size="sm" variant="secondary" isLoading={savingCap} label="Save Cap" onClick={handleSaveCap} />
          </div>
        </div>
      </AppCard>

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search branch code or name..."
        searchLabel="Search sites"
        hasActiveFilters={Boolean(search || stateFilter || locFilter !== 'ALL' || onlyFree)}
        onReset={() => { setSearch(''); setStateFilter(''); setLocFilter('ALL'); setOnlyFree(false); }}
      >
        <div className="w-full sm:w-44">
          <Selector label="State" isLabelHidden value={stateFilter} options={[{ value: '', label: 'All States' }, ...INDIAN_STATES.map((s) => ({ value: s, label: s }))]} onChange={(v) => setStateFilter(v || '')} hasSearch width="100%" />
        </div>
        <div className="w-full sm:w-44">
          <Selector label="Location verification" isLabelHidden value={locFilter} options={[{ value: 'ALL', label: 'All Geofences' }, { value: 'UNVERIFIED', label: 'Unverified Only' }, { value: 'VERIFIED', label: 'Verified Only' }]} onChange={(v) => setLocFilter(v || 'ALL')} width="100%" />
        </div>
        <CheckboxInput label="Unassigned only" value={onlyFree} onChange={setOnlyFree} />
      </FilterBar>

      <BulkActionBar selectedCount={selectedIds.length} onClear={() => setSelectedIds([])}>
        <Button size="sm" variant="secondary" icon={<CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />} label="Bulk Verify Pins" onClick={handleBulkVerify} />
        <Button size="sm" variant="primary" icon={<UserCheck className="w-3.5 h-3.5" aria-hidden="true" />} label="Bulk Assign Selected" onClick={() => setBulkAssignOpen(true)} />
      </BulkActionBar>

      <DataTable
        caption="Sites directory and geofences"
        columns={columns}
        rows={filteredSites}
        loading={metaQuery.isLoading}
        selectable
        selectedIds={selectedIds}
        onToggleRow={(id, checked) => setSelectedIds((p) => (checked ? [...new Set([...p, id])] : p.filter((x) => x !== id)))}
        onToggleAll={(checked, all) => setSelectedIds(checked ? all : [])}
      />

      <VerifyLocationModal site={verifySite} onClose={() => setVerifySite(null)} onVerified={(closeAfter) => { refresh(); if (closeAfter) setVerifySite(null); }} />
      <SiteBulkAssignModal isOpen={bulkAssignOpen} onClose={() => setBulkAssignOpen(false)} selectedIds={selectedIds} employees={metaQuery.data?.employees || []} teams={metaQuery.data?.teams || []} selectedState={stateFilter} debouncedSearch={search} onAssigned={refresh} />
      <SiteFormModal isOpen={editModal.open} site={editModal.site} teams={metaQuery.data?.teams || []} onClose={() => setEditModal({ open: false, site: null })} onSaved={refresh} />
      <SiteBulkImportModal isOpen={bulkImportOpen} onClose={() => setBulkImportOpen(false)} onImported={refresh} />
      <ConfirmDialog isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={confirmDelete} title={`Delete ${deleteTarget?.name}?`} message="Active engineer claims on this site will be released immediately." confirmLabel="Delete Site" />
    </div>
  );
};

export default SiteManagement;
