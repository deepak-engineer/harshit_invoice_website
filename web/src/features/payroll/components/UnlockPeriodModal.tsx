import React from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@astryxdesign/core/Button';
import { AppModal } from '../../../components/ui/AstryxUI';

const UnlockSchema = z.object({
  reason: z.string().trim().min(3, 'Mandatory audit reason (min 3 characters)').max(500),
});

type UnlockValues = z.infer<typeof UnlockSchema>;

export interface UnlockPeriodModalProps {
  isOpen: boolean;
  yearMonth: string;
  onClose: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
}

export const UnlockPeriodModal: React.FC<UnlockPeriodModalProps> = ({
  isOpen,
  yearMonth,
  onClose,
  onConfirm,
}) => {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<UnlockValues>({
    resolver: zodResolver(UnlockSchema),
    defaultValues: { reason: '' },
  });

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Unlock Payroll ${yearMonth}`}
      subtitle="Super Admin audit-logged override removing immutable run snapshot"
      width={440}
      purpose="form"
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button type="submit" form="unlock-period-form" variant="destructive" label="Unlock Period" isLoading={isSubmitting} />
        </div>
      }
    >
      <form id="unlock-period-form" onSubmit={handleSubmit((vals) => onConfirm(vals.reason))} className="space-y-3">
        <div>
          <label htmlFor="unlock-reason" className="block text-xs font-mono uppercase font-semibold mb-1">
            Audit Reason (mandatory)
          </label>
          <textarea
            id="unlock-reason"
            rows={3}
            className="w-full p-2.5 rounded-lg border border-zinc-300 dark:border-white/20 text-sm"
            placeholder="Reason for unlocking frozen payroll month..."
            {...register('reason')}
          />
          {errors.reason && <p className="text-xs text-red-600 mt-1">{errors.reason.message}</p>}
        </div>
      </form>
    </AppModal>
  );
};

export default UnlockPeriodModal;
