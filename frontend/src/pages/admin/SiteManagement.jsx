import React, { useState, useEffect } from 'react';
import { Plus, Edit2, MapPin, Trash2, Search, Upload } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import {
  PageHeader,
  AppModal,
  LoadingView,
  EmptyView,
} from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import { holidays2026 } from '../../utils/holidays2026';

const SiteManagement = () => {
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    address: '',
    city: '',
    state: '',
    status: 'ACTIVE',
    operational_status: '',
    latitude: '',
    longitude: '',
    geofence_radius: 100,
  });
  const [editId, setEditId] = useState(null);

  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkData, setBulkData] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filteredSites, setFilteredSites] = useState([]);
  const [activeTab, setActiveTab] = useState('All');
  const [selectedState, setSelectedState] = useState('');

  const fetchSites = async () => {
    try {
      const res = await api.get('/admin/sites');
      setSites(res.data);
    } catch {
      toast.error('Failed to load sites');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSites();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    let result = sites;
    if (activeTab !== 'All') {
      result = result.filter((site) => site.operational_status === activeTab);
    }
    if (selectedState) {
      result = result.filter((site) => site.state === selectedState);
    }
    if (debouncedSearch) {
      const lowerSearch = debouncedSearch.toLowerCase();
      result = result.filter(
        (site) =>
          (site.code && site.code.toLowerCase().includes(lowerSearch)) ||
          (site.name && site.name.toLowerCase().includes(lowerSearch)) ||
          (site.id && site.id.toString(16).toLowerCase().includes(lowerSearch))
      );
    }
    setFilteredSites(result);
  }, [debouncedSearch, sites, activeTab, selectedState]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editId) {
        await api.put(`/admin/sites/${editId}`, formData);
        toast.success('Site updated successfully');
      } else {
        await api.post('/admin/sites', formData);
        toast.success('Site created successfully');
      }
      setIsModalOpen(false);
      fetchSites();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Operation failed');
    }
  };

  const handleStatusChange = async (site, newStatus) => {
    try {
      await api.put(`/admin/sites/${site.id}`, { ...site, operational_status: newStatus });
      toast.success('Status updated successfully');
      fetchSites();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to update status');
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this site?')) {
      try {
        await api.delete(`/admin/sites/${id}`);
        toast.success('Site deleted successfully');
        fetchSites();
      } catch (error) {
        toast.error(error.response?.data?.error || 'Failed to delete site');
      }
    }
  };

  const openEdit = (site) => {
    setFormData(site);
    setEditId(site.id);
    setIsModalOpen(true);
  };

  const openNew = () => {
    setFormData({
      name: '',
      code: '',
      address: '',
      city: '',
      state: '',
      status: 'ACTIVE',
      operational_status: '',
      latitude: '',
      longitude: '',
      geofence_radius: 100,
    });
    setEditId(null);
    setIsModalOpen(true);
  };

  const handleBulkSubmit = async (e) => {
    e.preventDefault();
    if (!bulkData.trim()) {
      toast.error('Please paste some data first.');
      return;
    }

    const lines = bulkData.trim().split(/\r?\n/);
    const sitesToAdd = [];

    lines.forEach((line) => {
      const cols = line.split('\t');
      if (cols.length === 0 || !cols[0].trim()) return;

      const col0 = cols[0].trim().toLowerCase();
      const col1 = (cols[1] || '').trim().toLowerCase();
      if (col0 === 'bank name' || col1 === 'atm id' || col1 === 'branch code') return;

      if (cols.length >= 7) {
        sitesToAdd.push({
          name: cols[0]?.trim() || '',
          code: cols[1]?.trim() || '',
          state: cols[4]?.trim() || '',
          city: cols[5]?.trim() || '',
          address: cols[6]?.trim() || '',
        });
      } else if (cols.length >= 2) {
        sitesToAdd.push({
          name: cols[0]?.trim() || '',
          code: cols[1]?.trim() || '',
          state: cols[2]?.trim() || '',
          address: cols[3]?.trim() || '',
        });
      }
    });

    if (sitesToAdd.length === 0) {
      toast.error('Could not parse data. Ensure it is tab-separated and contains valid rows.');
      return;
    }

    try {
      const res = await api.post('/admin/sites/bulk', { sites: sitesToAdd });
      toast.success(`Successfully added ${res.data.added} sites`);
      setIsBulkModalOpen(false);
      setBulkData('');
      fetchSites();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Bulk operation failed');
    }
  };

  const handleSelectAll = (checked) => {
    if (checked) {
      setSelectedIds(filteredSites.map((s) => s.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelect = (id) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((selectedId) => selectedId !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (window.confirm(`Are you sure you want to delete ${selectedIds.length} sites?`)) {
      try {
        await api.post('/admin/sites/bulk-delete', { ids: selectedIds });
        toast.success('Sites deleted successfully');
        setSelectedIds([]);
        fetchSites();
      } catch (error) {
        toast.error(error.response?.data?.error || 'Failed to delete sites');
      }
    }
  };

  if (loading) return <LoadingView label="Loading sites..." />;

  const stateFilterOptions = [
    { value: '', label: 'All States' },
    ...Object.keys(holidays2026).map((st) => ({ value: st, label: st })),
  ];

  const modalStateOptions = [
    { value: '', label: 'Select State' },
    ...Object.keys(holidays2026).map((st) => ({ value: st, label: st })),
  ];

  const opStatusOptions = [
    { value: 'None', label: 'None' },
    { value: 'N/A', label: 'N/A' },
    { value: 'Panel Faulty', label: 'Panel Faulty' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="05 // Locations"
        title="Site Management"
        subtitle="Manage branch locations, ATM IDs, and operational statuses"
        icon={MapPin}
        actions={
          <>
            {selectedIds.length > 0 && (
              <Button
                variant="destructive"
                size="md"
                icon={<Trash2 className="w-4 h-4" />}
                label={`Delete (${selectedIds.length})`}
                onClick={handleBulkDelete}
              />
            )}
            <Button
              variant="secondary"
              size="md"
              icon={<Upload className="w-4 h-4" />}
              label="Bulk Add (Paste)"
              onClick={() => setIsBulkModalOpen(true)}
            />
            <Button
              variant="primary"
              size="md"
              icon={<Plus className="w-4 h-4" />}
              label="Add Single Site"
              onClick={openNew}
            />
          </>
        }
      />

      <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
        <div className="p-4 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="overflow-x-auto no-scrollbar">
            <SegmentedControl
              value={activeTab}
              onChange={setActiveTab}
              label="Filter by operational status"
              size="md"
            >
              {['All', 'None', 'N/A', 'Panel Faulty'].map((tab) => {
                const count = sites.filter((s) =>
                  tab === 'All' ? true : s.operational_status === tab
                ).length;
                return (
                  <SegmentedControlItem
                    key={tab}
                    value={tab}
                    label={`${tab === 'All' ? 'All Sites' : tab} (${count})`}
                  />
                );
              })}
            </SegmentedControl>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            <div className="w-full sm:w-48">
              <Selector
                label="Filter by State"
                isLabelHidden
                value={selectedState}
                options={stateFilterOptions}
                onChange={setSelectedState}
                hasSearch
                width="100%"
              />
            </div>
            <div className="w-full sm:w-64">
              <TextInput
                type="search"
                label="Search sites"
                isLabelHidden
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search by Code or Name..."
                startIcon={<Search className="w-4 h-4" />}
                hasClear
                width="100%"
              />
            </div>
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          {filteredSites.length === 0 ? (
            <div className="p-6">
              <EmptyView
                icon={<MapPin className="w-8 h-8" />}
                title="No sites found"
                description="Adjust your search filter or add a new site."
              />
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-3 md:px-4 w-10">
                    <CheckboxInput
                      label="Select all sites"
                      isLabelHidden
                      size="sm"
                      value={
                        filteredSites.length > 0 && selectedIds.length === filteredSites.length
                      }
                      onChange={handleSelectAll}
                    />
                  </th>
                  <th className="py-3 px-3 font-medium hidden sm:table-cell">ID</th>
                  <th className="py-3 px-3 font-medium">Bank Name</th>
                  <th className="py-3 px-3 font-medium">Branch Code</th>
                  <th className="py-3 px-3 font-medium hidden md:table-cell">State</th>
                  <th className="py-3 px-3 font-medium hidden sm:table-cell">Address</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                {filteredSites.map((site) => (
                  <tr
                    key={site.id}
                    className={`hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors ${
                      selectedIds.includes(site.id) ? 'bg-[#3E0F8D]/5 dark:bg-[#9564DD]/10' : ''
                    }`}
                  >
                    <td className="py-3 px-3 md:px-4">
                      <CheckboxInput
                        label={`Select site ${site.code}`}
                        isLabelHidden
                        size="sm"
                        value={selectedIds.includes(site.id)}
                        onChange={() => handleSelect(site.id)}
                      />
                    </td>
                    <td className="py-3 px-3 text-xs font-mono text-zinc-500 dark:text-zinc-400 hidden sm:table-cell">
                      #{site.id?.toString(16).toUpperCase().padStart(4, '0')}
                    </td>
                    <td className="py-3 px-3 text-xs md:text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate max-w-[90px] md:max-w-none">
                      {site.name}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-zinc-600 dark:text-zinc-400">
                      {site.code}
                    </td>
                    <td className="py-3 px-3 hidden md:table-cell">
                      {site.state ? <Badge variant="purple" label={site.state} /> : '-'}
                    </td>
                    <td className="py-3 px-3 text-xs text-zinc-500 dark:text-zinc-400 max-w-[120px] md:max-w-xs truncate hidden sm:table-cell">
                      {site.address}
                    </td>
                    <td className="py-3 px-3">
                      <div className="min-w-[130px]">
                        <Selector
                          label={`Operational status for ${site.code}`}
                          isLabelHidden
                          size="sm"
                          variant="secondary"
                          value={site.operational_status || ''}
                          placeholder="Select..."
                          options={opStatusOptions}
                          onChange={(val) => handleStatusChange(site, val)}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <IconButton
                          variant="ghost"
                          size="sm"
                          label="Edit Site"
                          tooltip="Edit Site"
                          icon={<Edit2 className="w-4 h-4" />}
                          onClick={() => openEdit(site)}
                        />
                        <IconButton
                          variant="destructive"
                          size="sm"
                          label="Delete Site"
                          tooltip="Delete Site"
                          icon={<Trash2 className="w-4 h-4" />}
                          onClick={() => handleDelete(site.id)}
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

      {/* Add / Edit Single Site Modal */}
      <AppModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editId ? 'Edit Site' : 'New Site'}
        width={520}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button variant="secondary" label="Cancel" onClick={() => setIsModalOpen(false)} />
            <Button type="submit" form="site-single-form" variant="primary" label="Save Site" />
          </div>
        }
      >
        <form id="site-single-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <TextInput
              label="Bank Name"
              value={formData.name}
              onChange={(val) => setFormData({ ...formData, name: val })}
              isRequired
              width="100%"
            />
            <TextInput
              label="ATM ID (Branch Code)"
              value={formData.code}
              onChange={(val) => setFormData({ ...formData, code: val.replace(/\D/g, '') })}
              placeholder="e.g. 1004"
              inputMode="numeric"
              isRequired
              width="100%"
            />
          </div>
          <TextInput
            label="City"
            value={formData.city || ''}
            onChange={(val) => setFormData({ ...formData, city: val })}
            width="100%"
          />
          <TextArea
            label="Full Address"
            value={formData.address || ''}
            onChange={(val) => setFormData({ ...formData, address: val })}
            placeholder="Enter full address..."
            rows={3}
            width="100%"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Selector
              label="State (For Holidays)"
              value={formData.state || ''}
              options={modalStateOptions}
              onChange={(val) => setFormData({ ...formData, state: val })}
              hasSearch
              width="100%"
            />
            <Selector
              label="Operational Status"
              value={formData.operational_status || ''}
              placeholder="Select..."
              options={opStatusOptions}
              onChange={(val) => setFormData({ ...formData, operational_status: val })}
              width="100%"
            />
          </div>
        </form>
      </AppModal>

      {/* Bulk Paste Modal */}
      <AppModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        title="Bulk Add Sites (Excel Paste)"
        subtitle="Standard: Name | Branch Code | State | Address  OR  HDFC: Bank Name | ATM ID | Status | Location | State | City | Address"
        width={640}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button
              variant="secondary"
              label="Cancel"
              onClick={() => setIsBulkModalOpen(false)}
            />
            <Button
              type="submit"
              form="site-bulk-form"
              variant="primary"
              label="Process & Add Sites"
            />
          </div>
        }
      >
        <form id="site-bulk-form" onSubmit={handleBulkSubmit}>
          <TextArea
            label="Tab-separated site rows"
            value={bulkData}
            onChange={setBulkData}
            rows={10}
            width="100%"
            placeholder="Delhi Hub	DEL-01	Delhi	Near Station"
          />
        </form>
      </AppModal>
    </div>
  );
};

export default SiteManagement;
