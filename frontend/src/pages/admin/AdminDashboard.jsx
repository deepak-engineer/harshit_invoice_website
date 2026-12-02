import React, { useEffect, useState } from 'react';
import { Users, UserCheck, Briefcase, LayoutDashboard } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, LoadingView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';

const AdminDashboard = () => {
  const [stats, setStats] = useState({
    total_employees: 0,
    present_today: 0,
    working_now: 0,
    live_attendance: [],
  });
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    try {
      const res = await api.get('/admin/dashboard');
      setStats(res.data);
    } catch (error) {
      console.error('Failed to fetch dashboard stats', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 60000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return <LoadingView label="Loading dashboard metrics..." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="01 // Overview"
        title="Admin Dashboard"
        subtitle="Real-time workforce attendance and operational metrics"
        icon={LayoutDashboard}
      />

      {/* Stats Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 md:gap-6">
        <StatCard
          label="Total Employees"
          value={stats.total_employees}
          icon={Users}
          hint="DIRECTORY"
        />
        <StatCard
          label="Present Today"
          value={stats.present_today}
          icon={UserCheck}
          hint="TODAY"
        />
        <StatCard
          label="Working Now"
          value={stats.working_now}
          icon={Briefcase}
          hint="LIVE"
        />
      </div>

      {/* Live Attendance */}
      <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-white/10 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Live Attendance Today
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Auto-refreshes every 60 seconds
            </p>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            {stats.live_attendance.length} Check-ins
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <th className="py-3 px-4 md:px-6 font-medium">Employee</th>
                <th className="py-3 px-4 md:px-6 font-medium">Site</th>
                <th className="py-3 px-4 md:px-6 font-medium">Check In</th>
                <th className="py-3 px-4 md:px-6 font-medium hidden sm:table-cell">Check Out</th>
                <th className="py-3 px-4 md:px-6 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
              {stats.live_attendance.length === 0 ? (
                <tr>
                  <td
                    colSpan="5"
                    className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400"
                  >
                    No attendance recorded today
                  </td>
                </tr>
              ) : (
                stats.live_attendance.map((record) => (
                  <tr
                    key={record.id}
                    className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 px-4 md:px-6 text-xs md:text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate max-w-[110px] md:max-w-none">
                      {record.emp_name}
                    </td>
                    <td className="py-3 px-4 md:px-6 text-xs md:text-sm text-zinc-600 dark:text-zinc-400 truncate max-w-[90px] md:max-w-none">
                      {record.site_name || 'N/A'}
                    </td>
                    <td className="py-3 px-4 md:px-6 font-mono text-xs text-zinc-600 dark:text-zinc-400">
                      {new Date(record.check_in_time).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 md:px-6 font-mono text-xs text-zinc-600 dark:text-zinc-400 hidden sm:table-cell">
                      {record.check_out_time
                        ? new Date(record.check_out_time).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '-'}
                    </td>
                    <td className="py-3 px-4 md:px-6 text-right">
                      <StatusBadge
                        status={record.status}
                        label={record.status === 'WORKING' ? 'Working' : record.status}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
