import React, { useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import type { SiteSummary, TeamSummary } from '@crons/shared';
import toast from 'react-hot-toast';
import { AppModal } from '../../../components/ui/AstryxUI';
import { INDIAN_STATES } from '../../../utils/indianStates';
import { extractApiError, v1Api } from '../../../utils/api';

const OP_STATUS_OPTIONS = [
  { value: 'None', label: 'None' },
  { value: 'N/A', label: 'N/A' },
  { value: 'Panel Faulty', label: 'Panel Faulty' },
];

interface SiteFormState {
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  status: string;
  operational_status: string;
  team_id: string;
}

export interface SiteFormModalProps {
  isOpen: boolean;
  site?: SiteSummary | null;
  teams?: TeamSummary[];
  onClose: () => void;
  onSaved: () => void;
}

export const SiteFormModal: React.FC<SiteFormModalProps> = ({
  isOpen,
  site,
  teams = [],
  onClose,
  onSaved,
}) => {
  const [form, setForm] = useState<SiteFormState>({
    name: '',
    code: '',
    address: '',
    city: '',
    state: '',
    status: 'ACTIVE',
    operational_status: 'N/A',
    team_id: '',
  });
  const [saving, setSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm({
      name: site?.name || '',
      code: site?.code || '',
      address: site?.address || '',
      city: site?.city || '',
      state: site?.state || '',
      status: site?.status || 'ACTIVE',
      operational_status: site?.operational_status || 'N/A',
      team_id: site?.team_id ? String(site.team_id) : '',
    });
  }, [isOpen, site]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      address: form.address || null,
      city: form.city || null,
      state: form.state || null,
      status: form.status || 'ACTIVE',
      operational_status: form.operational_status || 'N/A',
      team_id: form.team_id ? Number(form.team_id) : null,
      ...(site?.latitude != null ? { latitude: Number(site.latitude) } : {}),
      ...(site?.longitude != null ? { longitude: Number(site.longitude) } : {}),
      ...(site?.geofence_radius != null ? { geofence_radius: Number(site.geofence_radius) } : {}),
      location_status: site?.location_status || 'UNVERIFIED',
    };

    try {
      if (site?.id) {
        await v1Api.put(`/admin/sites/${site.id}`, payload);
        toast.success('Site updated.');
      } else {
        await v1Api.post('/admin/sites', payload);
        toast.success('Site created.');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(extractApiError(err, 'Save site failed'));
    } finally {
      setSaving(false);
    }
  };

  const stateOpts = [
    { value: '', label: 'Select State' },
    ...INDIAN_STATES.map((s) => ({ value: s, label: s })),
  ];
  const teamOpts = [
    { value: '', label: 'Open Pool (Any Engineer)' },
    ...teams.map((t) => ({ value: String(t.id), label: `${t.name} (${t.member_count})` })),
  ];

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={site?.id ? 'Edit Site' : 'New Site'}
      width={540}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button type="submit" form="site-single-form" variant="primary" isLoading={saving} label="Save Site" />
        </div>
      }
    >
      <form id="site-single-form" onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextInput label="Bank / Site Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} isRequired width="100%" />
          <TextInput label="Branch Code" value={form.code} onChange={(v) => setForm({ ...form, code: v })} isRequired width="100%" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextInput label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} width="100%" />
          <Selector label="Reserved Team Pool" value={form.team_id} options={teamOpts} onChange={(v) => setForm({ ...form, team_id: v || '' })} hasSearch width="100%" />
        </div>
        <TextArea label="Full Address" value={form.address} onChange={(v) => setForm({ ...form, address: v })} rows={2} width="100%" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Selector label="State" value={form.state} options={stateOpts} onChange={(v) => setForm({ ...form, state: v || '' })} hasSearch width="100%" />
          <Selector label="Operational Status" value={form.operational_status} options={OP_STATUS_OPTIONS} onChange={(v) => setForm({ ...form, operational_status: v || 'N/A' })} width="100%" />
        </div>
      </form>
    </AppModal>
  );
};

export default SiteFormModal;
