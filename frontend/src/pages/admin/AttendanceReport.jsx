import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Edit3,
  Trash2,
  Search,
} from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { PageHeader, AppModal, LoadingView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import { holidays2026 } from '../../utils/holidays2026';

const AttendanceReport = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [reportData, setReportData] = useState({});
  const [salarySummary, setSalarySummary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedState, setSelectedState] = useState('');
  const [editModal, setEditModal] = useState({
    isOpen: false,
    record: null,
    dateStr: '',
    newStatus: '',
  });
  const [addModal, setAddModal] = useState({
    isOpen: false,
    emp_id: '',
    dateStr: new Date().toISOString().split('T')[0],
    status: 'HALF_DAY',
  });
  const [allEmployees, setAllEmployees] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth() + 1;

  const fetchReport = async () => {
    setLoading(true);
    try {
      const res = await api.get(
        `/admin/attendance-report?month=${month.toString().padStart(2, '0')}&year=${year}`
      );
      setReportData(res.data.calendar || {});

      let summaryArray = res.data.summary || [];
      const mStr = month.toString().padStart(2, '0');
      summaryArray = summaryArray.map((emp) => {
        let holDays = 0;
        if (emp.state && holidays2026[emp.state]) {
          holidays2026[emp.state].forEach((hDate) => {
            if (hDate.startsWith(`${mStr}-`)) {
              const day = parseInt(hDate.split('-')[1], 10);
              const d = new Date(year, month - 1, day);
              if (d.getDay() !== 0) holDays++;
            }
          });
        }
        emp.holiday_days = holDays;
        emp.total_salary += holDays * emp.daily_salary;
        return emp;
      });

      setSalarySummary(summaryArray);

      const empRes = await api.get('/admin/employees');
      setAllEmployees(empRes.data);
    } catch {
      toast.error('Failed to load attendance report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [month, year]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const prevMonth = () => {
    setCurrentDate(new Date(year, currentDate.getMonth() - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(year, currentDate.getMonth() + 1, 1));
  };

  const handleUpdateStatus = async (e) => {
    e.preventDefault();
    try {
      await api.put('/admin/attendance/update-status', {
        emp_id: editModal.record.emp_id,
        attendance_date: editModal.dateStr,
        status: editModal.newStatus,
      });
      toast.success('Attendance updated successfully');
      setEditModal({ isOpen: false, record: null, dateStr: '', newStatus: '' });
      fetchReport();
    } catch {
      toast.error('Failed to update attendance');
    }
  };

  const handleDeleteRecord = async () => {
    if (!window.confirm('Are you sure you want to delete this record?')) return;
    try {
      await api.delete('/admin/attendance/delete', {
        data: { emp_id: editModal.record.emp_id, attendance_date: editModal.dateStr },
      });
      toast.success('Attendance deleted successfully');
      setEditModal({ isOpen: false, record: null, dateStr: '', newStatus: '' });
      fetchReport();
    } catch {
      toast.error('Failed to delete attendance');
    }
  };

  const handleAddManualRecord = async (e) => {
    e.preventDefault();
    if (!addModal.emp_id) {
      toast.error('Please select an employee');
      return;
    }
    try {
      await api.put('/admin/attendance/update-status', {
        emp_id: addModal.emp_id,
        attendance_date: addModal.dateStr,
        status: addModal.status,
      });
      toast.success('Attendance added successfully');
      setAddModal({ ...addModal, isOpen: false });
      fetchReport();
    } catch {
      toast.error('Failed to add attendance');
    }
  };

  const daysInMonth = new Date(year, month, 0).getDate();
  let firstDayOfMonth = new Date(year, month - 1, 1).getDay();
  firstDayOfMonth = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
  const daysInPrevMonth = new Date(year, month - 1, 0).getDate();

  const calendarDays = [];
  for (let i = firstDayOfMonth - 1; i >= 0; i--) {
    calendarDays.push({ day: daysInPrevMonth - i, isCurrentMonth: false, monthOffset: -1 });
  }
  for (let i = 1; i <= daysInMonth; i++) {
    calendarDays.push({ day: i, isCurrentMonth: true, monthOffset: 0 });
  }
  const totalCells = calendarDays.length > 35 ? 42 : 35;
  let nextMonthDay = 1;
  while (calendarDays.length < totalCells) {
    calendarDays.push({ day: nextMonthDay++, isCurrentMonth: false, monthOffset: 1 });
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'PRESENT':
        return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
      case 'WORKING':
        return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25';
      case 'HALF_DAY':
        return 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25';
      case 'ABSENT':
      case 'REJECTED':
        return 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/25';
      default:
        return 'bg-zinc-100 dark:bg-white/5 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/10';
    }
  };

  const getStatusShort = (status) => {
    switch (status) {
      case 'PRESENT':
        return 'P';
      case 'WORKING':
        return 'W';
      case 'HALF_DAY':
        return 'HD';
      case 'ABSENT':
        return 'A';
      case 'REJECTED':
        return 'R';
      default:
        return '?';
    }
  };

  const isSunday = (dayObj) => {
    let m = month + dayObj.monthOffset;
    let y = year;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    if (m === 13) {
      m = 1;
      y += 1;
    }
    return new Date(y, m - 1, dayObj.day).getDay() === 0;
  };

  const isHoliday = (dayObj) => {
    if (!selectedState || !holidays2026[selectedState]) return false;
    let m = month + dayObj.monthOffset;
    let y = year;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    if (m === 13) {
      m = 1;
      y += 1;
    }
    if (y !== 2026) return false;
    const dateStr = `${m.toString().padStart(2, '0')}-${dayObj.day.toString().padStart(2, '0')}`;
    return holidays2026[selectedState].includes(dateStr);
  };

  const filteredSalarySummary = debouncedSearch
    ? salarySummary.filter((s) => s.name?.toLowerCase().includes(debouncedSearch.toLowerCase()))
    : salarySummary;

  const stateOptions = [
    { value: '', label: 'Select State (holidays)' },
    ...Object.keys(holidays2026).map((st) => ({ value: st, label: st })),
  ];

  const statusEditOptions = [
    { value: 'PRESENT', label: 'Present (Full Day)' },
    { value: 'WORKING', label: 'Working (Full Day)' },
    { value: 'HALF_DAY', label: 'Half Day' },
    { value: 'ABSENT', label: 'Absent' },
    { value: 'REJECTED', label: 'Rejected' },
  ];

  const employeeSelectOptions = [
    { value: '', label: '-- Select Employee --' },
    ...allEmployees.map((emp) => ({
      value: String(emp.id),
      label: `${emp.name} (${emp.emp_id})`,
    })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="03 // Monthly Analytics"
        title="Attendance Report"
        subtitle="Monthly attendance calendar, holiday computation, and salary breakdown"
        icon={CalendarIcon}
        actions={
          <>
            <Button
              variant="primary"
              size="md"
              icon={<Edit3 className="w-4 h-4" />}
              label="Add Record"
              onClick={() => setAddModal({ ...addModal, isOpen: true })}
            />
            <div className="w-full sm:w-52">
              <Selector
                label="Select State"
                isLabelHidden
                value={selectedState}
                options={stateOptions}
                onChange={setSelectedState}
                hasSearch
                width="100%"
              />
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] px-2 py-1">
              <IconButton
                variant="ghost"
                size="sm"
                label="Previous month"
                icon={<ChevronLeft className="w-4 h-4" />}
                onClick={prevMonth}
              />
              <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 min-w-[136px] text-center">
                {currentDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
              </span>
              <IconButton
                variant="ghost"
                size="sm"
                label="Next month"
                icon={<ChevronRight className="w-4 h-4" />}
                onClick={nextMonth}
              />
            </div>
          </>
        }
      />

      <div className="w-full md:w-72">
        <TextInput
          type="search"
          label="Search Employee"
          isLabelHidden
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search Employee..."
          startIcon={<Search className="w-4 h-4" />}
          hasClear
          width="100%"
        />
      </div>

      {loading ? (
        <LoadingView label="Generating monthly report..." />
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
            <div className="grid grid-cols-7 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02]">
              {[
                { full: 'Mon', short: 'M' },
                { full: 'Tue', short: 'T' },
                { full: 'Wed', short: 'W' },
                { full: 'Thu', short: 'T' },
                { full: 'Fri', short: 'F' },
                { full: 'Sat', short: 'S' },
                { full: 'Sun', short: 'S' },
              ].map((day) => (
                <div
                  key={day.full}
                  className="py-2.5 text-center font-mono text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider"
                >
                  <span className="hidden md:inline">{day.full}</span>
                  <span className="md:hidden">{day.short}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 auto-rows-[minmax(54px,_1fr)] md:auto-rows-[minmax(118px,_1fr)]">
              {calendarDays.map((dayObj, index) => {
                let m = month + dayObj.monthOffset;
                let y = year;
                if (m === 0) {
                  m = 12;
                  y -= 1;
                }
                if (m === 13) {
                  m = 1;
                  y += 1;
                }

                const dateStr = `${y}-${m.toString().padStart(2, '0')}-${dayObj.day
                  .toString()
                  .padStart(2, '0')}`;
                let dayRecords = dayObj.isCurrentMonth ? reportData[dateStr] || [] : [];

                if (debouncedSearch) {
                  dayRecords = dayRecords.filter((r) =>
                    r.name?.toLowerCase().includes(debouncedSearch.toLowerCase())
                  );
                }

                const isSun = isSunday(dayObj);
                const isHol = isHoliday(dayObj);
                const isOff = isSun || isHol;
                const isToday =
                  new Date().toDateString() === new Date(y, m - 1, dayObj.day).toDateString();

                return (
                  <div
                    key={index}
                    className={`border-b border-r border-zinc-200/60 dark:border-white/8 p-1.5 md:p-2 flex flex-col transition-colors group ${
                      !dayObj.isCurrentMonth
                        ? 'bg-zinc-50/70 dark:bg-white/[0.01]'
                        : isOff
                          ? 'bg-zinc-50 dark:bg-white/[0.03]'
                          : 'bg-white dark:bg-[#121216]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`text-xs font-mono font-semibold ${
                          isToday
                            ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 w-6 h-6 rounded-full flex items-center justify-center'
                            : isSun
                              ? 'text-red-500 dark:text-red-400'
                              : !dayObj.isCurrentMonth
                                ? 'text-zinc-400 dark:text-zinc-600'
                                : 'text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {dayObj.day}
                      </span>
                      {isHol && <Badge variant="yellow" label="HOL" />}
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 custom-scrollbar">
                      {dayRecords.map((record, i) => (
                        <div
                          key={i}
                          onClick={() =>
                            setEditModal({
                              isOpen: true,
                              record,
                              dateStr,
                              newStatus: record.status,
                            })
                          }
                          className={`text-[10px] md:text-xs px-1.5 py-0.5 rounded-md border flex justify-center md:justify-start items-center truncate cursor-pointer hover:opacity-85 transition-opacity ${getStatusColor(
                            record.status
                          )}`}
                          title={`Click to edit ${record.name} - ${record.status}`}
                        >
                          <span className="font-mono font-bold shrink-0 md:mr-1">
                            [{getStatusShort(record.status)}]
                          </span>
                          <span className="truncate hidden md:inline">{record.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {salarySummary.length > 0 && (
            <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02]">
                <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                  Salary Summary —{' '}
                  {currentDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                </h3>
              </div>
              <div className="w-full overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200/70 dark:border-white/10 font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      <th className="px-3 py-3 md:px-6 font-medium">Employee</th>
                      <th className="px-3 py-3 md:px-6 text-center font-medium hidden sm:table-cell">
                        Daily Rate
                      </th>
                      <th className="px-3 py-3 md:px-6 text-center font-medium text-emerald-600 dark:text-emerald-400">
                        Full Days
                      </th>
                      <th className="px-3 py-3 md:px-6 text-center font-medium text-amber-600 dark:text-amber-400">
                        Half Days
                      </th>
                      <th className="px-3 py-3 md:px-6 text-center font-medium text-blue-600 dark:text-blue-400 hidden md:table-cell">
                        Holidays
                      </th>
                      <th className="px-3 py-3 md:px-6 text-center font-medium text-red-600 dark:text-red-400">
                        Absent
                      </th>
                      <th className="px-3 py-3 md:px-6 text-right font-medium">Total Earned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                    {filteredSalarySummary.map((sum) => (
                      <tr
                        key={sum.id}
                        className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="px-3 py-3 md:px-6 font-semibold text-zinc-950 dark:text-zinc-50 text-xs md:text-sm">
                          {sum.name}
                        </td>
                        <td className="px-3 py-3 md:px-6 text-center font-mono text-xs md:text-sm hidden sm:table-cell text-zinc-600 dark:text-zinc-400">
                          ₹{sum.daily_salary.toFixed(2)}
                        </td>
                        <td className="px-3 py-3 md:px-6 text-center font-mono font-semibold text-emerald-600 dark:text-emerald-400 text-xs md:text-sm">
                          {sum.present_days}
                        </td>
                        <td className="px-3 py-3 md:px-6 text-center font-mono font-semibold text-amber-600 dark:text-amber-400 text-xs md:text-sm">
                          {sum.half_days}
                        </td>
                        <td className="px-3 py-3 md:px-6 text-center font-mono font-semibold text-blue-600 dark:text-blue-400 text-xs md:text-sm hidden md:table-cell">
                          {sum.holiday_days}
                        </td>
                        <td className="px-3 py-3 md:px-6 text-center font-mono font-semibold text-red-600 dark:text-red-400 text-xs md:text-sm">
                          {sum.absent_days}
                        </td>
                        <td className="px-3 py-3 md:px-6 text-right font-mono font-bold text-zinc-950 dark:text-zinc-50 text-xs md:text-base">
                          ₹{sum.total_salary.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit Attendance Dialog */}
      <AppModal
        isOpen={editModal.isOpen}
        onClose={() => setEditModal({ isOpen: false, record: null, dateStr: '', newStatus: '' })}
        title="Edit Attendance"
        subtitle={
          editModal.record
            ? `${editModal.record.name} · ${new Date(editModal.dateStr).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}`
            : ''
        }
        width={400}
        footer={
          <div className="flex justify-between items-center w-full">
            <IconButton
              variant="destructive"
              size="md"
              label="Delete Record"
              tooltip="Delete Record"
              icon={<Trash2 className="w-4 h-4" />}
              onClick={handleDeleteRecord}
            />
            <div className="flex gap-2.5">
              <Button
                variant="secondary"
                label="Cancel"
                onClick={() =>
                  setEditModal({ isOpen: false, record: null, dateStr: '', newStatus: '' })
                }
              />
              <Button
                type="submit"
                form="edit-att-status-form"
                variant="primary"
                label="Update Status"
              />
            </div>
          </div>
        }
      >
        <form id="edit-att-status-form" onSubmit={handleUpdateStatus} className="space-y-4">
          <Selector
            label="Attendance Status"
            value={editModal.newStatus}
            options={statusEditOptions}
            onChange={(val) => setEditModal({ ...editModal, newStatus: val })}
            width="100%"
          />
        </form>
      </AppModal>

      {/* Add Manual Attendance Dialog */}
      <AppModal
        isOpen={addModal.isOpen}
        onClose={() => setAddModal({ ...addModal, isOpen: false })}
        title="Add Manual Record"
        width={400}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button
              variant="secondary"
              label="Cancel"
              onClick={() => setAddModal({ ...addModal, isOpen: false })}
            />
            <Button
              type="submit"
              form="add-manual-att-form"
              variant="primary"
              label="Save Record"
            />
          </div>
        }
      >
        <form id="add-manual-att-form" onSubmit={handleAddManualRecord} className="space-y-4">
          <Selector
            label="Select Employee"
            value={String(addModal.emp_id || '')}
            options={employeeSelectOptions}
            onChange={(val) => setAddModal({ ...addModal, emp_id: val })}
            hasSearch
            width="100%"
          />
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              Date
            </label>
            <input
              type="date"
              required
              value={addModal.dateStr}
              onChange={(e) => setAddModal({ ...addModal, dateStr: e.target.value })}
              className="w-full px-3 py-2 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg text-sm font-mono outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
            />
          </div>
          <Selector
            label="Status"
            value={addModal.status}
            options={[{ value: 'HALF_DAY', label: 'Half Day' }]}
            onChange={(val) => setAddModal({ ...addModal, status: val })}
            width="100%"
          />
        </form>
      </AppModal>
    </div>
  );
};

export default AttendanceReport;
