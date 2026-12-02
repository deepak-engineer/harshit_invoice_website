import React, { useState } from 'react';
import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  LayoutDashboard,
  FileText,
  Settings,
  LogOut,
  Users,
  MapPin,
  Camera,
  Calendar,
  Receipt,
  ClipboardCheck,
  Sun,
  Moon,
  Shield,
} from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { useAppTheme } from '../context/ThemeProvider.jsx';
import CronsLogo from './CronsLogo';
import api from '../utils/api';

const Layout = () => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { isDarkMode, toggleTheme } = useAppTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = location.pathname.startsWith('/admin');
  const isSuperAdmin = localStorage.getItem('is_super_admin') === 'true';

  const handleLogout = async () => {
    try {
      await api.post('/logout');
    } catch (error) {
      console.error('Logout failed', error);
    } finally {
      navigate('/login');
    }
  };

  const adminNavItems = [
    { name: 'Dashboard', path: '/admin/dashboard', icon: LayoutDashboard },
    { name: 'Attendance', path: '/admin/attendance-list', icon: ClipboardCheck },
    { name: 'Attendance Report', path: '/admin/attendance-report', icon: Calendar },
    { name: 'Employees', path: '/admin/employees', icon: Users },
    { name: 'Sites', path: '/admin/sites', icon: MapPin },
    { name: 'Expenses', path: '/admin/expenses', icon: Receipt },
    { name: 'Security Forms', path: '/admin/security-requirements', icon: Shield },
    { name: 'Invoices', path: '/admin/invoices', icon: FileText },
  ];

  if (isSuperAdmin) {
    adminNavItems.push({ name: 'Manage Admins', path: '/admin/manage-admins', icon: Users });
    adminNavItems.push({ name: 'Settings', path: '/admin/settings', icon: Settings });
  }

  const employeeNavItems = [
    { name: 'Dashboard', path: '/employee/dashboard', icon: LayoutDashboard },
    { name: 'Mark Attendance', path: '/employee/attendance', icon: Camera },
    { name: 'My Expenses', path: '/employee/expenses', icon: Receipt },
    { name: 'Sites', path: '/employee/sites', icon: MapPin },
    { name: 'Security Forms', path: '/employee/security-requirements', icon: Shield },
  ];

  const navItems = isAdmin ? adminNavItems : employeeNavItems;

  const isActive = (path) => {
    if (path === '/admin/dashboard' && location.pathname === '/admin/dashboard') return true;
    if (path === '/employee/dashboard' && location.pathname === '/employee/dashboard') return true;
    if (
      path === '/admin/invoices' &&
      (location.pathname === '/admin/invoices' || location.pathname.includes('/invoice/'))
    ) {
      return true;
    }
    if (path === '/admin/settings' && location.pathname === '/admin/settings') return true;
    if (path === '/admin/expenses' && location.pathname === '/admin/expenses') return true;
    if (path === '/employee/expenses' && location.pathname === '/employee/expenses') return true;
    if (path === '/employee/sites' && location.pathname === '/employee/sites') return true;
    return location.pathname.startsWith(path);
  };

  const renderNavLinks = (onNavigate) =>
    navItems.map((item) => {
      const active = isActive(item.path);
      return (
        <Link
          key={item.name}
          to={item.path}
          onClick={onNavigate}
          className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all border ${
            active
              ? 'bg-[#3E0F8D]/8 text-[#3E0F8D] border-[#3E0F8D]/20 dark:bg-[#9564DD]/15 dark:text-white dark:border-[#9564DD]/30 shadow-xs'
              : 'border-transparent text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100/80 dark:text-zinc-400 dark:hover:text-zinc-50 dark:hover:bg-white/6'
          }`}
        >
          <item.icon
            className={`w-[18px] h-[18px] shrink-0 transition-colors ${
              active
                ? 'text-[#3E0F8D] dark:text-[#E4DA72]'
                : 'text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-200'
            }`}
          />
          <span className="truncate">{item.name}</span>
        </Link>
      );
    });

  return (
    <div className="flex h-[100dvh] bg-[#FAFAFA] dark:bg-[#09090B] font-sans text-zinc-950 dark:text-zinc-50">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-64 shrink-0 bg-white dark:bg-[#0E1015] border-r border-zinc-200/80 dark:border-white/10">
        <div className="px-5 py-5 flex flex-col items-center justify-center border-b border-zinc-200/70 dark:border-white/10 gap-2.5">
          <CronsLogo mode="auto" className="h-12 w-auto" />
          <Badge
            variant={isAdmin ? 'purple' : 'blue'}
            label={isAdmin ? (isSuperAdmin ? 'SUPER ADMIN' : 'ADMIN PORTAL') : 'EMPLOYEE PORTAL'}
          />
        </div>

        <nav className="flex-1 px-3.5 space-y-1 mt-5 overflow-y-auto custom-scrollbar">
          <div className="px-3 mb-2 font-mono text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.16em] dark:text-zinc-500">
            {isAdmin ? '01 // Workspace' : '01 // Employee'}
          </div>
          {renderNavLinks()}
        </nav>

        <div className="p-3.5 border-t border-zinc-200/70 dark:border-white/10 flex flex-col gap-2">
          <Button
            variant="secondary"
            size="md"
            width="100%"
            icon={isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            label={isDarkMode ? 'Light Mode' : 'Dark Mode'}
            onClick={toggleTheme}
          />
          <Button
            variant="destructive"
            size="md"
            width="100%"
            icon={<LogOut className="w-4 h-4" />}
            label="Logout"
            onClick={handleLogout}
          />
        </div>
      </aside>

      {/* Mobile Header & Drawer */}
      <div className="md:hidden fixed top-0 inset-x-0 bg-white/90 dark:bg-[#0E1015]/90 backdrop-blur-lg border-b border-zinc-200/80 dark:border-white/10 z-50">
        <div className="flex items-center justify-between px-4 h-16">
          <div className="flex items-center gap-2.5">
            <CronsLogo mode="auto" className="h-9 w-auto" showTagline={false} />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <IconButton
              variant="secondary"
              size="md"
              label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              icon={isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              onClick={toggleTheme}
            />
            <IconButton
              variant="secondary"
              size="md"
              label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              icon={isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            />
          </div>
        </div>

        {isMobileMenuOpen && (
          <div className="absolute inset-x-0 top-16 bg-white dark:bg-[#0E1015] border-b border-zinc-200 dark:border-white/10 shadow-2xl max-h-[calc(100dvh-4rem)] overflow-y-auto">
            <nav className="flex flex-col p-4 space-y-1.5">
              <div className="px-3 mb-2 font-mono text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.16em] dark:text-zinc-500">
                {isAdmin ? '01 // Workspace' : '01 // Employee'}
              </div>
              {renderNavLinks(() => setIsMobileMenuOpen(false))}
              <div className="pt-3 mt-2 border-t border-zinc-200/70 dark:border-white/10">
                <Button
                  variant="destructive"
                  size="md"
                  width="100%"
                  icon={<LogOut className="w-4 h-4" />}
                  label="Logout"
                  onClick={handleLogout}
                />
              </div>
            </nav>
          </div>
        )}
      </div>

      {/* Main Content */}
      <main className="relative flex-1 w-full min-w-0 flex flex-col md:overflow-hidden pt-16 md:pt-0 bg-[#FAFAFA] dark:bg-[#09090B]">
        <div className="pointer-events-none absolute inset-0 bg-arch-grid opacity-45" aria-hidden="true" />
        <div className="relative z-10 flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 custom-scrollbar">
          <div className="w-full">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  );
};

export default Layout;
