import React, { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Banner } from '@astryxdesign/core/Banner';
import type {
  BulkAssignMode,
  BulkAssignSitesPayload,
  BulkAssignSitesResponse,
  BulkAssignTargetType,
  TeamSummary,
} from '@crons/shared';
import toast from 'react-hot-toast';
import { AppModal } from '../../../components/ui/AstryxUI';
import { extractApiError } from '../../../utils/api';
import { bulkAssignSites } from '../api/sitesApi';

type SourceMode = 'selected' | 'codes' | 'filter';

export interface SiteBulkAssignEmployeeOption {
  id: number;
  name: string;
  emp_id: string;
}

export interface SiteBulkAssignModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedIds?: number[];
  employees?: SiteBulkAssignEmployeeOption[];
  teams?: TeamSummary[];
  selectedState?: string;
  debouncedSearch?: string;
  onAssigned: () => void;
}

export const SiteBulkAssignModal: React.FC<SiteBulkAssignModalProps> = ({
  isOpen,
  onClose,
  selectedIds = [],
  employees = [],
  teams = [],
  selectedState = '',
  debouncedSearch = '',
  onAssigned,
}) => {
  const [sourceMode, setSourceMode] = useState<SourceMode>(selectedIds.length > 0 ? 'selected' : 'codes');
  const [pastedCodes, setPastedCodes] = useState<string>('');
  const [targetType, setTargetType] = useState<BulkAssignTargetType>('employee');
  const [employeeId, setEmployeeId] = useState<string>('');
  const [teamId, setTeamId] = useState<string>('');
  const [mode, setMode] = useState<BulkAssignMode>('ASSIGN_IF_FREE');
  const [onlyFreeFilter, setOnlyFreeFilter] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [result, setResult] = useState<BulkAssignSitesResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    if (targetType === 'employee' && !employeeId) {
      toast.error('Select a target employee.');
      return;
    }
    if (targetType === 'team' && !teamId) {
      toast.error('Select a target team.');
      return;
    }

    const payload: BulkAssignSitesPayload = {
      target_type: targetType,
      employee_id: targetType === 'employee' ? Number(employeeId) : null,
      team_id: targetType === 'team' ? Number(teamId) : null,
      mode,
    };

    if (sourceMode === 'selected') {
      if (selectedIds.length === 0) {
        toast.error('Select one or more site checkboxes.');
        return;
      }
      payload.site_ids = selectedIds;
    } else if (sourceMode === 'codes') {
      const codes = pastedCodes.split(/[\r\n,;\t]+/).map((c) => c.trim()).filter(Boolean);
      if (codes.length === 0) {
        toast.error('Paste at least one branch code.');
        return;
      }
      payload.branch_codes = codes;
    } else {
      payload.filter = {
        ...(selectedState ? { state: selectedState } : {}),
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        only_free: onlyFreeFilter,
      };
    }

    setSubmitting(true);
    setResult(null);
    try {
      const res = await bulkAssignSites(payload);
      setResult(res);
      toast.success(`Assigned ${res.assigned} site(s).`);
      onAssigned();
    } catch (err) {
      toast.error(extractApiError(err, 'Bulk assignment failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const empOptions = [
    { value: '', label: '-- Select Employee --' },
    ...employees.map((e) => ({ value: String(e.id), label: `${e.name} (${e.emp_id})` })),
  ];
  const teamOptions = [
    { value: '', label: '-- Select Team --' },
    ...teams.map((t) => ({ value: String(t.id), label: `${t.name} (${t.member_count})` })),
  ];

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title="Bulk Assign Sites"
      subtitle="Chunks <= 200 processed atomically; locked in ascending site order"
      width={560}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Close" onClick={onClose} />
          <Button type="submit" form="site-bulk-assign-form" variant="primary" isLoading={submitting} label="Run Bulk Assign" />
        </div>
      }
    >
      <form id="site-bulk-assign-form" onSubmit={handleSubmit} className="space-y-4">
        <SegmentedControl
          value={sourceMode}
          onChange={(v) => {
            if (v === 'selected' || v === 'codes' || v === 'filter') setSourceMode(v);
          }}
          label="Selection mode"
          size="sm"
        >
          <SegmentedControlItem value="selected" label={`Checked (${selectedIds.length})`} />
          <SegmentedControlItem value="codes" label="Paste Codes" />
          <SegmentedControlItem value="filter" label="Current Filter" />
        </SegmentedControl>

        {sourceMode === 'codes' && (
          <TextArea label="Branch Codes" value={pastedCodes} onChange={setPastedCodes} rows={4} width="100%" placeholder="HDFC-001, HDFC-002" />
        )}

        {sourceMode === 'filter' && (
          <div className="p-3 rounded-xl border border-zinc-200/80 dark:border-white/10 text-xs font-mono space-y-2">
            <div>State: {selectedState || 'All'} • Search: {debouncedSearch || 'None'}</div>
            <CheckboxInput label="Only free (unassigned) sites" value={onlyFreeFilter} onChange={setOnlyFreeFilter} />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Selector
            label="Target Type"
            value={targetType}
            options={[{ value: 'employee', label: 'Employee' }, { value: 'team', label: 'Team Pool' }]}
            onChange={(v) => {
              if (v === 'employee' || v === 'team') setTargetType(v);
            }}
            width="100%"
          />
          <Selector
            label="Mode"
            value={mode}
            options={[{ value: 'ASSIGN_IF_FREE', label: 'ASSIGN_IF_FREE' }, { value: 'REASSIGN', label: 'REASSIGN' }]}
            onChange={(v) => {
              if (v === 'ASSIGN_IF_FREE' || v === 'REASSIGN') setMode(v);
            }}
            width="100%"
          />
        </div>

        {targetType === 'employee' ? (
          <Selector label="Target Engineer" value={employeeId} options={empOptions} onChange={setEmployeeId} hasSearch width="100%" />
        ) : (
          <Selector label="Target Team" value={teamId} options={teamOptions} onChange={setTeamId} hasSearch width="100%" />
        )}

        {result && (
          <Banner
            status="success"
            title={`Assigned ${result.assigned} of ${result.total_matched} across ${result.chunks_processed} chunk(s)`}
            description={`Skipped: ${result.skipped?.length || 0} • Failed: ${result.failed?.length || 0}`}
          />
        )}
      </form>
    </AppModal>
  );
};

export default SiteBulkAssignModal;
