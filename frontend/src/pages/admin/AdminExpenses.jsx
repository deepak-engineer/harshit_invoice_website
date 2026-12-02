import React, { useState, useEffect } from 'react';
import {
  Receipt,
  Search,
  CheckCircle,
  XCircle,
  MapPin,
  IndianRupee,
  Trash2,
  Eye,
} from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import {
  PageHeader,
  StatusBadge,
  AppModal,
  LoadingView,
  EmptyView,
} from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Lakshadweep',
  'Puducherry',
  'Ladakh',
  'Jammu and Kashmir',
];

const AdminExpenses = () => {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [selectedExpense, setSelectedExpense] = useState(null);
  const [viewingPhoto, setViewingPhoto] = useState(null);

  useEffect(() => {
    fetchExpenses();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchExpenses = async () => {
    try {
      const res = await api.get('/expenses');
      setExpenses(res.data || []);
    } catch {
      toast.error('Failed to load expenses');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (id, newStatus) => {
    try {
      await api.put(`/expenses/${id}/status`, { status: newStatus });
      toast.success(`Expense ${newStatus.toLowerCase()} successfully`);
      setSelectedExpense(null);
      fetchExpenses();
    } catch {
      toast.error('Failed to update expense status');
    }
  };

  const handleDeleteExpense = async (id) => {
    if (!window.confirm('Are you sure you want to delete this expense? This cannot be undone.'))
      return;
    try {
      await api.delete(`/expenses/${id}`);
      toast.success('Expense deleted successfully');
      setSelectedExpense(null);
      fetchExpenses();
    } catch {
      toast.error('Failed to delete expense');
    }
  };

  const filteredExpenses = expenses.filter((exp) => {
    const matchesSearch =
      debouncedSearch === '' ||
      exp.emp_name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
      (exp.description && exp.description.toLowerCase().includes(debouncedSearch.toLowerCase())) ||
      exp.emp_code.toLowerCase().includes(debouncedSearch.toLowerCase());

    const matchesState = stateFilter === '' || exp.state === stateFilter;

    return matchesSearch && matchesState;
  });

  const totalAmount = filteredExpenses.reduce((sum, exp) => sum + parseFloat(exp.amount || 0), 0);

  const stateOptions = [
    { value: '', label: 'All States/Sites' },
    ...INDIAN_STATES.map((s) => ({ value: s, label: s })),
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        eyebrow="06 // Finance"
        title="Expense Tracker"
        subtitle="Review receipts, approve reimbursements, and filter by state"
        icon={Receipt}
        actions={
          <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] px-5 py-3 shadow-card flex items-center gap-3 min-w-[210px]">
            <div>
              <p className="font-mono text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                Total (Filtered)
              </p>
              <p className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50 flex items-center mt-0.5">
                <IndianRupee className="w-4 h-4 mr-1 text-[#3E0F8D] dark:text-[#9564DD]" />
                {totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>
        }
      />

      <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
        <div className="p-4 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <TextInput
              type="search"
              label="Search expenses"
              isLabelHidden
              value={search}
              onChange={setSearch}
              placeholder="Search employee or description..."
              startIcon={<Search className="w-4 h-4" />}
              hasClear
              width="100%"
            />
          </div>
          <div className="w-full sm:w-64">
            <Selector
              label="Filter by state"
              isLabelHidden
              value={stateFilter}
              options={stateOptions}
              onChange={setStateFilter}
              hasSearch
              width="100%"
            />
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          {loading ? (
            <LoadingView label="Loading expenses..." />
          ) : filteredExpenses.length === 0 ? (
            <div className="p-6">
              <EmptyView
                icon={<Receipt className="w-8 h-8" />}
                title="No expenses found"
                description="No expenses matched your current search or state filter."
              />
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <th className="px-3 py-3 md:px-6 font-medium">Employee</th>
                  <th className="px-3 py-3 md:px-6 font-medium hidden sm:table-cell">Location</th>
                  <th className="px-3 py-3 md:px-6 font-medium">Category</th>
                  <th className="px-3 py-3 md:px-6 font-medium text-right">Amount (₹)</th>
                  <th className="px-3 py-3 md:px-6 font-medium hidden md:table-cell">Date</th>
                  <th className="px-3 py-3 md:px-6 font-medium text-center">Status</th>
                  <th className="px-3 py-3 md:px-6 font-medium text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                {filteredExpenses.map((exp) => (
                  <tr
                    key={exp.id}
                    className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="px-3 py-3 md:px-6">
                      <div className="font-semibold text-xs md:text-sm text-zinc-950 dark:text-zinc-50 truncate max-w-[95px] md:max-w-none">
                        {exp.emp_name}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400 hidden sm:block">
                        Emp ID: {exp.emp_code} | #{exp.id.toString(16).toUpperCase()}
                      </div>
                    </td>
                    <td className="px-3 py-3 md:px-6 hidden sm:table-cell text-xs md:text-sm text-zinc-700 dark:text-zinc-300">
                      <div className="flex items-center">
                        <MapPin className="w-3.5 h-3.5 mr-1.5 text-zinc-400 shrink-0" />
                        <span className="truncate">{exp.state || 'N/A'}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 md:px-6 text-xs md:text-sm font-medium text-zinc-700 dark:text-zinc-300">
                      {exp.category}
                    </td>
                    <td className="px-3 py-3 md:px-6 text-right font-mono font-semibold text-xs md:text-sm text-zinc-950 dark:text-zinc-50">
                      {parseFloat(exp.amount).toFixed(2)}
                    </td>
                    <td className="px-3 py-3 md:px-6 font-mono text-xs text-zinc-500 dark:text-zinc-400 hidden md:table-cell">
                      {new Date(exp.expense_date).toLocaleDateString('en-GB')}
                    </td>
                    <td className="px-3 py-3 md:px-6 text-center">
                      <StatusBadge status={exp.status || 'PENDING'} />
                    </td>
                    <td className="px-3 py-3 md:px-6 text-center">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Eye className="w-3.5 h-3.5" />}
                        label="View"
                        onClick={() => setSelectedExpense(exp)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* View / Process Dialog */}
      <AppModal
        isOpen={!!selectedExpense}
        onClose={() => setSelectedExpense(null)}
        title="Expense Details"
        width={520}
        footer={
          selectedExpense && (
            <div className="flex flex-col sm:flex-row gap-2.5 w-full">
              {(!selectedExpense.status || selectedExpense.status === 'PENDING') && (
                <>
                  <Button
                    variant="primary"
                    width="100%"
                    icon={<CheckCircle className="w-4 h-4" />}
                    label="Approve"
                    onClick={() => handleUpdateStatus(selectedExpense.id, 'APPROVED')}
                  />
                  <Button
                    variant="secondary"
                    width="100%"
                    icon={<XCircle className="w-4 h-4" />}
                    label="Reject"
                    onClick={() => handleUpdateStatus(selectedExpense.id, 'REJECTED')}
                  />
                </>
              )}
              <Button
                variant="destructive"
                width="100%"
                icon={<Trash2 className="w-4 h-4" />}
                label="Delete"
                onClick={() => handleDeleteExpense(selectedExpense.id)}
              />
            </div>
          )
        }
      >
        {selectedExpense && (
          <div className="space-y-5">
            <div className="flex justify-between items-start gap-4">
              <div>
                <h3 className="font-display font-bold text-lg text-zinc-950 dark:text-zinc-50">
                  {selectedExpense.emp_name}
                </h3>
                <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  Emp ID: {selectedExpense.emp_code} | #{selectedExpense.id.toString(16).toUpperCase()}
                </p>
              </div>
              <div className="text-right space-y-1">
                <p className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50 flex items-center justify-end">
                  <IndianRupee className="w-4 h-4 mr-0.5" />
                  {parseFloat(selectedExpense.amount).toFixed(2)}
                </p>
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedExpense.category}
                </p>
                <StatusBadge status={selectedExpense.status || 'PENDING'} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-50 dark:bg-white/[0.03] p-4 rounded-xl border border-zinc-200/70 dark:border-white/10">
              <div>
                <p className="font-mono text-[10px] font-semibold text-zinc-400 uppercase tracking-wider mb-1">
                  State / Site
                </p>
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200 flex items-center">
                  <MapPin className="w-4 h-4 mr-1.5 text-zinc-400" />
                  {selectedExpense.state || 'N/A'}
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] font-semibold text-zinc-400 uppercase tracking-wider mb-1">
                  Date
                </p>
                <p className="font-mono text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  {new Date(selectedExpense.expense_date).toLocaleDateString('en-GB')}
                </p>
              </div>
            </div>

            <div>
              <p className="font-mono text-[10px] font-semibold text-zinc-400 uppercase tracking-wider mb-1.5">
                Description
              </p>
              <p className="text-sm text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/10 p-3 rounded-xl min-h-[56px]">
                {selectedExpense.description || (
                  <span className="text-zinc-400 italic">No description provided</span>
                )}
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] font-semibold text-zinc-400 uppercase tracking-wider mb-1.5">
                Receipt / Bill Photo
              </p>
              {selectedExpense.receipt_photo ? (
                <div
                  className="relative border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden bg-zinc-100 dark:bg-black/40 flex justify-center cursor-pointer hover:opacity-90 transition-opacity"
                  onClick={() =>
                    setViewingPhoto(
                      `${api.defaults.baseURL.replace(/\/api$/, '')}/uploads/expenses/${selectedExpense.receipt_photo}`
                    )
                  }
                >
                  <img
                    src={`${api.defaults.baseURL.replace(/\/api$/, '')}/uploads/expenses/${selectedExpense.receipt_photo}`}
                    alt="Receipt"
                    className="max-h-60 object-contain"
                  />
                </div>
              ) : (
                <div className="bg-zinc-50 dark:bg-white/[0.02] border border-dashed border-zinc-200 dark:border-white/10 p-5 rounded-xl text-center text-sm text-zinc-400">
                  No receipt attached
                </div>
              )}
            </div>
          </div>
        )}
      </AppModal>

      {/* Photo Viewer Dialog */}
      <AppModal
        isOpen={!!viewingPhoto}
        onClose={() => setViewingPhoto(null)}
        title="Receipt Preview"
        width={680}
        purpose="info"
      >
        {viewingPhoto && (
          <div className="flex justify-center bg-black/5 dark:bg-black/40 rounded-xl p-2">
            <img
              src={viewingPhoto}
              alt="Enlarged Receipt"
              className="max-w-full max-h-[70vh] object-contain rounded-lg"
            />
          </div>
        )}
      </AppModal>
    </div>
  );
};

export default AdminExpenses;
