import { z } from 'zod';
import {
  BulkAssignModes,
  BulkAssignTargets,
  ExpenseCategories,
  ExpenseStatuses,
  HalfDayRules,
  Platforms,
  SiteLocationStatuses,
  TeamMemberActions,
} from './enums.ts';

export const AdminLoginSchema = z
  .object({
    username: z.string().trim().min(1, 'Username is required').max(64),
    password: z.string().min(1, 'Password is required').max(256),
    platform: z.enum([Platforms.WEB, Platforms.MOBILE]).optional(),
    device_id: z.string().min(3).max(191).optional(),
    app_version: z.string().min(1).max(32).optional(),
  })
  .strict();

export const OtpRequestSchema = z
  .object({
    email: z.string().trim().email('Valid email is required').max(255),
  })
  .strict();

export const OtpVerifySchema = z
  .object({
    email: z.string().trim().email('Valid email is required').max(255),
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
    platform: z.enum([Platforms.WEB, Platforms.MOBILE]).optional(),
    device_id: z.string().min(3).max(191).optional(),
    app_version: z.string().min(1).max(32).optional(),
  })
  .strict();

export const RefreshTokenSchema = z
  .object({
    refresh_token: z.string().min(16).max(256),
    device_id: z.string().min(3).max(191).optional(),
    app_version: z.string().min(1).max(32).optional(),
  })
  .strict();

export const ChangePasswordSchema = z
  .object({
    current_password: z.string().min(1).max(256),
    new_password: z.string().min(10, 'New password must be at least 10 characters').max(256),
  })
  .strict();

export const CreateExpenseSchema = z
  .object({
    category: z.enum([
      ExpenseCategories.TRAVEL,
      ExpenseCategories.FOOD,
      ExpenseCategories.MATERIAL,
      ExpenseCategories.FUEL,
      ExpenseCategories.OTHER,
    ]),
    amount_paise: z.number().int().min(1).max(100000000),
    description: z.string().max(2000).optional(),
    bill_number: z.string().max(64).nullable().optional(),
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  })
  .strict();

export const UpdateExpenseStatusSchema = z
  .object({
    status: z.enum([ExpenseStatuses.PENDING, ExpenseStatuses.APPROVED, ExpenseStatuses.REJECTED]),
  })
  .strict();

export const SecurityFormItemInputSchema = z
  .object({
    equipment_id: z.number().int().min(1),
    quantity: z.number().int().min(0).max(9999),
  })
  .strict();

export const SecurityFormPayloadSchema = z
  .object({
    branch_code: z.string().trim().min(1).max(100),
    address: z.string().max(2000).optional(),
    state: z.string().max(100).optional(),
    section_configs: z.record(z.string(), z.unknown()).optional(),
    sections: z.record(z.string(), z.array(SecurityFormItemInputSchema)).optional(),
    requirements: z.array(SecurityFormItemInputSchema).optional(),
    installations: z.array(SecurityFormItemInputSchema).optional(),
  })
  .strict();

export const CreateAdminSchema = z
  .object({
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9._@-]{3,64}$/, 'Username must be 3-64 alphanumeric or . _ @ - characters'),
    is_super_admin: z.boolean().optional(),
  })
  .strict();

export const ToggleStatusSchema = z
  .object({
    is_active: z.boolean(),
  })
  .strict();

export const CheckInSchema = z
  .object({
    site_id: z.number().int().min(1),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy_m: z.number().min(0).max(100000),
    is_mock: z.boolean(),
    captured_at: z.string().min(10).max(64),
    client_uuid: z.string().min(8).max(64),
    device_id: z.string().min(3).max(191),
    app_version: z.string().min(1).max(32).optional(),
    source: z.enum(['web', 'android']).optional(),
    request_approval: z.boolean().optional(),
  })
  .strict();

export const CheckOutSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy_m: z.number().min(0).max(100000),
    is_mock: z.boolean(),
    captured_at: z.string().min(10).max(64),
    client_uuid: z.string().min(8).max(64),
    device_id: z.string().min(3).max(191),
    app_version: z.string().min(1).max(32).optional(),
    source: z.enum(['web', 'android']).optional(),
    request_approval: z.boolean().optional(),
  })
  .strict();

export const AttendanceReviewSchema = z
  .object({
    status: z.enum(['PRESENT', 'HALF_DAY', 'ABSENT', 'REJECTED']),
    reason: z.string().trim().min(3, 'Reason is required (min 3 characters)').max(500),
    approve_device: z.boolean().optional(),
  })
  .strict();

export const AttendanceStatusOverrideSchema = z
  .object({
    employee_id: z.number().int().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
    site_id: z.number().int().min(1).nullable().optional(),
    status: z.enum(['PRESENT', 'HALF_DAY', 'ABSENT', 'PENDING_REVIEW', 'REJECTED']),
    reason: z.string().trim().min(3, 'Reason is required (min 3 characters)').max(500),
  })
  .strict();

export const ApproveDeviceSchema = z
  .object({
    device_id: z.string().min(3).max(191).optional(),
    reason: z.string().trim().min(3, 'Reason is required (min 3 characters)').max(500),
  })
  .strict();

export const CreateSalaryHistorySchema = z
  .object({
    daily_paise: z.number().int().min(0).max(100000000),
    effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective date must be YYYY-MM-DD'),
    reason: z.string().trim().min(3, 'Reason is required (min 3 characters)').max(500),
  })
  .strict();

export const CreatePayrollAdjustmentSchema = z
  .object({
    employee_id: z.number().int().min(1),
    year_month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM'),
    amount_paise: z.number().int().min(-100000000).max(100000000),
    reason: z.string().trim().min(3, 'Reason is required (min 3 characters)').max(500),
  })
  .strict();

export const UpdatePayrollSettingsSchema = z
  .object({
    half_day_rule: z.enum([HalfDayRules.FLAT_PAISE, HalfDayRules.FACTOR_BP]),
    half_day_flat_paise: z.number().int().min(0).max(100000000),
    half_day_factor_bp: z.number().int().min(0).max(10000),
    weekly_off_paid: z.boolean(),
    holiday_paid: z.boolean(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

export const ImportHolidaysCsvSchema = z
  .object({
    csv: z.string().min(5).max(524288),
    replace_year: z.number().int().min(2020).max(2100).optional(),
  })
  .strict();

export const BulkAssignSitesSchema = z
  .object({
    site_ids: z.array(z.number().int().min(1)).optional(),
    branch_codes: z.array(z.string().trim().min(1).max(50)).optional(),
    filter: z
      .object({
        state: z.string().max(100).optional(),
        search: z.string().max(100).optional(),
        status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
        team_id: z.number().int().min(1).nullable().optional(),
        only_free: z.boolean().optional(),
      })
      .strict()
      .optional(),
    target_type: z.enum([BulkAssignTargets.EMPLOYEE, BulkAssignTargets.TEAM]),
    employee_id: z.number().int().min(1).nullable().optional(),
    team_id: z.number().int().min(1).nullable().optional(),
    mode: z.enum([BulkAssignModes.ASSIGN_IF_FREE, BulkAssignModes.REASSIGN]),
  })
  .strict();

export const CreateTeamSchema = z
  .object({
    name: z.string().trim().min(2, 'Team name must be at least 2 characters').max(255),
    lead_employee_id: z.number().int().min(1).nullable().optional(),
    state: z.string().max(100).nullable().optional(),
    site_id: z.number().int().min(1).nullable().optional(),
  })
  .strict();

export const BulkTeamMembersSchema = z
  .object({
    action: z.enum([TeamMemberActions.ADD, TeamMemberActions.REMOVE]),
    employee_ids: z.array(z.number().int().min(1)).min(1),
  })
  .strict();

export const SitePickingSettingSchema = z
  .object({
    max_active_sites_per_employee: z.number().int().min(0).max(5000),
  })
  .strict();

export const UpdateEmployeePickingSchema = z
  .object({
    designation: z.string().max(100).nullable().optional(),
    can_self_pick_sites: z.boolean(),
  })
  .strict();

export const AdminSitePayloadSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    code: z.string().trim().min(1).max(50),
    address: z.string().max(2000).nullable().optional(),
    state: z.string().max(100).nullable().optional(),
    city: z.string().max(100).nullable().optional(),
    operational_status: z.string().max(50).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    geofence_radius: z.number().int().min(10).max(50000).nullable().optional(),
    location_status: z.enum([SiteLocationStatuses.UNVERIFIED, SiteLocationStatuses.VERIFIED]).optional(),
    team_id: z.number().int().min(1).nullable().optional(),
  })
  .strict();

export const LocationPingInputSchema = z
  .object({
    client_uuid: z.string().min(8).max(64),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy_m: z.number().min(0).max(100000),
    speed: z.number().min(0).max(500).nullable().optional(),
    is_mock: z.boolean(),
    captured_at: z.string().min(10).max(64),
  })
  .strict();

export const LocationBatchSchema = z
  .object({
    points: z.array(LocationPingInputSchema).min(1).max(50),
  })
  .strict();

export const VerifySiteLocationSchema = z
  .object({
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    geofence_radius: z.number().int().min(10).max(50000).nullable().optional(),
    use_first_checkin: z.boolean().optional(),
  })
  .strict();

export const BulkVerifySitesSchema = z
  .object({
    site_ids: z.array(z.number().int().min(1)).min(1).max(500),
  })
  .strict();

export const UpdateLocationSettingsSchema = z
  .object({
    location_retention_days: z.number().int().min(1).max(3650),
  })
  .strict();
