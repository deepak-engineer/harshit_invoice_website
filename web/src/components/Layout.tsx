import React, { useState } from 'react';
import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { Menu, X, LogOut, Sun, Moon } from 'lucide-react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Badge } from '@astryxdesign/core/Badge';
import { useAppTheme } from '../context/ThemeContext';
import CronsLogo from './CronsLogo';
import { buildAdminNavGroups, EMPLOYEE_NAV_GROUPS, type NavGroup } from './navConfig';
import { v1Api } from '../utils/api';

interface SidebarNavGroupsProps {
  groups: ReadonlyArray<NavGroup>;
  pathname: string;
  onNavigate?: () => void;
}

const SidebarNavGroups: React.FC<SidebarNavGroupsProps> = ({ groups, pathname, onNavigate }) => {
  const isActive = (path: string): boolean => {
    if (path === '/admin/invoices' && (pathname === '/admin/invoices' || pathname.includes('/invoice/'))) {
      return true;
    }
    if (path === '/admin/dashboard' || path === '/employee/dashboard') {
      return pathname === path;
    }
    return pathname === path || pathname.startsWith(`${path}/`);
  };

  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <div key={group.label} className="space-y-1">
          <div className="px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400">
            {group.label}
          </div>
          {group.items.map((item) => {
            const active = isActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={`group flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors border ${
                  active
                    ? 'bg-[#3E0F8D]/10 text-[#3E0F8D] border-[#3E0F8D]/25 dark:bg-[#9564DD]/20 dark:text-white dark:border-[#9564DD]/40 shadow-xs'
                    : 'border-transparent text-zinc-700 hover:text-zinc-950 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/8'
                }`}
              >
                <item.icon
                  aria-hidden="true"
                  className={`w-[17px] h-[17px] shrink-0 ${
                    active ? 'text-[#3E0F8D] dark:text-[#E4DA72]' : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                />
                <span className="truncate">{item.name}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
};

const Layout: React.FC = () => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { isDarkMode, toggleTheme } = useAppTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = location.pathname.startsWith('/admin');
  const isSuperAdmin = localStorage.getItem('is_super_admin') === 'true';

  const navGroups = isAdmin ? buildAdminNavGroups(isSuperAdmin) : EMPLOYEE_NAV_GROUPS;

  const handleLogout = async (): Promise<void> => {
    try {
      await v1Api.post('/auth/logout');
    } catch {
      // Proceed to login even if cookie already expired
    } finally {
      navigate('/login');
    }
  };

  return (
    <div className="flex h-[100dvh] bg-[#FAFAFA] dark:bg-[#09090B] font-sans text-zinc-950 dark:text-zinc-50">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#3E0F8D] focus:text-white focus:font-semibold"
      >
        Skip to main content
      </a>

      <aside
        aria-label="Primary navigation"
        className="hidden md:flex flex-col w-64 shrink-0 bg-white dark:bg-[#0E1015] border-r border-zinc-200/80 dark:border-white/10"
      >
        <div className="px-5 py-4 flex flex-col items-center justify-center border-b border-zinc-200/70 dark:border-white/10 gap-2">
          <CronsLogo mode="auto" className="h-11 w-auto" />
          <Badge
            variant={isAdmin ? 'purple' : 'blue'}
            label={isAdmin ? (isSuperAdmin ? 'SUPER ADMIN' : 'ADMIN PORTAL') : 'EMPLOYEE PORTAL'}
          />
        </div>

        <nav className="flex-1 px-3 py-4 overflow-y-auto custom-scrollbar" aria-label="Workspace sections">
          <SidebarNavGroups groups={navGroups} pathname={location.pathname} />
        </nav>

        <div className="p-3 border-t border-zinc-200/70 dark:border-white/10 flex flex-col gap-2">
          <Button
            variant="secondary"
            size="md"
            width="100%"
            icon={isDarkMode ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
            label={isDarkMode ? 'Light Mode' : 'Dark Mode'}
            onClick={toggleTheme}
          />
          <Button
            variant="destructive"
            size="md"
            width="100%"
            icon={<LogOut className="w-4 h-4" aria-hidden="true" />}
            label="Logout"
            onClick={handleLogout}
          />
        </div>
      </aside>

      <header className="md:hidden fixed top-0 inset-x-0 bg-white/95 dark:bg-[#0E1015]/95 backdrop-blur-md border-b border-zinc-200/80 dark:border-white/10 z-50">
        <div className="flex items-center justify-between px-4 h-16">
          <CronsLogo mode="auto" className="h-9 w-auto" showTagline={false} />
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
          <nav
            aria-label="Mobile navigation"
            className="absolute inset-x-0 top-16 bg-white dark:bg-[#0E1015] border-b border-zinc-200 dark:border-white/10 shadow-2xl max-h-[calc(100dvh-4rem)] overflow-y-auto p-4 space-y-4"
          >
            <SidebarNavGroups
              groups={navGroups}
              pathname={location.pathname}
              onNavigate={() => setIsMobileMenuOpen(false)}
            />
            <div className="pt-3 border-t border-zinc-200/70 dark:border-white/10">
              <Button
                variant="destructive"
                size="md"
                width="100%"
                icon={<LogOut className="w-4 h-4" aria-hidden="true" />}
                label="Logout"
                onClick={handleLogout}
              />
            </div>
          </nav>
        )}
      </header>

      <main
        id="main-content"
        className="relative flex-1 w-full min-w-0 flex flex-col md:overflow-hidden pt-16 md:pt-0 bg-[#FAFAFA] dark:bg-[#09090B]"
      >
        <div className="relative z-10 flex-1 overflow-y-auto p-4 md:p-5 lg:p-6 custom-scrollbar">
          <div className="w-full">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  );
};

export default Layout;
