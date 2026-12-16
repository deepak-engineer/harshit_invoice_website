import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@astryxdesign/core/Button';
import { ImportHolidaysCsvSchema } from '@crons/shared';
import toast from 'react-hot-toast';
import { AppModal } from '../../../components/ui/AstryxUI';
import { importHolidaysCsv } from '../api/payrollApi';

const CsvFormSchema = z.object({
  csv: z.string().trim().min(5, 'Paste valid CSV rows (state_code,holiday_date,name)'),
  replace_year: z.string().trim().optional(),
});

export const HolidayCsvModal = ({ isOpen, onClose, onSaved }) => {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(CsvFormSchema),
    defaultValues: {
      csv: 'state_code,holiday_date,name\nDelhi,2027-01-26,Republic Day',
      replace_year: '',
    },
  });

  const onSubmit = async (vals) => {
    const payload = { csv: vals.csv };
    if (vals.replace_year && /^\d{4}$/.test(vals.replace_year)) {
      payload.replace_year = Number(vals.replace_year);
    }
    const parsed = ImportHolidaysCsvSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Invalid CSV payload');
      return;
    }
    try {
      const res = await importHolidaysCsv(parsed.data);
      toast.success(`Imported ${res.inserted || res.imported || 0} holidays.`);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'CSV import failed');
    }
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title="Import Holidays CSV"
      subtitle="Columns: state_code,holiday_date (YYYY-MM-DD),name"
      width={560}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button type="submit" form="holiday-csv-form" variant="primary" label="Import CSV" isLoading={isSubmitting} />
        </div>
      }
    >
      <form id="holiday-csv-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label htmlFor="hol-replace-year" className="block text-xs font-mono uppercase font-semibold mb-1">
            Replace Year (optional YYYY)
          </label>
          <input
            id="hol-replace-year"
            type="text"
            placeholder="2027"
            className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 text-sm font-mono"
            {...register('replace_year')}
          />
        </div>
        <div>
          <label htmlFor="hol-csv-text" className="block text-xs font-mono uppercase font-semibold mb-1">
            CSV Data
          </label>
          <textarea
            id="hol-csv-text"
            rows={7}
            className="w-full p-3 rounded-lg border border-zinc-300 dark:border-white/20 text-xs font-mono"
            {...register('csv')}
          />
          {errors.csv && <p className="text-xs text-red-600 mt-1">{errors.csv.message}</p>}
        </div>
      </form>
    </AppModal>
  );
};

export default HolidayCsvModal;
