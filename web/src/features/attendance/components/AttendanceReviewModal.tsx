import React, { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@astryxdesign/core/Button';
import { Switch } from '@astryxdesign/core/Switch';
import {
  AttendanceReviewSchema,
  type AttendanceRecord,
  type AttendanceReviewPayload,
} from '@crons/shared';
import toast from 'react-hot-toast';
import { AppModal } from '../../../components/ui/AstryxUI';
import { reviewAttendanceRecord } from '../api/attendanceApi';
import { extractApiError } from '../../../utils/api';

export interface AttendanceReviewModalProps {
  record: AttendanceRecord | null;
  onClose: () => void;
  onSaved: () => void;
}

export const AttendanceReviewModal: React.FC<AttendanceReviewModalProps> = ({
  record,
  onClose,
  onSaved,
}) => {
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AttendanceReviewPayload>({
    resolver: zodResolver(AttendanceReviewSchema),
    defaultValues: { status: 'PRESENT', reason: '', approve_device: false },
  });

  useEffect(() => {
    if (record) {
      const hasDeviceMismatch =
        Array.isArray(record.review_flags) && record.review_flags.includes('DEVICE_MISMATCH');
      reset({ status: 'PRESENT', reason: '', approve_device: hasDeviceMismatch });
    }
  }, [record, reset]);

  const onSubmit = async (vals: AttendanceReviewPayload): Promise<void> => {
    if (!record) return;
    try {
      await reviewAttendanceRecord(record.id, vals);
      toast.success('Review decision saved and audit-logged.');
      onSaved();
      onClose();
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Review update failed'));
    }
  };

  return (
    <AppModal
      isOpen={Boolean(record)}
      onClose={onClose}
      title="Review Flagged Attendance"
      subtitle={record ? `${record.employee_name || record.employee_id} • ${record.attendance_date}` : ''}
      width={480}
      footer={
        <div className="flex justify-end gap-2.5 w-full">
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button type="submit" form="attendance-review-form" variant="primary" label="Save Decision" isLoading={isSubmitting} />
        </div>
      }
    >
      <form id="attendance-review-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label htmlFor="rev-status" className="block text-xs font-mono uppercase font-semibold mb-1">
            Final Status
          </label>
          <select id="rev-status" className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-white/20 text-sm" {...register('status')}>
            <option value="PRESENT">Present (Full Day Pay)</option>
            <option value="HALF_DAY">Half Day</option>
            <option value="ABSENT">Absent (Unpaid)</option>
            <option value="REJECTED">Rejected (Unpaid)</option>
          </select>
        </div>

        <Controller
          name="approve_device"
          control={control}
          render={({ field }) => (
            <div className="flex items-center justify-between rounded-xl border border-zinc-200/80 dark:border-white/10 px-3 py-2.5">
              <label htmlFor="sw-approve-device" className="text-sm font-medium">
                Approve pending device binding switch
              </label>
              <Switch
                id="sw-approve-device"
                label="Approve pending device"
                isLabelHidden
                value={Boolean(field.value)}
                onChange={field.onChange}
              />
            </div>
          )}
        />

        <div>
          <label htmlFor="rev-reason" className="block text-xs font-mono uppercase font-semibold mb-1">
            Mandatory Reason
          </label>
          <textarea
            id="rev-reason"
            rows={3}
            className="w-full p-2.5 rounded-lg border border-zinc-300 dark:border-white/20 text-sm"
            placeholder="Reason verified against field supervisor / call..."
            {...register('reason')}
          />
          {errors.reason && <p className="text-xs text-red-600 mt-1">{errors.reason.message}</p>}
        </div>
      </form>
    </AppModal>
  );
};

export default AttendanceReviewModal;
