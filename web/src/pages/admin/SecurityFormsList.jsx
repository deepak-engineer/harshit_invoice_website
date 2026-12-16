import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Search, Printer, Shield } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { TextInput } from '@astryxdesign/core/TextInput';
import { PageHeader, LoadingView, EmptyView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const SecurityFormsList = () => {
  const [forms, setForms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const navigate = useNavigate();

  const fetchForms = async () => {
    try {
      const res = await api.get('/security-forms');
      if (Array.isArray(res.data)) {
        setForms(res.data);
      } else {
        setForms([]);
        toast.error('Invalid response from server. Did you run the database update?');
      }
    } catch {
      toast.error('Failed to load security forms');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchForms();
  }, []);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this form?')) {
      try {
        await api.delete(`/security-forms/${id}`);
        toast.success('Form deleted successfully');
        fetchForms();
      } catch {
        toast.error('Failed to delete form');
      }
    }
  };

  if (loading) return <LoadingView label="Loading security forms..." />;

  const basePath = window.location.pathname.startsWith('/employee') ? '/employee' : '/admin';

  const filteredForms = forms.filter(
    (form) =>
      form.branch_code && form.branch_code.toLowerCase().includes(debouncedSearch.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="07 // Security Surveys"
        title="Security Requirements Forms"
        subtitle="Create, edit, and print branch security requirement checklists"
        icon={Shield}
        actions={
          <>
            <div className="w-full sm:w-64">
              <TextInput
                type="search"
                label="Search by Branch Code"
                isLabelHidden
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search by Branch Code..."
                startIcon={<Search className="w-4 h-4" />}
                hasClear
                width="100%"
              />
            </div>
            <Button
              variant="primary"
              size="md"
              href={`${basePath}/security-requirements/new`}
              icon={<Plus className="w-4 h-4" />}
              label="Create New Form"
            />
          </>
        }
      />

      <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
        <div className="w-full overflow-x-auto">
          {filteredForms.length === 0 ? (
            <div className="p-6">
              <EmptyView
                icon={<Shield className="w-8 h-8" />}
                title="No security forms found"
                description={
                  searchTerm
                    ? 'No forms found matching your search.'
                    : 'Create your first branch security requirements form.'
                }
                actionLabel="Create New Form"
                onAction={() => navigate(`${basePath}/security-requirements/new`)}
              />
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-4 md:px-6 font-medium">ID</th>
                  <th className="py-3 px-4 md:px-6 font-medium">Branch Code</th>
                  <th className="py-3 px-4 md:px-6 font-medium hidden sm:table-cell">Address</th>
                  <th className="py-3 px-4 md:px-6 font-medium hidden md:table-cell">Created At</th>
                  <th className="py-3 px-4 md:px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                {filteredForms.map((form) => (
                  <tr
                    key={form.id}
                    className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td
                      className="py-3 px-4 md:px-6 text-xs font-mono text-zinc-500 dark:text-zinc-400"
                      title={form.uuid || form.id}
                    >
                      {form.uuid ? form.uuid.split('-')[0].toUpperCase() : form.id}
                    </td>
                    <td className="py-3 px-4 md:px-6 text-xs md:text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                      {form.branch_code}
                    </td>
                    <td className="py-3 px-4 md:px-6 text-xs md:text-sm text-zinc-600 dark:text-zinc-400 max-w-[140px] md:max-w-xs truncate hidden sm:table-cell">
                      {form.address}
                    </td>
                    <td className="py-3 px-4 md:px-6 font-mono text-xs text-zinc-500 dark:text-zinc-400 hidden md:table-cell">
                      {new Date(form.created_at.replace(' ', 'T') + 'Z').toLocaleString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: '2-digit',
                        month: 'short',
                      })}
                    </td>
                    <td className="py-3 px-4 md:px-6 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <IconButton
                          variant="ghost"
                          size="sm"
                          label="Edit Form"
                          tooltip="Edit Form"
                          icon={<Edit2 className="w-4 h-4" />}
                          onClick={() =>
                            navigate(`${basePath}/security-requirements/${form.id}/edit`)
                          }
                        />
                        <IconButton
                          variant="secondary"
                          size="sm"
                          label="Download PDF"
                          tooltip="Print / Download PDF"
                          icon={<Printer className="w-4 h-4" />}
                          onClick={() =>
                            window.open(
                              `${basePath}/security-requirements/${form.id}/edit?print=true`,
                              '_blank'
                            )
                          }
                        />
                        <IconButton
                          variant="destructive"
                          size="sm"
                          label="Delete Form"
                          tooltip="Delete Form"
                          icon={<Trash2 className="w-4 h-4" />}
                          onClick={() => handleDelete(form.id)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default SecurityFormsList;
