import React, { useState, useEffect } from 'react';
import {
  Plus,
  Edit2,
  Camera,
  CheckCircle,
  Trash2,
  Wallet,
  ChevronLeft,
  ChevronRight,
  Shield,
  ShieldOff,
  UserCog,
  Banknote,
  ImagePlus,
  Users,
  Search,
} from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Switch } from '@astryxdesign/core/Switch';
import {
  PageHeader,
  StatusBadge,
  AppModal,
  LoadingView,
  EmptyView,
} from '../../components/ui/AstryxUI';
import api, { v1Api } from '../../utils/api';
import toast from 'react-hot-toast';
import PhotoUploadModal from './PhotoUploadModal';
import { INDIAN_STATES } from '../../utils/indianStates';
import { formatINR, paiseFromRupeesString, toIstDate } from '@crons/shared';

const EmployeeManagement = () => {
  const [employees, setEmployees] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);

  const isSuperAdmin = localStorage.getItem('is_super_admin') === 'true';

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isFaceOpen, setIsFaceOpen] = useState(false);
  const [viewingPhoto, setViewingPhoto] = useState(null);
  const [salaryModal, setSalaryModal] = useState({
    isOpen: false,
    emp: null,
    isApproveMode: false,
  });
  const [salaryInput, setSalaryInput] = useState('');
  const [salaryEffectiveFrom, setSalaryEffectiveFrom] = useState(() => toIstDate(new Date()));
  const [salaryReason, setSalaryReason] = useState('Salary rate updated by admin');
  const [salaryHistory, setSalaryHistory] = useState([]);
  const [siteInput, setSiteInput] = useState('');
  const [designationInput, setDesignationInput] = useState('');
  const [canSelfPickInput, setCanSelfPickInput] = useState(true);
  const [salaryReportModal, setSalaryReportModal] = useState({
    isOpen: false,
    emp: null,
    month: new Date().getMonth() + 1,
    year: new Date().getFullYear(),
    data: null,
    loading: false,
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [filteredEmployees, setFilteredEmployees] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  const [selectedEmp, setSelectedEmp] = useState(null);
  const [formData, setFormData] = useState({
    emp_id: '',
    first_name: '',
    last_name: '',
    email: '',
    daily_salary: '',
    site_id: '',
    team_id: '',
    photo: '',
    status: 'ACTIVE',
    state: '',
  });
  const [newSiteData, setNewSiteData] = useState({
    name: '',
    code: '',
    address: '',
    state: '',
    status: 'ACTIVE',
  });
  const [submittingForm, setSubmittingForm] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  const fetchData = async () => {
    try {
      const [empRes, siteRes] = await Promise.all([
        api.get('/admin/employees'),
        api.get('/admin/sites'),
      ]);
      setEmployees(empRes.data);
      setSites(siteRes.data);
    } catch {
      toast.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    if (!debouncedSearch) {
      setFilteredEmployees(employees);
    } else {
      const lowerSearch = debouncedSearch.toLowerCase();
      setFilteredEmployees(
        employees.filter(
          (emp) =>
            (emp.emp_id && emp.emp_id.toLowerCase().includes(lowerSearch)) ||
            (emp.name && emp.name.toLowerCase().includes(lowerSearch))
        )
      );
    }
    setCurrentPage(1);
  }, [debouncedSearch, employees]);

  const handleSelectAll = (checked) => {
    if (checked) {
      setSelectedIds(filteredEmployees.map((emp) => emp.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelect = (id) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((selectedId) => selectedId !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (window.confirm(`Are you sure you want to delete ${selectedIds.length} employees?`)) {
      try {
        await api.post('/admin/employees/bulk-delete', { ids: selectedIds });
        toast.success('Employees deleted successfully');
        setSelectedIds([]);
        fetchData();
      } catch (error) {
        toast.error(error.response?.data?.error || 'Failed to delete employees');
      }
    }
  };

  const handleSendOtp = async () => {
    if (!formData.email) {
      toast.error('Please enter email first');
      return;
    }
    setVerifyingOtp(true);
    try {
      await api.post('/admin/send-new-employee-otp', { email: formData.email });
      setOtpSent(true);
      toast.success('OTP sent to email');
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to send OTP');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otp) {
      toast.error('Please enter OTP');
      return;
    }
    setVerifyingOtp(true);
    try {
      await api.post('/admin/verify-new-employee-otp', { email: formData.email, otp });
      setIsEmailVerified(true);
      toast.success('Email verified successfully!');
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to verify OTP');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!selectedEmp && !isEmailVerified) {
      toast.error('Please verify the email with OTP first');
      return;
    }
    setSubmittingForm(true);
    try {
      let finalSiteId = formData.site_id;
      if (finalSiteId === 'NEW_SITE') {
        const siteRes = await api.post('/admin/sites', newSiteData);
        finalSiteId = siteRes.data.id;
      }

      const payload = {
        ...formData,
        name: `${formData.first_name || ''} ${formData.last_name || ''}`.trim(),
        site_id: finalSiteId === 'NEW_SITE' || !finalSiteId ? '' : finalSiteId,
      };

      if (selectedEmp) {
        await api.put(`/admin/employees/${selectedEmp.id}`, payload);
        toast.success('Employee updated');
      } else {
        await api.post('/admin/employees', payload);
        toast.success('Employee created');
      }
      setIsFormOpen(false);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Operation failed');
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this employee?')) {
      try {
        await api.delete(`/admin/employees/${id}`);
        toast.success('Employee deleted successfully');
        fetchData();
      } catch (error) {
        toast.error(error.response?.data?.error || 'Failed to delete employee');
      }
    }
  };

  const handleToggleStatus = async (emp) => {
    const isCurrentlyActive = emp.is_active == 1;
    try {
      await api.put(`/superadmin/employees/${emp.id}/toggle`, {
        is_active: isCurrentlyActive ? 0 : 1,
      });
      toast.success(`Employee ${isCurrentlyActive ? 'blocked' : 'unblocked'} successfully`);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to toggle employee status');
    }
  };

  const handleEmployeeStatusToggle = async (emp) => {
    if (emp.status === 'PENDING') return;
    const newStatus = emp.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await api.put(`/admin/employees/${emp.id}`, { ...emp, status: newStatus });
      toast.success(`Status updated to ${newStatus}`);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to update status');
    }
  };

  const loadSalaryHistory = async (empId) => {
    try {
      const res = await v1Api.get(`/employees/${empId}/salary-history`);
      setSalaryHistory(Array.isArray(res.data?.items) ? res.data.items : []);
    } catch {
      setSalaryHistory([]);
    }
  };

  const handleApprove = (emp) => {
    setSalaryInput(emp.daily_salary || '');
    setSalaryEffectiveFrom(toIstDate(new Date()));
    setSalaryReason('Initial salary rate on approval');
    setSiteInput(emp.site_id ? String(emp.site_id) : '');
    setDesignationInput(emp.designation || '');
    setCanSelfPickInput(emp.can_self_pick_sites === undefined ? true : Boolean(Number(emp.can_self_pick_sites)));
    setSalaryModal({ isOpen: true, emp, isApproveMode: true });
    loadSalaryHistory(emp.id);
  };

  const handleUpdateSalary = (emp) => {
    setSalaryInput(emp.daily_salary || '');
    setSalaryEffectiveFrom(toIstDate(new Date()));
    setSalaryReason('Daily rate update');
    setSiteInput(emp.site_id ? String(emp.site_id) : '');
    setDesignationInput(emp.designation || '');
    setCanSelfPickInput(emp.can_self_pick_sites === undefined ? true : Boolean(Number(emp.can_self_pick_sites)));
    setSalaryModal({ isOpen: true, emp, isApproveMode: false });
    loadSalaryHistory(emp.id);
  };

  const handleSaveSalary = async (e) => {
    e.preventDefault();
    const { emp, isApproveMode } = salaryModal;
    let dailyPaise = 0;
    try {
      dailyPaise = paiseFromRupeesString(String(salaryInput || '0'));
      if (dailyPaise < 0) throw new Error('Negative');
    } catch {
      toast.error('Enter a valid amount (e.g. 600 or 600.50)');
      return;
    }

    if (!salaryEffectiveFrom) {
      toast.error('Effective date is required');
      return;
    }
    if (!salaryReason || salaryReason.trim().length < 3) {
      toast.error('Reason is required (min 3 characters)');
      return;
    }

    try {
      await v1Api.post(`/employees/${emp.id}/salary-history`, {
        daily_paise: dailyPaise,
        effective_from: salaryEffectiveFrom,
        reason: salaryReason.trim(),
      });

      await v1Api.put(`/admin/employees/${emp.id}/site-picking`, {
        designation: designationInput.trim() || null,
        can_self_pick_sites: Boolean(canSelfPickInput),
      });

      const siteChanged = String(emp.site_id || '') !== String(siteInput || '');
      if (isApproveMode || siteChanged) {
        const rupeesWhole = Math.trunc(dailyPaise / 100);
        const paisePart = String(dailyPaise % 100).padStart(2, '0');
        const payload = {
          ...emp,
          daily_salary: `${rupeesWhole}.${paisePart}`,
          site_id: siteInput || null,
        };
        if (isApproveMode) payload.status = 'ACTIVE';
        await api.put(`/admin/employees/${emp.id}`, payload);
      }

      toast.success(
        isApproveMode ? 'Employee approved with effective salary & eligibility recorded' : 'Assignments & salary updated'
      );
      setSalaryModal({ isOpen: false, emp: null, isApproveMode: false });
      fetchData();
    } catch (error) {
      const msg = error?.response?.data?.error?.message || error?.response?.data?.error || 'Failed to save salary rate';
      toast.error(msg);
    }
  };

  const openSalaryReport = (emp) => {
    const m = new Date().getMonth() + 1;
    const y = new Date().getFullYear();
    setSalaryReportModal({
      isOpen: true,
      emp,
      month: m,
      year: y,
      data: null,
      loading: true,
    });
    fetchSalaryReport(emp.id, m, y);
  };

  const fetchSalaryReport = async (empId, month, year) => {
    try {
      const ym = `${year}-${month.toString().padStart(2, '0')}`;
      const res = await v1Api.get(`/employees/${empId}/salary`, { params: { month: ym } });
      setSalaryReportModal((prev) => ({
        ...prev,
        data: res.data,
        loading: false,
      }));
    } catch {
      toast.error('Failed to load salary report');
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
      fetchSalaryReport(prev.emp.id, m, y);
      return { ...prev, month: m, year: y, loading: true };
    });
  };

  const openNew = () => {
    const autoEmpId = 'EMP' + Math.floor(10000 + Math.random() * 90000);
    setFormData({
      emp_id: autoEmpId,
      first_name: '',
      last_name: '',
      email: '',
      daily_salary: '',
      site_id: '',
      team_id: '',
      photo: '',
      status: 'ACTIVE',
      state: '',
    });
    setIsEmailVerified(false);
    setOtpSent(false);
    setOtp('');
    setNewSiteData({ name: '', code: '', address: '', state: '', status: 'ACTIVE' });
    setSelectedEmp(null);
    setIsFormOpen(true);
  };

  const openEdit = (emp) => {
    const [firstName, ...rest] = (emp.name || '').split(' ');
    const lastName = rest.join(' ');
    setFormData({
      ...emp,
      first_name: firstName,
      last_name: lastName,
      site_id: emp.site_id ? String(emp.site_id) : '',
    });
    setNewSiteData({ name: '', code: '', address: '', state: '', status: 'ACTIVE' });
    setSelectedEmp(emp);
    setIsFormOpen(true);
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData({ ...formData, photo: reader.result });
      };
      reader.readAsDataURL(file);
    }
  };

  const openFace = (emp) => {
    setSelectedEmp(emp);
    setIsFaceOpen(true);
  };

  const totalPages = Math.ceil(filteredEmployees.length / ITEMS_PER_PAGE);
  const paginatedEmployees = filteredEmployees.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );
  const pageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (page) => page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1
  );

  if (loading) return <LoadingView label="Loading employees..." />;

  const empStateOptions = [
    { value: '', label: '-- Default (From Site) --' },
    ...INDIAN_STATES.map((st) => ({ value: st, label: st })),
  ];

  const formSiteOptions = [
    { value: '', label: '-- None --' },
    { value: 'NEW_SITE', label: '+ Add New Site' },
    ...sites.map((s) => ({ value: String(s.id), label: `${s.code} - ${s.name}` })),
  ];

  const assignSiteOptions = [
    { value: '', label: '-- No Site --' },
    ...sites.map((s) => ({ value: String(s.id), label: `${s.code} - ${s.name}` })),
  ];

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          eyebrow="04 // Workforce"
          title="Employee Management"
          subtitle="Onboard employees, assign sites, review monthly salaries, and manage status"
          icon={Users}
          actions={
            <>
              <div className="w-full sm:w-64">
                <TextInput
                  type="search"
                  label="Search employees"
                  isLabelHidden
                  value={searchTerm}
                  onChange={setSearchTerm}
                  placeholder="Search by ID or Name..."
                  startIcon={<Search className="w-4 h-4" />}
                  hasClear
                  width="100%"
                />
              </div>
              {selectedIds.length > 0 && (
                <Button
                  variant="destructive"
                  size="md"
                  icon={<Trash2 className="w-4 h-4" />}
                  label={`Delete (${selectedIds.length})`}
                  onClick={handleBulkDelete}
                />
              )}
              <Button
                variant="primary"
                size="md"
                icon={<Plus className="w-4 h-4" />}
                label="Add Employee"
                onClick={openNew}
              />
            </>
          }
        />

        <div className="rounded-2xl border border-zinc-200/85 dark:border-white/10 bg-white dark:bg-[#121216] shadow-card overflow-hidden">
          <div className="w-full overflow-x-auto">
            {paginatedEmployees.length === 0 ? (
              <div className="p-6">
                <EmptyView
                  icon={<Users className="w-8 h-8" />}
                  title="No employees found"
                  description="Try adjusting your search or add a new employee."
                  actionLabel="Add Employee"
                  onAction={openNew}
                />
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.02] font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    <th className="py-3 px-3 md:px-4 w-10">
                      <CheckboxInput
                        label="Select all employees"
                        isLabelHidden
                        size="sm"
                        value={
                          filteredEmployees.length > 0 &&
                          selectedIds.length === filteredEmployees.length
                        }
                        onChange={handleSelectAll}
                      />
                    </th>
                    <th className="py-3 px-3 font-medium hidden sm:table-cell">ID</th>
                    <th className="py-3 px-3 font-medium">Photo</th>
                    <th className="py-3 px-3 font-medium">Name</th>
                    <th className="py-3 px-3 font-medium hidden lg:table-cell">Email</th>
                    <th className="py-3 px-3 font-medium">Assigned Site</th>
                    <th className="py-3 px-3 font-medium hidden xl:table-cell">Salary/Day</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                  {paginatedEmployees.map((emp) => (
                    <tr
                      key={emp.id}
                      className={`hover:bg-zinc-50/70 dark:hover:bg-white/[0.03] transition-colors ${
                        selectedIds.includes(emp.id) ? 'bg-[#3E0F8D]/5 dark:bg-[#9564DD]/10' : ''
                      }`}
                    >
                      <td className="py-3 px-3 md:px-4">
                        <CheckboxInput
                          label={`Select ${emp.name}`}
                          isLabelHidden
                          size="sm"
                          value={selectedIds.includes(emp.id)}
                          onChange={() => handleSelect(emp.id)}
                        />
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-zinc-500 dark:text-zinc-400 hidden sm:table-cell">
                        {emp.emp_id}
                      </td>
                      <td className="py-3 px-3">
                        {emp.photo ? (
                          <button
                            onClick={() =>
                              setViewingPhoto(
                                `${api.defaults.baseURL.replace(/\/api$/, '')}/uploads/employees/${emp.photo}`
                              )
                            }
                            className="focus:outline-none hover:opacity-80 transition-opacity rounded-lg overflow-hidden block border border-zinc-200 dark:border-white/10"
                            title="View enlarged photo"
                          >
                            <img
                              src={`${api.defaults.baseURL.replace(/\/api$/, '')}/uploads/employees/${emp.photo}`}
                              alt="Profile"
                              className="w-9 h-11 md:w-11 md:h-14 object-cover"
                            />
                          </button>
                        ) : (
                          <div className="w-9 h-11 md:w-11 md:h-14 rounded-lg bg-zinc-100 dark:bg-white/5 flex items-center justify-center text-zinc-400 border border-zinc-200 dark:border-white/10">
                            <Camera className="w-4 h-4 md:w-5 md:h-5" />
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-semibold text-xs md:text-sm text-zinc-950 dark:text-zinc-50 truncate max-w-[90px] md:max-w-[160px]">
                        {emp.name}
                      </td>
                      <td className="py-3 px-3 text-xs md:text-sm text-zinc-600 dark:text-zinc-400 hidden lg:table-cell">
                        {emp.email || '-'}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-zinc-700 dark:text-zinc-300 truncate max-w-[80px] md:max-w-none">
                            {emp.site_id ? (
                              sites.find((s) => s.id === emp.site_id)?.code || 'Unknown'
                            ) : (
                              <span className="text-zinc-400 italic">None</span>
                            )}
                          </span>
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label="Edit assignments"
                            tooltip="Quick Edit Assignments"
                            icon={<Edit2 className="w-3.5 h-3.5" />}
                            onClick={() => handleUpdateSalary(emp)}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs md:text-sm font-mono hidden xl:table-cell text-zinc-800 dark:text-zinc-200">
                        <div className="flex items-center gap-1.5">
                          <span>₹{emp.daily_salary}</span>
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label="Edit salary"
                            tooltip="Quick Edit Assignments"
                            icon={<Edit2 className="w-3.5 h-3.5" />}
                            onClick={() => handleUpdateSalary(emp)}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          {emp.status === 'PENDING' ? (
                            <StatusBadge status="PENDING" />
                          ) : (
                            <Switch
                              label={`Toggle ${emp.name} active status`}
                              isLabelHidden
                              value={emp.status === 'ACTIVE'}
                              onChange={() => handleEmployeeStatusToggle(emp)}
                            />
                          )}
                          {emp.is_active == 0 && <Badge variant="red" label="BLOCKED" />}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          {emp.status === 'PENDING' && (
                            <IconButton
                              variant="secondary"
                              size="sm"
                              label="Approve employee"
                              tooltip="Approve"
                              icon={<CheckCircle className="w-4 h-4 text-emerald-500" />}
                              onClick={() => handleApprove(emp)}
                            />
                          )}
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label="Edit profile"
                            tooltip="Edit Profile"
                            icon={<UserCog className="w-4 h-4" />}
                            onClick={() => openEdit(emp)}
                          />
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label="Salary report"
                            tooltip="Salary Report"
                            icon={<Banknote className="w-4 h-4" />}
                            onClick={() => openSalaryReport(emp)}
                          />
                          <IconButton
                            variant="ghost"
                            size="sm"
                            label="Upload photo"
                            tooltip="Upload Photo"
                            icon={<ImagePlus className="w-4 h-4" />}
                            onClick={() => openFace(emp)}
                          />
                          {isSuperAdmin && (
                            <IconButton
                              variant="ghost"
                              size="sm"
                              label={emp.is_active == 1 ? 'Block employee' : 'Unblock employee'}
                              tooltip={emp.is_active == 1 ? 'Block Employee' : 'Unblock Employee'}
                              icon={
                                emp.is_active == 1 ? (
                                  <ShieldOff className="w-4 h-4 text-red-500" />
                                ) : (
                                  <Shield className="w-4 h-4 text-emerald-500" />
                                )
                              }
                              onClick={() => handleToggleStatus(emp)}
                            />
                          )}
                          <IconButton
                            variant="destructive"
                            size="sm"
                            label="Delete employee"
                            tooltip="Delete"
                            icon={<Trash2 className="w-4 h-4" />}
                            onClick={() => handleDelete(emp.id)}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-200/70 dark:border-white/10">
              <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}-
                {Math.min(currentPage * ITEMS_PER_PAGE, filteredEmployees.length)} of{' '}
                {filteredEmployees.length}
              </div>
              <div className="flex items-center gap-1.5">
                <IconButton
                  variant="secondary"
                  size="sm"
                  label="Previous page"
                  isDisabled={currentPage === 1}
                  icon={<ChevronLeft className="w-4 h-4" />}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                />
                {pageNumbers.map((item) => (
                  <Button
                    key={item}
                    variant={currentPage === item ? 'primary' : 'secondary'}
                    size="sm"
                    label={String(item)}
                    onClick={() => setCurrentPage(item)}
                  />
                ))}
                <IconButton
                  variant="secondary"
                  size="sm"
                  label="Next page"
                  isDisabled={currentPage === totalPages}
                  icon={<ChevronRight className="w-4 h-4" />}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Employee Dialog */}
      <AppModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={selectedEmp ? 'Edit Employee' : 'New Employee'}
        width={560}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button variant="secondary" label="Cancel" onClick={() => setIsFormOpen(false)} />
            <Button
              type="submit"
              form="employee-main-form"
              variant="primary"
              isLoading={submittingForm}
              isDisabled={!selectedEmp && !isEmailVerified}
              label={submittingForm ? 'Saving...' : 'Save Employee'}
            />
          </div>
        }
      >
        <form id="employee-main-form" onSubmit={handleFormSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <TextInput
              label="Employee ID (Auto)"
              value={formData.emp_id}
              isDisabled
              width="100%"
            />
            <Selector
              label="State (For Holidays)"
              value={formData.state || ''}
              options={empStateOptions}
              onChange={(val) => setFormData({ ...formData, state: val })}
              hasSearch
              width="100%"
            />
            <TextInput
              label="First Name"
              value={formData.first_name || ''}
              onChange={(val) => setFormData({ ...formData, first_name: val })}
              isRequired
              width="100%"
            />
            <TextInput
              label="Last Name"
              value={formData.last_name || ''}
              onChange={(val) => setFormData({ ...formData, last_name: val })}
              isRequired
              width="100%"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextInput
                  type="email"
                  label="Email"
                  value={formData.email || ''}
                  onChange={(val) => setFormData({ ...formData, email: val })}
                  isDisabled={isEmailVerified || (otpSent && !selectedEmp)}
                  isRequired
                  width="100%"
                />
              </div>
              {!selectedEmp && !isEmailVerified && !otpSent && (
                <Button
                  type="button"
                  variant="secondary"
                  isLoading={verifyingOtp}
                  label={verifyingOtp ? 'Sending...' : 'Verify'}
                  onClick={handleSendOtp}
                />
              )}
              {!selectedEmp && isEmailVerified && (
                <Badge variant="green" label="Verified" icon={<CheckCircle className="w-3.5 h-3.5" />} />
              )}
            </div>
            {!selectedEmp && otpSent && !isEmailVerified && (
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <TextInput
                    label="Enter OTP"
                    isLabelHidden
                    value={otp}
                    onChange={setOtp}
                    placeholder="Enter 6-digit OTP"
                    width="100%"
                  />
                </div>
                <Button
                  type="button"
                  variant="primary"
                  isLoading={verifyingOtp}
                  label={verifyingOtp ? 'Checking...' : 'Confirm'}
                  onClick={handleVerifyOtp}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                Daily Salary (₹)
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={formData.daily_salary}
                onChange={(e) => setFormData({ ...formData, daily_salary: e.target.value })}
                className="w-full px-3 py-2 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg text-sm outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
              />
            </div>
            <Selector
              label="Assigned Site"
              value={String(formData.site_id || '')}
              options={formSiteOptions}
              onChange={(val) => setFormData({ ...formData, site_id: val })}
              hasSearch
              width="100%"
            />
          </div>

          <Selector
            label="Status"
            value={formData.status}
            options={[
              { value: 'ACTIVE', label: 'ACTIVE' },
              { value: 'INACTIVE', label: 'INACTIVE' },
              { value: 'PENDING', label: 'PENDING' },
            ]}
            onChange={(val) => setFormData({ ...formData, status: val })}
            width="100%"
          />

          {formData.site_id === 'NEW_SITE' && (
            <div className="bg-zinc-50 dark:bg-white/[0.03] p-4 rounded-xl border border-zinc-200 dark:border-white/10 space-y-3">
              <h3 className="font-display font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#9564DD]" /> Create New Site
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <TextInput
                  label="Site Name"
                  value={newSiteData.name}
                  onChange={(val) => setNewSiteData({ ...newSiteData, name: val })}
                  placeholder="e.g. HDFC Phase 4"
                  isRequired
                  width="100%"
                />
                <TextInput
                  label="Branch Code"
                  value={newSiteData.code}
                  onChange={(val) => setNewSiteData({ ...newSiteData, code: val })}
                  placeholder="e.g. HDFC123"
                  isRequired
                  width="100%"
                />
                <Selector
                  label="State (For Holidays)"
                  value={newSiteData.state}
                  options={[{ value: '', label: 'Select State' }, ...INDIAN_STATES.map((st) => ({ value: st, label: st }))]}
                  onChange={(val) => setNewSiteData({ ...newSiteData, state: val })}
                  hasSearch
                  width="100%"
                />
                <TextInput
                  label="Address"
                  value={newSiteData.address}
                  onChange={(val) => setNewSiteData({ ...newSiteData, address: val })}
                  placeholder="Full address"
                  width="100%"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              Profile Photo
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoChange}
              className="w-full px-3 py-2 border border-zinc-200 dark:border-white/15 rounded-lg text-sm file:mr-4 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-zinc-900 file:text-white dark:file:bg-white/15"
            />
            {formData.photo && (
              <div className="mt-2">
                <img
                  src={
                    formData.photo.startsWith('data:image')
                      ? formData.photo
                      : `${api.defaults.baseURL.replace(/\/api$/, '')}/uploads/employees/${formData.photo}`
                  }
                  alt="Preview"
                  className="w-16 h-20 object-cover border border-zinc-200 dark:border-white/10 rounded-lg"
                />
              </div>
            )}
          </div>
        </form>
      </AppModal>

      {isFaceOpen && selectedEmp && (
        <PhotoUploadModal
          employee={selectedEmp}
          onClose={() => setIsFaceOpen(false)}
          onComplete={() => {
            setIsFaceOpen(false);
            fetchData();
          }}
        />
      )}

      {/* Assignments / Approve Dialog */}
      <AppModal
        isOpen={salaryModal.isOpen}
        onClose={() => setSalaryModal({ isOpen: false, emp: null, isApproveMode: false })}
        title={salaryModal.isApproveMode ? 'Approve Employee' : 'Update Assignments'}
        subtitle={
          salaryModal.isApproveMode
            ? `Set initial details for ${salaryModal.emp?.name} before approving.`
            : `Update daily rate & site assignment for ${salaryModal.emp?.name}.`
        }
        width={420}
        footer={
          <div className="flex justify-end gap-2.5 w-full">
            <Button
              variant="secondary"
              label="Cancel"
              onClick={() => setSalaryModal({ isOpen: false, emp: null, isApproveMode: false })}
            />
            <Button
              type="submit"
              form="emp-assign-form"
              variant="primary"
              label={salaryModal.isApproveMode ? 'Approve' : 'Save'}
            />
          </div>
        }
      >
        <form id="emp-assign-form" onSubmit={handleSaveSalary} className="space-y-4">
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              Daily Salary (₹)
            </label>
            <input
              type="text"
              inputMode="decimal"
              required
              autoFocus
              value={salaryInput}
              onChange={(e) => setSalaryInput(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg text-sm outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
              placeholder="600.00"
            />
          </div>
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              Effective From
            </label>
            <input
              type="date"
              required
              value={salaryEffectiveFrom}
              onChange={(e) => setSalaryEffectiveFrom(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg text-sm outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
            />
          </div>
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              Change Reason (Audit Logged)
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={salaryReason}
              onChange={(e) => setSalaryReason(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg text-sm outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
              placeholder="Annual appraisal / site change..."
            />
          </div>
          <Selector
            label="Assigned Site"
            value={String(siteInput || '')}
            options={assignSiteOptions}
            onChange={setSiteInput}
            hasSearch
            width="100%"
          />
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
              Designation
            </label>
            <input
              type="text"
              value={designationInput}
              onChange={(e) => setDesignationInput(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 rounded-lg text-sm outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
              placeholder="Field Engineer / Technician / Supervisor"
            />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-sm text-zinc-700 dark:text-zinc-300">
              Allow Self-Pick Sites
            </span>
            <Switch
              label="Allow Self-Pick Sites"
              isLabelHidden
              value={canSelfPickInput}
              onChange={setCanSelfPickInput}
            />
          </div>
          {salaryHistory.length > 0 && (
            <div className="pt-2 border-t border-zinc-200/80 dark:border-white/10">
              <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 mb-1.5">
                Salary History
              </p>
              <div className="max-h-32 overflow-y-auto space-y-1 text-xs font-mono">
                {salaryHistory.map((h) => (
                  <div key={h.id} className="flex justify-between text-zinc-700 dark:text-zinc-300">
                    <span>From {h.effective_from}</span>
                    <span className="font-bold">{formatINR(h.daily_paise)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </AppModal>

      {/* Enlarged Photo Dialog */}
      <AppModal
        isOpen={!!viewingPhoto}
        onClose={() => setViewingPhoto(null)}
        title="Employee Photo"
        width={560}
        purpose="info"
      >
        {viewingPhoto && (
          <div className="flex justify-center bg-black/5 dark:bg-black/40 rounded-xl p-2">
            <img
              src={viewingPhoto}
              alt="Enlarged Profile"
              className="max-w-full max-h-[70vh] object-contain rounded-lg"
            />
          </div>
        )}
      </AppModal>

      {/* Individual Salary Report Dialog */}
      <AppModal
        isOpen={salaryReportModal.isOpen}
        onClose={() => setSalaryReportModal({ isOpen: false, emp: null, data: null })}
        title={`Salary Report: ${salaryReportModal.emp?.name || ''}`}
        width={680}
        purpose="info"
      >
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pb-3 border-b border-zinc-200/70 dark:border-white/10">
            <div className="inline-flex items-center gap-2">
              <IconButton
                variant="secondary"
                size="sm"
                label="Previous month"
                icon={<ChevronLeft className="w-4 h-4" />}
                onClick={() => changeReportMonth('prev')}
              />
              <span className="font-display font-semibold text-sm text-zinc-900 dark:text-zinc-100 min-w-[130px] text-center">
                {new Date(salaryReportModal.year, salaryReportModal.month - 1).toLocaleString(
                  'default',
                  { month: 'long', year: 'numeric' }
                )}
              </span>
              <IconButton
                variant="secondary"
                size="sm"
                label="Next month"
                icon={<ChevronRight className="w-4 h-4" />}
                onClick={() => changeReportMonth('next')}
              />
            </div>
            <div className="flex items-center gap-2">
              {salaryReportModal.data?.holiday_state_code && (
                <Badge variant="neutral" size="sm" label={salaryReportModal.data.holiday_state_code} />
              )}
              {salaryReportModal.data && (
                <StatusBadge
                  status={salaryReportModal.data.is_locked ? 'LOCKED' : 'OPEN'}
                  label={salaryReportModal.data.is_locked ? 'LOCKED' : 'OPEN'}
                />
              )}
            </div>
          </div>

          {salaryReportModal.loading ? (
            <LoadingView label="Loading salary report..." />
          ) : salaryReportModal.data ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-3.5 text-center">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    Present
                  </div>
                  <div className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    {salaryReportModal.data.present_days}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-3.5 text-center">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    Half Days
                  </div>
                  <div className="font-display text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
                    {salaryReportModal.data.half_days}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-3.5 text-center">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    Holidays
                  </div>
                  <div className="font-display text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                    {salaryReportModal.data.holiday_days || 0}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-3.5 text-center">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    Absent
                  </div>
                  <div className="font-display text-2xl font-bold text-red-600 dark:text-red-400 mt-1">
                    {salaryReportModal.data.absent_days}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-900/20 dark:border-white/20 bg-zinc-950 text-white p-3.5 text-center col-span-2 md:col-span-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    Net Salary
                  </div>
                  <div className="font-display text-xl font-bold text-white mt-1">
                    {formatINR(salaryReportModal.data.net_salary_paise ?? salaryReportModal.data.total_salary_paise ?? 0)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono">
                <div className="px-3 py-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] flex justify-between">
                  <span className="text-zinc-500">Gross</span>
                  <span className="font-bold">{formatINR(salaryReportModal.data.gross_salary_paise ?? 0)}</span>
                </div>
                <div className="px-3 py-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] flex justify-between">
                  <span className="text-zinc-500">Adjustments</span>
                  <span className="font-bold">{formatINR(salaryReportModal.data.adjustments_paise ?? 0)}</span>
                </div>
                <div className="px-3 py-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] flex justify-between">
                  <span className="text-zinc-500">Reimbursements</span>
                  <span className="font-bold text-emerald-600">{formatINR(salaryReportModal.data.approved_reimbursements_paise ?? 0)}</span>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-zinc-50/70 dark:bg-white/[0.02] border-b border-zinc-200/70 dark:border-white/10 font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Reason</th>
                      <th className="px-4 py-2.5 text-right">Earned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/60 dark:divide-white/8">
                    {(salaryReportModal.data.days || []).length > 0 ? (
                      salaryReportModal.data.days.map((d) => (
                        <tr key={d.date} className="hover:bg-zinc-50/70 dark:hover:bg-white/[0.03]">
                          <td className="px-4 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                            {d.date} ({d.day_of_week})
                            {d.holiday_name ? ` — ${d.holiday_name}` : ''}
                          </td>
                          <td className="px-4 py-2">
                            <StatusBadge status={d.reason_code} />
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-xs font-semibold">
                            {formatINR(d.earned_paise ?? 0)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan="3"
                          className="px-5 py-8 text-center text-sm text-zinc-400 italic"
                        >
                          No payable days in this period.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="text-center text-zinc-500 py-8">Failed to load data</div>
          )}
        </div>
      </AppModal>
    </>
  );
};

export default EmployeeManagement;
