import React from 'react';
import { ClipboardCheck, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus } from '@crons/shared';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import {
  PageHeader,
  FilterBar,
  DataTable,
  StatusBadge,
  ErrorState,
  ConfirmDialog,
  SkeletonTable,
} from '../../components/ui/AstryxUI';
import type { DataTableColumn } from '../../components/ui/DataTable';
import { extractApiError } from '../../utils/api';
import { useAttendancePage } from '../../features/attendance/hooks/useAttendancePage';
import { AttendanceReviewQueue } from '../../features/attendance/components/AttendanceReviewQueue';
import { AttendanceReviewModal } from '../../features/attendance/components/AttendanceReviewModal';
import { AttendanceOverrideModal } from '../../features/attendance/components/AttendanceOverrideModal';
import { AttendanceCalendarGrid } from '../../features/attendance/components/AttendanceCalendarGrid';

type OverrideStatus = 'PRESENT' | 'HALF_DAY' | 'ABSENT' | 'PENDING_REVIEW' | 'REJECTED';

function toTableOverrideStatus(status: AttendanceStatus): OverrideStatus {
  if (status === 'HALF_DAY' || status === 'ABSENT' || status === 'REJECTED') {
    return status;
  }
  return 'PRESENT';
}

function toCalendarOverrideStatus(status: AttendanceStatus): OverrideStatus {
  if (
    status === 'PRESENT' ||
    status === 'HALF_DAY' ||
    status === 'ABSENT' ||
    status === 'PENDING_REVIEW' ||
    status === 'REJECTED'
  ) {
    return status;
  }
  return 'PRESENT';
}

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'OPEN', label: 'Open' },
  { value: 'PRESENT', label: 'Present' },
  { value: 'HALF_DAY', label: 'Half Day' },
  { value: 'ABSENT', label: 'Absent' },
  { value: 'PENDING_REVIEW', label: 'Pending Review' },
  { value: 'REJECTED', label: 'Rejected' },
];

const AttendancePage: React.FC = () => {
  const a = useAttendancePage();

  const columns: ReadonlyArray<DataTableColumn<AttendanceRecord>> = [
    {
      key: 'employee',
      header: 'Employee',
      render: (r) => (
        <div>
          <div className="font-semibold text-zinc-950 dark:text-zinc-50">{r.employee_name || `Emp #${r.employee_id}`}</div>
          <div className="font-mono text-xs text-zinc-600 dark:text-zinc-300">{r.emp_id}</div>
        </div>
      ),
    },
    { key: 'attendance_date', header: 'Date', cellClass: 'font-mono whitespace-nowrap' },
    { key: 'site_name', header: 'Site', render: (r) => r.site_name || 'N/A' },
    {
      key: 'duration',
      header: 'Hours',
      cellClass: 'font-mono',
      render: (r) => `${Math.floor(Number(r.working_minutes || 0) / 60)}h ${Number(r.working_minutes || 0) % 60}m`,
    },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      headerClass: 'text-right',
      cellClass: 'text-right whitespace-nowrap',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          {r.status === 'PENDING_REVIEW' && (
            <Button size="sm" variant="primary" label="Review" onClick={() => a.setReviewRecord(r)} />
          )}
          <Button
            size="sm"
            variant="secondary"
            label="Override"
            onClick={() =>
              a.setOverrideModal({
                isOpen: true,
                initial: {
                  employee_id: r.employee_id,
                  date: r.attendance_date,
                  status: toTableOverrideStatus(r.status),
                  reason: r.review_reason || '',
                },
              })
            }
          />
          <IconButton
            size="sm"
            variant="secondary"
            label={`Delete attendance row for ${r.employee_name || r.employee_id}`}
            icon={<Trash2 className="w-3.5 h-3.5 text-red-600" />}
            onClick={() => a.setDeleteTarget(r)}
          />
        </div>
      ),
    },
  ];

  if (a.isError) {
    return <ErrorState title="Unable to load attendance workspace" message={extractApiError(a.error)} onRetry={a.refetch} />;
  }

  return (
    <div className="space-y-4 w-full">
      <PageHeader
        eyebrow="People // Field Attendance & Review"
        title="Attendance"
        subtitle="Review flagged GPS / missed-checkout records, inspect daily logs, or edit calendar entries."
        icon={ClipboardCheck}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="w-4 h-4" aria-hidden="true" />}
            label="Override / Add Entry"
            onClick={() => a.setOverrideModal({ isOpen: true, initial: { date: a.todayIst } })}
          />
        }
      />

      <FilterBar
        searchValue={a.search}
        onSearchChange={a.setSearch}
        searchPlaceholder="Search employee, Emp ID, or site..."
        searchLabel="Search attendance records"
        hasActiveFilters={Boolean(a.search || a.filterDate || a.statusFilter !== 'ALL')}
        onReset={() => {
          a.setSearch('');
          a.setFilterDate('');
          a.setStatusFilter('ALL');
        }}
      >
        <SegmentedControl
          value={a.tab}
          onChange={(v) => {
            if (v === 'review' || v === 'log' || v === 'calendar') a.selectTab(v);
          }}
          label="Attendance view mode"
          size="sm"
        >
          <SegmentedControlItem value="review" label={`Review Queue (${a.queue.length})`} />
          <SegmentedControlItem value="log" label={`Log Table (${a.records.length})`} />
          <SegmentedControlItem value="calendar" label="Calendar" />
        </SegmentedControl>

        <div className="flex items-center gap-1">
          <IconButton variant="secondary" size="sm" label="Previous month" icon={<ChevronLeft className="w-4 h-4" />} onClick={a.prevMonth} />
          <span className="font-mono text-xs font-bold min-w-[74px] text-center">{a.yearMonth}</span>
          <IconButton variant="secondary" size="sm" label="Next month" icon={<ChevronRight className="w-4 h-4" />} onClick={a.nextMonth} />
        </div>

        <input
          type="date"
          aria-label="Filter by exact date"
          value={a.filterDate}
          onChange={(e) => a.setFilterDate(e.target.value)}
          className="h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-white/20 text-xs font-mono"
        />

        <div className="w-full sm:w-40">
          <Selector label="Attendance status" isLabelHidden value={a.statusFilter} options={STATUS_OPTIONS} onChange={(v) => a.setStatusFilter(v || 'ALL')} width="100%" />
        </div>
      </FilterBar>

      {a.isLoading ? (
        <SkeletonTable rows={5} columns={6} />
      ) : a.tab === 'review' ? (
        <AttendanceReviewQueue items={a.queue} onOpenReview={a.setReviewRecord} />
      ) : a.tab === 'calendar' ? (
        <AttendanceCalendarGrid
          yearMonth={a.yearMonth}
          records={a.records}
          onSelectRecord={(rec) =>
            rec.status === 'PENDING_REVIEW'
              ? a.setReviewRecord(rec)
              : a.setOverrideModal({
                  isOpen: true,
                  initial: {
                    employee_id: rec.employee_id,
                    date: rec.attendance_date,
                    status: toCalendarOverrideStatus(rec.status),
                    reason: rec.review_reason || '',
                  },
                })
          }
        />
      ) : (
        <DataTable caption={`Attendance log for ${a.yearMonth}`} columns={columns} rows={a.records} />
      )}

      <AttendanceReviewModal record={a.reviewRecord} onClose={() => a.setReviewRecord(null)} onSaved={a.refetch} />
      <AttendanceOverrideModal isOpen={a.overrideModal.isOpen} initial={a.overrideModal.initial} employees={a.employees} onClose={() => a.setOverrideModal({ isOpen: false, initial: null })} onSaved={a.refetch} />
      <ConfirmDialog
        isOpen={Boolean(a.deleteTarget)}
        onClose={() => a.setDeleteTarget(null)}
        onConfirm={a.confirmDelete}
        isLoading={a.deleting}
        title="Delete Attendance Record?"
        message="This removes the entry permanently and is audit-logged. Locked payroll periods cannot be modified."
        confirmLabel="Delete Record"
      />
    </div>
  );
};

export default AttendancePage;
