import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Badge } from '@astryxdesign/core/Badge';
import { LoadingView } from '../components/ui/AstryxUI';
import { Save, Plus, Trash2, ArrowLeft, FileText, FileSpreadsheet, Undo, Redo } from 'lucide-react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import toast from 'react-hot-toast';
import api, { extractApiError } from '../utils/api';
import SignatureUploader from '../components/SignatureUploader';

const getAmountInWords = (amount: number): string => {
  if (!amount || amount === 0) return '';
  const num = Math.floor(amount);
  const point = Math.round((amount - num) * 100);

  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return `${a[n] ?? ''} `;
    let s = `${b[Math.floor(n / 10)] ?? ''} `;
    if (n % 10 > 0) s += `${a[n % 10] ?? ''} `;
    return s;
  };

  let res = '';
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundred = Math.floor((num % 1000) / 100);
  const rest = num % 100;

  if (crore > 0) res += `${inWords(crore)}Crore `;
  if (lakh > 0) res += `${inWords(lakh)}Lakh `;
  if (thousand > 0) res += `${inWords(thousand)}Thousand `;
  if (hundred > 0) res += `${inWords(hundred)}Hundred `;
  if (rest > 0) res += inWords(rest);

  res = res.trim();
  if (res.length > 0) res += ' Rupees';

  if (point > 0) {
    if (res.length > 0) res += ' and ';
    res += `${inWords(point).trim()} Paise`;
  }

  if (res.length > 0) res += ' Only.';

  return res;
};

const DEFAULT_TERMS: string[] = [
  'This bill is raised for the services/charges mentioned above.',
  'Payment shall be made to the bank account details mentioned in this invoice.',
  'Any applicable taxes, statutory deductions, or withholding shall be dealt with as mutually agreed between the parties.',
  'Any discrepancy in this bill should be communicated to the vendor within 7 days of receipt.',
  'This invoice is subject to mutual confirmation of the services/charges and supporting site records, where applicable.',
];

const parseTerms = (terms: unknown): string[] => {
  if (!terms) return DEFAULT_TERMS;
  if (Array.isArray(terms)) return terms.map((t) => String(t));
  if (typeof terms === 'string') {
    try {
      const parsed: unknown = JSON.parse(terms);
      if (Array.isArray(parsed)) return parsed.map((t) => String(t));
      if (typeof parsed === 'string') {
        try {
          const secondParse: unknown = JSON.parse(parsed);
          if (Array.isArray(secondParse)) return secondParse.map((t) => String(t));
        } catch {
          return [parsed];
        }
      }
    } catch (e) {
      console.warn('Could not parse terms_conditions as JSON, using default:', e);
      return DEFAULT_TERMS;
    }
  }
  return DEFAULT_TERMS;
};

const createItemId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

const strOrEmpty = z.union([z.string(), z.number()]).nullable().optional().transform((v) => (v == null ? '' : String(v)));

const InvoiceDataSchema = z.object({
  invoice_no: strOrEmpty,
  invoice_date: strOrEmpty,
  payment_terms: z.string().nullable().optional().transform((v) => v || 'As mutually agreed'),
  client_name: strOrEmpty,
  client_address: strOrEmpty,
  project_site_details: strOrEmpty,
  client_project: strOrEmpty,
  site_id: strOrEmpty,
  location: strOrEmpty,
  amount_in_words: strOrEmpty,
  status: z.string().nullable().optional().transform((v) => v || 'PENDING'),
  signature_image: z.string().nullable().optional().transform((v) => (v === '' || v === undefined ? null : v)),
  terms_conditions: z.array(z.string()).optional(),
});

const InvoiceVendorSchema = z.object({
  name: strOrEmpty,
  address: strOrEmpty,
  contact_no: strOrEmpty,
  email: strOrEmpty,
  pan_no: strOrEmpty,
  bank_holder_name: strOrEmpty,
  bank_name: strOrEmpty,
  account_no: strOrEmpty,
  ifsc_code: strOrEmpty,
  bank_address: strOrEmpty,
  signature_image: strOrEmpty,
});

const InvoiceItemSchema = z.object({
  id: z.union([z.string(), z.number()]).optional().transform((v) => v ?? createItemId()),
  description: strOrEmpty,
  qty: z.union([z.number(), z.string()]).optional().transform((v) => (v === undefined || v === null ? 1 : v)),
  rate: z.union([z.number(), z.string()]).optional().transform((v) => (v === undefined || v === null ? 0 : v)),
  amount: z.union([z.number(), z.string()]).optional().transform((v) => (v === undefined || v === null ? 0 : v)),
  project_site_details: strOrEmpty,
  client_project: strOrEmpty,
  site_id: strOrEmpty,
  location: strOrEmpty,
});

type InvoiceDataState = z.infer<typeof InvoiceDataSchema> & { terms_conditions: string[] };
type InvoiceVendorState = z.infer<typeof InvoiceVendorSchema>;
type InvoiceItemRow = z.infer<typeof InvoiceItemSchema>;

interface HistorySnapshot {
  invoice: InvoiceDataState;
  vendor: InvoiceVendorState;
  items: InvoiceItemRow[];
}

function safeParseJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

const DEFAULT_INVOICE = (): InvoiceDataState => ({
  invoice_no: '',
  invoice_date: new Date().toISOString().split('T')[0] || '',
  payment_terms: 'As mutually agreed',
  client_name: '',
  client_address: '',
  project_site_details: '',
  client_project: '',
  site_id: '',
  location: '',
  amount_in_words: '',
  status: 'PENDING',
  signature_image: null,
  terms_conditions: DEFAULT_TERMS,
});

const DEFAULT_VENDOR = (): InvoiceVendorState => ({
  name: '',
  address: '',
  contact_no: '',
  email: '',
  pan_no: '',
  bank_holder_name: '',
  bank_name: '',
  account_no: '',
  ifsc_code: '',
  bank_address: '',
  signature_image: '',
});

const InvoiceForm: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(Boolean(id));
  const [saving, setSaving] = useState<boolean>(false);

  const [invoice, setInvoice] = useState<InvoiceDataState>(() => {
    if (!id) {
      const parsed = InvoiceDataSchema.safeParse(safeParseJson('draft_invoice'));
      if (parsed.success) {
        return {
          ...parsed.data,
          terms_conditions:
            parsed.data.terms_conditions && parsed.data.terms_conditions.length > 0
              ? parsed.data.terms_conditions
              : DEFAULT_TERMS,
        };
      }
    }
    return DEFAULT_INVOICE();
  });

  const [vendor, setVendor] = useState<InvoiceVendorState>(() => {
    if (!id) {
      const parsed = InvoiceVendorSchema.safeParse(safeParseJson('draft_vendor'));
      if (parsed.success) return parsed.data;
    }
    return DEFAULT_VENDOR();
  });

  const [items, setItems] = useState<InvoiceItemRow[]>(() => {
    if (!id) {
      const parsed = z.array(InvoiceItemSchema).safeParse(safeParseJson('draft_items'));
      if (parsed.success && parsed.data.length > 0) return parsed.data;
    }
    return [
      {
        id: createItemId(),
        description: '',
        qty: 1,
        rate: 0,
        amount: 0,
        project_site_details: '',
        client_project: '',
        site_id: '',
        location: '',
      },
    ];
  });

  const calculateTotal = (rows: ReadonlyArray<InvoiceItemRow> = items): number =>
    rows.reduce((sum, item) => sum + (parseFloat(String(item.amount)) || 0), 0);

  useEffect(() => {
    if (!id && invoice.invoice_no) {
      localStorage.setItem('draft_invoice', JSON.stringify(invoice));
    }
  }, [invoice, id]);

  useEffect(() => {
    if (!id && vendor.name) {
      localStorage.setItem('draft_vendor', JSON.stringify(vendor));
    }
  }, [vendor, id]);

  useEffect(() => {
    if (!id && items.length > 1) {
      localStorage.setItem('draft_items', JSON.stringify(items));
    }
  }, [items, id]);

  const fetchVendor = async (): Promise<void> => {
    try {
      const res = await api.get<unknown>('/vendors');
      const parsed = InvoiceVendorSchema.safeParse(res.data);
      if (parsed.success && Object.values(parsed.data).some((v) => v !== '')) {
        setVendor((prev) => ({
          ...prev,
          ...parsed.data,
          signature_image: parsed.data.signature_image || prev.signature_image,
        }));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const generateInvoiceNumber = async (): Promise<void> => {
    try {
      const res = await api.get<{ next_invoice_no?: string }>('/next-invoice-no');
      setInvoice((prev) => ({ ...prev, invoice_no: res.data?.next_invoice_no || '' }));
    } catch (err) {
      console.error('Failed to get next invoice no:', err);
      const year = new Date().getFullYear();
      setInvoice((prev) => ({ ...prev, invoice_no: `${year}-${year + 1}-001` }));
    }
  };

  const fetchInvoice = async (invoiceId: string): Promise<void> => {
    try {
      const res = await api.get<unknown>(`/invoices/${invoiceId}`);
      const ApiInvoiceSchema = InvoiceDataSchema.extend({
        terms_conditions: z.unknown().optional(),
        items: z.array(InvoiceItemSchema).optional(),
      });
      const parsed = ApiInvoiceSchema.safeParse(res.data);
      if (!parsed.success) {
        toast.error('Failed to parse invoice details');
        return;
      }
      const { items: fetchedItems, terms_conditions: rawTerms, ...invData } = parsed.data;
      const safeTerms = parseTerms(rawTerms);

      setInvoice((prev) => ({
        ...prev,
        ...invData,
        terms_conditions: safeTerms,
      }));

      if (fetchedItems && fetchedItems.length > 0) {
        setItems(fetchedItems);
      }
    } catch (err) {
      console.error('Error loading invoice:', err);
      toast.error('Failed to load invoice details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVendor();
    if (id) {
      fetchInvoice(id);
    } else {
      generateInvoiceNumber();
    }
  }, [id]);

  useEffect(() => {
    const total = items.reduce((sum, item) => sum + (parseFloat(String(item.amount)) || 0), 0);
    setInvoice((prev) => ({
      ...prev,
      amount_in_words: getAmountInWords(total),
    }));
  }, [items]);

  const historyRef = useRef<HistorySnapshot[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const isUndoRedoRef = useRef<boolean>(false);

  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);

  useEffect(() => {
    if (loading) return;

    if (isUndoRedoRef.current) {
      isUndoRedoRef.current = false;
      return;
    }

    const timeout = setTimeout(() => {
      const currentHistory = historyRef.current;
      const currentIndex = historyIndexRef.current;

      const newHistory = currentHistory.slice(0, currentIndex + 1);

      const newState: HistorySnapshot = {
        invoice: structuredClone(invoice),
        vendor: structuredClone(vendor),
        items: structuredClone(items),
      };

      const lastState = newHistory[newHistory.length - 1];
      if (lastState && JSON.stringify(lastState) === JSON.stringify(newState)) {
        return;
      }

      newHistory.push(newState);
      if (newHistory.length > 50) newHistory.shift();

      historyRef.current = newHistory;
      historyIndexRef.current = newHistory.length - 1;

      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    }, 500);

    return () => clearTimeout(timeout);
  }, [invoice, vendor, items, loading]);

  const handleUndo = (): void => {
    if (historyIndexRef.current > 0) {
      isUndoRedoRef.current = true;
      historyIndexRef.current -= 1;

      const prevState = historyRef.current[historyIndexRef.current];
      if (prevState) {
        setInvoice(prevState.invoice);
        setVendor(prevState.vendor);
        setItems(prevState.items);
      }

      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    }
  };

  const handleRedo = (): void => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      isUndoRedoRef.current = true;
      historyIndexRef.current += 1;

      const nextState = historyRef.current[historyIndexRef.current];
      if (nextState) {
        setInvoice(nextState.invoice);
        setVendor(nextState.vendor);
        setItems(nextState.items);
      }

      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    }
  };

  const setInvoiceField = <K extends keyof InvoiceDataState>(
    name: K,
    value: InvoiceDataState[K],
  ): void => {
    setInvoice((prev) => ({ ...prev, [name]: value }));
  };

  const setVendorField = <K extends keyof InvoiceVendorState>(
    name: K,
    value: InvoiceVendorState[K],
  ): void => {
    setVendor((prev) => ({ ...prev, [name]: value }));
  };

  const handleItemChange = (
    itemId: string | number,
    field: keyof InvoiceItemRow,
    value: string | number,
  ): void => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const updatedItem: InvoiceItemRow = { ...item, [field]: value };
        if (field === 'qty' || field === 'rate') {
          updatedItem.amount =
            (parseFloat(String(updatedItem.qty)) || 0) *
            (parseFloat(String(updatedItem.rate)) || 0);
        }
        return updatedItem;
      }),
    );
  };

  const addItem = (): void => {
    setItems((prev) => [
      ...prev,
      {
        id: createItemId(),
        description: '',
        qty: 1,
        rate: 0,
        amount: 0,
        project_site_details: '',
        client_project: '',
        site_id: '',
        location: '',
      },
    ]);
  };

  const removeItem = (itemId: string | number): void => {
    if (items.length > 1) {
      setItems((prev) => prev.filter((item) => item.id !== itemId));
    }
  };

  const handleSubmit = async (): Promise<void> => {
    setSaving(true);
    try {
      await api.post('/vendors', vendor);

      const firstItem = items[0];
      const payload = {
        ...invoice,
        project_site_details: invoice.project_site_details || firstItem?.project_site_details || '',
        client_project: invoice.client_project || firstItem?.client_project || '',
        site_id: invoice.site_id || firstItem?.site_id || '',
        location: invoice.location || firstItem?.location || '',
        total_amount: calculateTotal(),
        items: items.map((item, index) => ({ ...item, sr_no: index + 1 })),
        terms_conditions: JSON.stringify(invoice.terms_conditions),
      };

      if (id) {
        await api.put(`/invoices/${id}`, payload);
        toast.success('Invoice updated successfully');
      } else {
        const res = await api.post<{ id: number }>('/invoices', payload);
        toast.success('Invoice created successfully');
        localStorage.removeItem('draft_invoice');
        localStorage.removeItem('draft_vendor');
        localStorage.removeItem('draft_items');
        navigate(`/admin/invoice/${res.data.id}/edit`, { replace: true });
      }
    } catch (err) {
      console.error(err);
      toast.error(`Failed to save invoice: ${extractApiError(err, 'Unknown error')}`);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingView label="Loading invoice..." />;

  return (
    <div className="w-full pb-20 font-sans pt-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <Button
          variant="ghost"
          size="md"
          icon={<ArrowLeft className="w-4 h-4" />}
          label="Back to Invoices"
          onClick={() => navigate('/admin/invoices')}
        />
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 p-1 gap-1">
            <IconButton
              variant="ghost"
              size="sm"
              label="Undo"
              tooltip="Undo"
              isDisabled={!canUndo}
              icon={<Undo className="w-4 h-4" />}
              onClick={handleUndo}
            />
            <IconButton
              variant="ghost"
              size="sm"
              label="Redo"
              tooltip="Redo"
              isDisabled={!canRedo}
              icon={<Redo className="w-4 h-4" />}
              onClick={handleRedo}
            />
          </div>
          {id && (
            <>
              <Button
                variant="secondary"
                size="md"
                icon={<FileText className="w-4 h-4" />}
                label="PDF"
                onClick={() => {
                  window.location.href = `${import.meta.env.VITE_API_URL || '/invoice_backend/api'}/invoices/${id}/pdf`;
                }}
              />
              <Button
                variant="secondary"
                size="md"
                icon={<FileSpreadsheet className="w-4 h-4" />}
                label="Excel"
                onClick={() => {
                  window.location.href = `${import.meta.env.VITE_API_URL || '/invoice_backend/api'}/invoices/${id}/excel`;
                }}
              />
            </>
          )}
          <Button
            variant="primary"
            size="md"
            isLoading={saving}
            icon={<Save className="w-4 h-4" />}
            label={saving ? 'Saving...' : 'Save Invoice'}
            onClick={handleSubmit}
          />
        </div>
      </div>

      <div className="space-y-6">
        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-400 mb-1">
              Billing Document
            </div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-zinc-950 dark:text-zinc-50">
              INVOICE
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">Service Bill Details</p>
          </div>
          <div className="flex flex-col items-end gap-3 w-full sm:w-auto">
            <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
              <span className="text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Invoice No:
              </span>
              <input
                type="text"
                name="invoice_no"
                value={invoice.invoice_no}
                disabled
                className="border border-zinc-200 dark:border-white/10 rounded-lg px-3 py-1.5 bg-zinc-50 dark:bg-white/5 text-zinc-500 dark:text-zinc-400 font-mono text-sm font-medium w-44 text-right cursor-not-allowed"
              />
            </div>
            <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
              <span className="text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Date:
              </span>
              <DatePicker
                selected={
                  invoice.invoice_date && !isNaN(new Date(invoice.invoice_date).getTime())
                    ? new Date(invoice.invoice_date)
                    : null
                }
                onChange={(date: Date | null) => {
                  if (date) {
                    const offset = date.getTimezoneOffset() * 60000;
                    const localDate = new Date(date.getTime() - offset);
                    const formattedDate = localDate.toISOString().split('T')[0] || '';
                    setInvoiceField('invoice_date', formattedDate);
                  } else {
                    setInvoiceField('invoice_date', '');
                  }
                }}
                dateFormat="dd/MM/yyyy"
                popperClassName="z-[60]"
                className="border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg px-3 py-1.5 text-sm font-mono focus:border-[#3E0F8D] dark:focus:border-[#9564DD] outline-none w-44 text-right"
                wrapperClassName="w-44"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card p-6">
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50 mb-4 border-b border-zinc-200/70 dark:border-white/10 pb-2.5">
              Vendor Details
            </h2>
            <div className="space-y-4">
              <TextInput
                label="Vendor Name"
                value={vendor.name}
                onChange={(val) => setVendorField('name', val)}
                placeholder="Enter vendor name"
                width="100%"
              />
              <TextArea
                label="Address"
                value={vendor.address}
                onChange={(val) => setVendorField('address', val)}
                placeholder="Enter vendor address"
                rows={2}
                width="100%"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextInput
                  label="Contact No"
                  value={vendor.contact_no}
                  onChange={(val) => setVendorField('contact_no', val)}
                  placeholder="Contact number"
                  width="100%"
                />
                <TextInput
                  type="email"
                  label="Email ID"
                  value={vendor.email}
                  onChange={(val) => setVendorField('email', val)}
                  placeholder="vendor@example.com"
                  width="100%"
                />
              </div>
              <TextInput
                label="PAN No"
                value={vendor.pan_no}
                onChange={(val) => setVendorField('pan_no', val)}
                placeholder="ABCDE1234F"
                width="100%"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card p-6">
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50 mb-4 border-b border-zinc-200/70 dark:border-white/10 pb-2.5">
              Bill To (Client)
            </h2>
            <div className="space-y-4">
              <TextInput
                label="Client Name"
                value={invoice.client_name}
                onChange={(val) => setInvoiceField('client_name', val)}
                placeholder="Enter client name"
                width="100%"
              />
              <TextArea
                label="Client Address"
                value={invoice.client_address}
                onChange={(val) => setInvoiceField('client_address', val)}
                placeholder="Enter client address"
                rows={2}
                width="100%"
              />
              <TextInput
                label="Payment Terms"
                value={invoice.payment_terms}
                onChange={(val) => setInvoiceField('payment_terms', val)}
                placeholder="e.g. As mutually agreed"
                width="100%"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/90 dark:bg-white/[0.04] flex justify-between items-center">
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">Line Items</h2>
              <Badge variant="purple" label={`${items.length} ${items.length === 1 ? 'Item' : 'Items'}`} />
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              label="Add Item"
              onClick={addItem}
            />
          </div>

          <div className="p-4 sm:p-6 bg-zinc-50/60 dark:bg-white/[0.02] space-y-4">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#16161B] p-4 sm:p-5 relative shadow-theme-xs"
              >
                <div className="flex items-center justify-between mb-4">
                  <Badge variant="neutral" label={`Line #${idx + 1}`} />
                  <IconButton
                    variant="destructive"
                    size="sm"
                    label="Remove item"
                    tooltip="Remove item"
                    isDisabled={items.length <= 1}
                    icon={<Trash2 className="w-4 h-4" />}
                    onClick={() => removeItem(item.id)}
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5 space-y-3">
                    <TextInput
                      label="Project / Site Details"
                      value={item.project_site_details}
                      onChange={(val) => handleItemChange(item.id, 'project_site_details', val)}
                      placeholder="Site Name"
                      width="100%"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <TextInput
                        label="Client Project"
                        value={item.client_project}
                        onChange={(val) => handleItemChange(item.id, 'client_project', val)}
                        placeholder="Project"
                        width="100%"
                      />
                      <TextInput
                        label="Site ID"
                        value={item.site_id}
                        onChange={(val) => handleItemChange(item.id, 'site_id', val)}
                        placeholder="ID"
                        width="100%"
                      />
                    </div>
                    <TextInput
                      label="Location"
                      value={item.location}
                      onChange={(val) => handleItemChange(item.id, 'location', val)}
                      placeholder="Location"
                      width="100%"
                    />
                  </div>

                  <div className="lg:col-span-4">
                    <TextArea
                      label="Description"
                      value={item.description}
                      onChange={(val) => handleItemChange(item.id, 'description', val)}
                      placeholder="Enter detailed description..."
                      rows={6}
                      width="100%"
                    />
                  </div>

                  <div className="lg:col-span-3 flex flex-col justify-between space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                          Qty
                        </label>
                        <input
                          type="number"
                          value={item.qty}
                          onChange={(e) => handleItemChange(item.id, 'qty', e.target.value)}
                          className="w-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg px-3 py-2 text-sm text-right outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
                          min="1"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                          Rate (₹)
                        </label>
                        <input
                          type="number"
                          value={item.rate}
                          onChange={(e) => handleItemChange(item.id, 'rate', e.target.value)}
                          className="w-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg px-3 py-2 text-sm text-right outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
                          step="0.01"
                        />
                      </div>
                    </div>
                    <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] p-3.5 text-right flex flex-col justify-end">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                        Amount
                      </span>
                      <div className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
                        ₹{parseFloat(String(item.amount || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}

            <div className="mt-6 flex flex-col sm:flex-row justify-end items-stretch sm:items-center gap-4 rounded-xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#16161B] p-4 sm:p-6 shadow-theme-xs">
              <div className="flex-1">
                <label className="block text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Amount in Words
                </label>
                <div className="font-medium text-sm text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-white/5 px-3.5 py-2.5 rounded-lg border border-zinc-200/70 dark:border-white/10">
                  {invoice.amount_in_words || 'Zero Rupees Only.'}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                  Total Amount
                </div>
                <div className="font-display text-3xl font-extrabold text-zinc-950 dark:text-zinc-50">
                  ₹{calculateTotal().toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card p-6">
          <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50 mb-4 border-b border-zinc-200/70 dark:border-white/10 pb-2.5">
            Bank / Payment Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <TextInput
                label="Account Holder Name"
                value={vendor.bank_holder_name}
                onChange={(val) => setVendorField('bank_holder_name', val)}
                width="100%"
              />
            </div>
            <TextInput
              label="Bank Name"
              value={vendor.bank_name}
              onChange={(val) => setVendorField('bank_name', val)}
              width="100%"
            />
            <TextInput
              label="Account No."
              value={vendor.account_no}
              onChange={(val) => setVendorField('account_no', val)}
              width="100%"
            />
            <TextInput
              label="IFSC Code"
              value={vendor.ifsc_code}
              onChange={(val) => setVendorField('ifsc_code', val)}
              width="100%"
            />
            <div className="sm:col-span-2 md:col-span-3">
              <TextInput
                label="Bank Address"
                value={vendor.bank_address}
                onChange={(val) => setVendorField('bank_address', val)}
                width="100%"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card p-6">
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50 mb-4 border-b border-zinc-200/70 dark:border-white/10 pb-2.5">
              Terms &amp; Conditions
            </h2>
            <div className="space-y-3">
              {(Array.isArray(invoice.terms_conditions) ? invoice.terms_conditions : DEFAULT_TERMS).map(
                (term, i) => (
                  <div key={i} className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-bold text-zinc-500 dark:text-zinc-400 w-5 shrink-0">
                      0{i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <TextInput
                        label={`Term ${i + 1}`}
                        isLabelHidden
                        value={term}
                        onChange={(val) => {
                          const currentTerms = Array.isArray(invoice.terms_conditions)
                            ? [...invoice.terms_conditions]
                            : [...DEFAULT_TERMS];
                          currentTerms[i] = val;
                          setInvoice((prev) => ({ ...prev, terms_conditions: currentTerms }));
                        }}
                        width="100%"
                      />
                    </div>
                  </div>
                ),
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card p-6 flex flex-col justify-between">
            <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50 mb-4 border-b border-zinc-200/70 dark:border-white/10 pb-2.5">
              Signatures
            </h2>
            <div className="flex-1 flex flex-col sm:flex-row gap-6 justify-between items-center text-center mt-2">
              <div className="flex flex-col items-center w-full">
                <span className="text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3">
                  Vendor / Authorized Signatory
                </span>
                <div className="h-28 flex items-center justify-center w-full border-2 border-dashed border-zinc-300 dark:border-white/15 rounded-xl bg-zinc-50 dark:bg-white/[0.03] mb-3 px-2">
                  <SignatureUploader
                    signature={invoice.signature_image ?? vendor.signature_image}
                    setSignature={(sig) => setInvoice((prev) => ({ ...prev, signature_image: sig }))}
                    inline={true}
                  />
                </div>
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {vendor.name || 'Vendor Name'}
                </span>
              </div>
              <div className="w-px h-full bg-zinc-200 dark:bg-white/10 hidden sm:block" />
              <div className="flex flex-col items-center w-full h-full justify-end">
                <span className="text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-12">
                  Customer Acknowledgement
                </span>
                <div className="w-full border-b border-zinc-300 dark:border-white/20 mt-auto mb-2" />
                <span className="text-xs font-mono text-zinc-400">Signature</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default InvoiceForm;
