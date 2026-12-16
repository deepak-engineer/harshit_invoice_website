# Crons Invoice & Field Operations Platform (`app.md`)

Complete technical documentation of the **Crons Invoice & Field Operations** monorepo (`harshit_invoice_website`), verified directly against the codebase after Phases 0–7.

---

## 1. Monorepo Architecture

```text
harshit_invoice_website/
├── backend/            # Authoritative PHP 8.2 domain Services, Repositories, Policies, OpenAPI Router, Migrations (0001-0010), CLI scripts & PHPUnit tests
├── invoice_backend/    # Apache webroot adapters (/api + /api/v1 front controllers), Composer dependencies (PhpSpreadsheet 5.13, Dompdf 3.1, PHPMailer 7.5), CLI-only legacy wrappers
├── frontend/           # React 19 + Vite 8 + Astryx + Tailwind v4 + TanStack Query web portal (admin + employee web views; represents `web/` in AGENTS.md)
├── app/                # Expo SDK 58 + React Native 0.88 Android TypeScript app (online.crons.workforce) using `/api/v1` + offline SQLite outbox
├── packages/shared/    # Shared `@crons/shared` package: Zod schemas, enums, design tokens, `formatINR`/IST formatters, polyline/reroute geo utils, generated OpenAPI TS types + `CronsApiClient`
├── docs/               # `openapi.yaml`, `decisions.md`, `audit.md`, `threat-model.md`, `deploy-and-rollback.md`, `android-release.md`
└── .github/workflows/  # Security/Gitleaks CI, path-filtered backend/web/android CIs, ordered `backend -> web` Hostinger deploy
```

---

## 2. Core Principles & Non-Negotiable Boundaries

1. **Single Source of Truth in PHP Services (`backend/src/Services/`):** Money math (`Money` integer paise + half-up basis points), payroll calculation, state holidays, geofence evaluation, attendance state transitions, site claiming concurrency, routing, and dashboard aggregations execute exclusively server-side. Neither `frontend/` nor `app/` calculates payroll or trusts client-supplied GPS distance.
2. **Integer Paise & IST Business Dates:** Currency values use integer paise (`int` / `BIGINT` / `PaiseConverter`); instant timestamps persist in UTC while business dates derive in `Asia/Kolkata` (`PayrollService`, `@crons/shared` `toIstDate`).
3. **Default-Deny Authorization & Strict OpenAPI Validation:** Every `/api/v1` route requires an explicit `Policy` check (`backend/src/Policy/*`), rejects unknown JSON properties (`422 VALIDATION_ERROR`), supports `Idempotency-Key` replay on mutating POSTs, and returns standard `{error: {code, message, fields}}` envelopes.
4. **Photo-Free Field Attendance & Expenses:** Employee check-in/out and expense forms capture zero camera photos or file uploads (GPS telemetry + optional expense `bill_number` only).

---

## 3. Backend Modules (`backend/` & `invoice_backend/`)

### Database Migrations (`backend/migrations/`, MariaDB 10.4+ / MySQL)
Managed forward-only via `php backend/bin/migrate.php` (`MigrationRunner` tracked in `schema_migrations`):
- `0001_baseline_schema.sql`: Core billing (`vendors`, `clients`, `invoices`, `invoice_items`), workforce/sites (`admin_users`, `employees`, `sites`, `teams`, `employee_sites`, `attendance`, `expenses`, `email_verifications`, `audit_logs`, `security_*`, `work_orders*`).
- `0002_phase0_auth_hardening.sql` & `0003_drop_plaintext_columns.sql`: Adds `must_change_password`, `auth_rate_limits`; removes `plain_password` columns cleanly.
- `0004_phase1_v1_foundation.sql` & `0005_drop_admin_single_session_token.sql`: Adds `admin_sessions`, `device_sessions`, `refresh_token_history`, `api_idempotency`, `otp_daily_quota`, `app_settings`; replaces legacy single-token admin column with per-platform (`web` + `mobile`) sessions.
- `0006_phase2_attendance_payroll.sql` & `0007_seed_holidays_2026.sql`: Adds GPS/device attendance audit columns (`client_uuid`, `captured_at`, `gps_accuracy_m`, `is_mock_location`, `device_id`, `app_version`, `source`, `geofence_skipped`, `review_flags`), `employee_salary_history`, `holidays` (2026 state holiday seed), `payroll_settings`, `payroll_adjustments`, `payroll_periods`, `payroll_run_lines`, and employee join/exit/holiday state fields.
- `0008_phase3_sites_teams.sql`: Adds `employees.designation`, `can_self_pick_sites`, `sites.team_id`, `teams.lead_employee_id`, `employee_sites.released_at` + generated stored unique key `active_site_key` (race-safe single active claimant), and `max_active_sites_per_employee` setting.
- `0009_phase4_locations_tracking_routing.sql`: Adds site geocoding metadata (`location_status`, `geocode_confidence`, `geocode_status`, `geocoded_at`), `geocode_cache`, `location_pings`, `employee_last_location`, and `route_cache`.
- `0010_phase5_expenses_bill_number.sql`: Adds optional `expenses.bill_number VARCHAR(64) NULL`.

### Backend `/api/v1` Endpoints ([openapi.yaml](file:///c:/xampp/htdocs/harshit_invoice_website/docs/openapi.yaml))
- **Config & Auth (`AuthController`, `AppConfigController`):**
  - `GET /app/config`, `GET /auth/csrf-token`, `GET /auth/session`, `POST /auth/login` (Argon2id/bcrypt only, `session_regenerate_id(true)` or mobile Bearer+refresh), `POST /auth/otp/request` (rate-limited + daily capped, generic response), `POST /auth/otp/verify` (cookie or mobile Bearer+refresh + device binding), `POST /auth/refresh` (opaque refresh rotation + reuse detection), `POST /auth/logout`, `POST /auth/change-password`.
- **Employee Self-Service (`/me/*`):**
  - `GET /me`, `GET /me/attendance`, `POST /me/attendance/check-in` & `/check-out` (`AttendanceService` + `GeofenceService`), `GET /me/salary` (`PayrollService`), `GET /me/expenses`, `POST /me/expenses` (JSON with `amount_paise` + optional `bill_number`), `GET /me/expenses/{id}`, `GET /me/sites` (`free`/`mine`/`locked`/`all`), `POST /me/sites/{id}/claim` & `/release`, `POST /me/location/batch` (accepted only while attendance `OPEN`).
- **Admin Operations:**
  - **Dashboard & Exports:** `GET /admin/dashboard/overview`, `GET /payroll/export` (`csv`/`xlsx` via PhpSpreadsheet), `GET /employees/{id}/payslip.pdf` (via Dompdf).
  - **Attendance & Devices:** `GET /admin/attendance/list`, `GET /admin/attendance/review-queue`, `PUT /admin/attendance/{id}/review`, `PUT /admin/attendance/status`, `DELETE /admin/attendance/{id}`, `POST /admin/employees/{id}/approve-device`.
  - **Payroll & Holidays:** `GET /payroll/summary`, `GET|PUT /payroll/settings`, `GET|POST /employees/{id}/salary-history`, `POST /payroll/adjustments`, `POST /payroll/periods/{year_month}/lock`, `POST /payroll/periods/{year_month}/unlock` (Super Admin only), `GET /holidays`, `POST /holidays/import-csv`.
  - **Sites, Geocoding & Teams:** `GET|POST /admin/sites`, `PUT|DELETE /admin/sites/{id}`, `POST /admin/sites/bulk-assign` (chunks `<= 200` ordered locking), `GET|PUT /admin/settings/site-picking`, `PUT /admin/employees/{id}/site-picking`, `POST /admin/sites/{id}/geocode`, `POST /admin/sites/geocode-queue`, `GET /admin/sites/{id}/location-suggestion`, `PUT /admin/sites/{id}/verify-location`, `POST /admin/sites/bulk-verify-location`, `GET|POST /teams`, `GET|PUT|DELETE /teams/{id}`, `POST /teams/{id}/members`.
  - **Locations, Routing & Expenses:** `GET /admin/locations/live` (`ETag`), `GET /admin/employees/{id}/trail` (RDP simplified + audited), `GET|PUT /admin/settings/locations`, `GET /routing/route` (`OpenRouteServiceProvider` -> `OsrmProvider` -> `HaversineFallbackProvider` with 24h cache + per-user rate limit), `GET /expenses`, `PUT /expenses/{id}/status`.
  - **Employees, Surveys, Invoices & Super Admin:** `GET /employees/{id}/*`, `GET|POST /security-forms`, `GET|PUT|DELETE /security-forms/{id}`, `GET /invoices`, `GET|POST /admin/admins`, `PUT /admin/admins/{id}/toggle`, `PUT /admin/employees/{id}/toggle` (legacy `/api/*` invoice/vendor/employee CRUD endpoints remain active under session+CSRF security).

### CLI Jobs (`backend/bin/`) — Reject HTTP with `403`
- `migrate.php`: Idempotent forward-only migration runner.
- `create-admin.php`: Provisions Super Admin / Admin with random one-time temp password (`must_change_password = 1`).
- `close-open-attendance.php`: `00:10 IST` cron moving stale `OPEN`/`WORKING` attendance records to `PENDING_REVIEW`.
- `purge-location-pings.php`: Enforces `location_retention_days` purge on `location_pings`.
- `geocode-sites.php`: Queued `<= 1 req/s` Nominatim site geocoding worker.

---

## 4. Web Portal (`frontend/`)

- **Shell & Theme:** React 19 + Vite + Astryx + Tailwind v4 (`#FAFAFA` light / `#09090B` obsidian dark). Ambient `ShootingStars` and `.bg-arch-grid` appear **strictly** on unauthenticated `/login`; authenticated routes use [Layout.jsx](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/components/Layout.jsx) grouped via [navConfig.js](file:///c:/xampp/htdocs/harshit_invoice_website/frontend/src/components/navConfig.js) (`Overview | People | Money | Sites | Admin`) with WCAG 2.2 AA focus rings, icon+text `StatusBadge`, skeleton loaders, error/empty states, and `prefers-reduced-motion`.
- **Feature Modules (`frontend/src/features/` & `pages/`):**
  - `AdminDashboard` (`/admin/dashboard`): 1366×768 executive view (4 stat cards, live attendance filter table, Needs Attention deep links, 60s tab-visible auto-refresh).
  - `LocationsPage` (`/admin/locations`): Leaflet + MarkerCluster live map using server `MAP_TILE_URL`, accuracy & geofence circles, stale >10m pins, synchronized accessible list, employee trail + route + ETA, 15s `ETag` polling.
  - `PayrollPage` (`/admin/payroll`): Separate from attendance register; period selector, per-day breakdown modal, adjustments, settings, CSV holiday importer (`?holidays=missing` alert), lock/unlock, CSV/XLSX & Dompdf payslip downloads.
  - `AttendancePage` (`/admin/attendance`): Review queue, explicit status override/approval with mandatory reason, calendar grid.
  - `SiteManagement` (`/admin/sites`), `TeamManagement` (`/admin/teams`), `AdminExpenses` (`/admin/expenses`), `EmployeeManagement`, `AdminManagement`, `VendorSettings`, `SecurityForms*`, `Dashboard`/`InvoiceForm`.
  - **Employee Web Portal:** `EmployeeDashboard`, `AttendanceFlow` (GPS check-in/out, zero webcam/photo), `EmployeeSites` (`Free`/`Mine`/`Locked`), `EmployeeExpenses` (receipt-free form using `CreateExpenseSchema` + optional `bill_number`).

---

## 5. Android App (`app/`)

- **Package & Stack:** `online.crons.workforce` — Expo SDK 58 + TypeScript + `expo-dev-client`, `expo-secure-store` tokens/device binding, `expo-location` + `expo-task-manager` foreground notification tracking (`Check-In -> Check-Out` only, ~30s moving / ~120s stationary, 14h auto-stop, explicit disclosure consent modal, **no `ACCESS_BACKGROUND_LOCATION`, `CAMERA`, or storage/media permissions**), SQLite outbox (`CHECK_IN`, `CHECK_OUT`, `LOCATION_BATCH`, `EXPENSE_CREATE`), `ForceUpdateScreen` (`GET /v1/app/config`), and 5 tabs: `Today`, `Sites`, `Map` (route polyline + ETA + Google Maps intent), `Salary` (server-only + locked snapshot status), and `Expenses` (no image upload).
- **Build & Signing:** Release config sets `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, R8 minification & resource shrinking, and env-injected upload keystore credentials (documented in [android-release.md](file:///c:/xampp/htdocs/harshit_invoice_website/docs/android-release.md)).

---

## 6. Security Audits, Threat Model & Deploy Order

- **Security Audits:** See [audit.md](file:///c:/xampp/htdocs/harshit_invoice_website/docs/audit.md) and [threat-model.md](file:///c:/xampp/htdocs/harshit_invoice_website/docs/threat-model.md).
- **Deployment Order & Rollback:** Always deploy **`backend -> web -> app`** following [deploy-and-rollback.md](file:///c:/xampp/htdocs/harshit_invoice_website/docs/deploy-and-rollback.md).
