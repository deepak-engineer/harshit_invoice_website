import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@astryxdesign/core/Button';
import {
  AttendanceStatusOverrideSchema,
  toIstDate,
  type AttendanceStatusOverridePayload,
} from '@crons/shared';
import toast from 'react-hot-toast';
import { AppModal } from '../../../components/ui/AstryxUI';
import { overrideAttendanceStatus } from '../api/attendanceApi';
import { extractApiError } from '../../../utils/api';
import type { DropdownEmployeeOption } from '../hooks/useAttendancePage';

const OverrideFormSchema = z.object({
  employee_id: z.string().min(1, 'Select an employee'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter YYYY-MM-DD date'),
  status: z.enum(['PRESENT', 'HALF_DAY', 'ABSENT', 'PENDING_REVIEW', 'REJECTED']),
  reason: z.string().trim().min(3, 'Mandatory reason (min 3 characters)').max(500),
});

type OverrideFormValues = z.infer<typeof OverrideFormSchema>;

export interface AttendanceOverrideModalProps {
  isOpen: boolean;
  initial: Partial<AttendanceStatusOverridePayload> | null;
  employees?: ReadonlyArray<DropdownEmployeeOption>;
  onClose: () => void;
  onSaved: () => void;
}

export const AttendanceOverrideModal: React.FC<AttendanceOverrideModalProps> = ({
  isOpen,
  initial,
  employees = [],
  onClose,
  onSaved,
}) => {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<OverrideFormValues>({
    resolver: zodResolver(OverrideFormSchema),
    defaultValues: {
      employee_id: '',
      date: toIstDate(new Date()),
      status: 'PRESENT',
      reason: '',
    },
  });

  useEffect(() => {
    if (isOpen) {
      reset({
        employee_id: initial?.employee_id ? String(initial.employee_id) : '',
        date: initial?.date || toIstDate(new Date()),
        status: initial?.status || 'PRESENT',
        reason: initial?.reason || '',
      });
    }
  }, [isOpen, initial, reset]);

  const onSubmit = async (vals: OverrideFormValues): Promise<void> => {
    const parsed = AttendanceStatusOverrideSchema.safeParse({
      employee_id: Number(vals.employee_id),
      date: vals.date,
      status: vals.status,
      reason: vals.reason,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || 'Invalid attendance override');
      return;
    }
    try {
      await overrideAttendanceStatus(parsed.data);
      toast.success('Attendance status updated.');
      onSaved();
      onClose();
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Override failed'));
    }
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title="Override Attendance Record"
      subtitle="Mandatory reason recorded in audit log; blocked if month is locked"
      width={460}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button type="submit" form="attendance-override-form" variant="primary" label="Save Override" isLoading={isSubmitting} />
        </div>
      }
    >
      <form id="attendance-override-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label htmlFor="ovr-emp" className="block text-xs font-mono uppercase font-semibold mb-1">Employee</label>
          <select id="ovr-emp" className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 text-sm" {...register('employee_id')}>
            <option value="">-- Select Employee --</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name} ({e.emp_id})</option>
            ))}
          </select>
          {errors.employee_id && <p className="text-xs text-red-600 mt-1">{errors.employee_id.message}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="ovr-date" className="block text-xs font-mono uppercase font-semibold mb-1">Date</label>
            <input id="ovr-date" type="date" className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 text-sm font-mono" {...register('date')} />
            {errors.date && <p className="text-xs text-red-600 mt-1">{errors.date.message}</p>}
          </div>
          <div>
            <label htmlFor="ovr-status" className="block text-xs font-mono uppercase font-semibold mb-1">Status</label>
            <select id="ovr-status" className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 text-sm" {...register('status')}>
              <option value="PRESENT">PRESENT</option>
              <option value="HALF_DAY">HALF_DAY</option>
              <option value="ABSENT">ABSENT</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="ovr-reason" className="block text-xs font-mono uppercase font-semibold mb-1">Reason (mandatory)</label>
          <textarea id="ovr-reason" rows={3} className="w-full p-2.5 rounded-lg border border-zinc-300 dark:border-white/20 text-sm" placeholder="Audit reason..." {...register('reason')} />
          {errors.reason && <p className="text-xs text-red-600 mt-1">{errors.reason.message}</p>}
        </div>
      </form>
    </AppModal>
  );
};

export default AttendanceOverrideModal;
