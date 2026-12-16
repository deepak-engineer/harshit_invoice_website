import React, { useState, useEffect, useCallback } from 'react';
import { z } from 'zod';
import {
  UsersRound,
  Plus,
  Edit2,
  Trash2,
  UserPlus,
  UserMinus,
  MapPin,
  Clock,
  Wallet,
  Crown,
} from 'lucide-react';
import type { TeamDetail, TeamSummary } from '@crons/shared';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import {
  PageHeader,
  AppCard,
  StatusBadge,
  AppModal,
  LoadingView,
  EmptyView,
} from '../../components/ui/AstryxUI';
import api, { extractApiError, v1Api } from '../../utils/api';
import { INDIAN_STATES } from '../../utils/indianStates';
import { formatINR, getCurrentIstMonth } from '@crons/shared';
import toast from 'react-hot-toast';

const LegacyEmployeeOptionSchema = z.object({
  id: z.coerce.number().int(),
  emp_id: z.string().default(''),
  name: z.string().default(''),
  state: z.string().nullable().optional(),
  status: z.string().default('ACTIVE'),
});

type EmployeeOption = z.infer<typeof LegacyEmployeeOptionSchema>;
type DetailTab = 'members' | 'sites' | 'attendance' | 'payroll';

interface TeamFormModalState {
  isOpen: boolean;
  editId: number | null;
  name: string;
  lead_employee_id: string;
  state: string;
  saving: boolean;
}

interface AddMembersModalState {
  isOpen: boolean;
  chosenIds: number[];
  search: string;
  saving: boolean;
}

const TeamManagement: React.FC = () => {
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);
  const [teamDetail, setTeamDetail] = useState<TeamDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('members');
  const [payrollMonth, setPayrollMonth] = useState<string>(() => getCurrentIstMonth());

  const [formModal, setFormModal] = useState<TeamFormModalState>({
    isOpen: false,
    editId: null,
    name: '',
    lead_employee_id: '',
    state: '',
    saving: false,
  });

  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [addMembersModal, setAddMembersModal] = useState<AddMembersModalState>({
    isOpen: false,
    chosenIds: [],
    search: '',
    saving: false,
  });

  const loadTeamsAndEmployees = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const [tRes, eRes] = await Promise.all([
        v1Api.get<{ data?: TeamSummary[] }>('/teams'),
        api.get<unknown>('/admin/employees'),
      ]);
      const list = Array.isArray(tRes.data?.data) ? tRes.data.data : [];
      const parsedEmps = z.array(LegacyEmployeeOptionSchema).safeParse(eRes.data);
      setTeams(list);
      setEmployees(parsedEmps.success ? parsedEmps.data : []);
      const firstTeam = list[0];
      if (firstTeam && !selectedTeamId) {
        setSelectedTeamId(firstTeam.id);
      }
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load teams.'));
    } finally {
      setLoading(false);
    }
  }, [selectedTeamId]);

  const loadTeamDetail = useCallback(async (teamId: number | null, month: string): Promise<void> => {
    if (!teamId) {
      setTeamDetail(null);
      return;
    }
    setDetailLoading(true);
    try {
      const res = await v1Api.get<TeamDetail>(`/teams/${teamId}`, { params: { month } });
      setTeamDetail(res.data);
      setSelectedMemberIds([]);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load team details.'));
      setTeamDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTeamsAndEmployees();
  }, [loadTeamsAndEmployees]);

  useEffect(() => {
    if (selectedTeamId) {
      loadTeamDetail(selectedTeamId, payrollMonth);
    }
  }, [selectedTeamId, payrollMonth, loadTeamDetail]);

  const openCreateTeam = (): void => {
    setFormModal({
      isOpen: true,
      editId: null,
      name: '',
      lead_employee_id: '',
      state: '',
      saving: false,
    });
  };

  const openEditTeam = (team: TeamSummary): void => {
    setFormModal({
      isOpen: true,
      editId: team.id,
      name: team.name || '',
      lead_employee_id: team.lead_employee_id ? String(team.lead_employee_id) : '',
      state: team.state || '',
      saving: false,
    });
  };

  const handleSaveTeam = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    if (!formModal.name || formModal.name.trim().length < 2) {
      toast.error('Team name must be at least 2 characters.');
      return;
    }
    setFormModal((p) => ({ ...p, saving: true }));
    const payload = {
      name: formModal.name.trim(),
      lead_employee_id: formModal.lead_employee_id ? Number(formModal.lead_employee_id) : null,
      state: formModal.state || null,
    };

    try {
      let targetId = formModal.editId;
      if (formModal.editId) {
        await v1Api.put(`/teams/${formModal.editId}`, payload);
        toast.success('Team updated.');
      } else {
        const res = await v1Api.post<{ id?: number }>('/teams', payload);
        targetId = res.data?.id ?? targetId;
        toast.success('Team created.');
      }
      setFormModal((p) => ({ ...p, isOpen: false, saving: false }));
      await loadTeamsAndEmployees();
      if (targetId) {
        setSelectedTeamId(targetId);
        await loadTeamDetail(targetId, payrollMonth);
      }
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to save team.'));
      setFormModal((p) => ({ ...p, saving: false }));
    }
  };

  const handleDeleteTeam = async (team: TeamSummary): Promise<void> => {
    if (!window.confirm(`Delete team "${team.name}"? Members and reserved sites will become unassigned.`)) {
      return;
    }
    try {
      await v1Api.delete(`/teams/${team.id}`);
      toast.success('Team deleted.');
      if (selectedTeamId === team.id) {
        setSelectedTeamId(null);
        setTeamDetail(null);
      }
      await loadTeamsAndEmployees();
    } catch (err) {
      toast.error(extractApiError(err, 'Delete failed.'));
    }
  };

  const handleBulkRemoveMembers = async (): Promise<void> => {
    if (!selectedTeamId || selectedMemberIds.length === 0) return;
    try {
      const res = await v1Api.post<TeamDetail>(`/teams/${selectedTeamId}/members`, {
        action: 'REMOVE',
        employee_ids: selectedMemberIds,
      });
      setTeamDetail(res.data);
      setSelectedMemberIds([]);
      toast.success('Selected members removed from team.');
      await loadTeamsAndEmployees();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to remove members.'));
    }
  };

  const handleBulkAddMembers = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    if (!selectedTeamId || addMembersModal.chosenIds.length === 0) {
      toast.error('Select at least one employee.');
      return;
    }
    setAddMembersModal((p) => ({ ...p, saving: true }));
    try {
      const res = await v1Api.post<TeamDetail>(`/teams/${selectedTeamId}/members`, {
        action: 'ADD',
        employee_ids: addMembersModal.chosenIds,
      });
      setTeamDetail(res.data);
      setAddMembersModal({ isOpen: false, chosenIds: [], search: '', saving: false });
      toast.success('Members assigned to team.');
      await loadTeamsAndEmployees();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to add members.'));
      setAddMembersModal((p) => ({ ...p, saving: false }));
    }
  };

  const leadOptions = [
    { value: '', label: '-- No Team Lead --' },
    ...employees.map((e) => ({
      value: String(e.id),
      label: `${e.name} (${e.emp_id})`,
    })),
  ];

  const stateOptions = [
    { value: '', label: '-- All / Any State --' },
    ...INDIAN_STATES.map((s) => ({ value: s, label: s })),
  ];

  const candidateMembers = employees.filter((e) => {
    const alreadyInTeam = (teamDetail?.members || []).some((m) => m.id === e.id);
    if (alreadyInTeam) return false;
    if (!addMembersModal.search.trim()) return true;
    const q = addMembersModal.search.toLowerCase();
    return (
      String(e.name || '').toLowerCase().includes(q) ||
      String(e.emp_id || '').toLowerCase().includes(q)
    );
  });

  if (loading && teams.length === 0) {
    return <LoadingView label="Loading teams..." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Field Operations Teams"
        title="Teams Management"
        subtitle="Organize engineers under team leads, reserve site pools, and inspect team attendance & payroll."
        icon={UsersRound}
        actions={
          <Button
            variant="primary"
            size="md"
            icon={<Plus className="w-4 h-4" />}
            label="Create Team"
            onClick={openCreateTeam}
          />
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-3">
          {teams.length === 0 ? (
            <AppCard padding={6}>
              <EmptyView
                icon={<UsersRound className="w-8 h-8 text-zinc-400" />}
                title="No teams created"
                description="Create your first team to group engineers and reserve site pools."
              />
            </AppCard>
          ) : (
            teams.map((team) => {
              const isSelected = team.id === selectedTeamId;
              return (
                <div
                  key={team.id}
                  onClick={() => setSelectedTeamId(team.id)}
                  className={`cursor-pointer rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? 'border-[#3E0F8D] bg-[#3E0F8D]/5 dark:border-[#9564DD] dark:bg-[#9564DD]/10 shadow-card'
                      : 'border-zinc-200/85 bg-white dark:border-white/10 dark:bg-[#121216] hover:border-zinc-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base text-zinc-950 dark:text-zinc-50 truncate">
                        {team.name}
                      </h3>
                      <p className="text-xs text-zinc-500 mt-0.5 flex items-center gap-1">
                        <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="truncate">
                          {team.lead_employee_name || 'No lead assigned'}
                        </span>
                      </p>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <IconButton
                        variant="ghost"
                        size="sm"
                        label="Edit team"
                        icon={<Edit2 className="w-3.5 h-3.5" />}
                        onClick={() => openEditTeam(team)}
                      />
                      <IconButton
                        variant="destructive"
                        size="sm"
                        label="Delete team"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => handleDeleteTeam(team)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-zinc-200/70 dark:border-white/10 text-center font-mono text-[11px]">
                    <div>
                      <div className="text-zinc-400">MEMBERS</div>
                      <div className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                        {team.member_count}
                      </div>
                    </div>
                    <div>
                      <div className="text-zinc-400">POOL SITES</div>
                      <div className="font-bold text-sm text-[#3E0F8D] dark:text-[#9564DD]">
                        {team.site_count}
                      </div>
                    </div>
                    <div>
                      <div className="text-zinc-400">PRESENT</div>
                      <div className="font-bold text-sm text-emerald-600 dark:text-emerald-400">
                        {team.present_today}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-8">
          {!selectedTeamId ? (
            <AppCard padding={8}>
              <EmptyView
                icon={<UsersRound className="w-8 h-8 text-zinc-400" />}
                title="Select a team"
                description="Choose a team from the left panel to inspect members, pool sites, today's attendance, and payroll."
              />
            </AppCard>
          ) : detailLoading || !teamDetail ? (
            <LoadingView label="Loading team overview..." />
          ) : (
            <AppCard padding={5} className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200/70 dark:border-white/10">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
                      {teamDetail.team.name}
                    </h2>
                    {teamDetail.team.state && (
                      <Badge variant="purple" label={teamDetail.team.state} />
                    )}
                  </div>
                  <p className="text-xs font-mono text-zinc-500 mt-1">
                    Lead: {teamDetail.team.lead_employee_name || 'Unassigned'} •{' '}
                    {teamDetail.members.length} member(s) • {teamDetail.sites.length} pool site(s)
                  </p>
                </div>

                <SegmentedControl
                  value={detailTab}
                  onChange={(v) => {
                    if (v === 'members' || v === 'sites' || v === 'attendance' || v === 'payroll') {
                      setDetailTab(v);
                    }
                  }}
                  label="Team detail sections"
                  size="sm"
                >
                  <SegmentedControlItem value="members" label={`Members (${teamDetail.members.length})`} />
                  <SegmentedControlItem value="sites" label={`Sites (${teamDetail.sites.length})`} />
                  <SegmentedControlItem value="attendance" label={`Today (${teamDetail.today_attendance.length})`} />
                  <SegmentedControlItem value="payroll" label="Payroll" />
                </SegmentedControl>
              </div>

              {detailTab === 'members' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<UserPlus className="w-4 h-4" />}
                      label="Bulk Add Members"
                      onClick={() =>
                        setAddMembersModal({
                          isOpen: true,
                          chosenIds: [],
                          search: '',
                          saving: false,
                        })
                      }
                    />
                    {selectedMemberIds.length > 0 && (
                      <Button
                        variant="destructive"
                        size="sm"
                        icon={<UserMinus className="w-4 h-4" />}
                        label={`Remove Selected (${selectedMemberIds.length})`}
                        onClick={handleBulkRemoveMembers}
                      />
                    )}
                  </div>

                  {teamDetail.members.length === 0 ? (
                    <EmptyView
                      icon={<UsersRound className="w-8 h-8 text-zinc-400" />}
                      title="No members yet"
                      description="Use Bulk Add Members to assign engineers to this team."
                    />
                  ) : (
                    <div className="overflow-x-auto border border-zinc-200/80 dark:border-white/10 rounded-xl">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead className="bg-zinc-50/70 dark:bg-white/[0.02] border-b border-zinc-200/70 dark:border-white/10 font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                          <tr>
                            <th className="px-4 py-2.5 w-10">
                              <CheckboxInput
                                label="Select all team members"
                                isLabelHidden
                                size="sm"
                                value={
                                  selectedMemberIds.length === teamDetail.members.length &&
                                  teamDetail.members.length > 0
                                }
                                onChange={(checked) =>
                                  setSelectedMemberIds(
                                    checked ? teamDetail.members.map((m) => m.id) : [],
                                  )
                                }
                              />
                            </th>
                            <th className="px-4 py-2.5">Engineer</th>
                            <th className="px-4 py-2.5">Designation</th>
                            <th className="px-4 py-2.5">Self-Pick</th>
                            <th className="px-4 py-2.5 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                          {teamDetail.members.map((m) => (
                            <tr key={m.id} className="hover:bg-zinc-50/60 dark:hover:bg-white/[0.02]">
                              <td className="px-4 py-2.5">
                                <CheckboxInput
                                  label={`Select ${m.name}`}
                                  isLabelHidden
                                  size="sm"
                                  value={selectedMemberIds.includes(m.id)}
                                  onChange={(checked) =>
                                    setSelectedMemberIds((prev) =>
                                      checked ? [...prev, m.id] : prev.filter((id) => id !== m.id),
                                    )
                                  }
                                />
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="font-semibold flex items-center gap-1.5">
                                  {m.name}
                                  {teamDetail.team.lead_employee_id === m.id && (
                                    <Badge variant="yellow" label="LEAD" />
                                  )}
                                </div>
                                <div className="font-mono text-xs text-zinc-500">{m.emp_id}</div>
                              </td>
                              <td className="px-4 py-2.5 text-zinc-600 dark:text-zinc-300">
                                {m.designation || 'Technician'}
                              </td>
                              <td className="px-4 py-2.5">
                                <Badge
                                  variant={m.can_self_pick_sites ? 'green' : 'neutral'}
                                  label={m.can_self_pick_sites ? 'ENABLED' : 'LOCKED'}
                                />
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <StatusBadge status={m.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'sites' && (
                <div className="space-y-3">
                  {teamDetail.sites.length === 0 ? (
                    <EmptyView
                      icon={<MapPin className="w-8 h-8 text-zinc-400" />}
                      title="No reserved pool sites"
                      description="Use Bulk Assign in Site Management targeting this team to reserve sites."
                    />
                  ) : (
                    teamDetail.sites.map((site) => (
                      <div
                        key={site.id}
                        className="p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-sm">{site.name}</p>
                          <p className="font-mono text-xs text-zinc-500">
                            {site.code} • {site.state || site.city || 'No location'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={site.location_status || 'UNVERIFIED'} />
                          {site.claimed_by_name ? (
                            <Badge variant="blue" label={`Claimed: ${site.claimed_by_name}`} />
                          ) : (
                            <Badge variant="green" label="Pool Free" />
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {detailTab === 'attendance' && (
                <div className="space-y-3">
                  {teamDetail.today_attendance.length === 0 ? (
                    <EmptyView
                      icon={<Clock className="w-8 h-8 text-zinc-400" />}
                      title="No attendance today"
                      description="Check-ins from team members today will appear here."
                    />
                  ) : (
                    <div className="overflow-x-auto border border-zinc-200/80 dark:border-white/10 rounded-xl">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead className="bg-zinc-50/70 dark:bg-white/[0.02] border-b border-zinc-200/70 dark:border-white/10 font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                          <tr>
                            <th className="px-4 py-2.5">Engineer</th>
                            <th className="px-4 py-2.5">Site</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5 text-right">Worked</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                          {teamDetail.today_attendance.map((att) => (
                            <tr key={att.id}>
                              <td className="px-4 py-2.5 font-medium">
                                {att.employee_name || `#${att.employee_id}`}
                              </td>
                              <td className="px-4 py-2.5 text-zinc-500">{att.site_name || '-'}</td>
                              <td className="px-4 py-2.5">
                                <StatusBadge status={att.status} />
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono">
                                {att.working_minutes > 0
                                  ? `${Math.floor(att.working_minutes / 60)}h ${att.working_minutes % 60}m`
                                  : '--'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'payroll' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm text-zinc-500">
                      <Wallet className="w-4 h-4 text-[#3E0F8D]" />
                      Team Monthly Accrued Summary
                    </div>
                    <input
                      type="month"
                      value={payrollMonth}
                      onChange={(e) => setPayrollMonth(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 font-mono text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <AppCard padding={4}>
                      <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Team Gross Salary
                      </div>
                      <div className="font-mono text-xl font-bold mt-1">
                        {formatINR(teamDetail.payroll_summary.gross_salary_paise)}
                      </div>
                    </AppCard>
                    <AppCard padding={4}>
                      <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Team Net Salary
                      </div>
                      <div className="font-mono text-xl font-bold text-[#3E0F8D] dark:text-[#9564DD] mt-1">
                        {formatINR(teamDetail.payroll_summary.net_salary_paise)}
                      </div>
                    </AppCard>
                    <AppCard padding={4}>
                      <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        Approved Reimbursements
                      </div>
                      <div className="font-mono text-xl font-bold text-emerald-600 mt-1">
                        {formatINR(teamDetail.payroll_summary.approved_reimbursements_paise)}
                      </div>
                    </AppCard>
                  </div>
                </div>
              )}
            </AppCard>
          )}
        </div>
      </div>

      <AppModal
        isOpen={formModal.isOpen}
        onClose={() => setFormModal((p) => ({ ...p, isOpen: false }))}
        title={formModal.editId ? 'Edit Team' : 'Create Team'}
        width={440}
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button
              variant="secondary"
              label="Cancel"
              onClick={() => setFormModal((p) => ({ ...p, isOpen: false }))}
            />
            <Button
              type="submit"
              form="team-crud-form"
              variant="primary"
              isLoading={formModal.saving}
              label="Save Team"
            />
          </div>
        }
      >
        <form id="team-crud-form" onSubmit={handleSaveTeam} className="space-y-4">
          <TextInput
            label="Team Name"
            value={formModal.name}
            onChange={(val) => setFormModal((p) => ({ ...p, name: val }))}
            placeholder="e.g. Delhi North Field Unit"
            isRequired
            width="100%"
          />
          <Selector
            label="Lead Engineer"
            value={formModal.lead_employee_id}
            options={leadOptions}
            onChange={(val) => setFormModal((p) => ({ ...p, lead_employee_id: val }))}
            hasSearch
            width="100%"
          />
          <Selector
            label="Primary State"
            value={formModal.state}
            options={stateOptions}
            onChange={(val) => setFormModal((p) => ({ ...p, state: val }))}
            hasSearch
            width="100%"
          />
        </form>
      </AppModal>

      <AppModal
        isOpen={addMembersModal.isOpen}
        onClose={() => setAddMembersModal((p) => ({ ...p, isOpen: false }))}
        title="Bulk Add Members to Team"
        subtitle={`Assigning to ${teamDetail?.team?.name || ''}`}
        width={520}
        footer={
          <div className="flex justify-between items-center w-full">
            <span className="font-mono text-xs text-zinc-500">
              {addMembersModal.chosenIds.length} selected
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                label="Cancel"
                onClick={() => setAddMembersModal((p) => ({ ...p, isOpen: false }))}
              />
              <Button
                type="submit"
                form="team-bulk-add-form"
                variant="primary"
                isLoading={addMembersModal.saving}
                label="Assign Selected"
              />
            </div>
          </div>
        }
      >
        <form id="team-bulk-add-form" onSubmit={handleBulkAddMembers} className="space-y-3">
          <TextInput
            label="Search engineers"
            isLabelHidden
            placeholder="Filter by name or ID..."
            value={addMembersModal.search}
            onChange={(val) => setAddMembersModal((p) => ({ ...p, search: val }))}
            width="100%"
          />
          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-200/70 dark:divide-white/10 border border-zinc-200/80 dark:border-white/10 rounded-xl">
            {candidateMembers.length === 0 ? (
              <div className="p-6 text-center text-sm text-zinc-400">
                No additional engineers match your search.
              </div>
            ) : (
              candidateMembers.map((emp) => {
                const checked = addMembersModal.chosenIds.includes(emp.id);
                return (
                  <label
                    key={emp.id}
                    className="flex items-center justify-between px-4 py-2.5 cursor-pointer hover:bg-zinc-50/70 dark:hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center gap-3">
                      <CheckboxInput
                        label={emp.name}
                        isLabelHidden
                        size="sm"
                        value={checked}
                        onChange={(isChecked) =>
                          setAddMembersModal((p) => ({
                            ...p,
                            chosenIds: isChecked
                              ? [...p.chosenIds, emp.id]
                              : p.chosenIds.filter((id) => id !== emp.id),
                          }))
                        }
                      />
                      <div>
                        <div className="text-sm font-medium">{emp.name}</div>
                        <div className="font-mono text-xs text-zinc-500">
                          {emp.emp_id} • {emp.state || 'No State'}
                        </div>
                      </div>
                    </div>
                    <Badge variant="neutral" label={emp.status} />
                  </label>
                );
              })
            )}
          </div>
        </form>
      </AppModal>
    </div>
  );
};

export default TeamManagement;
