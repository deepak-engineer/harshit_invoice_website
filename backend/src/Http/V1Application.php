<?php

declare(strict_types=1);

namespace App\Http;

use App\Auth\AuthContext;
use App\Auth\AuthService;
use App\Auth\SessionRepository;
use App\Controllers\AppConfigController;
use App\Controllers\AttendanceController;
use App\Controllers\AuthController;
use App\Controllers\DashboardController;
use App\Controllers\LocationController;
use App\Controllers\PayrollController;
use App\Controllers\RoutingController;
use App\Controllers\SiteController;
use App\Controllers\TeamController;
use App\Controllers\WorkforceController;
use App\Policy\AdminManagementPolicy;
use App\Policy\AttendancePolicy;
use App\Policy\DashboardPolicy;
use App\Policy\EmployeePolicy;
use App\Policy\ExpensePolicy;
use App\Policy\HolidayPolicy;
use App\Policy\InvoicePolicy;
use App\Policy\LocationPolicy;
use App\Policy\PayrollPolicy;
use App\Policy\PolicyDecision;
use App\Policy\SecurityFormPolicy;
use App\Policy\SitePolicy;
use App\Policy\TeamPolicy;
use App\Repositories\AppSettingsRepository;
use App\Repositories\AttendanceRepository;
use App\Repositories\DashboardRepository;
use App\Repositories\GeocodingRepository;
use App\Repositories\HolidayRepository;
use App\Repositories\LocationRepository;
use App\Repositories\PayrollRepository;
use App\Repositories\RouteCacheRepository;
use App\Repositories\SiteRepository;
use App\Repositories\TeamRepository;
use App\Repositories\WorkforceRepository;
use App\Security\RateLimiter;
use App\Services\AttendanceService;
use App\Services\DashboardService;
use App\Services\GeocodingService;
use App\Services\HolidayService;
use App\Services\LocationService;
use App\Services\PayrollExportService;
use App\Services\PayrollService;
use App\Services\RoutingService;
use App\Services\SiteService;
use App\Services\TeamService;
use PDO;

/**
 * Registers all /api/v1 routes aligned strictly with docs/openapi.yaml.
 */
final class V1Application
{
    private Router $router;

    public function __construct(
        PDO $pdo,
        ?AuthService $authService = null,
        bool $bindSessionCookies = true
    ) {
        $auth = $authService ?? new AuthService($pdo);
        $this->router = new Router($pdo, $auth);

        $settingsRepo = new AppSettingsRepository($pdo);
        $workforceRepo = new WorkforceRepository($pdo);
        $auditRepo = new SessionRepository($pdo);
        $attendanceRepo = new AttendanceRepository($pdo);
        $holidayRepo = new HolidayRepository($pdo);
        $payrollRepo = new PayrollRepository($pdo);
        $locationRepo = new LocationRepository($pdo);
        $geoRepo = new GeocodingRepository($pdo);
        $routeCacheRepo = new RouteCacheRepository($pdo);

        $payrollService = new PayrollService($payrollRepo, $holidayRepo, $auditRepo, $attendanceRepo);
        $holidayService = new HolidayService($holidayRepo, $auditRepo);
        $attendanceService = new AttendanceService($attendanceRepo, $payrollRepo, $payrollService, $auditRepo, $locationRepo);
        $siteRepo = new SiteRepository($pdo);
        $siteService = new SiteService($siteRepo, $auditRepo);
        $geocodingService = new GeocodingService($geoRepo, $siteRepo, $auditRepo);
        $locationService = new LocationService($locationRepo, $auditRepo);
        $routingService = new RoutingService($routeCacheRepo);
        $rateLimiter = new RateLimiter($pdo);
        $teamRepo = new TeamRepository($pdo);
        $teamService = new TeamService($teamRepo, $payrollService, $auditRepo);

        $appConfig = new AppConfigController($settingsRepo);
        $authCtrl = new AuthController($auth, $bindSessionCookies);
        $wfCtrl = new WorkforceController($workforceRepo, $auth, $payrollService);
        $attCtrl = new AttendanceController($attendanceService, $attendanceRepo);
        $payrollExporter = new PayrollExportService($payrollService);
        $payCtrl = new PayrollController($payrollService, $holidayService, $payrollExporter);
        $siteCtrl = new SiteController($siteService, $siteRepo, $geocodingService);
        $teamCtrl = new TeamController($teamService);
        $locCtrl = new LocationController($locationService);
        $routeCtrl = new RoutingController($routingService, $rateLimiter);
        $dashCtrl = new DashboardController(
            new DashboardService(new DashboardRepository($pdo), $payrollService, $holidayService, $locationService)
        );

        // Public endpoints (strictly marked auth: false)
        $this->router->add('GET', '/app/config', [$appConfig, 'getConfig'], [
            'auth' => false,
        ]);

        $this->router->add('GET', '/auth/csrf-token', [$authCtrl, 'getCsrfToken'], [
            'auth' => false,
        ]);

        $this->router->add('POST', '/auth/login', [$authCtrl, 'loginAdmin'], [
            'auth' => false,
            'schema' => [
                'required' => ['username', 'password'],
                'fields' => [
                    'username' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 64],
                    'password' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 256, 'trim' => false],
                    'platform' => ['type' => 'string', 'enum' => ['web', 'mobile']],
                    'device_id' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 191],
                    'app_version' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 32],
                ],
            ],
        ]);

        $this->router->add('POST', '/auth/otp/request', [$authCtrl, 'requestEmployeeOtp'], [
            'auth' => false,
            'schema' => [
                'required' => ['email'],
                'fields' => [
                    'email' => ['type' => 'email', 'maxLength' => 255],
                ],
            ],
        ]);

        $this->router->add('POST', '/auth/otp/verify', [$authCtrl, 'verifyEmployeeOtp'], [
            'auth' => false,
            'schema' => [
                'required' => ['email', 'otp'],
                'fields' => [
                    'email' => ['type' => 'email', 'maxLength' => 255],
                    'otp' => ['type' => 'string', 'minLength' => 6, 'maxLength' => 6, 'pattern' => '/^\d{6}$/'],
                    'platform' => ['type' => 'string', 'enum' => ['web', 'mobile']],
                    'device_id' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 191],
                    'app_version' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 32],
                ],
            ],
        ]);

        $this->router->add('POST', '/auth/refresh', [$authCtrl, 'refreshTokens'], [
            'auth' => false,
            'rateLimit' => ['bucket' => 'auth_refresh_ip', 'max' => 60, 'window' => 300, 'lockout' => 300],
            'schema' => [
                'required' => ['refresh_token'],
                'fields' => [
                    'refresh_token' => ['type' => 'string', 'minLength' => 16, 'maxLength' => 256],
                    'device_id' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 191],
                    'app_version' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 32],
                ],
            ],
        ]);

        $this->router->add('POST', '/auth/logout', [$authCtrl, 'logout'], [
            'auth' => false,
        ]);

        // Authenticated self/session endpoints
        $this->router->add('GET', '/auth/session', [$authCtrl, 'getSession'], [
            'allowDuringPasswordChange' => true,
            'policy' => static fn(AuthContext $actor): PolicyDecision => $actor->isAuthenticated
                ? PolicyDecision::allow()
                : PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401),
        ]);

        $this->router->add('POST', '/auth/change-password', [$authCtrl, 'changePassword'], [
            'allowDuringPasswordChange' => true,
            'policy' => static fn(AuthContext $actor): PolicyDecision => $actor->isAdmin()
                ? PolicyDecision::allow()
                : PolicyDecision::deny('FORBIDDEN', 'Admin authentication required.'),
            'schema' => [
                'required' => ['current_password', 'new_password'],
                'fields' => [
                    'current_password' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 256, 'trim' => false],
                    'new_password' => ['type' => 'string', 'minLength' => 10, 'maxLength' => 256, 'trim' => false],
                ],
            ],
        ]);

        // Acting employee (/me) endpoints
        $employeeOnly = static fn(AuthContext $actor): PolicyDecision => $actor->isEmployee()
            ? PolicyDecision::allow()
            : PolicyDecision::deny('FORBIDDEN', 'Employee account required.');

        $this->router->add('GET', '/me', [$wfCtrl, 'getMyProfile'], ['policy' => $employeeOnly]);
        $this->router->add('GET', '/me/attendance', [$wfCtrl, 'listMyAttendance'], ['policy' => $employeeOnly]);
        $this->router->add('GET', '/me/salary', [$wfCtrl, 'getMySalary'], ['policy' => $employeeOnly]);
        $this->router->add('GET', '/me/expenses', [$wfCtrl, 'listMyExpenses'], ['policy' => $employeeOnly]);

        $this->router->add('POST', '/me/expenses', [$wfCtrl, 'createMyExpense'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => ExpensePolicy::create($actor),
            'idempotent' => true,
            'schema' => [
                'required' => ['category', 'amount_paise', 'expense_date'],
                'fields' => [
                    'category' => ['type' => 'string', 'enum' => ['Travel', 'Food & Meals', 'Material', 'Fuel', 'Other']],
                    'amount_paise' => ['type' => 'int', 'min' => 1, 'max' => 100000000],
                    'description' => ['type' => 'string', 'maxLength' => 2000],
                    'bill_number' => ['type' => 'string', 'maxLength' => 64, 'nullable' => true],
                    'expense_date' => ['type' => 'date'],
                ],
            ],
        ]);

        $this->router->add('GET', '/me/expenses/{id}', [$wfCtrl, 'getMyExpenseById'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => $actor->isAuthenticated
                ? PolicyDecision::allow()
                : PolicyDecision::deny('UNAUTHORIZED', 'Authentication required.', 401),
        ]);

        // Scoped /employees/{id}/* endpoints backed by central Policy classes (IDOR protection)
        $this->router->add('GET', '/employees/{id}', [$wfCtrl, 'getEmployeeById'], [
            'policy' => static fn(AuthContext $actor, Request $req): PolicyDecision => EmployeePolicy::viewProfile(
                $actor,
                WorkforceController::positiveIntParam($req, 'id')
            ),
        ]);

        $this->router->add('GET', '/employees/{id}/attendance', [$wfCtrl, 'getEmployeeAttendance'], [
            'policy' => static fn(AuthContext $actor, Request $req): PolicyDecision => AttendancePolicy::viewEmployeeAttendance(
                $actor,
                WorkforceController::positiveIntParam($req, 'id')
            ),
        ]);

        $this->router->add('GET', '/employees/{id}/salary', [$wfCtrl, 'getEmployeeSalary'], [
            'policy' => static fn(AuthContext $actor, Request $req): PolicyDecision => PayrollPolicy::viewEmployeeSalary(
                $actor,
                WorkforceController::positiveIntParam($req, 'id')
            ),
        ]);

        $this->router->add('GET', '/employees/{id}/expenses', [$wfCtrl, 'getEmployeeExpenses'], [
            'policy' => static fn(AuthContext $actor, Request $req): PolicyDecision => ExpensePolicy::view(
                $actor,
                WorkforceController::positiveIntParam($req, 'id')
            ),
        ]);

        $this->router->add('GET', '/employees/{id}/locations', [$wfCtrl, 'getEmployeeLocation'], [
            'policy' => static fn(AuthContext $actor, Request $req): PolicyDecision => LocationPolicy::viewEmployeeLocation(
                $actor,
                WorkforceController::positiveIntParam($req, 'id')
            ),
        ]);

        // Admin Expenses
        $this->router->add('GET', '/expenses', [$wfCtrl, 'listAllExpenses'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => ExpensePolicy::listAll($actor),
        ]);

        $this->router->add('PUT', '/expenses/{id}/status', [$wfCtrl, 'updateExpenseStatus'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => ExpensePolicy::reviewOrDelete($actor),
            'schema' => [
                'required' => ['status'],
                'fields' => [
                    'status' => ['type' => 'string', 'enum' => ['PENDING', 'APPROVED', 'REJECTED']],
                ],
            ],
        ]);

        // Security Survey Forms (resource ownership checked per record)
        $securityFormSchema = [
            'required' => ['branch_code'],
            'fields' => [
                'branch_code' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 100],
                'address' => ['type' => 'string', 'maxLength' => 2000],
                'state' => ['type' => 'string', 'maxLength' => 100],
                'section_configs' => ['type' => 'object'],
                'sections' => ['type' => 'object'],
                'requirements' => ['type' => 'array'],
                'installations' => ['type' => 'array'],
            ],
        ];

        $this->router->add('GET', '/security-forms', [$wfCtrl, 'listSecurityForms'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SecurityFormPolicy::listForms($actor),
        ]);

        $this->router->add('POST', '/security-forms', [$wfCtrl, 'createSecurityForm'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SecurityFormPolicy::listForms($actor),
            'idempotent' => true,
            'schema' => $securityFormSchema,
        ]);

        $this->router->add('GET', '/security-forms/{id}', [$wfCtrl, 'getSecurityFormById'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SecurityFormPolicy::listForms($actor),
        ]);

        $this->router->add('PUT', '/security-forms/{id}', [$wfCtrl, 'updateSecurityForm'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SecurityFormPolicy::listForms($actor),
            'schema' => $securityFormSchema,
        ]);

        $this->router->add('DELETE', '/security-forms/{id}', [$wfCtrl, 'deleteSecurityForm'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SecurityFormPolicy::listForms($actor),
        ]);

        // Admin Invoices
        $this->router->add('GET', '/invoices', [$wfCtrl, 'listInvoices'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => InvoicePolicy::manage($actor),
        ]);

        // Super Admin Management
        $this->router->add('GET', '/admin/admins', [$wfCtrl, 'listAdmins'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AdminManagementPolicy::manageAdmins($actor),
        ]);

        $this->router->add('POST', '/admin/admins', [$wfCtrl, 'createAdmin'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AdminManagementPolicy::manageAdmins($actor),
            'idempotent' => true,
            'schema' => [
                'required' => ['username'],
                'fields' => [
                    'username' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 64],
                    'is_super_admin' => ['type' => 'bool'],
                ],
            ],
        ]);

        $this->router->add('PUT', '/admin/admins/{id}/toggle', [$wfCtrl, 'toggleAdminStatus'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AdminManagementPolicy::manageAdmins($actor),
            'schema' => [
                'required' => ['is_active'],
                'fields' => [
                    'is_active' => ['type' => 'bool'],
                ],
            ],
        ]);

        $this->router->add('PUT', '/admin/employees/{id}/toggle', [$wfCtrl, 'toggleEmployeeStatus'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AdminManagementPolicy::toggleEmployee($actor),
            'schema' => [
                'required' => ['is_active'],
                'fields' => [
                    'is_active' => ['type' => 'bool'],
                ],
            ],
        ]);

        // Phase 2: Location-based Attendance (no photo/upload), Review Queue & Device Binding
        $this->router->add('POST', '/me/attendance/check-in', [$attCtrl, 'checkIn'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AttendancePolicy::checkInOut($actor),
            'idempotent' => true,
            'schema' => [
                'required' => ['site_id', 'lat', 'lng', 'accuracy_m', 'is_mock', 'captured_at', 'client_uuid', 'device_id'],
                'fields' => [
                    'site_id' => ['type' => 'int', 'min' => 1],
                    'lat' => ['type' => 'number', 'min' => -90, 'max' => 90],
                    'lng' => ['type' => 'number', 'min' => -180, 'max' => 180],
                    'accuracy_m' => ['type' => 'number', 'min' => 0, 'max' => 100000],
                    'is_mock' => ['type' => 'bool'],
                    'captured_at' => ['type' => 'string', 'minLength' => 10, 'maxLength' => 64],
                    'client_uuid' => ['type' => 'string', 'minLength' => 8, 'maxLength' => 64],
                    'device_id' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 191],
                    'app_version' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 32],
                    'source' => ['type' => 'string', 'enum' => ['web', 'android']],
                    'request_approval' => ['type' => 'bool'],
                ],
            ],
        ]);

        $this->router->add('POST', '/me/attendance/check-out', [$attCtrl, 'checkOut'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AttendancePolicy::checkInOut($actor),
            'idempotent' => true,
            'schema' => [
                'required' => ['lat', 'lng', 'accuracy_m', 'is_mock', 'captured_at', 'client_uuid', 'device_id'],
                'fields' => [
                    'lat' => ['type' => 'number', 'min' => -90, 'max' => 90],
                    'lng' => ['type' => 'number', 'min' => -180, 'max' => 180],
                    'accuracy_m' => ['type' => 'number', 'min' => 0, 'max' => 100000],
                    'is_mock' => ['type' => 'bool'],
                    'captured_at' => ['type' => 'string', 'minLength' => 10, 'maxLength' => 64],
                    'client_uuid' => ['type' => 'string', 'minLength' => 8, 'maxLength' => 64],
                    'device_id' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 191],
                    'app_version' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 32],
                    'source' => ['type' => 'string', 'enum' => ['web', 'android']],
                    'request_approval' => ['type' => 'bool'],
                ],
            ],
        ]);

        $this->router->add('GET', '/admin/attendance/list', [$attCtrl, 'listAdminAttendance'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AttendancePolicy::modifyStatus($actor),
        ]);

        $this->router->add('GET', '/admin/attendance/review-queue', [$attCtrl, 'listReviewQueue'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AttendancePolicy::modifyStatus($actor),
        ]);

        $this->router->add('PUT', '/admin/attendance/{id}/review', [$attCtrl, 'reviewRecord'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AttendancePolicy::modifyStatus($actor),
            'schema' => [
                'required' => ['status', 'reason'],
                'fields' => [
                    'status' => ['type' => 'string', 'enum' => ['PRESENT', 'HALF_DAY', 'ABSENT', 'REJECTED']],
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                    'approve_device' => ['type' => 'bool'],
                ],
            ],
        ]);

        $this->router->add('PUT', '/admin/attendance/status', [$attCtrl, 'overrideStatus'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AttendancePolicy::modifyStatus($actor),
            'schema' => [
                'required' => ['employee_id', 'date', 'status', 'reason'],
                'fields' => [
                    'employee_id' => ['type' => 'int', 'min' => 1],
                    'date' => ['type' => 'date'],
                    'site_id' => ['type' => 'int', 'min' => 1],
                    'status' => ['type' => 'string', 'enum' => ['PRESENT', 'HALF_DAY', 'ABSENT', 'PENDING_REVIEW', 'REJECTED']],
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                ],
            ],
        ]);

        $this->router->add('DELETE', '/admin/attendance/{id}', [$attCtrl, 'deleteRecord'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AttendancePolicy::modifyStatus($actor),
        ]);

        $this->router->add('POST', '/admin/employees/{id}/approve-device', [$attCtrl, 'approveDevice'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => AttendancePolicy::modifyStatus($actor),
            'schema' => [
                'required' => ['reason'],
                'fields' => [
                    'device_id' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 191],
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                ],
            ],
        ]);

        // Phase 2: Payroll & Holiday Engine
        $this->router->add('GET', '/payroll/summary', [$payCtrl, 'getSummary'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => PayrollPolicy::managePayroll($actor),
        ]);

        $this->router->add('GET', '/payroll/settings', [$payCtrl, 'getSettings'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => PayrollPolicy::managePayroll($actor),
        ]);

        $this->router->add('PUT', '/payroll/settings', [$payCtrl, 'updateSettings'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => PayrollPolicy::managePayroll($actor),
            'schema' => [
                'required' => ['half_day_rule', 'half_day_flat_paise', 'half_day_factor_bp', 'weekly_off_paid', 'holiday_paid'],
                'fields' => [
                    'half_day_rule' => ['type' => 'string', 'enum' => ['FLAT_PAISE', 'FACTOR_BP']],
                    'half_day_flat_paise' => ['type' => 'int', 'min' => 0, 'max' => 100000000],
                    'half_day_factor_bp' => ['type' => 'int', 'min' => 0, 'max' => 10000],
                    'weekly_off_paid' => ['type' => 'bool'],
                    'holiday_paid' => ['type' => 'bool'],
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                ],
            ],
        ]);

        $this->router->add('GET', '/employees/{id}/salary-history', [$payCtrl, 'listSalaryHistory'], [
            'policy' => static fn(AuthContext $actor, Request $req): PolicyDecision => PayrollPolicy::viewEmployeeSalary(
                $actor,
                WorkforceController::positiveIntParam($req, 'id')
            ),
        ]);

        $this->router->add('POST', '/employees/{id}/salary-history', [$payCtrl, 'createSalaryHistory'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => PayrollPolicy::managePayroll($actor),
            'idempotent' => true,
            'schema' => [
                'required' => ['daily_paise', 'effective_from', 'reason'],
                'fields' => [
                    'daily_paise' => ['type' => 'int', 'min' => 0, 'max' => 100000000],
                    'effective_from' => ['type' => 'date'],
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                ],
            ],
        ]);

        $this->router->add('POST', '/payroll/adjustments', [$payCtrl, 'createAdjustment'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => PayrollPolicy::managePayroll($actor),
            'idempotent' => true,
            'schema' => [
                'required' => ['employee_id', 'year_month', 'amount_paise', 'reason'],
                'fields' => [
                    'employee_id' => ['type' => 'int', 'min' => 1],
                    'year_month' => ['type' => 'string', 'pattern' => '/^\d{4}-(0[1-9]|1[0-2])$/'],
                    'amount_paise' => ['type' => 'int', 'min' => -100000000, 'max' => 100000000],
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                ],
            ],
        ]);

        $this->router->add('POST', '/payroll/periods/{year_month}/lock', [$payCtrl, 'lockPeriod'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => PayrollPolicy::managePayroll($actor),
            'schema' => [
                'fields' => [
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                ],
            ],
        ]);

        $this->router->add('POST', '/payroll/periods/{year_month}/unlock', [$payCtrl, 'unlockPeriod'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => PayrollPolicy::unlockPeriod($actor),
            'schema' => [
                'required' => ['reason'],
                'fields' => [
                    'reason' => ['type' => 'string', 'minLength' => 3, 'maxLength' => 500],
                ],
            ],
        ]);

        $this->router->add('GET', '/holidays', [$payCtrl, 'listHolidays'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => HolidayPolicy::viewHolidays($actor),
        ]);

        $this->router->add('POST', '/holidays/import-csv', [$payCtrl, 'importHolidaysCsv'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => HolidayPolicy::manageHolidays($actor),
            'idempotent' => true,
            'schema' => [
                'required' => ['csv'],
                'fields' => [
                    'csv' => ['type' => 'string', 'minLength' => 5, 'maxLength' => 524288],
                    'replace_year' => ['type' => 'int', 'min' => 2020, 'max' => 2100],
                ],
            ],
        ]);

        // Phase 3: Employee Self-Pick Site Directory, Race-Safe Claiming, Admin Bulk Assign & Teams
        $this->router->add('GET', '/me/sites', [$siteCtrl, 'listMySites'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::employeeAccess($actor),
        ]);

        $this->router->add('POST', '/me/sites/{id}/claim', [$siteCtrl, 'claimSite'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::employeeAccess($actor),
            'idempotent' => true,
        ]);

        $this->router->add('POST', '/me/sites/{id}/release', [$siteCtrl, 'releaseSite'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::employeeAccess($actor),
        ]);

        $sitePayloadSchema = [
            'required' => ['name', 'code'],
            'fields' => [
                'name' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 255],
                'code' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 50],
                'address' => ['type' => 'string', 'maxLength' => 2000, 'nullable' => true],
                'state' => ['type' => 'string', 'maxLength' => 100, 'nullable' => true],
                'city' => ['type' => 'string', 'maxLength' => 100, 'nullable' => true],
                'operational_status' => ['type' => 'string', 'maxLength' => 50],
                'status' => ['type' => 'string', 'enum' => ['ACTIVE', 'INACTIVE']],
                'latitude' => ['type' => 'number', 'min' => -90, 'max' => 90, 'nullable' => true],
                'longitude' => ['type' => 'number', 'min' => -180, 'max' => 180, 'nullable' => true],
                'geofence_radius' => ['type' => 'int', 'min' => 10, 'max' => 50000, 'nullable' => true],
                'location_status' => ['type' => 'string', 'enum' => ['UNVERIFIED', 'VERIFIED']],
                'team_id' => ['type' => 'int', 'min' => 1, 'nullable' => true],
            ],
        ];

        $this->router->add('GET', '/admin/sites', [$siteCtrl, 'listAdminSites'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
        ]);

        $this->router->add('POST', '/admin/sites', [$siteCtrl, 'createAdminSite'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
            'idempotent' => true,
            'schema' => $sitePayloadSchema,
        ]);

        $this->router->add('PUT', '/admin/sites/{id}', [$siteCtrl, 'updateAdminSite'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
            'schema' => $sitePayloadSchema,
        ]);

        $this->router->add('DELETE', '/admin/sites/{id}', [$siteCtrl, 'deleteAdminSite'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
        ]);

        $this->router->add('POST', '/admin/sites/bulk-assign', [$siteCtrl, 'bulkAssign'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
            'idempotent' => true,
            'schema' => [
                'required' => ['target_type', 'mode'],
                'fields' => [
                    'site_ids' => ['type' => 'array'],
                    'branch_codes' => ['type' => 'array'],
                    'filter' => ['type' => 'object', 'nullable' => true],
                    'target_type' => ['type' => 'string', 'enum' => ['employee', 'team']],
                    'employee_id' => ['type' => 'int', 'min' => 1, 'nullable' => true],
                    'team_id' => ['type' => 'int', 'min' => 1, 'nullable' => true],
                    'mode' => ['type' => 'string', 'enum' => ['ASSIGN_IF_FREE', 'REASSIGN']],
                ],
            ],
        ]);

        $this->router->add('GET', '/admin/settings/site-picking', [$siteCtrl, 'getSitePickingSettings'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
        ]);

        $this->router->add('PUT', '/admin/settings/site-picking', [$siteCtrl, 'updateSitePickingSettings'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
            'schema' => [
                'required' => ['max_active_sites_per_employee'],
                'fields' => [
                    'max_active_sites_per_employee' => ['type' => 'int', 'min' => 0, 'max' => 5000],
                ],
            ],
        ]);

        $this->router->add('PUT', '/admin/employees/{id}/site-picking', [$siteCtrl, 'updateEmployeeSitePicking'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
            'schema' => [
                'required' => ['can_self_pick_sites'],
                'fields' => [
                    'designation' => ['type' => 'string', 'maxLength' => 100, 'nullable' => true],
                    'can_self_pick_sites' => ['type' => 'bool'],
                ],
            ],
        ]);

        $teamPayloadSchema = [
            'required' => ['name'],
            'fields' => [
                'name' => ['type' => 'string', 'minLength' => 2, 'maxLength' => 255],
                'lead_employee_id' => ['type' => 'int', 'min' => 1, 'nullable' => true],
                'state' => ['type' => 'string', 'maxLength' => 100, 'nullable' => true],
                'site_id' => ['type' => 'int', 'min' => 1, 'nullable' => true],
            ],
        ];

        $this->router->add('GET', '/teams', [$teamCtrl, 'listTeams'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => TeamPolicy::manageTeams($actor),
        ]);

        $this->router->add('POST', '/teams', [$teamCtrl, 'createTeam'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => TeamPolicy::manageTeams($actor),
            'idempotent' => true,
            'schema' => $teamPayloadSchema,
        ]);

        $this->router->add('GET', '/teams/{id}', [$teamCtrl, 'getTeamDetail'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => TeamPolicy::manageTeams($actor),
        ]);

        $this->router->add('PUT', '/teams/{id}', [$teamCtrl, 'updateTeam'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => TeamPolicy::manageTeams($actor),
            'schema' => $teamPayloadSchema,
        ]);

        $this->router->add('DELETE', '/teams/{id}', [$teamCtrl, 'deleteTeam'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => TeamPolicy::manageTeams($actor),
        ]);

        $this->router->add('POST', '/teams/{id}/members', [$teamCtrl, 'bulkUpdateMembers'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => TeamPolicy::manageTeams($actor),
            'schema' => [
                'required' => ['action', 'employee_ids'],
                'fields' => [
                    'action' => ['type' => 'string', 'enum' => ['ADD', 'REMOVE']],
                    'employee_ids' => ['type' => 'array'],
                ],
            ],
        ]);

        // Phase 4: Site Geocoding, Verification, Open-Shift Tracking, Trail & Routing
        $this->router->add('POST', '/admin/sites/{id}/geocode', [$siteCtrl, 'geocodeSite'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
        ]);

        $this->router->add('POST', '/admin/sites/geocode-queue', [$siteCtrl, 'queueSitesGeocode'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
            'schema' => [
                'fields' => [
                    'site_ids' => ['type' => 'array'],
                    'only_missing' => ['type' => 'bool'],
                ],
            ],
        ]);

        $this->router->add('GET', '/admin/sites/{id}/location-suggestion', [$siteCtrl, 'getSiteLocationSuggestion'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
        ]);

        $this->router->add('PUT', '/admin/sites/{id}/verify-location', [$siteCtrl, 'verifySiteLocation'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
            'schema' => [
                'fields' => [
                    'latitude' => ['type' => 'number', 'min' => -90, 'max' => 90, 'nullable' => true],
                    'longitude' => ['type' => 'number', 'min' => -180, 'max' => 180, 'nullable' => true],
                    'geofence_radius' => ['type' => 'int', 'min' => 10, 'max' => 50000, 'nullable' => true],
                    'use_first_checkin' => ['type' => 'bool'],
                ],
            ],
        ]);

        $this->router->add('POST', '/admin/sites/bulk-verify-location', [$siteCtrl, 'bulkVerifySiteLocations'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => SitePolicy::manageSites($actor),
            'schema' => [
                'required' => ['site_ids'],
                'fields' => [
                    'site_ids' => ['type' => 'array'],
                ],
            ],
        ]);

        $this->router->add('POST', '/me/location/batch', [$locCtrl, 'submitBatch'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => LocationPolicy::submitLocationBatch($actor),
            'schema' => [
                'required' => ['points'],
                'fields' => [
                    'points' => ['type' => 'array'],
                ],
            ],
        ]);

        $this->router->add('GET', '/admin/locations/live', [$locCtrl, 'getLiveLocations'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => LocationPolicy::viewLiveOverview($actor),
        ]);

        $this->router->add('GET', '/admin/employees/{id}/trail', [$locCtrl, 'getEmployeeTrail'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => LocationPolicy::viewEmployeeTrail($actor),
        ]);

        $this->router->add('GET', '/admin/settings/locations', [$locCtrl, 'getSettings'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => LocationPolicy::manageLocationSettings($actor),
        ]);

        $this->router->add('PUT', '/admin/settings/locations', [$locCtrl, 'updateSettings'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => LocationPolicy::manageLocationSettings($actor),
            'schema' => [
                'required' => ['location_retention_days'],
                'fields' => [
                    'location_retention_days' => ['type' => 'int', 'min' => 1, 'max' => 3650],
                ],
            ],
        ]);

        $this->router->add('GET', '/routing/route', [$routeCtrl, 'getRoute'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => LocationPolicy::computeRoute($actor),
        ]);

        // Phase 5: Consolidated Executive Dashboard & Authoritative Payroll XLSX/CSV/PDF Exports
        $this->router->add('GET', '/admin/dashboard/overview', [$dashCtrl, 'getOverview'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => DashboardPolicy::viewOverview($actor),
        ]);

        $this->router->add('GET', '/payroll/export', [$payCtrl, 'exportPayroll'], [
            'policy' => static fn(AuthContext $actor): PolicyDecision => PayrollPolicy::managePayroll($actor),
        ]);

        $this->router->add('GET', '/employees/{id}/payslip.pdf', [$payCtrl, 'downloadPayslipPdf'], [
            'policy' => static fn(AuthContext $actor, Request $req): PolicyDecision => PayrollPolicy::viewEmployeeSalary(
                $actor,
                WorkforceController::positiveIntParam($req, 'id')
            ),
        ]);
    }

    public function handle(Request $request, bool $enforceHttpTransport = false): Response
    {
        return $this->router->dispatch($request, $enforceHttpTransport);
    }
}
