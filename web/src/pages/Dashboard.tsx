import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Calendar,
  MapPin,
  Building,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import {
  PageHeader,
  AppModal,
  LoadingView,
  EmptyView,
} from '../components/ui/AstryxUI';
import api from '../utils/api';

const InvoiceRowSchema = z.object({
  id: z.coerce.number().int(),
  invoice_no: z.string().default(''),
  invoice_date: z.string().default(''),
  client_name: z.string().nullable().optional(),
  site_id: z.string().nullable().optional(),
  total_amount: z.union([z.number(), z.string()]).default(0),
  status: z.string().nullable().optional(),
});

type InvoiceRow = z.infer<typeof InvoiceRowSchema>;

interface DraftItem {
  id: number;
  description: string;
  qty: number;
  rate: number;
  amount: number;
  project_site_details: string;
  client_project: string;
  site_id: string;
  location: string;
}

const Dashboard: React.FC = () => {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [filter, setFilter] = useState<string>('ALL');
  const [excelModalOpen, setExcelModalOpen] = useState<boolean>(false);
  const [pasteData, setPasteData] = useState<string>('');
  const navigate = useNavigate();

  const fetchInvoices = async (): Promise<void> => {
    try {
      const res = await api.get<unknown>('/invoices');
      const parsed = z.array(InvoiceRowSchema).safeParse(res.data);
      setInvoices(parsed.success ? parsed.data : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  const handleDelete = async (id: number): Promise<void> => {
    if (window.confirm('Are you sure you want to delete this invoice?')) {
      try {
        await api.delete(`/invoices/${id}`);
        fetchInvoices();
        toast.success('Invoice deleted successfully');
      } catch (err) {
        console.error(err);
        toast.error('Failed to delete invoice');
      }
    }
  };

  const handleStatusChange = async (id: number, newStatus: string): Promise<void> => {
    try {
      await api.put(`/invoices/${id}/status`, { status: newStatus });
      setInvoices((prev) => prev.map((inv) => (inv.id === id ? { ...inv, status: newStatus } : inv)));
      toast.success('Status updated');
    } catch (err) {
      console.error(err);
      toast.error('Failed to update status');
    }
  };

  const handleDownload = (id: number, format: 'pdf' | 'excel'): void => {
    window.location.href = `${import.meta.env.VITE_API_URL || '/invoice_backend/api'}/invoices/${id}/${format}`;
  };

  const filteredInvoices = invoices.filter((inv) => {
    const term = search.toLowerCase();
    const matchesSearch =
      (inv.invoice_no && inv.invoice_no.toLowerCase().includes(term)) ||
      (inv.client_name && inv.client_name.toLowerCase().includes(term)) ||
      (inv.site_id && inv.site_id.toLowerCase().includes(term));

    const invStatus = inv.status ? inv.status.toUpperCase() : 'PENDING';
    const matchesFilter =
      filter === 'ALL' ||
      (filter === 'PENDING' && (invStatus === 'PENDING' || invStatus === 'DRAFT')) ||
      invStatus === filter;

    return matchesSearch && matchesFilter;
  });

  const handleExcelPaste = (): void => {
    if (!pasteData.trim()) {
      toast.error('Please paste some data first');
      return;
    }

    const rows = pasteData.trim().split('\n');
    const firstRow = rows[0];
    if (!firstRow) return;

    const cols = firstRow.split('\t');

    const clientName = cols[0]?.trim() || '';
    const clientAddress = cols[1]?.trim() || '';
    const projectDetails = cols[2]?.trim() || '';
    const clientProject = cols[3]?.trim() || '';
    const siteId = cols[4]?.trim() || '';
    const location = cols[5]?.trim() || '';

    const invoiceDraft = {
      invoice_no: '',
      invoice_date: new Date().toISOString().split('T')[0],
      payment_terms: 'As mutually agreed',
      client_name: clientName,
      client_address: clientAddress,
      project_site_details: projectDetails,
      client_project: clientProject,
      site_id: siteId,
      location: location,
      amount_in_words: '',
      status: 'PENDING',
      signature_image: null,
      terms_conditions: [
        'This bill is raised for the services/charges mentioned above.',
        'Payment shall be made to the bank account details mentioned in this invoice.',
        'Any applicable taxes, statutory deductions, or withholding shall be dealt with as mutually agreed between the parties.',
        'Any discrepancy in this bill should be communicated to the vendor within 7 days of receipt.',
        'This invoice is subject to mutual confirmation of the services/charges and supporting site records, where applicable.',
      ],
    };

    const itemsDraft: DraftItem[] = rows.map((row) => {
      const c = row.split('\t');
      const desc = c[6]?.trim() || '';
      const qty = parseFloat(c[7] ?? '') || 1;
      const rate = parseFloat(c[8] ?? '') || 0;
      return {
        id: Math.random(),
        description: desc,
        qty: qty,
        rate: rate,
        amount: qty * rate,
        project_site_details: c[2]?.trim() || projectDetails,
        client_project: c[3]?.trim() || clientProject,
        site_id: c[4]?.trim() || siteId,
        location: c[5]?.trim() || location,
      };
    });

    const firstItem = itemsDraft[0];
    if (!firstItem || (itemsDraft.length === 1 && !firstItem.description && firstItem.rate === 0)) {
      itemsDraft[0] = {
        id: 1,
        description: '',
        qty: 1,
        rate: 0,
        amount: 0,
        project_site_details: '',
        client_project: '',
        site_id: '',
        location: '',
      };
    }

    localStorage.setItem('draft_invoice', JSON.stringify(invoiceDraft));
    localStorage.setItem('draft_items', JSON.stringify(itemsDraft));

    toast.success('Data copied! Creating invoice...');
    setExcelModalOpen(false);
    navigate('/admin/invoice/new');
  };

  return (
    <div className="space-y-6 w-full">
      <PageHeader
        eyebrow="08 // Billing"
        title="Invoice Dashboard"
        subtitle="Manage, filter, export, and track your service bills"
        icon={FileText}
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              icon={<FileSpreadsheet className="w-4 h-4" />}
              label="Paste Excel"
              onClick={() => {
                setPasteData('');
                setExcelModalOpen(true);
              }}
            />
            <Button
              variant="primary"
              size="md"
              href="/admin/invoice/new"
              icon={<Plus className="w-4 h-4" />}
              label="Create Invoice"
            />
          </>
        }
      />

      <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
        <div className="p-4 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="overflow-x-auto no-scrollbar">
            <SegmentedControl
              value={filter}
              onChange={setFilter}
              label="Filter invoices by status"
              size="md"
            >
              <SegmentedControlItem value="ALL" label="All" />
              <SegmentedControlItem value="PENDING" label="Pending" />
              <SegmentedControlItem value="ONGOING" label="Ongoing" />
              <SegmentedControlItem value="COMPLETED" label="Completed" />
            </SegmentedControl>
          </div>

          <div className="w-full lg:w-80">
            <TextInput
              type="search"
              label="Search invoices"
              isLabelHidden
              value={search}
              onChange={setSearch}
              placeholder="Search Invoice No, Client, or Site ID..."
              startIcon={<Search className="w-4 h-4" />}
              hasClear
              size="md"
              width="100%"
            />
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          {loading ? (
            <LoadingView label="Loading invoices..." />
          ) : filteredInvoices.length === 0 ? (
            <div className="p-6">
              <EmptyView
                icon={<FileText className="w-8 h-8" />}
                title="No invoices found"
                description="Try adjusting your search query or create a new invoice."
                actionLabel="Create Invoice"
                onAction={() => navigate('/admin/invoice/new')}
              />
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <th className="px-3 py-3 md:px-6 font-medium">Invoice Details</th>
                  <th className="px-3 py-3 md:px-6 font-medium hidden sm:table-cell">Client &amp; Site</th>
                  <th className="px-3 py-3 md:px-6 font-medium text-right">Amount</th>
                  <th className="px-3 py-3 md:px-6 font-medium text-center">Status</th>
                  <th className="px-3 py-3 md:px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                {filteredInvoices.map((inv) => {
                  const statusValue = (inv.status || 'PENDING').toUpperCase();
                  const statusOptions = [
                    { value: 'PENDING', label: 'Pending' },
                    { value: 'ONGOING', label: 'Ongoing' },
                    { value: 'COMPLETED', label: 'Completed' },
                    ...(statusValue === 'DRAFT' ? [{ value: 'DRAFT', label: 'Draft' }] : []),
                  ];
                  return (
                    <tr
                      key={inv.id}
                      className="hover:bg-zinc-50/80 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="px-3 py-3.5 md:px-6">
                        <div
                          className="font-semibold text-xs md:text-sm text-zinc-950 dark:text-zinc-50 truncate max-w-[140px] md:max-w-[220px]"
                          title={inv.invoice_no}
                        >
                          {inv.invoice_no}
                        </div>
                        <div className="text-[11px] md:text-xs font-mono text-zinc-500 dark:text-zinc-400 flex items-center mt-1">
                          <Calendar className="w-3 h-3 mr-1.5" />
                          {new Date(inv.invoice_date).toLocaleDateString('en-GB')}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 md:px-6 hidden sm:table-cell">
                        <div className="font-medium text-xs md:text-sm text-zinc-800 dark:text-zinc-200 flex items-center truncate">
                          <Building className="w-3.5 h-3.5 mr-2 text-zinc-400 shrink-0" />
                          <span className="truncate">{inv.client_name || 'N/A'}</span>
                        </div>
                        <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 flex items-center mt-1">
                          <MapPin className="w-3 h-3 mr-1.5" />
                          <span className="truncate">Site ID: {inv.site_id || 'N/A'}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 md:px-6 text-right font-mono font-semibold text-xs md:text-sm text-zinc-950 dark:text-zinc-50">
                        ₹{parseFloat(String(inv.total_amount)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-3.5 md:px-6 text-center">
                        <div className="inline-block min-w-[130px] text-left">
                          <Selector
                            label={`Status for ${inv.invoice_no}`}
                            isLabelHidden
                            size="sm"
                            variant="secondary"
                            value={statusValue}
                            options={statusOptions}
                            onChange={(val) => handleStatusChange(inv.id, val)}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3.5 md:px-6 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<FileText className="w-3.5 h-3.5" />}
                            label="PDF"
                            onClick={() => handleDownload(inv.id, 'pdf')}
                            tooltip="Download PDF"
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<FileSpreadsheet className="w-3.5 h-3.5" />}
                            label="Excel"
                            onClick={() => handleDownload(inv.id, 'excel')}
                            tooltip="Download Excel"
                          />
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label="Edit invoice"
                            icon={<Edit className="w-4 h-4" />}
                            onClick={() => navigate(`/admin/invoice/${inv.id}/edit`)}
                            tooltip="Edit"
                          />
                          <IconButton
                            variant="destructive"
                            size="sm"
                            label="Delete invoice"
                            icon={<Trash2 className="w-4 h-4" />}
                            onClick={() => handleDelete(inv.id)}
                            tooltip="Delete"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <AppModal
        isOpen={excelModalOpen}
        onClose={() => setExcelModalOpen(false)}
        title="Paste from Excel"
        subtitle="Client Name | Address | Site Details | Client Project | Site ID | Location | Item Description | Qty | Rate"
        width={640}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button
              variant="secondary"
              label="Cancel"
              onClick={() => setExcelModalOpen(false)}
            />
            <Button
              variant="primary"
              icon={<FileSpreadsheet className="w-4 h-4" />}
              label="Fill Invoice"
              onClick={handleExcelPaste}
            />
          </div>
        }
      >
        <TextArea
          label="Tab-separated Excel Rows"
          value={pasteData}
          onChange={setPasteData}
          rows={9}
          width="100%"
          placeholder="e.g. HDFC Bank	Mumbai	ATM Maintenance	..."
        />
      </AppModal>
    </div>
  );
};

export default Dashboard;
