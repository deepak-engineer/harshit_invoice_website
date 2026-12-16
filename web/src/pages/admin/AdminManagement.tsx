import React, { useState, useEffect, useCallback } from 'react';
import { z } from 'zod';
import { Plus, Shield, ShieldOff, Key, Users, Copy, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { TextInput } from '@astryxdesign/core/TextInput';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { PageHeader, AppModal, LoadingView } from '../../components/ui/AstryxUI';
import api, { extractApiError } from '../../utils/api';

const AdminAccountSchema = z.object({
  id: z.coerce.number().int(),
  username: z.string(),
  is_super_admin: z.union([z.number(), z.boolean()]).default(0),
  must_change_password: z.union([z.number(), z.boolean()]).default(0),
  is_active: z.union([z.number(), z.boolean()]).default(1),
});

type AdminAccount = z.infer<typeof AdminAccountSchema>;

interface IssuedSecretState {
  username: string;
  temporaryPassword: string;
  mode: 'created' | 'reset';
}

const isFlagTrue = (v: number | boolean): boolean => v === true || Number(v) === 1;

const AdminManagement: React.FC = () => {
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [resetTarget, setResetTarget] = useState<AdminAccount | null>(null);
  const [issuedSecret, setIssuedSecret] = useState<IssuedSecretState | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formData, setFormData] = useState<{ username: string; is_super_admin: boolean }>({
    username: '',
    is_super_admin: false,
  });

  const fetchAdmins = useCallback(async (): Promise<void> => {
    try {
      const res = await api.get<unknown>('/superadmin/admins');
      const parsed = z.array(AdminAccountSchema).safeParse(res.data);
      setAdmins(parsed.success ? parsed.data : []);
    } catch {
      toast.error('Failed to fetch admins');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdmins();
  }, [fetchAdmins]);

  const handleToggleStatus = async (id: number, currentStatus: boolean): Promise<void> => {
    try {
      await api.put(`/superadmin/admins/${id}/toggle`, { is_active: currentStatus ? 0 : 1 });
      toast.success(`Admin ${currentStatus ? 'blocked' : 'unblocked'} successfully`);
      fetchAdmins();
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to toggle status'));
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post<{ temporary_password?: string }>('/superadmin/admins', {
        username: formData.username.trim(),
        is_super_admin: formData.is_super_admin ? 1 : 0,
      });
      setIsModalOpen(false);
      setIssuedSecret({
        username: formData.username.trim(),
        temporaryPassword: res.data?.temporary_password || '',
        mode: 'created',
      });
      setCopied(false);
      fetchAdmins();
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to create admin'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmResetPassword = async (): Promise<void> => {
    if (!resetTarget) return;
    setSubmitting(true);
    try {
      const res = await api.put<{ temporary_password?: string }>(
        `/superadmin/admins/${resetTarget.id}/reset-password`,
      );
      const targetName = resetTarget.username;
      setResetTarget(null);
      setIssuedSecret({
        username: targetName,
        temporaryPassword: res.data?.temporary_password || '',
        mode: 'reset',
      });
      setCopied(false);
      fetchAdmins();
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to reset password'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyTempPassword = async (): Promise<void> => {
    if (!issuedSecret?.temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(issuedSecret.temporaryPassword);
      setCopied(true);
      toast.success('Temporary password copied');
    } catch {
      toast.error('Copy failed — please select and copy manually');
    }
  };

  const openCreateModal = (): void => {
    setFormData({ username: '', is_super_admin: false });
    setIsModalOpen(true);
  };

  if (loading) return <LoadingView label="Loading administrators..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="09 // Access Control"
        title="Admin Management"
        subtitle="Manage system administrators, permissions, and one-time temporary password resets"
        icon={Users}
        actions={
          <Button
            variant="primary"
            size="md"
            icon={<Plus className="w-4 h-4" />}
            label="Add Admin"
            onClick={openCreateModal}
          />
        }
      />

      <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <th className="px-6 py-3.5 font-medium">Username</th>
                <th className="px-6 py-3.5 font-medium">Role</th>
                <th className="px-6 py-3.5 font-medium">Password Policy</th>
                <th className="px-6 py-3.5 font-medium">Status</th>
                <th className="px-6 py-3.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
              {admins.map((admin) => {
                const isSuper = isFlagTrue(admin.is_super_admin);
                const mustChange = isFlagTrue(admin.must_change_password);
                const isActive = isFlagTrue(admin.is_active);
                return (
                  <tr
                    key={admin.id}
                    className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="px-6 py-4 font-semibold text-zinc-950 dark:text-zinc-50">
                      {admin.username}
                    </td>
                    <td className="px-6 py-4">
                      <Badge
                        variant={isSuper ? 'purple' : 'neutral'}
                        label={isSuper ? 'Super Admin' : 'Admin'}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <Badge
                        variant={mustChange ? 'yellow' : 'neutral'}
                        label={mustChange ? 'Rotation Required' : 'Configured'}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <Badge
                        variant={isActive ? 'green' : 'red'}
                        label={isActive ? 'Active' : 'Blocked'}
                      />
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <IconButton
                          variant="secondary"
                          size="sm"
                          label="Reset Temp Password"
                          tooltip="Reset Temp Password"
                          icon={<Key className="w-4 h-4" />}
                          onClick={() => setResetTarget(admin)}
                        />
                        <IconButton
                          variant={isActive ? 'destructive' : 'secondary'}
                          size="sm"
                          label={isActive ? 'Block Admin' : 'Unblock Admin'}
                          tooltip={isActive ? 'Block Admin' : 'Unblock Admin'}
                          icon={
                            isActive ? (
                              <ShieldOff className="w-4 h-4" />
                            ) : (
                              <Shield className="w-4 h-4" />
                            )
                          }
                          onClick={() => handleToggleStatus(admin.id, isActive)}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <AppModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Add New Admin"
        width={420}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button variant="secondary" label="Cancel" onClick={() => setIsModalOpen(false)} />
            <Button
              type="submit"
              form="admin-manage-form"
              variant="primary"
              label={submitting ? 'Creating...' : 'Create Admin'}
              isLoading={submitting}
            />
          </div>
        }
      >
        <form id="admin-manage-form" onSubmit={handleCreateAdmin} className="space-y-4">
          <Banner
            status="info"
            title="A random one-time temporary password will be generated and displayed once."
            collapsible={false}
          />
          <TextInput
            label="Username"
            value={formData.username}
            onChange={(val) => setFormData({ ...formData, username: val })}
            placeholder="e.g. ops.manager"
            isRequired
            width="100%"
          />
          <CheckboxInput
            label="Is Super Admin"
            value={formData.is_super_admin}
            onChange={(checked) => setFormData({ ...formData, is_super_admin: checked })}
          />
        </form>
      </AppModal>

      <AppModal
        isOpen={!!resetTarget}
        onClose={() => setResetTarget(null)}
        title="Reset Temporary Password"
        width={420}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button variant="secondary" label="Cancel" onClick={() => setResetTarget(null)} />
            <Button
              variant="destructive"
              label={submitting ? 'Resetting...' : 'Generate Temp Password'}
              isLoading={submitting}
              onClick={handleConfirmResetPassword}
            />
          </div>
        }
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
          Resetting the password for <span className="font-semibold">{resetTarget?.username}</span>{' '}
          immediately signs them out of all active sessions and issues a single-use temporary
          password that must be changed on next login.
        </p>
      </AppModal>

      <AppModal
        isOpen={!!issuedSecret}
        onClose={() => setIssuedSecret(null)}
        title="One-Time Temporary Password"
        width={460}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button variant="primary" label="Done" onClick={() => setIssuedSecret(null)} />
          </div>
        }
      >
        <div className="space-y-4">
          <Banner
            status="warning"
            title="Save this password now — it cannot be viewed again after closing this window."
            collapsible={false}
          />
          <div className="text-sm text-zinc-600 dark:text-zinc-300">
            Account: <span className="font-semibold text-zinc-900 dark:text-zinc-100">{issuedSecret?.username}</span>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-zinc-900 px-4 py-3">
            <code className="font-mono text-sm font-semibold tracking-wide text-zinc-950 dark:text-zinc-50 select-all break-all">
              {issuedSecret?.temporaryPassword}
            </code>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              label={copied ? 'Copied' : 'Copy'}
              onClick={handleCopyTempPassword}
            />
          </div>
        </div>
      </AppModal>
    </div>
  );
};

export default AdminManagement;
