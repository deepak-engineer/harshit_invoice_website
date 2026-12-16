import React, { useState, useEffect } from 'react';
import { z } from 'zod';
import { Save, CreditCard, Building, Lock, Settings } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Heading } from '@astryxdesign/core/Heading';
import { Banner } from '@astryxdesign/core/Banner';
import { PageHeader, LoadingView } from '../components/ui/AstryxUI';
import SignatureUploader from '../components/SignatureUploader';
import api, { extractApiError } from '../utils/api';

const nullableString = z
  .string()
  .nullable()
  .optional()
  .transform((v) => v ?? '');

const VendorSchema = z.object({
  name: nullableString,
  address: nullableString,
  email: nullableString,
  pan_no: nullableString,
  bank_holder_name: nullableString,
  bank_name: nullableString,
  account_no: nullableString,
  ifsc_code: nullableString,
  bank_address: nullableString,
  signature_image: nullableString,
});

type VendorFormState = z.infer<typeof VendorSchema>;

const VendorSettings: React.FC = () => {
  const [vendor, setVendor] = useState<VendorFormState>({
    name: '',
    address: '',
    email: '',
    pan_no: '',
    bank_holder_name: '',
    bank_name: '',
    account_no: '',
    ifsc_code: '',
    bank_address: '',
    signature_image: '',
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const isSuperAdmin = localStorage.getItem('is_super_admin') === 'true';
  const [adminCreds, setAdminCreds] = useState<{ username: string; password: string }>({
    username: '',
    password: '',
  });
  const [savingCreds, setSavingCreds] = useState<boolean>(false);

  const handleAdminSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    if (!adminCreds.username && !adminCreds.password) {
      toast.error('Please enter a new username or password');
      return;
    }
    setSavingCreds(true);
    try {
      const res = await api.post<{ message?: string }>('/admin/update-credentials', adminCreds);
      toast.success(res.data?.message || 'Credentials updated successfully');
      setAdminCreds({ username: '', password: '' });
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to update credentials'));
    } finally {
      setSavingCreds(false);
    }
  };

  const fetchVendor = async (): Promise<void> => {
    try {
      const res = await api.get<unknown>('/vendors');
      const parsed = VendorSchema.safeParse(res.data);
      if (parsed.success && Object.values(parsed.data).some((v) => v !== '')) {
        setVendor(parsed.data);
      }
    } catch (err) {
      console.error('Failed to fetch vendor', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVendor();
  }, []);

  const setField =
    (key: keyof VendorFormState) =>
    (val: string): void => {
      setVendor((prev) => ({ ...prev, [key]: val }));
    };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/vendors', vendor);
      toast.success('Vendor details saved successfully!');
    } catch (err) {
      toast.error(extractApiError(err, 'Error saving details.'));
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="max-w-xl mx-auto mt-16">
        <Banner
          status="error"
          title="Access Denied"
          description="Only Super Admins can access the Settings page."
          collapsible={false}
        />
      </div>
    );
  }

  if (loading) return <LoadingView label="Loading vendor settings..." />;

  return (
    <div className="w-full space-y-6 pb-20">
      <PageHeader
        eyebrow="10 // Configuration"
        title="Vendor Settings"
        subtitle="Default company, banking, and signatory details for your invoices"
        icon={Settings}
      />

      <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] p-6 shadow-card">
        <div className="flex items-center gap-2.5 border-b border-zinc-200/70 dark:border-white/10 pb-3 mb-5">
          <Lock className="w-4 h-4 text-[#3E0F8D] dark:text-[#9564DD]" />
          <Heading level={2} className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
            Admin Login Credentials
          </Heading>
        </div>
        <form onSubmit={handleAdminSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <TextInput
            label="New Username"
            value={adminCreds.username}
            onChange={(val) => setAdminCreds({ ...adminCreds, username: val })}
            placeholder="Leave blank to keep current"
            width="100%"
            size="md"
          />
          <TextInput
            type="password"
            label="New Password"
            value={adminCreds.password}
            onChange={(val) => setAdminCreds({ ...adminCreds, password: val })}
            placeholder="Leave blank to keep current"
            width="100%"
            size="md"
          />
          <div className="md:col-span-2 flex justify-end pt-1">
            <Button
              type="submit"
              variant="secondary"
              isLoading={savingCreds}
              icon={<Save className="w-4 h-4" />}
              label={savingCreds ? 'Updating...' : 'Update Login Details'}
            />
          </div>
        </form>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] p-6 shadow-card">
          <div className="flex items-center gap-2.5 border-b border-zinc-200/70 dark:border-white/10 pb-3 mb-5">
            <Building className="w-4 h-4 text-[#3E0F8D] dark:text-[#9564DD]" />
            <Heading level={2} className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Company Details
            </Heading>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <TextInput
              label="Company / Vendor Name"
              value={vendor.name}
              onChange={setField('name')}
              isRequired
              width="100%"
            />
            <TextInput
              type="email"
              label="Email"
              value={vendor.email}
              onChange={setField('email')}
              width="100%"
            />
            <TextInput
              label="PAN No."
              value={vendor.pan_no}
              onChange={setField('pan_no')}
              width="100%"
            />
            <div className="md:col-span-2">
              <TextArea
                label="Address"
                value={vendor.address}
                onChange={setField('address')}
                rows={3}
                width="100%"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] p-6 shadow-card">
          <div className="flex items-center gap-2.5 border-b border-zinc-200/70 dark:border-white/10 pb-3 mb-5">
            <CreditCard className="w-4 h-4 text-[#3E0F8D] dark:text-[#9564DD]" />
            <Heading level={2} className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Bank &amp; Payment Details
            </Heading>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <TextInput
              label="Account Holder Name"
              value={vendor.bank_holder_name}
              onChange={setField('bank_holder_name')}
              width="100%"
            />
            <TextInput
              label="Bank Name"
              value={vendor.bank_name}
              onChange={setField('bank_name')}
              width="100%"
            />
            <TextInput
              label="Account No."
              value={vendor.account_no}
              onChange={setField('account_no')}
              width="100%"
            />
            <TextInput
              label="IFSC Code"
              value={vendor.ifsc_code}
              onChange={setField('ifsc_code')}
              width="100%"
            />
            <div className="md:col-span-2">
              <TextArea
                label="Bank Address"
                value={vendor.bank_address}
                onChange={setField('bank_address')}
                rows={2}
                width="100%"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] p-6 shadow-card">
          <div className="border-b border-zinc-200/70 dark:border-white/10 pb-3 mb-5">
            <Heading level={2} className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Authorized Signatory
            </Heading>
          </div>
          <SignatureUploader
            signature={vendor.signature_image}
            setSignature={(sig) => setVendor((prev) => ({ ...prev, signature_image: sig }))}
            label="Default Vendor Signature"
          />
        </div>

        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            isLoading={saving}
            icon={<Save className="w-4 h-4" />}
            label={saving ? 'Saving...' : 'Save Settings'}
          />
        </div>
      </form>
    </div>
  );
};

export default VendorSettings;
