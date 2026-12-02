import React, { useState, useEffect } from 'react';
import { Calendar, RefreshCw, MapPin, Clock, Trash2, Search, Download } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { PageHeader, StatusBadge, LoadingView, EmptyView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const AdminAttendanceList = () => {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterDate, setFilterDate] = useState(new Date().toISOString().split('T')[0]);
  const [filterState, setFilterState] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/attendance-list?date=${filterDate}`);
      setRecords(res.data);
    } catch {
      toast.error('Failed to load attendance list');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this attendance record?')) return;
    try {
      await api.delete('/admin/attendance/delete', { data: { id } });
      toast.success('Attendance deleted successfully');
      fetchRecords();
    } catch {
      toast.error('Failed to delete record');
    }
  };

  const uniqueStates = [...new Set(records.map((r) => r.state || 'N/A'))].filter(Boolean);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const filteredRecords = records.filter((r) => {
    const stateMatch = filterState === 'ALL' || (r.state || 'N/A') === filterState;
    if (!stateMatch) return false;
    if (!debouncedSearch) return true;
    const lowerSearch = debouncedSearch.toLowerCase();
    return (
      (r.emp_name && r.emp_name.toLowerCase().includes(lowerSearch)) ||
      (r.emp_code && r.emp_code.toLowerCase().includes(lowerSearch))
    );
  });

  const exportCSV = () => {
    const headers = [
      'Employee',
      'Emp Code',
      'State',
      'Site',
      'Check-in',
      'Check-out',
      'Distance (m)',
      'Status',
    ];
    const rows = filteredRecords.map((r) => [
      `"${r.emp_name}"`,
      `"${r.emp_code}"`,
      `"${r.state || ''}"`,
      `"${r.site_name || ''}"`,
      `"${r.check_in_time ? new Date(r.check_in_time).toLocaleTimeString() : ''}"`,
      `"${r.check_out_time ? new Date(r.check_out_time).toLocaleTimeString() : ''}"`,
      r.check_in_distance || '',
      `"${r.status}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' + headers.join(',') + '\n' + rows.map((e) => e.join(',')).join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Attendance_${filterDate}_${filterState}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  useEffect(() => {
    fetchRecords();
  }, [filterDate]);

  const stateOptions = [
    { value: 'ALL', label: 'All States' },
    ...uniqueStates.map((st) => ({ value: st, label: st })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="02 // Attendance Log"
        title="Daily Attendance"
        subtitle="Inspect daily check-ins, geofence distance, and work hours"
        icon={Calendar}
        actions={
          <>
            <div className="w-full sm:w-52">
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
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="h-8 px-3 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg text-sm font-mono outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
            />
            <div className="w-full sm:w-44">
              <Selector
                label="Filter State"
                isLabelHidden
                value={filterState}
                options={stateOptions}
                onChange={setFilterState}
                width="100%"
              />
            </div>
            <IconButton
              variant="secondary"
              size="md"
              label="Refresh records"
              tooltip="Refresh"
              icon={<RefreshCw className="w-4 h-4" />}
              onClick={fetchRecords}
            />
            <Button
              variant="primary"
              size="md"
              icon={<Download className="w-4 h-4" />}
              label="Export CSV"
              onClick={exportCSV}
            />
          </>
        }
      />

      <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
        <div className="w-full overflow-x-auto">
          {loading ? (
            <LoadingView label="Loading attendance records..." />
          ) : filteredRecords.length === 0 ? (
            <div className="p-6">
              <EmptyView
                icon={<Calendar className="w-8 h-8" />}
                title="No records found"
                description="No attendance entries matched this date and filter."
              />
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <th className="px-3 py-3 md:px-6 font-medium">Employee</th>
                  <th className="px-3 py-3 md:px-6 font-medium hidden sm:table-cell">State</th>
                  <th className="px-3 py-3 md:px-6 font-medium hidden md:table-cell">Site</th>
                  <th className="px-3 py-3 md:px-6 font-medium">Check-in</th>
                  <th className="px-3 py-3 md:px-6 font-medium hidden sm:table-cell">Check-out</th>
                  <th className="px-3 py-3 md:px-6 font-medium hidden lg:table-cell">Distance (m)</th>
                  <th className="px-3 py-3 md:px-6 font-medium">Status</th>
                  <th className="px-3 py-3 md:px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                {filteredRecords.map((record) => (
                  <tr
                    key={record.id}
                    className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="px-3 py-3 md:px-6">
                      <p className="font-semibold text-zinc-950 dark:text-zinc-50 text-xs md:text-sm truncate max-w-[90px] md:max-w-none">
                        {record.emp_name}
                      </p>
                      <p className="font-mono text-[10px] md:text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[90px] md:max-w-none">
                        {record.emp_code}
                      </p>
                    </td>
                    <td className="px-3 py-3 md:px-6 hidden sm:table-cell text-xs md:text-sm text-zinc-700 dark:text-zinc-300">
                      {record.state || 'N/A'}
                    </td>
                    <td className="px-3 py-3 md:px-6 hidden md:table-cell">
                      <p className="font-medium text-zinc-800 dark:text-zinc-200 text-xs md:text-sm truncate max-w-[140px]">
                        {record.site_name || 'No Site'}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {record.site_code}
                      </p>
                    </td>
                    <td className="px-3 py-3 md:px-6 text-xs font-mono text-zinc-700 dark:text-zinc-300">
                      {record.check_in_time ? (
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-zinc-400" />
                          <span>
                            {new Date(record.check_in_time).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="px-3 py-3 md:px-6 text-xs font-mono hidden sm:table-cell text-zinc-700 dark:text-zinc-300">
                      {record.check_out_time ? (
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-zinc-400" />
                          <span>
                            {new Date(record.check_out_time).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ) : (
                        '-'
                      )}
                      {record.working_minutes > 0 && (
                        <p className="text-[11px] text-[#3E0F8D] dark:text-[#9564DD] mt-0.5 font-medium">
                          {Math.floor(record.working_minutes / 60)}h {record.working_minutes % 60}m
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 md:px-6 text-xs hidden lg:table-cell">
                      {record.check_in_distance ? (
                        <div>
                          <span
                            className={`font-mono font-medium ${
                              record.check_in_distance > record.geofence_radius
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {record.check_in_distance}m
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400 block">
                            Max: {record.geofence_radius}m
                          </span>
                          {record.check_in_lat && record.site_lat && (
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&origin=${record.check_in_lat},${record.check_in_lng}&destination=${record.site_lat},${record.site_lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline mt-0.5 inline-flex items-center"
                            >
                              <MapPin className="w-3 h-3 mr-0.5" /> Map View
                            </a>
                          )}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="px-3 py-3 md:px-6">
                      <StatusBadge status={record.status} />
                    </td>
                    <td className="px-3 py-3 md:px-6 text-right">
                      <IconButton
                        variant="destructive"
                        size="sm"
                        label="Delete record"
                        tooltip="Delete Record"
                        icon={<Trash2 className="w-4 h-4" />}
                        onClick={() => handleDelete(record.id)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminAttendanceList;
