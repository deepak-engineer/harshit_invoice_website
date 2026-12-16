import React, { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@astryxdesign/core/Button';
import { Switch } from '@astryxdesign/core/Switch';
import {
  UpdatePayrollSettingsSchema,
  paiseFromRupeesString,
  type PayrollRuleVersion,
} from '@crons/shared';
import toast from 'react-hot-toast';
import { AppModal } from '../../../components/ui/AstryxUI';
import { extractApiError } from '../../../utils/api';
import { updatePayrollSettings } from '../api/payrollApi';

const SettingsFormSchema = z.object({
  half_day_rule: z.enum(['FLAT_PAISE', 'FACTOR_BP']),
  half_day_flat_rupees: z.string().trim().regex(/^\d+(?:\.\d{1,2})?$/, 'Enter valid positive INR amount'),
  half_day_factor_bp: z
    .string()
    .trim()
    .regex(/^\d+$/, 'Enter an integer between 0 and 10000')
    .refine((v) => {
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 && n <= 10000;
    }, 'Factor must be between 0 and 10000'),
  weekly_off_paid: z.boolean(),
  holiday_paid: z.boolean(),
});

type SettingsFormValues = z.infer<typeof SettingsFormSchema>;

export interface PayrollSettingsModalProps {
  isOpen: boolean;
  settings?: PayrollRuleVersion | null;
  onClose: () => void;
  onSaved: () => void;
}

export const PayrollSettingsModal: React.FC<PayrollSettingsModalProps> = ({
  isOpen,
  settings,
  onClose,
  onSaved,
}) => {
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SettingsFormValues>({
    resolver: zodResolver(SettingsFormSchema),
    defaultValues: {
      half_day_rule: 'FLAT_PAISE',
      half_day_flat_rupees: '300.00',
      half_day_factor_bp: '5000',
      weekly_off_paid: false,
      holiday_paid: true,
    },
  });

  useEffect(() => {
    if (isOpen && settings) {
      reset({
        half_day_rule: settings.half_day_rule || 'FLAT_PAISE',
        half_day_flat_rupees: (Number(settings.half_day_flat_paise ?? 30000) / 100).toFixed(2),
        half_day_factor_bp: String(Number(settings.half_day_factor_bp ?? 5000)),
        weekly_off_paid: Boolean(settings.weekly_off_paid),
        holiday_paid: Boolean(settings.holiday_paid),
      });
    }
  }, [isOpen, settings, reset]);

  const onSubmit = async (vals: SettingsFormValues): Promise<void> => {
    const parsed = UpdatePayrollSettingsSchema.safeParse({
      half_day_rule: vals.half_day_rule,
      half_day_flat_paise: paiseFromRupeesString(vals.half_day_flat_rupees),
      half_day_factor_bp: Number(vals.half_day_factor_bp),
      weekly_off_paid: vals.weekly_off_paid,
      holiday_paid: vals.holiday_paid,
      reason: 'Updated via Payroll Settings',
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || 'Invalid payroll rules');
      return;
    }
    try {
      await updatePayrollSettings(parsed.data);
      toast.success('Payroll policy settings updated.');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to update settings'));
    }
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title="Payroll Policy Rules"
      subtitle="Server-authoritative half-day and holiday pay configuration"
      width={480}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button type="submit" form="payroll-settings-form" variant="primary" label="Save Policy" isLoading={isSubmitting} />
        </div>
      }
    >
      <form id="payroll-settings-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label htmlFor="half-day-rule" className="block text-xs font-mono uppercase font-semibold mb-1">
            Half-Day Rule
          </label>
          <select id="half-day-rule" className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 text-sm" {...register('half_day_rule')}>
            <option value="FLAT_PAISE">Flat INR amount (legacy ₹300 default)</option>
            <option value="FACTOR_BP">Proportional factor (basis points of daily rate)</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="flat-inr" className="block text-xs font-mono uppercase font-semibold mb-1">Flat Half-Day (INR)</label>
            <input id="flat-inr" type="text" className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 text-sm font-mono" {...register('half_day_flat_rupees')} />
            {errors.half_day_flat_rupees && <p className="text-xs text-red-600 mt-1">{errors.half_day_flat_rupees.message}</p>}
          </div>
          <div>
            <label htmlFor="factor-bp" className="block text-xs font-mono uppercase font-semibold mb-1">Factor (bp, 5000 = 50%)</label>
            <input id="factor-bp" type="number" className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 text-sm font-mono" {...register('half_day_factor_bp')} />
            {errors.half_day_factor_bp && <p className="text-xs text-red-600 mt-1">{errors.half_day_factor_bp.message}</p>}
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <Controller
            name="weekly_off_paid"
            control={control}
            render={({ field }) => (
              <div className="flex items-center justify-between">
                <label htmlFor="sw-weekly-off" className="text-sm font-medium">Sundays paid when unworked</label>
                <Switch id="sw-weekly-off" label="Sundays paid" isLabelHidden value={field.value} onChange={field.onChange} />
              </div>
            )}
          />
          <Controller
            name="holiday_paid"
            control={control}
            render={({ field }) => (
              <div className="flex items-center justify-between">
                <label htmlFor="sw-holiday-paid" className="text-sm font-medium">Non-Sunday state holidays paid</label>
                <Switch id="sw-holiday-paid" label="State holidays paid" isLabelHidden value={field.value} onChange={field.onChange} />
              </div>
            )}
          />
        </div>
      </form>
    </AppModal>
  );
};

export default PayrollSettingsModal;
