import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  Briefcase,
  LayoutDashboard,
  FileText,
  Receipt,
  MapPin,
  Shield,
  Plus,
  RefreshCw,
  ArrowUpRight,
  Search,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Calendar,
} from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Badge } from '@astryxdesign/core/Badge';
import { PageHeader, AppCard, StatusBadge, LoadingView, EmptyView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';

const formatDuration = (startTime, endTime) => {
  if (!startTime) return '--';
  const start = new Date(startTime);
  const end = endTime ? new Date(endTime) : new Date();
  const diffMins = Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60000));
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
};

const formatCurrency = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const getInitials = (name) => {
  if (!name) return 'EM';
  const parts = String(name).trim().split(/\s+/);
  return parts.length >= 2
    ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    : parts[0].slice(0, 2).toUpperCase();
};

const AdminDashboard = () => {
  const [stats, setStats] = useState({
    total_employees: 0,
    present_today: 0,
    working_now: 0,
    live_attendance: [],
  });
  const [invoices, setInvoices] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [sites, setSites] = useState([]);
  const [securityForms, setSecurityForms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [attendanceFilter, setAttendanceFilter] = useState('ALL');
  const [attendanceSearch, setAttendanceSearch] = useState('');

  const fetchAllData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [dashRes, invRes, expRes, sitesRes, secRes] = await Promise.allSettled([
        api.get('/admin/dashboard'),
        api.get('/invoices'),
        api.get('/expenses'),
        api.get('/admin/sites'),
        api.get('/security-forms'),
      ]);

      if (dashRes.status === 'fulfilled' && dashRes.value?.data) {
        setStats({
          total_employees: Number(dashRes.value.data.total_employees || 0),
          present_today: Number(dashRes.value.data.present_today || 0),
          working_now: Number(dashRes.value.data.working_now || 0),
          live_attendance: Array.isArray(dashRes.value.data.live_attendance)
            ? dashRes.value.data.live_attendance
            : [],
        });
      }
      if (invRes.status === 'fulfilled') {
        setInvoices(Array.isArray(invRes.value?.data) ? invRes.value.data : []);
      }
      if (expRes.status === 'fulfilled') {
        setExpenses(Array.isArray(expRes.value?.data) ? expRes.value.data : []);
      }
      if (sitesRes.status === 'fulfilled') {
        setSites(Array.isArray(sitesRes.value?.data) ? sitesRes.value.data : []);
      }
      if (secRes.status === 'fulfilled') {
        setSecurityForms(Array.isArray(secRes.value?.data) ? secRes.value.data : []);
      }
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Failed to fetch dashboard data', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAllData(false);
    const interval = setInterval(() => fetchAllData(false), 60000);
    return () => clearInterval(interval);
  }, []);

  const derived = useMemo(() => {
    const totalEmp = Number(stats.total_employees || 0);
    const present = Number(stats.present_today || 0);
    const working = Number(stats.working_now || 0);
    const attendanceRate = totalEmp > 0 ? Math.min(100, Math.round((present / totalEmp) * 100)) : 0;
    const activeShiftPct = present > 0 ? Math.min(100, Math.round((working / present) * 100)) : 0;

    const totalBilled = invoices.reduce((sum, inv) => sum + (parseFloat(inv.total_amount) || 0), 0);
    const pendingInvoicesCount = invoices.filter((inv) => {
      const s = String(inv.status || 'PENDING').toUpperCase();
      return s === 'PENDING' || s === 'DRAFT';
    }).length;

    const pendingExpenses = expenses.filter(
      (exp) => String(exp.status || '').toUpperCase() === 'PENDING',
    );
    const pendingExpensesTotal = pendingExpenses.reduce(
      (sum, exp) => sum + (parseFloat(exp.amount) || 0),
      0,
    );

    const activeSites = sites.filter((s) => String(s.status || '').toUpperCase() === 'ACTIVE').length;
    const faultySites = sites.filter(
      (s) => String(s.operational_status || '').toLowerCase() === 'panel faulty',
    ).length;

    return {
      totalEmp,
      present,
      working,
      absentOrOff: Math.max(0, totalEmp - present),
      attendanceRate,
      activeShiftPct,
      totalBilled,
      pendingInvoicesCount,
      pendingExpenses,
      pendingExpensesTotal,
      activeSites,
      faultySites,
    };
  }, [stats, invoices, expenses, sites]);

  const filteredAttendance = useMemo(() => {
    const q = attendanceSearch.trim().toLowerCase();
    return stats.live_attendance.filter((record) => {
      const normalizedStatus = String(record.status || '').toUpperCase();
      const matchesFilter =
        attendanceFilter === 'ALL' ||
        (attendanceFilter === 'WORKING' && normalizedStatus === 'WORKING') ||
        (attendanceFilter === 'COMPLETED' && normalizedStatus !== 'WORKING');

      const matchesSearch =
        !q ||
        (record.emp_name && record.emp_name.toLowerCase().includes(q)) ||
        (record.site_name && record.site_name.toLowerCase().includes(q));

      return matchesFilter && matchesSearch;
    });
  }, [stats.live_attendance, attendanceFilter, attendanceSearch]);

  if (loading) {
    return <LoadingView label="Loading dashboard metrics..." />;
  }

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const recentInvoices = invoices.slice(0, 5);
  const recentPendingExpenses = derived.pendingExpenses.slice(0, 5);

  return (
    <div className="space-y-6 w-full">
      <PageHeader
        eyebrow="01 // Executive Command Center"
        title="Admin Dashboard"
        subtitle={`${todayFormatted}${lastUpdated ? ` • Synced at ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`}
        icon={LayoutDashboard}
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              icon={<RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />}
              label={refreshing ? 'Refreshing...' : 'Refresh'}
              isDisabled={refreshing}
              onClick={() => fetchAllData(true)}
            />
            <Button
              variant="secondary"
              size="md"
              href="/admin/attendance-report"
              icon={<Calendar className="w-4 h-4" />}
              label="Monthly Report"
            />
            <Button
              variant="primary"
              size="md"
              href="/admin/invoice/new"
              icon={<Plus className="w-4 h-4" />}
              label="Create Invoice"
            />
          </>
        }
      />

      {/* Top 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 md:gap-5">
        <div className="rounded-2xl border border-zinc-200/85 bg-white p-5 shadow-card hover:shadow-card-hover transition-all dark:border-white/10 dark:bg-[#121216]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/70 bg-zinc-50 text-[#3E0F8D] dark:border-white/10 dark:bg-white/5 dark:text-[#9564DD]">
              <Users className="w-5 h-5" />
            </div>
            <Badge variant="neutral" label={`${derived.attendanceRate}% PRESENT`} />
          </div>
          <div className="mt-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Active Workforce
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                {derived.totalEmp}
              </span>
              <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                {derived.absentOrOff} off-duty
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full rounded-full bg-zinc-100 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#3E0F8D] dark:bg-[#9564DD] transition-all duration-500"
                style={{ width: `${derived.attendanceRate}%` }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/85 bg-white p-5 shadow-card hover:shadow-card-hover transition-all dark:border-white/10 dark:bg-[#121216]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">
              <UserCheck className="w-5 h-5" />
            </div>
            <Badge
              variant={derived.working > 0 ? 'green' : 'gray'}
              label={`${derived.working} WORKING NOW`}
            />
          </div>
          <div className="mt-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Checked In Today
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
                {derived.present}
              </span>
              <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                {Math.max(0, derived.present - derived.working)} completed
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full rounded-full bg-zinc-100 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${derived.activeShiftPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/85 bg-white p-5 shadow-card hover:shadow-card-hover transition-all dark:border-white/10 dark:bg-[#121216]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/70 bg-zinc-50 text-zinc-800 dark:border-white/10 dark:bg-white/5 dark:text-zinc-100">
              <FileText className="w-5 h-5" />
            </div>
            <Badge
              variant={derived.pendingInvoicesCount > 0 ? 'yellow' : 'green'}
              label={`${derived.pendingInvoicesCount} PENDING`}
            />
          </div>
          <div className="mt-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Total Billed ({invoices.length} Bills)
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 truncate">
                {formatCurrency(derived.totalBilled)}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Invoices ledger</span>
              <Link
                to="/admin/invoices"
                className="font-semibold text-[#3E0F8D] dark:text-[#9564DD] inline-flex items-center gap-0.5 hover:underline"
              >
                Open <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200/85 bg-white p-5 shadow-card hover:shadow-card-hover transition-all dark:border-white/10 dark:bg-[#121216]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/70 bg-zinc-50 text-zinc-800 dark:border-white/10 dark:bg-white/5 dark:text-zinc-100">
              <Receipt className="w-5 h-5" />
            </div>
            <Badge
              variant={derived.faultySites > 0 ? 'red' : 'blue'}
              label={
                derived.faultySites > 0
                  ? `${derived.faultySites} PANEL FAULT`
                  : `${derived.activeSites} ACTIVE SITES`
              }
            />
          </div>
          <div className="mt-4">
            <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Pending Reimbursements ({derived.pendingExpenses.length})
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 truncate">
                {formatCurrency(derived.pendingExpensesTotal)}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Expense queue</span>
              <Link
                to="/admin/expenses"
                className="font-semibold text-[#3E0F8D] dark:text-[#9564DD] inline-flex items-center gap-0.5 hover:underline"
              >
                Review <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Grid: Live Attendance Stream (8 cols) + Operations Control Rail (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Live Attendance Feed */}
        <div className="xl:col-span-8 rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                  Live Attendance Today
                </h3>
                <Badge variant="purple" label={`${filteredAttendance.length} Check-ins`} />
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Real-time field check-ins and shift durations (auto-syncs every 60s)
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              href="/admin/attendance-list"
              label="Full Attendance Log"
              endContent={<ArrowUpRight className="w-3.5 h-3.5" />}
            />
          </div>

          <div className="px-5 py-3 border-b border-zinc-200/60 dark:border-white/8 bg-zinc-50/70 dark:bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <SegmentedControl
              value={attendanceFilter}
              onChange={setAttendanceFilter}
              label="Filter live attendance"
              size="sm"
            >
              <SegmentedControlItem value="ALL" label={`All (${stats.live_attendance.length})`} />
              <SegmentedControlItem value="WORKING" label={`Working (${derived.working})`} />
              <SegmentedControlItem
                value="COMPLETED"
                label={`Done (${Math.max(0, stats.live_attendance.length - derived.working)})`}
              />
            </SegmentedControl>

            <div className="w-full sm:w-64">
              <TextInput
                type="search"
                label="Filter employees or sites"
                isLabelHidden
                size="sm"
                width="100%"
                value={attendanceSearch}
                onChange={setAttendanceSearch}
                startIcon={<Search className="w-3.5 h-3.5" />}
                placeholder="Search employee or site..."
                hasClear
              />
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            {filteredAttendance.length === 0 ? (
              <div className="p-6">
                <EmptyView
                  icon={<Briefcase className="w-8 h-8" />}
                  title="No matching attendance records"
                  description={
                    stats.live_attendance.length === 0
                      ? 'Employees have not checked in yet today.'
                      : 'Try clearing the search query or switching tabs.'
                  }
                />
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/50 dark:bg-white/[0.015] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    <th className="py-3 px-5 font-medium">Employee</th>
                    <th className="py-3 px-4 font-medium">Site</th>
                    <th className="py-3 px-4 font-medium">Check In</th>
                    <th className="py-3 px-4 font-medium hidden sm:table-cell">Check Out</th>
                    <th className="py-3 px-4 font-medium hidden md:table-cell">Duration</th>
                    <th className="py-3 px-5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                  {filteredAttendance.map((record) => (
                    <tr
                      key={record.id}
                      className="hover:bg-zinc-50/80 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 dark:border-white/12 bg-zinc-100 dark:bg-white/[0.06] font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-100">
                            {getInitials(record.emp_name)}
                          </div>
                          <span className="text-xs md:text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                            {record.emp_name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs md:text-sm text-zinc-600 dark:text-zinc-300 truncate max-w-[160px]">
                        {record.site_name || 'N/A'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {new Date(record.check_in_time).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-500 dark:text-zinc-400 hidden sm:table-cell whitespace-nowrap">
                        {record.check_out_time
                          ? new Date(record.check_out_time).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '--:--'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-zinc-600 dark:text-zinc-400 hidden md:table-cell whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-zinc-400" />
                          {formatDuration(record.check_in_time, record.check_out_time)}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <StatusBadge
                          status={record.status}
                          label={record.status === 'WORKING' ? 'Working' : record.status}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right Operations Control Column */}
        <div className="xl:col-span-4 space-y-6">
          {/* Site Infrastructure & Security Forms Summary */}
          <AppCard padding={5}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-400 dark:text-zinc-500">
                  Infrastructure
                </div>
                <h3 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
                  Site & Survey Health
                </h3>
              </div>
              <MapPin className="w-5 h-5 text-[#3E0F8D] dark:text-[#9564DD]" />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 rounded-xl border border-zinc-200/75 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02]">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Active Sites
                  </span>
                </div>
                <span className="font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  {derived.activeSites} / {sites.length}
                </span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl border border-zinc-200/75 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02]">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 ${derived.faultySites > 0 ? 'text-red-500' : 'text-zinc-400'}`}
                  />
                  <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Panel Faults Reported
                  </span>
                </div>
                <Badge
                  variant={derived.faultySites > 0 ? 'red' : 'green'}
                  label={derived.faultySites > 0 ? `${derived.faultySites} Issues` : 'All Clear'}
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl border border-zinc-200/75 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02]">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-[#3E0F8D] dark:text-[#9564DD] shrink-0" />
                  <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Security Checklists
                  </span>
                </div>
                <span className="font-mono text-sm font-bold text-zinc-950 dark:text-zinc-50">
                  {securityForms.length}
                </span>
              </div>
            </div>
          </AppCard>

          {/* Quick Shortcuts Matrix */}
          <AppCard padding={5}>
            <div className="mb-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-400 dark:text-zinc-500">
                Shortcuts
              </div>
              <h3 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
                Quick Workspace Actions
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Link
                to="/admin/invoice/new"
                className="group p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] hover:border-zinc-900 dark:hover:border-white/30 transition-all"
              >
                <FileText className="w-4 h-4 text-[#3E0F8D] dark:text-[#9564DD] mb-2" />
                <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  New Invoice
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Generate bill
                </div>
              </Link>

              <Link
                to="/admin/expenses"
                className="group p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] hover:border-zinc-900 dark:hover:border-white/30 transition-all"
              >
                <Receipt className="w-4 h-4 text-amber-500 mb-2" />
                <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Approvals
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {derived.pendingExpenses.length} pending
                </div>
              </Link>

              <Link
                to="/admin/security-requirements/new"
                className="group p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] hover:border-zinc-900 dark:hover:border-white/30 transition-all"
              >
                <Shield className="w-4 h-4 text-emerald-500 mb-2" />
                <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Security Form
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Branch survey
                </div>
              </Link>

              <Link
                to="/admin/employees"
                className="group p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] hover:border-zinc-900 dark:hover:border-white/30 transition-all"
              >
                <Users className="w-4 h-4 text-blue-500 mb-2" />
                <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                  Staff Roster
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {derived.totalEmp} active
                </div>
              </Link>
            </div>
          </AppCard>
        </div>
      </div>

      {/* Bottom Operational Split: Recent Invoices & Pending Expense Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Invoices */}
        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-white/10 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
                Recent Invoices
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Latest service bills created across branches
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              href="/admin/invoices"
              label="View All"
              endContent={<ArrowUpRight className="w-3.5 h-3.5" />}
            />
          </div>

          {recentInvoices.length === 0 ? (
            <div className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No invoices created yet.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200/60 dark:divide-white/8">
              {recentInvoices.map((inv) => (
                <Link
                  key={inv.id}
                  to={`/admin/invoice/${inv.id}/edit`}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-zinc-50/80 dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold text-zinc-950 dark:text-zinc-50 truncate">
                      {inv.invoice_no}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {inv.client_name || 'N/A'} •{' '}
                      {inv.invoice_date
                        ? new Date(inv.invoice_date).toLocaleDateString('en-GB')
                        : '-'}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      {formatCurrency(inv.total_amount)}
                    </span>
                    <StatusBadge status={inv.status || 'PENDING'} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Pending Expenses Queue */}
        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-white/10 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-zinc-950 dark:text-zinc-50">
                Pending Expense Requests
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Claims awaiting admin approval or rejection
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              href="/admin/expenses"
              label="Manage Queue"
              endContent={<ArrowUpRight className="w-3.5 h-3.5" />}
            />
          </div>

          {recentPendingExpenses.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              All reimbursement requests have been processed.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200/60 dark:divide-white/8">
              {recentPendingExpenses.map((exp) => (
                <Link
                  key={exp.id}
                  to="/admin/expenses"
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-zinc-50/80 dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-zinc-950 dark:text-zinc-50 truncate">
                      {exp.emp_name}{' '}
                      <span className="font-mono text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                        ({exp.emp_code})
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {exp.category} •{' '}
                      {exp.expense_date
                        ? new Date(exp.expense_date).toLocaleDateString('en-GB')
                        : '-'}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      {formatCurrency(exp.amount)}
                    </span>
                    <StatusBadge status={exp.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
