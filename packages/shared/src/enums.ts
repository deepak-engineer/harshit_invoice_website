/* Canonical runtime enum value maps matching docs/openapi.yaml */

export const Roles = {
  ADMIN: 'admin',
  EMPLOYEE: 'employee',
} as const;

export const Platforms = {
  WEB: 'web',
  MOBILE: 'mobile',
} as const;

export const AttendanceStatuses = {
  PRESENT: 'PRESENT',
  HALF_DAY: 'HALF_DAY',
  ABSENT: 'ABSENT',
  WORKING: 'WORKING',
  REJECTED: 'REJECTED',
  OPEN: 'OPEN',
  PENDING_REVIEW: 'PENDING_REVIEW',
} as const;

export const SiteLocationStatuses = {
  UNVERIFIED: 'UNVERIFIED',
  VERIFIED: 'VERIFIED',
} as const;

export const HalfDayRules = {
  FLAT_PAISE: 'FLAT_PAISE',
  FACTOR_BP: 'FACTOR_BP',
} as const;

export const PeriodStatuses = {
  OPEN: 'OPEN',
  LOCKED: 'LOCKED',
} as const;

export const PayrollDayReasonCodes = {
  PRESENT: 'PRESENT',
  HALF_DAY: 'HALF_DAY',
  ABSENT: 'ABSENT',
  HOLIDAY: 'HOLIDAY',
  WEEKLY_OFF: 'WEEKLY_OFF',
  OPEN: 'OPEN',
  PENDING_REVIEW: 'PENDING_REVIEW',
  REJECTED: 'REJECTED',
  WORKING_UNPAID: 'WORKING_UNPAID',
} as const;

export const BulkAssignTargets = {
  EMPLOYEE: 'employee',
  TEAM: 'team',
} as const;

export const BulkAssignModes = {
  ASSIGN_IF_FREE: 'ASSIGN_IF_FREE',
  REASSIGN: 'REASSIGN',
} as const;

export const TeamMemberActions = {
  ADD: 'ADD',
  REMOVE: 'REMOVE',
} as const;

export const SiteTabs = {
  ALL: 'all',
  FREE: 'free',
  MINE: 'mine',
  LOCKED: 'locked',
} as const;

export const ExpenseCategories = {
  TRAVEL: 'Travel',
  FOOD: 'Food & Meals',
  MATERIAL: 'Material',
  FUEL: 'Fuel',
  OTHER: 'Other',
} as const;

export const ExpenseStatuses = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;

export const InvoiceStatuses = {
  PENDING: 'PENDING',
  ONGOING: 'ONGOING',
  COMPLETED: 'COMPLETED',
} as const;
