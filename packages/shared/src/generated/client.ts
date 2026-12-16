/* eslint-disable */
// AUTO-GENERATED from docs/openapi.yaml via `npm run generate` — DO NOT EDIT MANUALLY.

import type {
  ErrorDetail,
  ErrorEnvelope,
  PaginationMeta,
  Role,
  Platform,
  AttendanceStatus,
  ExpenseCategory,
  ExpenseStatus,
  SiteLocationStatus,
  HalfDayRule,
  PeriodStatus,
  AttendanceSource,
  PayrollDayReasonCode,
  InvoiceStatus,
  AppConfigResponse,
  CsrfTokenResponse,
  AdminLoginRequest,
  TokenPair,
  AuthSessionResponse,
  OtpRequestPayload,
  OtpRequestResponse,
  OtpVerifyPayload,
  RefreshTokenPayload,
  ChangePasswordPayload,
  GenericSuccessResponse,
  SiteSummary,
  EmployeeProfile,
  AttendanceRecord,
  PaginatedAttendanceResponse,
  PayrollDayBreakdown,
  PayrollAdjustment,
  PayrollRuleVersion,
  SalaryReportResponse,
  Expense,
  PaginatedExpensesResponse,
  CreateExpensePayload,
  UpdateExpenseStatusPayload,
  SecurityFormItemInput,
  SecurityFormPayload,
  SecurityForm,
  PaginatedSecurityFormsResponse,
  LocationSnapshot,
  AdminUserSummary,
  CreateAdminPayload,
  CreateAdminResponse,
  ToggleStatusPayload,
  InvoiceSummary,
  PaginatedInvoicesResponse,
  CheckInPayload,
  CheckOutPayload,
  AttendanceActionResponse,
  AttendanceReviewPayload,
  AttendanceStatusOverridePayload,
  ApproveDevicePayload,
  UpdatePayrollSettingsPayload,
  SalaryHistoryEntry,
  SalaryHistoryListResponse,
  CreateSalaryHistoryPayload,
  CreatePayrollAdjustmentPayload,
  LockPeriodPayload,
  UnlockPeriodPayload,
  HolidayMissingAlert,
  PayrollSummaryEmployee,
  PayrollSummaryTotals,
  PayrollSummaryResponse,
  HolidayItem,
  HolidaysResponse,
  ImportHolidaysCsvPayload,
  ImportHolidaysCsvResponse,
  BulkAssignTargetType,
  BulkAssignMode,
  TeamMemberAction,
  PaginatedSitesResponse,
  SiteActionResponse,
  CreateSitePayload,
  UpdateSitePayload,
  BulkAssignFilter,
  BulkAssignSitesPayload,
  BulkAssignSkippedItem,
  BulkAssignFailedItem,
  BulkAssignSitesResponse,
  SitePickingSettingPayload,
  SitePickingSettingResponse,
  UpdateEmployeePickingPayload,
  TeamMemberSummary,
  TeamSummary,
  TeamsListResponse,
  TeamPayrollSummary,
  TeamDetail,
  CreateTeamPayload,
  UpdateTeamPayload,
  BulkTeamMembersPayload,
  GeocodeStatus,
  GeocodeSiteResponse,
  QueueGeocodePayload,
  QueueGeocodeResponse,
  SiteLocationSuggestion,
  VerifySiteLocationPayload,
  BulkVerifySitesPayload,
  BulkVerifySiteSkip,
  BulkVerifySitesResponse,
  LocationPingInput,
  LocationBatchPayload,
  LocationBatchResponse,
  LiveEmployeeLocationItem,
  LiveLocationsResponse,
  TrailPoint,
  EmployeeTrailResponse,
  LocationSettingsResponse,
  UpdateLocationSettingsPayload,
  RouteCoordinate,
  RouteResponse,
  DashboardLiveAttendanceRow,
  DashboardNeedsAttention,
  DashboardLocationsSnapshot,
  DashboardOverviewResponse,
} from './openapi.types.ts';

export interface RequestOptions {
  idempotencyKey?: string;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export interface ClientConfig {
  baseUrl: string;
  getAccessToken?: () => string | null | Promise<string | null>;
  getCsrfToken?: () => string | null | Promise<string | null>;
  onRefreshTokens?: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

export class CronsApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fields?: Record<string, string>;

  constructor(status: number, detail: ErrorDetail) {
    super(detail.message);
    this.name = 'CronsApiError';
    this.status = status;
    this.code = detail.code;
    this.fields = detail.fields;
  }
}

export class CronsApiClient {
  private readonly baseUrl: string;
  private readonly config: ClientConfig;

  constructor(config: ClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.config = config;
  }

  private async request<T>(
    method: string,
    path: string,
    options?: RequestOptions & { query?: Record<string, string | number | undefined>; body?: unknown; retryOn401?: boolean }
  ): Promise<T> {
    const fetchFn = this.config.fetchImpl ?? globalThis.fetch;
    let url = `${this.baseUrl}${path}`;
    if (options?.query) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(options.query)) {
        if (v !== undefined && v !== null && v !== '') {
          qs.set(k, String(v));
        }
      }
      const qsStr = qs.toString();
      if (qsStr) url += `?${qsStr}`;
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(options?.headers ?? {}),
    };

    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options?.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    const accessToken = this.config.getAccessToken ? await this.config.getAccessToken() : null;
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    } else if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && this.config.getCsrfToken) {
      const csrf = await this.config.getCsrfToken();
      if (csrf) headers['X-CSRF-Token'] = csrf;
    }

    const res = await fetchFn(url, {
      method,
      headers,
      credentials: 'include',
      signal: options?.signal,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    if (res.status === 401 && options?.retryOn401 !== false && this.config.onRefreshTokens) {
      const nextToken = await this.config.onRefreshTokens();
      if (nextToken) {
        return this.request<T>(method, path, { ...options, retryOn401: false });
      }
    }

    const rawText = await res.text();
    const parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};

    if (!res.ok) {
      const errPayload = (parsed.error as ErrorDetail | undefined) ?? {
        code: `HTTP_${res.status}`,
        message: res.statusText || "Request failed",
      };
      throw new CronsApiError(res.status, errPayload);
    }

    return parsed as unknown as T;
  }

  public getAppConfig(options?: RequestOptions): Promise<AppConfigResponse> {
    return this.request<AppConfigResponse>('GET', `/app/config`, options);
  }

  public getCsrfToken(options?: RequestOptions): Promise<CsrfTokenResponse> {
    return this.request<CsrfTokenResponse>('GET', `/auth/csrf-token`, options);
  }

  public loginAdmin(body: AdminLoginRequest, options?: RequestOptions): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>('POST', `/auth/login`, { ...options, body });
  }

  public requestEmployeeOtp(body: OtpRequestPayload, options?: RequestOptions): Promise<OtpRequestResponse> {
    return this.request<OtpRequestResponse>('POST', `/auth/otp/request`, { ...options, body });
  }

  public verifyEmployeeOtp(body: OtpVerifyPayload, options?: RequestOptions): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>('POST', `/auth/otp/verify`, { ...options, body });
  }

  public refreshAuthTokens(body: RefreshTokenPayload, options?: RequestOptions): Promise<TokenPair> {
    return this.request<TokenPair>('POST', `/auth/refresh`, { ...options, body });
  }

  public logoutSession(options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('POST', `/auth/logout`, options);
  }

  public changeAdminPassword(body: ChangePasswordPayload, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('POST', `/auth/change-password`, { ...options, body });
  }

  public getAuthSession(options?: RequestOptions): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>('GET', `/auth/session`, options);
  }

  public getMyProfile(options?: RequestOptions): Promise<EmployeeProfile> {
    return this.request<EmployeeProfile>('GET', `/me`, options);
  }

  public listMyAttendance(query?: { page?: number; per_page?: number }, options?: RequestOptions): Promise<PaginatedAttendanceResponse> {
    return this.request<PaginatedAttendanceResponse>('GET', `/me/attendance`, { ...options, query });
  }

  public getMySalary(query?: { month?: string }, options?: RequestOptions): Promise<SalaryReportResponse> {
    return this.request<SalaryReportResponse>('GET', `/me/salary`, { ...options, query });
  }

  public listMyExpenses(query?: { page?: number; per_page?: number }, options?: RequestOptions): Promise<PaginatedExpensesResponse> {
    return this.request<PaginatedExpensesResponse>('GET', `/me/expenses`, { ...options, query });
  }

  public createMyExpense(body: CreateExpensePayload, options?: RequestOptions): Promise<Expense> {
    return this.request<Expense>('POST', `/me/expenses`, { ...options, body });
  }

  public getMyExpenseById(id: number, options?: RequestOptions): Promise<Expense> {
    return this.request<Expense>('GET', `/me/expenses/${encodeURIComponent(String(id))}`, options);
  }

  public getEmployeeById(id: number, options?: RequestOptions): Promise<EmployeeProfile> {
    return this.request<EmployeeProfile>('GET', `/employees/${encodeURIComponent(String(id))}`, options);
  }

  public getEmployeeAttendance(id: number, query?: { page?: number; per_page?: number }, options?: RequestOptions): Promise<PaginatedAttendanceResponse> {
    return this.request<PaginatedAttendanceResponse>('GET', `/employees/${encodeURIComponent(String(id))}/attendance`, { ...options, query });
  }

  public getEmployeeSalary(id: number, query?: { month?: string }, options?: RequestOptions): Promise<SalaryReportResponse> {
    return this.request<SalaryReportResponse>('GET', `/employees/${encodeURIComponent(String(id))}/salary`, { ...options, query });
  }

  public getEmployeeExpenses(id: number, query?: { page?: number; per_page?: number }, options?: RequestOptions): Promise<PaginatedExpensesResponse> {
    return this.request<PaginatedExpensesResponse>('GET', `/employees/${encodeURIComponent(String(id))}/expenses`, { ...options, query });
  }

  public getEmployeeLocations(id: number, options?: RequestOptions): Promise<LocationSnapshot> {
    return this.request<LocationSnapshot>('GET', `/employees/${encodeURIComponent(String(id))}/locations`, options);
  }

  public listAllExpenses(query?: { page?: number; per_page?: number; status?: string }, options?: RequestOptions): Promise<PaginatedExpensesResponse> {
    return this.request<PaginatedExpensesResponse>('GET', `/expenses`, { ...options, query });
  }

  public updateExpenseStatus(id: number, body: UpdateExpenseStatusPayload, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('PUT', `/expenses/${encodeURIComponent(String(id))}/status`, { ...options, body });
  }

  public listSecurityForms(query?: { page?: number; per_page?: number }, options?: RequestOptions): Promise<PaginatedSecurityFormsResponse> {
    return this.request<PaginatedSecurityFormsResponse>('GET', `/security-forms`, { ...options, query });
  }

  public createSecurityForm(body: SecurityFormPayload, options?: RequestOptions): Promise<SecurityForm> {
    return this.request<SecurityForm>('POST', `/security-forms`, { ...options, body });
  }

  public getSecurityFormById(id: number, options?: RequestOptions): Promise<SecurityForm> {
    return this.request<SecurityForm>('GET', `/security-forms/${encodeURIComponent(String(id))}`, options);
  }

  public updateSecurityForm(id: number, body: SecurityFormPayload, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('PUT', `/security-forms/${encodeURIComponent(String(id))}`, { ...options, body });
  }

  public deleteSecurityForm(id: number, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('DELETE', `/security-forms/${encodeURIComponent(String(id))}`, options);
  }

  public listInvoices(query?: { page?: number; per_page?: number }, options?: RequestOptions): Promise<PaginatedInvoicesResponse> {
    return this.request<PaginatedInvoicesResponse>('GET', `/invoices`, { ...options, query });
  }

  public listAdmins(options?: RequestOptions): Promise<AdminUserSummary[]> {
    return this.request<AdminUserSummary[]>('GET', `/admin/admins`, options);
  }

  public createAdmin(body: CreateAdminPayload, options?: RequestOptions): Promise<CreateAdminResponse> {
    return this.request<CreateAdminResponse>('POST', `/admin/admins`, { ...options, body });
  }

  public toggleAdminStatus(id: number, body: ToggleStatusPayload, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('PUT', `/admin/admins/${encodeURIComponent(String(id))}/toggle`, { ...options, body });
  }

  public toggleEmployeeStatus(id: number, body: ToggleStatusPayload, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('PUT', `/admin/employees/${encodeURIComponent(String(id))}/toggle`, { ...options, body });
  }

  public checkInAttendance(body: CheckInPayload, options?: RequestOptions): Promise<AttendanceActionResponse> {
    return this.request<AttendanceActionResponse>('POST', `/me/attendance/check-in`, { ...options, body });
  }

  public checkOutAttendance(body: CheckOutPayload, options?: RequestOptions): Promise<AttendanceActionResponse> {
    return this.request<AttendanceActionResponse>('POST', `/me/attendance/check-out`, { ...options, body });
  }

  public listAdminAttendance(query?: { page?: number; per_page?: number; month?: string; date?: string; employee_id?: number; status?: string }, options?: RequestOptions): Promise<PaginatedAttendanceResponse> {
    return this.request<PaginatedAttendanceResponse>('GET', `/admin/attendance/list`, { ...options, query });
  }

  public listAttendanceReviewQueue(query?: { page?: number; per_page?: number; month?: string }, options?: RequestOptions): Promise<PaginatedAttendanceResponse> {
    return this.request<PaginatedAttendanceResponse>('GET', `/admin/attendance/review-queue`, { ...options, query });
  }

  public reviewAttendanceRecord(id: number, body: AttendanceReviewPayload, options?: RequestOptions): Promise<AttendanceRecord> {
    return this.request<AttendanceRecord>('PUT', `/admin/attendance/${encodeURIComponent(String(id))}/review`, { ...options, body });
  }

  public overrideAttendanceStatus(body: AttendanceStatusOverridePayload, options?: RequestOptions): Promise<AttendanceRecord> {
    return this.request<AttendanceRecord>('PUT', `/admin/attendance/status`, { ...options, body });
  }

  public deleteAttendanceRecord(id: number, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('DELETE', `/admin/attendance/${encodeURIComponent(String(id))}`, options);
  }

  public approveEmployeeDevice(id: number, body: ApproveDevicePayload, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('POST', `/admin/employees/${encodeURIComponent(String(id))}/approve-device`, { ...options, body });
  }

  public getPayrollSummary(query?: { month?: string; state?: string }, options?: RequestOptions): Promise<PayrollSummaryResponse> {
    return this.request<PayrollSummaryResponse>('GET', `/payroll/summary`, { ...options, query });
  }

  public getPayrollSettings(options?: RequestOptions): Promise<PayrollRuleVersion> {
    return this.request<PayrollRuleVersion>('GET', `/payroll/settings`, options);
  }

  public updatePayrollSettings(body: UpdatePayrollSettingsPayload, options?: RequestOptions): Promise<PayrollRuleVersion> {
    return this.request<PayrollRuleVersion>('PUT', `/payroll/settings`, { ...options, body });
  }

  public listEmployeeSalaryHistory(id: number, options?: RequestOptions): Promise<SalaryHistoryListResponse> {
    return this.request<SalaryHistoryListResponse>('GET', `/employees/${encodeURIComponent(String(id))}/salary-history`, options);
  }

  public createEmployeeSalaryHistory(id: number, body: CreateSalaryHistoryPayload, options?: RequestOptions): Promise<SalaryHistoryEntry> {
    return this.request<SalaryHistoryEntry>('POST', `/employees/${encodeURIComponent(String(id))}/salary-history`, { ...options, body });
  }

  public createPayrollAdjustment(body: CreatePayrollAdjustmentPayload, options?: RequestOptions): Promise<PayrollAdjustment> {
    return this.request<PayrollAdjustment>('POST', `/payroll/adjustments`, { ...options, body });
  }

  public lockPayrollPeriod(year_month: string, body: LockPeriodPayload, options?: RequestOptions): Promise<PayrollSummaryResponse> {
    return this.request<PayrollSummaryResponse>('POST', `/payroll/periods/${encodeURIComponent(String(year_month))}/lock`, { ...options, body });
  }

  public unlockPayrollPeriod(year_month: string, body: UnlockPeriodPayload, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('POST', `/payroll/periods/${encodeURIComponent(String(year_month))}/unlock`, { ...options, body });
  }

  public listHolidays(query?: { year?: number; state_code?: string }, options?: RequestOptions): Promise<HolidaysResponse> {
    return this.request<HolidaysResponse>('GET', `/holidays`, { ...options, query });
  }

  public importHolidaysCsv(body: ImportHolidaysCsvPayload, options?: RequestOptions): Promise<ImportHolidaysCsvResponse> {
    return this.request<ImportHolidaysCsvResponse>('POST', `/holidays/import-csv`, { ...options, body });
  }

  public listMySites(query?: { page?: number; per_page?: number; search?: string; state?: string; tab?: string }, options?: RequestOptions): Promise<PaginatedSitesResponse> {
    return this.request<PaginatedSitesResponse>('GET', `/me/sites`, { ...options, query });
  }

  public claimMySite(id: number, options?: RequestOptions): Promise<SiteActionResponse> {
    return this.request<SiteActionResponse>('POST', `/me/sites/${encodeURIComponent(String(id))}/claim`, options);
  }

  public releaseMySite(id: number, options?: RequestOptions): Promise<SiteActionResponse> {
    return this.request<SiteActionResponse>('POST', `/me/sites/${encodeURIComponent(String(id))}/release`, options);
  }

  public listAdminSites(query?: { page?: number; per_page?: number; search?: string; state?: string; status?: string; operational_status?: string; team_id?: number; only_free?: string }, options?: RequestOptions): Promise<PaginatedSitesResponse> {
    return this.request<PaginatedSitesResponse>('GET', `/admin/sites`, { ...options, query });
  }

  public createAdminSite(body: CreateSitePayload, options?: RequestOptions): Promise<SiteSummary> {
    return this.request<SiteSummary>('POST', `/admin/sites`, { ...options, body });
  }

  public updateAdminSite(id: number, body: UpdateSitePayload, options?: RequestOptions): Promise<SiteSummary> {
    return this.request<SiteSummary>('PUT', `/admin/sites/${encodeURIComponent(String(id))}`, { ...options, body });
  }

  public deleteAdminSite(id: number, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('DELETE', `/admin/sites/${encodeURIComponent(String(id))}`, options);
  }

  public bulkAssignSites(body: BulkAssignSitesPayload, options?: RequestOptions): Promise<BulkAssignSitesResponse> {
    return this.request<BulkAssignSitesResponse>('POST', `/admin/sites/bulk-assign`, { ...options, body });
  }

  public getSitePickingSettings(options?: RequestOptions): Promise<SitePickingSettingResponse> {
    return this.request<SitePickingSettingResponse>('GET', `/admin/settings/site-picking`, options);
  }

  public updateSitePickingSettings(body: SitePickingSettingPayload, options?: RequestOptions): Promise<SitePickingSettingResponse> {
    return this.request<SitePickingSettingResponse>('PUT', `/admin/settings/site-picking`, { ...options, body });
  }

  public updateEmployeeSitePicking(id: number, body: UpdateEmployeePickingPayload, options?: RequestOptions): Promise<EmployeeProfile> {
    return this.request<EmployeeProfile>('PUT', `/admin/employees/${encodeURIComponent(String(id))}/site-picking`, { ...options, body });
  }

  public listTeams(options?: RequestOptions): Promise<TeamsListResponse> {
    return this.request<TeamsListResponse>('GET', `/teams`, options);
  }

  public createTeam(body: CreateTeamPayload, options?: RequestOptions): Promise<TeamSummary> {
    return this.request<TeamSummary>('POST', `/teams`, { ...options, body });
  }

  public getTeamDetail(id: number, query?: { month?: string }, options?: RequestOptions): Promise<TeamDetail> {
    return this.request<TeamDetail>('GET', `/teams/${encodeURIComponent(String(id))}`, { ...options, query });
  }

  public updateTeam(id: number, body: UpdateTeamPayload, options?: RequestOptions): Promise<TeamSummary> {
    return this.request<TeamSummary>('PUT', `/teams/${encodeURIComponent(String(id))}`, { ...options, body });
  }

  public deleteTeam(id: number, options?: RequestOptions): Promise<GenericSuccessResponse> {
    return this.request<GenericSuccessResponse>('DELETE', `/teams/${encodeURIComponent(String(id))}`, options);
  }

  public bulkUpdateTeamMembers(id: number, body: BulkTeamMembersPayload, options?: RequestOptions): Promise<TeamDetail> {
    return this.request<TeamDetail>('POST', `/teams/${encodeURIComponent(String(id))}/members`, { ...options, body });
  }

  public geocodeSite(id: number, options?: RequestOptions): Promise<GeocodeSiteResponse> {
    return this.request<GeocodeSiteResponse>('POST', `/admin/sites/${encodeURIComponent(String(id))}/geocode`, options);
  }

  public queueSitesGeocode(body: QueueGeocodePayload, options?: RequestOptions): Promise<QueueGeocodeResponse> {
    return this.request<QueueGeocodeResponse>('POST', `/admin/sites/geocode-queue`, { ...options, body });
  }

  public getSiteLocationSuggestion(id: number, options?: RequestOptions): Promise<SiteLocationSuggestion> {
    return this.request<SiteLocationSuggestion>('GET', `/admin/sites/${encodeURIComponent(String(id))}/location-suggestion`, options);
  }

  public verifySiteLocation(id: number, body: VerifySiteLocationPayload, options?: RequestOptions): Promise<SiteSummary> {
    return this.request<SiteSummary>('PUT', `/admin/sites/${encodeURIComponent(String(id))}/verify-location`, { ...options, body });
  }

  public bulkVerifySiteLocations(body: BulkVerifySitesPayload, options?: RequestOptions): Promise<BulkVerifySitesResponse> {
    return this.request<BulkVerifySitesResponse>('POST', `/admin/sites/bulk-verify-location`, { ...options, body });
  }

  public submitLocationBatch(body: LocationBatchPayload, options?: RequestOptions): Promise<LocationBatchResponse> {
    return this.request<LocationBatchResponse>('POST', `/me/location/batch`, { ...options, body });
  }

  public getLiveLocations(query?: { team_id?: number; state?: string; status?: string }, options?: RequestOptions): Promise<LiveLocationsResponse> {
    return this.request<LiveLocationsResponse>('GET', `/admin/locations/live`, { ...options, query });
  }

  public getEmployeeLocationTrail(id: number, query?: { date?: string }, options?: RequestOptions): Promise<EmployeeTrailResponse> {
    return this.request<EmployeeTrailResponse>('GET', `/admin/employees/${encodeURIComponent(String(id))}/trail`, { ...options, query });
  }

  public getLocationSettings(options?: RequestOptions): Promise<LocationSettingsResponse> {
    return this.request<LocationSettingsResponse>('GET', `/admin/settings/locations`, options);
  }

  public updateLocationSettings(body: UpdateLocationSettingsPayload, options?: RequestOptions): Promise<LocationSettingsResponse> {
    return this.request<LocationSettingsResponse>('PUT', `/admin/settings/locations`, { ...options, body });
  }

  public getRoute(query?: { from?: string; to?: string }, options?: RequestOptions): Promise<RouteResponse> {
    return this.request<RouteResponse>('GET', `/routing/route`, { ...options, query });
  }

  public getAdminDashboardOverview(options?: RequestOptions): Promise<DashboardOverviewResponse> {
    return this.request<DashboardOverviewResponse>('GET', `/admin/dashboard/overview`, options);
  }

  public exportPayroll(query?: { month?: string; format?: string; state?: string }, options?: RequestOptions): Promise<unknown> {
    return this.request<unknown>('GET', `/payroll/export`, { ...options, query });
  }

  public downloadPayslipPdf(id: number, query?: { month?: string }, options?: RequestOptions): Promise<unknown> {
    return this.request<unknown>('GET', `/employees/${encodeURIComponent(String(id))}/payslip.pdf`, { ...options, query });
  }

}
