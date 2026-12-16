import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
  Compass,
  Users,
  UsersRound,
  ClipboardCheck,
  Wallet,
  Receipt,
  FileText,
  MapPin,
  Shield,
  UserCog,
  Settings,
  Navigation,
} from 'lucide-react';

export interface NavItem {
  name: string;
  path: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Navigation groups aligned with Phase 5 IA:
 * Overview | People | Money | Sites | Admin
 */
export function buildAdminNavGroups(isSuperAdmin: boolean): NavGroup[] {
  const adminGroupItems: NavItem[] = [
    ...(isSuperAdmin ? [{ name: 'Admins', path: '/admin/manage-admins', icon: UserCog }] : []),
    { name: 'Settings', path: '/admin/settings', icon: Settings },
  ];

  return [
    {
      label: 'Overview',
      items: [
        { name: 'Dashboard', path: '/admin/dashboard', icon: LayoutDashboard },
        { name: 'Locations', path: '/admin/locations', icon: Compass },
      ],
    },
    {
      label: 'People',
      items: [
        { name: 'Employees', path: '/admin/employees', icon: Users },
        { name: 'Teams', path: '/admin/teams', icon: UsersRound },
        { name: 'Attendance', path: '/admin/attendance', icon: ClipboardCheck },
      ],
    },
    {
      label: 'Money',
      items: [
        { name: 'Payroll', path: '/admin/payroll', icon: Wallet },
        { name: 'Expenses', path: '/admin/expenses', icon: Receipt },
        { name: 'Invoices', path: '/admin/invoices', icon: FileText },
      ],
    },
    {
      label: 'Sites',
      items: [
        { name: 'Sites', path: '/admin/sites', icon: MapPin },
        { name: 'Security surveys', path: '/admin/security-requirements', icon: Shield },
      ],
    },
    {
      label: 'Admin',
      items: adminGroupItems,
    },
  ];
}

export const EMPLOYEE_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Field Portal',
    items: [
      { name: 'Dashboard', path: '/employee/dashboard', icon: LayoutDashboard },
      { name: 'Mark Attendance', path: '/employee/attendance', icon: Navigation },
      { name: 'My Expenses', path: '/employee/expenses', icon: Receipt },
      { name: 'Sites', path: '/employee/sites', icon: MapPin },
      { name: 'Security surveys', path: '/employee/security-requirements', icon: Shield },
    ],
  },
];
