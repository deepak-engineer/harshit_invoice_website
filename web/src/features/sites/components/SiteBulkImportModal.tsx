import React, { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextArea } from '@astryxdesign/core/TextArea';
import toast from 'react-hot-toast';
import api, { extractApiError } from '../../../utils/api';
import { AppModal } from '../../../components/ui/AstryxUI';

interface BulkSiteInputRow {
  name: string;
  code: string;
  state: string;
  city?: string;
  address: string;
}

export interface SiteBulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}

export const SiteBulkImportModal: React.FC<SiteBulkImportModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const [bulkData, setBulkData] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    const lines = bulkData.trim().split(/\r?\n/);
    const sites: BulkSiteInputRow[] = [];
    lines.forEach((line) => {
      const cols = line.split('\t');
      const firstCol = cols[0]?.trim();
      if (!firstCol) return;
      const c0 = firstCol.toLowerCase();
      const c1 = (cols[1] || '').trim().toLowerCase();
      if (c0 === 'bank name' || c1 === 'atm id' || c1 === 'branch code') return;
      if (cols.length >= 7) {
        sites.push({
          name: firstCol,
          code: cols[1]?.trim() || '',
          state: cols[4]?.trim() || '',
          city: cols[5]?.trim() || '',
          address: cols[6]?.trim() || '',
        });
      } else if (cols.length >= 2) {
        sites.push({
          name: firstCol,
          code: cols[1]?.trim() || '',
          state: cols[2]?.trim() || '',
          address: cols[3]?.trim() || '',
        });
      }
    });

    if (sites.length === 0) {
      toast.error('Paste valid tab-separated site rows.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.post<{ added?: number }>('/admin/sites/bulk', { sites });
      toast.success(`Added ${res.data?.added ?? sites.length} sites.`);
      setBulkData('');
      onImported();
      onClose();
    } catch (err) {
      toast.error(extractApiError(err, 'Bulk import failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title="Bulk Add Sites (Excel Paste)"
      subtitle="Name | Branch Code | State | Address (tab-separated)"
      width={580}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button type="submit" form="site-bulk-import-form" variant="primary" isLoading={saving} label="Import Sites" />
        </div>
      }
    >
      <form id="site-bulk-import-form" onSubmit={handleSubmit}>
        <TextArea
          label="Tab-separated rows"
          value={bulkData}
          onChange={setBulkData}
          rows={8}
          width="100%"
          placeholder="HDFC Banmor	HDFC-BNM	Madhya Pradesh	Banmor"
        />
      </form>
    </AppModal>
  );
};

export default SiteBulkImportModal;
