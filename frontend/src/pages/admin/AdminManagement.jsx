import React, { useState, useEffect } from 'react';
import { Plus, Shield, ShieldOff, Key, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { PageHeader, AppModal, LoadingView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';

const AdminManagement = () => {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentAdmin, setCurrentAdmin] = useState(null);
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    is_super_admin: false,
  });

  useEffect(() => {
    fetchAdmins();
  }, []);

  const fetchAdmins = async () => {
    try {
      const res = await api.get('/superadmin/admins');
      setAdmins(res.data);
    } catch {
      toast.error('Failed to fetch admins');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async (id, currentStatus) => {
    try {
      await api.put(`/superadmin/admins/${id}/toggle`, { is_active: currentStatus ? 0 : 1 });
      toast.success(`Admin ${currentStatus ? 'blocked' : 'unblocked'} successfully`);
      fetchAdmins();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to toggle status');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (currentAdmin) {
        if (formData.password) {
          await api.put(`/superadmin/admins/${currentAdmin.id}/password`, {
            password: formData.password,
          });
          toast.success('Admin password updated successfully');
        } else {
          toast.error('Password is required to update');
          return;
        }
      } else {
        await api.post('/superadmin/admins', {
          username: formData.username,
          password: formData.password,
          is_super_admin: formData.is_super_admin ? 1 : 0,
        });
        toast.success('Admin added successfully');
      }
      setIsModalOpen(false);
      fetchAdmins();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to save admin');
    }
  };

  const openModal = (admin = null) => {
    if (admin) {
      setCurrentAdmin(admin);
      setFormData({
        username: admin.username,
        password: admin.plain_password || '',
        is_super_admin: admin.is_super_admin == 1,
      });
    } else {
      setCurrentAdmin(null);
      setFormData({ username: '', password: '', is_super_admin: false });
    }
    setIsModalOpen(true);
  };

  if (loading) return <LoadingView label="Loading administrators..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="09 // Access Control"
        title="Admin Management"
        subtitle="Manage system administrators, permissions, and passwords"
        icon={Users}
        actions={
          <Button
            variant="primary"
            size="md"
            icon={<Plus className="w-4 h-4" />}
            label="Add Admin"
            onClick={() => openModal()}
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
                <th className="px-6 py-3.5 font-medium">Password</th>
                <th className="px-6 py-3.5 font-medium">Status</th>
                <th className="px-6 py-3.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
              {admins.map((admin) => (
                <tr
                  key={admin.id}
                  className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors"
                >
                  <td className="px-6 py-4 font-semibold text-zinc-950 dark:text-zinc-50">
                    {admin.username}
                  </td>
                  <td className="px-6 py-4">
                    <Badge
                      variant={admin.is_super_admin == 1 ? 'purple' : 'neutral'}
                      label={admin.is_super_admin == 1 ? 'Super Admin' : 'Admin'}
                    />
                  </td>
                  <td className="px-6 py-4 font-mono text-sm text-zinc-500 dark:text-zinc-400">
                    {admin.plain_password || '********'}
                  </td>
                  <td className="px-6 py-4">
                    <Badge
                      variant={admin.is_active == 1 ? 'green' : 'red'}
                      label={admin.is_active == 1 ? 'Active' : 'Blocked'}
                    />
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <IconButton
                        variant="secondary"
                        size="sm"
                        label="Edit Password"
                        tooltip="Edit Password"
                        icon={<Key className="w-4 h-4" />}
                        onClick={() => openModal(admin)}
                      />
                      <IconButton
                        variant={admin.is_active == 1 ? 'destructive' : 'secondary'}
                        size="sm"
                        label={admin.is_active == 1 ? 'Block Admin' : 'Unblock Admin'}
                        tooltip={admin.is_active == 1 ? 'Block Admin' : 'Unblock Admin'}
                        icon={
                          admin.is_active == 1 ? (
                            <ShieldOff className="w-4 h-4" />
                          ) : (
                            <Shield className="w-4 h-4" />
                          )
                        }
                        onClick={() => handleToggleStatus(admin.id, admin.is_active == 1)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <AppModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={currentAdmin ? 'Change Password' : 'Add New Admin'}
        width={420}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button variant="secondary" label="Cancel" onClick={() => setIsModalOpen(false)} />
            <Button
              type="submit"
              form="admin-manage-form"
              variant="primary"
              label={currentAdmin ? 'Update Password' : 'Add Admin'}
            />
          </div>
        }
      >
        <form id="admin-manage-form" onSubmit={handleSubmit} className="space-y-4">
          <TextInput
            label="Username"
            value={formData.username}
            onChange={(val) => setFormData({ ...formData, username: val })}
            isDisabled={!!currentAdmin}
            isRequired
            width="100%"
          />
          <TextInput
            label="Password"
            value={formData.password}
            onChange={(val) => setFormData({ ...formData, password: val })}
            isRequired
            width="100%"
          />
          {!currentAdmin && (
            <CheckboxInput
              label="Is Super Admin"
              value={formData.is_super_admin}
              onChange={(checked) => setFormData({ ...formData, is_super_admin: checked })}
            />
          )}
        </form>
      </AppModal>
    </div>
  );
};

export default AdminManagement;
