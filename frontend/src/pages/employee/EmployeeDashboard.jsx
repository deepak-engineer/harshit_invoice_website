import React, { useState, useEffect } from 'react';
import { Calendar, IndianRupee, Clock, Wallet, ChevronLeft, ChevronRight, MapPin, Check } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { PageHeader, StatCard, AppCard, StatusBadge, AppModal, LoadingView, EmptyView } from '../../components/ui/AstryxUI';
import api from '../../utils/api';
import { holidays2026 } from '../../utils/holidays2026';

const SITE_STATUS_OPTIONS = [
    { value: '', label: 'Select' },
    { value: 'None', label: 'None' },
    { value: 'N/A', label: 'N/A' },
    { value: 'Panel Faulty', label: 'Panel Faulty' },
];

const STATE_OPTIONS = [
    { value: '', label: 'All States' },
    ...Object.keys(holidays2026).sort().map((state) => ({ value: state, label: state })),
];

const EmployeeDashboard = () => {
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [siteStatus, setSiteStatus] = useState('N/A');
    const [requirements, setRequirements] = useState('');
    const [updating, setUpdating] = useState(false);
    const [reportingSiteId, setReportingSiteId] = useState(null);

    // Site Assignment State
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [searchState, setSearchState] = useState('');
    const [availableSites, setAvailableSites] = useState([]);
    const [isAssigning, setIsAssigning] = useState(false);

    // Salary Modal State
    const [salaryReportModal, setSalaryReportModal] = useState({
        isOpen: false,
        month: new Date().getMonth() + 1,
        year: new Date().getFullYear(),
        data: null,
        loading: false,
    });

    const fetchStats = async () => {
        try {
            const [meRes, attRes] = await Promise.all([
                api.get('/me'),
                api.get('/me/attendance'),
            ]);

            setStats({
                employee: meRes.data,
                today: attRes.data.today,
            });
            if (meRes.data.site) {
                setSiteStatus(meRes.data.site.operational_status || 'N/A');
                setRequirements(meRes.data.site.requirements_note || '');
            }
        } catch (error) {
            console.error('Error fetching employee dashboard', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchTerm);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    const fetchSites = async () => {
        try {
            const res = await api.get(`/me/sites?search=${encodeURIComponent(debouncedSearch)}&state=${encodeURIComponent(searchState)}`);
            setAvailableSites(res.data);
        } catch (error) {
            console.error('Error fetching sites', error);
        }
    };

    useEffect(() => {
        fetchSites();
    }, [debouncedSearch, searchState]);

    const handleAssignSite = async (siteId) => {
        setIsAssigning(true);
        try {
            await api.post('/me/assign-site', { site_id: siteId });
            await fetchStats();
            await fetchSites();
        } catch (error) {
            alert(error.response?.data?.error || 'Failed to pick site.');
        } finally {
            setIsAssigning(false);
        }
    };

    const handleUnassignSite = async (siteId) => {
        setIsAssigning(true);
        try {
            await api.post('/me/unassign-site', { site_id: siteId });
            alert('Site un-picked successfully!');
            await fetchStats();
            await fetchSites();
        } catch (error) {
            alert('Failed to un-pick site.');
        } finally {
            setIsAssigning(false);
        }
    };

    const handleUpdateStatus = async (siteId) => {
        if (!siteStatus || siteStatus === 'N/A') return;
        setUpdating(true);
        try {
            await api.post('/me/site-status', {
                site_id: siteId,
                status: siteStatus,
                requirements: siteStatus === 'Requirements' ? requirements : '',
            });
            alert('Site status updated successfully!');
            fetchStats();
            setReportingSiteId(null);
        } catch (error) {
            alert('Failed to update status.');
        } finally {
            setUpdating(false);
        }
    };

    const openSalaryReport = () => {
        const m = new Date().getMonth() + 1;
        const y = new Date().getFullYear();
        setSalaryReportModal({ isOpen: true, month: m, year: y, data: null, loading: true });
        fetchSalaryReport(m, y);
    };

    const fetchSalaryReport = async (month, year) => {
        try {
            const res = await api.get(`/me/salary-report?month=${month.toString().padStart(2, '0')}&year=${year}`);

            const data = res.data;
            const mStr = month.toString().padStart(2, '0');
            let holDays = 0;

            if (data.state && holidays2026[data.state]) {
                holidays2026[data.state].forEach((hDate) => {
                    if (hDate.startsWith(`${mStr}-`)) {
                        const day = parseInt(hDate.split('-')[1], 10);
                        const d = new Date(year, month - 1, day);
                        if (d.getDay() !== 0) {
                            holDays++;
                        }
                    }
                });
            }
            data.holiday_days = holDays;
            data.total_salary += holDays * data.daily_salary;

            setSalaryReportModal((prev) => ({ ...prev, data, loading: false }));
        } catch (err) {
            alert('Failed to load salary report');
            setSalaryReportModal((prev) => ({ ...prev, loading: false }));
        }
    };

    const changeReportMonth = (direction) => {
        setSalaryReportModal((prev) => {
            let m = prev.month;
            let y = prev.year;
            if (direction === 'prev') {
                m -= 1;
                if (m === 0) {
                    m = 12;
                    y -= 1;
                }
            } else {
                m += 1;
                if (m === 13) {
                    m = 1;
                    y += 1;
                }
            }
            fetchSalaryReport(m, y);
            return { ...prev, month: m, year: y, loading: true };
        });
    };

    if (loading) return <LoadingView label="Loading dashboard..." />;

    const { employee, today } = stats;

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={`Employee ID: ${employee.emp_id}`}
                title={`Welcome, ${employee.name}`}
                subtitle="View daily attendance, manage assigned sites, and inspect monthly salary slips."
                actions={
                    <Button
                        variant="primary"
                        size="md"
                        label="My Salary Report"
                        icon={<Wallet className="w-4 h-4" />}
                        onClick={openSalaryReport}
                    />
                }
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 md:gap-5">
                <StatCard
                    label="Today's Status"
                    value={today ? today.status : 'Not Checked In'}
                    icon={Calendar}
                    hint="Shift"
                />
                <StatCard
                    label="Daily Salary"
                    value={`₹${employee.daily_salary}`}
                    icon={IndianRupee}
                    hint="Rate"
                />
                <StatCard
                    label="Check In Time"
                    value={today?.check_in_time ? new Date(today.check_in_time).toLocaleTimeString() : '--:--'}
                    icon={Clock}
                    hint="Today"
                />
            </div>

            <AppCard padding={5}>
                <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
                        <MapPin className="w-5 h-5 text-[#3E0F8D] dark:text-[#9564DD]" />
                        Your Picked Sites
                    </h2>
                    <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        {(employee.sites || []).length} assigned
                    </span>
                </div>

                {employee.sites && employee.sites.length > 0 ? (
                    <div className="space-y-3">
                        {employee.sites.map((site) => (
                            <div
                                key={site.id}
                                className="bg-zinc-50/70 dark:bg-white/[0.02] p-4 rounded-xl border border-zinc-200/80 dark:border-white/10"
                            >
                                <div className="flex flex-col sm:flex-row justify-between sm:items-start gap-4">
                                    <div>
                                        <p className="font-display font-bold text-zinc-950 dark:text-zinc-50 text-base">
                                            {site.name}
                                        </p>
                                        <p className="font-mono text-xs font-semibold text-[#3E0F8D] dark:text-[#9564DD] mt-0.5 mb-1">
                                            BRANCH: {site.code}
                                        </p>
                                        <p className="text-sm text-zinc-500 dark:text-zinc-400">{site.address}</p>
                                    </div>
                                    <div className="flex flex-wrap gap-2 shrink-0">
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            label={reportingSiteId === site.id ? 'Cancel' : 'Report Status'}
                                            onClick={() => setReportingSiteId(reportingSiteId === site.id ? null : site.id)}
                                        />
                                        <Button
                                            variant="destructive"
                                            size="sm"
                                            label="Un-pick"
                                            isDisabled={isAssigning}
                                            onClick={() => handleUnassignSite(site.id)}
                                        />
                                    </div>
                                </div>

                                {reportingSiteId === site.id && (
                                    <div className="mt-4 pt-4 border-t border-zinc-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-end gap-3">
                                        <div className="flex-1">
                                            <Selector
                                                label="Status"
                                                size="md"
                                                width="100%"
                                                value={siteStatus || ''}
                                                onChange={(val) => setSiteStatus(val)}
                                                options={SITE_STATUS_OPTIONS}
                                            />
                                        </div>
                                        <Button
                                            variant="primary"
                                            size="md"
                                            label={updating ? 'Updating...' : 'Save Status'}
                                            isLoading={updating}
                                            isDisabled={updating}
                                            onClick={() => handleUpdateStatus(site.id)}
                                        />
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                ) : (
                    <EmptyView
                        icon={<MapPin className="w-8 h-8 text-zinc-400" />}
                        title="No sites picked yet"
                        description="Search and pick an available branch site below."
                    />
                )}
            </AppCard>

            <AppCard padding={5}>
                <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-zinc-50 mb-4">
                    Available Sites
                </h2>
                <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row gap-3">
                        <div className="flex-1">
                            <TextInput
                                type="search"
                                label="Search available sites"
                                isLabelHidden
                                size="lg"
                                width="100%"
                                placeholder="Search site by Name or Branch Code..."
                                value={searchTerm}
                                onChange={(val) => setSearchTerm(val)}
                                hasClear
                            />
                        </div>
                        <div className="w-full sm:w-52 shrink-0">
                            <Selector
                                label="Filter by State"
                                isLabelHidden
                                size="lg"
                                width="100%"
                                hasSearch
                                value={searchState}
                                onChange={(val) => setSearchState(val)}
                                options={STATE_OPTIONS}
                                placeholder="All States"
                            />
                        </div>
                    </div>

                    {availableSites.length > 0 ? (
                        <div className="max-h-72 overflow-y-auto custom-scrollbar space-y-2 border border-zinc-200/80 dark:border-white/10 rounded-xl p-2.5 bg-zinc-50/50 dark:bg-black/20">
                            {availableSites.map((site) => (
                                <div
                                    key={site.id}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-white dark:bg-[#121216] rounded-xl border border-zinc-200/70 dark:border-white/10"
                                >
                                    <div>
                                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm flex flex-wrap items-center gap-2">
                                            <span>{site.name}</span>
                                            {site.operational_status && (
                                                <StatusBadge status={site.operational_status} />
                                            )}
                                        </div>
                                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                            <span className="font-mono">{site.code}</span> — {site.city || site.address}
                                        </p>
                                    </div>
                                    {employee?.sites?.some((s) => s.id === site.id) ? (
                                        <StatusBadge
                                            status="ACTIVE"
                                            label="Picked by you"
                                            icon={<Check className="w-3.5 h-3.5" />}
                                        />
                                    ) : site.picked_by_name ? (
                                        <StatusBadge
                                            status="WORKING"
                                            label={`Picked by ${site.picked_by_name}`}
                                        />
                                    ) : (
                                        <Button
                                            variant="primary"
                                            size="sm"
                                            label="Pick"
                                            isDisabled={isAssigning}
                                            onClick={() => handleAssignSite(site.id)}
                                        />
                                    )}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs font-mono text-zinc-400 p-4 text-center">
                            No sites found matching &quot;{searchTerm}&quot;
                        </p>
                    )}
                </div>
            </AppCard>

            <AppModal
                isOpen={salaryReportModal.isOpen}
                onClose={() => setSalaryReportModal({ isOpen: false, data: null })}
                title="My Salary Report"
                subtitle="Monthly attendance breakdown, regional holidays, and estimated payout."
                width={680}
                purpose="informational"
                footer={
                    <div className="flex justify-end w-full">
                        <Button
                            variant="secondary"
                            size="md"
                            label="Close"
                            onClick={() => setSalaryReportModal({ isOpen: false, data: null })}
                        />
                    </div>
                }
            >
                <div className="space-y-5">
                    <div className="flex justify-between items-center p-2.5 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03]">
                        <IconButton
                            variant="ghost"
                            size="md"
                            label="Previous month"
                            icon={<ChevronLeft className="w-5 h-5" />}
                            onClick={() => changeReportMonth('prev')}
                        />
                        <h4 className="font-display font-bold text-zinc-900 dark:text-zinc-100">
                            {new Date(salaryReportModal.year, salaryReportModal.month - 1).toLocaleString('default', {
                                month: 'long',
                                year: 'numeric',
                            })}
                        </h4>
                        <IconButton
                            variant="ghost"
                            size="md"
                            label="Next month"
                            icon={<ChevronRight className="w-5 h-5" />}
                            onClick={() => changeReportMonth('next')}
                        />
                    </div>

                    {salaryReportModal.loading ? (
                        <LoadingView label="Calculating monthly salary..." />
                    ) : salaryReportModal.data ? (
                        <div className="space-y-5">
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                <div className="bg-zinc-50 dark:bg-white/[0.03] p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 text-center">
                                    <div className="font-mono text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1">
                                        Present
                                    </div>
                                    <div className="font-display text-2xl font-black text-emerald-600 dark:text-emerald-400">
                                        {salaryReportModal.data.present_days}
                                    </div>
                                </div>
                                <div className="bg-zinc-50 dark:bg-white/[0.03] p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 text-center">
                                    <div className="font-mono text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1">
                                        Half Days
                                    </div>
                                    <div className="font-display text-2xl font-black text-amber-500">
                                        {salaryReportModal.data.half_days}
                                    </div>
                                </div>
                                <div className="bg-zinc-50 dark:bg-white/[0.03] p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 text-center">
                                    <div className="font-mono text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1">
                                        Holidays
                                    </div>
                                    <div className="font-display text-2xl font-black text-blue-500">
                                        {salaryReportModal.data.holiday_days || 0}
                                    </div>
                                </div>
                                <div className="bg-zinc-50 dark:bg-white/[0.03] p-3.5 rounded-xl border border-zinc-200/80 dark:border-white/10 text-center">
                                    <div className="font-mono text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1">
                                        Absent
                                    </div>
                                    <div className="font-display text-2xl font-black text-red-500">
                                        {salaryReportModal.data.absent_days}
                                    </div>
                                </div>
                                <div className="col-span-2 sm:col-span-1 bg-[#3E0F8D]/10 dark:bg-[#9564DD]/15 p-3.5 rounded-xl border border-[#3E0F8D]/25 dark:border-[#9564DD]/30 text-center">
                                    <div className="font-mono text-[10px] font-bold text-[#3E0F8D] dark:text-[#9564DD] uppercase tracking-wider mb-1">
                                        Total
                                    </div>
                                    <div className="font-mono text-xl font-black text-[#3E0F8D] dark:text-zinc-50">
                                        ₹{salaryReportModal.data.total_salary.toFixed(2)}
                                    </div>
                                </div>
                            </div>

                            {salaryReportModal.data.state && (
                                <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400 text-center">
                                    Holidays calculated for:{' '}
                                    <strong className="text-zinc-800 dark:text-zinc-200">
                                        {salaryReportModal.data.state}
                                    </strong>
                                </div>
                            )}

                            <div className="border border-zinc-200/80 dark:border-white/10 rounded-xl overflow-hidden bg-white dark:bg-black/20">
                                <table className="w-full text-left text-sm">
                                    <thead className="bg-zinc-50 dark:bg-white/[0.03] border-b border-zinc-200/80 dark:border-white/10 font-mono text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                                        <tr>
                                            <th className="px-5 py-3">Date</th>
                                            <th className="px-5 py-3 text-right">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-200/60 dark:divide-white/5">
                                        {salaryReportModal.data.records.length > 0 ? (
                                            salaryReportModal.data.records.map((r, i) => (
                                                <tr
                                                    key={i}
                                                    className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.02] transition-colors"
                                                >
                                                    <td className="px-5 py-3 font-medium text-zinc-800 dark:text-zinc-200">
                                                        {new Date(r.attendance_date).toLocaleDateString('en-GB', {
                                                            day: 'numeric',
                                                            month: 'short',
                                                            year: 'numeric',
                                                        })}
                                                    </td>
                                                    <td className="px-5 py-3 text-right">
                                                        <StatusBadge status={r.status} />
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td
                                                    colSpan="2"
                                                    className="px-5 py-8 text-center text-zinc-400 italic"
                                                >
                                                    No attendance records found for{' '}
                                                    {new Date(salaryReportModal.year, salaryReportModal.month - 1).toLocaleString(
                                                        'default',
                                                        { month: 'long', year: 'numeric' },
                                                    )}
                                                    .
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ) : (
                        <div className="text-center text-zinc-500 dark:text-zinc-400 py-10">
                            Failed to load data
                        </div>
                    )}
                </div>
            </AppModal>
        </div>
    );
};

export default EmployeeDashboard;
