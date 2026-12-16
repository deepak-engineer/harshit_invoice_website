/* eslint-disable */
// AUTO-GENERATED from docs/openapi.yaml via `npm run generate` — DO NOT EDIT MANUALLY.

export interface ErrorDetail {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

export interface ErrorEnvelope {
  error: ErrorDetail;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export type Role = "admin" | "employee";

export type Platform = "web" | "mobile";

export type AttendanceStatus = "PRESENT" | "HALF_DAY" | "ABSENT" | "WORKING" | "REJECTED" | "OPEN" | "PENDING_REVIEW";

export type ExpenseCategory = "Travel" | "Food & Meals" | "Material" | "Fuel" | "Other";

export type ExpenseStatus = "PENDING" | "APPROVED" | "REJECTED";

export type SiteLocationStatus = "UNVERIFIED" | "VERIFIED";

export type HalfDayRule = "FLAT_PAISE" | "FACTOR_BP";

export type PeriodStatus = "OPEN" | "LOCKED";

export type AttendanceSource = "web" | "android";

export type PayrollDayReasonCode = "PRESENT" | "HALF_DAY" | "ABSENT" | "HOLIDAY" | "WEEKLY_OFF" | "OPEN" | "PENDING_REVIEW" | "REJECTED" | "WORKING_UNPAID";

export type InvoiceStatus = "PENDING" | "ONGOING" | "COMPLETED";

export interface AppConfigResponse {
  min_app_version: string;
  maintenance: boolean;
  maintenance_message: string;
  server_time: string;
  map_tile_url?: string | null;
  map_attribution?: string | null;
  location_retention_days?: number;
}

export interface CsrfTokenResponse {
  csrf_token: string;
}

export interface AdminLoginRequest {
  username: string;
  password: string;
  platform?: Platform;
  device_id?: string;
  app_version?: string;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_expires_in: number;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  role: Role;
  user_id: number;
  is_super_admin: boolean;
  must_change_password: boolean;
  platform: Platform;
  csrf_token?: string;
  tokens?: TokenPair;
}

export interface OtpRequestPayload {
  email: string;
}

export interface OtpRequestResponse {
  success: boolean;
  requires_otp: boolean;
  message: string;
}

export interface OtpVerifyPayload {
  email: string;
  otp: string;
  platform?: Platform;
  device_id?: string;
  app_version?: string;
}

export interface RefreshTokenPayload {
  refresh_token: string;
  device_id?: string;
  app_version?: string;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface GenericSuccessResponse {
  success: boolean;
  message?: string;
  csrf_token?: string;
}

export interface SiteSummary {
  id: number;
  name: string;
  code: string;
  address?: string | null;
  state?: string | null;
  city?: string | null;
  operational_status: string;
  status: string;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number | null;
  location_status?: SiteLocationStatus;
  geocode_confidence?: number | null;
  geocode_status?: GeocodeStatus;
  geocoded_at?: string | null;
  team_id?: number | null;
  team_name?: string | null;
  claimed_by_id?: number | null;
  claimed_by_name?: string | null;
  claimed_at?: string | null;
  is_claimed_by_me?: boolean;
  is_locked_for_me?: boolean;
  lock_reason?: string | null;
}

export interface EmployeeProfile {
  id: number;
  emp_id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  state?: string | null;
  city?: string | null;
  role?: string;
  designation?: string | null;
  can_self_pick_sites?: boolean;
  max_active_sites?: number;
  daily_salary_paise: number;
  status: string;
  is_active: boolean;
  joined_on?: string | null;
  exited_on?: string | null;
  holiday_state_code?: string | null;
  bound_device_id?: string | null;
  pending_device_id?: string | null;
  site_id?: number | null;
  team_id?: number | null;
  sites?: SiteSummary[];
}

export interface AttendanceRecord {
  id: number;
  employee_id: number;
  emp_id?: string | null;
  employee_name?: string | null;
  site_id?: number | null;
  site_name?: string | null;
  branch_code?: string | null;
  attendance_date: string;
  status: AttendanceStatus;
  check_in_time?: string | null;
  check_out_time?: string | null;
  check_in_lat?: number | null;
  check_in_lng?: number | null;
  check_in_distance?: number | null;
  check_out_lat?: number | null;
  check_out_lng?: number | null;
  check_out_distance?: number | null;
  working_minutes: number;
  earned_salary_paise: number;
  client_uuid?: string | null;
  captured_at?: string | null;
  gps_accuracy_m?: number | null;
  is_mock_location?: boolean;
  device_id?: string | null;
  app_version?: string | null;
  source?: AttendanceSource;
  geofence_skipped?: boolean;
  review_flags?: string[];
  review_reason?: string | null;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
}

export interface PaginatedAttendanceResponse {
  data: AttendanceRecord[];
  meta: PaginationMeta;
}

export interface PayrollDayBreakdown {
  date: string;
  day_of_week: string;
  attendance_id?: number | null;
  attendance_status?: string | null;
  effective_daily_paise: number;
  reason_code: PayrollDayReasonCode;
  earned_paise: number;
  is_sunday: boolean;
  is_holiday: boolean;
  holiday_name?: string | null;
  working_minutes?: number;
  check_in_time?: string | null;
  check_out_time?: string | null;
}

export interface PayrollAdjustment {
  id: number;
  employee_id: number;
  year_month: string;
  amount_paise: number;
  reason: string;
  created_by?: number | null;
  created_by_name?: string | null;
  created_at: string;
}

export interface PayrollRuleVersion {
  half_day_rule: HalfDayRule;
  half_day_flat_paise: number;
  half_day_factor_bp: number;
  weekly_off_paid: boolean;
  holiday_paid: boolean;
}

export interface SalaryReportResponse {
  employee_id: number;
  emp_id?: string;
  employee_name?: string;
  month: string;
  joined_on?: string | null;
  exited_on?: string | null;
  holiday_state_code?: string | null;
  present_days: number;
  half_days: number;
  holiday_days?: number;
  weekly_off_days?: number;
  absent_days: number;
  open_days?: number;
  pending_review_days?: number;
  daily_salary_paise: number;
  gross_salary_paise?: number;
  adjustments_paise?: number;
  net_salary_paise?: number;
  total_salary_paise: number;
  approved_reimbursements_paise?: number;
  period_status?: PeriodStatus;
  is_locked?: boolean;
  locked_at?: string | null;
  as_of?: string;
  rule_version?: PayrollRuleVersion;
  days?: PayrollDayBreakdown[];
  adjustments?: PayrollAdjustment[];
  records: AttendanceRecord[];
}

export interface Expense {
  id: number;
  emp_id: number;
  team_id?: number | null;
  state?: string | null;
  category: ExpenseCategory;
  amount_paise: number;
  description?: string | null;
  bill_number?: string | null;
  employee_name?: string | null;
  emp_code?: string | null;
  expense_date: string;
  status: ExpenseStatus;
  created_at?: string | null;
}

export interface PaginatedExpensesResponse {
  data: Expense[];
  meta: PaginationMeta;
}

export interface CreateExpensePayload {
  category: ExpenseCategory;
  amount_paise: number;
  description?: string;
  bill_number?: string | null;
  expense_date: string;
}

export interface UpdateExpenseStatusPayload {
  status: ExpenseStatus;
}

export interface SecurityFormItemInput {
  equipment_id: number;
  quantity: number;
}

export interface SecurityFormPayload {
  branch_code: string;
  address?: string;
  state?: string;
  section_configs?: Record<string, unknown>;
  sections?: Record<string, SecurityFormItemInput[]>;
  requirements?: SecurityFormItemInput[];
  installations?: SecurityFormItemInput[];
}

export interface SecurityForm {
  id: number;
  employee_id?: number | null;
  uuid?: string | null;
  branch_code: string;
  address?: string | null;
  state?: string | null;
  section_configs?: Record<string, unknown> | null;
  created_at?: string | null;
}

export interface PaginatedSecurityFormsResponse {
  data: SecurityForm[];
  meta: PaginationMeta;
}

export interface LocationSnapshot {
  employee_id: number;
  lat?: number | null;
  lng?: number | null;
  accuracy_m?: number | null;
  last_known_at: string | null;
}

export interface AdminUserSummary {
  id: number;
  username: string;
  is_super_admin: boolean;
  is_active: boolean;
  must_change_password: boolean;
  created_at?: string | null;
}

export interface CreateAdminPayload {
  username: string;
  is_super_admin?: boolean;
}

export interface CreateAdminResponse {
  success: boolean;
  id: number;
  temporary_password: string;
  must_change_password: boolean;
}

export interface ToggleStatusPayload {
  is_active: boolean;
}

export interface InvoiceSummary {
  id: number;
  invoice_no: string;
  invoice_date: string;
  client_name?: string | null;
  site_id?: string | null;
  total_amount_paise: number;
  status: InvoiceStatus;
}

export interface PaginatedInvoicesResponse {
  data: InvoiceSummary[];
  meta: PaginationMeta;
}

export interface CheckInPayload {
  site_id: number;
  lat: number;
  lng: number;
  accuracy_m: number;
  is_mock: boolean;
  captured_at: string;
  client_uuid: string;
  device_id: string;
  app_version?: string;
  source?: AttendanceSource;
  request_approval?: boolean;
}

export interface CheckOutPayload {
  lat: number;
  lng: number;
  accuracy_m: number;
  is_mock: boolean;
  captured_at: string;
  client_uuid: string;
  device_id: string;
  app_version?: string;
  source?: AttendanceSource;
  request_approval?: boolean;
}

export interface AttendanceActionResponse {
  success: boolean;
  message: string;
  idempotent_replay?: boolean;
  attendance: AttendanceRecord;
  distance_meters: number;
  geofence_radius_meters: number;
  geofence_skipped: boolean;
  flags: string[];
}

export interface AttendanceReviewPayload {
  status: "PRESENT" | "HALF_DAY" | "ABSENT" | "REJECTED";
  reason: string;
  approve_device?: boolean;
}

export interface AttendanceStatusOverridePayload {
  employee_id: number;
  date: string;
  site_id?: number | null;
  status: "PRESENT" | "HALF_DAY" | "ABSENT" | "PENDING_REVIEW" | "REJECTED";
  reason: string;
}

export interface ApproveDevicePayload {
  device_id?: string;
  reason: string;
}

export interface UpdatePayrollSettingsPayload {
  half_day_rule: HalfDayRule;
  half_day_flat_paise: number;
  half_day_factor_bp: number;
  weekly_off_paid: boolean;
  holiday_paid: boolean;
  reason?: string;
}

export interface SalaryHistoryEntry {
  id: number;
  employee_id: number;
  daily_paise: number;
  effective_from: string;
  reason?: string | null;
  created_by?: number | null;
  created_at: string;
}

export interface SalaryHistoryListResponse {
  employee_id: number;
  current_daily_paise: number;
  items: SalaryHistoryEntry[];
}

export interface CreateSalaryHistoryPayload {
  daily_paise: number;
  effective_from: string;
  reason: string;
}

export interface CreatePayrollAdjustmentPayload {
  employee_id: number;
  year_month: string;
  amount_paise: number;
  reason: string;
}

export interface LockPeriodPayload {
  reason?: string;
}

export interface UnlockPeriodPayload {
  reason: string;
}

export interface HolidayMissingAlert {
  show_alert: boolean;
  target_year: number;
  message: string;
}

export interface PayrollSummaryEmployee {
  employee_id: number;
  emp_id: string;
  employee_name: string;
  state?: string | null;
  holiday_state_code?: string | null;
  joined_on?: string | null;
  exited_on?: string | null;
  daily_salary_paise: number;
  present_days: number;
  half_days: number;
  holiday_days: number;
  weekly_off_days: number;
  absent_days: number;
  open_days: number;
  pending_review_days: number;
  gross_salary_paise: number;
  adjustments_paise: number;
  net_salary_paise: number;
  approved_reimbursements_paise: number;
}

export interface PayrollSummaryTotals {
  employee_count: number;
  gross_salary_paise: number;
  adjustments_paise: number;
  net_salary_paise: number;
  approved_reimbursements_paise: number;
}

export interface PayrollSummaryResponse {
  year_month: string;
  period_status: PeriodStatus;
  is_locked: boolean;
  locked_at?: string | null;
  locked_by?: number | null;
  pending_review_count: number;
  as_of: string;
  holiday_alert?: HolidayMissingAlert;
  settings: PayrollRuleVersion;
  totals: PayrollSummaryTotals;
  employees: PayrollSummaryEmployee[];
}

export interface HolidayItem {
  id: number;
  state_code: string;
  holiday_date: string;
  name: string;
}

export interface HolidaysResponse {
  year: number;
  state_code?: string | null;
  states?: string[];
  holidays: HolidayItem[];
  missing_next_year_alert: HolidayMissingAlert;
}

export interface ImportHolidaysCsvPayload {
  csv: string;
  replace_year?: number;
}

export interface ImportHolidaysCsvResponse {
  success: boolean;
  imported: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export type BulkAssignTargetType = "employee" | "team";

export type BulkAssignMode = "ASSIGN_IF_FREE" | "REASSIGN";

export type TeamMemberAction = "ADD" | "REMOVE";

export interface PaginatedSitesResponse {
  data: SiteSummary[];
  meta: PaginationMeta;
}

export interface SiteActionResponse {
  success: boolean;
  message: string;
  site: SiteSummary;
}

export interface CreateSitePayload {
  name: string;
  code: string;
  address?: string | null;
  state?: string | null;
  city?: string | null;
  operational_status?: string;
  status?: "ACTIVE" | "INACTIVE";
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number | null;
  location_status?: SiteLocationStatus;
  team_id?: number | null;
}

export interface UpdateSitePayload {
  name: string;
  code: string;
  address?: string | null;
  state?: string | null;
  city?: string | null;
  operational_status?: string;
  status?: "ACTIVE" | "INACTIVE";
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number | null;
  location_status?: SiteLocationStatus;
  team_id?: number | null;
}

export interface BulkAssignFilter {
  state?: string;
  search?: string;
  status?: "ACTIVE" | "INACTIVE";
  team_id?: number | null;
  only_free?: boolean;
}

export interface BulkAssignSitesPayload {
  site_ids?: number[];
  branch_codes?: string[];
  filter?: BulkAssignFilter;
  target_type: BulkAssignTargetType;
  employee_id?: number | null;
  team_id?: number | null;
  mode: BulkAssignMode;
}

export interface BulkAssignSkippedItem {
  site_id: number;
  code: string;
  name: string;
  reason: string;
}

export interface BulkAssignFailedItem {
  identifier: string;
  reason: string;
}

export interface BulkAssignSitesResponse {
  success: boolean;
  total_matched: number;
  chunks_processed: number;
  assigned: number;
  skipped: BulkAssignSkippedItem[];
  failed: BulkAssignFailedItem[];
}

export interface SitePickingSettingPayload {
  max_active_sites_per_employee: number;
}

export interface SitePickingSettingResponse {
  max_active_sites_per_employee: number;
  is_unlimited: boolean;
}

export interface UpdateEmployeePickingPayload {
  designation?: string | null;
  can_self_pick_sites: boolean;
}

export interface TeamMemberSummary {
  id: number;
  emp_id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  designation?: string | null;
  state?: string | null;
  status: string;
  can_self_pick_sites: boolean;
}

export interface TeamSummary {
  id: number;
  name: string;
  lead_employee_id?: number | null;
  lead_employee_name?: string | null;
  state?: string | null;
  site_id?: number | null;
  member_count: number;
  site_count: number;
  present_today: number;
  created_at?: string | null;
}

export interface TeamsListResponse {
  data: TeamSummary[];
}

export interface TeamPayrollSummary {
  month: string;
  employee_count: number;
  gross_salary_paise: number;
  net_salary_paise: number;
  approved_reimbursements_paise: number;
}

export interface TeamDetail {
  team: TeamSummary;
  members: TeamMemberSummary[];
  sites: SiteSummary[];
  today_attendance: AttendanceRecord[];
  payroll_summary: TeamPayrollSummary;
}

export interface CreateTeamPayload {
  name: string;
  lead_employee_id?: number | null;
  state?: string | null;
  site_id?: number | null;
}

export interface UpdateTeamPayload {
  name: string;
  lead_employee_id?: number | null;
  state?: string | null;
  site_id?: number | null;
}

export interface BulkTeamMembersPayload {
  action: TeamMemberAction;
  employee_ids: number[];
}

export type GeocodeStatus = "NONE" | "QUEUED" | "GEOCODED" | "FAILED";

export interface GeocodeSiteResponse {
  success: boolean;
  found: boolean;
  used_cache: boolean;
  query_used?: string | null;
  attempts: number;
  confidence: number;
  location_status: SiteLocationStatus;
  site: SiteSummary;
}

export interface QueueGeocodePayload {
  site_ids?: number[];
  only_missing?: boolean;
}

export interface QueueGeocodeResponse {
  success: boolean;
  queued: number;
  skipped_already_queued: number;
}

export interface SiteLocationSuggestion {
  site_id: number;
  has_suggestion: boolean;
  attendance_id?: number | null;
  employee_id?: number | null;
  employee_name?: string | null;
  lat?: number | null;
  lng?: number | null;
  accuracy_m?: number | null;
  captured_at?: string | null;
}

export interface VerifySiteLocationPayload {
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number | null;
  use_first_checkin?: boolean;
}

export interface BulkVerifySitesPayload {
  site_ids: number[];
}

export interface BulkVerifySiteSkip {
  site_id: number;
  code: string;
  name: string;
  reason: string;
}

export interface BulkVerifySitesResponse {
  success: boolean;
  verified: number;
  skipped: BulkVerifySiteSkip[];
}

export interface LocationPingInput {
  client_uuid: string;
  lat: number;
  lng: number;
  accuracy_m: number;
  speed?: number | null;
  is_mock: boolean;
  captured_at: string;
}

export interface LocationBatchPayload {
  points: LocationPingInput[];
}

export interface LocationBatchResponse {
  success: boolean;
  attendance_id: number;
  received: number;
  inserted: number;
  duplicate_ignored: number;
  dropped_accuracy: number;
}

export interface LiveEmployeeLocationItem {
  employee_id: number;
  emp_id: string;
  employee_name: string;
  team_id?: number | null;
  team_name?: string | null;
  state?: string | null;
  site_id?: number | null;
  site_name?: string | null;
  site_code?: string | null;
  site_lat?: number | null;
  site_lng?: number | null;
  site_geofence_radius?: number | null;
  attendance_id?: number | null;
  attendance_status?: string | null;
  lat: number;
  lng: number;
  accuracy_m: number;
  speed?: number | null;
  is_mock: boolean;
  captured_at: string;
  received_at: string;
  is_stale: boolean;
  live_status: "LIVE" | "STALE";
  stale_minutes: number;
}

export interface LiveLocationsResponse {
  server_time: string;
  total: number;
  live_count: number;
  stale_count: number;
  employees: LiveEmployeeLocationItem[];
}

export interface TrailPoint {
  lat: number;
  lng: number;
  accuracy_m: number;
  speed?: number | null;
  is_mock: boolean;
  captured_at: string;
}

export interface EmployeeTrailResponse {
  employee_id: number;
  employee_name: string;
  emp_id: string;
  date: string;
  epsilon_m: number;
  raw_point_count: number;
  simplified_point_count: number;
  total_distance_m: number;
  encoded_polyline: string;
  points: TrailPoint[];
}

export interface LocationSettingsResponse {
  location_retention_days: number;
  map_tile_configured: boolean;
}

export interface UpdateLocationSettingsPayload {
  location_retention_days: number;
}

export interface RouteCoordinate {
  lat: number;
  lng: number;
}

export interface RouteResponse {
  distance_m: number;
  duration_s: number;
  encoded_polyline: string;
  provider: string;
  is_fallback: boolean;
  cached: boolean;
  from: RouteCoordinate;
  to: RouteCoordinate;
}

export interface DashboardLiveAttendanceRow {
  id: number;
  employee_id: number;
  emp_id: string;
  employee_name: string;
  site_id?: number | null;
  site_name?: string | null;
  site_code?: string | null;
  status: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  working_minutes?: number;
  gps_accuracy_m?: number | null;
  is_mock_location?: boolean;
  review_flags?: string[];
}

export interface DashboardNeedsAttention {
  total_count: number;
  pending_review_attendance: number;
  pending_expenses: number;
  unverified_sites: number;
  unassigned_sites: number;
  missing_holidays: boolean;
  missing_holidays_year?: number | null;
  missing_holidays_message?: string | null;
}

export interface DashboardLocationsSnapshot {
  tracked_count: number;
  live_count: number;
  stale_count: number;
}

export interface DashboardOverviewResponse {
  as_of: string;
  today_ist: string;
  month: string;
  active_employees: number;
  present_today: number;
  checked_in_now: number;
  payroll_accrued_month_paise: number;
  payroll_as_of: string;
  needs_attention: DashboardNeedsAttention;
  locations_snapshot: DashboardLocationsSnapshot;
  live_attendance: DashboardLiveAttendanceRow[];
}
