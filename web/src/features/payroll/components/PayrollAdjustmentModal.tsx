import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@astryxdesign/core/Button';
import {
  CreatePayrollAdjustmentSchema,
  paiseFromRupeesString,
  type PayrollSummaryEmployee,
} from '@crons/shared';
import toast from 'react-hot-toast';
import { AppModal } from '../../../components/ui/AstryxUI';
import { extractApiError } from '../../../utils/api';
import { createPayrollAdjustment } from '../api/payrollApi';

const AdjustmentFormSchema = z.object({
  amount_rupees: z
    .string()
    .trim()
    .regex(/^-?\d+(?:\.\d{1,2})?$/, 'Enter valid signed INR amount (e.g. 500 or -250.00)'),
  reason: z.string().trim().min(3, 'Mandatory audit reason must be at least 3 characters').max(500),
});

type AdjustmentFormValues = z.infer<typeof AdjustmentFormSchema>;

export interface PayrollAdjustmentModalProps {
  employee: PayrollSummaryEmployee | null;
  yearMonth: string;
  onClose: () => void;
  onSaved: () => void;
}

export const PayrollAdjustmentModal: React.FC<PayrollAdjustmentModalProps> = ({
  employee,
  yearMonth,
  onClose,
  onSaved,
}) => {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdjustmentFormValues>({
    resolver: zodResolver(AdjustmentFormSchema),
    defaultValues: { amount_rupees: '', reason: '' },
  });

  useEffect(() => {
    reset({ amount_rupees: '', reason: '' });
  }, [employee, reset]);

  const onSubmit = async (values: AdjustmentFormValues): Promise<void> => {
    if (!employee) return;
    const amountPaise = paiseFromRupeesString(values.amount_rupees);
    const parsed = CreatePayrollAdjustmentSchema.safeParse({
      employee_id: employee.employee_id,
      year_month: yearMonth,
      amount_paise: amountPaise,
      reason: values.reason,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || 'Validation failed');
      return;
    }
    try {
      await createPayrollAdjustment(parsed.data);
      toast.success('Payroll adjustment recorded.');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(extractApiError(err, 'Adjustment failed'));
    }
  };

  const errorList = Object.values(errors).filter(
    (item): item is NonNullable<typeof item> => Boolean(item?.message),
  );

  return (
    <AppModal
      isOpen={Boolean(employee)}
      onClose={onClose}
      title={employee ? `Adjustment: ${employee.employee_name}` : 'Payroll Adjustment'}
      subtitle={`Period ${yearMonth} • Recorded in audit log`}
      width={460}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} isDisabled={isSubmitting} />
          <Button
            type="submit"
            form="payroll-adjustment-form"
            variant="primary"
            label="Save Adjustment"
            isLoading={isSubmitting}
          />
        </div>
      }
    >
      <form id="payroll-adjustment-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {errorList.length > 0 && (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-100">
            <strong className="block font-semibold mb-0.5">Please fix the following errors:</strong>
            <ul className="list-disc pl-4">
              {errorList.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <label htmlFor="adj-amount" className="block text-xs font-mono uppercase font-semibold text-zinc-700 dark:text-zinc-200 mb-1">
            Signed Amount (INR, e.g. 500 or -200.50)
          </label>
          <input
            id="adj-amount"
            type="text"
            aria-invalid={Boolean(errors.amount_rupees)}
            className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 bg-white dark:bg-zinc-900 text-sm font-mono"
            {...register('amount_rupees')}
          />
          {errors.amount_rupees && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.amount_rupees.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="adj-reason" className="block text-xs font-mono uppercase font-semibold text-zinc-700 dark:text-zinc-200 mb-1">
            Reason (mandatory)
          </label>
          <textarea
            id="adj-reason"
            rows={3}
            aria-invalid={Boolean(errors.reason)}
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-white/20 bg-white dark:bg-zinc-900 text-sm"
            placeholder="Incentive, advance recovery, correction note..."
            {...register('reason')}
          />
          {errors.reason && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errors.reason.message}</p>
          )}
        </div>
      </form>
    </AppModal>
  );
};

export default PayrollAdjustmentModal;
