import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, Link } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { LinkProvider } from '@astryxdesign/core/Link';
import { Spinner } from '@astryxdesign/core/Spinner';
import { useAppTheme } from './context/ThemeProvider.jsx';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import InvoiceForm from './pages/InvoiceForm';
import VendorSettings from './pages/VendorSettings';

// Admin Pages
import AdminDashboard from './pages/admin/AdminDashboard';
import EmployeeManagement from './pages/admin/EmployeeManagement';
import TeamManagement from './pages/admin/TeamManagement';
import AdminManagement from './pages/admin/AdminManagement';
import SiteManagement from './pages/admin/SiteManagement';
import LocationsPage from './pages/admin/LocationsPage';
import AttendancePage from './pages/admin/AttendancePage';
import PayrollPage from './pages/admin/PayrollPage';
import AdminExpenses from './pages/admin/AdminExpenses';
import SecurityFormsList from './pages/admin/SecurityFormsList';
import SecurityFormEdit from './pages/admin/SecurityFormEdit';

// Employee Pages
import EmployeeDashboard from './pages/employee/EmployeeDashboard';
import AttendanceFlow from './pages/employee/AttendanceFlow';
import EmployeeExpenses from './pages/employee/EmployeeExpenses';
import EmployeeSites from './pages/employee/EmployeeSites';

import { v1Api } from './utils/api';

const RoleProtectedRoute = ({ allowedRole }) => {
  const [authStatus, setAuthStatus] = useState({
    loading: true,
    authenticated: false,
    role: null,
    mustChangePassword: false,
  });

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await v1Api.get('/auth/session');
        if (res.data.is_super_admin) localStorage.setItem('is_super_admin', 'true');
        else localStorage.setItem('is_super_admin', 'false');

        setAuthStatus({
          loading: false,
          authenticated: res.data.authenticated,
          role: res.data.role,
          mustChangePassword: Boolean(res.data.must_change_password),
        });
      } catch {
        setAuthStatus({
          loading: false,
          authenticated: false,
          role: null,
          mustChangePassword: false,
        });
      }
    };
    checkAuth();
  }, []);

  if (authStatus.loading) {
    return (
      <div className="min-h-screen flex flex-col gap-3 items-center justify-center bg-[#FAFAFA] dark:bg-[#09090B]">
        <Spinner size="lg" />
        <span className="font-mono text-xs uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
          Verifying session
        </span>
      </div>
    );
  }

  if (!authStatus.authenticated) {
    return <Navigate to="/login" replace />;
  }

  if (authStatus.mustChangePassword) {
    return <Navigate to="/login?forcePasswordChange=1" replace />;
  }

  if (allowedRole && authStatus.role !== allowedRole) {
    return <Navigate to={`/${authStatus.role}/dashboard`} replace />;
  }

  return <Outlet />;
};

function App() {
  const { isDarkMode } = useAppTheme();

  return (
    <Router>
      <LinkProvider component={Link}>
        <Toaster
          position="top-right"
          toastOptions={{
            style: isDarkMode
              ? {
                  background: '#18181B',
                  color: '#FAFAFA',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: '12px',
                  fontSize: '13px',
                }
              : {
                  background: '#FFFFFF',
                  color: '#09090B',
                  border: '1px solid rgba(24,24,27,0.1)',
                  borderRadius: '12px',
                  fontSize: '13px',
                },
          }}
        />
        <Routes>
          <Route path="/login" element={<Login />} />

          {/* Admin Routes */}
          <Route element={<RoleProtectedRoute allowedRole="admin" />}>
            <Route path="/admin" element={<Layout />}>
              <Route path="dashboard" element={<AdminDashboard />} />
              <Route path="locations" element={<LocationsPage />} />
              <Route path="attendance" element={<AttendancePage />} />
              <Route path="payroll" element={<PayrollPage />} />
              <Route path="attendance-report" element={<Navigate to="/admin/payroll" replace />} />
              <Route path="attendance-list" element={<Navigate to="/admin/attendance" replace />} />
              <Route path="employees" element={<EmployeeManagement />} />
              <Route path="teams" element={<TeamManagement />} />
              <Route path="manage-admins" element={<AdminManagement />} />
              <Route path="sites" element={<SiteManagement />} />
              <Route path="expenses" element={<AdminExpenses />} />
              <Route path="security-requirements" element={<SecurityFormsList />} />
              <Route path="security-requirements/new" element={<SecurityFormEdit />} />
              <Route path="security-requirements/:id/edit" element={<SecurityFormEdit />} />

              {/* Existing Admin Features */}
              <Route path="invoices" element={<Dashboard />} />
              <Route path="invoice/new" element={<InvoiceForm key="invoice-new" />} />
              <Route path="invoice/:id/edit" element={<InvoiceForm key="invoice-edit" />} />
              <Route path="settings" element={<VendorSettings />} />
            </Route>
          </Route>

          {/* Employee Routes */}
          <Route element={<RoleProtectedRoute allowedRole="employee" />}>
            <Route path="/employee" element={<Layout />}>
              <Route path="dashboard" element={<EmployeeDashboard />} />
              <Route path="attendance" element={<AttendanceFlow />} />
              <Route path="expenses" element={<EmployeeExpenses />} />
              <Route path="sites" element={<EmployeeSites />} />
              <Route path="security-requirements" element={<SecurityFormsList />} />
              <Route path="security-requirements/new" element={<SecurityFormEdit />} />
              <Route path="security-requirements/:id/edit" element={<SecurityFormEdit />} />
            </Route>
          </Route>

          {/* Legacy redirect for old URLs or root */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </LinkProvider>
    </Router>
  );
}

export default App;
